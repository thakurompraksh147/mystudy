import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const BACKEND_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
)
const SERVER_ENTRY = path.join(BACKEND_DIR, 'src', 'server.js')
const READY_PATTERN = /MyStudy backend running on (http:\/\/\S+)/
const TCP_LISTEN = '0A'

/**
 * Start the real server on an ephemeral port and resolve once it reports the
 * address it actually bound. Returns the child process plus the parsed URL.
 */
function startServer(overrides = {}) {
  const env = { ...process.env, PORT: '0' }
  delete env.MYSTUDY_HOST
  Object.assign(env, overrides)

  const child = spawn(process.execPath, [SERVER_ENTRY], {
    cwd: BACKEND_DIR,
    env,
    stdio: ['ignore', 'pipe', 'pipe']
  })

  let stdout = ''
  let stderr = ''

  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(
          `server did not report a listening address in time.\n` +
            `stdout:\n${stdout}\nstderr:\n${stderr}`
        )
      )
    }, 25000)
    timer.unref()

    child.stdout.on('data', (chunk) => {
      stdout += chunk

      const match = stdout.match(READY_PATTERN)
      if (!match) return

      clearTimeout(timer)
      const url = new URL(match[1])
      resolve({
        child,
        url: match[1],
        // URL keeps IPv6 brackets; listeners are reported unbracketed.
        host: url.hostname.replace(/^\[|\]$/g, ''),
        port: Number(url.port),
        log: () => stdout
      })
    })

    child.stderr.on('data', (chunk) => {
      stderr += chunk
    })

    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })

    child.on('exit', (code, signal) => {
      clearTimeout(timer)
      reject(
        new Error(
          `server exited before listening (code=${code}, signal=${signal}).\n` +
            `stdout:\n${stdout}\nstderr:\n${stderr}`
        )
      )
    })
  })

  return ready
}

async function stopServer(server) {
  const { child } = server
  if (child.exitCode !== null || child.signalCode !== null) return

  const exited = new Promise((resolve) => child.once('exit', resolve))
  child.kill('SIGTERM')

  const forceTimer = setTimeout(() => child.kill('SIGKILL'), 5000)
  forceTimer.unref()

  await exited
  clearTimeout(forceTimer)
}

function decodeIpv4(hex) {
  return hex
    .match(/../g)
    .map((byte) => Number.parseInt(byte, 16))
    .reverse()
    .join('.')
}

function decodeIpv6(hex) {
  // /proc/net/tcp6 prints each 32-bit word in little-endian byte order.
  const words = []
  for (let offset = 0; offset < 32; offset += 8) {
    words.push(hex.slice(offset, offset + 8).match(/../g).reverse().join(''))
  }

  const full = words.join('')
  if (full === '0'.repeat(32)) return '::'
  if (full === `${'0'.repeat(31)}1`) return '::1'

  return full.match(/.{4}/g).join(':')
}

/**
 * Read the kernel's view of listening TCP sockets for a port. Uses
 * /proc/net/tcp{,6} so the assertion proves the real bind, not the log text.
 */
function readListeners(port) {
  const listeners = []

  for (const { file, family } of [
    { file: '/proc/net/tcp', family: 4 },
    { file: '/proc/net/tcp6', family: 6 }
  ]) {
    if (!fs.existsSync(file)) continue

    const lines = fs.readFileSync(file, 'utf8').split('\n').slice(1)

    for (const line of lines) {
      const columns = line.trim().split(/\s+/)
      if (columns.length < 4) continue

      const [hexAddress, hexPort] = columns[1].split(':')
      if (Number.parseInt(hexPort, 16) !== port) continue
      if (columns[3] !== TCP_LISTEN) continue

      listeners.push({
        family,
        raw: hexAddress,
        address: family === 4 ? decodeIpv4(hexAddress) : decodeIpv6(hexAddress)
      })
    }
  }

  return listeners
}

const HAS_PROC_NET = fs.existsSync('/proc/net/tcp')

test(
  'default start binds 127.0.0.1 only (no 0.0.0.0/:: listener)',
  { timeout: 30000 },
  async (t) => {
    const server = await startServer()
    t.after(() => stopServer(server))

    assert.equal(server.url, `http://127.0.0.1:${server.port}`)
    assert.equal(server.host, '127.0.0.1')
    assert.ok(!server.log().includes('localhost'))

    if (!HAS_PROC_NET) {
      t.diagnostic('skipping listener assertions: /proc/net/tcp unavailable')
      return
    }

    const listeners = readListeners(server.port)
    const addresses = listeners.map((entry) => entry.address)

    assert.equal(
      listeners.length,
      1,
      `expected exactly one listener, saw ${JSON.stringify(addresses)}`
    )
    assert.equal(listeners[0].family, 4)
    assert.equal(listeners[0].address, '127.0.0.1')
    assert.ok(
      !addresses.includes('0.0.0.0') && !addresses.includes('::'),
      `default bind must not expose all interfaces, saw ${JSON.stringify(addresses)}`
    )
  }
)

test(
  'MYSTUDY_HOST=0.0.0.0 binds all interfaces only when explicitly requested',
  { timeout: 30000 },
  async (t) => {
    const server = await startServer({ MYSTUDY_HOST: '0.0.0.0' })
    t.after(() => stopServer(server))

    assert.equal(server.url, `http://0.0.0.0:${server.port}`)
    assert.equal(server.host, '0.0.0.0')

    if (!HAS_PROC_NET) {
      t.diagnostic('skipping listener assertions: /proc/net/tcp unavailable')
      return
    }

    const listeners = readListeners(server.port)
    const wildcard = listeners.find((entry) => entry.address === '0.0.0.0')

    assert.ok(
      wildcard,
      `expected a 0.0.0.0 listener, saw ${JSON.stringify(
        listeners.map((entry) => entry.address)
      )}`
    )
    assert.equal(wildcard.family, 4)
  }
)

test(
  'GET /api/health returns success and Connected on loopback',
  { timeout: 30000 },
  async (t) => {
    const server = await startServer()
    t.after(() => stopServer(server))

    const response = await fetch(
      `http://127.0.0.1:${server.port}/api/health`
    )
    assert.equal(response.status, 200)

    const body = await response.json()
    assert.equal(body.success, true)
    assert.equal(body.database, 'Connected')
  }
)

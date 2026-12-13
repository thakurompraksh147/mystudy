const { app, BrowserWindow, shell, ipcMain } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const http = require('node:http')
const { spawn } = require('node:child_process')

const isDev = !app.isPackaged

const rootDir = path.resolve(__dirname, '../..')
const frontendDir = path.join(rootDir, 'apps', 'frontend')
const backendEntry = path.join(rootDir, 'apps', 'backend', 'src', 'server.js')
const viteEntry = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js')

const DEV_FRONTEND_URL = process.env.MYSTUDY_DEV_URL || 'http://localhost:5173'
const DEV_BACKEND_HEALTH = 'http://localhost:3001/api/health'
const PROD_URL = 'http://localhost:3001'
const PROD_HEALTH = 'http://localhost:3001/api/health'

const serverProcesses = []
let mainWindow = null
let quitting = false
let focusGuardProcess = null
let focusChatWindow = null

const focusState = {
  enabled: false,
  window: null,
  forceClose: false,
  blurHandler: null,
  minimizeHandler: null,
  closeHandler: null,
  refocusTimer: null
}

// Only allow one instance so we never start duplicate servers.
const hasLock = app.requestSingleInstanceLock()

if (!hasLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(startApp)
}

// Find Node.js. GUI-launched apps may not inherit a shell PATH,
// so check the common install locations first.
function findNode() {
  if (process.env.MYSTUDY_NODE) {
    return process.env.MYSTUDY_NODE
  }

  const candidates = [
    path.join(process.env.ProgramFiles || '', 'nodejs', 'node.exe'),
    path.join(process.env['ProgramFiles(x86)'] || '', 'nodejs', 'node.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'nodejs', 'node.exe'),
    path.join(process.env.APPDATA || '', 'nvm', 'node.exe')
  ]

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate
    }
  }

  return 'node'
}

function startProcess(label, command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: rootDir,
    windowsHide: true,
    stdio: 'ignore',
    ...options
  })

  child.on('error', error => {
    console.error(`[${label}] failed to start:`, error.message)
  })

  serverProcesses.push(child)

  return child
}

function isServerUp(url) {
  return new Promise(resolve => {
    const request = http.get(url, response => {
      response.resume()
      resolve(response.statusCode < 500)
    })

    request.setTimeout(1500, () => {
      request.destroy()
      resolve(false)
    })

    request.on('error', () => resolve(false))
  })
}

function waitForServer(url, timeoutMs = 60000) {
  const start = Date.now()

  return new Promise(resolve => {
    const poll = async () => {
      if (await isServerUp(url)) {
        resolve(true)
        return
      }

      if (Date.now() - start > timeoutMs) {
        resolve(false)
        return
      }

      setTimeout(poll, 500)
    }

    poll()
  })
}

async function ensureDevServers() {
  const node = findNode()

  const [backendUp, frontendUp] = await Promise.all([
    isServerUp(DEV_BACKEND_HEALTH),
    isServerUp(DEV_FRONTEND_URL)
  ])

  if (!backendUp) {
    startProcess('backend', node, [backendEntry])
  }

  if (!frontendUp) {
    startProcess(
      'vite',
      node,
      [viteEntry, '--port', '5173', '--strictPort'],
      { cwd: frontendDir }
    )
  }

  const [backendReady, frontendReady] = await Promise.all([
    waitForServer(DEV_BACKEND_HEALTH),
    waitForServer(DEV_FRONTEND_URL)
  ])

  return backendReady && frontendReady
}

async function ensureProdServers() {
  if (await isServerUp(PROD_HEALTH)) {
    return true
  }

  // Packaged builds use Electron's bundled Node runtime.
  startProcess(
    'backend',
    process.execPath,
    [path.join(process.resourcesPath, 'backend', 'src', 'server.js')],
    {
      cwd: process.resourcesPath,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        PORT: process.env.PORT || '3001'
      }
    }
  )

  return waitForServer(PROD_HEALTH)
}

function stopServers() {
  for (const child of serverProcesses) {
    if (!child.killed) {
      try {
        child.kill()
      } catch (error) {
        console.error('Could not stop server process:', error.message)
      }
    }
  }

  serverProcesses.length = 0
}

// --------------------------------------------------
// Focus mode enforcement
// --------------------------------------------------

function getFocusGuardPath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'focus-guard.ps1')
    : path.join(__dirname, 'focus-guard.ps1')
}

function startFocusGuard() {
  if (process.platform !== 'win32' || focusGuardProcess) return

  const scriptPath = getFocusGuardPath()

  if (!fs.existsSync(scriptPath)) {
    console.error('Focus guard script not found:', scriptPath)
    return
  }

  try {
    focusGuardProcess = spawn(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy', 'Bypass',
        '-WindowStyle', 'Hidden',
        '-File', scriptPath
      ],
      {
        windowsHide: true,
        stdio: ['pipe', 'ignore', 'ignore']
      }
    )

    focusGuardProcess.on('error', error => {
      console.error('Focus guard failed:', error.message)
      focusGuardProcess = null
    })

    focusGuardProcess.on('exit', () => {
      focusGuardProcess = null
    })
  } catch (error) {
    console.error('Could not start focus guard:', error.message)
    focusGuardProcess = null
  }
}

function stopFocusGuard() {
  const guard = focusGuardProcess
  focusGuardProcess = null

  if (!guard) return

  // Closing stdin makes the guard exit and remove its hook.
  try {
    guard.stdin.end()
  } catch {
    // Ignore — the process may already be gone.
  }

  setTimeout(() => {
    try {
      if (!guard.killed) guard.kill()
    } catch {
      // Ignore.
    }
  }, 1500)
}

function chatHasFocus() {
  return Boolean(
    focusChatWindow &&
    !focusChatWindow.isDestroyed() &&
    focusChatWindow.isFocused()
  )
}

function openFocusChat() {
  if (!focusState.enabled) {
    return { opened: false }
  }

  if (focusChatWindow && !focusChatWindow.isDestroyed()) {
    focusChatWindow.show()
    focusChatWindow.focus()
    return { opened: true }
  }

  focusChatWindow = new BrowserWindow({
    width: 1100,
    height: 850,
    title: 'ChatGPT',
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  focusChatWindow.setAlwaysOnTop(true, 'screen-saver')
  focusChatWindow.loadURL('https://chatgpt.com/')

  focusChatWindow.on('closed', () => {
    focusChatWindow = null

    if (
      focusState.enabled &&
      mainWindow &&
      !mainWindow.isDestroyed()
    ) {
      mainWindow.show()
      mainWindow.focus()
    }
  })

  return { opened: true }
}

function disableFocusEnforcement() {
  focusState.enabled = false

  if (focusChatWindow && !focusChatWindow.isDestroyed()) {
    focusChatWindow.destroy()
  }

  focusChatWindow = null

  if (focusState.refocusTimer) {
    clearInterval(focusState.refocusTimer)
    focusState.refocusTimer = null
  }

  const window = focusState.window

  if (window && !window.isDestroyed()) {
    if (focusState.blurHandler) {
      window.removeListener('blur', focusState.blurHandler)
    }

    if (focusState.minimizeHandler) {
      window.removeListener('minimize', focusState.minimizeHandler)
    }

    if (focusState.closeHandler) {
      window.removeListener('close', focusState.closeHandler)
    }

    try {
      window.setKiosk(false)
      window.setAlwaysOnTop(false)
      window.setSkipTaskbar(false)
      window.setMinimizable(true)
    } catch (error) {
      console.error('Could not restore window after focus:', error.message)
    }
  }

  focusState.window = null
  focusState.blurHandler = null
  focusState.minimizeHandler = null
  focusState.closeHandler = null

  stopFocusGuard()
}

function setFocusEnforcement(enabled) {
  if (enabled === focusState.enabled) {
    return { active: focusState.enabled }
  }

  if (!enabled) {
    disableFocusEnforcement()
    return { active: false }
  }

  const window = mainWindow

  if (!window || window.isDestroyed()) {
    return { active: false }
  }

  focusState.enabled = true
  focusState.window = window
  focusState.forceClose = false

  window.setKiosk(true)
  window.setAlwaysOnTop(true, 'screen-saver')
  window.setSkipTaskbar(true)
  window.setMinimizable(false)

  focusState.blurHandler = () => {
    if (!focusState.enabled || chatHasFocus()) return

    const current = focusState.window

    if (!current || current.isDestroyed()) return

    try {
      current.show()
      current.focus()
      current.moveTop()
    } catch {
      // Ignore.
    }
  }

  focusState.minimizeHandler = () => {
    if (!focusState.enabled) return

    const current = focusState.window

    if (!current || current.isDestroyed()) return

    if (current.isMinimized()) current.restore()
    current.focus()
  }

  focusState.closeHandler = event => {
    if (focusState.forceClose) return

    event.preventDefault()

    if (focusState.window && !focusState.window.isDestroyed()) {
      focusState.window.show()
      focusState.window.focus()
    }
  }

  window.on('blur', focusState.blurHandler)
  window.on('minimize', focusState.minimizeHandler)
  window.on('close', focusState.closeHandler)

  // Safety net: reclaim focus if anything slips through.
  focusState.refocusTimer = setInterval(() => {
    if (!focusState.enabled || chatHasFocus()) return

    const current = focusState.window

    if (!current || current.isDestroyed()) return

    if (!current.isFocused()) {
      current.show()
      current.focus()
      current.moveTop()
    }
  }, 1000)

  startFocusGuard()

  return { active: true }
}

function registerFocusIpc() {
  ipcMain.handle('focus:set', (event, enabled) => {
    if (!mainWindow || event.sender !== mainWindow.webContents) {
      return { active: false }
    }

    return setFocusEnforcement(Boolean(enabled))
  })

  ipcMain.handle('focus:get', () => ({
    active: focusState.enabled
  }))

  ipcMain.handle('focus:chatgpt', event => {
    if (!mainWindow || event.sender !== mainWindow.webContents) {
      return { opened: false }
    }

    return openFocusChat()
  })
}

function splashHtml(message) {
  return encodeURIComponent(`
    <!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          html, body { height: 100%; margin: 0; }
          body {
            background: #020617;
            color: #e2e8f0;
            font-family: Segoe UI, Arial, sans-serif;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 18px;
          }
          h1 { color: #60a5fa; margin: 0; font-size: 34px; }
          p { color: #94a3b8; margin: 0; font-size: 14px; }
          .spinner {
            width: 34px;
            height: 34px;
            border: 3px solid #1e293b;
            border-top-color: #3b82f6;
            border-radius: 50%;
            animation: spin 0.8s linear infinite;
          }
          @keyframes spin { to { transform: rotate(360deg); } }
        </style>
      </head>
      <body>
        <h1>MyStudy</h1>
        <div class="spinner"></div>
        <p>${message}</p>
      </body>
    </html>
  `)
}

function errorPage(message) {
  return 'data:text/html;charset=utf-8,' + splashHtml(message)
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#020617',
    title: 'MyStudy',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('render-process-gone', () => {
    disableFocusEnforcement()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  return mainWindow
}

function loadWithRetry(url, attempts = 40) {
  if (!mainWindow) return

  mainWindow.loadURL(url).catch(() => {
    if (attempts <= 0) return

    setTimeout(() => loadWithRetry(url, attempts - 1), 500)
  })
}

async function startApp() {
  registerFocusIpc()

  const window = createWindow()

  window.loadURL(
    'data:text/html;charset=utf-8,' + splashHtml('Starting your study servers...')
  )

  let ready = false

  try {
    ready = isDev ? await ensureDevServers() : await ensureProdServers()
  } catch (error) {
    console.error('Could not start servers:', error)
  }

  if (!ready) {
    window.loadURL(
      errorPage(
        'Could not start the app servers. Make sure Node.js is installed, then reopen MyStudy.'
      )
    )
    return
  }

  loadWithRetry(isDev ? DEV_FRONTEND_URL : PROD_URL)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
      loadWithRetry(isDev ? DEV_FRONTEND_URL : PROD_URL)
    }
  })
}

app.on('before-quit', () => {
  quitting = true
  focusState.forceClose = true
  disableFocusEnforcement()
  stopServers()
})

app.on('window-all-closed', () => {
  disableFocusEnforcement()
  stopServers()

  if (process.platform !== 'darwin') {
    app.quit()
  }
})

process.on('exit', () => {
  if (quitting) stopServers()
})

import { isIP } from 'node:net'

/**
 * Default listen host. MyStudy's API is unauthenticated and can scan arbitrary
 * absolute paths, so it must never be reachable from the LAN by default.
 */
export const LOOPBACK_HOST = '127.0.0.1'

/** Wildcard addresses that expose the API on every network interface. */
const WILDCARD_HOSTS = new Set(['0.0.0.0', '::'])

/** Names that are unambiguous aliases for the loopback interface. */
const LOOPBACK_ALIASES = new Set([
  'localhost',
  'loopback',
  'ip6-localhost',
  'ip6-loopback'
])

function normalizeHost(value) {
  const trimmed = value.trim()

  // Accept bracketed IPv6 literals such as "[::1]" the way URLs write them.
  const unbracketed =
    trimmed.startsWith('[') && trimmed.endsWith(']')
      ? trimmed.slice(1, -1)
      : trimmed

  return unbracketed.toLowerCase()
}

/**
 * Decide which host the HTTP server should bind to.
 *
 * Pure function: depends only on the passed environment object, so it can be
 * unit tested without touching `process.env` or opening a socket.
 *
 * - Unset/empty `MYSTUDY_HOST` -> loopback (the safe default).
 * - IPv4/IPv6 literals and localhost aliases are accepted.
 * - Anything else (typos, hostnames, URLs, CIDR blocks) falls back to loopback
 *   rather than guessing at a broader bind.
 *
 * @param {Record<string, string | undefined>} [env]
 * @returns {string} host to pass to `server.listen(port, host)`
 */
export function resolveBindHost(env = process.env) {
  const raw = env?.MYSTUDY_HOST

  if (typeof raw !== 'string') {
    return LOOPBACK_HOST
  }

  const candidate = normalizeHost(raw)

  if (candidate === '') {
    return LOOPBACK_HOST
  }

  if (LOOPBACK_ALIASES.has(candidate)) {
    return LOOPBACK_HOST
  }

  if (isIP(candidate) !== 0) {
    return candidate
  }

  return LOOPBACK_HOST
}

/** True when the given host binds every interface instead of one address. */
export function isWildcardHost(host) {
  if (typeof host !== 'string') {
    return false
  }

  return WILDCARD_HOSTS.has(normalizeHost(host))
}

/** Format a host for use inside a URL (IPv6 literals get brackets). */
export function formatHostForUrl(host) {
  if (typeof host === 'string' && isIP(host) === 6) {
    return `[${host}]`
  }

  return host
}

/**
 * Build the URL the server is actually reachable on, for logging and tests.
 *
 * @param {string} host bound address reported by `server.address()`
 * @param {number | string} port bound port reported by `server.address()`
 * @returns {string}
 */
export function formatBindUrl(host, port) {
  return `http://${formatHostForUrl(host)}:${port}`
}

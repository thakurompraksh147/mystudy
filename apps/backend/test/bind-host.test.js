import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  LOOPBACK_HOST,
  resolveBindHost,
  isWildcardHost,
  formatBindUrl
} from '../src/config/bind-host.js'

test('defaults to loopback when MYSTUDY_HOST is not set', () => {
  assert.equal(resolveBindHost({}), '127.0.0.1')
  assert.equal(resolveBindHost({ MYSTUDY_HOST: undefined }), LOOPBACK_HOST)
  assert.equal(resolveBindHost(undefined), LOOPBACK_HOST)
})

test('empty and whitespace-only MYSTUDY_HOST fall back to loopback', () => {
  assert.equal(resolveBindHost({ MYSTUDY_HOST: '' }), '127.0.0.1')
  assert.equal(resolveBindHost({ MYSTUDY_HOST: '   ' }), '127.0.0.1')
  assert.equal(resolveBindHost({ MYSTUDY_HOST: '\t\n' }), '127.0.0.1')
})

test('MYSTUDY_HOST overrides the listen host with IPv4 literals', () => {
  assert.equal(resolveBindHost({ MYSTUDY_HOST: '0.0.0.0' }), '0.0.0.0')
  assert.equal(resolveBindHost({ MYSTUDY_HOST: '127.0.0.1' }), '127.0.0.1')
  assert.equal(resolveBindHost({ MYSTUDY_HOST: '192.168.1.10' }), '192.168.1.10')
})

test('MYSTUDY_HOST accepts IPv6 literals, including bracketed form', () => {
  assert.equal(resolveBindHost({ MYSTUDY_HOST: '::' }), '::')
  assert.equal(resolveBindHost({ MYSTUDY_HOST: '::1' }), '::1')
  assert.equal(resolveBindHost({ MYSTUDY_HOST: '[::1]' }), '::1')
  assert.equal(resolveBindHost({ MYSTUDY_HOST: 'fe80::1' }), 'fe80::1')
})

test('MYSTUDY_HOST trims surrounding whitespace', () => {
  assert.equal(resolveBindHost({ MYSTUDY_HOST: '  0.0.0.0  ' }), '0.0.0.0')
  assert.equal(resolveBindHost({ MYSTUDY_HOST: '  [::1]  ' }), '::1')
})

test('localhost aliases resolve to the IPv4 loopback address', () => {
  assert.equal(resolveBindHost({ MYSTUDY_HOST: 'localhost' }), '127.0.0.1')
  assert.equal(resolveBindHost({ MYSTUDY_HOST: 'LOCALHOST' }), '127.0.0.1')
  assert.equal(resolveBindHost({ MYSTUDY_HOST: ' LocalHost ' }), '127.0.0.1')
})

test('invalid MYSTUDY_HOST values fall back to loopback', () => {
  for (const invalid of [
    'not-a-host',
    'example.com',
    '999.999.999.999',
    '0.0.0.0/0',
    'http://localhost',
    'localhost:3001',
    ' not-a-host ',
    '::1::2',
    'null',
    'undefined'
  ]) {
    assert.equal(
      resolveBindHost({ MYSTUDY_HOST: invalid }),
      '127.0.0.1',
      `expected "${invalid}" to fall back to loopback`
    )
  }
})

test('isWildcardHost only matches all-interface addresses', () => {
  assert.equal(isWildcardHost('0.0.0.0'), true)
  assert.equal(isWildcardHost('::'), true)
  assert.equal(isWildcardHost('[::]'), true)
  assert.equal(isWildcardHost('127.0.0.1'), false)
  assert.equal(isWildcardHost('::1'), false)
  assert.equal(isWildcardHost('192.168.1.10'), false)
  assert.equal(isWildcardHost(undefined), false)
})

test('formatBindUrl brackets IPv6 hosts and leaves IPv4 untouched', () => {
  assert.equal(formatBindUrl('127.0.0.1', 3001), 'http://127.0.0.1:3001')
  assert.equal(formatBindUrl('0.0.0.0', 3001), 'http://0.0.0.0:3001')
  assert.equal(formatBindUrl('::1', 3001), 'http://[::1]:3001')
})

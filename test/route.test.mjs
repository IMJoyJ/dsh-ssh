/**
 * Regression tests for the local/remote route classification.
 *
 * The bug these lock down: an aggregate provider used to send every cwd —
 * including a Windows drive path — through `ctx.ssh`, which rewrote
 * `D:\\work\\proj` into `/tmp/D:\\work\\proj` and dialed the default SSH
 * connection at 127.0.0.1:22. A local session must never select the SSH
 * backend, and a real remote route must still select the right connection.
 */

import test from 'node:test'
import assert from 'node:assert/strict'

import { isSshRouted, isAnySshRouted, pickBackend, pickBackendAny } from '../lib/route.js'
import { parseSshTargetKey, sshRoutePlaceholder } from '../lib/transport.js'
import { inject } from '../lib/index.js'

/** A context whose registry exposes exactly the supplied connection ids. */
function ctxWithConnections(...ids) {
  const registry = {
    get: id => (ids.includes(id) ? { id } : undefined),
  }
  return { get: name => (name === 'sshRegistry' ? registry : undefined) }
}

const emptyCtx = ctxWithConnections()

test('the package entry exposes the aggregate plugin dependencies', () => {
  assert.deepEqual(inject, ['sandboxPolicy'])
})

test('a Windows drive path stays local', () => {
  assert.equal(isSshRouted(emptyCtx, 'D:\\OneTimeTask\\261201VPSInvestigation'), false)
})

test('a UNC path stays local', () => {
  assert.equal(isSshRouted(emptyCtx, '\\\\server\\share\\dir'), false)
})

test('a POSIX absolute path stays local', () => {
  assert.equal(isSshRouted(emptyCtx, '/home/user/project'), false)
})

test('an undefined or empty cwd stays local', () => {
  assert.equal(isSshRouted(emptyCtx, undefined), false)
  assert.equal(isSshRouted(emptyCtx, ''), false)
})

test('an ssh:// route is remote', () => {
  assert.equal(isSshRouted(emptyCtx, 'ssh://connA/srv/app'), true)
})

test('a placeholder naming a live connection is remote', () => {
  const ctx = ctxWithConnections('connA')
  const placeholder = sshRoutePlaceholder('connA', '/srv/app')
  assert.equal(isSshRouted(ctx, placeholder), true)
})

test('a placeholder naming no live connection falls back to local', () => {
  const ctx = ctxWithConnections('connA')
  const stale = sshRoutePlaceholder('connGone', '/srv/app')
  assert.equal(isSshRouted(ctx, stale), false)
})

test('a placeholder resolves to the connection that owns it', () => {
  const placeholder = sshRoutePlaceholder('connA', '/srv/app')
  assert.deepEqual(parseSshTargetKey(placeholder), { connectionId: 'connA', path: '/srv/app' })
})

test('pickBackend never selects SSH for a local Windows cwd', () => {
  const local = { name: 'local' }
  const remote = { name: 'remote' }
  const picked = pickBackend(emptyCtx, 'D:\\work\\proj', local, remote)
  assert.equal(picked.name, 'local')
})

test('pickBackend selects SSH for a real route', () => {
  const local = { name: 'local' }
  const remote = { name: 'remote' }
  assert.equal(pickBackend(emptyCtx, 'ssh://connA/srv/app', local, remote).name, 'remote')
})

test('pickBackendAny keeps a local cwd local even with a relative path', () => {
  const local = { name: 'local' }
  const remote = { name: 'remote' }
  assert.equal(pickBackendAny(emptyCtx, ['src/index.ts', 'D:\\work\\proj'], local, remote).name, 'local')
})

test('pickBackendAny selects SSH when the cwd is routed', () => {
  const local = { name: 'local' }
  const remote = { name: 'remote' }
  assert.equal(pickBackendAny(emptyCtx, ['src/index.ts', 'ssh://connA/srv/app'], local, remote).name, 'remote')
})

test('isAnySshRouted ignores undefined entries', () => {
  assert.equal(isAnySshRouted(emptyCtx, undefined, undefined), false)
})

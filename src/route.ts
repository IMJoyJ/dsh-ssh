/**
 * Route classification shared by the routing facades.
 *
 * Only two spellings belong to the SSH providers:
 * - the explicit `ssh://<connectionId>/<path>` route, and
 * - a local placeholder path under the registry tree that still names a live
 *   connection.
 *
 * Everything else — a Windows drive path, a UNC path, a POSIX path, or a
 * placeholder-shaped path whose connection no longer exists — is a local path
 * and must stay on the local host. Without this guard the aggregate fallback
 * rewrites a local working directory into a remote one and dials the default
 * SSH connection, which is how a local session ends up connecting to
 * 127.0.0.1.
 *
 * @module dsh-ssh/route
 */

import type { Context } from '@deepseek-ai/cordis'
import { isSshRoutePlaceholder, parseSshTargetKey } from './transport.ts'
import type { SshRegistry } from './registry.ts'

/**
 * Whether one caller value names a live SSH route.
 * @param ctx - context holding the optional connection registry.
 * @param value - a cwd, a path, or an encoded target key.
 * @returns true when the value must be served by the SSH providers.
 */
export function isSshRouted(ctx: Context, value: string | undefined): boolean {
  if (value === undefined || value.length === 0) return false
  if (value.startsWith('ssh://')) return true
  if (!isSshRoutePlaceholder(value)) return false
  const parsed = parseSshTargetKey(value)
  if (parsed.connectionId === undefined) return false
  const registry = ctx.get('sshRegistry') as SshRegistry | undefined
  return registry?.get(parsed.connectionId) !== undefined
}

/**
 * Whether any of the supplied values names a live SSH route.
 * @param ctx - context holding the optional connection registry.
 * @param values - candidate values; undefined entries are ignored.
 * @returns true when at least one value is routed remotely.
 */
export function isAnySshRouted(ctx: Context, ...values: Array<string | undefined>): boolean {
  return values.some(value => isSshRouted(ctx, value))
}

/**
 * Pick the backend serving one caller value.
 * @param ctx - context holding the optional connection registry.
 * @param value - a cwd, a path, or an encoded target key.
 * @param local - the backend serving local paths.
 * @param remote - the backend serving SSH routes.
 * @returns `remote` only when the value names a live SSH route.
 */
export function pickBackend<T>(ctx: Context, value: string | undefined, local: T, remote: T): T {
  return isSshRouted(ctx, value) ? remote : local
}

/**
 * Pick the backend serving a set of caller values (a path plus its cwd, or the
 * two sides of a move).
 * @param ctx - context holding the optional connection registry.
 * @param values - candidate values; undefined entries are ignored.
 * @param local - the backend serving local paths.
 * @param remote - the backend serving SSH routes.
 * @returns `remote` only when at least one value names a live SSH route.
 */
export function pickBackendAny<T>(ctx: Context, values: Array<string | undefined>, local: T, remote: T): T {
  return isAnySshRouted(ctx, ...values) ? remote : local
}

/**
 * One-row aggregate plugin: mounts the shared SSH connection owner plus the
 * routing subprocess and filesystem facades.
 *
 * The facades own the host-scope `ctx.subprocess` / `ctx.fs` provides and
 * dispatch per call: an `ssh://` route (or a live registry placeholder) reaches
 * the SSH backends, everything else stays on the deployment's local backends.
 * Both backends are constructed inside isolated scopes so their own `provide`
 * never collides with the facade's host-scope provide.
 * @module dsh-ssh/plugin
 */

import type { Context } from '@deepseek-ai/cordis'
import type { FileSystem } from '@deepseek-ai/dsh-fs'
import { SandboxedFileSystem } from '@deepseek-ai/dsh-fs-sandbox'
import { LocalSubprocessRuntime } from '@deepseek-ai/dsh-subprocess-local'
import SshRuntime from './runtime.ts'
import type { Config } from './runtime.ts'
import SshSubprocessRuntime from './subprocess.ts'
import SshFileSystem from './filesystem-final.ts'
import RoutingFileSystem from './routing-fs.ts'
import RoutingSubprocessRuntime from './routing-subprocess.ts'

/** The local sandboxed filesystem backend this row consumes. */
export const inject = ['sandboxPolicy']

/**
 * Mount the aggregate plugin.
 * @param ctx - the mounting Cordis context.
 * @param config - the shared SSH connection configuration.
 */
export function apply(ctx: Context, config: Config): void {
  // The SSH connection owner provides `ctx.ssh` in the host scope; the SSH
  // backends below resolve it through their isolated scopes.
  ctx.plugin(SshRuntime, config)

  // Local backends. Constructed directly so the instance is readable here:
  // `ctx.plugin()` only schedules an asynchronous fiber.
  const localFsScope = ctx.isolate('fs')
  const localFs = new SandboxedFileSystem(localFsScope, {
    cwd: process.env.DSH_CWD ?? process.cwd(),
    diffBasisMaxBytes: 10 * 1024 * 1024,
  })
  const localSubprocessScope = ctx.isolate('subprocess')
  const localSubprocess = new LocalSubprocessRuntime(localSubprocessScope)

  // SSH backends in scopes of their own, so neither registers a second
  // `fs` / `subprocess` provide at the host scope.
  const remoteFsScope = ctx.isolate('fs')
  const remoteFs = new SshFileSystem(remoteFsScope)
  const remoteSubprocessScope = ctx.isolate('subprocess')
  const remoteSubprocess = new SshSubprocessRuntime(remoteSubprocessScope)

  // The facades hold the host-scope provides and route every call. The local
  // backends are structurally `FileSystem`/`SubprocessRuntime` but carry their
  // own service config generics, so the facade takes them as the base type.
  new RoutingFileSystem(ctx, {
    local: localFs as unknown as FileSystem,
    remote: remoteFs,
  })
  new RoutingSubprocessRuntime(ctx, { local: localSubprocess, remote: remoteSubprocess })
}

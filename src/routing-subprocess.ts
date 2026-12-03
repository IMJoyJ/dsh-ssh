/**
 * The `ctx.subprocess` routing facade.
 *
 * Local working directories stay on the deployment's local subprocess runtime
 * (mounted in an isolated child scope); only `ssh://` routes and live registry
 * placeholders reach the SSH runtime. That keeps a Windows or POSIX local
 * session on this host while still giving a remote workspace a long-lived
 * handle and PTY terminal.
 *
 * @module dsh-ssh/routing-subprocess
 */

import type { Context } from '@deepseek-ai/cordis'
import { SubprocessRuntime } from '@deepseek-ai/dsh-subprocess'
import type {
  SubprocessHandle,
  SubprocessSpawnSpec,
  SubprocessTerminalEnvironment,
  SubprocessTerminalHandle,
  SubprocessTerminalSpawnSpec,
} from '@deepseek-ai/dsh-subprocess'
import { pickBackend } from './route.ts'

/** Both backends behind the facade. */
export interface RoutingSubprocessDeps {
  local: SubprocessRuntime
  remote: SubprocessRuntime
}

/** Path-routing subprocess facade (provides `ctx.subprocess`). */
export class RoutingSubprocessRuntime extends SubprocessRuntime {
  /**
   * @param ctx - the host context that owns the `subprocess` provide.
   * @param deps - the local and SSH backends.
   */
  constructor(ctx: Context, private readonly deps: RoutingSubprocessDeps) {
    super(ctx)
  }

  /**
   * The backend serving one spawn cwd.
   * @param cwd - the caller's working directory.
   * @returns the SSH runtime for a routed cwd, the local runtime otherwise.
   */
  private delegate(cwd: string | undefined): SubprocessRuntime {
    return pickBackend(this.ctx, cwd, this.deps.local, this.deps.remote)
  }

  /** @inheritdoc */
  resolveExecutable(
    command: string,
    env?: Readonly<Record<string, string>>,
    signal?: AbortSignal,
  ): Promise<string> {
    // Route-less call: the local runtime is the host's own platform, which is
    // the only backend whose executable namespace the caller can compare
    // against before a spawn reveals the workspace transport.
    return this.deps.local.resolveExecutable(command, env, signal)
  }

  /** @inheritdoc */
  terminalEnvironment(signal?: AbortSignal): Promise<SubprocessTerminalEnvironment> {
    return this.deps.local.terminalEnvironment(signal)
  }

  /** @inheritdoc */
  spawn(spec: SubprocessSpawnSpec): SubprocessHandle {
    return this.delegate(spec.cwd).spawn(spec)
  }

  /** @inheritdoc */
  spawnTerminal(spec: SubprocessTerminalSpawnSpec): Promise<SubprocessTerminalHandle> {
    return this.delegate(spec.cwd).spawnTerminal(spec)
  }
}

export default RoutingSubprocessRuntime

/**
 * The `ctx.fs` routing facade.
 *
 * The local backend is the deployment's sandboxed filesystem mounted in an
 * isolated child scope, so its `fs` provide never collides with this facade.
 * Calls naming an `ssh://` route or a live registry placeholder go to the SSH
 * filesystem; every other path — including Windows drive and UNC paths — stays
 * local, which is what lets a local session keep working while a remote
 * workspace coexists.
 *
 * @module dsh-ssh/routing-fs
 */

import type { Context } from '@deepseek-ai/cordis'
import { FileSystem } from '@deepseek-ai/dsh-fs'
import type {
  FsDeleteOutcome,
  FsDirEntry,
  FsEditOutcome,
  FsEditRequest,
  FsInfo,
  FsMoveOutcome,
  FsPathInfo,
  FsTarget,
  FsVersion,
  FsWriteIntent,
  FsWriteOutcome,
} from '@deepseek-ai/dsh-fs'
import type { PatchHunk } from '@deepseek-ai/dsh-fs-patch'
import type { SandboxExecutionPolicy, SandboxMode } from '@deepseek-ai/dsh-sandbox'
import { pickBackend, pickBackendAny } from './route.ts'

/** Both backends behind the facade. */
export interface RoutingFileSystemDeps {
  local: FileSystem
  remote: FileSystem
}

/** Path-routing filesystem facade (provides `ctx.fs`). */
export class RoutingFileSystem extends FileSystem {
  /**
   * @param ctx - the host context that owns the `fs` provide.
   * @param deps - the local and SSH backends.
   */
  constructor(ctx: Context, private readonly deps: RoutingFileSystemDeps) {
    super(ctx)
  }

  /**
   * The backend serving one path plus its optional cwd.
   * @param path - the caller path.
   * @param cwd - the caller working directory, when supplied.
   * @returns the SSH backend for a routed value, the local backend otherwise.
   */
  private delegatePath(path: string, cwd?: string): FileSystem {
    return pickBackendAny(this.ctx, [path, cwd], this.deps.local, this.deps.remote)
  }

  /**
   * The backend owning one encoded target.
   * @param target - the target produced by `resolve`.
   * @returns the SSH backend for a routed target, the local backend otherwise.
   */
  private delegateTarget(target: FsTarget): FileSystem {
    return pickBackend(this.ctx, String(target.targetKey), this.deps.local, this.deps.remote)
  }

  /**
   * The two targets of a move: the pair is served by whichever backend owns
   * either side, because a move never crosses execution worlds.
   * @param source - the resolved source target.
   * @param destination - the resolved destination target.
   * @returns the backend owning the pair.
   */
  private delegatePair(source: FsTarget, destination: FsTarget): FileSystem {
    return pickBackendAny(
      this.ctx,
      [String(source.targetKey), String(destination.targetKey)],
      this.deps.local,
      this.deps.remote,
    )
  }

  /**
   * The capability fact the tool layer reads: the local backend's sandbox
   * default, because route-less operations stay on this host.
   */
  override get sandboxMode(): SandboxMode | undefined {
    return this.deps.local.sandboxMode
  }

  /** @inheritdoc */
  override resolve(path: string, opts?: { cwd?: string; signal?: AbortSignal }): Promise<FsTarget> {
    return this.delegatePath(path, opts?.cwd).resolve(path, opts)
  }

  /** @inheritdoc */
  override processPath(target: FsTarget): string {
    return this.delegateTarget(target).processPath(target)
  }

  /** @inheritdoc */
  override fileUrl(target: FsTarget): string {
    return this.delegateTarget(target).fileUrl(target)
  }

  /** @inheritdoc */
  override contains(parent: FsTarget, child: FsTarget): boolean {
    return this.delegateTarget(parent).contains(parent, child)
  }

  /** @inheritdoc */
  override stat(target: FsTarget, signal?: AbortSignal): Promise<FsInfo | undefined> {
    return this.delegateTarget(target).stat(target, signal)
  }

  /** @inheritdoc */
  override lstat(path: string, opts?: { cwd?: string }, signal?: AbortSignal): Promise<FsPathInfo | undefined> {
    return this.delegatePath(path, opts?.cwd).lstat(path, opts, signal)
  }

  /** @inheritdoc */
  override readText(target: FsTarget, signal?: AbortSignal): Promise<string> {
    return this.delegateTarget(target).readText(target, signal)
  }

  /** @inheritdoc */
  override streamText(target: FsTarget, signal?: AbortSignal): Promise<AsyncIterable<string>> {
    return this.delegateTarget(target).streamText(target, signal)
  }

  /** @inheritdoc */
  override readBytes(target: FsTarget, signal: AbortSignal | undefined, maxBytes: number): Promise<Uint8Array> {
    return this.delegateTarget(target).readBytes(target, signal, maxBytes)
  }

  /** @inheritdoc */
  override readByteRange(
    target: FsTarget,
    range: { offset: number; length: number },
    signal?: AbortSignal,
  ): Promise<Uint8Array> {
    return this.delegateTarget(target).readByteRange(target, range, signal)
  }

  /** @inheritdoc */
  override listDir(target: FsTarget, signal?: AbortSignal): Promise<FsDirEntry[]> {
    return this.delegateTarget(target).listDir(target, signal)
  }

  /** @inheritdoc */
  override writeText(
    target: FsTarget,
    content: string,
    expected?: FsWriteIntent,
    signal?: AbortSignal,
    sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<FsWriteOutcome> {
    return this.delegateTarget(target).writeText(target, content, expected, signal, sandboxPolicy)
  }

  /** @inheritdoc */
  override editText(
    target: FsTarget,
    edit: FsEditRequest,
    expected?: { version: FsVersion },
    signal?: AbortSignal,
    sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<FsEditOutcome> {
    return this.delegateTarget(target).editText(target, edit, expected, signal, sandboxPolicy)
  }

  /** @inheritdoc */
  override patchText(
    target: FsTarget,
    hunks: readonly PatchHunk[],
    expected?: { version: FsVersion },
    signal?: AbortSignal,
    sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<FsEditOutcome> {
    return this.delegateTarget(target).patchText(target, hunks, expected, signal, sandboxPolicy)
  }

  /** @inheritdoc */
  override deleteFile(
    target: FsTarget,
    expected?: { version: FsVersion },
    signal?: AbortSignal,
    sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<FsDeleteOutcome> {
    return this.delegateTarget(target).deleteFile(target, expected, signal, sandboxPolicy)
  }

  /** @inheritdoc */
  override moveFile(
    source: FsTarget,
    destination: FsTarget,
    options: {
      hunks?: readonly PatchHunk[]
      expectedSource?: { version: FsVersion }
      expectedDestination?: FsWriteIntent
    },
    signal?: AbortSignal,
    sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<FsMoveOutcome> {
    return this.delegatePair(source, destination).moveFile(source, destination, options, signal, sandboxPolicy)
  }
}

export default RoutingFileSystem

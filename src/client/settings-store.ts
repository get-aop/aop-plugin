import type { IApiClient, SettingsNamespaceView, SettingsPathOpView } from '@deepseek-ai/dsh-api-remotes/client'
import type { SettingsDescribeFace, SettingsMirrorSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { Config, RoleName, ToolGrant, ToolPresentationMode } from '../types'
import { DEFAULT_CONFIG } from '../defaults'
import { resolveConfig } from '../config-validation'

export const AOP_SETTINGS_NAMESPACE = 'aop-delivery'
export type SettingsPath = readonly string[]
export type SettingsOverrides = Omit<Partial<Config>, 'roles'> & {
  roles?: Partial<Record<RoleName, Partial<NonNullable<Config['roles']>[RoleName]>>>
}
export interface SettingsSnapshot {
  status: 'loading' | 'ready' | 'unavailable'
  value: Config | undefined
  base: Config
  user: SettingsOverrides
  draft: SettingsOverrides
  revision: number | undefined
  writable: boolean
  dirty: boolean
  saving: boolean
  invalid: string | null
  error: string | null
  conflict: boolean
}
export interface ModelOption { provider: string; model: string; label?: string; description?: string }

const clone = <T>(value: T): T => value === undefined ? value : JSON.parse(JSON.stringify(value)) as T
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

function setAt(root: Record<string, unknown>, path: SettingsPath, value: unknown): void {
  let cursor: Record<string, unknown> = root
  for (const [index, key] of path.entries()) {
    if (index === path.length - 1) {
      cursor[key] = clone(value)
      return
    }
    const existing = cursor[key]
    if (!isRecord(existing) && !Array.isArray(existing)) cursor[key] = {}
    cursor = cursor[key] as Record<string, unknown>
  }
}
function unsetAt(root: Record<string, unknown>, path: SettingsPath): void {
  if (path.length === 0) return
  let cursor: Record<string, unknown> | undefined = root
  for (const key of path.slice(0, -1)) {
    const next: unknown = cursor?.[key]
    if (!isRecord(next)) return
    cursor = next
  }
  const leaf = path[path.length - 1]
  if (cursor !== undefined && leaf !== undefined) delete cursor[leaf]
}
function hasAt(root: unknown, path: SettingsPath): boolean {
  let cursor = root
  for (const key of path) {
    if ((!isRecord(cursor) && !Array.isArray(cursor)) || !Object.hasOwn(cursor, key)) return false
    cursor = cursor[key as keyof typeof cursor]
  }
  return true
}
function valueAt(root: unknown, path: SettingsPath): unknown {
  let cursor = root
  for (const key of path) {
    if (!isRecord(cursor) && !Array.isArray(cursor)) return undefined
    cursor = cursor[key as keyof typeof cursor]
  }
  return cursor
}
function validateCandidate(candidate: Config): string | null {
  try {
    resolveConfig(candidate)
    return null
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

export class AopDeliverySettingsStore {
  private snapshot: SettingsSnapshot = {
    status: 'loading', value: undefined, base: {}, user: {}, draft: {}, revision: undefined,
    writable: false, dirty: false, saving: false, invalid: null, error: null, conflict: false,
  }
  private readonly listeners = new Set<() => void>()
  private pendingNamespace: SettingsNamespaceView | undefined
  private suppressMirror = false
  private readonly unsubscribe: (() => void) | undefined

  constructor(
    private readonly api: Pick<IApiClient, 'settings'>['settings'] | undefined,
    private readonly describe: SettingsDescribeFace | undefined,
  ) {
    this.unsubscribe = describe?.subscribe(() => {
      if (!this.suppressMirror) this.acceptMirror(this.describe?.getSnapshot())
    })
    this.acceptMirror(describe?.getSnapshot())
  }
  getSnapshot = (): SettingsSnapshot => this.snapshot
  subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener) }
  dispose(): void { this.unsubscribe?.(); this.listeners.clear() }
  private publish(next: SettingsSnapshot): void { this.snapshot = next; for (const listener of this.listeners) listener() }

  private acceptMirror(mirror: SettingsMirrorSnapshot | undefined): void {
    const namespace = mirror?.view?.namespaces.find(row => row.ns === AOP_SETTINGS_NAMESPACE)
    if (namespace === undefined) {
      if (mirror?.status === 'idle' || mirror?.status === 'loading' || mirror === undefined) {
        this.publish({ ...this.snapshot, status: 'loading', error: null })
      } else {
        this.publish({ ...this.snapshot, status: 'unavailable', writable: false, saving: false, error: mirror.error ?? 'AOP settings are unavailable in this Host' })
      }
      return
    }
    const writable = mirror?.view?.writable === true
    if (this.snapshot.dirty || this.snapshot.saving) {
      if (namespace.revision !== this.snapshot.revision) {
        this.pendingNamespace = namespace
        this.publish({ ...this.snapshot, status: 'ready', writable, conflict: true, error: 'Settings changed elsewhere; discard to load the Host version.' })
      } else if (writable !== this.snapshot.writable) {
        this.publish({ ...this.snapshot, writable })
      }
      return
    }
    this.pendingNamespace = undefined
    this.hydrate(namespace, writable)
  }

  /** Compatibility entry for focused unit fixtures; production uses the canonical describe mirror. */
  hydrate(namespace: SettingsNamespaceView | undefined, writable = this.snapshot.writable): void {
    if (namespace === undefined) {
      this.publish({ ...this.snapshot, status: 'unavailable', writable: false, saving: false, error: 'AOP settings are unavailable in this Host' })
      return
    }
    const value = isRecord(namespace.value) ? namespace.value as Config : undefined
    const base = isRecord(namespace.base) ? namespace.base as Config : {}
    const user = isRecord(namespace.user) ? namespace.user as SettingsOverrides : {}
    if (value === undefined) {
      this.publish({ ...this.snapshot, status: 'unavailable', writable: false, error: 'Host returned an invalid AOP settings namespace' })
      return
    }
    this.publish({ ...this.snapshot, status: 'ready', value: clone(value), base: clone(base), user: clone(user), draft: clone(user), revision: namespace.revision, writable, saving: false, dirty: false, invalid: null, error: null, conflict: false })
  }

  stage(path: SettingsPath, value: unknown): void {
    const draft = clone(this.snapshot.draft)
    setAt(draft as Record<string, unknown>, path, value)
    this.publish({ ...this.snapshot, draft, dirty: true, invalid: validateCandidate(this.candidate(draft)), error: null, conflict: false })
  }
  reset(path: SettingsPath): void {
    const draft = clone(this.snapshot.draft)
    unsetAt(draft as Record<string, unknown>, path)
    this.publish({ ...this.snapshot, draft, dirty: true, invalid: validateCandidate(this.candidate(draft)), error: null, conflict: false })
  }
  resetRole(role: RoleName): void { this.reset(['roles', role]) }
  resetAll(): void { this.publish({ ...this.snapshot, draft: {}, dirty: true, invalid: null, error: null, conflict: false }) }
  discard(): void {
    if (this.pendingNamespace !== undefined) {
      const pending = this.pendingNamespace
      this.pendingNamespace = undefined
      this.snapshot = { ...this.snapshot, dirty: false, saving: false }
      this.hydrate(pending, this.describe?.getSnapshot().view?.writable === true)
      return
    }
    this.publish({ ...this.snapshot, draft: clone(this.snapshot.user), dirty: false, invalid: null, error: null, conflict: false })
  }
  private candidate(draft = this.snapshot.draft): Config {
    const inherited = merge(DEFAULT_CONFIG, this.snapshot.base)
    const preview = clone(this.snapshot.value ?? inherited)
    for (const operation of diff(this.snapshot.user, draft)) {
      if (operation.op === 'set') {
        const existing = valueAt(preview, operation.path)
        const value = isRecord(existing) && isRecord(operation.value) ? merge(existing, operation.value) : operation.value
        setAt(preview as Record<string, unknown>, operation.path, value)
      } else if (hasAt(inherited, operation.path)) {
        setAt(preview as Record<string, unknown>, operation.path, valueAt(inherited, operation.path))
      } else {
        unsetAt(preview as Record<string, unknown>, operation.path)
      }
    }
    return preview
  }
  preview(): Config { return this.candidate() }
  isOverridden(path: SettingsPath): boolean { return hasAt(this.snapshot.draft, path) }
  async save(): Promise<boolean> {
    const { revision, writable, dirty, invalid } = this.snapshot
    if (!dirty || !writable || revision === undefined || invalid !== null || this.api === undefined) return false
    const ops = diff(this.snapshot.user, this.snapshot.draft)
    if (ops.length === 0) { this.discard(); return true }
    this.publish({ ...this.snapshot, saving: true, error: null, conflict: false })
    try {
      const response = await this.api.mutate({ ns: AOP_SETTINGS_NAMESPACE, ops, expectedRevision: revision })
      if (!response.result.ok) {
        const message = response.result.error.message
        this.publish({ ...this.snapshot, saving: false, error: message, conflict: /conflict|revision/i.test(message) })
        return false
      }
      this.suppressMirror = true
      try { this.describe?.acceptView(response.result.value) } finally { this.suppressMirror = false }
      const mirrorView = this.describe?.getSnapshot().view
      this.pendingNamespace = undefined
      this.hydrate(response.result.value, mirrorView?.writable ?? this.snapshot.writable)
      return true
    } catch (error) {
      this.publish({ ...this.snapshot, saving: false, error: error instanceof Error ? error.message : String(error), conflict: false })
      return false
    }
  }
}
function merge(base: unknown, over: unknown): Config {
  if (!isRecord(base) || !isRecord(over)) return clone((over ?? base) as Config)
  const result: Record<string, unknown> = clone(base)
  for (const [key, value] of Object.entries(over)) result[key] = isRecord(value) && isRecord(result[key]) ? merge(result[key], value) : clone(value)
  return result as Config
}
function diff(before: unknown, after: unknown, path: string[] = []): SettingsPathOpView[] {
  if (JSON.stringify(before) === JSON.stringify(after)) return []
  if (isRecord(before) && isRecord(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)])
    const ops: SettingsPathOpView[] = []
    for (const key of keys) {
      if (!(key in after)) ops.push({ op: 'unset', path: [...path, key] })
      else ops.push(...diff(before[key], after[key], [...path, key]))
    }
    return ops
  }
  return [{ op: 'set', path, value: clone(after) }]
}

export interface ModelCatalogSnapshot {
  status: 'idle' | 'loading' | 'ready' | 'error'
  options: readonly ModelOption[]
  failures: readonly string[]
  error: string | null
}
export class ModelCatalogStore {
  private snapshot: ModelCatalogSnapshot = { status: 'idle', options: [], failures: [], error: null }
  private readonly listeners = new Set<() => void>()
  private generation = 0
  getSnapshot = (): ModelCatalogSnapshot => this.snapshot
  subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener) }
  private publish(next: ModelCatalogSnapshot): void { this.snapshot = next; for (const listener of this.listeners) listener() }
  reset(): void { this.generation += 1; this.publish({ ...this.snapshot, status: 'idle', error: null }) }
  accept(response: unknown, generation = this.generation): void {
    if (generation !== this.generation) return
    const envelope = isRecord(response) && isRecord(response.result) ? response.result : undefined
    if (envelope !== undefined && envelope.ok !== true) throw new Error('Host rejected the model catalog request')
    const payload = envelope?.value ?? response
    const body: Record<string, unknown> = isRecord(payload) ? payload : {}
    const groups = Array.isArray(body.groups) ? body.groups : []
    const options = groups.flatMap((candidate): ModelOption[] => {
      if (!isRecord(candidate) || typeof candidate.id !== 'string' || !Array.isArray(candidate.models)) return []
      const provider = candidate.id
      const providerName = typeof candidate.name === 'string' ? candidate.name : provider
      return candidate.models.flatMap((model): ModelOption[] => {
        if (!isRecord(model) || typeof model.id !== 'string') return []
        return [{ provider, model: model.id, label: `${typeof model.name === 'string' ? model.name : model.id} — ${providerName}`, ...(typeof model.description === 'string' ? { description: model.description } : {}) }]
      })
    })
    const failures = (Array.isArray(body.failures) ? body.failures : []).flatMap((candidate): string[] => {
      if (!isRecord(candidate)) return []
      const name = typeof candidate.name === 'string' ? candidate.name : typeof candidate.id === 'string' ? candidate.id : 'Provider'
      return [`${name}: ${typeof candidate.message === 'string' ? candidate.message : 'catalog unavailable'}`]
    })
    this.publish({ status: 'ready', options, failures, error: null })
  }
  fail(error: unknown, generation = this.generation): void {
    if (generation !== this.generation) return
    this.publish({ ...this.snapshot, status: 'error', error: error instanceof Error ? error.message : String(error) })
  }
  async refresh(load: () => Promise<unknown>): Promise<void> {
    const generation = ++this.generation
    this.publish({ ...this.snapshot, status: 'loading', error: null })
    try { this.accept(await load(), generation) } catch (error) { this.fail(error, generation) }
  }
}
export type { ToolGrant, ToolPresentationMode }

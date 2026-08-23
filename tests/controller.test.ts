import { describe, expect, it, mock } from 'bun:test'
import type { SettingsNamespaceView } from '@deepseek-ai/dsh-api-remotes/client'
import { AopDeliverySettingsStore, ModelCatalogStore } from '../src/client/settings-store'
import { replaceToolGrant } from '../src/client/AopDeliveryCard'
import { DEFAULT_CONFIG } from '../src/defaults'

const namespace = {
  ns: 'aop-delivery', schema: {}, applies: 'live', secrets: [], revision: 4,
  base: { maxCycles: 8, roles: { plan: { tools: [{ name: 'read', access: 'read' }] } } },
  user: {}, value: { maxCycles: 8, roles: { plan: { tools: [{ name: 'read', access: 'read' }] } } },
} as unknown as SettingsNamespaceView
const mirror = () => {
  let current = { status: 'ready' as const, view: { writable: true, hasDocument: true, namespaces: [namespace] }, error: null }
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => current,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener) },
    ensure: async () => {},
    acceptView: (next: SettingsNamespaceView) => {
      current = { ...current, view: { ...current.view, namespaces: [next] } }
      for (const listener of listeners) listener()
    },
    setWritable: (writable: boolean) => {
      current = { ...current, view: { ...current.view, writable } }
      for (const listener of listeners) listener()
    },
  }
}

describe('AopDeliverySettingsStore', () => {
  it('replaces one inherited non-final tool while preserving the complete grant list', () => {
    const store = new AopDeliverySettingsStore()
    store.hydrate({ ...namespace, base: {}, value: structuredClone(DEFAULT_CONFIG) }, true)
    const tools = store.preview().roles?.implementation.tools ?? []
    const nextTools = replaceToolGrant(tools, 1, { name: 'renamed-grep' })
    store.stage(['roles', 'implementation', 'tools'], nextTools)
    expect(store.preview().roles?.implementation.tools.map(tool => tool.name)).toEqual([
      'read', 'renamed-grep', 'glob', 'write', 'edit', 'bash',
    ])
    expect(store.getSnapshot().draft.roles?.implementation?.tools).toHaveLength(6)
  })
  it('uses exact namespace mutation answers and stays writable across two saves', async () => {
    const answers = [
      { ...namespace, revision: 5, user: { maxCycles: 12 }, value: { ...namespace.value, maxCycles: 12 } },
      { ...namespace, revision: 6, user: { maxCycles: 13 }, value: { ...namespace.value, maxCycles: 13 } },
    ] as SettingsNamespaceView[]
    let answer = 0
    const mutate = mock(async () => ({ result: { ok: true as const, value: answers[answer++]! } }))
    const state = mirror()
    const store = new AopDeliverySettingsStore({ mutate } as never, state)
    store.stage(['maxCycles'], 12)
    await expect(store.save()).resolves.toBe(true)
    expect(store.getSnapshot()).toMatchObject({ writable: true, dirty: false, revision: 5 })
    expect(store.preview().maxCycles).toBe(12)
    store.stage(['maxCycles'], 13)
    await expect(store.save()).resolves.toBe(true)
    expect(store.getSnapshot()).toMatchObject({ writable: true, dirty: false, revision: 6 })
    expect(store.preview().maxCycles).toBe(13)
    expect(mutate).toHaveBeenCalledTimes(2)
    expect(mutate.mock.calls[1]?.[0]).toMatchObject({ expectedRevision: 5 })
  })

  it('retains a dirty draft when an external revision arrives until discard', () => {
    const state = mirror()
    const store = new AopDeliverySettingsStore(undefined, state)
    store.stage(['maxCycles'], 12)
    state.acceptView({ ...namespace, revision: 5, value: { ...namespace.value, maxCycles: 10 }, user: { maxCycles: 10 } } as SettingsNamespaceView)
    expect(store.getSnapshot().conflict).toBe(true)
    expect(store.preview().maxCycles).toBe(12)
    store.discard()
    expect(store.getSnapshot().conflict).toBe(false)
    expect(store.getSnapshot().revision).toBe(5)
  })
  it('preserves a dirty draft when the shared mirror republishes the same AOP revision', () => {
    const state = mirror()
    const store = new AopDeliverySettingsStore(undefined, state)
    store.stage(['maxCycles'], 12)
    state.acceptView({ ...namespace })
    expect(store.getSnapshot()).toMatchObject({ dirty: true, conflict: false, revision: 4 })
    expect(store.preview().maxCycles).toBe(12)
    state.setWritable(false)
    expect(store.getSnapshot()).toMatchObject({ dirty: true, conflict: false, writable: false })
  })
})

describe('ModelCatalogStore', () => {
  it('keeps the latest generation when overlapping refreshes settle out of order', async () => {
    const catalog = new ModelCatalogStore()
    const { promise: old, resolve: resolveOld } = Promise.withResolvers<unknown>()
    const first = catalog.refresh(() => old)
    await catalog.refresh(async () => ({ result: { ok: true, value: { groups: [{ id: 'new', models: [{ id: 'm' }] }], failures: [] } } }))
    resolveOld({ result: { ok: true, value: { groups: [{ id: 'old', models: [{ id: 'm' }] }], failures: [] } } })
    await first
    expect(catalog.getSnapshot().options[0]?.provider).toBe('new')
  })
})

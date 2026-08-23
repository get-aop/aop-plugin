import { describe, expect, it, mock } from 'bun:test'
import type { SettingsNamespaceView } from '@deepseek-ai/dsh-api-remotes/client'
import { apply } from '../src/client/index'
import type { AopCardFace } from '../src/client/types'
import { DEFAULT_CONFIG } from '../src/defaults'

const namespace = {
  ns: 'aop-delivery',
  schema: {},
  applies: 'live',
  secrets: [],
  value: structuredClone(DEFAULT_CONFIG),
  base: {},
  user: {},
  revision: 1,
} as unknown as SettingsNamespaceView

describe('AOP client plugin lifecycle', () => {
  it('binds the canonical mirror, keyed slot, catalog, and disposers', async () => {
    const listeners = new Set<() => void>()
    const mirror = {
      getSnapshot: () => ({
        status: 'ready' as const,
        view: { writable: true, hasDocument: true, namespaces: [namespace] },
        error: null,
      }),
      subscribe: (listener: () => void) => {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
      ensure: mock(async () => {}),
      acceptView: () => {},
    }
    const models = mock(async () => ({ result: { ok: true as const, value: { groups: [], failures: [] } } }))
    const offAdapters = mock(() => {})
    const offSettings = mock(() => {})
    const offReset = mock(() => {})
    const remoteHandlers = new Map<string, () => void>()
    let registered: { options: Record<string, unknown>; component: unknown } | undefined
    let cleanup: (() => void) | undefined
    const connection = { api: { settings: { mutate: async () => ({ result: { ok: true, value: namespace } }) }, llm: { models } } }
    const ctx = {
      get: (name: string) => name === 'connection' ? connection : undefined,
      settingsScope: { describe: () => mirror },
      remote: {
        $on: (name: string, handler: () => void) => {
          remoteHandlers.set(name, handler)
          return name === 'llm/adapters-updated' ? offAdapters : offSettings
        },
      },
      on: (_name: string, _handler: () => void) => offReset,
      effect: (factory: () => () => void) => { cleanup = factory() },
      slots: {
        inject: (name: string, register: () => void) => {
          expect(name).toBe('settings.plugin.item')
          register()
        },
        register: (options: Record<string, unknown>, component: unknown) => {
          registered = { options, component }
          return () => {}
        },
      },
    }

    apply(ctx as never)
    await Promise.resolve()

    expect(mirror.ensure).toHaveBeenCalledTimes(1)
    expect(models).toHaveBeenCalledTimes(1)
    expect([...remoteHandlers.keys()]).toEqual(['llm/adapters-updated', 'settings/document-updated'])
    expect(registered?.options).toMatchObject({ name: 'settings.plugin.item', key: 'aop-delivery', priority: 50 })
    const face = (registered?.options.inject as (() => AopCardFace))()
    expect(face.settings.getSnapshot()).toMatchObject({ status: 'ready', writable: true, revision: 1 })

    cleanup?.()
    expect(offAdapters).toHaveBeenCalledTimes(1)
    expect(offSettings).toHaveBeenCalledTimes(1)
    expect(offReset).toHaveBeenCalledTimes(1)
  })
})

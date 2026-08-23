import { describe, expect, it } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { AopDeliveryCard } from '../src/client/AopDeliveryCard'
import { AopDeliverySettingsStore, ModelCatalogStore } from '../src/client/settings-store'
import type { Config } from '../src/types'
import type { SettingsNamespaceView } from '@deepseek-ai/dsh-api-remotes/client'

const descriptor = (overrides: Partial<SettingsNamespaceView> = {}): SettingsNamespaceView => ({
  ns: 'aop-delivery', schema: {}, applies: 'live', secrets: [], value: {}, revision: 1,
  ...overrides,
} as SettingsNamespaceView)
const valueWith = (value: Config): SettingsNamespaceView => descriptor({ value })

function cardHtml(settings: AopDeliverySettingsStore, catalog = new ModelCatalogStore()): string {
  return renderToString(<AopDeliveryCard settings={settings} catalog={catalog} />)
}

describe('AopDeliveryCard rendering', () => {
  it('renders hydrated workflow settings into labeled inputs', () => {
    const store = new AopDeliverySettingsStore()
    store.hydrate(valueWith({ subagentProvider: 'spawn', maxCycles: 12 }), true)
    const html = cardHtml(store)
    expect(html).toContain('id="aop-subagent-provider" value="spawn"')
    expect(html).toContain('id="aop-maxCycles" value="12"')
    expect(html).toContain('Workflow policy')
  })
  it('renders every role section with an accordion trigger and inherited badge', () => {
    const store = new AopDeliverySettingsStore()
    store.hydrate(valueWith({}), true)
    const html = cardHtml(store)
    for (const label of ['Plan', 'Implementation', 'Review', 'QA']) {
      expect(html).toContain(label)
      expect(html).toContain('data-slot="accordion-trigger"')
    }
    expect(html).toContain('Inherited')
  })
  it('shows the loading status while the store has not hydrated', () => {
    const store = new AopDeliverySettingsStore()
    const html = cardHtml(store)
    expect(html).toContain('role="status"')
    expect(html).toContain('Loading settings')
  })
  it('shows a destructive unavailable alert for an unavailable namespace', () => {
    const store = new AopDeliverySettingsStore()
    store.hydrate(undefined)
    const html = cardHtml(store)
    expect(html).toContain('Settings unavailable')
    expect(html).toContain('role="alert"')
  })
  it('shows the read-only alert and keeps the save button disabled when not writable', () => {
    const store = new AopDeliverySettingsStore()
    store.hydrate(descriptor(), false)
    const html = cardHtml(store)
    expect(html).toContain('Read-only')
    expect(html).toContain('Settings are read-only in this Host.')
    expect(html).toMatch(/Save changes<\/button>/)
    const saveButton = html.slice(0, html.indexOf('Save changes</button>'))
    expect(saveButton.slice(saveButton.lastIndexOf('<button'))).toContain('disabled=""')
  })
  it('surfaces validation failures from the store', () => {
    const store = new AopDeliverySettingsStore()
    store.hydrate(valueWith({}), true)
    store.stage(['maxCycles'], 0)
    const html = cardHtml(store)
    expect(html).toContain('Validation')
    expect(html).toContain('maxCycles must be a positive safe integer')
  })
  it('surfaces a revision conflict after a rejected save', async () => {
    const api = {
      mutate: async () => ({ result: { ok: false as const, error: { message: 'revision conflict' } } }),
    }
    const store = new AopDeliverySettingsStore(api as never)
    store.hydrate(valueWith({}), true)
    store.stage(['subagentProvider'], 'x')
    expect(await store.save()).toBe(false)
    const html = cardHtml(store)
    expect(html).toContain('Conflict')
    expect(html).toContain('Settings changed elsewhere.')
  })
  it('shows a catalog failure notice when the model catalog errors', () => {
    const store = new AopDeliverySettingsStore()
    store.hydrate(valueWith({}), true)
    const catalog = new ModelCatalogStore()
    catalog.fail('boom')
    const html = cardHtml(store, catalog)
    expect(html).toContain('Model catalog unavailable')
    expect(html).toContain('Custom provider/model routes remain available.')
  })
  it('renders controls through the vendored shadcn component contracts', () => {
    const store = new AopDeliverySettingsStore()
    store.hydrate(valueWith({
      roles: { qa: { tools: [{ name: 'browser_navigate', access: 'read', browserNavigation: true }] } },
    }), true)
    const html = cardHtml(store)
    expect(html).toContain('data-slot="select-trigger"')
    expect(html).toContain('data-slot="checkbox"')
    expect(html).toContain('data-slot="button"')
    expect(html).toContain('data-slot="card"')
    expect(html).toContain('data-aop-delivery')
  })
})

/** Harness lazy-module client entry. */
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import type { ConnectionHandle, IApiClient } from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings-plugins/client'
import { AopDeliveryCard } from './AopDeliveryCard'
import { AopDeliverySettingsStore, ModelCatalogStore, AOP_SETTINGS_NAMESPACE } from './settings-store'
import styles from './styles.css'

const installStyles = (): void => {
  if (typeof document === 'undefined' || document.querySelector('style[data-aop-delivery-styles]')) return
  const node = document.createElement('style')
  node.dataset.aopDeliveryStyles = 'true'
  node.textContent = styles
  document.head.appendChild(node)
}

installStyles()

export * from './types'
export * from './settings-store'
export { AopDeliveryCard } from './AopDeliveryCard'
export const inject = ['slots', 'connection', 'remote', 'settingsScope']

export function apply(ctx: ClientContext): void {
  const connection = ctx.get('connection') as ConnectionHandle
  const settingsApi: IApiClient['settings'] = connection.api.settings
  const describe = ctx.settingsScope.describe()
  const settings = new AopDeliverySettingsStore(settingsApi, describe)
  const catalog = new ModelCatalogStore()
  const refreshCatalog = (): void => {
    void catalog.refresh(async () => connection.api.llm.models({}))
  }

  void describe.ensure()
  refreshCatalog()
  const offAdapters = ctx.remote.$on('llm/adapters-updated', refreshCatalog)
  const offSettings = ctx.remote.$on('settings/document-updated', refreshCatalog)
  const offReset = ctx.on('connection/reset', () => {
    catalog.reset()
    refreshCatalog()
  })

  ctx.effect(() => () => {
    offAdapters()
    offSettings()
    offReset()
    settings.dispose()
  }, 'aop settings invalidations')

  ctx.slots.inject('settings.plugin.item', () => ctx.slots.register({
    name: 'settings.plugin.item',
    key: AOP_SETTINGS_NAMESPACE,
    priority: 50,
    inject: () => ({ settings, catalog }),
  }, AopDeliveryCard))
}

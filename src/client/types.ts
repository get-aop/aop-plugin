import type { RoleName, ToolGrant, ToolPresentationMode } from '../types'
import type { AopDeliverySettingsStore, ModelCatalogStore, SettingsSnapshot } from './settings-store'

export interface AopCardProps {
  settings: AopDeliverySettingsStore
  catalog: ModelCatalogStore
}
export interface CardFieldState { path: readonly string[]; value: unknown; overridden: boolean; invalid: boolean }
export interface AopCardState extends SettingsSnapshot {
  catalogStatus: 'idle' | 'loading' | 'ready' | 'error'
}
export interface AopCardFace {
  settings: AopDeliverySettingsStore
  catalog: ModelCatalogStore
  hooks: { aopCard: { getSnapshot: () => AopCardState; subscribe: (listener: () => void) => () => void } }
}
export type { RoleName, ToolGrant, ToolPresentationMode }

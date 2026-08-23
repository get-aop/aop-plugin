import type { Config, RoleConfig, RoleName, ToolGrant } from './types'

export const AOP_SETTINGS_NAMESPACE = 'aop-delivery'
export const ROLE_NAMES: readonly RoleName[] = ['plan', 'implementation', 'review', 'qa']
export const AOP_DEFAULTS = {
  subagentProvider: 'spawn',
  maxCycles: 8,
  maxFindings: 64,
  maxArtifactChars: 32_768,
  maxResultChars: 262_144,
  runTimeoutMs: 3_600_000,
  phaseTimeoutMs: 1_800_000,
} as const

const readTools = (): ToolGrant[] => [
  { name: 'read', access: 'read' },
  { name: 'grep', access: 'read' },
  { name: 'glob', access: 'read' },
]

const implementationTools = (): ToolGrant[] => [
  ...readTools(),
  { name: 'write', access: 'write' },
  { name: 'edit', access: 'write' },
  { name: 'bash', access: 'write' },
]

const qaTools = (): ToolGrant[] => [
  { name: 'read', access: 'read' },
  { name: 'browser_navigate', access: 'read', browserNavigation: true },
  { name: 'browser_snapshot', access: 'read', browserEvidence: true },
  { name: 'browser_click', access: 'read', browserEvidence: true },
  { name: 'browser_fill', access: 'read', browserEvidence: true },
]

export const DEFAULT_ROLES: Record<RoleName, RoleConfig> = {
  plan: { tools: readTools() },
  implementation: { toolPresentation: 'native', tools: implementationTools() },
  review: { tools: readTools() },
  qa: { tools: qaTools() },
}

export const DEFAULT_CONFIG: Config = {
  ...AOP_DEFAULTS,
  roles: DEFAULT_ROLES,
}

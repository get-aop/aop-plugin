import { AOP_DEFAULTS, DEFAULT_CONFIG, DEFAULT_ROLES, ROLE_NAMES } from './defaults'
import type { Config, RoleConfig, RoleName, ToolAccess, ToolGrant, ToolPresentationMode } from './types'

export interface ResolvedRoleConfig {
  readonly provider?: string
  readonly model?: string
  readonly toolPresentation?: ToolPresentationMode
  readonly tools: readonly ToolGrant[]
  readonly toolAccess: Readonly<Record<string, ToolAccess>>
}

export interface ResolvedConfig {
  readonly subagentProvider: string
  readonly maxCycles: number
  readonly maxFindings: number
  readonly maxArtifactChars: number
  readonly maxResultChars: number
  readonly runTimeoutMs: number
  readonly phaseTimeoutMs: number
  readonly roles: Readonly<Record<RoleName, ResolvedRoleConfig>>
}

export function normalizedText(value: string, propertyName: string): string {
  if (value.length === 0 || value !== value.trim()) throw new TypeError(`${propertyName} must be a non-empty normalized string`)
  return value
}

export function positiveInteger(value: number, propertyName: string): number {
  if (!Number.isSafeInteger(value) || value < 1) throw new TypeError(`${propertyName} must be a positive safe integer`)
  return value
}

function roleValue(role: RoleName, config: Partial<RoleConfig> | undefined): RoleConfig {
  return { ...DEFAULT_ROLES[role], ...(config ?? {}), tools: config?.tools ?? DEFAULT_ROLES[role].tools }
}

export function resolveRole(role: RoleName, input?: Partial<RoleConfig>): ResolvedRoleConfig {
  const config = roleValue(role, input)
  const provider = config.provider === undefined ? undefined : normalizedText(config.provider, `${role}.provider`)
  const model = config.model === undefined ? undefined : normalizedText(config.model, `${role}.model`)
  if (model !== undefined && provider === undefined) throw new TypeError(`${role}.model requires ${role}.provider so the preflight route check can run`)
  const toolPresentation = config.toolPresentation
  if (toolPresentation !== undefined && !['native', 'code', 'both'].includes(toolPresentation)) throw new TypeError(`${role}.toolPresentation must be native, code, or both`)
  if (role !== 'implementation' && toolPresentation !== undefined && toolPresentation !== 'native') throw new TypeError(`${role}.toolPresentation must be native for evaluator roles`)
  const tools = config.tools.map((tool, index): ToolGrant => {
    const name = normalizedText(tool.name, `${role}.tools[${index}].name`)
    const access: unknown = tool.access
    if (access !== 'read' && access !== 'write') throw new TypeError(`${role}.tools[${index}].access must be read or write`)
    if (tool.browserEvidence !== undefined && typeof tool.browserEvidence !== 'boolean') throw new TypeError(`${role}.tools[${index}].browserEvidence must be a boolean`)
    if (tool.browserNavigation !== undefined && typeof tool.browserNavigation !== 'boolean') throw new TypeError(`${role}.tools[${index}].browserNavigation must be a boolean`)
    if (role !== 'implementation' && access === 'write') throw new TypeError(`${role}.tools cannot grant write access`)
    if (role !== 'qa' && (tool.browserEvidence === true || tool.browserNavigation === true)) throw new TypeError(`${role}.tools cannot grant browser evidence`)
    if (tool.browserNavigation === true && tool.browserEvidence === true) throw new TypeError(`${role}.tools[${index}] cannot be both browserNavigation and browserEvidence`)
    return { name, access, ...(tool.browserEvidence === true ? { browserEvidence: true } : {}), ...(tool.browserNavigation === true ? { browserNavigation: true } : {}) }
  })
  if (new Set(tools.map(tool => tool.name)).size !== tools.length) throw new TypeError(`${role}.tools must not contain duplicates`)
  if ((role === 'plan' || role === 'review') && !tools.some(tool => tool.access === 'read')) throw new TypeError(`${role}.tools must include at least one read grant`)
  if (role === 'implementation' && !tools.some(tool => tool.access === 'write')) throw new TypeError('implementation.tools must include at least one write grant')
  if (role === 'qa' && !tools.some(tool => tool.browserEvidence === true)) throw new TypeError('qa.tools must include at least one browserEvidence grant')
  if (role === 'qa' && tools.filter(tool => tool.browserNavigation === true).length !== 1) throw new TypeError('qa.tools must include exactly one browserNavigation grant')
  return { ...(provider === undefined ? {} : { provider }), ...(model === undefined ? {} : { model }), toolPresentation: role === 'implementation' ? toolPresentation : 'native', tools, toolAccess: Object.fromEntries(tools.map(tool => [tool.name, tool.access])) }
}

export function resolveConfig(input?: Config | null): ResolvedConfig {
  const config = input ?? DEFAULT_CONFIG
  const subagentProvider = normalizedText(config.subagentProvider ?? AOP_DEFAULTS.subagentProvider, 'subagentProvider')
  const maxCycles = positiveInteger(config.maxCycles ?? AOP_DEFAULTS.maxCycles, 'maxCycles')
  const maxFindings = positiveInteger(config.maxFindings ?? AOP_DEFAULTS.maxFindings, 'maxFindings')
  const maxArtifactChars = positiveInteger(config.maxArtifactChars ?? AOP_DEFAULTS.maxArtifactChars, 'maxArtifactChars')
  const maxResultChars = positiveInteger(config.maxResultChars ?? AOP_DEFAULTS.maxResultChars, 'maxResultChars')
  const runTimeoutMs = positiveInteger(config.runTimeoutMs ?? AOP_DEFAULTS.runTimeoutMs, 'runTimeoutMs')
  const phaseTimeoutMs = positiveInteger(config.phaseTimeoutMs ?? AOP_DEFAULTS.phaseTimeoutMs, 'phaseTimeoutMs')
  const minimumResultChars = maxArtifactChars * (ROLE_NAMES.length + 1) + 1_024
  if (!Number.isSafeInteger(minimumResultChars) || maxResultChars < minimumResultChars) throw new TypeError(`maxResultChars must be at least ${minimumResultChars} for maxArtifactChars ${maxArtifactChars}`)
  const roles = Object.fromEntries(ROLE_NAMES.map(role => [role, resolveRole(role, config.roles?.[role])])) as Record<RoleName, ResolvedRoleConfig>
  return { subagentProvider, maxCycles, maxFindings, maxArtifactChars, maxResultChars, runTimeoutMs, phaseTimeoutMs, roles }
}

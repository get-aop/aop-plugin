/** Authoritative AOP settings defaults, schema, and runtime resolution. */
import z from '@deepseek-ai/schemastery'
import type { Config, RoleConfig } from './types'
import {
  AOP_DEFAULTS,
  DEFAULT_ROLES,
} from './defaults'

export {
  AOP_DEFAULTS,
  AOP_SETTINGS_NAMESPACE,
  DEFAULT_CONFIG,
  DEFAULT_ROLES,
  ROLE_NAMES,
} from './defaults'
export {
  normalizedText,
  positiveInteger,
  resolveConfig,
  resolveRole,
} from './config-validation'
export type { ResolvedConfig, ResolvedRoleConfig } from './config-validation'

const toolGrantSchema = z.object({
  name: z.string().required(),
  access: z.union(['read', 'write'] as const).required(),
  browserEvidence: z.boolean(),
  browserNavigation: z.boolean(),
})
const roleConfigSchema = z.object({
  provider: z.string(),
  model: z.string(),
  toolPresentation: z.union(['native', 'code', 'both'] as const),
  tools: z.array(toolGrantSchema).required(),
}) as unknown as Schemastery<Partial<RoleConfig>, RoleConfig>
/** Schema shared by Cordis entry config and the aop-delivery settings namespace. */
export const AopDeliveryConfigSchema = z.object({
  subagentProvider: z.string().default(AOP_DEFAULTS.subagentProvider),
  maxCycles: z.number().step(1).min(1).max(Number.MAX_SAFE_INTEGER).default(AOP_DEFAULTS.maxCycles),
  maxFindings: z.number().step(1).min(1).max(Number.MAX_SAFE_INTEGER).default(AOP_DEFAULTS.maxFindings),
  maxArtifactChars: z.number().step(1).min(1).max(Number.MAX_SAFE_INTEGER).default(AOP_DEFAULTS.maxArtifactChars),
  maxResultChars: z.number().step(1).min(1).max(Number.MAX_SAFE_INTEGER).default(AOP_DEFAULTS.maxResultChars),
  runTimeoutMs: z.number().step(1).min(1).max(Number.MAX_SAFE_INTEGER).default(AOP_DEFAULTS.runTimeoutMs),
  phaseTimeoutMs: z.number().step(1).min(1).max(Number.MAX_SAFE_INTEGER).default(AOP_DEFAULTS.phaseTimeoutMs),
  roles: z.object({
    plan: roleConfigSchema.default(DEFAULT_ROLES.plan),
    implementation: roleConfigSchema.default(DEFAULT_ROLES.implementation),
    review: roleConfigSchema.default(DEFAULT_ROLES.review),
    qa: roleConfigSchema.default(DEFAULT_ROLES.qa),
  }).default(DEFAULT_ROLES),
})


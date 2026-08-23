/**
 * AOP Software Delivery Workflow Plugin for DeepSeek Harness / Cordis.
 * Automated multi-agent workflow: Plan -> Implementation -> Review -> Browser QA loops.
 *
 * @module @get-aop/aop-plugin
 */

import type { Context } from '@deepseek-ai/cordis'
import { installSettingsSection, settingsNamespace } from '@deepseek-ai/dsh-settings'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import { boundContextSummary, createUserMessage } from '@deepseek-ai/dsh-llm'
import type { JsonValue, Session } from '@deepseek-ai/dsh-session'
import { defineTool, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import type { ToolCallView, ToolResultView } from '@deepseek-ai/dsh-tools'
import type { WorkflowAgentInfo, WorkflowResult, WorkflowRun, WorkflowRunInfo } from '@deepseek-ai/dsh-workflow'
import type { CommandInvocation } from '@deepseek-ai/dsh-commands'
import type {} from '@deepseek-ai/dsh-subagent'
import type {} from '@deepseek-ai/dsh-system-prompt'
import { AOP_DELIVERY_WORKFLOW_SCRIPT } from './script'
import {
  AOP_DEFAULTS,
  AOP_SETTINGS_NAMESPACE,
  AopDeliveryConfigSchema,
  DEFAULT_CONFIG,
  DEFAULT_ROLES,
  ROLE_NAMES,
  normalizedText,
  positiveInteger,
  resolveConfig,
  type ResolvedConfig,
} from './config'
import type {
  Config as ConfigInterface,
  DeliveryCallArgs,
  DeliveryCycles,
  DeliveryFinding,
  DeliveryStage,
  DeliveryTerminalFailure,
  DeliveryTerminalResult,
  RoleConfig,
  RoleName,
  ToolAccess,
  ToolGrant,
} from './types'
export interface Config extends ConfigInterface {}
export type {
  DeliveryCallArgs,
  DeliveryCycles,
  DeliveryFinding,
  DeliveryStage,
  DeliveryTerminalFailure,
  DeliveryTerminalResult,
  RoleConfig,
  RoleName,
  ToolAccess,
  ToolGrant,
}
export { AOP_DELIVERY_WORKFLOW_SCRIPT } from './script'
/** Schemastery schema shared by Cordis entry config and the Host settings namespace. */
export const Config = AopDeliveryConfigSchema
export { AOP_DEFAULTS, AOP_SETTINGS_NAMESPACE, AopDeliveryConfigSchema, DEFAULT_CONFIG, DEFAULT_ROLES, resolveConfig }
export const name = 'aop-delivery-workflow'
type WorkflowChildValidationInfo = WorkflowAgentInfo & {
  readonly localAgent: Agent | undefined
  readonly sessionStartSeq: number | undefined
}


const TOOL_ERROR_PREFIX = 'Error: '
const PERSONAS: Readonly<Record<RoleName, string>> = {
  plan: 'You are the delivery planner. Inspect the repository and produce a decision-complete plan. Never modify files.',
  implementation: 'You are the sole implementation role. Modify the shared workspace, address every supplied finding, and verify the changed behavior.',
  review: 'You are an adversarial code reviewer. Read the objective, accepted plan, implementation report, actual code, and call sites. Never modify files; pass only with zero findings.',
  qa: 'You are an independent browser QA engineer. Use the provided browser tools against the QA target URL (given or discovered from the workspace and plan), verify observable acceptance criteria, and never modify source files.',
}

const WORKFLOW_META = {
  name: 'aop-delivery-workflow',
  description: 'Plan, implement, review, browser-test, and optionally ship one delivery objective with evaluator feedback loops.',
  phases: [
    { title: 'Plan' },
    { title: 'Implementation' },
    { title: 'Review' },
    { title: 'QA' },
  ],
}

const DESCRIPTION = 'Run an AOP software delivery workflow for one implementation objective. A planner creates an accepted plan, the implementation role changes the shared workspace, an independent reviewer returns every finding to implementation until review passes, and browser QA returns product defects through implementation and review before completion. In yolo mode a ship pass then opens a pull request, verifies CI, fixes issues, and merges automatically.'

const OUTPUT_PROPERTIES = {
  runId: { type: 'string', required: true },
  agentsStarted: { type: 'integer', required: true },
  result: { type: 'json', required: true },
} as const

/**
 * Fail before the workflow starts when a role names a provider/model route the
 * deployment does not serve, so a misconfigured evaluator surfaces as an
 * immediate, readable error instead of a later "child failed" terminal.
 *
 * exact-model lookup — rather than the advisory catalog, so pass-through
 * adapters that serve unlisted model ids are not falsely rejected.
 */
export const inject = ['tools', 'workflowEngine', 'subagents', 'systemPrompt', 'sessions', 'commands', 'llm']
async function preflightRoleModels(ctx: Context, roles: ResolvedConfig['roles'], signal?: AbortSignal): Promise<void> {
  for (const role of ROLE_NAMES) {
    const route = roles[role]
    if (route.provider === undefined) continue
    if (route.model === undefined) {
      // Provider-only route: the deployment default model applies. Check only
      // that the provider route is registered at all.
      try {
        await ctx.llm.listModels(route.provider)
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error)
        throw new Error(`Role "${role}" provider "${route.provider}" failed its registration check: ${message}`)
      }
      continue
    }
    try {
      await ctx.llm.resolveModelInfo(route.provider, route.model, signal)
    } catch (error: unknown) {
      const code = isRecord(error) && typeof error['code'] === 'string' ? `${error['code']}: ` : ''
      const message = error instanceof Error ? error.message : String(error)
      let available = ''
      try {
        const models = await ctx.llm.listModels(route.provider)
        if (models.length > 0) available = ` (available: ${models.map(model => model.id).join(', ')})`
      } catch {
        // Provider is not registered at all: nothing to list.
      }
      throw new Error(`Role "${role}" route ${route.provider}/${route.model} is not served by this deployment: ${code}${message}${available}`)
    }
  }
}

function validateProvider(ctx: Context, providerName: string, roles: ResolvedConfig['roles']): void {
  const provider = ctx.subagents.getProvider(providerName)
  if (provider === undefined) throw new Error(`Delivery subagent provider "${providerName}" is not registered`)
  const missing = [
    ...(provider.sessionBacked === true ? [] : ['sessionBacked']),
    ...(provider.capabilities.outputSchema === true ? [] : ['outputSchema']),
    ...(provider.capabilities.persona === true ? [] : ['persona']),
    ...(provider.capabilities.toolFilter === true ? [] : ['toolFilter']),
    ...(provider.capabilities.toolAccess === true ? [] : ['toolAccess']),
    ...(ROLE_NAMES.some(role => roles[role].toolPresentation !== undefined)
      && provider.capabilities.toolPresentation !== true ? ['toolPresentation'] : []),
  ]
  if (missing.length > 0) {
    throw new Error(`AOP requires the latest Harness source; published 0.1.0-rc.8 is missing ${missing.join(', ')} on subagent provider "${providerName}"`)
  }
  if (provider.inheritsParentContext) throw new Error(`Delivery subagent provider "${providerName}" inherits parent context; delivery roles require fresh children`)
}

function validateRoleTools(ctx: Context, parent: NonNullable<Parameters<typeof ctx.tools.schemas>[0]>, roles: ResolvedConfig['roles']): void {
  for (const role of ROLE_NAMES) {
    for (const tool of roles[role].tools) {
      if (tool.name === 'aop_delivery' || tool.name === 'delivery_workflow') {
        throw new Error(`${role}.tools cannot include ${tool.name}`)
      }
      const definition = ctx.tools.get(tool.name, parent)
      if (definition === undefined) throw new Error(`${role}.tools names unavailable tool "${tool.name}"`)
      if (definition.workspaceAccess === undefined) {
        throw new Error(`${role}.tools names tool "${tool.name}" without a workspaceAccess classification`)
      }
      if (definition.workspaceAccess !== tool.access) {
        throw new Error(`${role}.tools classifies "${tool.name}" as ${tool.access}, but the tool declares ${definition.workspaceAccess}`)
      }
    }
  }
}

function resolveMaxCycles(requested: number | undefined, ceiling: number): number {
  const value = positiveInteger(requested ?? ceiling, 'delivery maxCycles')
  if (value > ceiling) throw new TypeError(`Delivery maxCycles ${value} exceeds the deployment ceiling ${ceiling}`)
  return value
}

function resolveShipMode(mode: unknown): boolean {
  if (mode === undefined || mode === 'standard') return false
  if (mode === 'yolo') return true
  throw new TypeError('mode must be standard or yolo')
}

function validateQaUrl(value: string): string {
  const normalized = normalizedText(value, 'qaUrl')
  let url: URL
  try {
    url = new URL(normalized)
  } catch (error: unknown) {
    throw new TypeError(`qaUrl must be an absolute HTTP(S) URL: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new TypeError('qaUrl must use http: or https:')
  return url.href
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readCycles(value: unknown, maxCycles: number): DeliveryCycles {
  if (!isRecord(value) || Object.keys(value).sort().join(',') !== 'implementation,qa,review') throw new Error('Delivery workflow returned malformed cycle counts')
  const implementation = value['implementation']
  const review = value['review']
  const qa = value['qa']
  if (typeof implementation !== 'number' || !Number.isSafeInteger(implementation) || implementation < 0
    || typeof review !== 'number' || !Number.isSafeInteger(review) || review < 0
    || typeof qa !== 'number' || !Number.isSafeInteger(qa) || qa < 0
    || implementation > maxCycles || review > implementation || qa > review) throw new Error('Delivery workflow returned invalid cycle counts')
  return { implementation, review, qa }
}

const DELIVERY_STAGES = [...ROLE_NAMES, 'ship']

function readTerminalResult(value: unknown, maxCycles: number, shipMode: boolean): DeliveryTerminalResult {
  if (!isRecord(value) || typeof value['status'] !== 'string') throw new Error('Delivery workflow returned a malformed terminal result')
  const cycles = readCycles(value['cycles'], maxCycles)
  if (value['status'] === 'completed') {
    const keys = ['cycles', 'implementation', 'plan', 'qa', 'review', 'status', ...(shipMode ? ['ship'] : [])]
    if (Object.keys(value).sort().join(',') !== keys.sort().join(',')
      || cycles.implementation < 1 || cycles.review !== cycles.implementation || cycles.qa < 1
      || !isRecord(value['review']) || value['review']['status'] !== 'pass'
      || !isRecord(value['qa']) || value['qa']['status'] !== 'pass'
      || (shipMode && (!isRecord(value['ship']) || value['ship']['status'] !== 'shipped'))) {
      throw new Error('Delivery workflow returned an invalid completed result')
    }
    return {
      status: 'completed',
      cycles,
      plan: value['plan'],
      implementation: value['implementation'],
      review: value['review'],
      qa: value['qa'],
      ...(shipMode ? { ship: value['ship'] } : {}),
    }
  }
  if (!['blocked', 'cycle-limit', 'stage-failed'].includes(value['status'])
    || Object.keys(value).sort().join(',') !== 'cycles,message,pendingFindings,stage,status'
    || !(shipMode ? DELIVERY_STAGES : ROLE_NAMES as readonly string[]).includes(value['stage'] as string)
    || typeof value['message'] !== 'string' || value['message'].length === 0
    || !Array.isArray(value['pendingFindings'])) throw new Error('Delivery workflow returned an invalid failure result')
  return {
    status: value['status'] as DeliveryTerminalFailure['status'],
    stage: value['stage'] as DeliveryStage,
    message: value['message'],
    cycles,
    pendingFindings: value['pendingFindings'] as DeliveryFinding[],
  }
}

function workflowError(result: WorkflowResult): string | undefined {
  switch (result.stopReason) {
    case 'completed': return undefined
    case 'cancelled': return `Delivery workflow was cancelled${result.error === undefined ? '' : ` (${result.error})`}`
    case 'error': return `Delivery workflow failed: ${result.error ?? 'unknown error'} — this is a workflow infrastructure fault; do not retry and do not debug harness internals, report it to the human.`
  }
}

function renderSuccess(result: unknown): string {
  return `AOP delivery workflow completed.\nFinal evidence:\n${JSON.stringify(result)}`
}

function renderFailure(result: DeliveryTerminalFailure): string {
  return `AOP delivery workflow ${result.status} at ${result.stage}: ${result.message}\nPending findings:\n${JSON.stringify(result.pendingFindings)}\nThis is a terminal workflow outcome. Report it to the human; do not re-invoke aop_delivery for the same objective.`
}

function requireBoundedResult(text: string, maxChars: number): string {
  if (text.length > maxChars) throw new Error(`Delivery workflow result exceeds maxResultChars (${text.length} > ${maxChars})`)
  return text
}

function boundedError(error: unknown, maxChars: number): Error {
  let message: string
  try {
    message = error instanceof Error ? error.message : String(error)
  } catch {
    message = '<unprintable workflow error>'
  }
  const available = Math.max(0, maxChars - TOOL_ERROR_PREFIX.length)
  return new Error(message.length > available ? message.slice(0, available) : message)
}

function matchesTargetUrl(argumentsValue: unknown, targetUrl: string): boolean {
  let parsed: unknown = argumentsValue
  if (typeof argumentsValue === 'string') {
    try {
      parsed = JSON.parse(argumentsValue)
    } catch {
      return false
    }
  }
  if (!isRecord(parsed) || typeof parsed['url'] !== 'string') return false
  try {
    return new URL(parsed['url']).href === targetUrl
  } catch {
    return false
  }
}

interface QaEvidenceObservation {
  readonly attemptedTargetNavigation: boolean
  readonly failedTargetNavigation: boolean
  readonly successfulTargetNavigation: boolean
  readonly successfulEvidenceAfterNavigation: boolean
}

interface NavigationCall {
  readonly target: boolean
}

interface EvidenceCall {
  readonly targetNavigationAt: number | undefined
  invalidated: boolean
}

interface QaVerdict {
  readonly status: 'pass' | 'changes-required' | 'blocked'
  readonly discoveredUrl: string
}

function qaVerdictFromChildResult(result: unknown): QaVerdict | undefined {
  if (!isRecord(result) || result['stopReason'] !== 'completed') return undefined
  const structured = result['structured']
  if (!isRecord(structured)) return undefined
  const status = structured['status']
  if (status !== 'pass' && status !== 'changes-required' && status !== 'blocked') return undefined
  const discoveredUrl = typeof structured['discoveredUrl'] === 'string' ? structured['discoveredUrl'] : ''
  return { status, discoveredUrl }
}

function inspectQaEvidence(
  session: Session,
  navigationTool: string,
  evidenceTools: ReadonlySet<string>,
  targetUrl: string,
): QaEvidenceObservation {
  const navigationCalls = new Map<string, NavigationCall>()
  const evidenceCalls = new Map<string, EvidenceCall>()
  const state = {
    attemptedTargetNavigation: false,
    failedTargetNavigation: false,
    successfulTargetNavigation: false,
    successfulEvidenceAfterNavigation: false,
    successfulNavigationAt: undefined as number | undefined,
  }
  const recordNavigationStart = (callId: string, argumentsValue: unknown): void => {
    // Evidence is always pinned to one concrete target: the explicit qaUrl, or
    // the discoveredUrl the QA child declared. A navigation to anything else
    // cannot certify evidence about the deliverable.
    const target = matchesTargetUrl(argumentsValue, targetUrl)
    navigationCalls.set(callId, { target })
    if (target) state.attemptedTargetNavigation = true
    state.successfulTargetNavigation = false
    state.successfulNavigationAt = undefined
    state.successfulEvidenceAfterNavigation = false
    for (const evidence of evidenceCalls.values()) evidence.invalidated = true
  }
  const settleNavigation = (callId: string, isError: boolean, index: number): void => {
    const navigation = navigationCalls.get(callId)
    if (navigation === undefined) return
    navigationCalls.delete(callId)
    if (isError) {
      if (navigation.target) state.failedTargetNavigation = true
      return
    }
    if (navigation.target) {
      state.failedTargetNavigation = false
      state.successfulTargetNavigation = true
      state.successfulNavigationAt = index
    } else {
      state.successfulTargetNavigation = false
      state.successfulNavigationAt = undefined
    }
    state.successfulEvidenceAfterNavigation = false
  }
  const settleEvidence = (callId: string, isError: boolean, index: number): void => {
    const evidence = evidenceCalls.get(callId)
    if (evidence === undefined) return
    evidenceCalls.delete(callId)
    if (isError
      || evidence.invalidated
      || evidence.targetNavigationAt === undefined
      || !state.successfulTargetNavigation
      || state.successfulNavigationAt !== evidence.targetNavigationAt
      || navigationCalls.size !== 0
      || index <= evidence.targetNavigationAt) return
    state.successfulEvidenceAfterNavigation = true
  }
  const liveEvents = session.events.slice(session.firstLiveSeq)
  for (const [index, event] of liveEvents.entries()) {
    if (event.type === 'tool/call') {
      if (event.data.name === navigationTool) recordNavigationStart(event.data.callId, event.data.arguments)
      if (evidenceTools.has(event.data.name)) {
        evidenceCalls.set(event.data.callId, {
          targetNavigationAt: state.successfulTargetNavigation ? state.successfulNavigationAt : undefined,
          invalidated: navigationCalls.size !== 0,
        })
      }
    } else if (event.type === 'tool/result') {
      const callId = event.data.message.source.callId
      const isError = event.data.message.content[0].isError === true
      settleNavigation(callId, isError, index)
      settleEvidence(callId, isError, index)
    }
  }
  return state
}

function validateQaEvidence(
  session: Session,
  navigationTool: string,
  evidenceTools: ReadonlySet<string>,
  qaUrl: string | undefined,
  status: 'pass' | 'changes-required' | 'blocked',
  discoveredUrl: string,
): void {
  // Discovery mode: an honest "no deliverable target is discoverable" blocker
  // needs no navigation evidence — there is nothing to navigate to.
  if (qaUrl === undefined && status === 'blocked' && discoveredUrl === '') return
  let targetUrl: string
  if (qaUrl !== undefined) {
    targetUrl = qaUrl
    // With an explicit target the artifact must name the URL that was tested.
    if (discoveredUrl !== '') {
      let matches = false
      try {
        matches = new URL(discoveredUrl).href === qaUrl
      } catch {
        // fall through to the mismatch error
      }
      if (!matches) {
        throw new Error(`QA child "${session.id}" reported a discoveredUrl that does not match qaUrl`)
      }
    }
  } else {
    let parsed: URL
    try {
      parsed = new URL(discoveredUrl)
    } catch {
      throw new Error(`QA child "${session.id}" reported an invalid discoveredUrl`)
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`QA child "${session.id}" reported an invalid discoveredUrl`)
    }
    targetUrl = parsed.href
  }
  const observation = inspectQaEvidence(session, navigationTool, evidenceTools, targetUrl)
  const targetLabel = targetUrl
  if (status === 'blocked') {
    if (observation.failedTargetNavigation) return
    if (observation.successfulTargetNavigation && observation.successfulEvidenceAfterNavigation) return
    if (!observation.attemptedTargetNavigation) {
      throw new Error(`QA child "${session.id}" did not attempt navigation to ${targetLabel} before reporting blocked`)
    }
    if (!observation.successfulTargetNavigation) {
      throw new Error(`QA child "${session.id}" reported blocked without a failed or successful navigation to ${targetLabel}`)
    }
    throw new Error(`QA child "${session.id}" reported blocked without browser evidence of the external prerequisite`)
  }
  if (!observation.successfulTargetNavigation) throw new Error(`QA child "${session.id}" did not navigate successfully to ${targetLabel}`)
  if (!observation.successfulEvidenceAfterNavigation) throw new Error(`QA child "${session.id}" did not complete browser evidence after navigating to ${targetLabel}`)
}

function sessionForChild(
  ctx: Context,
  parent: Agent,
  info: WorkflowChildValidationInfo,
): Session {
  const localAgent = info.localAgent
  if (localAgent === undefined || localAgent.id !== info.childId || localAgent.session.id !== info.childId) {
    throw new Error(`delivery child "${info.childId}" did not expose its exact session-backed agent`)
  }
  const session = ctx.sessions.get(info.childId)
  if (session === undefined || session !== localAgent.session) {
    throw new Error(`delivery child "${info.childId}" session is not the live session returned by the host`)
  }
  if (info.sessionStartSeq !== session.firstLiveSeq) {
    throw new Error(`delivery child "${info.childId}" reported an inconsistent live-session boundary`)
  }
  if (session.header.origin !== 'subagent'
    || session.header.parentSession !== parent.session.header.id
    || session.header.seedLength !== undefined) {
    throw new Error(`delivery child "${info.childId}" is not a fresh child of the delivery caller`)
  }
  return session
}

/**
 * Surface the real reason a role child failed (e.g. an unknown model on its
 * provider route) instead of the opaque "child failed" the workflow script
 * would otherwise report. Only the FINAL `turn/end` counts: an earlier
 * recovered turn error must not be misattributed to a later aborted or
 * max-tokens end. Returns `undefined` when the final end carried no error.
 */
function childErrorDetail(session: Session): string | undefined {
  let detail: string | undefined
  for (const event of session.events) {
    if (event.type !== 'turn/end') continue
    detail = event.data.reason.kind === 'error' ? event.data.reason.error.message : undefined
  }
  return detail
}

function childFailureDetail(detail: string, info: WorkflowChildValidationInfo, result: unknown): string {
  const stopReason = isRecord(result) && typeof result['stopReason'] === 'string' ? result['stopReason'] : 'unknown'
  const label = info.phase ?? info.label
  return `Phase "${label}" child failed (${stopReason}): ${detail}`
}
function presentCall(args: DeliveryCallArgs): ToolCallView {
  return { card: 'generic', title: 'aop delivery workflow', rawInput: args.objective }
}

function presentResult(_args: DeliveryCallArgs, _result: { content: ContentBlock[]; isError: boolean }): ToolResultView {
  return { card: 'generic' }
}

/** Register the AOP delivery workflow plugin. */
export function apply(ctx: Context, config: Config = {}): void {
  resolveConfig(config)
  let currentConfig = (): Config => config
  installSettingsSection(
    ctx,
    settingsNamespace(AOP_SETTINGS_NAMESPACE),
    AopDeliveryConfigSchema,
    config,
    {
      setSource: source => { currentConfig = source },
      onChange: () => {},
      validate: candidate => { resolveConfig(candidate) },
    },
  )
  ctx.systemPrompt.section({
    name: 'tool:aop-delivery',
    order: 117,
    text: 'Use aop_delivery only when the direct human asks for the complete plan, implementation, independent review, and browser-QA delivery process — including objectives delivered by the /aop and /aopy commands. In yolo mode the workflow additionally ships: pull request, CI verification, issue fixes, and automatic merge. The workflow owns evaluator feedback loops and returns only after the latest implementation passes review and browser QA (and, in yolo mode, the change is merged), or returns an error with the blocker or unresolved findings. If aop_delivery returns an error or a failed outcome, that is the workflow\'s final verdict for this invocation: report it and the pending findings to the human. Never re-invoke aop_delivery with the same objective to retry an error, and never debug the workflow or harness internals — the workspace may already contain the delivered changes from the failed run.',
  })

  const toolDefinition = defineTool({
    name: 'aop_delivery',
    description: DESCRIPTION,
    parameters: {
      objective: { type: 'string', required: true, description: 'The complete implementation objective or ticket.' },
      qaUrl: { type: 'string', description: 'Optional absolute HTTP(S) URL that browser QA must exercise; when omitted QA discovers the deliverable target from the plan and workspace.' },
      qaInstructions: { type: 'string', description: 'Optional concrete browser behavior and outcomes QA must verify; when omitted QA derives them from the plan acceptance criteria.' },
      maxCycles: { type: 'number', description: 'Optional implementation-pass cap bounded by deployment policy.' },
      mode: { type: 'string', enum: ['standard', 'yolo'], description: 'yolo runs the ship pass after QA passes: pull request, CI verification, issue fixes, automatic merge.' },
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: OUTPUT_PROPERTIES },
      render: (_args: unknown, value: JsonValue) => [{ type: 'text', text: renderSuccess(isRecord(value) ? value['result'] : value) }],
    },
    async execute(args: DeliveryCallArgs, exec: ToolRunContext) {
      const parent = exec.agent
      if (parent === undefined) throw new Error('AOP delivery workflow requires a calling agent (exec.agent was undefined)')
      const objective = normalizedText(args.objective, 'objective')
      const qaUrl = args.qaUrl === undefined ? undefined : validateQaUrl(args.qaUrl)
      // Resolve exactly once: settings commits during a run never affect its snapshot.
      const resolved = resolveConfig(currentConfig())
      const qaInstructions = args.qaInstructions === undefined ? undefined : normalizedText(args.qaInstructions, 'qaInstructions')
      const maxCycles = resolveMaxCycles(args.maxCycles, resolved.maxCycles)
      const shipMode = resolveShipMode(args.mode)
      validateProvider(ctx, resolved.subagentProvider, resolved.roles)
      validateRoleTools(ctx, parent, resolved.roles)
      await preflightRoleModels(ctx, resolved.roles, exec.signal)
      const qaNavigationTool = resolved.roles.qa.tools
        .find(tool => tool.browserNavigation === true)?.name
      if (qaNavigationTool === undefined) throw new Error('AOP delivery workflow has no QA navigation tool')
      const qaEvidenceTools = new Set(resolved.roles.qa.tools
        .filter(tool => tool.browserEvidence === true)
        .map(tool => tool.name))
      const maxTotalAgents = 1 + 3 * maxCycles + (shipMode ? 1 : 0)
      if (!Number.isSafeInteger(maxTotalAgents)) throw new TypeError('AOP delivery workflow child ceiling exceeds the safe integer range')
      const validateChildResult = (info: WorkflowChildValidationInfo, result: unknown): void => {
        const session = sessionForChild(ctx, parent, info)
        if (!isRecord(result) || result['stopReason'] !== 'completed') {
          const detail = childErrorDetail(session)
          if (detail !== undefined) {
            const error = new Error(childFailureDetail(detail, info, result))
            error.stack = error.message
            throw error
          }
          return
        }
        if (info.phase !== 'QA') return
        const verdict = qaVerdictFromChildResult(result)
        if (verdict === undefined) return
        validateQaEvidence(session, qaNavigationTool, qaEvidenceTools, qaUrl, verdict.status, verdict.discoveredUrl)
      }
      const run: WorkflowRun = ctx.workflowEngine.start({
        script: AOP_DELIVERY_WORKFLOW_SCRIPT,
        meta: shipMode ? { ...WORKFLOW_META, phases: [...WORKFLOW_META.phases, { title: 'Ship' }] } : WORKFLOW_META,
        args: {
          objective,
          qaUrl,
          qaInstructions,
          maxCycles,
          ship: shipMode,
          maxFindings: resolved.maxFindings,
          maxArtifactChars: resolved.maxArtifactChars,
          roles: Object.fromEntries(ROLE_NAMES.map(role => [
            role,
            {
              ...resolved.roles[role],
              tools: resolved.roles[role].tools.map(tool => tool.name),
            },
          ])),
          personas: PERSONAS,
        },
        subagentProvider: resolved.subagentProvider,
        maxTotalAgents,
        parent,
        validateChildResult,
        signal: exec.signal,
      })
      const onAbort = (): void => { run.cancel('parent step aborted') }
      exec.signal.addEventListener('abort', onAbort, { once: true })
      if (exec.signal.aborted) run.cancel('parent step aborted')
      let phaseTitle = 'Plan'
      let phaseTimer: ReturnType<typeof setTimeout> | undefined
      const armPhaseTimer = (title: string): void => {
        phaseTitle = title
        clearTimeout(phaseTimer)
        phaseTimer = setTimeout(() => { run.cancel(`phase "${phaseTitle}" exceeded phaseTimeoutMs`) }, resolved.phaseTimeoutMs)
      }
      const offPhase = ctx.on('workflow/phase', (info: WorkflowRunInfo, title: string) => {
        if (info.id !== run.id) return
        if (title === 'Implementation' || title === 'Ship') {
          // Implementation and Ship are the only phases that legitimately
          // drive external pipelines (CI, releases); the run cap bounds
          // them, not the evaluator-phase budget. Clear any armed timer.
          clearTimeout(phaseTimer)
          phaseTimer = undefined
          return
        }
        armPhaseTimer(title)
      })
      const runTimer = setTimeout(() => { run.cancel('workflow exceeded runTimeoutMs') }, resolved.runTimeoutMs)
      let runError: unknown
      try {
        const settled = await run.result
        const error = workflowError(settled)
        if (error !== undefined) throw new Error(error)
        const terminal = readTerminalResult(settled.value, maxCycles, shipMode)
        if (terminal.status !== 'completed') {
          throw new Error(requireBoundedResult(renderFailure(terminal), resolved.maxResultChars))
        }
        requireBoundedResult(renderSuccess(terminal), resolved.maxResultChars)
        return { runId: run.id, agentsStarted: settled.agentsStarted, result: terminal as unknown as JsonValue }
      } catch (error: unknown) {
        runError = error
        throw boundedError(error, resolved.maxResultChars)
      } finally {
        clearTimeout(runTimer)
        clearTimeout(phaseTimer)
        offPhase()
        exec.signal.removeEventListener('abort', onAbort)
        try {
          await run.dispose()
        } catch (disposeErr: unknown) {
          if (runError === undefined) {
            throw boundedError(disposeErr, resolved.maxResultChars)
          }
        }
      }
    },
    presentCall,
    presentResult,
  })

  ctx.tools.register(toolDefinition)

  const registerAopCommand = (name: 'aop' | 'aopy', description: string, mode: 'standard' | 'yolo') => ctx.commands.register({
    name,
    description,
    input: { hint: '<objective>' },
    recordInput: false,
    handler: (invocation: CommandInvocation) => {
      const objective = invocation.rawInput.trim()
      if (objective.length === 0) {
        return Promise.resolve({ kind: 'error', text: `Usage: /${name} <objective>` })
      }
      // Route through the agent so the workflow runs inside the normal loop:
      // tool calls, workflow phases, and child sessions then stream in the
      // trajectory instead of running silently behind the command plane. The
      // user/message is the authoritative payload (command/run omits args).
      const modeArg = mode === 'yolo' ? " and pass 'yolo' as the mode argument" : ''
      invocation.agent.followup(createUserMessage({
        content: [{ type: 'text', text: `The direct human issued the /${name} command with this objective. Run the AOP delivery workflow (call the aop_delivery tool), pass the objective below verbatim as the objective argument${modeArg}:\n` + objective }],
        source: { kind: 'plugin', plugin: 'aop', form: 'notice', summary: boundContextSummary(`AOP ${mode === 'yolo' ? 'YOLO ' : ''}delivery requested: ` + objective) },
      }))
      return Promise.resolve({
        kind: 'success',
        text: mode === 'yolo'
          ? 'AOP YOLO delivery requested — the agent will plan, implement, review, browser-test, then open a PR, verify CI, fix issues, and merge automatically; watch the trajectory for progress.'
          : 'AOP delivery requested — the agent will plan, implement, review, and browser-test; watch the trajectory for progress.',
      })
    },
  })

  ctx.effect(function* () {
    yield registerAopCommand('aop', 'Run AOP software delivery workflow (Plan -> Implementation -> Review -> Browser QA)', 'standard')
    yield registerAopCommand('aopy', 'Run AOP YOLO delivery workflow (same as /aop, then create a PR, verify CI/CD, fix conflicts or issues, and merge automatically)', 'yolo')
  }, 'aop command lifecycle')
}

import { useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import type { Config, RoleConfig, RoleName, ToolGrant, ToolPresentationMode } from '../types'
import { AopDeliverySettingsStore, ModelCatalogStore } from './settings-store'
import type { AopCardProps } from './types'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

const ROLES: readonly RoleName[] = ['plan', 'implementation', 'review', 'qa']
const ROLE_LABEL: Record<RoleName, string> = { plan: 'Plan', implementation: 'Build', review: 'Review', qa: 'QA' }
const INTEGER_FIELDS = [
  ['maxCycles', 'Max cycles'], ['maxFindings', 'Max findings'],
  ['maxArtifactChars', 'Max artifact chars'], ['maxResultChars', 'Max result chars'],
  ['runTimeoutMs', 'Run timeout (ms)'], ['phaseTimeoutMs', 'Phase timeout (ms)'],
] as const
const NONE_VALUE = '__none__'
const CUSTOM_VALUE = '__custom__'
const asRecord = (value: unknown): Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {}
const roleOf = (config: Config | undefined, role: RoleName): RoleConfig => {
  const roles = asRecord(config?.roles)
  return (roles[role] as RoleConfig | undefined) ?? { tools: [] }
}

function FieldLabel({ htmlFor, children, customized, disabled, onReset }: { htmlFor?: string; children: ReactNode; customized?: boolean; disabled?: boolean; onReset?: () => void }) {
  return (
    <div className="aop-field-head">
      <Label htmlFor={htmlFor} className="aop-field-label">{children}</Label>
      {onReset !== undefined && customized && (
        <button type="button" className="aop-reset" disabled={disabled} onClick={onReset}>Reset</button>
      )}
    </div>
  )
}

function RoutePicker({ role, value, provider, overridden, catalog, disabled, onProvider, onModel, onReset }: { role: RoleName; value: string; provider: string; overridden: boolean; catalog: ModelCatalogStore; disabled: boolean; onProvider: (value: string) => void; onModel: (value: string) => void; onReset: () => void }) {
  const options = useSyncExternalStore(catalog.subscribe, catalog.getSnapshot, catalog.getSnapshot).options
  const providers = useMemo(() => [...new Set(options.map(option => option.provider))].sort(), [options])
  const models = useMemo(() => options.filter(option => provider === '' || option.provider === provider), [options, provider])
  const providerValue = provider === '' ? NONE_VALUE : providers.includes(provider) ? provider : CUSTOM_VALUE
  const modelValue = value === '' ? NONE_VALUE : models.some(option => option.model === value) ? value : CUSTOM_VALUE
  return (
    <div className="aop-stack">
      <div className="aop-field">
        <FieldLabel htmlFor={`aop-${role}-provider`} customized={overridden} disabled={disabled} onReset={onReset}>Provider</FieldLabel>
        <Select value={providerValue} onValueChange={next => {
          if (next === NONE_VALUE) { onProvider(''); onModel(''); return }
          if (next === CUSTOM_VALUE) return
          onProvider(next)
          if (value !== '' && !options.some(option => option.provider === next && option.model === value)) onModel('')
        }} disabled={disabled}>
          <SelectTrigger id={`aop-${role}-provider`} className="aop-control"><SelectValue placeholder="Select a provider" /></SelectTrigger>
          <SelectContent position="popper" align="start">
            <SelectItem value={NONE_VALUE}>No provider override</SelectItem>
            {providers.map(id => <SelectItem key={id} value={id}>{id}</SelectItem>)}
            {providerValue === CUSTOM_VALUE && <SelectItem value={CUSTOM_VALUE}>{provider}</SelectItem>}
          </SelectContent>
        </Select>
      </div>
      <div className="aop-field">
        <Label htmlFor={`aop-${role}-model-select`} className="aop-field-label">Model</Label>
        <Select value={modelValue} onValueChange={next => {
          if (next === NONE_VALUE) { onModel(''); return }
          if (next === CUSTOM_VALUE) return
          const match = options.find(option => option.model === next && (provider === '' || option.provider === provider))
          if (match !== undefined) onProvider(match.provider)
          onModel(next)
        }} disabled={disabled}>
          <SelectTrigger id={`aop-${role}-model-select`} className="aop-control"><SelectValue placeholder="Select a model" /></SelectTrigger>
          <SelectContent position="popper" align="start">
            <SelectItem value={NONE_VALUE}>No model override</SelectItem>
            {models.map(option => <SelectItem key={`${option.provider}/${option.model}`} value={option.model}>{option.label ?? option.model}</SelectItem>)}
            {modelValue === CUSTOM_VALUE && <SelectItem value={CUSTOM_VALUE}>{value}</SelectItem>}
          </SelectContent>
        </Select>
      </div>
    </div>
  )
}

export function replaceToolGrant(tools: readonly ToolGrant[], index: number, patch: Partial<ToolGrant>): ToolGrant[] {
  return tools.map((tool, row) => row === index ? { ...tool, ...patch } : { ...tool })
}

function ToolRows({ role, config, store, disabled }: { role: RoleName; config: RoleConfig; store: AopDeliverySettingsStore; disabled: boolean }) {
  const tools = config.tools ?? []
  const update = (index: number, patch: Partial<ToolGrant>) => {
    store.stage(['roles', role, 'tools'], replaceToolGrant(tools, index, patch))
  }
  return (
    <div className="aop-stack">
      <div className="aop-field-head">
        <Label className="aop-field-label">Tools</Label>
        <button type="button" className="aop-reset" disabled={disabled} onClick={() => store.stage(['roles', role, 'tools'], [...tools, { name: '', access: 'read' }])}>Add</button>
      </div>
      {tools.length === 0 && (
        <p className="aop-hint">
          {role === 'implementation' ? 'Needs at least one write grant.' : 'Needs at least one read grant.'}
        </p>
      )}
      {tools.map((tool, index) => (
        <div className="aop-tool" key={`${role}-tool-${index}`}>
          <div className="aop-tool-row">
            <Input className="aop-control" aria-label={`${ROLE_LABEL[role]} tool ${index + 1} name`} value={tool.name} disabled={disabled} placeholder="tool name" onChange={event => update(index, { name: event.target.value })} />
            <Select value={tool.access} disabled={disabled} onValueChange={next => update(index, { access: next as ToolGrant['access'] })}>
              <SelectTrigger id={`aop-${role}-tool-${index}-access`} aria-label={`${ROLE_LABEL[role]} tool ${index + 1} access`} className="aop-control-sm"><SelectValue /></SelectTrigger>
              <SelectContent position="popper" align="start">
                <SelectItem value="read">Read</SelectItem>
                <SelectItem value="write">Write</SelectItem>
              </SelectContent>
            </Select>
            <button type="button" className="aop-reset" disabled={disabled} aria-label={`Remove ${ROLE_LABEL[role]} tool ${index + 1}`} onClick={() => store.stage(['roles', role, 'tools'], tools.filter((_, row) => row !== index))}>Remove</button>
          </div>
          {role === 'qa' && (
            <div className="aop-tool-row">
              <div className="aop-check">
                <Checkbox id={`${role}-tool-${index}-navigation`} checked={tool.browserNavigation === true} disabled={disabled} onCheckedChange={checked => update(index, { browserNavigation: checked === true, browserEvidence: checked === true ? false : tool.browserEvidence })} />
                <Label htmlFor={`${role}-tool-${index}-navigation`}>Navigation</Label>
              </div>
              <div className="aop-check">
                <Checkbox id={`${role}-tool-${index}-evidence`} checked={tool.browserEvidence === true} disabled={disabled} onCheckedChange={checked => update(index, { browserEvidence: checked === true, browserNavigation: checked === true ? false : tool.browserNavigation })} />
                <Label htmlFor={`${role}-tool-${index}-evidence`}>QA evidence</Label>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

function RoleSection({ role, config, store, catalog, disabled }: { role: RoleName; config: RoleConfig; store: AopDeliverySettingsStore; catalog: ModelCatalogStore; disabled: boolean }) {
  const provider = config.provider ?? ''
  const model = config.model ?? ''
  const customized = store.isOverridden(['roles', role])
  return (
    <div className="aop-role">
      <div className="aop-field-head">
        <p className="aop-hint">Route, presentation, and grants for {ROLE_LABEL[role].toLowerCase()}.</p>
        {customized
          ? <button type="button" className="aop-reset" disabled={disabled} onClick={() => store.resetRole(role)}>Reset role</button>
          : <span className="aop-quiet">Inherited</span>}
      </div>
      <RoutePicker
        role={role}
        value={model}
        provider={provider}
        overridden={store.isOverridden(['roles', role, 'provider']) || store.isOverridden(['roles', role, 'model'])}
        catalog={catalog}
        disabled={disabled}
        onProvider={value => value === '' ? store.reset(['roles', role, 'provider']) : store.stage(['roles', role, 'provider'], value)}
        onModel={value => value === '' ? store.reset(['roles', role, 'model']) : store.stage(['roles', role, 'model'], value)}
        onReset={() => {
          store.reset(['roles', role, 'provider'])
          store.reset(['roles', role, 'model'])
        }}
      />
      <div className="aop-field">
        <Label htmlFor={`aop-${role}-tool-presentation`} className="aop-field-label">Tool presentation</Label>
        <Select value={config.toolPresentation ?? 'native'} disabled={disabled || role !== 'implementation'} onValueChange={next => store.stage(['roles', role, 'toolPresentation'], next as ToolPresentationMode)}>
          <SelectTrigger id={`aop-${role}-tool-presentation`} className="aop-control"><SelectValue /></SelectTrigger>
          <SelectContent position="popper" align="start">
            <SelectItem value="native">Native tools</SelectItem>
            <SelectItem value="code">Code presentation</SelectItem>
            <SelectItem value="both">Native and code</SelectItem>
          </SelectContent>
        </Select>
        {role !== 'implementation' && <p className="aop-hint">Evaluator roles always use native tools.</p>}
      </div>
      <ToolRows role={role} config={config} store={store} disabled={disabled} />
    </div>
  )
}

export function AopDeliveryCard({ settings, catalog }: AopCardProps) {
  const [open, setOpen] = useState(true)
  const [openRole, setOpenRole] = useState<string>('plan')
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const localSettings = settings
  const localCatalog = catalog
  const state = useSyncExternalStore(localSettings.subscribe, localSettings.getSnapshot, localSettings.getSnapshot)
  const catalogState = useSyncExternalStore(localCatalog.subscribe, localCatalog.getSnapshot, localCatalog.getSnapshot)
  const effective = localSettings.preview()
  if (state.status === 'unavailable') return null
  const disabled = !state.writable || state.saving
  return (
    <li data-aop-delivery className={`aop-surface aop-card${open ? ' aop-card-open' : ''}`}>
      <button
        type="button"
        className="aop-card-header"
        aria-expanded={open}
        aria-label={`${open ? 'Collapse' : 'Expand'}: AOP Software Delivery`}
        onClick={() => { setOpen(!open) }}
      >
        <span className="aop-card-head-text">
          <span className="aop-card-name">AOP Software Delivery</span>
          <span className="aop-card-desc">Plan, implement, review, and browser-QA one objective.</span>
        </span>
        {state.dirty && <span className="aop-card-pending">Unsaved</span>}
        <ChevronDown className={`aop-card-chevron${open ? ' aop-card-chevron-open' : ''}`} />
      </button>
      {open && (
        <div className="aop-card-body">
          {state.status === 'loading' && <p className="aop-hint" role="status">Loading settings…</p>}
          {!state.writable && state.status === 'ready' && <p className="aop-hint" role="status">Settings are read-only in this Host.</p>}
          {state.error && <p className="aop-error" role="status">{state.error}</p>}
          {state.conflict && <p className="aop-error" role="status">Settings changed elsewhere. Discard or reload before saving.</p>}
          {catalogState.status === 'error' && <p className="aop-hint">Model catalog unavailable. Custom routes still work.</p>}
          {catalogState.failures.length > 0 && <p className="aop-hint">{catalogState.failures.join(' ')}</p>}
          {state.invalid && <p className="aop-error" role="status">{state.invalid}</p>}
          <Tabs value={openRole} onValueChange={setOpenRole}>
            <TabsList>
              {ROLES.map(role => (
                <TabsTrigger key={role} value={role}>{ROLE_LABEL[role]}</TabsTrigger>
              ))}
            </TabsList>
            {ROLES.map(role => (
              <TabsContent key={role} value={role}>
                <RoleSection role={role} config={roleOf(effective, role)} store={localSettings} catalog={localCatalog} disabled={disabled} />
              </TabsContent>
            ))}
          </Tabs>
          <div className="aop-advanced">
            <button type="button" className="aop-advanced-toggle" aria-expanded={advancedOpen} onClick={() => { setAdvancedOpen(!advancedOpen) }}>
              <span>Advanced policy</span>
              <ChevronDown className={`aop-card-chevron${advancedOpen ? ' aop-card-chevron-open' : ''}`} />
            </button>
            {advancedOpen && (
              <div className="aop-policy">
                <div className="aop-field">
                  <Label htmlFor="aop-subagent-provider" className="aop-field-label">Subagent provider</Label>
                  <Input className="aop-control" id="aop-subagent-provider" value={effective.subagentProvider ?? ''} disabled={disabled} onChange={event => localSettings.stage(['subagentProvider'], event.target.value)} />
                </div>
                {INTEGER_FIELDS.map(([field, label]) => (
                  <div className="aop-field" key={field}>
                    <Label htmlFor={`aop-${field}`} className="aop-field-label">{label}</Label>
                    <Input className="aop-control" id={`aop-${field}`} type="number" value={String(effective[field] ?? '')} disabled={disabled} aria-invalid={state.invalid?.includes(field) === true || undefined} onChange={event => localSettings.stage([field], Number(event.target.value))} />
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="aop-card-footer">
            <button type="button" className="aop-btn-discard" disabled={!state.dirty || state.saving} onClick={() => localSettings.discard()}>Discard</button>
            <button type="button" className="aop-btn-save" disabled={!state.dirty || state.invalid !== null || state.saving || !state.writable} onClick={() => { void localSettings.save() }}>{state.saving ? 'Saving…' : 'Save'}</button>
          </div>
        </div>
      )}
      <div data-aop-portal-root />
    </li>
  )
}

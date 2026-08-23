import { describe, expect, it } from 'bun:test'
import { DEFAULT_CONFIG, resolveConfig } from '../src/config'

describe('AOP authoritative configuration', () => {
  it('resolves empty configuration with complete safe defaults', () => {
    const resolved = resolveConfig({})
    expect(resolved.maxCycles).toBe(8)
    expect(resolved.roles.plan.tools.length).toBeGreaterThan(0)
    expect(resolved.roles.implementation.tools.some(tool => tool.access === 'write')).toBe(true)
    expect(resolved.roles.qa.tools.filter(tool => tool.browserNavigation === true)).toHaveLength(1)
    expect(DEFAULT_CONFIG.roles?.qa.tools.some(tool => tool.browserEvidence === true)).toBe(true)
  })
  it('preserves explicit full YAML routes and tool invariants', () => {
    const resolved = resolveConfig({
      subagentProvider: 'spawn', maxCycles: 9, maxFindings: 4, maxArtifactChars: 4000, maxResultChars: 22000,
      roles: {
        plan: { provider: 'p1', model: 'm1', tools: [{ name: 'read', access: 'read' }] },
        implementation: { provider: 'p2', model: 'm2', toolPresentation: 'both', tools: [{ name: 'edit', access: 'write' }] },
        review: { provider: 'p3', model: 'm3', tools: [{ name: 'read', access: 'read' }] },
        qa: { provider: 'p4', model: 'm4', tools: [{ name: 'browser_navigate', access: 'read', browserNavigation: true }, { name: 'browser_snapshot', access: 'read', browserEvidence: true }] },
      },
    })
    expect(resolved.roles.implementation.model).toBe('m2')
    expect(resolved.roles.implementation.toolPresentation).toBe('both')
    expect(resolved.maxResultChars).toBe(22000)
  })
  it('rejects cross-field result budgets and invalid evaluator grants', () => {
    expect(() => resolveConfig({ maxArtifactChars: 10000, maxResultChars: 1000 })).toThrow('maxResultChars')
    expect(() => resolveConfig({ roles: { qa: { tools: [{ name: 'browser_navigate', access: 'read', browserNavigation: true }] } } })).toThrow('browserEvidence')
  })
})

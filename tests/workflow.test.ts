/** Host workflow regression tests retained across the settings UI migration. */
import { describe, expect, it, mock } from 'bun:test'

const zStub = new Proxy(function () {}, {
  get: (_target, prop) => (prop === 'then' ? undefined : () => zStub),
  apply: () => zStub,
})
mock.module('@deepseek-ai/schemastery', () => ({ default: zStub }))
mock.module('@deepseek-ai/dsh-tools', () => ({ defineTool: (options: unknown) => options }))
mock.module('@deepseek-ai/dsh-llm', () => ({ createUserMessage: (input: unknown) => input, boundContextSummary: (input: string) => input }))


describe('AOP delivery workflow script', () => {
  it('parses as an async worker script body', async () => {
    const { AOP_DELIVERY_WORKFLOW_SCRIPT } = await import('../src/index')
    // The worker evaluates this string in a bare vm realm; a syntax error here
    // would break every run at script evaluation time.
    expect(() => new Function('async function script(args, agent, phase) {\n' + AOP_DELIVERY_WORKFLOW_SCRIPT + '\n}')).not.toThrow()
    // Every role's agent() call must survive edits; a dropped line parses fine
    // but leaves the role undefined at runtime (QA historically the victim).
    for (const call of ['const rawPlan = await agent(', 'const rawImplementation = await agent(', 'const rawReview = await agent(', 'const rawQa = await agent(', 'const rawShip = await agent(']) {
      expect(AOP_DELIVERY_WORKFLOW_SCRIPT).toContain(call)
    }
  })
})

describe('/aop slash command', () => {
  const roleDefaults = () => ({
    plan: { model: 'deepseek-v4-pro', provider: 'opencode-go', tools: [{ name: 'read', access: 'read' }] },
    implementation: { model: 'deepseek-v4-flash', provider: 'opencode-go', tools: [{ name: 'write', access: 'write' }] },
    review: { model: 'k3', provider: 'kimi-coding', tools: [{ name: 'read', access: 'read' }] },
    qa: {
      model: 'deepseek-v4-flash',
      provider: 'opencode-go',
      tools: [
        { name: 'browser_navigate', access: 'read', browserNavigation: true },
        { name: 'browser_snapshot', access: 'read', browserEvidence: true },
      ],
    },
  })

  async function mountHostAop(options: {
    catalog?: Record<string, string[]>
    llm?: any
    roles?: any
    config?: Record<string, unknown>
    childSession?: any
    onEvent?: (name: string, callback: any) => any
    run?: (request: any) => any
    settingsValue?: Record<string, unknown>
    provider?: {
      inheritsParentContext: boolean
      sessionBacked?: boolean
      capabilities: Record<string, boolean>
    }
  } = {}) {
    const catalog = options.catalog ?? {
      'opencode-go': ['deepseek-v4-pro', 'deepseek-v4-flash'],
      'kimi-coding': ['k3'],
    }
    const registered: any[] = []
    const yields: unknown[] = []
    const regDisposer = () => {}
    const startedRuns: any[] = []
    let currentSettings = options.settingsValue
    let settingsOptions: Record<string, unknown> | undefined
    let detachSettings = () => {}
    let settingsReads = 0
    const ctx = {
      systemPrompt: { section: () => {} },
      tools: {
        register: (def: any) => { registered.push(def) },
        get: (name: string) => ({ workspaceAccess: name === 'write' || name === 'edit' ? 'write' : 'read' }),
      },
      commands: {
        register: (def: any) => { registered.push(def); return regDisposer },
      },
      llm: options.llm ?? {
        listModels: async (provider: string) => (catalog[provider] ?? []).map((id: string) => ({ id })),
        resolveModelInfo: async (provider: string, model: string) => {
          const list = catalog[provider]
          if (list === undefined) throw Object.assign(new Error('no adapter'), { code: 'NO_ADAPTER' })
          if (!list.includes(model)) throw Object.assign(new Error(`unknown model "${model}"`), { code: 'UNKNOWN_MODEL' })
          return { provider, id: model }
        },
      },
      on: options.onEvent ?? (() => () => {}),
      sessions: {
        get: (id: string) => (options.childSession !== undefined && id === options.childSession.id ? options.childSession : undefined),
      },
      subagents: {
        getProvider: () => options.provider ?? ({
          sessionBacked: true,
          inheritsParentContext: false,
          capabilities: { outputSchema: true, persona: true, toolFilter: true, toolAccess: true, toolPresentation: true },
        }),
      },
      workflowEngine: {
        start: (request: any) => {
          startedRuns.push(request)
          if (options.run !== undefined) return options.run(request)
          return {
            id: 'run-1',
            result: Promise.resolve({
              stopReason: 'completed',
              agentsStarted: 4,
              value: {
                status: 'completed',
                cycles: { implementation: 1, review: 1, qa: 1 },
                plan: {},
                implementation: {},
                review: { status: 'pass' },
                qa: { status: 'pass' },
              },
            }),
            cancel: () => {},
            dispose: () => Promise.resolve(),
          }
        },
      },
      effect: (fn: any) => {
        const iterator = fn()
        let step = iterator.next()
        while (!step.done) {
          yields.push(step.value)
          step = iterator.next()
        }
      },
      fiber: { state: 0 },
      inject: (_services: string[], callback: (settingsCtx: unknown) => void) => {
        if (currentSettings === undefined) return
        callback({
          settings: {
            register: (_namespace: unknown, _schema: unknown, registerOptions: Record<string, unknown>) => {
              settingsOptions = registerOptions
              return {
                get: () => {
                  settingsReads += 1
                  return currentSettings
                },
                watch: () => () => {},
              }
            },
          },
          effect: (factory: () => unknown) => {
            const disposer = factory()
            if (typeof disposer === 'function') detachSettings = disposer as () => void
          },
          fiber: { state: 0 },
        })
      },
    }
    const { apply: applyHost } = await import('../src/index')
    applyHost(ctx as never, { ...options.config, roles: options.roles ?? roleDefaults() })
    return {
      registered,
      yields,
      startedRuns,
      settingsOptions,
      setSettings: (value: Record<string, unknown>) => { currentSettings = value },
      detachSettings: () => { detachSettings() },
      getSettingsReads: () => settingsReads,
    }
  }
  it('registers both commands, yields their disposers, and rejects empty objectives', async () => {
    const { registered, yields } = await mountHostAop()
    const commands = registered.filter((def: any) => def.name === 'aop' || def.name === 'aopy')
    expect(commands).toHaveLength(2)
    expect(commands[0]).toMatchObject({ name: 'aop', recordInput: false })
    expect(commands[1]).toMatchObject({ name: 'aopy', recordInput: false })
    expect(yields).toHaveLength(2)
    expect((yields[0] as any).name).toBe('regDisposer')
    const result = await commands[0].handler({ rawInput: '   ', commandId: 'cmd-1', agent: {}, signal: new AbortController().signal })
    expect(result).toEqual({ kind: 'error', text: 'Usage: /aop <objective>' })
    const yoloResult = await commands[1].handler({ rawInput: '   ', commandId: 'cmd-2', agent: {}, signal: new AbortController().signal })
    expect(yoloResult).toEqual({ kind: 'error', text: 'Usage: /aopy <objective>' })
  })

  it('routes the /aopy objective with yolo mode to the agent as a followup', async () => {
    const followups: any[] = []
    const { registered } = await mountHostAop()
    const command = registered.find((def: any) => def.name === 'aopy')
    const result = await command.handler({
      rawInput: '  ship the todo app ',
      commandId: 'cmd-43',
      agent: { followup: (message: any) => { followups.push(message) } },
      signal: new AbortController().signal,
    })
    expect(followups).toHaveLength(1)
    expect(followups[0].content[0].text).toContain('aop_delivery')
    expect(followups[0].content[0].text).toContain("pass 'yolo' as the mode argument")
    expect(followups[0].content[0].text).toContain('ship the todo app')
    expect(followups[0].source).toMatchObject({ kind: 'plugin', plugin: 'aop' })
    expect(result.kind).toBe('success')
    expect((result as any).text).toContain('AOP YOLO delivery requested')
  })

  it('fails preflight with a clear error when a role model is not configured', async () => {
    const { registered, startedRuns } = await mountHostAop({
      catalog: {
        'opencode-go': ['deepseek-v4-pro', 'deepseek-v4-flash'],
        'kimi-coding': [],
      },
    })
    const tool = registered.find((def: any) => def.name === 'aop_delivery')
    await expect(tool.execute(
      { objective: 'Deliver something.' },
      { agent: {}, signal: new AbortController().signal },
    )).rejects.toThrow('Role "review" route kimi-coding/k3 is not served by this deployment: UNKNOWN_MODEL')
    expect(startedRuns).toHaveLength(0)
  })

  it('starts the workflow when every role model resolves', async () => {
    const { registered, startedRuns } = await mountHostAop()
    const tool = registered.find((def: any) => def.name === 'aop_delivery')
    const result = await tool.execute(
      { objective: 'Deliver something.' },
      { agent: {}, signal: new AbortController().signal },
    )
    expect(startedRuns).toHaveLength(1)
    expect(startedRuns[0].meta.name).toBe('aop-delivery-workflow')
    expect(result.runId).toBe('run-1')
  })

  it('fails loud on the published rc.8 subagent capability surface', async () => {
    const mounted = await mountHostAop({
      provider: {
        inheritsParentContext: false,
        capabilities: { outputSchema: true, depthLimit: true, toolFilter: true, persona: true },
      },
    })
    const tool = mounted.registered.find((definition: { name?: string }) => definition.name === 'aop_delivery')
    await expect(tool.execute(
      { objective: 'Do not run without evaluator isolation.' },
      { agent: {}, signal: new AbortController().signal },
    )).rejects.toThrow('requires the latest Harness source; published 0.1.0-rc.8 is missing')
    expect(mounted.startedRuns).toHaveLength(0)
  })

  it('registers the Cordis base and snapshots current settings once per run', async () => {
    const roles = roleDefaults()
    const mounted = await mountHostAop({
      config: { maxCycles: 8 },
      settingsValue: { maxCycles: 3, roles },
    })
    expect(mounted.settingsOptions?.base).toMatchObject({ maxCycles: 8, roles })
    const tool = mounted.registered.find((definition: { name?: string }) => definition.name === 'aop_delivery')
    await tool.execute(
      { objective: 'First run.' },
      { agent: {}, signal: new AbortController().signal },
    )
    mounted.setSettings({ maxCycles: 4, roles })
    await tool.execute(
      { objective: 'Second run.' },
      { agent: {}, signal: new AbortController().signal },
    )
    mounted.detachSettings()
    await tool.execute(
      { objective: 'Fallback run.' },
      { agent: {}, signal: new AbortController().signal },
    )
    expect(mounted.startedRuns.map((run: { args: { maxCycles: number } }) => run.args.maxCycles)).toEqual([3, 4, 8])
    expect(mounted.getSettingsReads()).toBe(2)
  })

  it('reads settings once and keeps an in-flight run on its original snapshot', async () => {
    const roles = roleDefaults()
    const settled = Promise.withResolvers<{
      stopReason: 'completed'
      agentsStarted: number
      value: {
        status: 'completed'
        cycles: { implementation: number; review: number; qa: number }
        plan: object
        implementation: object
        review: { status: 'pass' }
        qa: { status: 'pass' }
      }
    }>()
    const mounted = await mountHostAop({
      settingsValue: { maxCycles: 3, roles },
      run: () => ({
        id: 'run-pending',
        result: settled.promise,
        cancel: () => {},
        dispose: () => Promise.resolve(),
      }),
    })
    const tool = mounted.registered.find((definition: { name?: string }) => definition.name === 'aop_delivery')
    const execution = tool.execute(
      { objective: 'Pending run.' },
      { agent: {}, signal: new AbortController().signal },
    )
    while (mounted.startedRuns.length === 0) await Promise.resolve()
    expect(mounted.getSettingsReads()).toBe(1)
    mounted.setSettings({ maxCycles: 6, roles })
    settled.resolve({
      stopReason: 'completed',
      agentsStarted: 4,
      value: {
        status: 'completed',
        cycles: { implementation: 1, review: 1, qa: 1 },
        plan: {},
        implementation: {},
        review: { status: 'pass' },
        qa: { status: 'pass' },
      },
    })
    await execution
    expect(mounted.startedRuns[0]?.args.maxCycles).toBe(3)
    expect(mounted.getSettingsReads()).toBe(1)
  })
  it('passes ship mode, ship arg, and an extra child ceiling in yolo mode', async () => {
    const { registered, startedRuns } = await mountHostAop({
      run: () => ({
        id: 'run-1',
        result: Promise.resolve({
          stopReason: 'completed',
          agentsStarted: 5,
          value: {
            status: 'completed',
            cycles: { implementation: 1, review: 1, qa: 1 },
            plan: {},
            implementation: {},
            review: { status: 'pass' },
            qa: { status: 'pass' },
            ship: { status: 'shipped', summary: 'Merged.', prUrl: 'https://github.com/o/r/pull/7', merged: true, ci: '8/8 green', blocker: '' },
          },
        }),
        cancel: () => {},
        dispose: () => Promise.resolve(),
      }),
    })
    const tool = registered.find((def: any) => def.name === 'aop_delivery')
    const result = await tool.execute(
      { objective: 'Deliver something.', mode: 'yolo' },
      { agent: {}, signal: new AbortController().signal },
    )
    expect(startedRuns).toHaveLength(1)
    expect(startedRuns[0].args.ship).toBe(true)
    expect(startedRuns[0].maxTotalAgents).toBe(1 + 3 * 8 + 1)
    expect((result.result as any).ship.status).toBe('shipped')
  })

  it('rejects a yolo completion without a shipped artifact', async () => {
    const { registered } = await mountHostAop()
    const tool = registered.find((def: any) => def.name === 'aop_delivery')
    await expect(tool.execute(
      { objective: 'Deliver something.', mode: 'yolo' },
      { agent: {}, signal: new AbortController().signal },
    )).rejects.toThrow('invalid completed result')
  })

  it('accepts a ship-stage failure terminal', async () => {
    const { registered } = await mountHostAop({
      run: () => ({
        id: 'run-1',
        result: Promise.resolve({
          stopReason: 'completed',
          agentsStarted: 5,
          value: {
            status: 'blocked',
            stage: 'ship',
            message: 'no git remote configured',
            cycles: { implementation: 1, review: 1, qa: 1 },
            pendingFindings: [],
          },
        }),
        cancel: () => {},
        dispose: () => Promise.resolve(),
      }),
    })
    const tool = registered.find((def: any) => def.name === 'aop_delivery')
    await expect(tool.execute(
      { objective: 'Deliver something.', mode: 'yolo' },
      { agent: {}, signal: new AbortController().signal },
    )).rejects.toThrow('blocked at ship: no git remote configured')
  })

  it('rejects a yolo completion whose ship artifact is not shipped', async () => {
    const { registered } = await mountHostAop({
      run: () => ({
        id: 'run-1',
        result: Promise.resolve({
          stopReason: 'completed',
          agentsStarted: 5,
          value: {
            status: 'completed',
            cycles: { implementation: 1, review: 1, qa: 1 },
            plan: {},
            implementation: {},
            review: { status: 'pass' },
            qa: { status: 'pass' },
            ship: { status: 'blocked', summary: 'x', prUrl: '', merged: false, ci: '', blocker: 'no remote' },
          },
        }),
        cancel: () => {},
        dispose: () => Promise.resolve(),
      }),
    })
    const tool = registered.find((def: any) => def.name === 'aop_delivery')
    await expect(tool.execute(
      { objective: 'Deliver something.', mode: 'yolo' },
      { agent: {}, signal: new AbortController().signal },
    )).rejects.toThrow('invalid completed result')
  })

  it('marks failure terminals and infrastructure errors as non-retryable', async () => {
    const stageFailed = await mountHostAop({
      run: () => ({
        id: 'run-1',
        result: Promise.resolve({
          stopReason: 'completed',
          agentsStarted: 1,
          value: {
            status: 'stage-failed',
            stage: 'plan',
            message: 'ready plan needs steps, acceptance criteria, and no blocker',
            cycles: { implementation: 0, review: 0, qa: 0 },
            pendingFindings: [],
          },
        }),
        cancel: () => {},
        dispose: () => Promise.resolve(),
      }),
    })
    const tool = stageFailed.registered.find((def: any) => def.name === 'aop_delivery')
    await expect(tool.execute(
      { objective: 'Deliver something.' },
      { agent: {}, signal: new AbortController().signal },
    )).rejects.toThrow('This is a terminal workflow outcome. Report it to the human; do not re-invoke aop_delivery for the same objective.')

    const infra = await mountHostAop({
      run: () => ({
        id: 'run-1',
        result: Promise.resolve({ stopReason: 'error', error: 'boom', agentsStarted: 0, value: undefined }),
        cancel: () => {},
        dispose: () => Promise.resolve(),
      }),
    })
    const infraTool = infra.registered.find((def: any) => def.name === 'aop_delivery')
    await expect(infraTool.execute(
      { objective: 'Deliver something.' },
      { agent: {}, signal: new AbortController().signal },
    )).rejects.toThrow('do not retry and do not debug harness internals')
  })

  it('rejects an unknown mode', async () => {

    const { registered, startedRuns } = await mountHostAop()
    const tool = registered.find((def: any) => def.name === 'aop_delivery')
    await expect(tool.execute(
      { objective: 'Deliver something.', mode: 'bogus' },
      { agent: {}, signal: new AbortController().signal },
    )).rejects.toThrow('mode must be standard or yolo')
    expect(startedRuns).toHaveLength(0)
  })

  it('rejects a role model without provider at load time', async () => {
    const roles = roleDefaults()
    roles.implementation = { model: 'deepseek-v4-flash', tools: [{ name: 'write', access: 'write' }] }
    await expect(mountHostAop({ roles })).rejects.toThrow('implementation.model requires implementation.provider')
  })

  it('accepts pass-through models unlisted in the advisory catalog', async () => {
    const { registered, startedRuns } = await mountHostAop({
      llm: {
        listModels: async () => [],
        resolveModelInfo: async (provider: string, model: string) => ({ provider, id: model }),
      },
    })
    const tool = registered.find((def: any) => def.name === 'aop_delivery')
    const result = await tool.execute(
      { objective: 'Deliver something.' },
      { agent: {}, signal: new AbortController().signal },
    )
    expect(startedRuns).toHaveLength(1)
    expect(result.runId).toBe('run-1')
  })

  it('lists available models when a route fails exact-model resolution', async () => {
    const { registered, startedRuns } = await mountHostAop({
      catalog: {
        'opencode-go': ['deepseek-v4-pro', 'deepseek-v4-flash'],
        'kimi-coding': ['other-kimi-model'],
      },
    })
    const tool = registered.find((def: any) => def.name === 'aop_delivery')
    await expect(tool.execute(
      { objective: 'Deliver something.' },
      { agent: {}, signal: new AbortController().signal },
    )).rejects.toThrow('(available: other-kimi-model)')
    expect(startedRuns).toHaveLength(0)
  })

  // Real timers on purpose: the wall-clock timeout firing is the behavior
  // under test, and the test awaits the promise it rejects — no sleeps.
  it('cancels the run when it exceeds runTimeoutMs', async () => {
    const cancels: string[] = []
    const { registered } = await mountHostAop({
      config: { runTimeoutMs: 5, phaseTimeoutMs: 60_000 },
      run: () => {
        const { promise, resolve } = Promise.withResolvers<any>()
        return {
          id: 'run-1',
          result: promise,
          cancel: (reason: string) => {
            cancels.push(reason)
            resolve({ stopReason: 'cancelled', error: reason, agentsStarted: 0, value: undefined })
          },
          dispose: () => Promise.resolve(),
        }
      },
    })
    const tool = registered.find((def: any) => def.name === 'aop_delivery')
    await expect(tool.execute(
      { objective: 'Deliver something.' },
      { agent: {}, signal: new AbortController().signal },
    )).rejects.toThrow('workflow exceeded runTimeoutMs')
    expect(cancels).toEqual(['workflow exceeded runTimeoutMs'])
  })

  it('cancels the run when a phase exceeds phaseTimeoutMs and ignores other runs', async () => {
    const cancels: string[] = []
    let phaseListener: ((info: any, title: string) => void) | undefined
    const { registered } = await mountHostAop({
      config: { runTimeoutMs: 60_000, phaseTimeoutMs: 5 },
      onEvent: (_name: string, callback: any) => {
        phaseListener = callback
        return () => { phaseListener = undefined }
      },
      run: () => {
        const { promise, resolve } = Promise.withResolvers<any>()
        return {
          id: 'run-1',
          result: promise,
          cancel: (reason: string) => {
            cancels.push(reason)
            resolve({ stopReason: 'cancelled', error: reason, agentsStarted: 0, value: undefined })
          },
          dispose: () => Promise.resolve(),
        }
      },
    })
    const tool = registered.find((def: any) => def.name === 'aop_delivery')
    const pending = tool.execute(
      { objective: 'Deliver something.' },
      { agent: {}, signal: new AbortController().signal },
    )
    while (phaseListener === undefined) await Promise.resolve()
    phaseListener({ id: 'other-run', meta: {} }, 'Stray phase')
    phaseListener({ id: 'run-1', meta: {} }, 'Review')
    await expect(pending).rejects.toThrow('phase "Review" exceeded phaseTimeoutMs')
    expect(cancels).toEqual(['phase "Review" exceeded phaseTimeoutMs'])
  })

  // Real timers: the wall-clock timeout firing (or NOT firing during
  // implementation) is the behavior under test.
  it('does not arm the phase timer during the implementation phase', async () => {
    const cancels: string[] = []
    let phaseListener: ((info: any, title: string) => void) | undefined
    const { registered } = await mountHostAop({
      config: { runTimeoutMs: 60_000, phaseTimeoutMs: 10 },
      onEvent: (_name: string, callback: any) => {
        phaseListener = callback
        return () => { phaseListener = undefined }
      },
      run: () => {
        const { promise, resolve } = Promise.withResolvers<any>()
        return {
          id: 'run-1',
          result: promise,
          cancel: (reason: string) => {
            cancels.push(reason)
            resolve({ stopReason: 'cancelled', error: reason, agentsStarted: 0, value: undefined })
          },
          dispose: () => Promise.resolve(),
        }
      },
    })
    const tool = registered.find((def: any) => def.name === 'aop_delivery')
    const pending = tool.execute(
      { objective: 'Deliver something.' },
      { agent: {}, signal: new AbortController().signal },
    )
    while (phaseListener === undefined) await Promise.resolve()
    phaseListener({ id: 'run-1', meta: {} }, 'Plan')
    phaseListener({ id: 'run-1', meta: {} }, 'Implementation')
    await new Promise(resolve => setTimeout(resolve, 40))
    phaseListener({ id: 'run-1', meta: {} }, 'Ship')
    await new Promise(resolve => setTimeout(resolve, 40))
    expect(cancels).toEqual([])
    phaseListener({ id: 'run-1', meta: {} }, 'Review')
    await expect(pending).rejects.toThrow('phase "Review" exceeded phaseTimeoutMs')
    expect(cancels).toEqual(['phase "Review" exceeded phaseTimeoutMs'])
  })

  it('throws the real child error from validateChildResult', async () => {
    const session = {
      id: 'child-1',
      firstLiveSeq: 7,
      header: { origin: 'subagent', parentSession: 'parent-1', seedLength: undefined },
      events: [{ type: 'turn/end', data: { reason: { kind: 'error', error: { message: 'review crashed hard' } } } }],
    }
    const { registered, startedRuns } = await mountHostAop({ childSession: session })
    const tool = registered.find((def: any) => def.name === 'aop_delivery')
    await tool.execute(
      { objective: 'Deliver something.' },
      { agent: { session: { header: { id: 'parent-1' } } }, signal: new AbortController().signal },
    )
    const validator = startedRuns[0].validateChildResult
    const info = {
      seq: 1,
      label: 'Review',
      phase: 'Review',
      childId: 'child-1',
      localAgent: { id: 'child-1', session },
      sessionStartSeq: 7,
    }
    expect(() => validator(info, { stopReason: 'error' })).toThrow('Phase "Review" child failed (error): review crashed hard')
  })

  it('checks provider-only routes for registration', async () => {
    const roles = roleDefaults()
    roles.review = { provider: 'ghost-route', tools: [{ name: 'read', access: 'read' }] }
    const { registered, startedRuns } = await mountHostAop({
      roles,
      llm: {
        listModels: async (provider: string) => {
          if (provider === 'ghost-route') throw Object.assign(new Error('no adapter'), { code: 'NO_ADAPTER' })
          return [{ id: 'any-model' }]
        },
        resolveModelInfo: async (provider: string, model: string) => ({ provider, id: model }),
      },
    })
    const tool = registered.find((def: any) => def.name === 'aop_delivery')
    await expect(tool.execute(
      { objective: 'Deliver something.' },
      { agent: {}, signal: new AbortController().signal },
    )).rejects.toThrow('Role "review" provider "ghost-route" failed its registration check: no adapter')
    expect(startedRuns).toHaveLength(0)
  })


  it('ignores stale child errors when the final turn ended differently', async () => {
    const session = {
      id: 'child-1',
      firstLiveSeq: 7,
      header: { origin: 'subagent', parentSession: 'parent-1', seedLength: undefined },
      events: [
        { type: 'turn/end', data: { reason: { kind: 'error', error: { message: 'old crash' } } } },
        { type: 'turn/end', data: { reason: { kind: 'aborted', reason: { kind: 'legacy' } } } },
      ],
    }
    const { registered, startedRuns } = await mountHostAop({ childSession: session })
    const tool = registered.find((def: any) => def.name === 'aop_delivery')
    await tool.execute(
      { objective: 'Deliver something.' },
      { agent: { session: { header: { id: 'parent-1' } } }, signal: new AbortController().signal },
    )
    const validator = startedRuns[0].validateChildResult
    const info = {
      seq: 1,
      label: 'Review',
      phase: 'Review',
      childId: 'child-1',
      localAgent: { id: 'child-1', session },
      sessionStartSeq: 7,
    }
    expect(() => validator(info, { stopReason: 'aborted' })).not.toThrow()
  })
})

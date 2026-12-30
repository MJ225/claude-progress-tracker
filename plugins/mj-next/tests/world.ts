// The app, faked: what the mod asks of it is answered here and written down.
import { mock } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { AgentInfo, On, RenderSurface } from 'claude-code'

export const STEPS = [
  { label: 'Fix the coupon', prompt: 'Fix the coupon line in cart.py, then run test_cart.py.' },
  { label: 'Run test_cart.py', prompt: 'Run test_cart.py and tell me what fails.' },
  { label: 'Why did it slip by?', prompt: 'Why did the tests in test_cart.py not catch this?' },
]
export const LONG = 'The coupon is taken off as a flat amount and not as a percentage, so small carts go negative.'
const NONE = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }

/** Steps in the words Claude is asked to use for them, a line each. */
export const written = (steps: readonly unknown[]) =>
  steps.map(step => {
    const { label, prompt } = step as { label: string; prompt: string }
    return JSON.stringify({ button: label, message: prompt })
  }).join('\n')

export const answer = (steps: unknown) =>
  ({ isAnswered: true, text: Array.isArray(steps) ? written(steps) : String(steps), usage: NONE }) as const
export const failure = (reason: string) => ({ isAnswered: false, reason, usage: NONE }) as const

export function world(on: On, store: Record<string, unknown> = {}) {
  const clock = mock.clock(on, { now: 1_000_000 })
  const seen = {
    clock,
    store: new Map(Object.entries(store)),
    asked: [] as string[],
    filled: [] as { text: string; mode?: string }[],
    toasts: [] as string[],
    suggested: [] as string[],
    submitted: 0,
    replies: [answer(STEPS)] as unknown[],
    replyAfterMs: 0,
    surfaces: ['desktop'] as RenderSurface[],
    agents: [] as Partial<AgentInfo>[],
    commands: ['commit', 'water-plants'],
    draft: '',
    // How long a write takes.
    setAfterMs: 0,
    /** What the app answers to a tool call: its card is shown, or refused. */
    called: { result: {} } as unknown,
    calledAfterMs: 0,
    calls: 0,
    /** The rows of the chat, oldest first. */
    rows: [] as { role: string; text: string; toolUses: unknown[]; uuid: string }[],
    /** The app refuses to hand out the rows. */
    isUnread: false,
    /** How long reading them takes. */
    readAfterMs: 0,
    logs: [] as string[],
    fill: { isFilled: true } as { isFilled: boolean; refusal?: string },
  }
  on('store.get', (_, e) => ({ value: seen.store.get(e.key) }) as never)
  on('store.set', async (_, e) => {
    if (seen.setAfterMs > 0) await clock.sleep(seen.setAfterMs)
    seen.store.set(e.key, e.value)
    return { value: { isSet: true, version: 1 } } as never
  })
  on('store.delete', (_, e) => {
    seen.store.delete(e.key)
    return { value: { isSet: true, version: 0 } } as never
  })
  on('store.keys', () => ({ value: [...seen.store.keys()] }) as never)
  on('session.surfaces', () => ({ value: seen.surfaces }))
  on('session.id', () => ({ value: 'chat-1' }))
  on('session.messages', async (_, e) => {
    if (seen.readAfterMs > 0) await clock.sleep(seen.readAfterMs)
    if (seen.isUnread) return { value: { deny: 'not now' } } as never
    if (e.after === undefined) return { value: seen.rows.slice(-(e.last ?? 4096)) } as never
    const at = seen.rows.findIndex(one => one.uuid === e.after)
    return { value: at === -1 ? { deny: 'gone' } : seen.rows.slice(at + 1) } as never
  })
  on('agent.list', () => ({ value: seen.agents }) as never)
  on('command.list', () => ({ value: seen.commands.map(name => ({ name, description: '', source: 'user' })) }) as never)
  on('model.fork', async (_, e) => {
    seen.asked.push(e.prompt)
    const reply = seen.replies.length > 1 ? seen.replies.shift() : seen.replies[0]
    if (seen.replyAfterMs > 0) await clock.sleep(seen.replyAfterMs)
    if (reply instanceof Error) throw reply
    return { value: reply } as never
  })
  on('tool.call', async () => {
    seen.calls += 1
    if (seen.calledAfterMs > 0) await clock.sleep(seen.calledAfterMs)
    return seen.called as never
  })
  on('prompt.read', () => ({ value: { text: seen.draft, cursor: seen.draft.length } }) as never)
  on('prompt.fill', (_, e) => {
    seen.filled.push({ text: e.text, mode: e.mode })
    return seen.fill as never
  })
  on('prompt.suggest', (_, e) => {
    seen.suggested.push(e.text)
    return { isShown: e.text !== '' && seen.draft === '' }
  })
  on('prompt.submit', (_, e) => {
    seen.submitted += 1
    return { text: e.text }
  })
  on('ui.toast', (_, e) => {
    seen.toasts.push(String((e as { text?: string }).text))
    return { value: undefined } as never
  })
  on('ui.log', (_, e) => {
    seen.logs.push(String((e as { text?: string }).text))
    return { value: undefined } as never
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))
  on('session.load', () => ({ skip: 'not now' }))
  on('session.attach', (_, e) => ({ clientId: e.clientId }))
  on('session.state', (_, e) => ({ status: e.status }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  return seen
}

export const start = ($: Engine, turnId = 't1', agentId?: string, text = 'go') =>
  $.turn.start({ text, turnId, ...(agentId ? { agentId } : {}) })

export const finish = ($: Engine, over: { answer?: string; turnId?: string; agentId?: string; reason?: 'answer' | 'aborted' | 'error'; durationMs?: number } = {}) =>
  $.turn.complete({ answer: LONG, durationMs: 5, isAborted: over.reason === 'aborted', turnId: 't1', reason: 'answer', ...over })

/** Adds what a turn wrote in the chat: a line for each text, and a tool's use for each `tool:`. */
export function wrote(app: ReturnType<typeof world>, ...lines: string[]) {
  for (const line of lines) {
    const tool = /^tool:(.+)$/.exec(line)?.[1]
    app.rows.push({ role: 'assistant', text: tool ? '' : line, toolUses: tool ? [{ tool }] : [], uuid: `r${app.rows.length}` })
  }
}

/** One element as `drawn()` gives it, with what `find` leaves out: its hover. */
export type Part = { type: string; props: Record<string, unknown>; hover?: Record<string, unknown>; children?: unknown[] }

export function partsOf(tree: unknown): Part[] {
  if (typeof tree !== 'object' || tree === null) return []
  const part = tree as Part
  return [part, ...(part.children ?? []).flatMap(partsOf)]
}

export const row = <S extends RenderSurface = 'desktop'>(surface: S = 'desktop' as S, props: Record<string, unknown> = {}) =>
  ({
    plugin: 'mj-next',
    component: 'AbovePrompt',
    surface,
    props: {
      hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 110,
      scroll: { offset: 0, bodyRows: 20 }, view: {}, ...props,
    },
  }) as const

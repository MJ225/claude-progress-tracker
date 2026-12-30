import { expect, mock, test } from 'claude-code/testing'

import type { AgentInfo } from 'claude-code'

import { TONES, character, hike, icon } from './art'

import { answered, charged, isAnswer, resumed, jobFromRequest, progressOf, requestTitle, stepTime, timeLeft, usualStep, amount, crewOf, currentBatch, dollars, duration, elapsed, follow, jobFromChecklist, jobFromSteps, inView, mergeHelpers, modelWords, paced, percent, span, stage, tally, toolWords, totals } from './progress'
import type { Job } from '../types'

const T0 = 1_800_000_000_000
const agent = (id: string, more: Partial<AgentInfo> = {}): AgentInfo => ({
  id, description: `Task ${id}`, type: 'general-purpose', status: 'running', kind: 'local_agent',
  taskStatus: 'running', label: `Task ${id}`, startTime: T0, cwd: '/', tokenCount: 0, tokenSamples: [], hasRow: true, ...more,
})
const usage = [{ model: 'm', input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }] as unknown as NonNullable<AgentInfo['usage']>
const PANE = {
  plugin: 'progress-tracker', component: 'Pane', requestId: 'progress-tracker',
  props: { title: 'Progress tracker', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 80 }, view: {} },
} as const

const stepsOf = (...status: string[]) => ({ title: 'Demo', steps: status.map((one, i) => ({ title: `Step ${i + 1}`, status: one })) })
// a job large enough to show: with a step to come, or none
const shownOf = (...status: string[]) => stepsOf(...status, ...Array.from({ length: Math.max(0, 3 - status.length) }, () => (status.includes('running') ? 'pending' : 'skipped')))
const jobAt = (...status: string[]): Job => jobFromSteps(stepsOf(...status))!

test('reads the steps, from its own tool and the thread checklist', () => {
  const own = jobAt('done', 'skipped', 'running', 'pending')
  expect([own.done, own.total, own.step, own.isFinished, percent(own)]).toEqual([2, 4, 'Step 3', false, 50])
  expect([jobAt('done', 'done').isFinished, percent(jobAt('done', 'done')), jobAt('done', 'failed').isFinished, percent(jobAt('done', 'failed'))]).toEqual([true, 100, true, 50])
  expect([stage(jobAt('done', 'failed')), stage(jobAt('done')), stage(jobAt('running'))]).toEqual(['Ended, 1 failed', 'All steps finished', 'Now: Step 1'])
  expect([jobFromSteps(null), jobFromSteps({ title: 'x' }), jobFromSteps({ steps: [{}, 4, null] })]).toEqual([null, null, null])
  expect(jobAt('nonsense').steps[0]?.state).toBe('pending')
  const list = jobFromChecklist({ text: 'Building\n\n✓ One\n✱ Two\n○ Three' })
  expect([list?.title, list?.step, list?.steps.map(step => step.state)]).toEqual(['Building', 'Two', ['done', 'running', 'pending']])
})

test('a job keeps its id as it moves, and a second run gets its own', () => {
  const first = follow(null, jobAt('running'), 1)
  const ended = follow(first, jobAt('done'), 2)
  expect(ended.id).toBe(first.id)
  expect(follow(ended, jobAt('running'), 3).id).not.toBe(first.id)
  const half = follow(null, jobAt('done', 'running'), 4)
  expect(follow(half, { ...jobAt('done', 'done'), title: 'Renamed' }, 5).id).toBe(half.id)
  expect(follow(half, jobAt('running', 'pending'), 6).id).not.toBe(half.id)
})

test('figures read plainly', () => {
  expect([duration(27_000), duration(185_000), duration(3_729_000)]).toEqual(['0:27', '3:05', '1:02:09'])
  expect([dollars(null), dollars(0.004), dollars(0.126)]).toEqual(['no cost yet', '<$0.01', '≈$0.13'])
  expect([amount(0), amount(38_400), amount(999_700)]).toEqual(['0', '38k', '1.0M'])
  expect(['claude-opus-5-5[1m]', 'claude-haiku-5-5-20260101', 'claude-sonnet-5-20260101', 'other'].map(modelWords)).toEqual(['Opus 5.5', 'Haiku 5.5', 'Sonnet 5', 'other'])
  const ended = { ...follow(null, jobAt('running'), T0), endedAt: T0 + 60_000 }
  expect([span(ended, [], T0 + 999_000), span(null, [], T0)]).toEqual(['1:00', '–'])
  expect(inView(jobAt(...Array.from({ length: 12 }, (_, i) => (i < 5 ? 'done' : 'pending'))))).toEqual({ from: 3, to: 11 })
})

test('a finished helper keeps its end time and cost after the engine drops it', () => {
  const running = mergeHelpers([], [agent('a')], new Map(), T0 + 5000)
  expect([running[0]?.endedAt, running[0]?.usd]).toEqual([null, null])
  const ended = mergeHelpers(running, [agent('a', { status: 'completed', cost: { usd: 0.2 }, usage })], new Map(), T0 + 9000)
  const later = mergeHelpers(ended, [agent('a', { status: 'completed', cost: { usd: 0.2 }, usage })], new Map(), T0 + 60_000)
  const dropped = mergeHelpers(later, [], new Map(), T0 + 90_000)
  expect([dropped[0]?.status, dropped[0]?.endedAt, dropped[0]?.usd]).toEqual(['done', T0 + 9000, 0.2])
})

test('time counts work only: not a wait, not a rest, and never a guess', () => {
  const at = (s: number) => T0 + s * 1000
  let list = mergeHelpers([], [agent('a')], new Map(), at(10))
  list = mergeHelpers(list, [agent('a', { status: 'completed' })], new Map(), at(20))
  expect(elapsed(list[0]!, at(500))).toBe('0:20')
  list = mergeHelpers(list, [agent('a')], new Map(), at(600))
  expect([elapsed(list[0]!, at(605)), list[0]!.startedAt]).toEqual(['0:25', at(600)])
  list = mergeHelpers(list, [agent('a', { status: 'waiting' })], new Map(), at(610))
  expect(elapsed(list[0]!, at(900))).toBe('0:30')
  list = mergeHelpers(list, [], new Map(), at(1000))
  expect([list[0]!.status, elapsed(list[0]!, at(2000))]).toEqual(['ended', '0:30'])
  const late = mergeHelpers([], [agent('b', { status: 'completed' })], new Map(), at(3600))
  expect(elapsed(late[0]!, at(3700))).toBe('time unknown')
})

test('totals say what is missing', () => {
  const list = mergeHelpers([], [agent('a', { cost: { usd: 0.42 }, usage }), agent('b', { status: 'failed' }), agent('c', { status: 'idle' })], new Map(), T0)
  expect([tally(list), totals(list).cost]).toEqual(['1 running, 1 waiting, 1 failed', '≈$0.42'])
  expect([totals(list).note.includes('2 not priced yet'), totals(list.slice(0, 1)).note.includes('not priced')]).toEqual([true, false])
})

test('a batch counts helpers that overlapped, not older ones', () => {
  const list = mergeHelpers([], [agent('old', { status: 'completed' })], new Map(), T0 + 1000)
  const all = mergeHelpers(list, [agent('b', { startTime: T0 + 50_000 })], new Map(), T0 + 60_000)
  expect(currentBatch(all).map(h => h.id)).toEqual(['b'])
})

test('panel and bar draw and tick on every surface', async ($, on) => {
  const time = mock.clock(on, { now: T0 })
  let agents: AgentInfo[] = []
  on('command.register', () => ({ value: { command: 'progress-tracker' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__progress-tracker__steps' } }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.list', () => ({ value: agents }))
  on('classic.PostToolUse', () => ({}))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  agents = [agent('a', { cost: { usd: 0.42 }, usage }), agent('b')]
  await time.advance(65_000)
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text', text: /2 tokens · ≈\$0\.42 · 1:05/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /no cost yet · 1:05/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Helpers at work · 2/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /1 not priced yet/ })).toBeDefined()
    await ui.unmount()
  }

  agents = [agent('a', { status: 'completed', cost: { usd: 0.42 }, usage }), agent('b')]
  await time.advance(60_000)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /· 1:06/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /· 2:05/ })).toBeDefined()
  await ui.unmount()
})

const BAND = { plugin: 'progress-tracker', component: 'AbovePrompt', props: { hasSurvey: false, isWorking: true } } as const

test('its own tool opens the panel at once and draws the steps and the share', async ($, on) => {
  const time = mock.clock(on, { now: T0 })
  let opened = 0
  on('ui.open', () => {
    opened += 1
    return { value: { isPlaced: true } } as never
  })
  const call = (...status: string[]) => $.tool.call({ tool: 'mcp__progress-tracker__steps', ...shownOf(...status) } as never)
  await call('running', 'pending')
  await call('done', 'running')
  expect(opened).toBe(1)
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const band = await $.ui.mount({ ...BAND, surface } as never)
    expect(await band.find({ type: 'Text', text: /33% · <1 min left/ })).toBeDefined()
    await band.unmount()
    const pane = await $.ui.mount({ ...PANE, surface })
    if (surface === 'terminal') expect(await pane.find({ type: 'Text', text: /▶ Step 2 \(running\)/ })).toBeDefined()
    else {
      expect(await pane.find({ type: 'Text', text: /1\. Step 1/ })).toBeDefined()
      expect(await pane.find({ type: 'Text', text: /^Running$/ })).toBeDefined()
      expect(await pane.find({ type: 'Text', text: /^33%$/ })).toBeDefined()
    }
    await pane.unmount()
  }
  await call('done', 'done')
  await time.advance(1000)
  await call('running', 'pending')
  expect(opened).toBe(2)
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
  expect(await band.find({ type: 'Text', text: /0% · ~\d+ min/ })).toBeDefined()
  await band.unmount()
})

test("a helper's own parts move its row, not the job", async ($, on) => {
  const time = mock.clock(on, { now: T0 })
  on('command.register', () => ({ value: { command: 'progress-tracker' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__progress-tracker__steps' } }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('agent.list', () => ({ value: [agent('a', { model: 'claude-opus-5-5', effort: 'low', tokenCount: 38_000 })] }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: 'mcp__progress-tracker__steps', ...stepsOf('running', 'pending') } as never)
  await $.tool.call({ tool: 'mcp__progress-tracker__steps', agentId: 'a', ...stepsOf('done', 'running', 'pending') } as never)
  await time.advance(2000)
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await pane.find({ type: 'Text', text: /^1\/3 · Step 2$/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /Opus 5\.5 · low effort/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /^0%$/ })).toBeDefined()
  await pane.unmount()
})

test('a job left alone pauses, and its time leaves the wait out', () => {
  const begun = follow(null, jobAt('done', 'running'), T0)
  const still = paced(begun, false, T0 + 60_000)
  expect([stage(still), span(still, [], T0 + 900_000)]).toEqual(['Paused at: Step 2', '1:00'])
  expect(paced(still, false, T0 + 70_000)).toBe(still)
  const again = paced(still, true, T0 + 600_000)
  expect([stage(again), span(again, [], T0 + 610_000)]).toEqual(['Now: Step 2', '1:10'])
  expect(span(follow(still, jobAt('done', 'done'), T0 + 600_000), [], T0 + 999_000)).toBe('1:00')
})

test('a failed step tried again carries the job on; older work is not counted', () => {
  const failed = follow(null, jobAt('done', 'failed'), T0)
  const again = follow(failed, jobAt('done', 'running'), T0 + 60_000)
  expect([again.id === failed.id, span(again, [], T0 + 65_000)]).toEqual([true, '0:05'])
  const old = mergeHelpers([], [agent('a', { status: 'idle', cost: { usd: 1 }, usage })], new Map(), T0)
  const job = follow(null, jobAt('running'), T0 + 1000, old)
  expect(crewOf(job, old)).toEqual([])
  const more = mergeHelpers(old, [agent('a', { cost: { usd: 1.25 }, usage: [...usage, ...usage] })], new Map(), T0 + 2000)
  expect([totals(crewOf(job, more)).cost, totals(crewOf(job, more)).tokens]).toEqual(['≈$0.25', '2'])
})

test('the bar above the prompt shows with a job only', async ($, on) => {
  mock.clock(on, { now: T0 })
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  const reads = async (text: RegExp) => {
    for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
      const band = await $.ui.mount({ ...BAND, surface } as never)
      expect(await band.find({ type: 'Text', text })).toBeDefined()
      expect(await band.find({ key: 'hide' })).toBeUndefined()
      await band.unmount()
    }
  }
  const isNone = async () => {
    for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
      const band = await $.ui.mount({ ...BAND, surface } as never)
      expect([await band.find({ key: 'open' }), await band.find({ type: 'Text', text: /\d%/ })]).toEqual([undefined, undefined])
      await band.unmount()
    }
  }
  await isNone()
  await $.tool.call({ tool: 'mcp__progress-tracker__steps', ...shownOf('done', 'done') } as never)
  await reads(/100%/)
  await $.prompt.submit({ text: 'next', origin: { kind: 'composer' } } as never)
  await isNone()
})

const ROOMS = [17, 19, 22, 30, 38, 46, 60]

// a panel with every kind of row in it, in a room of that many rows
async function crowded($: any, on: any) {
  const time = mock.clock(on, { now: T0 })
  on('command.register', () => ({ value: { command: 'progress-tracker' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__progress-tracker__steps' } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('agent.list', () => ({ value: ['running', 'running', 'idle', 'completed', 'failed', 'killed'].map((status, i) => agent(`h${i}`, { description: `Summarise a file with quite a long name ${i}`, status: status as never, model: 'claude-opus-5-5', cost: { usd: 0.05 }, usage })) }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: 'mcp__progress-tracker__steps', ...shownOf('done', 'done', 'running', 'pending', 'pending') })
  await $.tool.call({ tool: 'mcp__progress-tracker__steps', agentId: 'h0', ...shownOf('done', 'running', 'pending') })
  await time.advance(2000)
}
const roomOf = (bodyRows: number, bodyColumns = 45) => ({ ...PANE, props: { ...PANE.props, bodyColumns, scroll: { offset: 0, bodyRows } } })

test('the bar is placed at the foot of what shows, wherever the panel is scrolled', async ($, on) => {
  await crowded($, on)
  for (const surface of ['desktop', 'vscode', 'mobile'] as const) {
    for (const bodyRows of ROOMS) {
      for (const offset of [0, 7, 31]) {
        const at = roomOf(bodyRows)
        const pane = await $.ui.mount({ ...at, props: { ...at.props, scroll: { offset, bodyRows } }, surface } as never)
        const tree = (await pane.drawn()) as any
        const bar = tree.children.at(-1)
        expect([tree.props.minHeight, tree.props.height]).toEqual([offset + bodyRows, undefined])
        expect(bar.props.position).toBe('absolute')
        expect(Math.abs(bar.props.top + bar.props.height - (offset + bodyRows + 1)) < 0.001).toBe(true)
        expect(JSON.stringify(bar)).toContain('40%')
        // every helper is in the one scroll, with no pages
        expect(await pane.findAll({ type: 'Text', text: /quite a long name \d/ })).toHaveLength(6)
        await pane.unmount()
      }
    }
  }
})

test('the picture fills the panel at any width', async ($, on) => {
  await crowded($, on)
  // a panel of 563 px was told it had 67 cells
  const cell = 563 / 67
  for (const columns of [15, 22, 45, 67, 120, 200]) {
    const pane = await $.ui.mount({ ...roomOf(40, columns), surface: 'desktop' } as never)
    const scene = (((await pane.drawn()) as any).children as any[]).find(child => child.type === 'Svg')
    // without a width the app caps the picture at the panel, so it only has to be drawn wide enough
    expect([scene.props.width, scene.props.height]).toEqual([undefined, undefined])
    expect(Number(/width="([\d.]+)"/.exec(scene.props.source)![1]) >= columns * cell).toBe(true)
    expect(scene.props.source.length < 131072).toBe(true)
    await pane.unmount()
  }
})

test('the cross closes the bar and the panel until the command is run', async ($, on) => {
  const time = mock.clock(on, { now: T0 })
  let isUp = false
  let toasts = 0
  on('ui.open', () => ((isUp = true), { value: { isPlaced: true } }) as never)
  on('ui.close', () => ((isUp = false), { value: undefined }) as never)
  on('ui.toast', () => ((toasts += 1), { value: undefined }) as never)
  on('ui.panes', () => ({ value: isUp ? [{ id: 'progress-tracker', title: 'Progress tracker', isShown: true, isFocused: false, isPlaced: true }] : [] }) as never)
  on('command.register', () => ({ value: { command: 'progress-tracker' } }) as never)
  on('tool.register', () => ({ value: { tool: 'mcp__progress-tracker__steps' } }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }) as never)
  on('agent.list', () => ({ value: [] }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as never)
  const call = (title: string) => $.tool.call({ tool: 'mcp__progress-tracker__steps', ...stepsOf('running', 'pending'), title } as never)
  for (const surface of ['desktop', 'terminal', 'vscode', 'mobile'] as const) {
    await $.command.run({ command: 'progress-tracker', args: '' } as never)
    await call(`One ${surface}`)
    const band = await $.ui.mount({ ...BAND, surface } as never)
    expect([isUp, (await band.find({ key: 'close' })) !== undefined]).toEqual([true, true])
    const before = toasts
    await band.press({ key: 'close' })
    expect([isUp, toasts - before, await band.find({ key: 'open' })]).toEqual([false, 1, undefined])
    // a new job does not bring it back by itself
    await call(`Two ${surface}`)
    await time.advance(2000)
    expect([isUp, await band.find({ key: 'open' })]).toEqual([false, undefined])
    await $.command.run({ command: 'progress-tracker', args: '' } as never)
    expect([isUp, (await band.find({ type: 'Text', text: /Step 1/ })) !== undefined || surface === 'terminal']).toEqual([true, true])
    expect(await band.find({ key: 'open' })).toBeDefined()
    await band.unmount()
  }
})

test('on the desktop the two buttons of the bar show on hover only', async ($, on) => {
  mock.clock(on, { now: T0 })
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  await $.tool.call({ tool: 'mcp__progress-tracker__steps', ...shownOf('done', 'running') } as never)
  for (const surface of ['desktop', 'vscode', 'mobile'] as const) {
    const band = await $.ui.mount({ ...BAND, surface } as never)
    const drawn = JSON.stringify(await band.drawn())
    expect(drawn.split('"display":"none"').length - 1).toBe(surface === 'desktop' ? 2 : 0)
    expect(await band.find({ key: 'open' })).toBeDefined()
    expect(await band.find({ key: 'close' })).toBeDefined()
    await band.unmount()
  }
})

test('with no job the panel still has its bar', async ($, on) => {
  mock.clock(on, { now: T0 })
  const pane = await $.ui.mount({ ...roomOf(40), surface: 'desktop' } as never)
  expect(await pane.find({ type: 'Text', text: /No job yet/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: /^0%$/ })).toBeDefined()
  await pane.unmount()
})

test('a new request takes over from a job left unfinished, until steps move', async ($, on) => {
  const time = mock.clock(on, { now: T0 })
  on('command.register', () => ({ value: { command: 'progress-tracker' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__progress-tracker__steps' } }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('agent.list', () => ({ value: [] }))
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('turn.complete', () => ({ text: '' }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const says = async (text: RegExp) => {
    const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
    expect(await band.find({ type: 'Text', text })).toBeDefined()
    await band.unmount()
  }
  const isNone = async () => {
    const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
    expect(await band.find({ key: 'strip' })).toBeUndefined()
    await band.unmount()
  }
  const call = () => $.tool.call({ tool: 'mcp__progress-tracker__steps', ...shownOf('done', 'running') } as never)
  await $.turn.start({ turnId: 't', text: '', messageCount: 1 } as never)
  await call()
  await says(/^Step 2$/)
  await $.turn.complete({ turnId: 't', answer: '', durationMs: 1, isInterrupted: false, reason: 'answer' } as never)
  await time.advance(2000)
  await says(/Paused at: Step 2/)
  await $.prompt.submit({ text: 'other', origin: { kind: 'composer' } } as never)
  await $.turn.start({ turnId: 't', text: '', messageCount: 1 } as never)
  await time.advance(2000)
  await isNone()
  await call()
  await time.advance(2000)
  await says(/^Step 2$/)
})

test('an answer keeps a paused job, and a job left for another question comes back', async ($, on) => {
  const time = mock.clock(on, { now: T0 })
  on('command.register', () => ({ value: { command: 'progress-tracker' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__progress-tracker__steps' } }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('agent.list', () => ({ value: [] }))
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('turn.complete', () => ({ text: '' }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const says = async (text: RegExp) => {
    const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
    expect(await band.find({ type: 'Text', text })).toBeDefined()
    await band.unmount()
  }
  const isNone = async () => {
    const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
    expect(await band.find({ key: 'strip' })).toBeUndefined()
    await band.unmount()
  }
  const call = () => $.tool.call({ tool: 'mcp__progress-tracker__steps', ...shownOf('done', 'running') } as never)
  const turn = async (text: string, answer: string, during: () => Promise<unknown> = async () => undefined) => {
    await $.prompt.submit({ text, origin: { kind: 'composer' } } as never)
    await $.turn.start({ turnId: 't', text, messageCount: 1 } as never)
    await time.advance(2000)
    await during()
    await $.turn.complete({ turnId: 't', answer, durationMs: 1, isInterrupted: false, reason: 'answer' } as never)
    await time.advance(2000)
  }
  await turn('start', 'Half way.', call)
  await says(/Paused at: Step 2/)
  await turn('yes', 'Shall I use the blue one?', () => says(/^Step 2$/))
  await turn('the green one looks better to me', 'Noted.', () => says(/^Step 2$/))
  await turn('how is the weather in Paris today', 'Sunny.', isNone)
  await turn('continue', 'Which one?\n- red\n- blue\n\nEither is fine.', () => says(/^Step 2$/))
  await turn('the blue one looks better', 'Noted.', () => says(/^Step 2$/))
  // a turn nobody asked for does not take the question away
  await turn('go on', 'Which one now?')
  await $.turn.start({ turnId: 't', text: '', messageCount: 1 } as never)
  await $.turn.complete({ turnId: 't', answer: 'A helper ended.', durationMs: 1, isInterrupted: false, reason: 'answer' } as never)
  await time.advance(2000)
  await turn('the red one after all', 'Noted.', () => says(/^Step 2$/))
  await $.turn.start({ turnId: 't', text: '', messageCount: 1 } as never)
  await $.turn.complete({ turnId: 't', answer: 'Half', durationMs: 1, isAborted: true, reason: 'aborted' } as never)
  await time.advance(2000)
  await turn('use a smaller font there', 'Noted.', () => says(/^Step 2$/))
  await $.prompt.submit({ text: '/some-skill x', command: { name: 'some-skill' }, origin: { kind: 'composer' } } as never)
  await isNone()
  await turn('now finish the job we had', 'Done.', async () => {
    await isNone()
    await $.tool.call({ tool: 'mcp__progress-tracker__steps', ...shownOf('done', 'done') } as never)
    await says(/^100%/)
  })
})

test('without a job the panel goes too, and comes back with the job', async ($, on) => {
  const time = mock.clock(on, { now: T0 })
  let isOpen = false
  on('command.register', () => ({ value: { command: 'progress-tracker' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__progress-tracker__steps' } }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('turn.complete', () => ({ text: '' }))
  on('ui.open', () => ((isOpen = true), { value: { isPlaced: true } }) as never)
  on('ui.close', () => ((isOpen = false), { value: undefined }) as never)
  on('ui.panes', () => ({ value: isOpen ? [{ id: 'progress-tracker', isPlaced: true, isShown: true }] : [] }) as never)
  let agents: unknown[] = []
  on('agent.list', () => ({ value: agents }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
  const seen = async () => [(await band.find({ key: 'strip' })) !== undefined, isOpen]
  const steps = (...states: string[]) => $.tool.call({ tool: 'mcp__progress-tracker__steps', ...shownOf(...states) } as never)
  const start = async (text: string) => {
    await $.prompt.submit({ text, origin: { kind: 'composer' } } as never)
    await $.turn.start({ turnId: 't', text, messageCount: 1 } as never)
    await time.advance(2000)
  }
  const end = async () => {
    await $.turn.complete({ turnId: 't', answer: 'Done.', durationMs: 1, isInterrupted: false, reason: 'answer' } as never)
    await time.advance(2000)
  }
  await start('what is a pilot')
  expect(await seen()).toEqual([false, false])
  await end()
  await start('build the page')
  await steps('done', 'running')
  expect(await seen()).toEqual([true, true])
  await end()
  // waiting for the person it is still a job
  expect(await seen()).toEqual([true, true])
  await start('what is the time in Paris now')
  expect(await seen()).toEqual([false, false])
  await steps('done', 'running')
  expect(await seen()).toEqual([true, true])
  await steps('done', 'done')
  await end()
  // one or two helpers are none, three are
  await start('read the two files')
  expect(await seen()).toEqual([false, false])
  agents = ['a', 'b'].map(id => agent(id, { status: 'running', startTime: T0 + 14_000 }))
  await time.advance(2000)
  expect(await seen()).toEqual([false, false])
  agents = ['a', 'b', 'c'].map(id => agent(id, { status: 'running', startTime: T0 + 14_000 }))
  await time.advance(2000)
  expect(await seen()).toEqual([true, true])
  agents = []
  await end()
  // done, its panel stays to be read until something else is asked
  await start('build another page')
  await steps('done', 'running')
  await steps('done', 'done')
  await end()
  for (let second = 0; second < 12; second += 1) await time.advance(1000)
  expect(await seen()).toEqual([false, true])
  // opened by hand it stays with no job, until the next message
  await start('thanks for that one')
  expect(await seen()).toEqual([false, false])
  await end()
  await $.command.run({ command: 'progress-tracker', args: '' } as never)
  await time.advance(2000)
  expect(await seen()).toEqual([true, true])
  await start('and what about lunch')
  expect(await seen()).toEqual([false, false])
  await band.unmount()
})

test('a job picked up again keeps its start, and only the time between is left out', () => {
  const left = { ...follow(null, jobAt('done', 'running'), T0), pausedAt: T0 + 60_000 }
  const request = { ...jobFromRequest('go on then'), startedAt: T0 + 100_000 }
  const back = follow(resumed(left, request), jobAt('done', 'done'), T0 + 130_000)
  expect([back.id, back.startedAt, back.idleMs]).toEqual([left.id, T0, 40_000])
  expect(['yes', '1', 'ok do it', 'Go ahead.', 'Yes, go with the second option please', 'the second one'].every(said => isAnswer(said, 'Done.'))).toBe(true)
  expect(['do a review of the app', 'add a cross icon', 'nothing works', 'a joke please', '2 more ideas', 'going home now'].some(said => isAnswer(said, 'Done.'))).toBe(false)
  expect([isAnswer('the green one', 'Want me to go on?'), isAnswer('tell me about lunch', 'All set. Anything else?')]).toEqual([true, false])
})

test('an answer given through a thread keeps the job, helpers alone make one, and old messages and commands do not replace it', async ($, on) => {
  const time = mock.clock(on, { now: T0 })
  let isOpen = false
  on('command.register', () => ({ value: { command: 'progress-tracker' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__progress-tracker__steps' } }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('turn.complete', () => ({ text: '' }))
  on('tool.call', { tool: 'mcp__hearthbot__post_message' }, () => ({ result: 'ok' }) as never)
  on('ui.open', () => ((isOpen = true), { value: { isPlaced: true } }) as never)
  on('ui.close', () => ((isOpen = false), { value: undefined }) as never)
  on('ui.panes', () => ({ value: isOpen ? [{ id: 'progress-tracker', isPlaced: true, isShown: true }] : [] }) as never)
  let agents: unknown[] = []
  on('agent.list', () => ({ value: agents }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' } as never)
  const shows = async (text: RegExp) => (await band.find({ type: 'Text', text })) !== undefined
  const isBarThere = async () => (await band.find({ key: 'strip' })) !== undefined
  const steps = (...states: string[]) => $.tool.call({ tool: 'mcp__progress-tracker__steps', ...shownOf(...states) } as never)
  const send = (text: string) => $.prompt.submit({ text, origin: { kind: 'projects-relay' } } as never)
  const start = (text: string) => $.turn.start({ turnId: 't', text, messageCount: 1 } as never)
  const ask = async (text: string) => {
    await send(text)
    await start(text)
    await time.advance(2000)
  }
  const end = (answer: string) => $.turn.complete({ turnId: 't', answer, durationMs: 1, isInterrupted: false, reason: 'answer' } as never)
  await ask('build the page')
  await steps('done', 'running')
  // the question goes out through the thread's tool, not as the answer
  await $.tool.call({ tool: 'mcp__hearthbot__post_message', text: 'Which colour?' } as never)
  await end('Asked about the colour.')
  await time.advance(2000)
  await ask('the green one looks better to me')
  expect(await shows(/^Step 2$/)).toBe(true)
  // taken in while at work, it says nothing about a later turn
  await send('also make it a bit larger')
  await end('Noted.')
  await time.advance(2000)
  await start('/cost')
  await time.advance(2000)
  expect(await shows(/^Step 2$/)).toBe(true)
  await end('')
  // sent in the same second as the turn ended, something new still puts it aside
  await ask('what is the time in Paris now')
  expect(await isBarThere()).toBe(false)
  await end('Half past nine.')
  await time.advance(2000)
  // helpers alone: an answer goes on with the same request
  const at = T0 + 14_000
  await ask('read the two files')
  agents = ['a', 'b', 'c'].map(id => agent(id, { status: 'running', startTime: at }))
  await time.advance(2000)
  expect(await shows(/^read the two files$/)).toBe(true)
  agents = ['a', 'b', 'c'].map(id => agent(id, { status: 'completed', startTime: at }))
  await time.advance(1000)
  await end('Shall I apply it?')
  for (let second = 0; second < 13; second += 1) await time.advance(1000)
  expect(await isBarThere()).toBe(false)
  await start('/cost')
  await time.advance(3000)
  expect(await isBarThere()).toBe(false)
  await end('Shall I apply it?')
  await time.advance(2000)
  await ask('the first file only, thanks')
  expect(await shows(/^read the two files$/)).toBe(true)
  await pane.unmount()
  await band.unmount()
})

test('totals belong to the job shown, and one shared step does not join two jobs', () => {
  const early = mergeHelpers(mergeHelpers([], [agent('a')], new Map(), T0), [agent('a', { status: 'completed' })], new Map(), T0 + 1000)
  const both = mergeHelpers(early, [agent('a', { status: 'completed' }), agent('b', { startTime: T0 + 5000 })], new Map(), T0 + 5000)
  const second = follow(null, jobAt('running'), T0 + 4000)
  expect(crewOf(second, both).map(one => one.id)).toEqual(['b'])
  expect(crewOf(null, both).map(one => one.id)).toEqual(['b'])
  expect(crewOf(null, early).map(one => one.id)).toEqual(['a'])
  expect(crewOf(null, [])).toEqual([])
  const other = { ...jobAt('running', 'pending', 'pending'), title: 'Other', steps: ['Step 1', 'x', 'y'].map(title => ({ title, state: 'pending' as const })) }
  const one = follow(null, jobAt('running', 'pending', 'pending'), T0)
  expect(follow(one, other, T0 + 1).id).not.toBe(one.id)
})

test('the pictures are sound', () => {
  const statuses = ['running', 'idle', 'completed', 'failed', 'killed'] as const
  const crew = mergeHelpers([], Array.from({ length: 40 }, (_, i) => agent(`h${i}`, { status: statuses[i % 5]! })), new Map(), T0)
  const states = ['done', 'running', 'pending', 'failed', 'skipped'] as const
  const drawings = [...crew.map(one => character(one, T0)), ...states.map(one => icon(one, T0))]
  for (const job of [jobAt('running'), jobAt('pending', 'pending'), jobAt('done', 'failed'), jobAt('done', 'done'), jobAt(...Array.from({ length: 60 }, (_, i) => (i < 30 ? 'done' : 'pending')))])
    for (const width of [100, 180, 560, 1800]) drawings.push(hike(job, [], width, T0), hike(job, crew, width, T0))
  for (const drawing of drawings) {
    expect(drawing).not.toMatch(/NaN|undefined|Infinity/)
    expect(drawing.length < 131072).toBe(true)
  }
  const alike = mergeHelpers([], Array.from({ length: 36 }, (_, i) => agent(`k${i}`)), new Map(), T0)
  expect(new Set(alike.map(one => character(one, T0))).size).toBe(36)
  expect(TONES.length).toBe(6)
})

test('the button above the prompt says and does what the panel needs', async ($, on) => {
  const time = mock.clock(on, { now: T0 })
  let isUp = false
  let isBehind = false
  on('ui.open', () => ((isUp = true), { value: { isPlaced: true } }) as never)
  on('ui.close', () => ((isUp = isBehind = false), { value: undefined }) as never)
  on('ui.panes', () => ({ value: isUp ? [{ id: 'progress-tracker', title: 'Progress tracker', isShown: !isBehind, isFocused: false, isPlaced: true }] : [] }) as never)
  on('command.register', () => ({ value: { command: 'progress-tracker' } }) as never)
  on('tool.register', () => ({ value: { tool: 'mcp__progress-tracker__steps' } }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }) as never)
  on('agent.list', () => ({ value: [] }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as never)
  const run = (args: string) => $.command.run({ command: 'progress-tracker', args } as never)
  await run('')
  expect(isUp).toBe(true)
  await run('off')
  expect(isUp).toBe(false)
  await run('')
  isUp = false
  await time.advance(1000)
  for (const surface of ['desktop', 'terminal'] as const) {
    const band = await $.ui.mount({ ...BAND, surface } as never)
    const label = async () => JSON.stringify(await band.find({ key: 'open' }))
    expect(await label()).toContain('Show panel')
    await band.press({ key: 'open' })
    expect([isUp, (await label()).includes('Hide panel')]).toEqual([true, true])
    await band.press({ key: 'open' })
    expect([isUp, (await label()).includes('Show panel')]).toEqual([false, true])
    // opened, then put away some other way: the next tick has it right
    await band.press({ key: 'open' })
    isUp = false
    await time.advance(1000)
    expect(await label()).toContain('Show panel')
    // behind another tab: one press brings it to the front
    await band.press({ key: 'open' })
    isBehind = true
    await time.advance(1000)
    expect(await label()).toContain('Show panel')
    await band.press({ key: 'open' })
    expect([isUp, isBehind, (await label()).includes('Hide panel')]).toEqual([true, false, true])
    await band.press({ key: 'open' })
    await band.unmount()
  }
})

test('what was asked is read out of a relayed message, and only from the person', () => {
  const wake = (trust: string, text: string) => `@"/a/b.png" <wake reason="mention"><project id="p"><thread ts="t"><message trigger="true" trust="${trust}" id="m">${text}\n<attachment kind="image" name="image.png" id="f"></attachment></message></thread></project></wake>`
  expect(requestTitle(wake('principal', 'open &#34;Helpers&#34; &amp; scroll'))).toBe('open "Helpers" & scroll')
  expect([requestTitle(wake('relay', 'x')), requestTitle('/reload-plugins'), requestTitle('  '), requestTitle('fix\n the  bug')]).toEqual(['', '', '', 'fix the bug'])
  expect([requestTitle('/Users/me/a.md summarise'), requestTitle('hi <system-reminder id="1">x</system-reminder>')]).toEqual(['/Users/me/a.md summarise', 'hi'])
})

test('a request works while Claude or a helper does, and counts its helpers', () => {
  const asked = follow(jobAt('done') && follow(null, jobAt('done', 'done'), T0), jobFromRequest('New'), T0 + 5000)
  expect([asked.title, asked.startedAt, asked.isFinished]).toEqual(['New', T0 + 5000, false])
  expect(answered(asked, true, T0 + 6000)).toBe(asked)
  const over = answered(asked, false, T0 + 9000)
  expect([over.isFinished, progressOf(over, []).share, span(over, [], T0 + 60_000)]).toEqual([true, 100, '0:04'])
  const again = answered(over, true, T0 + 19_000)
  expect([again.isFinished, again.id === asked.id, span(again, [], T0 + 20_000)]).toEqual([false, true, '0:05'])
  const crew = mergeHelpers([], [agent('a', { status: 'completed' }), agent('b')], new Map(), T0 + 6000)
  expect(progressOf(asked, crew)).toEqual({ states: ['done', 'running', 'running'], share: 33 })
  const steps = follow(asked, jobAt('running', 'pending'), T0 + 7000)
  expect([steps.startedAt, steps.source]).toEqual([T0 + 5000, 'steps'])
  expect(follow(asked, jobFromRequest('New'), T0 + 8000).startedAt).toBe(T0 + 8000)
})

test('a new message replaces the finished job in the panel, but not one at work', async ($, on) => {
  const time = mock.clock(on, { now: T0 })
  on('command.register', () => ({ value: { command: 'progress-tracker' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__progress-tracker__steps' } }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('agent.list', () => ({ value: [] }))
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('turn.complete', () => ({ text: '' }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ask = (text: string, kind = 'projects-relay') => $.prompt.submit({ text, origin: { kind } } as never)
  const start = () => $.turn.start({ turnId: 't', text: '', messageCount: 1 } as never)
  const end = () => $.turn.complete({ turnId: 't', answer: '', durationMs: 1, isInterrupted: false, reason: 'answer' } as never)
  for (const surface of ['desktop', 'terminal'] as const) {
    const pane = await $.ui.mount({ ...PANE, surface } as never)
    const has = async (text: RegExp) => (await pane.find({ type: 'Text', text })) !== undefined
    await start()
    await $.tool.call({ tool: 'mcp__progress-tracker__steps', ...stepsOf('done', 'running') } as never)
    await ask('Also this')
    expect(await has(/^Also this$/)).toBe(false)
    await $.tool.call({ tool: 'mcp__progress-tracker__steps', ...stepsOf('done', 'done') } as never)
    await end()
    // sent while the job ran: shown as the next turn begins
    await start()
    expect(await has(/^Also this$/)).toBe(true)
    await $.tool.call({ tool: 'mcp__progress-tracker__steps', ...stepsOf('done', 'done') } as never)
    expect(await has(/^Also this$/)).toBe(true)
    await end()
    await time.advance(1000)
    await ask('from a helper', 'task-notification')
    expect(await has(/^from a helper$/)).toBe(false)
    await ask('What is new?')
    await start()
    await time.advance(1000)
    expect([await has(/^What is new\?$/), await has(/Step 1/), await has(/Working/)]).toEqual([true, false, true])
    await end()
    await time.advance(2000)
    expect([await has(/^What is new\?$/), await has(/Finished/), await has(/100%/)]).toEqual([true, true, true])
    await pane.unmount()
  }
})

test('time left comes from the steps that ended, and leaves out pauses', () => {
  const min = 60_000
  const first = follow(null, jobAt('running', 'pending', 'pending', 'pending'), T0)
  // no step ended yet: by the usual step, and up as the first one runs long
  expect([timeLeft(first, T0), timeLeft(first, T0 + 3 * min), timeLeft(first, T0, 4 * min), timeLeft(first, T0, 5000)]).toEqual(['~4 min left', '~5 min left', '~14 min left', '~1 min left'])
  expect([usualStep([5000, 9000]), usualStep([9000, 5000, 200_000])]).toEqual([min, 9000])
  const one = follow(first, jobAt('done', 'running', 'pending', 'pending'), T0 + 2 * min)
  expect([timeLeft(one, T0 + 2 * min), timeLeft(one, T0 + 3 * min), timeLeft(one, T0 + 9 * min)]).toEqual(['~5 min left', '~4 min left', '~7 min left'])
  const rested = { ...one, pausedAt: T0 + 3 * min }
  expect(timeLeft(rested, T0 + 50 * min)).toBe('~4 min left')
  expect(timeLeft(follow(rested, jobAt('done', 'running', 'pending', 'pending'), T0 + 53 * min), T0 + 53 * min)).toBe('~4 min left')
  const last = follow(one, jobAt('done', 'done', 'done', 'running'), T0 + 6 * min)
  expect([timeLeft(last, T0 + 6.5 * min), timeLeft(last, T0 + 9 * min)]).toEqual(['<1 min left', 'Longer than usual'])
  expect(timeLeft(follow(last, jobAt('done', 'done', 'done', 'done'), T0 + 8 * min), T0 + 8 * min)).toBe('')
  // steps already done when the list first came say nothing about pace
  expect(timeLeft(follow(null, jobAt('done', 'done', 'running'), T0), T0)).toBe('~1 min left')
  expect([stepTime(first), stepTime(follow(last, jobAt('done', 'done', 'done', 'done'), T0 + 8 * min))]).toEqual([null, 2 * min])
  expect([timeLeft(jobFromRequest('x'), T0), timeLeft(null, T0), timeLeft(jobAt('running'), T0)]).toEqual(['', '', ''])
  // a skipped step took no time, and a shorter list keeps the pace
  const skips = follow(follow(null, jobAt('running', 'pending', 'pending', 'pending', 'pending', 'pending'), T0), jobAt('done', 'skipped', 'skipped', 'skipped', 'running', 'pending'), T0 + 10 * min)
  expect(timeLeft(skips, T0 + 10 * min)).toBe('~15 min left')
  const two = follow(first, jobAt('done', 'done', 'running', 'pending'), T0 + 20 * min)
  expect(timeLeft(follow(two, jobAt('done', 'running', 'pending'), T0 + 20 * min), T0 + 20 * min)).toBe('~15 min left')
  const slow = follow(first, jobAt('done', 'running', 'pending', 'pending'), T0 + 30 * min)
  expect(timeLeft(slow, T0 + 30 * min)).toBe('~1 h 15 min left')
})

test('steps that run together count as one in the time left', () => {
  const min = 60_000
  const first = follow(null, jobAt('running', 'pending', 'pending', 'pending', 'pending'), T0)
  const three = follow(first, jobAt('done', 'running', 'running', 'running', 'pending'), T0 + 2 * min)
  expect(timeLeft(three, T0 + 2 * min)).toBe('~3 min left')
  // one of the three ends: the others have been at it as long
  const two = follow(three, jobAt('done', 'done', 'running', 'running', 'pending'), T0 + 3 * min)
  expect([timeLeft(two, T0 + 3 * min), two.pace?.ended]).toEqual(['~2 min left', 1])
  const last = follow(two, jobAt('done', 'done', 'done', 'done', 'running'), T0 + 4 * min)
  expect([last.pace?.ended, timeLeft(last, T0 + 4 * min)]).toEqual([2, '~1 min left'])
  // lanes that overlap: each step that ends as another starts moves the count on
  const lanes = follow(null, jobAt('running', 'running', 'pending', 'pending', 'pending', 'pending'), T0)
  const on = follow(lanes, jobAt('done', 'running', 'running', 'pending', 'pending', 'pending'), T0 + 2 * min)
  expect([on.pace?.ended, follow(on, jobAt('done', 'done', 'running', 'running', 'pending', 'pending'), T0 + 3 * min).pace?.ended]).toEqual([1, 2])
  const twice = (...states: string[]) => jobFromSteps({ title: 'Demo', steps: states.map(status => ({ title: 'Review', status })) })!
  const again = follow(follow(null, twice('running', 'pending', 'pending'), T0), twice('done', 'running', 'pending'), T0 + min)
  expect(follow(again, twice('done', 'running', 'pending'), T0 + 2 * min).pace?.ended).toBe(1)
  const together = follow(first, jobAt('done', 'skipped', 'skipped', 'running', 'running'), T0 + 2 * min)
  expect(timeLeft(together, T0 + 2 * min)).toBe('~2 min left')
})

test("the cost is the session's since the job began, without what came between", async ($, on) => {
  const time = mock.clock(on, { now: T0 })
  let usd = 5
  on('session.usage', () => ({ value: { startedAt: T0, context: {}, rateLimits: [], cost: { usd } } }) as never)
  on('command.register', () => ({ value: { command: 'progress-tracker' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__progress-tracker__steps' } }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('agent.list', () => ({ value: [] }))
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('turn.complete', () => ({ text: '' }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' } as never)
  const reads = async (text: string) => expect(await pane.find({ type: 'Text', text })).toBeDefined()
  const steps = (...states: string[]) => $.tool.call({ tool: 'mcp__progress-tracker__steps', ...shownOf(...states) } as never)
  const start = async (text: string) => {
    await $.prompt.submit({ text, origin: { kind: 'composer' } } as never)
    await $.turn.start({ turnId: 't', text, messageCount: 1 } as never)
  }
  const end = async () => {
    await $.turn.complete({ turnId: 't', answer: 'Done.', durationMs: 1, isInterrupted: false, reason: 'answer' } as never)
    await time.advance(2000)
  }
  await start('build the page')
  // more said before the steps are listed: the same request
  usd = 5.25
  await $.prompt.submit({ text: 'also make it blue', origin: { kind: 'composer' } } as never)
  usd = 5.5
  await steps('done', 'running')
  usd = 6
  await end()
  await reads(dollars(1))
  // a question in between is not the job's
  await start('what is the time in Paris now')
  usd = 9
  await end()
  await start('now finish the job we had')
  usd = 9.25
  await steps('done', 'done')
  usd = 9.5
  await end()
  await reads(dollars(1.5))
  for (let second = 0; second < 13; second += 1) await time.advance(1000)
  // over and put away: later work is not its own
  usd = 20
  await $.command.run({ command: 'progress-tracker', args: '' } as never)
  await time.advance(2000)
  await reads(dollars(1.5))
  await pane.unmount()
  const job = { ...jobAt('running'), cost: { at: 5, usd: 1 } }
  expect([charged(job, 0).cost, charged(job, null)]).toEqual([{ at: 0, usd: 1 }, job])
})

test('the panel and the strip both show the time left', async ($, on) => {
  const time = mock.clock(on, { now: T0 })
  on('command.register', () => ({ value: { command: 'progress-tracker' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__progress-tracker__steps' } }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('agent.list', () => ({ value: [] }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const call = (...states: string[]) => $.tool.call({ tool: 'mcp__progress-tracker__steps', ...stepsOf(...states) } as never)
  await call('running', 'pending', 'pending')
  await time.advance(120_000)
  await call('done', 'running', 'pending')
  await time.advance(61_000)
  for (const at of [BAND, PANE]) {
    const drawn = await $.ui.mount({ ...at, surface: 'desktop' } as never)
    expect(await drawn.find({ type: 'Text', text: /~2 min left/ })).toBeDefined()
    if (at === BAND) expect(await drawn.find({ type: 'Text', text: /\d of \d/ })).toBeUndefined()
    await drawn.unmount()
  }
})

test('step times of ended jobs are kept for later ones', async ($, on) => {
  const time = mock.clock(on, { now: T0 })
  let kept: unknown = [120_000, 120_000]
  on('store.get', () => ({ value: kept }) as never)
  on('store.set', (_, e) => ((kept = (e as unknown as { value: unknown }).value), { value: { isSet: true } }) as never)
  on('command.register', () => ({ value: { command: 'progress-tracker' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__progress-tracker__steps' } }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('agent.list', () => ({ value: [] }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const call = (title: string, ...states: string[]) => $.tool.call({ tool: 'mcp__progress-tracker__steps', ...stepsOf(...states), title } as never)
  await call('One', 'running', 'pending')
  await time.advance(240_000)
  await call('One', 'done', 'done')
  await call('One', 'done', 'done')
  expect(kept).toEqual([120_000, 120_000, 120_000])
  await call('Two', 'running', 'pending', 'pending')
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
  expect(await band.find({ type: 'Text', text: /~5 min/ })).toBeDefined()
  await band.unmount()
})

test('the bar of a finished job goes after ten seconds, the panel stays, and the next job brings the bar back', async ($, on) => {
  const time = mock.clock(on, { now: T0 })
  let isOpen = false
  on('store.get', () => ({ value: null }) as never)
  on('store.set', () => ({ value: { isSet: true } }) as never)
  on('command.register', () => ({ value: { command: 'progress-tracker' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__progress-tracker__steps' } }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.call', { tool: 'Read' }, () => ({ result: 'ok' }) as never)
  on('turn.complete', () => ({ text: '' }) as never)
  on('ui.open', () => ((isOpen = true), { value: { isPlaced: true } }) as never)
  on('ui.close', () => ((isOpen = false), { value: undefined }) as never)
  on('ui.panes', () => ({ value: isOpen ? [{ id: 'progress-tracker', isPlaced: true, isShown: true }] : [] }) as never)
  let agents: unknown[] = []
  on('agent.list', () => ({ value: agents }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const call = (title: string, ...states: string[]) => $.tool.call({ tool: 'mcp__progress-tracker__steps', ...shownOf(...states), title } as never)
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
  const isBarThere = async () => (await band.find({ key: 'strip' })) !== undefined
  const pass = async (seconds: number) => {
    for (let second = 0; second < seconds; second += 1) await time.advance(1000)
  }
  await call('One', 'running', 'pending')
  await time.advance(5000)
  await call('One', 'done', 'done')
  await pass(20)
  // the reply is still being written
  expect([await isBarThere(), isOpen]).toEqual([true, true])
  await $.turn.complete({ answer: '' } as never)
  await pass(8)
  expect([await isBarThere(), isOpen]).toEqual([true, true])
  await pass(4)
  expect([await isBarThere(), isOpen]).toEqual([false, true])
  // by hand it stays
  await $.command.run({ command: 'progress-tracker', args: '' } as never)
  await pass(30)
  expect([await isBarThere(), isOpen]).toEqual([true, true])
  await call('Two', 'running', 'pending')
  await call('Two', 'done', 'done')
  await $.turn.complete({ answer: '' } as never)
  await pass(13)
  expect([await isBarThere(), isOpen]).toEqual([false, true])
  // a helper sent after that shows until it has ended
  agents = [agent('late', { status: 'running' })]
  await $.tool.call({ tool: 'Read', file_path: '/a' } as never)
  await $.turn.complete({ answer: '' } as never)
  await pass(15)
  expect(await isBarThere()).toBe(true)
  agents = []
  await pass(14)
  expect(await isBarThere()).toBe(false)
  await call('Three', 'running', 'pending')
  expect([await isBarThere(), isOpen]).toEqual([true, true])
  await $.turn.complete({ answer: '' } as never)
  await pass(30)
  // not finished, so it stays
  expect([await isBarThere(), isOpen]).toEqual([true, true])
  await band.unmount()
})

test('a job of one or two steps shows only when asked for, and one that grows shows by itself', async ($, on) => {
  const time = mock.clock(on, { now: T0 })
  let isOpen = false
  on('command.register', () => ({ value: { command: 'progress-tracker' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__progress-tracker__steps' } }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('agent.list', () => ({ value: [] }))
  on('ui.open', () => ((isOpen = true), { value: { isPlaced: true } }) as never)
  on('ui.close', () => ((isOpen = false), { value: undefined }) as never)
  on('ui.panes', () => ({ value: isOpen ? [{ id: 'progress-tracker', isPlaced: true, isShown: true }] : [] }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
  const seen = async () => (await time.advance(2000), [(await band.find({ key: 'strip' })) !== undefined, isOpen])
  const steps = (...states: string[]) => $.tool.call({ tool: 'mcp__progress-tracker__steps', ...stepsOf(...states) } as never)
  await $.turn.start({ turnId: 't', text: '', messageCount: 1 } as never)
  await steps('running')
  expect(await seen()).toEqual([false, false])
  await steps('running', 'pending')
  expect(await seen()).toEqual([false, false])
  await $.command.run({ command: 'progress-tracker', args: '' } as never)
  expect(await seen()).toEqual([true, true])
  await steps('done', 'running')
  expect(await seen()).toEqual([true, true])
  await $.command.run({ command: 'progress-tracker', args: 'off' } as never)
  await $.command.run({ command: 'progress-tracker', args: '' } as never)
  isOpen = false
  await steps('done', 'running', 'pending')
  expect(await seen()).toEqual([true, true])
  await band.unmount()
})

test("steps move by number, and Claude's answer closes the last one", async ($, on) => {
  const time = mock.clock(on, { now: T0 })
  on('command.register', () => ({ value: { command: 'progress-tracker' } }))
  on('tool.register', () => ({ value: { tool: 'mcp__progress-tracker__steps' } }) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('turn.complete', () => ({ text: '' }))
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('classic.Stop', () => ({}) as never)
  let agents: unknown[] = []
  on('agent.list', () => ({ value: agents }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' } as never)
  const says = async (text: RegExp) => expect(await band.find({ type: 'Text', text })).toBeDefined()
  const call = (input: object) => $.tool.call({ tool: 'mcp__progress-tracker__steps', ...input } as never) as Promise<{ deny?: string; result?: string }>
  const set = (...changes: [number, string][]) => call({ set: changes.map(([n, status]) => ({ n, status })) })
  const start = () => $.turn.start({ turnId: 't', text: '', messageCount: 1 } as never)
  const end = async (answer: string, more: object = { reason: 'answer', isAborted: false }) => {
    await $.turn.complete({ turnId: 't', answer, durationMs: 1, ...more } as never)
    await time.advance(2000)
  }
  await start()
  expect((await set([1, 'done'])).deny).toMatch(/first/)
  await call(stepsOf('running', 'pending', 'pending'))
  expect((await set([1, 'done'], [2, 'running'])).result).toBe('1 of 3 done, running: Step 2')
  expect((await set([4, 'done'])).deny).toMatch(/from 1 to 3/)
  // a step still waits
  await end('That is the first part.')
  await says(/Paused at: Step 2/)
  await start()
  await set([2, 'done'], [3, 'running'])
  // stopped, asking, or with a helper at work: not over
  await end('', { reason: 'aborted', isAborted: true })
  await says(/Paused at: Step 3/)
  await start()
  await end('**Shall I send it?**')
  await says(/Paused at: Step 3/)
  await start()
  agents = [agent('a')]
  await end('The helper is on it.')
  await says(/^Step 3$/)
  agents = []
  await time.advance(2000)
  await start()
  await end('All done.')
  await says(/^100%/)
  // a command left running keeps the job open; one from an earlier job does not
  const stop = (...ids: string[]) => $.classic.Stop({ stop_hook_active: false, background_tasks: ids.map(id => ({ id, type: 'shell', status: 'running', description: '' })) } as never)
  await start()
  await call({ title: 'Other', steps: [...stepsOf('done', 'done', 'running').steps] })
  await stop('x')
  await end('I will report back.')
  await says(/Paused at: Step 3/)
  await start()
  await stop()
  await end('## What changed?\n\nIt is built.')
  await says(/^100%/)
  await start()
  await call({ title: 'Third', steps: [...stepsOf('running', 'running', 'running').steps] })
  await stop()
  await end('Done.')
  await says(/^100%/)
  // a helper's own parts, by number and closed by its report
  agents = [agent('b')]
  await call({ agentId: 'b', ...stepsOf('running', 'pending') })
  await call({ agentId: 'b', set: [{ n: 1, status: 'done' }, { n: 2, status: 'running' }] })
  await end('Report.', { reason: 'answer', isAborted: false, agentId: 'b' })
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' } as never)
  expect(await pane.find({ type: 'Text', text: /^2\/2/ })).toBeDefined()
  await pane.unmount()
  await band.unmount()
})

test('names of tools and models, and titles, are put in plain words', () => {
  expect(['Bash', 'Web_Fetch', 'mcp__github__create_issue', 'mcp__a_b__x__y', 'mcp__solo'].map(toolWords)).toEqual(['Using Bash', 'Using Web Fetch', 'Using create issue', 'Using x  y', 'Using mcp  solo'])
  expect(['us.anthropic.claude-opus-5-6-v1', 'claude-opus-5-5@20260101', 'claude-opus'].map(modelWords)).toEqual(['Opus 5.6', 'Opus 5.5', 'claude-opus'])
  const titled = (title: string) => jobFromSteps({ title, steps: [{ title: 'One', status: 'running' }] })?.title
  expect(titled(' a\n\tb\u200b\u202e\u001b ')).toBe('a b')
  expect(titled('x'.repeat(61))).toBe(`${'x'.repeat(59)}…`)
})

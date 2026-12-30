import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Helper, HelperStatus, Job, StepState } from '../types'
import { CHARACTER, FILL, ICON, character, hike, hikeAlt, icon, toneOf } from './art'
import { CHECKLIST_TOOL, amount, crewOf, currentBatch, dollars, elapsed, follow, inOrder, inView, isLive, jobShown, jobFromChecklist, jobFromSteps, mergeHelpers, answered, jobFromRequest, paced, progressOf, requestTitle, stepTime, timeLeft, usualStep, span, stage, tally, toolWords, totals, charged, hasWork, isGoOn, isAnswer, isSameJob, resumed, withSteps, closed, asks } from './progress'

// Origins whose words are the session owner's own
const OWNER_WRITTEN_ORIGINS: ReadonlySet<string> = new Set<string>([
  'composer', // typed at the terminal
  'bridge', // phone or web client over Remote Control
  'sdk', // the SDK host's own turn
  'projects-relay', // relayed from a Claude project
  'slack-ping', // owner pinging from Slack
])
const STEPS_TOOL = 'mcp__progress-tracker__steps'
const PROGRESS_TRACKER_RULES = `## Progress tracker

For a job of 3 or more steps, show progress with the ${STEPS_TOOL} tool. Never use it for less, even with helpers. If this project thread has its own checklist tool, use that one instead.

With your first other tool call, send \`title\` and \`steps\` (every step, 3 to 8, in the language the person uses), each with a status: pending, running, done, failed or skipped. Mark steps starting now as running. Your final answer is not a step.

With the first tool call of each new step, send only \`set\`: changed steps, by number (counted from 1), with their new status.

Every call goes in the same message as another tool call, because a lone call makes the person wait.

Do not send a call to finish. When your answer ends, running steps are marked done, but only if no step is still pending. A final \`set\` is required, and may go alone, in three cases:
- the work is done but your answer asks the person something;
- something you started, such as a dev server, is still running;
- a running step failed or was not finished (mark it failed, or pending again).

When you brief a helper whose work has 3 or more parts, end its prompt by telling it to track its own parts with the same tool, sent alongside another tool call.

Do not mention the tracker or list its steps in your replies.`
const POST_TOOL: string = 'mcp__hearthbot__post_message'
const DECISION_TOOL: string = 'mcp__hearthbot__request_decision'
// what the person says next is about the job
const STOPPED = '?'
const PANE = { id: 'progress-tracker', title: 'Progress tracker' }
// the desktop app counts its widths in cells a little narrower than this
const CELL_PX = 9
// the rows kept for the bar at the panel's foot
const FOOT_ROWS = 3.2
const TICK_MS = 1000
// a helper's last request can be priced just after it ends
const SETTLE_MS = 10_000
// a finished job stays on screen this long
const REST_MS = 10_000

// the job as Claude last told it, by this mod's own tool or the thread checklist
const job = atom({ plugin: 'progress-tracker', key: 'job' } as const, null, { shape: 'job-3' })
// a job left unfinished when something else was asked, in case it is picked up again
const held = atom({ plugin: 'progress-tracker', key: 'held' } as const, null, { shape: 'job-3' })
const said = atom({ plugin: 'progress-tracker', key: 'said' } as const, '')
const helpers = atom({ plugin: 'progress-tracker', key: 'helpers' } as const, [], { shape: 'helpers-4' })
const clock = atom({ plugin: 'progress-tracker', key: 'now' } as const, 0)
const isPanelShown = atom({ plugin: 'progress-tracker', key: 'isPanelShown' } as const, false)
const isClosed = atom({ plugin: 'progress-tracker', key: 'isClosed' } as const, false)
const resting = atom({ plugin: 'progress-tracker', key: 'resting' } as const, null)
const openedFor = atom({ plugin: 'progress-tracker', key: 'openedFor' } as const, '')
const stepTimes = atom({ plugin: 'progress-tracker', key: 'stepTimes' } as const, [])
const hasAutoOpened = atom({ plugin: 'progress-tracker', key: 'hasAutoOpened' } as const, false)

const isEndedFolded = atom({ plugin: 'progress-tracker', key: 'isEndedFolded' } as const, null)

const STATUS_WORDS: Record<HelperStatus, string> = {
  running: 'Running',
  waiting: 'Waiting',
  done: 'Finished',
  failed: 'Failed',
  stopped: 'Stopped',
  ended: 'Ended',
}

const STEP_WORDS: Record<StepState, string> = { done: 'Done', running: 'Running', pending: 'Planned', failed: 'Failed', skipped: 'Skipped' }
// see-through, so it sits on a light and a dark background
const TILE = 'rgba(128,128,128,0.14)'
const NOW_ROW = 'rgba(224,138,0,0.16)'

// what each helper last used, by its id
const tools = new Map<string, string>()
// the parts a helper keeps of its own work, by its id
const parts = new Map<string, Helper['parts']>()
const lists = new Map<string, Job>()
// the steps Claude sent last for its own job: what a step's number means
let listed: Job | null = null
// the job each piece of background work was first seen in, and whether one of the job at hand still runs
const taskJobs = new Map<string, string>()
let isTaskOn = false
let isTurnOn = false
// what the person asked last, until the panel shows it
let asked = ''
// how it came: as an answer to Claude, while Claude was at work, or as something new
let askedAs: 'answer' | 'during' | 'new' = 'new'
// what Claude said through a project thread's tool in this turn
let posted = ''
// whether the person's own message began this turn, and whether one waits to
let isPersonTurn = false
let personNext = ''
let isWatching = true
let wakes = 0
let isTicking = false
// since when nothing has moved on a finished job
let quiet: { id: string; since: number } | null = null

function wake() {
  isWatching = true
  wakes += 1
}

// what the button above the prompt goes by; asked of the engine, as a panel can
// also be closed by its own mark or put behind another tab
async function notePanel($: EngineInterface) {
  const panes = await $.ui.panes().catch(() => [])
  const isShown = panes.some(pane => pane.id === PANE.id && pane.isPlaced && pane.isShown)
  if ((await read($, isPanelShown)) !== isShown) await update($, isPanelShown, () => isShown)
}

function openPanel($: EngineInterface) {
  void $.ui.open(PANE).then(
    async opened => {
      // closed with the cross while it was opening
      if (await read($, isClosed)) await $.ui.close({ id: PANE.id })
      else if (!opened.isPlaced) $.ui.log(`panel not shown: ${opened.reason}`)
      return notePanel($)
    },
    error => $.ui.log(`panel not shown: ${String(error)}`),
  )
}

// the bar and the panel both go, until the command is run
async function closeTracker($: EngineInterface) {
  await update($, isClosed, () => true)
  await shutPanel($)
}

/** Whether there was a panel to close. */
async function shutPanel($: EngineInterface): Promise<boolean> {
  try {
    const isThere = (await $.ui.panes()).some(pane => pane.id === PANE.id)
    if (isThere) await $.ui.close({ id: PANE.id })
    await notePanel($)
    return isThere
  } catch (error) {
    $.ui.log(`panel not closed: ${String(error)}`)
    return false
  }
}

const idOf = (current: Job | null) => current?.id ?? ''

// the bar of a finished job goes by itself, and the next job brings it back. The
// panel stays to be read, until the next message or the person closes it
async function putAway($: EngineInterface, id: string) {
  if (idOf(await read($, job)) !== id) return
  await update($, resting, () => ({ id, is: 'away' as const }))
}

async function clearPanel($: EngineInterface) {
  if (!(await shutPanel($))) return
  // the panel was in use, so more work opens it again
  await update($, openedFor, () => '')
  await update($, hasAutoOpened, () => false)
}

// asked for by hand, a finished job stays until the next one, and so does the
// tracker with no job
async function keepShown($: EngineInterface) {
  const current = await read($, job)
  const isWork = hasWork(current, await read($, helpers)) && !current?.isFinished
  await update($, resting, () => (isWork ? null : { id: idOf(current), is: 'kept' as const }))
}

// nothing shows by itself for a plain question or a job of one or two steps
async function isHidden($: Parameters<typeof read>[0]) {
  if (await read($, isClosed)) return true
  const current = await read($, job)
  const rest = await read($, resting)
  if (rest?.id === idOf(current) && (rest.is === 'kept' || !current || current.isFinished)) return rest.is === 'away'
  return !hasWork(current, await read($, helpers))
}

async function togglePanel($: EngineInterface) {
  await notePanel($)
  const wasShown = await read($, isPanelShown)
  // one behind another tab is closed first: opening it again only retitles it
  if ((await $.ui.panes()).some(pane => pane.id === PANE.id)) await $.ui.close({ id: PANE.id })
  if (!wasShown) {
    await keepShown($)
    return openPanel($)
  }
  await notePanel($)
}

// what the session has cost so far, helpers and all; null where the engine does not tell
async function sessionCost($: EngineInterface): Promise<number | null> {
  try {
    return (await $.session.usage()).cost?.usd ?? null
  } catch {
    return null
  }
}

const withCost = (found: Job, usd: number | null, isNew: boolean): Job => (isNew && !found.cost && usd !== null ? { ...found, cost: { at: usd, usd: 0 } } : found)

// A new request takes the panel over from work that has ended or stopped. One sent
// while a job's steps still move waits for that: it may be about the job. An answer
// to what Claude asked keeps the job, and any other job left unfinished is held.
async function takeOver($: EngineInterface, isTurnStart = false) {
  const current = await read($, job)
  const isOpen = current !== null && current.source !== 'request' && !current.isFinished
  const list = await read($, helpers)
  const isRequest = current?.source === 'request'
  const isBackToHeld = isRequest && isGoOn(asked) && (await read($, held)) !== null
  const isKept =
    askedAs === 'answer'
      ? isOpen || (isRequest && !isBackToHeld && crewOf(current, list).length > 0)
      : // more said before the steps are listed is part of the same request
        askedAs === 'during' && (isRequest ? !current.isFinished : isOpen && isTurnStart)
  if (asked && isKept) {
    asked = ''
    if ((await read($, resting))?.is === 'away') await update($, resting, () => null)
    wake()
    return
  }
  // sent within a second of the turn's end, the pause is not marked yet
  const isMoving = isOpen && current.pausedAt === null && (askedAs === 'during' || list.some(helper => helper.status === 'running'))
  if (!asked || isMoving) return
  const found = jobFromRequest(asked)
  asked = ''
  const now = await $.clock.now()
  await update($, clock, () => now)
  const usd = await sessionCost($)
  const left = isOpen ? null : await read($, held)
  if (isOpen) await update($, held, () => ({ ...charged(current, usd), pausedAt: current.pausedAt ?? now }))
  else if (left && isGoOn(found.title)) {
    // "continue" after a question in between means the job left standing
    await update($, held, () => null)
    await update($, job, () => resumed(left, withCost({ ...found, startedAt: now }, usd, true)))
    wake()
    return
  }
  await update($, job, before => withCost(follow(before, found, now, list), usd, true))
  if (hasWork(await read($, job), list)) void $.ui.scroll({ in: PANE.id, to: 'start' }).catch(() => undefined)
  else {
    await clearPanel($)
    // a panel closed for the last job may open for the next
    await update($, hasAutoOpened, () => false)
  }
  wake()
}

// kept for every chat, so a job's first step has something to go by
async function keepTime($: EngineInterface, took: number) {
  try {
    const kept = [...timesOf(await $.store.get('stepTimes')), took].slice(-10)
    await $.store.set('stepTimes', kept)
    await update($, stepTimes, () => kept)
  } catch (error) {
    $.ui.log(`step times not kept: ${String(error)}`)
  }
}

const timesOf = (value: unknown): number[] => (Array.isArray(value) ? value.filter((one): one is number => typeof one === 'number' && one > 0) : [])

async function loadTimes($: EngineInterface) {
  const kept = timesOf(await $.store.get('stepTimes').catch(() => null))
  if (kept.length > 0) await update($, stepTimes, () => kept)
}

// keeps the job as told, and opens the panel as one begins: once for each, so a
// panel the person closed stays closed until the next job
async function setJob($: EngineInterface, found: Job) {
  const shown = await read($, job)
  const left = shown?.source === 'request' ? await read($, held) : null
  const isBack = left !== null && isSameJob(left, found)
  // an old list sent again, all done, is not what was just asked
  if (!isBack && shown?.source === 'request' && !shown.isFinished && found.isFinished) return
  const now = await $.clock.now()
  const list = await read($, helpers)
  const usd = await sessionCost($)
  await update($, clock, () => now)
  await update($, job, before => {
    const open = before && charged(answered(before, true, now), usd)
    const from = isBack && open ? resumed(left, open) : open
    const next = follow(from, found, now, list)
    return withCost(next, usd, next.id !== from?.id && from?.source !== 'request')
  })
  if (isBack) await update($, held, () => null)
  const current = await read($, job)
  const took = shown?.isFinished ? null : stepTime(current)
  if (took !== null) await keepTime($, took)
  if (!current || current.isFinished) return
  const rest = await read($, resting)
  if (!hasWork(current, list)) {
    // too small to show by itself; asked for by hand, it stays as it moves on
    if (rest?.is === 'kept' && rest.id === idOf(shown)) await update($, resting, () => ({ ...rest, id: current.id }))
    return
  }
  if (rest !== null) await update($, resting, () => null)
  if ((await read($, openedFor)) === current.id) return
  await update($, openedFor, () => current.id)
  void $.ui.scroll({ in: PANE.id, to: 'start' }).catch(() => undefined)
  await update($, hasAutoOpened, () => true)
  if (!(await read($, isClosed))) openPanel($)
}

// Claude's answer ends the job it was at, which saves a call only to say so. Not
// while a step waits, a helper works, or the answer asks the person something
async function closeJob($: EngineInterface, answer: string) {
  const current = await read($, job)
  const done = current && closed(current)
  if (!done || isTaskOn || asks(answer)) return
  if ((await $.agent.list().catch(() => [])).some(agent => ['running', 'pending', 'waiting'].includes(agent.status))) return
  listed = done
  await setJob($, done)
}

const helperState = (helper: Helper): StepState => (isLive(helper) ? 'running' : helper.status === 'failed' ? 'failed' : 'done')
const HELPER_ICON: Record<HelperStatus, StepState> = { running: 'running', waiting: 'pending', done: 'done', failed: 'failed', stopped: 'skipped', ended: 'skipped' }
const STEP_MARKS: Record<StepState, string> = { done: '✓', running: '▶', pending: '○', failed: '✗', skipped: '–' }
const stepLine = (step: Job['steps'][number]) => `${STEP_MARKS[step.state]} ${step.title} (${step.state})`

async function tick($: EngineInterface) {
  await notePanel($).catch(() => undefined)
  if (!isWatching || isTicking) return
  isTicking = true
  const wakesBefore = wakes
  try {
    const now = await $.clock.now()
    const kept = await read($, helpers)
    const next = mergeHelpers(kept, await $.agent.list(), tools, now, parts)
    if (JSON.stringify(next) !== JSON.stringify(kept)) await update($, helpers, () => next)
    const isAnyRunning = next.some(helper => helper.status === 'running')
    const before = await read($, job)
    const last = await read($, resting)
    // a turn that asks nothing, such as a command, does not bring back a request put away
    const isAsked = isAnyRunning || (isTurnOn && !(last?.is === 'away' && last.id === idOf(before)))
    if (before && answered(before, isAsked, now) !== before) await update($, job, kept => kept && answered(kept, isAsked, now))
    const usd = before ? await sessionCost($) : null
    // one put away or kept by hand after it ended is over: later work is not its own
    const settled = (await read($, resting))?.id
    const charge = (one: Job) => charged(one, usd, one.isFinished && settled === one.id)
    if (before && charge(before) !== before) await update($, job, kept => kept && charge(kept))
    const current = await read($, job)
    const isJobOn = current !== null && !current.isFinished && (isTurnOn || isAnyRunning)
    if (isJobOn) await update($, clock, () => now)
    if (current !== null && paced(current, isJobOn, now) !== current) await update($, job, kept => kept && paced(kept, isJobOn, now))
    // the same job picked up again, or a helper sent after it: back on screen
    const rest = await read($, resting)
    const isWork = hasWork(current, next)
    if (isWork && rest?.is === 'away' && rest.id === idOf(current) && ((current !== null && !current.isFinished) || isAnyRunning)) await update($, resting, () => null)
    // helpers enough to be a job without a list of steps. Once for each, so one
    // the person closed stays closed
    if (isWork && isAnyRunning && !(await read($, isClosed)) && !(await read($, hasAutoOpened))) {
      await update($, hasAutoOpened, () => true)
      openPanel($)
    }
    const isOver = current ? current.isFinished : next.length > 0 && !next.some(isLive)
    const isDue = isOver && !(await read($, isClosed)) && (await read($, resting))?.id !== idOf(current)
    if (!isDue || isTurnOn || isAnyRunning) quiet = null
    else if (quiet?.id !== idOf(current)) quiet = { id: idOf(current), since: now }
    else if (now - quiet.since >= REST_MS) await putAway($, idOf(current))
    // a helper that only waits needs no redraw each second
    if (isAnyRunning && !isJobOn) await update($, clock, () => now)
    else if (!isJobOn && !isDue && !next.some(isLive) && next.every(helper => now - (helper.endedAt ?? 0) > SETTLE_MS) && wakes === wakesBefore) isWatching = false
  } catch (error) {
    $.ui.log(`could not read the helpers: ${String(error)}`)
  } finally {
    isTicking = false
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await loadTimes($)
    await $.command.register({
      name: 'progress-tracker',
      description: 'Show the Progress tracker: the job, its steps and every helper. Add "off" to close it',
    })
    await $.tool.register({
      name: 'steps',
      title: 'Job steps',
      description: "Shows the person the job's steps and progress bar. First send the title and every step with its status, later only `set`. Send it along with another tool call; alone only for a last `set` that is needed.",
      inputSchema: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'The job in 2 to 6 words' },
          steps: {
            type: 'array',
            description: 'Every step, in order; only to begin a job or change its steps',
            items: {
              type: 'object',
              required: ['title', 'status'],
              properties: { title: { type: 'string', description: 'At most 5 words' }, status: { enum: ['pending', 'running', 'done', 'failed', 'skipped'] } },
            },
          },
          set: {
            type: 'array',
            description: 'The steps that changed, by their number from 1',
            items: {
              type: 'object',
              required: ['n', 'status'],
              properties: { n: { type: 'integer' }, status: { enum: ['pending', 'running', 'done', 'failed', 'skipped'] } },
            },
          },
        },
      },
      isDeferred: false,
      isConcurrencySafe: true,
    })
    $.clock.every(TICK_MS, () => void tick($))

    return next(e)
  })

  on('command.run', { command: 'progress-tracker' }, async ($, e) => {
    if (/^(off|hide|close)$/i.test(e.args.trim())) {
      await closeTracker($)

      return { text: 'Progress tracker closed. /progress-tracker shows it again.' }
    }
    await update($, isClosed, () => false)
    await keepShown($)
    wake()
    const opened = await $.ui.open(PANE)
    await notePanel($)

    return { text: opened.isPlaced ? 'Progress tracker opened.' : `The bar is back, but the panel could not be shown: ${opened.reason}` }
  })

  on('ui.close', { id: PANE.id }, async ($, e, next) => {
    const closed = await next(e)
    await notePanel($)
    return closed
  })

  on('agent.spawn', async ($, e, next) => {
    const spawned = await next(e)
    if (spawned.deny === undefined) {
      wake()
      void tick($)
    }

    return spawned
  })

  // a helper picked up again, or the main conversation back at the job
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      isTurnOn = true
      // one that Claude took in while at work is not what this turn is about
      if (asked && e.text && !asked.startsWith('/') && requestTitle(e.text) !== asked) asked = ''
      isPersonTurn = personNext !== '' && (!e.text || personNext.startsWith('/') || requestTitle(e.text) === personNext)
      personNext = ''
      await takeOver($, true)
      asked = ''
    }
    wake()

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      isTurnOn = false
      wake()
      // a turn nobody asked for, such as a helper's news, leaves the question standing
      const words = e.isAborted ? STOPPED : posted || (isPersonTurn ? e.answer.slice(-2000) : '')
      posted = ''
      if (words) await update($, said, () => words)
      if (e.reason === 'answer') await closeJob($, words || e.answer)
    } else if (e.reason === 'answer') {
      const list = lists.get(e.agentId)
      const done = list && closed(list)
      if (done) {
        lists.set(e.agentId, done)
        parts.set(e.agentId, { done: done.done, total: done.total, step: '' })
        wake()
      }
    }

    return next(e)
  })

  on('tool.call', ($, e, next) => {
    // this module may have loaded in the middle of a turn
    if (e.agentId === undefined && !isTurnOn) {
      isTurnOn = true
      wake()
    }
    if (e.agentId === undefined && e.tool === POST_TOOL) posted = String((e as { text?: unknown }).text ?? '')
    if (e.agentId === undefined && e.tool === DECISION_TOOL) posted = STOPPED
    if (e.agentId !== undefined && e.tool !== STEPS_TOOL) tools.set(e.agentId, toolWords(e.tool))

    return next(e)
  })

  on('tool.call', { tool: STEPS_TOOL }, async ($, e) => {
    if (e.agentId === undefined) isTurnOn = true
    wake()
    const current = await read($, job)
    if (e.agentId === undefined && current?.source === 'thread' && !current.isFinished) return { result: 'The thread checklist is already shown to the person; keep that one up to date instead.' }
    const { set } = e as { set?: unknown }
    const before = e.agentId !== undefined ? lists.get(e.agentId) : current?.source === 'steps' ? current : (listed ?? (await read($, held)))
    const found = jobFromSteps(e, before?.title) ?? (before && withSteps(before, set))
    if (!found) return { deny: before ? `steps: set takes [{ n, status }], n from 1 to ${before.total}.` : 'steps: send a title and steps: [{ title, status }] first.' }
    // a helper's call is about its own work, never the job
    if (e.agentId !== undefined) {
      lists.set(e.agentId, found)
      parts.set(e.agentId, { done: found.done, total: found.total, step: found.step })
    } else {
      listed = found
      await setJob($, found)
    }

    return { result: `${found.done} of ${found.total} done${found.step ? `, running: ${found.step}` : ''}` }
  })

  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    if (!e.tools.includes(STEPS_TOOL)) return composed
    const trackerSection = {
      id: 'progress-tracker:steps',
      text: PROGRESS_TRACKER_RULES,
      scope: 'session' as const,
    }
    return { sections: [...composed.sections, trackerSection] }
  })

  // heard as Claude is about to end its turn: work it left running, such as a
  // command or a workflow, keeps the job open. One from an earlier job does not
  on('classic.Stop', async ($, e, next) => {
    const id = idOf(await read($, job))
    const tasks = e.background_tasks ?? []
    for (const task of tasks) if (!taskJobs.has(task.id)) taskJobs.set(task.id, id)
    isTaskOn = tasks.some(task => taskJobs.get(task.id) === id)
    return next(e)
  })

  on('classic.PostToolUse', async ($, e, next) => {
    if (e.agent_id === undefined && e.tool_name === CHECKLIST_TOOL) {
      const found = jobFromChecklist(e.tool_input)
      if (found) await setJob($, found)
    }

    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    // a skill is a request too; /compact only tidies the chat, and the other is this mod's own
    const command = e.command && !['compact', 'progress-tracker'].includes(e.command.name) ? e.text.trim().slice(0, 60) : ''
    const title = OWNER_WRITTEN_ORIGINS.has(e.origin.kind) ? command || requestTitle(e.text) : ''
    if (title) {
      personNext = title
      asked = title
      askedAs = isTurnOn ? 'during' : !command && isAnswer(title, await read($, said)) ? 'answer' : 'new'
      await takeOver($)
    }

    return next(e)
  })

  // there whatever the panel shows, unless the tracker is closed or put away
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const below = await next(e)
    if (e.props.hasSurvey || (await isHidden($))) return below
    const all = await read($, helpers)
    const current = jobShown(await read($, job), all)
    const batch = current ? currentBatch(all) : crewOf(null, all)

    const progress = progressOf(current, crewOf(current, all))
    const left = timeLeft(current, await read($, clock), usualStep(await read($, stepTimes)))
    const ended = batch.filter(helper => !isLive(helper)).length
    const bar = current
      ? {
          label: `${current.title}. ${stage(current)}`,
          now: current.source === 'request' ? current.title : stage(current).replace(/^Now: /, ''),
          value: progress.share,
          max: 100,
          valueText: [`${progress.share}%`, left].filter(Boolean).join(' · '),
          states: progress.states,
          isStill: current.pausedAt !== null,
        }
      : batch.length === 0
        ? { label: 'Progress tracker. No job yet', now: 'No job yet', value: 0, max: 1, valueText: '0%', states: ['pending' as const], isStill: true }
        : { label: 'Helpers', now: 'Helpers', value: ended, max: batch.length, valueText: `${Math.round((ended / Math.max(1, batch.length)) * 100)}% · ${ended} of ${batch.length} ended`, states: batch.map(helperState), isStill: false }
    const label = (await read($, isPanelShown)) ? 'Hide panel' : 'Show panel'
    const toggle = () => togglePanel($)
    const close = async () => {
      await closeTracker($)
      await $.ui.toast('Progress tracker closed. Type /progress-tracker to show it again.')
    }

    if (e.surface === 'terminal') {
      const { Box, Button, Progress, Text } = $.ui.resolve(e)

      return (
        <Box flexDirection="column">
          {below}
          <Progress label={bar.label} value={bar.value} max={bar.max} valueText={bar.valueText} />
          <Box gap="sm" justifyContent="flex-end">
            {batch.length > 0 && <Text dimColor>Helpers: {tally(batch)}</Text>}
            <Button key="open" plain label={label} onPress={toggle} />
            <Button key="close" plain label="✕" onPress={close} />
          </Box>
        </Box>
      )
    }

    const { Box, Button, Text } = $.ui.resolve(e)
    // the two buttons show under the pointer; elsewhere there may be no pointer, so there they stay
    const onHover = e.surface === 'desktop' ? ({ display: 'none', hover: { display: 'flex' } } as const) : {}

    return (
      <Box flexDirection="column">
        {below}
        <Box key="strip" gap="sm" alignItems="center">
          <Box flexShrink={1} minWidth={0}>
            <Text weight="semibold" wrap="truncate-end">
              {bar.now}
            </Text>
          </Box>
          <Box flexGrow={1} flexShrink={0} minWidth={10} columnGap={bar.states.length > 12 ? 0 : 'xs'}>
            {bar.states.map((state, i) => (
              <Box key={`length-${i}`} flexGrow={1} flexShrink={1} minWidth={0} height={0.3} backgroundColor={FILL[state]} />
            ))}
          </Box>
          <Box flexShrink={0} {...onHover}>
            <Button key="open" plain dimColor label={label} onPress={toggle} />
          </Box>
          <Box flexShrink={0}>
            <Text tabular>{bar.valueText}</Text>
          </Box>
          <Box flexShrink={0} {...onHover}>
            {e.surface === 'desktop' ? (
              <Button key="close" plain dimColor label="Close the Progress tracker" onPress={close}>
                <Text size="caption">{'\u00a0✕'}</Text>
              </Button>
            ) : (
              <Button key="close" plain dimColor label="✕" onPress={close} />
            )}
          </Box>
        </Box>
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE.id }, async ($, e) => {
    const all = await read($, helpers)
    const current = jobShown(await read($, job), all)
    const list = crewOf(current, all)
    const now = Math.max(await read($, clock), current?.startedAt ?? 0)
    const sums = totals(list, current)
    const note = [
      ...(list.length > 0 || current?.cost ? [sums.note] : []),
      ...(current && !current.isFinished && current.source !== 'request' ? ['Time left is a guess from how long steps took. Before the first step ends it goes by past jobs, or by a minute a step until three are known.'] : []),
    ].join(' ')
    const running = inOrder(list).filter(isLive)
    const over = inOrder(list).filter(helper => !isLive(helper))
    const isFolded = (await read($, isEndedFolded)) ?? false
    const title = current?.title ?? (list.length > 0 ? 'Helpers' : 'Progress tracker')
    const { states, share } = progressOf(current, list)
    const left = timeLeft(current, now, usualStep(await read($, stepTimes)))
    const isPaused = current !== null && !current.isFinished && current.pausedAt !== null
    const stepWord = (state: StepState) => (state === 'running' && isPaused ? 'Paused' : STEP_WORDS[state])
    const doing = (helper: Helper) => {
      if (helper.parts) return `${helper.parts.done}/${helper.parts.total}${helper.parts.step && isLive(helper) ? ` · ${helper.parts.step}` : ''}`
      return isLive(helper) && helper.status === 'running' ? helper.activity || 'Starting' : STATUS_WORDS[helper.status]
    }
    const who = (helper: Helper) => [helper.model || helper.type, helper.effort && `${helper.effort} effort`].filter(Boolean).join(' · ')
    const facts = (helper: Helper) => `${amount(helper.tokens)} tokens · ${dollars(helper.usd)} · ${elapsed(helper, now)}`

    if (e.surface === 'terminal') {
      const { Box, Progress, Text } = $.ui.resolve(e)
      const line = (helper: Helper) => (
        <Box key={helper.id} flexDirection="column">
          <Text color={toneOf(helper)}>{helper.task}</Text>
          <Text>{doing(helper)}</Text>
          <Text dimColor>{facts(helper)}</Text>
        </Box>
      )

      return (
        <Box flexDirection="column" gap={1}>
          <Box flexDirection="column" gap={1} overflowY="scroll">
            <Text bold>{title}</Text>
            <Text>
              Cost {sums.cost} · Helper tokens {sums.tokens} · Time {span(current, list, now)}
            </Text>
            {current !== null && current.source !== 'request' && (
              <Box flexDirection="column">
                {current.steps.map((step, i) => (
                  <Text key={`step-${i}`} dimColor={step.state === 'pending'}>
                    {stepLine(step)}
                  </Text>
                ))}
              </Box>
            )}
            {running.length > 0 && <Text dimColor>Helpers at work · {running.length}</Text>}
            {running.map(line)}
            {over.length > 0 && <Text dimColor>Helpers ended · {over.length}</Text>}
            {over.map(line)}
            {note !== '' && <Text dimColor>{note}</Text>}
          </Box>
          <Progress label={current ? stage(current) : tally(list) || 'No job yet'} value={share} max={100} valueText={[`${share}%`, left].filter(Boolean).join(' · ')} />
        </Box>
      )
    }

    const { Box, Button, Svg, Text } = $.ui.resolve(e)
    const drawnAt = await $.clock.now()
    // Drawn a little wider than the panel and given no width of its own, so the app
    // shrinks the picture to the panel's edges.
    const sceneWidth = Math.max(180, ((e.props.bodyColumns || 45) + 1) * CELL_PX)
    const bar = (
      <Box flexDirection="column" gap="xs">
        <Box justifyContent="space-between" gap="sm">
          <Box flexShrink={1} minWidth={0}>
            <Text weight="semibold" wrap="truncate-end">
              {current ? stage(current) : tally(list) || 'No job yet'}
            </Text>
          </Box>
          <Box gap="sm" flexShrink={0}>
            {left !== '' && <Text dimColor>{left}</Text>}
            <Text weight="bold">{`${share}%`}</Text>
          </Box>
        </Box>
        <Box width="100%" columnGap={states.length > 30 ? 0 : 'xs'}>
          {states.map((state, i) => (
            <Box key={`length-${i}`} flexGrow={1} flexShrink={1} minWidth={0} height={0.3} backgroundColor={FILL[state]} />
          ))}
        </Box>
      </Box>
    )
    if (e.props.placement === 'widget') return bar

    const tile = (label: string, value: string) => (
      <Box key={label} flexDirection="column" flexGrow={1} padding="sm" backgroundColor={TILE}>
        <Text dimColor size="caption">
          {label}
        </Text>
        <Text weight="bold" size="heading">
          {value}
        </Text>
      </Box>
    )
    const { from, to } = current === null ? { from: 0, to: 0 } : inView(current)
    const row = (helper: Helper) => (
      <Box key={helper.id} gap="sm" flexShrink={0} alignItems="flex-start">
        <Svg source={character(helper, drawnAt)} alt={`${STATUS_WORDS[helper.status]} helper`} width={CHARACTER} height={CHARACTER} />
        <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
          <Text weight="semibold" wrap="truncate-end">
            {helper.task}
          </Text>
          <Text dimColor wrap="truncate-end">
            {who(helper)}
          </Text>
          <Text wrap="truncate-end">{doing(helper)}</Text>
          <Text dimColor tabular wrap="truncate-end">
            {facts(helper)}
          </Text>
          {helper.parts !== null && (
            <Box width="100%" height={0.3} backgroundColor="promptBorder">
              <Box width={`${Math.round((helper.parts.done / Math.max(1, helper.parts.total)) * 100)}%`} height={0.3} backgroundColor={toneOf(helper)} />
            </Box>
          )}
        </Box>
        <Svg source={icon(HELPER_ICON[helper.status], drawnAt)} alt={STATUS_WORDS[helper.status]} width={ICON} height={ICON} />
      </Box>
    )

    // The app scrolls a panel whole and can hold no part of it still. It asks again
    // with the new offset after each move, so the bar is placed at the foot of what
    // shows, over a row more than it needs: an offset is whole rows, a scroll is not.
    // Nor is it told of a scroll cut short as the tree shrinks, so the tree always
    // reaches down to the bar.
    const { offset, bodyRows } = e.props.scroll

    return (
      <Box position="relative" flexDirection="column" gap="md" minHeight={offset + bodyRows} paddingBottom={FOOT_ROWS + 1} overflow="hidden">
        <Text weight="bold" size="heading" wrap="truncate-end">
          {title}
        </Text>
        {current !== null && <Svg source={hike(current, list, sceneWidth, drawnAt)} alt={hikeAlt(current)} />}
        <Box gap="sm" flexShrink={0}>
          {tile('Cost', sums.cost)}
          {tile('Helper tokens', sums.tokens)}
          {tile('Time', span(current, list, now))}
        </Box>
        {current !== null && current.source !== 'request' && (
          <Box key="steps" flexDirection="column" flexShrink={0} gap="xs">
            <Text dimColor>
              Steps · {current.done} of {current.total}
            </Text>
            {from > 0 && <Text dimColor>{from} earlier</Text>}
            {current.steps.slice(from, to).map((step, i) => (
              <Box key={`step-${from + i}`} gap="sm" alignItems="center" padding="xs" {...(step.state === 'running' ? { backgroundColor: NOW_ROW } : {})}>
                <Svg source={icon(step.state, drawnAt, isPaused)} alt={stepWord(step.state)} width={ICON} height={ICON} />
                <Box flexGrow={1} flexShrink={1} minWidth={0}>
                  <Text wrap="truncate-end" weight={step.state === 'running' ? 'bold' : 'regular'} dimColor={step.state === 'pending' || step.state === 'skipped'}>
                    {from + i + 1}. {step.title}
                  </Text>
                </Box>
                <Text dimColor={step.state !== 'running'}>{stepWord(step.state)}</Text>
              </Box>
            ))}
            {to < current.steps.length && <Text dimColor>{current.steps.length - to} more to come</Text>}
          </Box>
        )}
        {list.length === 0 && !current?.isFinished && <Text dimColor>No helpers yet. Each one Claude sends off will be listed here.</Text>}
        {running.length > 0 && <Text dimColor>Helpers at work · {running.length}</Text>}
        {running.map(row)}
        {over.length > 0 && (
          <Box flexShrink={0}>
            <Button key="fold" plain label={`${isFolded ? '▸' : '▾'} Helpers ended · ${over.length}`} onPress={() => update($, isEndedFolded, () => !isFolded)} />
          </Box>
        )}
        {!isFolded && over.map(row)}
        {note !== '' && (
          <Text dimColor size="caption">
            {note}
          </Text>
        )}
        <Box key="bar" position="absolute" top={offset + bodyRows - FOOT_ROWS} left={0} right={0} height={FOOT_ROWS + 1} paddingTop="sm" flexDirection="column" backgroundColor="userMessageBackground">
          {bar}
        </Box>
      </Box>
    )
  })
}

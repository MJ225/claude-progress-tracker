import type { AgentInfo } from 'claude-code'

import type { Helper, HelperStatus, Job, StepState } from '../types'

/** The checklist Claude keeps in a project thread. */
export const CHECKLIST_TOOL = 'mcp__hearthbot__update_progress_checklist'

// Line breaks and tabs, which count as spaces
const LINE_BREAKS = /[\t\n\v\f\r\u2028\u2029]/g
// Control and format characters (Unicode categories Cc and Cf)
const HIDDEN = /[\p{Cc}\p{Cf}]/gu
const RUNS_OF_SPACE = /\s+/g

const oneLine = (text: string, max: number): string => {
  if (max <= 0) return ''
  const spaced = text.replace(LINE_BREAKS, ' ')
  const visible = spaced.replace(HIDDEN, '')
  const single = visible.replace(RUNS_OF_SPACE, ' ').trim()
  if (single.length <= max) return single
  return single.slice(0, max - 1) + '…'
}

const STEP_STATES: readonly StepState[] = ['done', 'running', 'pending', 'failed', 'skipped']
const MAX_STEPS = 60

function jobOf(title: string, steps: Job['steps'], source: Job['source']): Job {
  const done = steps.filter(step => step.state === 'done' || step.state === 'skipped').length
  const isFinished = !steps.some(step => step.state === 'running' || step.state === 'pending')
  return { id: title, title, done, total: steps.length, step: steps.find(step => step.state === 'running')?.title ?? '', steps, isFinished, source, startedAt: 0, endedAt: null, pausedAt: null, idleMs: 0, base: {} }
}

/**
 * The job as Claude sent it to this mod's own tool: a title and every step with
 * its status. Null where no step can be read from it.
 */
export function jobFromSteps(input: unknown, known = 'Job'): Job | null {
  const raw = input as { title?: unknown; steps?: unknown } | null
  if (!Array.isArray(raw?.steps)) return null
  const steps = (raw.steps as unknown[]).slice(0, MAX_STEPS).flatMap((one): Job['steps'] => {
    const step = (typeof one === 'string' ? { title: one } : one) as { title?: unknown; status?: unknown } | null
    const title = typeof step?.title === 'string' ? oneLine(step.title, 80) : ''
    return title ? [{ title, state: STEP_STATES.find(state => state === step?.status) ?? 'pending' }] : []
  })
  if (steps.length === 0) return null
  const title = (typeof raw.title === 'string' && oneLine(raw.title, 60)) || known
  return jobOf(title, steps, 'steps')
}

/** Some steps of a job moved on, by their numbers from 1. Null where a number or a status fits none. */
export function withSteps(job: Pick<Job, 'title' | 'steps'>, changes: unknown): Job | null {
  if (!Array.isArray(changes) || changes.length === 0) return null
  const steps = [...job.steps]
  for (const one of changes as ({ n?: unknown; status?: unknown } | null)[]) {
    const at = Number(one?.n) - 1
    const step = steps[at]
    const state = STEP_STATES.find(known => known === one?.status)
    if (!step || !state) return null
    steps[at] = { ...step, state }
  }
  return jobOf(job.title, steps, 'steps')
}

/** The job with what still ran marked done, as Claude's answer ends it. Null while a step waits its turn. */
export function closed(job: Job): Job | null {
  if (job.source !== 'steps' || job.isFinished || job.steps.some(step => step.state === 'pending')) return null
  return jobOf(job.title, job.steps.map(step => (step.state === 'running' ? { ...step, state: 'done' } : step)), 'steps')
}

/** Whether what was found is this job moved on, and not another one. */
export function isSameJob(before: Job, found: Job): boolean {
  const kept = before.steps.filter(step => found.steps.some(one => one.title === step.title)).length
  const isAlike = before.source !== 'request' && found.source !== 'request' && (before.title === found.title || kept * 2 > Math.max(before.steps.length, found.steps.length))
  const isOver = (before.isFinished && !found.isFinished && (before.title !== found.title || found.done === 0)) || (before.done > 0 && found.done === 0)
  return isAlike && !isOver
}

/** A job left standing, taken up again by what was asked: only the time between was no work. */
export function resumed(left: Job, request: Job): Job {
  const cost = left.cost && request.cost ? { at: request.cost.at, usd: left.cost.usd + request.cost.usd } : left.cost
  return { ...left, cost, pausedAt: null, idleMs: left.idleMs + Math.max(0, request.startedAt - (left.pausedAt ?? request.startedAt)) + request.idleMs }
}

// opens a go-ahead of any length; the others only as a short message of their own
const GO_AHEAD = /^(yes|yeah|yep|yup|ok|okay|sure|continue|resume|proceed|carry on|keep going|go (ahead|on|for it)|(please )?do (it|both|all of it))(?=$|[\s,.!:;)])/i
const SHORT = /^(y|n|no|nope|go|retry|try again|both|all|neither|\d{1,2}|[a-d]|(the )?(first|second|third|last)( one)?)[.!)]*$/i
const CLOSER = /(anything|something) else|what('s| is) next|(can|may) I help/i

/** Whether a message asks for the job left standing. */
export const isGoOn = (said: string) => /^(ok(ay)?,? )?(please )?(continue|resume|proceed|carry on|keep going|go on|go back)\b/i.test(said.trim())

/** Whether Claude ended on a question. The options, or a closing line, may follow it. */
export const asks = (answer: string): boolean =>
  answer
    .split('\n')
    // a heading asks nobody
    .filter(line => line.trim() && !/^\s*#/.test(line))
    .slice(-8)
    .some(line => /\?(?=$|[\s"'*_)\]])/.test(line) && !CLOSER.test(line)) || answer === '?'

/** Whether a message answers Claude: a go-ahead, or anything after Claude ended on a question about the job. */
export function isAnswer(said: string, answer: string): boolean {
  const text = said.trim()
  const isAsking = asks(answer)
  return isAsking || GO_AHEAD.test(text) || SHORT.test(text)
}

const hasEnded = (state: StepState | undefined) => state === 'done' || state === 'failed'

/** Rounds of work that ended between two lists. Steps that run together are one round, over once the last of them ends or another takes a place. */
function roundsEnded(before: Job['steps'], found: Job['steps']): number {
  // by place while the list keeps its length, so a title used twice or reworded is no new step
  const byTitle = new Map(before.map(step => [step.title, step.state]))
  const was = found.map((step, i) => (before.length === found.length ? before[i]?.state : byTitle.get(step.title)))
  const isStill = found.some((step, i) => step.state === 'running' && was[i] === 'running')
  const ended = found.flatMap((step, i) => (hasEnded(step.state) && !hasEnded(was[i]) ? [was[i]] : []))
  const isNextOn = found.some((step, i) => step.state === 'running' && was[i] === 'pending')
  if (ended.length === 0 || (isStill && !isNextOn)) return 0
  const ran = ended.filter(state => state === 'running').length
  // one that ended without ever being shown at work had a turn of its own
  return Math.min(1, ran) + ended.length - ran
}

/** What the session cost since the job was last looked at, added to the job unless it is over. */
export function charged(job: Job, sessionUsd: number | null, isOver = false): Job {
  if (!job.cost || sessionUsd === null || sessionUsd === job.cost.at) return job
  // a total that starts over, as after /clear, takes nothing off
  return { ...job, cost: { at: sessionUsd, usd: job.cost.usd + (isOver ? 0 : Math.max(0, sessionUsd - job.cost.at)) } }
}

/**
 * The same job moved on keeps its id, under another title too while it keeps
 * most of its steps. One begun after it ended, or begun over from nothing, gets its own.
 */
export function follow(before: Job | null, found: Job, now: number, helpers: Helper[] = []): Job {
  const isSame = before !== null && isSameJob(before, found)
  // steps listed for what was just asked: the work began with the asking
  const asked = !isSame && before?.source === 'request' && !before.isFinished && found.source !== 'request' ? before : null
  // a failed step tried again: the rest since it ended was no work
  const stoodSince = before?.pausedAt ?? (found.isFinished ? null : (before?.endedAt ?? null))
  const idleMs = isSame ? before.idleMs + (stoodSince === null ? 0 : now - stoodSince) : (asked?.idleMs ?? 0)
  const startedAt = isSame ? before.startedAt : (asked?.startedAt ?? now)
  const ms = Math.max(0, now - startedAt - idleMs)
  const paceWas = isSame ? before.pace : undefined
  const rounds = paceWas ? roundsEnded(before?.steps ?? [], found.steps) : 0
  const pace = !paceWas ? { firstEnded: 0, firstMs: ms, ended: 0, endedMs: ms } : rounds > 0 ? { ...paceWas, ended: paceWas.ended + rounds, endedMs: ms } : paceWas
  return {
    ...found,
    pace,
    cost: isSame ? before.cost : asked?.cost,
    idleMs,
    id: isSame ? before.id : `${found.title}@${now}`,
    startedAt,
    base: isSame ? before.base : asked ? asked.base : Object.fromEntries(helpers.map(helper => [helper.id, { usd: helper.usd ?? 0, tokens: helper.tokens }])),
    endedAt: found.isFinished ? ((isSame ? before.endedAt : null) ?? now) : null,
  }
}

/** The thread checklist: a header, then lines opening with ✓, ✱ or ○. */
export function jobFromChecklist(input: unknown): Job | null {
  const text = (input as { text?: unknown } | null)?.text
  if (typeof text !== 'string') return null
  const lines = text.split('\n').map(line => line.trim()).filter(Boolean)
  const steps = lines.filter(line => /^[✓✱○]/.test(line))
  if (steps.length === 0) return null
  const title = oneLine(lines.find(line => !/^[✓✱○]/.test(line)) ?? 'Job', 60)
  return jobOf(title, steps.map(line => ({
    title: oneLine(line.slice(1), 80),
    state: line.startsWith('✓') ? 'done' : line.startsWith('✱') ? 'running' : 'pending',
  })), 'thread')
}

/** Steps done or skipped, as a share: a job that ended with one failed stays short of 100. */
function wrapped(text: string): string {
  const own = [...text.matchAll(/<message\b([^>]*)>([\s\S]*?)<\/message>/g)].filter(([, about]) => /\btrust="principal"/.test(about ?? ''))
  return (own.find(([, about]) => /\btrigger="true"/.test(about ?? '')) ?? own.at(-1))?.[2] ?? ''
}

// a relayed message comes wrapped; what the person wrote is in its trusted part
export function requestTitle(text: string): string {
  const isWrapped = /^\s*(@"[^"]*"\s*)*<wake\b/.test(text)
  const said = isWrapped ? wrapped(text) : text
  const plain = said
    .replace(/<attachment\b[^>]*\/?>(<\/attachment>)?|<system-reminder\b[^>]*>[\s\S]*?<\/system-reminder>|@"[^"]*"/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Math.min(Number(code), 0x10ffff)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
  return /^\s*\/[\w:-]+(\s|$)/.test(plain) ? '' : oneLine(plain, 60)
}

/** What the person just asked, shown until Claude lists steps for it. */
export function jobFromRequest(title: string): Job {
  return jobOf(title, [{ title: 'Working', state: 'running' }], 'request')
}

/** A request is at work while Claude or a helper is, and finished otherwise. */
export function answered(job: Job, isOn: boolean, now: number): Job {
  if (job.source !== 'request' || isOn !== job.isFinished) return job
  const next = jobOf(job.title, [{ title: 'Working', state: isOn ? 'running' : 'done' }], 'request')
  const { id, startedAt, base, cost } = job
  return { ...next, id, startedAt, base, cost, pausedAt: null, idleMs: job.idleMs + (isOn ? now - (job.endedAt ?? now) : 0), endedAt: isOn ? null : now }
}

/** The bar's segments and share: a request has no steps, so its helpers and the answer count. */
export function progressOf(job: Job | null, crew: Helper[]): { states: StepState[]; share: number } {
  const ofHelpers = crew.map((helper): StepState => (isLive(helper) ? 'running' : helper.status === 'failed' ? 'failed' : 'done'))
  if (job && (job.source !== 'request' || job.isFinished)) return { states: job.steps.map(step => step.state), share: percent(job) }
  const states: StepState[] = job ? [...ofHelpers, 'running'] : ofHelpers.length > 0 ? ofHelpers : ['pending']
  return { states, share: Math.floor((states.filter(state => state === 'done' || state === 'failed').length / states.length) * 100) }
}

export const percent = (job: Job) => Math.floor((job.done / Math.max(1, job.total)) * 100)

/** The job stood still while nobody is at it, and set going again. */
export function paced(job: Job, isOn: boolean, now: number): Job {
  if (job.isFinished || isOn === (job.pausedAt === null)) return job
  return isOn ? { ...job, pausedAt: null, idleMs: job.idleMs + now - (job.pausedAt ?? now) } : { ...job, pausedAt: now }
}

// a smaller job stays off the screen
const FEWEST = 3

/** Whether there is a job to show by itself: one of three steps or more, or as many helpers. */
export function hasWork(job: Job | null, helpers: Helper[]): boolean {
  const current = jobShown(job, helpers)
  return (current !== null && current.source !== 'request' && current.total >= FEWEST) || crewOf(current, helpers).length >= FEWEST
}

/** The helpers of this job, with what they used in it alone; without one, the latest that ran together. */
export function crewOf(job: Job | null, helpers: Helper[]): Helper[] {
  if (job) {
    return helpers
      .filter(helper => (helper.endedAt ?? Infinity) >= job.startedAt && helper.startedAt <= (job.endedAt ?? Infinity))
      .map(helper => {
        const base = job.base[helper.id]
        return base ? { ...helper, usd: helper.usd === null ? null : Math.max(0, helper.usd - base.usd), tokens: Math.max(0, helper.tokens - base.tokens) } : helper
      })
      // one from before that only waits took no part
      .filter(helper => !(job.base[helper.id] && helper.status === 'waiting' && helper.tokens === 0))
  }
  const live = currentBatch(helpers)
  if (live.length > 0) return live
  const last = Math.max(...helpers.map(helper => helper.endedAt ?? 0))
  return currentBatch(helpers.map(helper => (helper.endedAt === last ? { ...helper, status: 'running' as const, endedAt: null } : helper))).map(one => helpers.find(helper => helper.id === one.id) ?? one)
}

/** The job to show: one that is over gives way to helpers sent after it. */
export const jobShown = (job: Job | null, helpers: Helper[]): Job | null =>
  job?.endedAt != null && helpers.some(helper => helper.startedAt > (job.endedAt ?? 0)) ? null : job

/** What the job is at, in a few words. */
export function stage(job: Job): string {
  if (job.source === 'request') return job.isFinished ? 'Finished' : 'Working'
  const failed = job.steps.filter(step => step.state === 'failed').length
  if (!job.isFinished && job.pausedAt !== null) return job.step ? `Paused at: ${job.step}` : 'Paused'
  if (job.isFinished) return failed > 0 ? `Ended, ${failed} failed` : 'All steps finished'
  return job.step ? `Now: ${job.step}` : 'Progress'
}

const STATUS: Record<AgentInfo['status'], HelperStatus> = {
  pending: 'running',
  running: 'running',
  waiting: 'waiting',
  idle: 'waiting',
  completed: 'done',
  failed: 'failed',
  killed: 'stopped',
}

export const isLive = (helper: Helper) => helper.endedAt === null

/** Time at work only: a wait, or a rest before it is picked up again, does not count. */
function workTime(old: Helper | undefined, isWorking: boolean, hasEnded: boolean, startTime: number, now: number): Pick<Helper, 'workedMs' | 'workingSince'> {
  // ended before it was ever seen: how long it took is not known
  if (!old) return hasEnded ? { workedMs: null, workingSince: null } : { workedMs: isWorking ? 0 : now - startTime, workingSince: isWorking ? startTime : null }
  if (isWorking) return { workedMs: old.workedMs, workingSince: old.workingSince ?? now }
  if (old.workingSince === null) return { workedMs: old.workedMs, workingSince: null }
  return { workedMs: (old.workedMs ?? 0) + now - old.workingSince, workingSince: null }
}

/**
 * The list as the engine has it now, laid over the one kept. The engine drops
 * a helper some time after it ends, so one it no longer lists stays as last
 * seen, and an end time once set stands unless the helper runs again.
 */
export function mergeHelpers(kept: Helper[], seen: AgentInfo[], tools: ReadonlyMap<string, string>, now: number, parts: ReadonlyMap<string, Helper['parts']> = new Map()): Helper[] {
  const before = new Map(kept.map(helper => [helper.id, helper]))
  const listed = new Set(seen.map(agent => agent.id))
  let tone = Math.max(-1, ...kept.map(helper => helper.tone))
  const fresh = seen.map((agent): Helper => {
    const old = before.get(agent.id)
    const status = STATUS[agent.status]
    const isWorking = status === 'running'
    const hasEnded = !isWorking && status !== 'waiting'
    const isResumed = old !== undefined && old.endedAt !== null && !hasEnded
    const task = oneLine(agent.description || agent.type, 80)
    const label = oneLine(agent.label, 80)
    const priced = agent.cost !== undefined && (agent.usage?.length ?? 0) > 0
    return {
      id: agent.id,
      tone: old?.tone ?? (tone += 1),
      task,
      type: agent.type,
      activity: label !== '' && label !== task ? label : (tools.get(agent.id) ?? old?.activity ?? ''),
      model: modelWords(agent.model) || (old?.model ?? ''),
      effort: agent.effort === undefined ? (old?.effort ?? '') : String(agent.effort),
      tokens: Math.max((agent.usage ?? []).reduce((sum, one) => sum + one.input_tokens + one.output_tokens + one.cache_read_input_tokens + one.cache_creation_input_tokens, 0), old?.tokens ?? 0),
      parts: parts.get(agent.id) ?? old?.parts ?? null,
      status,
      startedAt: isResumed ? now : (old?.startedAt ?? agent.startTime),
      ...workTime(old, isWorking, hasEnded, agent.startTime, now),
      endedAt: hasEnded ? (old?.endedAt ?? now) : null,
      usd: priced ? (agent.cost?.usd ?? null) : (old?.usd ?? null),
      isRoughPrice: priced ? agent.cost?.hasUnknownPrice === true : (old?.isRoughPrice ?? false),
    }
  })
  const gone = kept
    .filter(helper => !listed.has(helper.id))
    .map(helper => (isLive(helper) ? { ...helper, ...workTime(helper, false, true, helper.startedAt, now), status: 'ended' as const, endedAt: now } : helper))
  return [...gone, ...fresh].sort((a, b) => a.startedAt - b.startedAt)
}

/** Those at work first, then the latest to finish. */
export const inOrder = (helpers: Helper[]): Helper[] => [
  ...helpers.filter(isLive),
  ...helpers.filter(helper => !isLive(helper)).sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0)),
]

/** The helpers at work and those whose runs overlapped theirs, for "2 of 5 ended". */
export function currentBatch(helpers: Helper[]): Helper[] {
  let since = Math.min(...helpers.filter(isLive).map(helper => helper.startedAt))
  if (!Number.isFinite(since)) return []
  for (;;) {
    const batch = helpers.filter(helper => (helper.endedAt ?? Infinity) >= since)
    const start = Math.min(...batch.map(helper => helper.startedAt))
    if (start >= since) return batch
    since = start
  }
}

/** A clock: 0:27, 12:05, 1:02:09. */
export function duration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const pad = (n: number) => String(n).padStart(2, '0')
  const [h, m, s] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60]
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

export function elapsed(helper: Helper, now: number): string {
  if (helper.workedMs === null && helper.workingSince === null) return 'time unknown'
  return duration((helper.workedMs ?? 0) + (helper.workingSince === null ? 0 : Math.max(0, now - helper.workingSince)))
}

export const dollars = (usd: number | null): string => (usd === null ? 'no cost yet' : usd < 0.01 ? '<$0.01' : `≈$${usd.toFixed(2)}`)

export const amount = (tokens: number): string =>
  tokens < 1000 ? String(tokens) : tokens < 999_500 ? `${Math.round(tokens / 1000)}k` : `${(tokens / 1_000_000).toFixed(1)}M`

// Turns a model id such as 'claude-opus-5-5[1m]' into 'Opus 5.5'.
// Anything not of that shape is shown as given, cut to 30 units.

// leading digits of a part; anything glued on after them is ignored
const leadDigits = (part: string): string => part.match(/^\d+/)?.[0] ?? ''

export function modelWords(id: string | undefined): string {
  if (!id) return ''
  // drop a bracket suffix such as [1m]
  const bare = id.split('[')[0] ?? ''
  const at = bare.indexOf('claude-')
  if (at === -1) return oneLine(id, 30)

  const parts = bare.slice(at + 'claude-'.length).split('-')
  const family = parts[0] ?? ''
  const major = leadDigits(parts[1] ?? '')
  // a major of one or two digits is required
  if (!/^[a-z]+$/.test(family) || major.length === 0 || major.length > 2) return oneLine(id, 30)

  // one minor of one or two digits; a longer run (a date) is not a minor
  const minorPart = parts[2] ?? ''
  const minor = leadDigits(minorPart)
  const hasMinor = minor.length >= 1 && minor.length <= 2

  const name = family.charAt(0).toUpperCase() + family.slice(1)
  return hasMinor ? `${name} ${major}.${minor}` : `${name} ${major}`
}

/** What the helpers used together, and in words what the sum leaves out. */
export function totals(helpers: Helper[], job: Job | null = null): { cost: string; tokens: string; note: string } {
  const priced = helpers.filter(helper => helper.usd !== null)
  const missing = helpers.length - priced.length
  return {
    cost: job?.cost ? dollars(job.cost.usd) : priced.length === 0 ? '–' : dollars(priced.reduce((total, helper) => total + (helper.usd ?? 0), 0)),
    tokens: helpers.length === 0 ? '–' : amount(helpers.reduce((total, helper) => total + helper.tokens, 0)),
    note: [
      job?.cost
        ? "Cost is Claude's own work and its helpers' since the job began, with the small calls other mods make meanwhile. It is an estimate at API prices, not your bill."
        : 'Cost covers the helpers only. It is an estimate at API prices, not your bill.',
      ...(helpers.length > 0 ? ['Tokens cover the helpers only, and count what was read again from cache.'] : []),
      ...(missing > 0 ? [`${missing} not priced yet.`] : []),
      ...(priced.some(helper => helper.isRoughPrice) ? ['Some prices are very rough.'] : []),
    ].join(' '),
  }
}

const spell = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`)

// a step's time until enough jobs have ended to know better
const USUAL_STEP_MS = 60_000

/** The usual time of a step, from those of past jobs. */
export function usualStep(times: number[]): number {
  if (times.length < 3) return USUAL_STEP_MS
  const inOrder = [...times].sort((a, b) => a - b)
  return inOrder[Math.floor(inOrder.length / 2)] ?? USUAL_STEP_MS
}

/** How long a step took in a job that ended; null where nothing was timed. */
export function stepTime(job: Job | null): number | null {
  if (!job?.isFinished || !job.pace || job.pace.ended <= job.pace.firstEnded) return null
  const each = (job.pace.endedMs - job.pace.firstMs) / (job.pace.ended - job.pace.firstEnded)
  return each >= 1000 ? Math.round(each) : null
}

/** A guess at the time left: from the steps that ended, or before that from past jobs. Empty where nothing can be guessed. */
export function timeLeft(job: Job | null, now: number, usual = USUAL_STEP_MS): string {
  if (!job || job.isFinished || job.source === 'request' || !job.pace) return ''
  const { firstEnded, firstMs, ended, endedMs } = job.pace
  const isEarly = ended <= firstEnded
  const count = isEarly ? 1 : ended - firstEnded
  const spent = isEarly ? usual : endedMs - firstMs
  const inStep = Math.max(0, (job.pausedAt ?? now) - job.startedAt - job.idleMs - endedMs)
  // a step that runs long counts as soon as it passes the average
  const each = Math.max(spent / count, (spent + inStep) / (count + 1))
  const running = job.steps.filter(step => step.state === 'running').length
  // steps that run together take the time of one
  const toGo = Math.min(1, running) + job.steps.filter(step => step.state === 'pending').length
  // the last step is mostly the report, so it counts as half
  const left = toGo === 1 && running > 1 ? Math.max(0, each - inStep) : toGo > 1 ? Math.max(0, each - inStep) + each * (toGo - 1.5) : Math.max(0, each / 2 - inStep)
  // on quick steps a few seconds over say nothing
  if (left <= 0 && inStep > 30_000) return 'Longer than usual'
  if (isEarly) return `~${spell(Math.max(1, Math.round(left / 60_000)))} left`
  if (left < 60_000) return '<1 min left'
  const minutes = Math.round(left / 60_000)
  return `~${spell(minutes)} left`
}

/** How long the job has run, or the helpers where there is no job. */
export function span(job: Job | null, helpers: Helper[], now: number): string {
  if (job) return duration((job.endedAt ?? job.pausedAt ?? now) - job.startedAt - job.idleMs)
  if (helpers.length === 0) return '–'
  const from = Math.min(...helpers.map(helper => helper.startedAt))
  return duration((helpers.some(isLive) ? now : Math.max(...helpers.map(helper => helper.endedAt ?? 0))) - from)
}

/** The steps to list: all of a short job, else those around the one running. */
export function inView(job: Job, most = 8): { from: number; to: number } {
  const count = job.steps.length
  if (count <= most) return { from: 0, to: count }
  const at = job.steps.findIndex(step => step.state === 'running' || step.state === 'pending')
  const from = Math.max(0, Math.min(count - most, (at < 0 ? count : at) - 2))
  return { from, to: from + most }
}

/** "1 running, 1 waiting, 3 ended, 1 failed", leaving out what is none. */
export function tally(helpers: Helper[]): string {
  const count = (test: (helper: Helper) => boolean) => helpers.filter(test).length
  const parts: [number, string][] = [
    [count(helper => helper.status === 'running'), 'running'],
    [count(helper => helper.status === 'waiting'), 'waiting'],
    [count(helper => !isLive(helper) && helper.status !== 'failed'), 'ended'],
    [count(helper => helper.status === 'failed'), 'failed'],
  ]
  return parts.filter(([n]) => n > 0).map(([n, word]) => `${n} ${word}`).join(', ')
}

// Says which tool a helper is using, e.g. 'Using Bash', 'Using Web Fetch'.
export function toolWords(tool: string): string {
  const MCP = 'mcp__'
  let shown = tool
  if (tool.startsWith(MCP)) {
    // the server part ends at the first '__' after the prefix
    const cut = tool.indexOf('__', MCP.length)
    // an empty tool part means none, so the whole name is shown
    if (cut !== -1 && cut + 2 < tool.length) shown = tool.slice(cut + 2)
  }
  // every underscore becomes one space, for every name
  return `Using ${shown.split('_').join(' ')}`
}

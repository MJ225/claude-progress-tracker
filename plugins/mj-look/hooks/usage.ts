// The three meters: how full, how long until they empty, and whether they fill up first.
import type { SessionUsage } from 'claude-code'

import type { Meter, Usage } from '../types'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
export const FIVE_HOURS = 5 * HOUR
export const WEEK = 7 * DAY

/** Amber while there is still time to act on it, red when the next long answer may not fit. */
export type Level = 'calm' | 'high' | 'full'
export const levelOf = (percent: number): Level => (percent >= 90 ? 'full' : percent >= 75 ? 'high' : 'calm')

export const highest = (usage: Usage): Level =>
  levelOf(Math.max(0, ...[usage.memory, usage.fiveHour, usage.week].map(meter => meter?.percent ?? 0)))

const SIZES = [['d', DAY], ['h', HOUR], ['m', MINUTE]] as const

/** The time left, never less than there is: `2h 43m`. The two largest parts say enough. */
export function leftWords(ms: number): string {
  let left = Math.max(1, Math.ceil(ms / MINUTE)) * MINUTE
  const parts: string[] = []
  for (const [sign, size] of SIZES) {
    if (parts.length > 0 || left >= size) parts.push(`${Math.floor(left / size)}${sign}`)
    left %= size
  }
  return parts.slice(0, 2).join(' ')
}

export const clockWords = (at: number, isTwelveHour: boolean) =>
  new Intl.DateTimeFormat('en-US', isTwelveHour ? { hour: 'numeric', minute: '2-digit', hour12: true } : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(at)
    .replace(/\s/g, ' ')

/** When the limit runs out at the pace so far, if that is before it resets. A pace needs something to go by: a twelfth of the time, and 8% used. */
export function runsOutAt(meter: Meter, length: number, now: number): number | undefined {
  if (meter.resetsAt === undefined || meter.percent < 8 || meter.percent >= 100) return undefined
  const passed = length - (meter.resetsAt - now)
  if (passed < length / 12 || meter.resetsAt <= now) return undefined
  const at = now + ((100 - meter.percent) * passed) / meter.percent
  return at < meter.resetsAt ? at : undefined
}

/** A limit whose time is up is empty again, though the app says so only with the next answer. */
export const freshAt = (usage: Usage, now: number): Usage => {
  const fresh = (meter: Meter | undefined) => (meter?.resetsAt !== undefined && meter.resetsAt <= now ? { percent: 0, before: meter.percent } : meter)
  const [fiveHour, week] = [fresh(usage.fiveHour), fresh(usage.week)]
  return { ...(usage.memory ? { memory: usage.memory } : {}), ...(fiveHour ? { fiveHour } : {}), ...(week ? { week } : {}) }
}

export type Note = { text: string; isEarly: boolean }

export function noteOf(meter: Meter, length: number, now: number, isTwelveHour: boolean): Note | undefined {
  if (meter.resetsAt === undefined || meter.resetsAt <= now) return undefined
  const out = runsOutAt(meter, length, now)
  if (out === undefined) return { text: `↻ ${leftWords(meter.resetsAt - now)}`, isEarly: false }
  // Rounded up, so that it is true, and never past the reset.
  const near = Math.min(Math.ceil(out / (5 * MINUTE)) * 5 * MINUTE, meter.resetsAt)
  const when = out - now > DAY ? new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(near) : clockWords(near, isTwelveHour)
  return { text: `gone by ${when}`, isEarly: true }
}

/** When a limit empties, from the app's words for it. A limit that came without a time, or with one that is no time, has none. */
const resetIn = (words: string | undefined): Pick<Meter, 'resetsAt'> => {
  const at = new Date(words ?? '').valueOf()
  return at > 0 ? { resetsAt: at } : {}
}

/** A bar goes from the number it showed last to the new one. The same number again keeps its old start, or it would slide twice. */
const movedTo = (percent: number, old: Meter | undefined): Meter => ({ percent, before: old?.percent === percent ? old.before : old?.percent ?? 0 })

const LIMITS = [['fiveHour', 'five_hour'], ['week', 'seven_day']] as const

/** The new reading, on top of the old one. */
export function nextUsage(old: Usage, reading: Pick<SessionUsage, 'context' | 'rateLimits'>): Usage {
  const next: Usage = {}
  // After a compact nothing is known until Claude answers again: an old number would be wrong.
  if (reading.context.percent !== undefined) next.memory = movedTo(Math.round(reading.context.percent), old.memory)
  for (const [name, kind] of LIMITS) {
    const now = reading.rateLimits.find(one => one.kind === kind)
    const meter = now?.percentUsed === undefined ? old[name] : { ...movedTo(Math.round(now.percentUsed), old[name]), ...resetIn(now.resetsAt) }
    if (meter) next[name] = meter
  }
  return next
}

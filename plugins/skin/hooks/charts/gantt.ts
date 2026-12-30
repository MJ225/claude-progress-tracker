// Draws a plan: a row for each task, with its name, its bar on a calendar and how long it takes.
import { box, cut, inkFor, n, outline, part, path, plainNumber, plural, stack, wash, wide, words, wrap } from './pen'
import type { Drawn, Pen } from './pen'
import { plain } from './source'
import type { Script } from './source'

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

// Rows are 26 px, so a chart this long is still one scroll of the panel; past it the calendar on top is out of sight.
const MOST_TASKS = 50
/** Days that may be walked through in one chart, so that no length takes long to work out. */
const MOST_DAYS = 300_000

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

// ---- The calendar. All in UTC; a time is a number of milliseconds since 1970.

/** The start of a day, or null when there is no such day. `Date.UTC` would turn the year 14 into 1914. */
function dayOf(year: number, month: number, day: number): number | null {
  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day)
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.getTime() : null
}

const midnight = (time: number) => Math.floor(time / DAY) * DAY

/** So many months on, on the same day, or on the month's last where it has no such day. */
function monthsOn(time: number, months: number): number {
  const date = new Date(time)
  const day = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() + months)
  const last = new Date(date.getTime())
  last.setUTCMonth(last.getUTCMonth() + 1, 0)
  date.setUTCDate(Math.min(day, last.getUTCDate()))
  return date.getTime()
}

// ---- Dates as they are written.

/** What a date format can hold. The days and months it names tell what may be shown again. */
type Format = { pattern: RegExp; tokens: string[]; has: { year: boolean; date: boolean; zone: boolean; stamp: boolean } }
type Zones = Set<number>

const TOKEN = /\[([^\]]*)\]|YYYY|YY|Q|MMMM|MMM|MM|M|DDDD|DDD|Do|DD|D|X|x|HH|H|hh|h|A|a|mm|m|ss|s|SSS|SS|S|ZZ|Z/g
const NAMES = '[A-Za-z]{3,9}'
const PIECES: Record<string, string> = {
  YYYY: '\\d{4}', YY: '\\d{2}', Q: '[1-4]', MMMM: NAMES, MMM: NAMES, Do: '\\d{1,2}(?:st|nd|rd|th)', DDDD: '\\d{1,3}', DDD: '\\d{1,3}',
  X: '-?\\d{1,12}(?:\\.\\d{1,3})?', x: '-?\\d{1,15}', A: '[AaPp][Mm]', a: '[AaPp][Mm]', SSS: '\\d{3}', SS: '\\d{2}', S: '\\d', ZZ: '(?:[+-]\\d\\d:?\\d\\d|Z)', Z: '(?:[+-]\\d\\d:?\\d\\d|Z)',
}

function formatOf(text: string): Format | null {
  const tokens: string[] = []
  const escaped = (plainPart: string) => plainPart.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replace(/\s+/g, '\\s+')
  const found = [...text.matchAll(TOKEN)]
  let pattern = ''
  let end = 0
  found.forEach((hit, at) => {
    pattern += escaped(text.slice(end, hit.index))
    end = hit.index + hit[0].length
    if (hit[1] !== undefined) {
      pattern += escaped(hit[1])
      return
    }
    tokens.push(hit[0])
    // Side by side, as in YYYYMMDD, each has to keep to its two digits.
    const isTight = found[at - 1]?.index === hit.index - (found[at - 1]?.[0].length ?? 0) && at > 0 || found[at + 1]?.index === end
    pattern += `(${PIECES[hit[0]] ?? (isTight && hit[0].length === 2 ? '\\d{2}' : '\\d{1,2}')})`
  })
  pattern += escaped(text.slice(end))
  // A letter left over is a sign this file doesn't know; the same part twice might say two things.
  const left = text.replace(TOKEN, '')
  if (tokens.length === 0 || /[A-Za-z]/.test(left.replace(/T/g, '')) || new Set(tokens).size !== tokens.length) return null
  const has = (...some: string[]) => tokens.some(token => some.includes(token))
  const [hasStamp, hasYear, hasMonth, hasDay] = [has('X', 'x'), has('YYYY', 'YY'), has('Q', 'M', 'MM', 'MMM', 'MMMM'), has('D', 'DD', 'Do', 'DDD', 'DDDD')]
  if (hasStamp && tokens.length > 1 || has('h', 'hh') !== has('a', 'A')) return null
  return { pattern: new RegExp(`^${pattern}$`), tokens, has: { year: hasStamp || hasYear, date: hasStamp || hasYear || hasMonth || hasDay, zone: has('Z', 'ZZ'), stamp: hasStamp } }
}

const monthNamed = (name: string) => {
  const small = name.toLowerCase()
  return MONTHS.findIndex(month => month.toLowerCase() === small || month.slice(0, 3).toLowerCase() === small || small === 'sept' && month === 'September') + 1
}

const ISO: Format = { pattern: /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/, tokens: ['YYYY', 'MM', 'DD', 'HH', 'mm', 'ss'], has: { year: true, date: true, zone: false, stamp: false } }

function timeBy(text: string, format: Format, zones: Zones): number | null {
  const hit = format.pattern.exec(text)
  if (!hit) return null
  const given = new Map(format.tokens.map((token, at) => [token, hit[at + 1]]))
  const number = (...tokens: string[]) => {
    const written = tokens.map(token => given.get(token)).find(one => one !== undefined)
    return written === undefined ? undefined : parseInt(written, 10)
  }
  const stamp = given.get('X') ?? given.get('x')
  if (stamp !== undefined) {
    const time = Math.round(Number(stamp) * (given.has('X') ? SECOND : 1))
    return Math.abs(time) > 8e15 ? null : time
  }
  const short = number('YY')
  // Two digits are 1969 to 2068, as in the date library Mermaid's docs point to. With no year a common one stands in.
  const year = number('YYYY') ?? (short === undefined ? 2001 : short + (short > 68 ? 1900 : 2000))
  const quarter = number('Q')
  const name = given.get('MMMM') ?? given.get('MMM')
  const month = name === undefined ? number('MM', 'M') ?? (quarter === undefined ? 1 : quarter * 3 - 2) : monthNamed(name)
  if (month < 1 || month > 12) return null
  const inYear = number('DDDD', 'DDD')
  let day = dayOf(year, month, number('DD', 'D', 'Do') ?? 1)
  if (day !== null && inYear !== undefined) {
    day = dayOf(year, 1, 1)! + (inYear - 1) * DAY
    if (inYear < 1 || new Date(day).getUTCFullYear() !== year) return null
  }
  if (day === null) return null
  const half = given.get('A') ?? given.get('a')
  let hours = number('HH', 'H') ?? 0
  if (half !== undefined) {
    const twelve = number('hh', 'h') ?? 0
    if (twelve < 1 || twelve > 12) return null
    hours = (twelve % 12) + (/p/i.test(half) ? 12 : 0)
  }
  const [minutes, seconds] = [number('mm', 'm') ?? 0, number('ss', 's') ?? 0]
  if (hours > 23 || minutes > 59 || seconds > 59) return null
  const rest = given.get('SSS') ?? given.get('SS') ?? given.get('S') ?? '0'
  const zone = given.get('ZZ') ?? given.get('Z')
  let away = 0
  if (zone !== undefined && zone !== 'Z') {
    const [, sign, wholeHours, more] = /([+-])(\d\d):?(\d\d)/.exec(zone)!
    away = (Number(wholeHours) * HOUR + Number(more) * MINUTE) * (sign === '-' ? -1 : 1)
  }
  zones.add(away)
  return day + hours * HOUR + minutes * MINUTE + seconds * SECOND + Number(rest.padEnd(3, '0')) - away
}

// ---- Lengths.

type Length = { amount: number; unit: string; written: string }

const UNITS: Record<string, { size: number; name: string }> = {
  ms: { size: 1, name: 'ms' }, s: { size: SECOND, name: 'sec' }, m: { size: MINUTE, name: 'min' }, h: { size: HOUR, name: 'hour' },
  d: { size: DAY, name: 'day' }, w: { size: 7 * DAY, name: 'week' }, M: { size: 0, name: 'month' }, y: { size: 0, name: 'year' },
}

const counted = (amount: number, name: string) => `${plainNumber(amount)} ${name}${amount === 1 || name.length <= 3 && name !== 'day' ? '' : 's'}`

function lengthOf(text: string): Length | null {
  const [, digits, unit] = /^(\d{1,9}(?:\.\d{1,6})?)\s*(ms|[smhdwMy])$/.exec(text) ?? []
  if (digits === undefined || unit === undefined) return null
  const amount = Number(digits)
  // Half a month has no fixed length. Half a year is six of them.
  if (unit === 'M' && !Number.isInteger(amount) || unit === 'y' && !Number.isInteger(amount * 12)) return null
  return { amount, unit, written: counted(amount, UNITS[unit]!.name) }
}

const plusLength = (start: number, { amount, unit }: Length) =>
  unit === 'M' ? monthsOn(start, amount) : unit === 'y' ? monthsOn(start, amount * 12) : start + Math.round(amount * UNITS[unit]!.size)

/** The time between two moments in words, in the largest units that give it exactly. */
function between(start: number, end: number, hasDays: boolean, isSum = false): string {
  const long = end - start
  const [first, last] = [new Date(start), new Date(end)]
  const months = (last.getUTCFullYear() - first.getUTCFullYear()) * 12 + last.getUTCMonth() - first.getUTCMonth()
  // Dates written as months or years are told apart in months or years.
  if (!isSum && months > 0 && monthsOn(start, months) === end && first.getUTCDate() === last.getUTCDate()) {
    if (months % 12 === 0) return counted(months / 12, 'year')
    if (!hasDays) return counted(months, 'month')
  }
  if (long % DAY === 0) return counted(long / DAY, 'day')
  if (long < SECOND) return `${long} ms`
  const parts = ([[DAY, 'd'], [HOUR, 'h'], [MINUTE, 'min'], [SECOND, 'sec']] as const).map(([size, name], at, all) => {
    const rest = at === 0 ? long : long % all[at - 1]![0]
    return [at === 3 ? Number((rest / size).toFixed(3)) : Math.floor(rest / size), name] as const
  }).filter(([amount]) => amount > 0)
  return parts.length === 1 && parts[0]![1] === 'h' ? counted(parts[0]![0], 'hour') : parts.map(([amount, name]) => `${plainNumber(amount)} ${name}`).join(' ')
}

// ---- The plan as it is written.

type When = { time: number } | { after: string[] } | { until: string[] } | { length: Length } | null
type Task = { name: string; section: number; tags: Set<string>; id?: string; start: When; end: NonNullable<When> }
type Excluded = { weekdays: Set<number>; days: Set<number>; words: string[] }
type Plan = { tasks: Task[]; sections: string[]; excluded: Excluded; format: Format; zones: Zones; isInclusive: boolean }

const TAGS = new Set(['done', 'active', 'crit', 'milestone', 'vert'])
/** These change the look or what a click does, and a drawing has its own look. */
const LOOKS = /^\s*(?:axisFormat|tickInterval|todayMarker|weekday)\s+\S|^\s*topAxis\s*$|^\s*click\s+[^\s:]+\s+(?:href\s+"|call\s+\w|")/

function read(script: Script): Plan | null {
  if (script.head !== '') return null
  const zones: Zones = new Set()
  const formats = script.lines.flatMap(line => /^\s*dateFormat\s+(.+?)\s*$/.exec(line)?.[1] ?? [])
  if (new Set(formats).size > 1) return null
  const format = formatOf(formats[0] ?? 'YYYY-MM-DD')
  if (!format) return null
  const timeOf = (text: string, into = zones) => timeBy(text, format, into) ?? timeBy(text, ISO, into)

  const excluded: Excluded = { weekdays: new Set(), days: new Set(), words: [] }
  const [sections, tasks]: [string[], Task[]] = [[], []]
  let weekend: string | undefined
  // With this line the last day of a task that ends on a date is worked on too. A format without days has none to add.
  const isInclusive = script.lines.some(line => /^\s*inclusiveEndDates\s*$/.test(line))
  if (isInclusive && !format.has.stamp && format.has.date && !format.tokens.some(token => token.startsWith('D'))) return null
  const hasTime = (text: string) => format.has.stamp || /:|[ap]m\b/i.test(text) || !format.has.date || timeBy(text, ISO, new Set()) === null && format.tokens.some(token => /^[Hh]/.test(token))
  for (const line of script.lines) {
    if (/^\s*(?:dateFormat\s|inclusiveEndDates\s*$)/.test(line) || LOOKS.test(line)) continue
    const section = /^\s*section\s+(.+)$/.exec(line)?.[1]
    if (section !== undefined) {
      sections.push(plain(section).replace(/\s*\n\s*/g, ' '))
      continue
    }
    const free = /^\s*excludes\s+(.+)$/.exec(line)?.[1]
    if (free !== undefined) {
      // A date may hold spaces of its own, so commas part them first.
      const some = free.split(',').map(one => one.trim()).filter(one => one !== '').flatMap(one => (timeOf(one, new Set()) === null ? one.split(/\s+/) : [one]))
      for (const word of some) {
        const small = word.toLowerCase()
        const own: Zones = new Set()
        const time = timeOf(word, own)
        if (small === 'weekends' || WEEK.includes(small)) excluded.words.push(small)
        else if (time !== null && format.has.date) excluded.days.add(midnight(time + [...own].reduce((sum, one) => sum + one, 0)))
        else return null
      }
      continue
    }
    const first = /^\s*weekend\s+(friday|saturday)\s*$/i.exec(line)?.[1]?.toLowerCase()
    if (first !== undefined) {
      if (weekend !== undefined && weekend !== first) return null
      weekend = first
      continue
    }
    const [, name, meta] = /^\s*([^:]+?)\s*:(.*)$/.exec(line) ?? []
    if (name === undefined || meta === undefined || tasks.length === MOST_TASKS) return null
    const items = meta.split(',').map(item => item.trim())
    const tags = new Set<string>()
    while (items.length > 0 && TAGS.has(items[0]!)) tags.add(items.shift()!)
    if (items.length < 1 || items.length > 3 || items.includes('')) return null
    const id = items.length === 3 ? items.shift()! : undefined
    if (id !== undefined && /\s/.test(id)) return null
    const whenOf = (text: string, word: 'after' | 'until'): When => {
      const others = new RegExp(`^${word}\\s+(.+)$`).exec(text)?.[1]?.split(/\s+/)
      if (others) return word === 'after' ? { after: others } : { until: others }
      const time = timeOf(text)
      return time === null ? null : { time }
    }
    const last = items.at(-1)!
    const isMoment = tags.has('milestone') || tags.has('vert')
    let given = whenOf(last, 'until')
    if (isInclusive && !isMoment && given !== null && 'time' in given && !hasTime(last)) given = { time: given.time + DAY }
    // A moment with nothing but a date is on that date, not on the way to it.
    const start = items.length === 2 ? whenOf(items[0]!, 'after') : isMoment && given !== null && 'time' in given ? given : null
    if (items.length === 2 && start === null) return null
    const length = lengthOf(last)
    const end = given ?? (length ? { length } : null)
    const shown = plain(name).replace(/\s*\n\s*/g, ' ')
    if (end === null || shown === '') return null
    tasks.push({ name: shown, section: sections.length - 1, tags, start, end, ...(id === undefined ? {} : { id }) })
  }
  for (const word of excluded.words) {
    if (word !== 'weekends') excluded.weekdays.add(WEEK.indexOf(word))
    else for (const day of weekend === 'friday' ? [5, 6] : [6, 0]) excluded.weekdays.add(day)
  }
  // Without a year nobody knows which days are weekends, and a week of days off never ends.
  if (excluded.weekdays.size === 7 || excluded.weekdays.size > 0 && !format.has.year) return null
  const hasOff = excluded.weekdays.size + excluded.days.size > 0
  if (tasks.length === 0 || hasOff && zones.size > 1) return null
  // With one offset for all, the clock stays as it was written.
  const [zone = 0] = zones.size === 1 ? zones : []
  const local = <T extends When>(when: T): T => (when !== null && 'time' in when ? { ...when, time: when.time + zone } : when)
  return { tasks: tasks.map(task => ({ ...task, start: local(task.start), end: local(task.end) })), sections, excluded, format, zones, isInclusive }
}

// ---- When each task is.

/** Whether a day, given by its start, doesn't count. 1 January 1970 was a Thursday. */
const offBy = ({ weekdays, days }: Excluded) => (day: number) => days.has(day) || weekdays.has((((Math.floor(day / DAY) + 4) % 7) + 7) % 7)

type Span = { start: number; end: number }

function spansOf({ tasks, excluded, format }: Plan): Span[] | null {
  const hasExcluded = excluded.weekdays.size + excluded.days.size > 0
  const isOff = offBy(excluded)
  let walked = 0
  /** The first moment from `time` on that is not in a day off. */
  const open = (time: number): number => {
    let now = time
    while (hasExcluded && isOff(midnight(now)) && walked < MOST_DAYS) {
      now = midnight(now) + DAY
      walked += 1
    }
    return now
  }
  /** `long` of working time after `start`; days off in between are added on. */
  const later = (start: number, long: number): number => {
    if (!hasExcluded || long === 0) return start + long
    let [now, left] = [open(start), long]
    while (walked < MOST_DAYS) {
      walked += 1
      const night = midnight(now) + DAY
      if (now + left <= night) return now + left
      left -= night - now
      now = open(night)
    }
    return NaN
  }

  const known = new Map<string, number | null>()
  // Two tasks of one name can't be told apart by it.
  tasks.forEach(({ id }, at) => id !== undefined && known.set(id, known.has(id) ? null : at))
  const starts: (number | undefined)[] = tasks.map(() => undefined)
  const ends: (number | undefined)[] = tasks.map(() => undefined)
  /** The times of the tasks named, or undefined while one of them is still open. */
  const all = (ids: readonly string[], times: readonly (number | undefined)[]) => {
    const found = ids.map(id => times[known.get(id) ?? -1])
    return found.every(time => time !== undefined) ? found as number[] : undefined
  }
  // A task may point to one further down, so it goes round until nothing new is found.
  for (let isMoving = true; isMoving;) {
    isMoving = false
    tasks.forEach(({ start, end }, at) => {
      if (starts[at] === undefined) {
        const before = start === null ? (at === 0 ? undefined : ends[at - 1]) : 'after' in start ? all(start.after, ends)?.reduce((a, b) => Math.max(a, b)) : undefined
        starts[at] = start !== null && 'time' in start ? start.time : before === undefined ? undefined : open(before)
        isMoving ||= starts[at] !== undefined
      }
      const from = starts[at]
      if (ends[at] === undefined && from !== undefined) {
        ends[at] = 'time' in end ? end.time : 'length' in end ? later(from, plusLength(from, end.length) - from) : 'until' in end ? all(end.until, starts)?.reduce((a, b) => Math.min(a, b)) : undefined
        isMoving ||= ends[at] !== undefined
      }
    })
  }
  if (walked >= MOST_DAYS) return null
  const spans = tasks.map((_, at) => ({ start: starts[at] ?? NaN, end: ends[at] ?? NaN }))
  // Also false for a time that was never found. Past the year 9999 no calendar here is of use.
  if (!spans.every(({ start, end }) => end >= start && Math.abs(start) < 2.5e14 && Math.abs(end) < 2.5e14)) return null
  // Without a year the end of February may be one day or two away from March.
  const [least, most] = [Math.min(...spans.map(span => span.start)), Math.max(...spans.map(span => span.end))]
  const leap = dayOf(2001, 3, 1)!
  if (format.has.date && !format.has.year && (least < leap && most >= leap || most > dayOf(2002, 1, 1)!)) return null
  return spans
}

// ---- What is written of a date.

/** `seconds` and `ms` for charts that count from nought and have no calendar at all. */
type Scale = 'calendar' | 'undated' | 'yearless' | 'seconds' | 'ms'

const two = (value: number) => String(value).padStart(2, '0')
/** The year 50 as 0050, or it might pass for any number. */
const yearText = (date: Date) => String(date.getUTCFullYear()).padStart(4, '0')
const monthText = (date: Date) => MONTHS[date.getUTCMonth()]!.slice(0, 3)
const dateText = (date: Date) => `${date.getUTCDate()} ${monthText(date)}`

function clockText(date: Date): string {
  const [seconds, rest] = [date.getUTCSeconds(), date.getUTCMilliseconds()]
  const end = rest > 0 ? `:${two(seconds)}.${String(rest).padStart(3, '0')}` : seconds > 0 ? `:${two(seconds)}` : ''
  return `${two(date.getUTCHours())}:${two(date.getUTCMinutes())}${end}`
}

/** A moment in full, or without its year where that is plain from the rest. */
function momentText(time: number, scale: Scale, hasYear: boolean): string {
  if (scale === 'seconds') return `${plainNumber(time / SECOND)} sec`
  if (scale === 'ms') return `${plainNumber(time)} ms`
  const date = new Date(time)
  if (scale === 'undated') return clockText(date) + (time >= dayOf(2001, 1, 1)! + DAY ? ` (day ${Math.floor((time - dayOf(2001, 1, 1)!) / DAY) + 1})` : '')
  const day = `${dateText(date)}${hasYear && scale === 'calendar' ? ` ${yearText(date)}` : ''}`
  return time % DAY === 0 ? day : `${day}, ${clockText(date)}`
}

// ---- The marks along the top.

type Mark = { time: number; text: string }
/** Marks with short names, and over them the longer stretch they are in, such as a month over its days. */
type Axis = { marks: Mark[]; over: Mark[] }

/** Every moment from `from` to `to` at which `next` starts something new. */
function walk(first: number, to: number, next: (time: number) => number): number[] {
  const all: number[] = []
  for (let time = first; time <= to && all.length < 200; time = next(time)) all.push(time)
  return all
}

const yearStart = (year: number) => dayOf(year, 1, 1)!
const monthStart = (time: number, every = 1) => {
  const date = new Date(time)
  return dayOf(date.getUTCFullYear(), Math.floor(date.getUTCMonth() / every) * every + 1, 1)!
}
/** The Monday on or before a day. */
const mondayOf = (time: number) => (Math.floor((Math.floor(time / DAY) + 3) / 7) * 7 - 3) * DAY

function axisOf(from: number, to: number, scale: Scale, width: number, isLate: boolean): Axis | null {
  const at = (time: number) => ((time - from) / (to - from)) * width
  const inside = (times: readonly number[]) => times.filter(time => time >= from && time <= to)
  const [months, years] = [() => walk(monthStart(from), to, time => monthsOn(time, 1)), () => walk(yearStart(new Date(from).getUTCFullYear()), to, time => monthsOn(time, 12))]
  const days = () => walk(midnight(from), to, time => time + DAY)
  type Step = { size: number; times: () => number[]; name: (date: Date) => string; over?: () => number[]; overNames?: ((date: Date) => string)[]; hasYears?: boolean }
  const steps: Step[] = []

  if (scale === 'seconds' || scale === 'ms') {
    const unit = scale === 'seconds' ? SECOND : 1
    for (let power = 1; power <= 1e12; power *= 10) {
      for (const by of [1, 2, 5]) {
        const size = by * power * unit
        steps.push({ size, times: () => walk(Math.ceil(from / size) * size, to, time => time + size), name: date => plainNumber(date.getTime() / unit) })
      }
    }
  } else {
    const dayNames = [(date: Date) => `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]!}`, dateText]
    const hasYears = scale === 'calendar'
    const clock = (date: Date) => clockText(date)
    const hasOver = scale !== 'undated' || isLate
    const sizes = [1, 2, 5, 10, 20, 50, 100, 200, 500, ...[1, 2, 5, 10, 15, 30].map(by => by * SECOND), ...[1, 2, 5, 10, 15, 30].map(by => by * MINUTE), ...[1, 2, 3, 6, 12].map(by => by * HOUR)]
    for (const size of sizes) {
      steps.push({
        size, times: () => walk(Math.ceil(from / size) * size, to, time => time + size), name: clock,
        ...(hasOver ? { over: days, overNames: scale === 'undated' ? [(date: Date) => `Day ${Math.floor((date.getTime() - dayOf(2001, 1, 1)!) / DAY) + 1}`] : dayNames, hasYears } : {}),
      })
    }
    if (scale !== 'undated') {
      const monthNames = [(date: Date) => MONTHS[date.getUTCMonth()]!, monthText]
      const number = (date: Date) => String(date.getUTCDate())
      steps.push({ size: DAY, times: days, name: number, over: months, overNames: monthNames, hasYears })
      // Without a year there are no Mondays to go by.
      if (scale === 'calendar') for (const every of [7, 14]) steps.push({ size: every * DAY, times: () => walk(mondayOf(from + 7 * DAY - 1), to, time => time + every * DAY), name: number, over: months, overNames: monthNames, hasYears })
      else steps.push({ size: 10 * DAY, times: () => months().flatMap(month => [0, 10, 20].map(more => month + more * DAY)).filter(time => time <= to), name: number, over: months, overNames: monthNames, hasYears })
      const yearly = scale === 'calendar' ? { over: years, overNames: [yearText] } : {}
      steps.push({ size: 30 * DAY, times: months, name: monthText, ...yearly })
      if (scale === 'calendar') {
        steps.push({ size: 91 * DAY, times: () => walk(monthStart(from, 3), to, time => monthsOn(time, 3)), name: date => `Q${date.getUTCMonth() / 3 + 1}`, ...yearly })
        steps.push({ size: 182 * DAY, times: () => walk(monthStart(from, 6), to, time => monthsOn(time, 6)), name: monthText, ...yearly })
        for (const by of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]) {
          const first = Math.ceil(new Date(from).getUTCFullYear() / by) * by
          steps.push({ size: by * 365 * DAY, times: () => walk(yearStart(first), to, time => monthsOn(time, by * 12)), name: yearText })
        }
      }
    }
  }

  for (const step of steps) {
    // Far too many of them, seen without making them.
    if ((to - from) / step.size > width / 20) continue
    const marks = inside(step.times()).map(time => ({ time, text: step.name(new Date(time)) }))
    const roomy = marks.every((mark, place) => place === 0 || at(mark.time) - at(marks[place - 1]!.time) >= Math.max(24, wide(marks[place - 1]!.text, 11) + 8))
    if (!roomy) continue
    // The last name may stick out at the end; its line stays, as the ones before tell what it is.
    const shown = marks.map(mark => ({ ...mark, text: at(mark.time) + 5 + wide(mark.text, 11) > width + 8 ? '' : mark.text }))
    let over: Mark[] = []
    if (step.over && step.overNames) {
      const bounds = step.over()
      for (const name of step.overNames) {
        over = []
        let told: string | undefined
        bounds.forEach((start, place) => {
          const time = Math.max(start, from)
          const next = bounds[place + 1]
          const room = (next === undefined ? width + 8 : at(next) - 8) - at(time) - 5
          const [short, year] = [name(new Date(start)), yearText(new Date(start))]
          // The year is said once, and again when another begins.
          const long = step.hasYears && told !== year ? `${short} ${year}` : short
          const text = [long, short].find(one => wide(one, 11, true) <= room)
          if (text === undefined) return
          if (text === long) told = year
          over.push({ time, text })
        })
        // Full names only where all that are seen whole can have one.
        if (over.length >= bounds.length - 1 && (!step.hasYears || over.slice(0, 2).some(mark => /\d{4}$/.test(mark.text)))) break
      }
      // With no year or month to be seen, the numbers under them say too little.
      if (over.length === 0 || step.hasYears && !over.some(mark => /\d{4}$/.test(mark.text))) continue
    }
    if (shown.some(mark => mark.text !== '')) return { marks: shown, over }
  }
  return null
}

// ---- The drawing.

type Row = { at: number; lines: string[]; high: number }

export function drawGantt(pen: Pen, script: Script): Drawn {
  const plan = read(script)
  const spans = plan && spansOf(plan)
  if (!plan || !spans || pen.room < 300) return null
  const { paint } = pen
  const { tasks, sections, excluded, format, zones, isInclusive } = plan
  const width = pen.room

  const isMixed = zones.size > 1
  const latest = Math.max(...spans.map(span => span.end))
  // Small numbers under `X` or `x` count seconds; nobody means New Year's night of 1970.
  const isCount = format.has.stamp && spans.every(span => span.start >= 0) && latest < 1e8 * (format.tokens[0] === 'X' ? SECOND : 1) && tasks.every(task => !('length' in task.end) || task.tags.has('milestone') || task.tags.has('vert'))
  const scale: Scale = isCount ? (format.tokens[0] === 'X' ? 'seconds' : 'ms') : !format.has.date ? 'undated' : !format.has.year ? 'yearless' : 'calendar'

  const isOff = offBy(excluded)
  const hasOff = excluded.weekdays.size + excluded.days.size > 0

  const is = (at: number, tag: string) => tasks[at]!.tags.has(tag)
  /** A milestone stands in the middle of its length, a line across the chart at its start. */
  const pointOf = (at: number) => (is(at, 'milestone') ? (spans[at]!.start + spans[at]!.end) / 2 : spans[at]!.start)
  const isPoint = (at: number) => is(at, 'milestone') || is(at, 'vert')
  const times = spans.flatMap((span, at) => (isPoint(at) ? [pointOf(at)] : [span.start, span.end]))
  let [from, to] = [Math.min(...times), Math.max(...times)]
  if (from === to) [from, to] = [from - (from % DAY === 0 ? DAY : HOUR), to + (from % DAY === 0 ? DAY : HOUR)]
  const isOneYear = new Date(from).getUTCFullYear() === new Date(to).getUTCFullYear()

  const isWritten = (tokens: RegExp) => format.tokens.some(token => tokens.test(token))
  const [hasClock, hasDays, hasMonths] = [isWritten(/^[HhXx]/), isWritten(/^[DXx]/), isWritten(/^[DQMXx]/)]
  /** A moment no finer than the plan gives it: 1918 for a year, and no hour for half a day's milestone. */
  const sayWhen = (time: number, hasYear: boolean, start = time): string => {
    const date = new Date(time)
    if (scale !== 'calendar' || hasDays && hasClock) return momentText(time, scale, hasYear)
    const day = !hasClock && start % DAY === 0 ? midnight(time) : time
    if (day % DAY !== 0 || hasDays || date.getUTCDate() !== 1) return momentText(day, scale, hasYear)
    return hasMonths || date.getUTCMonth() > 0 ? `${monthText(date)} ${yearText(date)}` : yearText(date)
  }
  /** The end of a task: its last day where the plan counts that in, else the moment it is over. */
  const sayEnd = ({ start, end }: Span, hasYear: boolean) => sayWhen(isInclusive && end % DAY === 0 && end - start >= DAY ? end - DAY : end, hasYear)
  const longText = (at: number): string => {
    const { end } = tasks[at]!
    if (isPoint(at)) return sayWhen(pointOf(at), !isOneYear, spans[at]!.start)
    if ('length' in end) return end.length.written
    const { start, end: stop } = spans[at]!
    const long = stop - start
    if (hasOff && long > 0) {
      // Days off don't count here either, or two lengths in one chart would mean two things.
      let worked = 0
      for (let day = midnight(start); day < stop; day += DAY) if (!isOff(day)) worked += Math.min(day + DAY, stop) - Math.max(day, start)
      return worked === 0 ? `${sayWhen(start, false)} – ${sayEnd(spans[at]!, false)}` : worked === long ? between(start, stop, true) : between(0, worked, true, true)
    }
    return scale === 'seconds' ? `${plainNumber(long / SECOND)} sec` : scale === 'ms' ? `${plainNumber(long)} ms` : between(spans[at]!.start, spans[at]!.end, hasDays || hasClock)
  }
  const inRows = tasks.map((_, at) => at).filter(at => !is(at, 'vert'))
  const lines = tasks.map((_, at) => at).filter(at => is(at, 'vert'))
  const longs = tasks.map((_, at) => longText(at))
  const longWidth = Math.max(0, ...inRows.map(at => wide(longs[at]!, 11)))
  const nameWidth = Math.min(Math.max(60, ...inRows.map(at => wide(tasks[at]!.name, 12, true))), width * (width > 520 ? 0.34 : 0.36), Math.max(76, width - longWidth - 58 - 120))
  const left = 12 + nameWidth + 18
  const right = width - 12 - longWidth - 16
  if (right - left < 100) return null
  const across = (time: number) => left + ((time - from) / (to - from)) * (right - left)
  const axis = axisOf(from, to, scale, right - left, latest >= dayOf(2001, 1, 1)! + DAY)
  if (!axis) return null

  const parts: string[] = []
  let top = 0
  let head = ''
  if (axis.over.length > 0) {
    head += axis.over.map(mark => words(across(mark.time) + 5, 8, mark.text, { size: 11, color: paint.text, bold: true })).join('')
    top += 16
  }
  head += axis.marks.map(mark => (mark.text === '' ? '' : words(across(mark.time) + 5, top + 8, mark.text, { size: 11, color: paint.quiet }))).join('')
    + (scale === 'seconds' || scale === 'ms' ? words(left - 12, top + 8, scale === 'seconds' ? 'sec' : 'ms', { size: 11, color: paint.quiet, at: 'end' }) : '')
    + axis.marks.map(mark => path(`M${n(across(mark.time))} ${n(top + 2)}V${n(top + 14)}`, outline(paint.border, 1))).join('')
  parts.push(head)
  top += 20

  // Names of the lines across, from the right on: each on the nearest level where it touches no name or line there before, above or below them.
  type Flag = { at: number; x: number; start: number; long: number; text: string; up: number }
  const flags: Flag[] = []
  for (const at of [...lines].sort((a, b) => pointOf(b) - pointOf(a))) {
    const x = across(pointOf(at))
    /** The name and date in so much room; the date is never cut. Of a name there have to be a few letters. */
    const label = (room: number) => {
      const date = ` · ${longs[at]!}`
      const left = room - 12 - wide(date, 11, true)
      const name = tasks[at]!.name
      const text = `${wide(name, 11, true) <= left ? name : left < 40 ? '' : cut(name, left, 11, true)}${date}`
      return { text, long: wide(text, 11, true) + 12, isWhole: left >= Math.min(40, wide(name, 11, true)) }
    }
    const isIn = (line: number, start: number, size: number) => line > start + 1 && line < start + size - 1
    // To the right of its line, to the left, then shorter: only as far as the next line, or as the edge.
    const next = Math.min(width, ...flags.filter(other => other.x > x + 1).map(other => other.x))
    const full = label(width)
    const places = [{ ...full, start: x }, { ...full, start: x - full.long }, { ...full, start: x - full.long / 2 }, { ...label(width - x), start: x }, { ...label(next - x), start: x }, { ...label(x), start: x - label(x).long }]
      .filter(({ start, long, isWhole }) => isWhole && start >= 0 && start + long <= width)
    let found: Flag | undefined
    for (let step = 0; step <= flags.length * 2 && !found; step += 1) {
      const up = step % 2 === 0 ? -step / 2 : (step + 1) / 2
      const place = places.find(({ start, long }) => flags.every(other =>
        other.up === up ? start + long + 4 <= other.start || other.start + other.long + 4 <= start
          : up > other.up ? !isIn(x, other.start, other.long) : !isIn(other.x, start, long)))
      if (place) found = { at, x, start: place.start, long: place.long, text: place.text, up }
    }
    if (!found) return null
    flags.push(found)
  }
  const highest = Math.max(...flags.map(flag => flag.up))
  const levels = flags.length === 0 ? 0 : highest - Math.min(...flags.map(flag => flag.up)) + 1
  const flagTop = top
  top += levels * 21
  const linesFrom = top

  const rows: Row[] = inRows.map(at => {
    const name = wrap(tasks[at]!.name, nameWidth, 12, 3, true)
    return { at, lines: name, high: 26 + (name.length - 1) * 15.6 }
  })
  const ground = paint.sunk
  const offColor = wash(paint, paint.quiet, 0.12)
  const dayWidth = (DAY / (to - from)) * (right - left)
  const offs: [number, number][] = []
  if (hasOff && dayWidth >= 1.5) {
    for (let day = midnight(from); day < to; day += DAY) {
      if (!isOff(day)) continue
      const last = offs.at(-1)
      if (last && last[1] === day) last[1] = day + DAY
      else offs.push([day, day + DAY])
    }
  }

  const hue = (at: number) => (is(at, 'crit') ? paint.error : paint.accent)
  const soft = (at: number) => wash(paint, hue(at), 0.24)
  const faint = (at: number) => wash(paint, is(at, 'crit') ? paint.error : paint.quiet, 0.26)
  const tick = (x: number, y: number, color: string) => path(`M${n(x - 4)} ${n(y)}l2.8 3l5 -6`, outline(color, 1.8))
  const diamond = (x: number, y: number, size: number, look: string) => path(`M${n(x)} ${n(y - size)}L${n(x + size)} ${n(y)}L${n(x)} ${n(y + size)}L${n(x - size)} ${n(y)}Z`, `${look} stroke-linejoin="round"`)
  const barLook = (at: number) => (is(at, 'done') ? `fill="${faint(at)}"` : is(at, 'active') ? `fill="${hue(at)}"` : `fill="${soft(at)}" stroke="${hue(at)}" stroke-width="1.2"`)

  const drawRow = ({ at, lines: name, high }: Row, y: number): string => {
    const middle = y + high / 2
    const isDone = is(at, 'done')
    const text = stack(12, middle, name, { color: isDone ? paint.quiet : is(at, 'crit') ? inkFor(paint.error, ground) : paint.text, bold: true })
      + words(width - 12, middle, longs[at]!, { size: 11, color: paint.quiet, at: 'end' })
    if (is(at, 'milestone')) {
      const x = across(pointOf(at))
      return text + diamond(x, middle, 7, isDone ? `fill="${ground}" stroke="${is(at, 'crit') ? paint.error : paint.quiet}" stroke-width="1.6"` : `fill="${hue(at)}" stroke="${hue(at)}" stroke-width="1"`) + (isDone ? path(`M${n(x - 2.6)} ${n(middle)}l1.9 2l3.3 -4`, outline(is(at, 'crit') ? paint.error : paint.quiet, 1.4)) : '')
    }
    const { start, end } = spans[at]!
    // Even the shortest can be seen, and stays inside.
    const long = Math.max(3, across(end) - across(start))
    const x = Math.min(across(start), right - long + 3)
    const bar = box(x, middle - 7, long, 14, 4, barLook(at))
    const mark = !isDone ? '' : tick(long >= 18 ? x + 9 : x + long + 8, middle, is(at, 'crit') ? paint.error : paint.quiet)
    return text + bar + mark
  }

  const blocks: string[] = []
  const names = sections.length === 0 || inRows.some(at => tasks[at]!.section < 0) ? [-1, ...sections.keys()] : [...sections.keys()]
  const linesAcross = (y: number, high: number) => flags.map(({ at, x }) => path(`M${n(x)} ${n(y)}V${n(y + high)}`, outline(hue(at), 1.6))).join('')
  let y = linesFrom + (levels > 0 ? 3 : 0)
  names.forEach((section, place) => {
    const own = rows.filter(row => tasks[row.at]!.section === section)
    let block = ''
    if (section >= 0) {
      const title = wrap(sections[section]!, width - 24, 12, 2, true)
      const gap = place > 0 ? 8 : 0
      const high = title.length * 15.6 + 7
      // The lines stay clear of the words.
      const end = 12 + Math.max(...title.map(line => wide(line, 12, true)))
      block += flags.filter(flag => flag.x > end + 4).map(flag => path(`M${n(flag.x)} ${n(y)}V${n(y + gap + high)}`, outline(hue(flag.at), 1.6))).join('')
      block += stack(12, y + gap + (high - 5) / 2, title, { color: inkFor(paint.accent, paint.card), bold: true })
      y += gap + high
    }
    if (own.length > 0) {
      const high = own.reduce((sum, row) => sum + row.high, 0) + 8
      block += box(0, y, width, high, 8, `fill="${ground}"`)
        + offs.map(([start, end]) => {
          const [a, b] = [Math.max(across(start), left - 8), Math.min(across(end), right + 8)]
          return box(a, y, b - a, high, 0, `fill="${offColor}"`)
        }).join('')
        + axis.marks.map(mark => path(`M${n(across(mark.time))} ${n(y)}V${n(y + high)}`, outline(paint.border, 1))).join('') + linesAcross(y, high)
      let rowTop = y + 4
      const drawn = own.map(row => {
        const one = drawRow(row, rowTop)
        rowTop += row.high
        return one
      })
      blocks.push(block, ...drawn)
      y += high
    } else blocks.push(block)
  })
  if (lines.length > 0 && inRows.length === 0) {
    blocks.push(linesAcross(y, 26))
    y += 26
  }
  parts.push(flags.map(({ at, start, long, text, up }) => {
    const y = flagTop + (highest - up) * 21
    const color = hue(at)
    const label = box(start, y, long, 18, 5, `fill="${wash(paint, color)}"`) + words(start + 6, y + 9, text, { size: 11, color: inkFor(color, wash(paint, color)), bold: true })
    return label
  }).join('') + flags.map(({ at, x, up }) => path(`M${n(x)} ${n(flagTop + (highest - up) * 21 + 18)}V${n(linesFrom + 3)}`, outline(hue(at), 1.6))).join(''))
  parts.push(...blocks)

  // The key: only what is in the picture, and only when there is something to tell apart.
  const bars = inRows.filter(at => !is(at, 'milestone'))
  const swatch = (look: string) => (x: number, middle: number) => box(x, middle - 5, 14, 10, 3, look)
  const key: { text: string; mark?: (x: number, middle: number) => string }[] = []
  const hasActive = bars.some(at => is(at, 'active') && !is(at, 'done'))
  const hasDone = inRows.some(at => is(at, 'done'))
  const hasCrit = tasks.some((_, at) => is(at, 'crit'))
  if (hasActive) key.push({ text: 'Under way', mark: swatch(`fill="${paint.accent}"`) })
  if (hasDone) key.push({ text: 'Done', mark: (x, middle) => swatch(`fill="${wash(paint, paint.quiet, 0.26)}"`)(x, middle) + tick(x + 6.5, middle, paint.quiet) })
  if ((hasActive || hasDone) && bars.some(at => !is(at, 'active') && !is(at, 'done'))) key.push({ text: 'To come', mark: swatch(`fill="${wash(paint, paint.accent, 0.24)}" stroke="${paint.accent}" stroke-width="1.2"`) })
  if (hasCrit) key.push({ text: 'Critical', mark: swatch(bars.some(at => is(at, 'crit') && !is(at, 'active')) && !bars.some(at => is(at, 'crit') && is(at, 'active')) ? `fill="${wash(paint, paint.error, 0.24)}" stroke="${paint.error}" stroke-width="1.2"` : `fill="${paint.error}"`) })
  const freeDays = excluded.words.filter((word, at) => excluded.words.indexOf(word) === at).map(word => (word === 'weekends' ? word : `${word[0]!.toUpperCase()}${word.slice(1)}s`))
  const dates = [...excluded.days].sort((a, b) => a - b)
  const free = (most: number) => [...freeDays, ...(dates.length > most ? [plural(dates.length, 'date')] : dates.map(day => momentText(day, scale, !isOneYear)))].join(', ')
  if (hasOff) key.push({ text: `Not counted: ${free(3)}`, ...(offs.length > 0 ? { mark: swatch(`fill="${offColor}"`) } : {}) })
  if (isMixed) key.push({ text: 'Times in UTC' })
  if (key.length > 0) {
    y += 16
    let x = 12
    let drawn = ''
    for (const { text, mark } of key) {
      const inset = mark ? 20 : 0
      const lines = wrap(text, width - 24 - inset, 11, 3)
      const long = inset + Math.max(...lines.map(line => wide(line, 11)))
      if (x > 12 && x + long > width - 12) {
        x = 12
        y += 20
      }
      drawn += (mark?.(x, y) ?? '') + stack(x + inset, y + (lines.length - 1) * 7.2, lines, { size: 11, color: paint.quiet })
      y += (lines.length - 1) * 14.3
      x += long + 18
    }
    parts.push(drawn)
    y += 10
  }
  if (y > 2000) return null

  const told = tasks.map((task, at) => {
    const tags = [['done', 'done'], ['active', 'under way'], ['crit', 'critical'], ['milestone', 'milestone'], ['vert', 'marker']].flatMap(([tag, said]) => (task.tags.has(tag!) ? [said!] : []))
    const when = isPoint(at) ? `at ${sayWhen(pointOf(at), true, spans[at]!.start)}` : `${sayWhen(spans[at]!.start, true)} to ${sayEnd(spans[at]!, true)}, ${longs[at]!}`
    const isNew = task.section >= 0 && task.section !== tasks[at - 1]?.section
    return `${isNew ? `${sections[task.section]!}: ` : ''}${[task.name, ...tags, when].join(', ')}`
  })
  const bare = sections.filter((_, at) => !tasks.some(task => task.section === at)).map(name => `${name}: no tasks`)
  const points = inRows.length - bars.length
  const count = [...(bars.length > 0 ? [plural(bars.length, 'task')] : []), ...(points > 0 ? [plural(points, 'milestone')] : []), ...(lines.length > 0 ? [plural(lines.length, 'marker')] : [])].join(', ')
  return { body: parts.map((one, at) => part(at, parts.length, one)).join(''), width, height: y, count, say: `${[...told, ...bare].join('. ')}.${hasOff ? ` Not counted: ${free(Infinity)}.` : ''}` }
}

// Finds what else in a reply gets a card: charts, maths, alerts and lists of tasks. `reply.ts` asks here first at each line.
import { isPlain } from './marks'
import { displayed } from './maths/display'

export type Alert = 'note' | 'tip' | 'important' | 'warning' | 'caution'
export type ChartPart = { kind: 'chart'; source: string }
export type MathsPart = { kind: 'maths'; source: string }
export type AlertPart = { kind: 'alert'; tone: Alert; title?: string; text: string; source: string; written?: string }
export type Task = { text: string; isDone: boolean; deep: number }
export type TasksPart = { kind: 'tasks'; tasks: Task[]; source: string; written?: string }
export type Extra = ChartPart | MathsPart | AlertPart | TasksPart
export type Wants = { charts: boolean; maths: boolean; alerts: boolean; tasks: boolean }

const ALERT = /^ {0,3}>\s*\[!(note|tip|important|warning|caution)\]\s*(.*)$/i
const POINT = /^(\s*)(?:[-*+]|\d{1,9}[.)])(?:\s+(.*))?$/
/** The box a task begins with, empty or ticked. */
const TICK = /^\[(?:( )|[xX])\]\s+(?=\S)/
/** What ends a list when it stands at the edge: a heading, a line, a quote, a table, a formula, a tag. */
const EDGE = /^(?:#{1,6}\s|[-*_]{3,}\s*$|>|\||\$\$|\\\[|<|`{3,}|~{3,})/

/** Lines that belong together, up to but not including `end`. With no part they stay among the words, as one piece. `rest`: words behind it on its last line. */
type Found = { part?: Extra; end: number; rest?: string }

const MOST_TASKS = 200

/** How many points of a list one stands inside, going by where each of those above it begins. */
function depths() {
  let around: number[] = []
  return (line: string) => {
    const from = /^\s*/.exec(line)![0].replace(/\t/g, '    ').length
    around = [...around.filter(one => one < from), from]
    return around.length - 1
  }
}

/**
 * The list that starts at `at`, if there is a task in it. It gets a card when each of its points is a task made of plain
 * words. Any other such list is the app's as a whole, since half a list with its own count would mislead.
 */
function tasksAt(lines: readonly string[], at: number): Found | undefined {
  if (!/^ ?\S/.test(lines[at]!) || !POINT.test(lines[at]!)) return undefined
  // Further down in a list whose start was passed over.
  if (at > 0 && lines[at - 1]!.trim() !== '' && (POINT.test(lines[at - 1]!) || /^\s/.test(lines[at - 1]!))) return undefined
  const tasks: Task[] = []
  const deepOf = depths()
  let [isOurs, hasTask, end] = [true, false, at]
  for (let next = at; next < lines.length; next += 1) {
    const line = lines[next]!
    if (line.trim() === '') continue
    const isAfterGap = lines[next - 1]?.trim() === '' && next > at
    const point = POINT.exec(line)
    const tick = TICK.exec(point?.[2] ?? '')
    if (tick && !/^\s*\d/.test(line)) {
      hasTask = true
      tasks.push({ text: point![2]!.slice(tick[0].length), isDone: tick[1] === undefined, deep: deepOf(line) })
    } else if (next === lines.length - 1 && isAfterGap && /^\s*[-*+]\s*$/.test(line)) {
      // After a gap this may just as well be the start of bold words or of a line.
      break
    } else if (next === lines.length - 1 && tasks.length > 0 && /^\s*[-*+](?:\s+(?:\[[ xX]?\]?\s*)?)?$/.test(line)) {
      // The reply may still be coming in, with a point only just begun.
      tasks.push({ text: line.replace(/^\s*[-*+]\s*(?:\[ ?\]?)?/, '').trim(), isDone: false, deep: deepOf(line) })
    } else if (point) isOurs = false
    else if (/^\s/.test(line) || (!isAfterGap && !EDGE.test(line))) {
      // More of the point above. After a gap, or with a block in it, it is more than a line of words.
      const last = tasks.at(-1)
      if (isAfterGap || !last || EDGE.test(line.trim())) isOurs = false
      else last.text += ` ${line.trim()}`
      const fence = /^\s*(`{3,}|~{3,})/.exec(line)?.[1]
      if (fence !== undefined) {
        const close = lines.findIndex((other, place) => place > next && other.trim().startsWith(fence))
        next = close === -1 ? lines.length - 1 : close
      }
    } else break
    end = next + 1
  }
  if (!hasTask) return undefined
  if (!isOurs || tasks.length > MOST_TASKS || !tasks.every(task => isPlain(task.text))) return { end }
  return { part: { kind: 'tasks', tasks, source: lines.slice(at, end).join('\n') }, end }
}

/** What starts at line `at`, and the line after its end. */
export function extraAt(lines: readonly string[], at: number, wants: Wants): Found | undefined {
  const line = lines[at]!
  const fence = /^ {0,3}(`{3,}|~{3,})\s*(mermaid|math)\s*$/i.exec(line)
  if (fence) {
    const isChart = fence[2]!.toLowerCase() === 'mermaid'
    if (!(isChart ? wants.charts : wants.maths)) return undefined
    const close = new RegExp(`^ {0,3}${fence[1]![0]}{${fence[1]!.length},}\\s*$`)
    const end = lines.findIndex((other, index) => index > at && close.test(other))
    const source = lines.slice(at + 1, end).join('\n')
    if (end === -1 || source.trim() === '') return undefined
    return { part: { kind: isChart ? 'chart' : 'maths', source }, end: end + 1 }
  }
  if (wants.maths) {
    const formula = displayed(lines, at)
    if (formula) return { part: { kind: 'maths', source: formula.source }, end: formula.end, ...(formula.rest === '' ? {} : { rest: formula.rest }) }
  }
  if (wants.alerts) {
    const alert = ALERT.exec(line)
    if (alert) {
      let end = at + 1
      while (end < lines.length && /^ {0,3}>/.test(lines[end]!)) end += 1
      const text = lines.slice(at + 1, end).map(one => one.replace(/^ {0,3}>\s?/, '')).join('\n').trim()
      const title = alert[2]!.trim()
      if (!isPlain(title)) return { end }
      return { part: { kind: 'alert', tone: alert[1]!.toLowerCase() as Alert, text, source: lines.slice(at, end).join('\n'), ...(title === '' ? {} : { title }) }, end }
    }
  }
  if (wants.tasks) return tasksAt(lines, at)
  return undefined
}

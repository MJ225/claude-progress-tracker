// How a table is laid out: which columns hold numbers, how wide each is, and which noughts are good news.
import { wordsOf } from './reply'
import type { Align, TablePart } from './reply'

/** `least`: the letters of its longest word, which should not be cut. */
export type Column = { align: 'left' | 'right' | 'center'; width: number; least: number; wantsZero: boolean }

const NUMBER = /^[~≈<>≤≥+\-−±]*\s*[$€£₹¥]?\s*[+\-−]?\d[\d,. ]*\s*(%|[x×]|pts?|[a-zA-Zµ]{1,3})?$/
/** Letters' worth of space at a cell's two sides. */
const SIDES = 3
const EMPTY = /^(|[-–—]|n\/a)$/i
const BAD_NEWS = /\b(fail(s|ed|ures?|ing)?|errors?|issues?|bugs?|problems?|defects?|crash(es)?|blockers?|missing|broken|violations?)\b/i

export const isNumber = (cell: string) => NUMBER.test(wordsOf(cell).trim())

const sideOf = (asked: Align, cells: readonly string[]): Column['align'] => {
  const filled = cells.filter(cell => !EMPTY.test(wordsOf(cell).trim()))
  if (filled.length > 0 && filled.every(isNumber)) return 'right'
  return asked ?? 'left'
}

/** Widths are shares of the reply's width that add up to 100, so a table is never wider than the reply. */
export function columnsOf(table: TablePart): Column[] {
  const sizes = table.head.map((title, at) => {
    const texts = [title, ...table.rows.map(row => row[at] ?? '')].map(wordsOf)
    const longest = Math.max(...texts.map(text => text.length))
    const word = Math.max(...texts.flatMap(text => text.split(/\s+/)).map(text => text.length))
    // Room for the longest word first, then for the text, up to a point.
    return { least: Math.min(word, 24), weight: Math.max(4, Math.min(word, 24), Math.min(longest, 44)) + SIDES }
  })
  const weights = sizes.map(size => size.weight)
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  // The app takes whole percentages only. What rounding down leaves over goes to the widest columns.
  const shares = weights.map(weight => Math.floor((weight / total) * 100))
  const rest = 100 - shares.reduce((sum, share) => sum + share, 0)
  const widest = weights.map((weight, at) => ({ weight, at })).sort((one, other) => other.weight - one.weight).slice(0, rest)
  for (const { at } of widest) shares[at]! += 1
  return table.head.map((title, at) => ({
    align: sideOf(table.align[at] ?? null, table.rows.map(row => row[at] ?? '')),
    width: shares[at]!,
    least: sizes[at]!.least,
    wantsZero: BAD_NEWS.test(wordsOf(title)),
  }))
}

/** Many columns, or too little room for the longest words with wide sides. */
export const isTight = (columns: readonly Column[], room: number | undefined) =>
  columns.length >= 6 || (room !== undefined && columns.reduce((sum, column) => sum + column.least + SIDES, 0) > room)

export const isGoodZero = (column: Column, cell: string) => column.wantsZero && /^0(\.0+)?\s*%?$/.test(wordsOf(cell).trim())

/** The table as plain text, its columns lined up with spaces. */
export function tableText(table: TablePart): string {
  const rows = [table.head, ...table.rows].map(row => row.map(cell => wordsOf(cell).replace(/\n/g, ' ')))
  const columns = columnsOf(table)
  const widths = table.head.map((_, at) => Math.max(...rows.map(row => [...(row[at] ?? '')].length)))
  const pad = (cell: string, at: number) => {
    const space = ' '.repeat(widths[at]! - [...cell].length)
    return columns[at]!.align === 'right' ? space + cell : cell + space
  }
  return rows.map(row => row.map(pad).join('  ').trimEnd()).join('\n')
}

/** A name as two places may write it. */
export const nameKey = (name: string) => name.replace(/\s+/g, ' ').trim().toLowerCase()

const AMOUNT = /^[~≈]?\s*([$€£₹¥]?)\s*(\d{1,3}(?:[, ]\d{3})+|\d+)(\.\d+)?\s*([a-zA-Zµ%×]{0,3})$/
const SIZES: Record<string, number> = { k: 1e3, K: 1e3, M: 1e6, B: 1e9, bn: 1e9 }
/** Numbers that say which one, not how much. */
const NAMES_ONE = /^(#|no\.?|nr\.?|id|rank|place|step|line|year|month|week|day|date|version|v|port|code|zip|age)$|(^|\s)(#|id|rank|position|code|number|year|version)$/i

/** What the cells of a column amount to, or null where they are not all amounts of one kind. An empty cell is undefined. */
export function amountsOf(table: TablePart, at: number): (number | undefined)[] | null {
  if (NAMES_ONE.test(wordsOf(table.head[at] ?? '').trim())) return null
  const units = new Set<string>()
  const amounts: (number | undefined)[] = []
  const decimals = new Set<number>()
  for (const row of table.rows) {
    const cell = wordsOf(row[at] ?? '').trim()
    if (EMPTY.test(cell)) {
      amounts.push(undefined)
      continue
    }
    const [, money = '', whole = '', rest = '', end = ''] = AMOUNT.exec(cell) ?? []
    if (whole === '') return null
    decimals.add(rest.length)
    const size = SIZES[end]
    units.add(money + (size === undefined ? end : ''))
    amounts.push(Number(whole.replace(/[, ]/g, '') + rest) * (size ?? 1))
  }
  // Three digits after a dot in some cells only: that dot may well stand for thousands.
  if (decimals.has(4) && decimals.size > 1) return null
  const known = amounts.filter(amount => amount !== undefined)
  const isYears = known.every(amount => Number.isInteger(amount) && amount >= 1900 && amount <= 2100)
  return units.size === 1 && !isYears && new Set(known).size > 1 ? amounts : null
}

/** Things of which more is worse, or where nobody can say. */
const UNSURE = /\b(costs?|prices?|spend(ing)?|spent|time|latency|churn|refund(s|ed)?|return(s|ed)?|debt|loss(es)?|bounces?|size|weight|age|wait(ing)?|delays?|duration|load(ing)?|memory|cp[acimv]|cac|expenses?|fees?|tax(es)?|complaints?|tickets?|drop-?offs?|uninstalls?|cancel(s|led|lations?)?|unsubscribe[sd]?|abandon(ed|ment)?|attrition|rank|position|risks?|incidents?|downtime)\b/i
/** Things of which more is good, whoever asks. */
const MORE_IS_GOOD = /\b(revenue|sales|orders|profits?|margins?|income|earnings|users|customers|subscribers|sign-?ups|conversions?|retention|downloads|installs|visits|visitors|traffic|uptime|accuracy|coverage)\b/i
/** Things of which less is good. */
const LESS_IS_GOOD = /\b(latency|churn(ed)?|downtime|refund(s|ed)?|cancel(s|led|lations?)|uninstalls?|complaints?|incidents?|drop-?offs?|bounce rate|(load(ing)?|response|build|wait(ing)?|render(ing)?) time)\b/i
/** Of these too, but one written with a minus may just be money that went out. */
const MONEY_OUT = /\b(costs?|expenses?)\b/i
const IS_CHANGE = /[Δ∆±]|\b(changes?|delta|diff(erence)?|vs|versus|trend)\b/i
/** Words that leave the meaning of the others as it is: how it is counted, over what time, in which unit. */
const NEUTRAL = /[Δ∆±]|\b(changes?|changed|delta|diff(erence)?|vs|versus|trend|growth|rates?|totals?|overall|average|avg|mean|median|count|net|gross|new|active|in|of|the|this|last|previous|prior|days?|daily|today|yesterday|weeks?|weekly|months?|monthly|quarters?|quarterly|years?|yearly|annual|[dwmqy]o[dwmqy]|[wmqy]td|q[1-4]|(19|20)\d\d|p\d\d|ms|secs?|seconds?|mins?|minutes?|usd|eur|gbp|inr)\b/gi
/** Whether each word of a name is one known here. A word that isn't may turn the others round, as in "revenue at risk". */
const isAllKnown = (name: string) =>
  !/[^\s\-–—()[\],.:%#$€£₹¥]/.test([LESS_IS_GOOD, MORE_IS_GOOD, BAD_NEWS, MONEY_OUT, NEUTRAL].reduce((rest, known) => rest.replace(new RegExp(known.source, 'gi'), ' '), name))

/**
 * Whether a number is good news or bad. Only the name of its column can say so, and only where each of its words is
 * known and it names a thing of which everybody wants more, or less. A plus or a minus alone says nothing. `about` is what the row is about.
 */
export function moodOf(title: string, column: Column, cell: string, about = ''): 'good' | 'wrong' | undefined {
  const [words, name, row] = [wordsOf(cell).trim(), wordsOf(title), wordsOf(about)]
  if (!isNumber(cell) || !isAllKnown(name)) return undefined
  const isLess = (text: string) => BAD_NEWS.test(text) || LESS_IS_GOOD.test(text) || MONEY_OUT.test(text)
  const [wantsMore, wantsLess] = [MORE_IS_GOOD.test(name), isLess(name)]
  if (wantsMore === wantsLess) return undefined
  const isNone = !/[1-9]/.test(words)
  const sign = /^[~≈]?\s*[$€£₹¥]?\s*([+−-])/.exec(words)?.[1]
  // A count of errors needs no sign: none is good, any other is not.
  if (sign === undefined) return !column.wantsZero ? undefined : isGoodZero(column, cell) ? 'good' : isNone || /^[<>≤≥±]/.test(words) ? undefined : 'wrong'
  if (isNone || UNSURE.test(row) || (wantsMore ? isLess(row) : MORE_IS_GOOD.test(row))) return undefined
  if (MONEY_OUT.test(name) && !IS_CHANGE.test(name) && !words.endsWith('%')) return undefined
  return (sign === '+') === wantsMore ? 'good' : 'wrong'
}

/** Letters a bar beside a number needs at the least. */
const BAR = 4
/** With more cells than this a table goes without bars, dots and tints, which would be a lot to draw. */
const MOST_CELLS = 400

export type Extras = {
  /** The column with a bar in each cell, how long each is in percent, and the letters its numbers take. */
  bar?: { at: number; shares: (number | undefined)[]; letters: number }
  /** For the first two columns of amounts, how far each cell is from the least to the most. */
  heat: ReadonlyMap<number, { place: 0 | 1; depth: (number | undefined)[] }>
}

export function extrasOf(table: TablePart, columns: readonly Column[], room: number, hasHeat: boolean): Extras {
  const heat = new Map<number, { place: 0 | 1; depth: (number | undefined)[] }>()
  if (table.rows.length * columns.length > MOST_CELLS) return { heat }
  const found = columns.flatMap((column, at) => {
    const amounts = at === 0 || column.align !== 'right' ? null : amountsOf(table, at)
    return amounts ? [{ at, amounts }] : []
  })
  if (hasHeat) found.slice(0, 2).forEach(({ at, amounts }, place) => {
    const known = amounts.filter(amount => amount !== undefined)
    const [least, most] = [Math.min(...known), Math.max(...known)]
    heat.set(at, { place: place as 0 | 1, depth: amounts.map(amount => (amount === undefined ? undefined : (amount - least) / (most - least))) })
  })
  const isTightTable = isTight(columns, room)
  for (const { at, amounts } of found) {
    if (isTightTable || heat.has(at) || columns[at]!.wantsZero || UNSURE.test(wordsOf(table.head[at]!))) continue
    const letters = Math.max(...table.rows.map(row => wordsOf(row[at] ?? '').trim().length))
    if ((columns[at]!.width / 100) * room - SIDES - letters * 1.15 - 2 < BAR) continue
    const most = Math.max(...amounts.map(amount => amount ?? 0))
    return { heat, bar: { at, letters, shares: amounts.map(amount => (amount === undefined ? undefined : Math.max(amount > 0 ? 2 : 0, Math.round((amount / most) * 100)))) } }
  }
  return { heat }
}

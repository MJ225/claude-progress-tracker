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

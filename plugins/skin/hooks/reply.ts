// A reply cut into its parts: words, tables and code. Only what we draw ourselves is cut out; the rest stays the app's.
import { extraAt } from './extras'
import { isDrawable, isDrawableSoFar, outsideCode } from './marks'
import type { Extra, Wants } from './extras'

export type Align = 'left' | 'right' | 'center' | null
export type TablePart = { kind: 'table'; head: string[]; rows: string[][]; align: Align[]; source: string; written?: string }
export type CodePart = { kind: 'code'; language: string; source: string }
export type Part = { kind: 'words'; text: string } | TablePart | CodePart | Extra

/** Lines that belong together, up to but not including `end`. With no part, they stay among the words around them. */
type Piece = { end: number; part?: Part; rest?: string }

/** What stands before the text of a line in a quote or a list. */
const LEAD = /^(?:\s*(?:>|[-*+]\s|\d{1,9}[.)]\s))*\s*/
const leadOf = (line: string) => LEAD.exec(line)![0]

/** Languages the app does more with than show them: commands it can run for you, and what it turns into a picture. */
const RUNS = '(?:ba|fi|z)?sh|shell(?:script|-session)?|terminal|console'
const PICTURES = 'chart|mermaid|math|(?:ka|la)?tex'
const APP_LANGUAGE = `[{.\\s]*(?:${RUNS}|${PICTURES})(?![\\w-])`
const isAppLanguage = (language: string) => new RegExp(`^${APP_LANGUAGE}`, 'i').test(language)

/** Code between two fences. In a list or a quote it is the app's, but its end counts, or what follows would be taken for code. */
function fencedAt(lines: readonly string[], at: number): Piece | undefined {
  const lead = leadOf(lines[at]!)
  const [, fence, language = '', more = ''] = /^(`{3,}|~{3,})\s*([^\s`]*)(?![^\s`])([^`]*)$/.exec(lines[at]!.slice(lead.length)) ?? []
  if (fence === undefined) return undefined
  const isInside = !/^ {0,3}$/.test(lead)
  const closes = (line: string) => {
    const [, before = '', marks = ''] = /^([\s>]*)([`~]+)\s*$/.exec(line) ?? []
    return marks.length >= fence.length && marks === fence[0]!.repeat(marks.length) && (isInside || /^ {0,3}$/.test(before))
  }
  let last = at + 1
  while (last < lines.length && !closes(lines[last]!)) last += 1
  if (last === lines.length) return { end: last }
  // Our card has no place for words after the language.
  const isOurs = lead === '' && more.trim() === '' && last > at + 1 && !isAppLanguage(language)
  return { end: last + 1, ...(isOurs ? { part: { kind: 'code', language: language.toLowerCase(), source: lines.slice(at + 1, last).join('\n') } } : {}) }
}

/** A formula over several lines, which is the app's, whatever it looks like inside. */
function formulaAt(lines: readonly string[], at: number): Piece | undefined {
  if (lines[at]!.trim() !== '$$') return undefined
  const rest = lines.slice(at + 1).findIndex(line => line.trim() === '$$')
  return { end: rest === -1 ? lines.length : at + rest + 2 }
}

/** A line read as a row: its cells, whether any bar divides them, and whether a bar closes the last one. */
type Row = { cells: string[]; hasBars: boolean; isClosed: boolean }

// The bits a row is made of: a letter with a backslash before it, finished code, plain letters, one mark.
const BITS = /\\.|(?<!`)(`+)(?!`).*?(?<!`)\1(?!`)|[^\\|`]+|[\\|`]/g
const BITS_ONLY = /\\.|[^\\|]+|[\\|]/g
// The same with code that is still being typed, which goes on to the end of the line.
const BITS_TYPED = /\\.|(?<!`)(`+)(?!`).*?(?<!`)\1(?!`)|`[^]*$|[^\\|`]+|[\\|]/g

/** Reads a row from left to right, by its bits. A bar that is one of them divides two cells, and one within another bit is a letter. */
function rowOf(line: string, bits: RegExp): Row {
  const row: Row = { cells: [], hasBars: false, isClosed: false }
  let cell = ''
  for (const { 0: bit, index } of line.trim().matchAll(bits)) {
    row.isClosed = bit === '|'
    if (bit !== '|') cell += bit.replaceAll('\\|', '|')
    else {
      row.hasBars = true
      // One at the very start only opens the first cell.
      if (index > 0) row.cells.push(cell.trim())
      cell = ''
    }
  }
  if (!row.isClosed) row.cells.push(cell.trim())
  return row
}

/** The line under a table's headings, each cell of it with its dashes squeezed into one. */
const SIDES = new Map<string, Align>([['-', null], [':-', 'left'], ['-:', 'right'], [':-:', 'center']])

function sidesOf(line: string): Align[] | undefined {
  const { cells, hasBars } = rowOf(line, BITS_ONLY)
  const marks = cells.map(cell => cell.replace(/-+/, '-'))
  // With no bar in it, dashes under words make a heading.
  return hasBars && marks.length > 0 && marks.every(mark => SIDES.has(mark)) ? marks.map(mark => SIDES.get(mark)!) : undefined
}

// A list, a quote, a heading, a line, a fence or a tag of HTML ends a table.
const NEXT_BLOCK = /^\s{0,3}(```|~~~|#{1,6}(\s|$)|>|([-*_])\s*(\3\s*){2,}$|[-*+]\s|\d{1,9}[.)]\s|<[a-z!/?])/i

/** Whether a text ends within code in a row of a table. While Claude writes, the rest may still come; afterwards it won't. */
export const endsInCode = (text: string) => {
  const last = text.slice(text.lastIndexOf('\n') + 1)
  return last.includes('|') && outsideCode(last).includes('`')
}

function tableAt(lines: readonly string[], at: number, isWhole = false): Piece | undefined {
  const align = at + 1 < lines.length && lines[at + 1]!.includes('-') && !/^\s/.test(lines[at]!) ? sidesOf(lines[at + 1]!) : undefined
  if (!align) return undefined
  // A bar inside code is most likely part of the code. Where that leaves too few cells, it did divide two.
  const fitted = (line: string) => {
    const [whole, split] = [rowOf(line, BITS), rowOf(line, BITS_ONLY)]
    return whole.cells.length < align.length && split.cells.length === align.length ? split : whole
  }
  const top = fitted(lines[at]!)
  if (!top.hasBars || top.cells.length !== align.length) return undefined
  let end = at + 2
  while (end < lines.length && lines[end]!.trim() !== '' && !NEXT_BLOCK.test(lines[end]!)) end += 1
  const body = lines.slice(at + 2, end).map(fitted)
  // The last line of a reply may be half a row, with half a mark at its end.
  const typed = !isWhole && end === lines.length && body.length > 0 ? rowOf(lines[end - 1]!, BITS_TYPED) : undefined
  if (typed && body.at(-1)!.cells.length > align.length) body.splice(-1, 1, typed)
  const settled = [top, ...(typed ? body.slice(0, -1) : body)].flatMap(row => row.cells)
  if (typed) settled.push(...(typed.isClosed ? typed.cells : typed.cells.slice(0, -1)))
  const isOurs = settled.every(isDrawable) && (typed === undefined || typed.isClosed || isDrawableSoFar(typed.cells.at(-1)!))
  // With more cells than headings, some would have no column to stand in. The app has its own way with such a table.
  if (!isOurs || body.some(row => row.cells.length > align.length)) return { end }
  const rows = body.map(({ cells }) => align.map((_, column) => cells[column] ?? ''))
  return { end, part: { kind: 'table', head: top.cells, rows, align, source: lines.slice(at, end).join('\n') } }
}

const APP_FENCE = new RegExp(`^[ \\t>]*(?:(?:[-*+]|\\d{1,9}[.)])\\s+)*(?:\`{3,}|~{3,})${APP_LANGUAGE}`, 'im')
const APP_WORDS = /\$\$|\$(?!\s)[^$\n]*[^\s$]\$(?!\d)|\\[([]|!\[|^[ \t]*>\s*\[!|<(?!https?:)[a-z/!]/im

/** Whether words hold something that only the app's own reply is sure to draw: a shell block with its Run button, a chart, maths, a picture, a tag. */
export const needsApp = (text: string) => APP_FENCE.test(text) || APP_WORDS.test(outsideCode(text))

const isLinkName = (line: string) => /^\[[^\]]+\]:\s*\S/.test(line.slice(leadOf(line).length))

/** Whether a link is named at the foot of the reply. It only works while the reply is one piece. In code such a line is only code. */
export function hasNamedLink(text: string): boolean {
  if (!text.includes(']:')) return false
  const lines = text.split('\n')
  for (let at = 0; at < lines.length; at = fencedAt(lines, at)?.end ?? at + 1) if (isLinkName(lines[at]!) && !fencedAt(lines, at)) return true
  return false
}

const isClosed = (lines: readonly string[], at: number, end: number) => end - at > 1 && /^[\s>]*(`{3,}|~{3,})\s*$/.test(lines[end - 1]!)

/** The text before a code block at its end that is still being typed; all of it where there is none. */
export function beforeOpenCode(text: string): string {
  const lines = text.split('\n')
  for (let at = 0; at < lines.length; ) {
    const end = fencedAt(lines, at)?.end
    if (end !== undefined && !isClosed(lines, at, end)) return lines.slice(0, at).join('\n')
    at = end ?? at + 1
  }
  return text
}

/** The code blocks of a reply that are closed, wherever they stand, without the space or the quote marks before their lines. */
export function codesIn(text: string): string[] {
  const lines = text.split('\n')
  const found: string[] = []
  for (let at = 0; at < lines.length; ) {
    const end = fencedAt(lines, at)?.end
    if (end !== undefined && isClosed(lines, at, end)) {
      const lead = leadOf(lines[at]!)
      const marks = lead.split('>').length - 1
      const wide = lead.replace(/.*>\s?/, '').length
      const inside = lines.slice(at + 1, end - 1).map(line => line.replace(new RegExp(`^(?:\\s*>){0,${marks}}${marks > 0 ? ' ?' : ''}\\s{0,${wide}}`), ''))
      if (inside.length > 0) found.push(inside.join('\n'))
    }
    at = end ?? at + 1
  }
  return found
}

const fenced = (language: string, source: string) => {
  const fence = '`'.repeat(Math.max(3, ...[...source.matchAll(/`+/g)].map(found => found[0].length + 1)))
  return `${fence}${language}\n${source}\n${fence}`
}

/** A part as Claude wrote it, for where it can't have a card. */
export function writtenOf(part: Part): string {
  if (part.kind === 'words') return part.text
  if (part.kind === 'code') return fenced(part.language, part.source)
  if (part.kind === 'chart') return fenced('mermaid', part.source)
  return part.kind === 'maths' ? fenced('math', part.source) : part.source
}

/** The reply's parts in order, or null where the app should draw it whole. */
export function partsOf(markdown: string, wants: { tables: boolean; extras?: Wants; isWhole?: boolean }, given = markdown): Part[] | null {
  const lines = markdown.split('\n')
  // The same lines as Claude wrote them, for copying.
  const asGiven = given === markdown ? undefined : given.split('\n')
  const readers: ((lines: readonly string[], at: number) => Piece | undefined)[] = [
    (all, at) => (wants.extras ? extraAt(all, at, wants.extras) : undefined),
    fencedAt, formulaAt, ...(wants.tables ? [(all: readonly string[], at: number) => tableAt(all, at, wants.isWhole)] : []),
  ]
  if (hasNamedLink(markdown)) return null
  const parts: Part[] = []
  // Where the words begin that no part has taken yet.
  let begun = 0
  const handOver = (end: number) => {
    const text = lines.slice(begun, end).join('\n').replace(/^\n+|\n+$/g, '')
    if (text.trim() !== '') parts.push({ kind: 'words', text })
  }
  for (let at = 0; at < lines.length; ) {
    let piece: Piece | undefined
    for (const reader of readers) if ((piece = reader(lines, at))) break
    const end = piece?.end ?? at + 1
    if (piece?.part) {
      handOver(at)
      const { part } = piece
      parts.push(asGiven && (part.kind === 'table' || part.kind === 'tasks' || part.kind === 'alert') ? { ...part, written: asGiven.slice(at, end).join('\n') } : part)
      begun = end
      if (piece.rest !== undefined) {
        // What stands behind a formula on its last line is looked at as a line of its own.
        begun = end - 1
        lines[begun] = piece.rest
      }
      at = begun
    } else at = end
  }
  handOver(lines.length)
  return parts.some(part => part.kind !== 'words') ? parts : null
}

export type Span = { text: string; isBold?: true; isItalic?: true; isCode?: true; isStruck?: true; href?: string }

const INLINE = /\\([!-/:-@[-`{-~])|(`+)(.+?)\2(?!`)|!?\[([^\]]*)\]\(((?:[^\s()]|\([^\s()]*\))+)(?:\s+"[^"]*")?\)|\*\*(.+?)\*\*|(?<![\w])__(.+?)__(?![\w])|~~(.+?)~~|\*([^*\s](?:.*?[^*\s])?)\*|(?<![\w])_([^_\s](?:.*?[^_\s])?)_(?![\w])|<br\s*\/?>|<(https?:\/\/[^\s>]+)>|(https?:\/\/(?:[^\s<>()]|\([^\s<>()]*\))*(?:[^\s<>().,;:!?'"]|\([^\s<>()]*\)))/

/** The marks inside one table cell, read the way a reply writes them. */
export function spansOf(text: string, style: Omit<Span, 'text'> = {}): Span[] {
  const spans: Span[] = []
  const add = (more: Span[]) => {
    for (const span of more) if (span.text !== '') spans.push(span)
  }
  let rest = text
  while (rest !== '') {
    const found = INLINE.exec(rest)
    if (!found) break
    add([{ ...style, text: rest.slice(0, found.index) }])
    const [whole, escaped, , code, label, href, bold, bold2, struck, italic, italic2, bare, url] = found
    if (escaped !== undefined) add([{ ...style, text: escaped }])
    else if (code !== undefined) add([{ ...style, text: code.replace(/^ (.+) $/, '$1'), isCode: true }])
    else if (href !== undefined) add(spansOf(label || href, { ...style, href }))
    else if (bold !== undefined || bold2 !== undefined) add(spansOf((bold ?? bold2)!, { ...style, isBold: true }))
    else if (struck !== undefined) add(spansOf(struck, { ...style, isStruck: true }))
    else if (italic !== undefined || italic2 !== undefined) add(spansOf((italic ?? italic2)!, { ...style, isItalic: true }))
    else if (bare !== undefined || url !== undefined) add([{ ...style, text: (bare ?? url)!, href: (bare ?? url)! }])
    else add([{ ...style, text: '\n' }])
    rest = rest.slice(found.index + whole.length)
  }
  add([{ ...style, text: rest }])
  return spans
}

export const wordsOf = (cell: string) => spansOf(cell).map(span => span.text).join('')

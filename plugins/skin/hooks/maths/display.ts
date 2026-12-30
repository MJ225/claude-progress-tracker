// Finds a formula that stands on lines of its own, and turns the ones in sentences into ordinary characters.
import { codeRows } from '../marks'
import { isFormula, withPlainMaths } from './plain'
import { standsAlone } from './read'

/** A formula, the line after its last one, and the words that go on behind it on that last line. */
export type Displayed = { source: string; end: number; rest: string }

/** Two signs of money, a long bracket, or a block with a name. */
const OPENING = /^ {0,3}(?:(\$\$|\\\[)|\\begin\{(\w+)\*?\})/
/** A formula of more lines than this is not looked at to its end. */
const FARTHEST = 200
/** What each bracket is closed with. */
const CLOSING: Record<string, string> = { '$$': '$$', '\\[': '\\]' }

/** Where the block that `text` begins with ends: at its own end mark, and not at one of a block within it. */
function endOfBlock(text: string): number | undefined {
  const open: string[] = []
  for (const { 0: mark, 1: way, 2: name, index } of text.matchAll(/\\(begin|end)\{([^{}]*)\}/g)) {
    if (way === 'begin') open.push(name!)
    else if (open.pop() !== name) return undefined
    else if (open.length === 0) return index + mark.length
  }
  return undefined
}

export function displayed(lines: readonly string[], at: number): Displayed | undefined {
  const [opening, bracket, name] = OPENING.exec(lines[at]!) ?? []
  if (opening === undefined || (name !== undefined && !standsAlone(name))) return undefined
  const [from, close] = [opening.length, CLOSING[bracket ?? '$$']!]
  const near = lines.slice(at, at + FARTHEST)
  // Between brackets an empty line means that they were never closed. A block has its name at both ends, so it may hold one.
  const last = name === undefined ? near.findIndex((line, index) => line.trim() === '' || line.includes(close, index === 0 ? from : 0)) : near.length - 1
  const text = near.slice(0, last + 1).join('\n')
  const shut = name === undefined ? text.indexOf(close, from) : endOfBlock(text)
  if (shut === undefined || shut === -1) return undefined
  const after = name === undefined ? shut + close.length : shut
  const rest = text.slice(after).split('\n', 1)[0]!.replace(/^\s*[.,;:]*\s*$|^\s*[.,;:]*\s+/, '')
  const source = (name === undefined ? text.slice(from, shut) : text.slice(0, shut)).trim()
  // In brackets with words behind them it belongs to a sentence, and words in long brackets are no formula.
  if (source === '' || (name === undefined && rest !== '') || (bracket === '\\[' && !isFormula(source))) return undefined
  return { source, rest, end: at + text.slice(0, after).split('\n').length }
}

/** The line after a formula in a list, or one with gaps in it. No card is made of it, but its inside is no sentence either. */
function endOfOther(lines: readonly string[], at: number): number | undefined {
  const line = lines[at]!.trimStart()
  const close = CLOSING[line.slice(0, 2)]
  if (close === undefined || line.includes(close, 2)) return undefined
  const end = lines.slice(at + 1, at + FARTHEST).findIndex(line => line.includes(close))
  return end === -1 ? undefined : at + end + 2
}

/** The reply with the maths in its sentences in ordinary characters. Code and formulas on their own stay as they are. */
export function plainInWords(markdown: string): string {
  if (!/\$|\\[([]/.test(markdown)) return markdown
  const lines = markdown.split('\n')
  const isCode = codeRows(lines)
  const done: string[] = []
  // Lines that follow each other are read as one, since code may go on over the end of a line.
  let words: string[] = []
  const flush = () => {
    if (words.length > 0) done.push(withPlainMaths(words.join('\n')))
    words = []
  }
  for (let at = 0; at < lines.length; ) {
    const isWords = !isCode[at] && lines[at]!.trim() !== ''
    const formula = isWords ? displayed(lines, at) : undefined
    const end = formula?.end ?? (isWords ? endOfOther(lines, at) : at + 1)
    if (end === undefined) words.push(lines[at++]!)
    else {
      flush()
      const kept = lines.slice(at, end).join('\n')
      const rest = formula?.rest ?? ''
      done.push(rest === '' ? kept : kept.slice(0, -rest.length) + withPlainMaths(rest))
      at = end
    }
  }
  flush()
  return done.join('\n')
}

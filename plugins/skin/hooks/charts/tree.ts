// Charts written as a list with indents: each line belongs to the nearest one above it that starts further left.
import { plain } from './source'

export type Leaf = { text: string; inside: Leaf[]; more: string }

const WRAPPED: readonly [open: string, close: string][] = [['(((', ')))'], ['((', '))'], ['))', '(('], [')', '('], ['([', '])'], ['[(', ')]'], ['[[', ']]'], ['{{', '}}'], ['(', ')'], ['[', ']']]

/** The words of one entry: those in its brackets, or all of it when it has none. */
export function wordsIn(entry: string): string {
  const text = entry.trim()
  if (/^["'`]/.test(text)) return plain(text)
  for (const [open, close] of WRAPPED) {
    const at = text.indexOf(open)
    if (at !== -1 && /^[\w-]*$/.test(text.slice(0, at)) && text.endsWith(close) && text.length >= at + open.length + close.length) return plain(text.slice(at + open.length, -close.length))
  }
  return plain(text)
}

export function treeOf(lines: readonly string[]): Leaf[] {
  const top: Leaf[] = []
  const open: { indent: number; leaf: Leaf }[] = []
  for (const line of lines) {
    const text = line.trim()
    // An icon or a class for the line above, which the skin decides instead.
    if (/^::/.test(text)) continue
    const indent = line.replace(/\t/g, '    ').search(/\S/)
    const more = /@\{([\s\S]*)\}\s*$/.exec(text)
    const leaf: Leaf = { text: text.slice(0, more?.index ?? text.length).replace(/:::[\w-]+\s*$/, '').trim(), inside: [], more: more?.[1] ?? '' }
    while (open.length > 0 && open.at(-1)!.indent >= indent) open.pop()
    const parent = open.at(-1)
    ;(parent ? parent.leaf.inside : top).push(leaf)
    open.push({ indent, leaf })
  }
  return top
}

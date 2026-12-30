// Words with their marks, as a reply writes them: bold, links and code, the code in the skin's colour or in red.
import type { RenderElement } from 'claude-code'

import type { Kit, Look } from './draw'
import { show } from './draw'
import { bead } from './icons'
import { isPlain, withFullLinks } from './marks'
import { spansOf } from './reply'

const COLOR = /#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi

/** The colour codes a text names, four at most. `#123` may be a ticket's number, so three digits alone don't count. */
export const coloursIn = (text: string) =>
  [...new Set(text.match(COLOR) ?? [])].filter(code => !/^#\d{3}$/.test(code)).slice(0, 4)

export const codeColor = ({ paint, prefs }: Look) => (prefs.code === 'red' ? paint.error : prefs.code === 'skin' ? paint.design?.code ?? paint.accent : undefined)

export function inked(kit: Kit, look: Look, text: string, isOnFill = false): (string | RenderElement)[] {
  const { Link, Text } = kit
  const color = isOnFill ? undefined : codeColor(look)
  return spansOf(text).map(({ text: words, href, isBold, isItalic, isCode, isStruck }) => {
    const styled = isBold || isItalic || isCode || isStruck
      ? <Text {...(isBold ? { weight: 'bold' as const } : {})} {...(isItalic ? { italic: true } : {})} {...(isCode ? { mono: true, ...(color ? { color } : {}) } : {})} {...(isStruck ? { strikethrough: true } : {})}>{words}</Text>
      : words
    return href === undefined ? styled : <Link href={href}>{styled}</Link>
  })
}

/** A file, a folder or an address: in the app's own text a click opens it, so such words stay the app's. */
const OPENS = /[/\\~]|\.[a-z]\w{0,5}(:\d+)?$/i
const CODE = /(`+)([^`\n]+?)\1(?!`)/g
const BLOCK = /^\s*(#{1,6}\s|>|\||[-*_]{3,}\s*$|```|~~~|<|\[[^\]]+\]:)|\n\s*([-=]{2,}\s*$|\||>|#{1,6}\s|```|~~~)/m
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(\S.*)$/

type Line = { deep: number; mark: string; text: string }
export type Passage = { kind: 'text'; text: string } | { kind: 'list'; lines: Line[] } | { kind: 'app'; text: string }

/** Whether there is code here to colour, and nothing that only the app's own text can do. */
export const hasPlainCode = (text: string) => {
  const codes = [...text.matchAll(CODE)].map(found => found[2]!.trim())
  return codes.length > 0 && !codes.some(code => OPENS.test(code))
}

/** Points numbered on from the first of each list, as `1.` before every one of them means too. */
function numbered(lines: Line[]): Line[] {
  const counts: (number | undefined)[] = []
  return lines.map(line => {
    counts.length = Math.min(counts.length, line.deep + 1)
    const [, first, sign] = /^(\d+)(.)$/.exec(line.mark) ?? []
    const count = first === undefined ? undefined : (counts[line.deep] ?? Number(first) - 1) + 1
    counts[line.deep] = count
    return { ...line, mark: count === undefined ? '•' : `${count}${sign}` }
  })
}

const POINT = /^\s*(?:[-*+]|\d{1,9}[.)])\s+/

/**
 * The words with what has only begun at their end brought to a close: bold, code or a link being typed looks as it will
 * once it is done, and a point without a word yet is left out.
 */
export function settled(text: string): string {
  if (/^\s*(```|~~~)/m.test(text)) return text
  const whole = text.replace(/\n\s*[-*+]?\s*$/, '')
  const from = whole.lastIndexOf('\n') + 1
  const start = POINT.exec(whole.slice(from))?.[0] ?? ''
  const line = whole.slice(from + start.length)
  const rest = closed(line)
  if (rest === line) return whole
  return rest.trim() === '' ? whole.slice(0, Math.max(0, from - 1)) : whole.slice(0, from) + start + rest
}

function closed(line: string): string {
  /** The same line with nothing to find inside its code. */
  const masked = (words: string) => words.replace(/(`+)(.+?)\1(?!`)/g, code => 'x'.repeat(code.length))
  const ticks = /`+/.exec(masked(line))
  if (ticks) return ticks.index + ticks[0].length === line.length ? line.slice(0, ticks.index) : line + ticks[0]
  const link = /(?<![!\\])\[([^\][]*)(?:\]\([^()\s]*)?$/.exec(masked(line))
  // A box to tick begins like a link.
  if (link && /^[ xX]?$/.test(link[1]!)) return line.slice(0, link.index)
  const words = link ? line.slice(0, link.index) + line.slice(link.index + 1, link.index + 1 + link[1]!.length) : line
  const marks = masked(words)
  if ((marks.match(/\*\*/g)?.length ?? 0) % 2 === 1) {
    const inside = words.slice(marks.lastIndexOf('**') + 2)
    if (inside === '') return words.slice(0, -2)
    return /^\s/.test(inside) ? words : inside.endsWith('*') ? `${words}*` : `${words.trimEnd()}**`
  }
  const single = marks.replace(/\*\*/g, 'xx')
  if ((single.match(/\*/g)?.length ?? 0) % 2 === 0) return words
  const at = single.lastIndexOf('*')
  if (/[^\s(]$/.test(words.slice(0, at)) || /^\s/.test(words.slice(at + 1))) return words
  return at === words.length - 1 ? words.slice(0, at) : `${words.trimEnd()}*`
}

type Item = { inset: string; mark: string; text: string }
/** `isInList`: points after an empty line go on with a list that it ends in. */
type Chunk = { kind: Passage['kind']; raw: string; items: Item[]; isInList: boolean }

const itemsOf = (lines: readonly string[]): (Item | undefined)[] => lines.map(line => ITEM.exec(line)).map(found => (found ? { inset: found[1]!, mark: found[2]!, text: found[3]! } : undefined))
const opensNothing = (block: string) => ![...block.matchAll(CODE)].some(code => OPENS.test(code[2]!.trim()))
const isOurs = (block: string) => isPlain(block) && !BLOCK.test(block) && !/ {2}$|\\$/m.test(block)

/** What a run of lines without an empty one is: a list, sentences with code to colour, or the app's. */
function chunkOf(raw: string): Chunk {
  const items = itemsOf(raw.split('\n'))
  const isList = items.every(item => item !== undefined) && isOurs(raw) && !/^\s*[-*+]\s+\[[ xX]\]/m.test(raw) && (hasPlainCode(raw) || (/^\s*[-*+]\s/.test(raw) && opensNothing(raw)))
  if (isList) return { kind: 'list', raw, items: items as Item[], isInList: true }
  return { kind: items.every(item => item === undefined) && hasPlainCode(raw) && isOurs(raw) && !/^\s/.test(raw) ? 'text' : 'app', raw, items: [], isInList: items.some(item => item !== undefined) }
}

/** The passages where the points of a list are to be coloured: a list may follow right on other words, and have room between its points. */
function beadedOf(given: string): Passage[] {
  const text = settled(given)
  if (/^\s*(```|~~~)/m.test(text)) return [{ kind: 'app', text }]
  const chunks: Chunk[] = []
  const add = (one: Chunk, isAfterGap: boolean) => {
    const last = chunks.at(-1)
    const isSetIn = /^\s/.test(one.raw)
    const goesOn = last?.isInList === true && (one.kind === 'list' || isSetIn)
    const raw = `${last?.raw}${isAfterGap ? '\n\n' : '\n'}${one.raw}`
    // Points after an empty line go on with the list. Words set in belong to its last point, which only the app draws.
    if (last?.kind === 'list' && one.kind === 'list') Object.assign(last, { raw, items: [...last.items, ...one.items] })
    else if ((last?.kind === 'list' && isSetIn) || (last?.kind === 'app' && (one.kind === 'app' || goesOn))) Object.assign(last, { kind: 'app', raw, items: [], isInList: goesOn || one.isInList })
    else chunks.push(one)
  }
  for (const block of text.split(/\n{2,}/)) {
    const lines = block.split('\n')
    const at = itemsOf(lines).findIndex(item => item !== undefined)
    const list = at > 0 && !/^\s/.test(block) && /^\s*([-*+]|1[.)])\s/.test(lines[at]!) ? chunkOf(lines.slice(at).join('\n')) : undefined
    if (list?.kind === 'list') {
      add(chunkOf(lines.slice(0, at).join('\n')), true)
      add(list, false)
    } else add(chunkOf(block), true)
  }
  return chunks.map(({ kind, raw, items }) => (kind === 'list'
    ? { kind, lines: numbered(items.map(({ inset, mark, text: words }) => ({ deep: Math.min(5, Math.floor(inset.replace(/\t/g, '  ').length / 2)), mark, text: words }))) }
    : { kind, text: kind === 'text' ? raw.split('\n').join(' ') : raw }))
}

/**
 * Words cut at empty lines: the passages with code to colour that are plain sentences or a plain list, and the rest.
 * With `hasBeads` a plain list of points is one of them without any code, since its points are to be coloured.
 */
export function passagesOf(text: string, hasBeads = false): Passage[] {
  if (hasBeads) return beadedOf(text)
  // Inside a fence an empty line ends nothing, and numbered points may go on after one.
  if (/^\s*(```|~~~)/m.test(text)) return [{ kind: 'app', text }]
  const found: Passage[] = []
  for (const block of text.split(/\n{2,}/)) {
    const last = found.at(-1)
    const lines = block.split('\n')
    const items = lines.map(line => ITEM.exec(line))
    const isOwn = hasPlainCode(block) && isOurs(block)
    const isList = isOwn && items.every(item => item !== null) && !/^\s*[-*+]\s+\[[ xX]\]/m.test(block)
    const isText = isOwn && items.every(item => item === null) && !/^\s/.test(block)
    // A list that goes on over an empty line is one list.
    const isLoose = (last?.kind === 'app' && /(^|\n)\s*([-*+]|\d+[.)])\s[^\n]*$/.test(last.text)) && (items[0] !== null || /^\s/.test(block))
    if (isList && !isLoose) found.push({ kind: 'list', lines: numbered(items.map(item => ({ deep: Math.min(5, Math.floor(item![1]!.length / 2)), mark: item![2]!, text: item![3]! }))) })
    else if (isText && !isLoose) found.push({ kind: 'text', text: lines.join(' ') })
    else if (last?.kind === 'app') last.text += `\n\n${block}`
    else found.push({ kind: 'app', text: block })
  }
  // Two lists in a row were one with room between its points, and set-in words after a list belong to its last point.
  const goesOn = (one: Passage) => one.kind === 'list' || (one.kind === 'app' && /^\s/.test(one.text))
  for (let at = 1; at < found.length; at += 1) if (found[at - 1]!.kind === 'list' && goesOn(found[at]!)) return [{ kind: 'app', text }]
  return found
}

export function passage(kit: Kit, look: Look, one: Passage): RenderElement {
  const { Box, Markdown, Text } = kit
  if (one.kind === 'app') return <Markdown text={withFullLinks(one.text, look.root)} />
  const words = (text: string) => <Text color={look.paint.text} mono={look.isMono}>{inked(kit, look, text)}</Text>
  if (one.kind === 'text') return words(one.text)
  const series = look.paint.design?.series
  return (
    <Box flexDirection="column" gap={0.4}>
      {one.lines.map(({ deep, mark, text }, at) => (
        <Box gap={0.8} paddingLeft={1 + deep * 2}>
          <Box flexShrink={0} minWidth={1.4} justifyContent="flex-end"{...(series && mark === '•' ? { paddingTop: 0.5 } : {})}>{series && mark === '•' ? show(kit, bead(series[at % series.length]!)) : <Text color={look.paint.quiet} mono={look.isMono}>{mark}</Text>}</Box>
          <Box flexGrow={1} flexShrink={1} minWidth={0}>{words(text)}</Box>
        </Box>
      ))}
    </Box>
  )
}

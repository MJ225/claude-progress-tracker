// Draws a board: stages as a pale ribbon that points on, their cards below, and solid colour only for what is urgent.
import { inkOn } from '../color'
import type { Hex } from '../color'
import { box, dot, inkFor, part, path, n, plural, stack, wash, wide, words, wrap } from './pen'
import type { Drawn, Pen } from './pen'
import { plain } from './source'
import type { Script } from './source'

type Card = { name: string; ticket: string; assigned: string; priority: string; others: [key: string, value: string][] }
type Stage = { name: string; cards: Card[] }

// Past ten stages or forty cards a board is a list to search through, and at 420 px it takes over three screens.
const [MOST_STAGES, MOST_CARDS, TALLEST] = [10, 40, 1800]

const PAD = 8
const POINT = 9
const SLIT = 5
const GAP = 10
const NARROWEST = 118

/** No picture of longer texts reads well, and laying them out would take time. */
const isHuge = ({ lines }: Script) => lines.length > 200 || lines.some(line => line.length > 1000) || lines.reduce((sum, line) => sum + line.length, 0) > 8000

const indentOf = (line: string) => /^\s*/.exec(line)![0].replace(/\t/g, '    ').length

/** The entries of `ticket: MC-1, assigned: 'Lee, Ana'`, or null when they can't be told apart. */
function detailsOf(text: string): [key: string, value: string][] | null {
  const found: [string, string][] = []
  let rest = text.trim()
  while (rest !== '') {
    if (rest.startsWith(',')) {
      rest = rest.slice(1).trim()
      continue
    }
    const entry = /^(?:"([^"]+)"|'([^']+)'|([^\s:,'"][^:,'"]*?))\s*:\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)'|([^\s,'"][^,]*|))\s*(?=,|$)/.exec(rest)
    if (!entry) return null
    const [, one, two, three, double, single, bare = ''] = entry
    const key = (one ?? two ?? three!).trim()
    if (found.some(([known]) => known.toLowerCase() === key.toLowerCase())) return null
    const value = double?.replace(/\\(["\\])/g, '$1') ?? single?.replace(/''/g, "'") ?? bare
    // A list, or something put inside another, is more than one line of words can say.
    if (double === undefined && single === undefined && /^[[{|>]/.test(bare)) return null
    // Words after # may be a remark, and ` , ` in single quotes may have been the end of a line.
    if (/\s#/.test(bare) || single?.includes(' , ')) return null
    found.push([key, plain(value)])
    rest = rest.slice(entry[0].length).trim()
  }
  return found
}

/** Whether each bracket has its other half, in the right order. */
const isPaired = (text: string) => {
  let depth = 0
  for (const letter of text) {
    depth += letter === '[' ? 1 : letter === ']' ? -1 : 0
    if (depth < 0) return false
  }
  return depth === 0
}

/** The title in `id[Title]`, `[Title]` or `Title`; null when words would be lost. */
function nameOf(text: string): string | null {
  if (!isPaired(text) || /:::|@\{/.test(text)) return null
  const [, id, title] = /^([^[\]]*)\[(.*)\]$/.exec(text) ?? []
  if (title === undefined || id === undefined) {
    // `id(Title)` and the like are other shapes, of which the docs say nothing; `a[One];` holds more than a title.
    return /^[\w-]+(?:\(.*\)|\{.*\}|>.*|\[.*)$/.test(text) ? null : plain(text) || null
  }
  const name = plain(title)
  const bare = (words: string) => words.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  // `a[One] b[Two]` is two cards, and a quote without its other half goes on elsewhere.
  if (name === '' || !isPaired(title) || (/^\s*"/.test(title) && title.split('"').length % 2 === 0)) return null
  // In `Login [urgent]` the first word is no id, and would go missing.
  return /\s/.test(id) && bare(id) !== bare(name) ? null : name
}

function read(script: Script): Stage[] | null {
  const stages: Stage[] = []
  if (script.lines.length === 0) return null
  // A board has no title of its own; as a column it would be a wrong one.
  if (/^\s*title\s/.test(script.lines[0]!)) return null
  const edge = indentOf(script.lines[0]!)
  for (const line of script.lines) {
    const indent = indentOf(line)
    if (indent < edge) return null
    const [, text, inside] = /^(.*?)\s*@\{(.*)\}$/.exec(line.trim()) ?? [undefined, line.trim(), undefined]
    const name = nameOf(text!)
    if (name === null) return null
    if (indent === edge) {
      if (inside !== undefined) return null
      stages.push({ name, cards: [] })
      continue
    }
    // However far a line is set in, it is a card of the column above.
    const { cards } = stages.at(-1)!
    const details = detailsOf(inside ?? '')
    if (!details) return null
    const card: Card = { name, ticket: '', assigned: '', priority: '', others: [] }
    for (const [key, value] of details) {
      if (key === 'ticket' || key === 'assigned' || key === 'priority') card[key] = value.replace(/\s*\n\s*/g, ' ')
      else card.others.push([key, value])
    }
    cards.push(card)
  }
  return stages
}

type Lines = { lines: string[]; loss: number }

/** `text` in lines; a word wider than `room` goes on in the next line. `loss` says how much the words suffer by it. */
function lay(text: string, room: number, size: number, most: number, isBold = false): Lines {
  let loss = 0
  const broken = (word: string) => {
    if (wide(word, size, isBold) <= room) return word
    loss += 1
    const pieces = ['']
    for (const letter of word.match(/\P{M}\p{M}*|\p{M}+/gu) ?? []) {
      const now = pieces.at(-1)!
      if (wide(now + letter, size, isBold) > room) {
        // Better after a sign such as - or / than in the middle of a name.
        const [, before = now, after = ''] = /^(.{4,}[-/_.,:;=&?])(.*)$/.exec(now) ?? []
        pieces.splice(-1, 1, before, after)
      }
      pieces[pieces.length - 1] += letter
    }
    return pieces.join('\n')
  }
  // Chinese and Japanese break by themselves, but not a Latin word that stands among them.
  const whole = text.replace(/[^\s\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]+/g, broken)
  const lines = wrap(whole, room, size, most, isBold)
  return { lines, loss: loss + (lines.join('').replace(/\s/g, '') === whole.replace(/\s/g, '') ? 0 : 8) }
}

const tall = (lines: readonly string[], size: number) => lines.length * size * 1.3

/** How each priority looks: the more urgent, the more solid. Words of other kinds are shown as they are, without a rank. */
function lookOf(pen: Pen, priority: string): { ground: string; ink: Hex; edge: string } {
  const { paint } = pen
  const solid = (color: Hex) => ({ ground: color, ink: inkOn(color), edge: color })
  const pale = wash(paint, paint.warning, 0.2)
  switch (priority.toLowerCase().replace(/[\s_-]+/g, ' ')) {
    case 'very high': return solid(paint.error)
    case 'high': return solid(paint.warning)
    case 'medium': return { ground: pale, ink: inkFor(paint.warning, pale), edge: pale }
    case 'low': case 'very low': {
      const ground = wash(paint, paint.quiet, /^v/i.test(priority) ? 0.07 : 0.16)
      return { ground, ink: inkFor(paint.quiet, ground), edge: ground }
    }
    default: return { ground: paint.card, ink: inkFor(paint.quiet, paint.card), edge: paint.quiet }
  }
}

const person = (x: number, y: number, color: string) =>
  dot(x + 4, y - 2.4, 2.1, `fill="${color}"`) + path(`M${n(x + 0.4)} ${n(y + 4.4)}a3.6 3.6 0 0 1 7.2 0Z`, `fill="${color}"`)

type Drawing = { height: number; loss: number; draw: (x: number, y: number) => string }

/** One card: what is to be done, then how urgent it is, its ticket, who does it, and all else that was said. */
function cardOf(pen: Pen, card: Card, width: number): Drawing {
  const { paint } = pen
  const room = width - 16
  const quiet = inkFor(paint.quiet, paint.card)
  const title = lay(card.name, room, 12, 10)
  let [loss, y] = [title.loss, 9 + tall(title.lines, 12)]
  const pieces: ((x: number, y: number) => string)[] = [(x, top) => stack(x + 8, top + 7 + tall(title.lines, 12) / 2, title.lines, { color: paint.text })]
  // Small parts stand beside each other while there is room; one of several lines has its row to itself.
  let along = 0
  const place = (size: number, high: number) => {
    const isTall = high > 18
    if (along > 0 && (isTall || along + size > room)) along = 0
    if (along === 0) y += high + 4
    const left = along
    along = isTall ? room : along + size + 8
    return [left, y - high / 2] as const
  }
  const small = (text: string, indent: number, isBold: boolean, color: string, extra?: (x: number, y: number) => string) => {
    const { lines, loss: worse } = lay(text, room - indent, 10.5, 8, isBold)
    loss += worse
    const [left, middle] = place(indent + Math.max(...lines.map(line => wide(line, 10.5, isBold))), Math.max(16, tall(lines, 10.5)))
    pieces.push((x, top) => (extra?.(x + 8 + left, top + middle - ((lines.length - 1) * 10.5 * 1.3) / 2) ?? '') + stack(x + 8 + left + indent, top + middle, lines, { size: 10.5, color, bold: isBold }))
  }
  if (card.priority !== '') {
    const look = lookOf(pen, card.priority)
    const { lines, loss: worse } = lay(card.priority, room - 12, 10.5, 2, true)
    loss += worse
    const size = Math.max(...lines.map(line => wide(line, 10.5, true))) + 12
    const high = tall(lines, 10.5) + 3
    const [left, middle] = place(size, high)
    pieces.push((x, top) => box(x + 8 + left, top + middle - high / 2, size, high, 5, `fill="${look.ground}" stroke="${look.edge}"`) + stack(x + 8 + left + 6, top + middle, lines, { size: 10.5, color: look.ink, bold: true }))
  }
  if (card.ticket !== '') small(card.ticket, 0, true, quiet)
  if (card.assigned !== '') small(card.assigned, 12, false, quiet, (x, at) => person(x, at, quiet))
  for (const [key, value] of card.others) {
    along = 0
    small(value === '' ? key : `${key}: ${value}`, 0, false, quiet)
  }
  const height = y + (pieces.length === 1 ? 5 : 8)
  return { height, loss, draw: (x, top) => box(x, top, width, height, 6, `fill="${paint.card}" stroke="${paint.border}"`) + pieces.map(piece => piece(x, top)).join('') }
}

type Picture = { body: string; width: number; height: number; loss: number; rows: number }

/** The board with `most` stages beside each other; the others go on in the next row, as words on a page do. */
function board(pen: Pen, stages: readonly Stage[], most: number, widest = 300): Picture {
  const { paint, room } = pen
  const rows = Math.ceil(stages.length / most)
  const columns = Math.ceil(stages.length / rows)
  const slot = Math.min(widest, (room - POINT + SLIT) / columns)
  const width = slot - SLIT
  const head = wash(paint, paint.accent, 0.2)
  const ground = wash(paint, paint.accent, 0.07)
  const ink = inkFor(paint.accent, head)
  const parts = stages.reduce((sum, stage) => sum + stage.cards.length + 1, 0)
  let [body, y, loss, at] = ['', 0, 0, 0]
  for (let row = 0; row < rows; row += 1) {
    const here = stages.slice(row * columns, (row + 1) * columns).map(stage => {
      const count = String(stage.cards.length)
      return { count, name: lay(stage.name, width - POINT - 20 - wide(count, 12, true), 12, 3, true), cards: stage.cards.map(card => cardOf(pen, card, width - PAD * 2)) }
    })
    const ribbon = Math.max(...here.map(stage => tall(stage.name.lines, 12))) + 14
    const below = Math.max(16, ...here.map(stage => PAD * 2 + stage.cards.reduce((sum, card) => sum + card.height + 6, -6)))
    here.forEach((stage, column) => {
      const x = column * slot
      const isFirst = row === 0 && column === 0
      const [end, middle] = [x + width, y + ribbon / 2]
      loss += stage.name.loss * 2 + stage.cards.reduce((sum, card) => sum + card.loss, 0)
      body += part(at, parts, box(x, y + ribbon + 4, width, below, 8, `fill="${ground}"`)
        + path(`M${n(x + 1)} ${n(y + 1)}H${n(end - 1)}L${n(end + POINT - 1)} ${n(middle)}L${n(end - 1)} ${n(y + ribbon - 1)}H${n(x + 1)}${isFirst ? '' : `L${n(x + POINT + 1)} ${n(middle)}`}Z`, `fill="${head}" stroke="${head}" stroke-width="2" stroke-linejoin="round"`)
        + stack(x + (isFirst ? 9 : POINT + 8), middle, stage.name.lines, { color: inkFor(paint.text, head), bold: true })
        + words(end - 3, middle, stage.count, { color: ink, bold: true, at: 'end' }))
      at += 1
      let top = y + ribbon + 4 + PAD
      for (const card of stage.cards) {
        body += part(at, parts, card.draw(x + PAD, top))
        at += 1
        top += card.height + 6
      }
    })
    y += ribbon + 4 + below + GAP
  }
  return { body, width: slot * columns - SLIT + POINT, height: y - GAP, loss, rows }
}

const flat = (text: string) => text.replace(/\s*\n\s*/g, ' ')

const told = (card: Card) => {
  const about = [card.priority && `priority ${card.priority}`, card.ticket && `ticket ${card.ticket}`, card.assigned && `assigned to ${card.assigned}`, ...card.others.map(([key, value]) => `${key}: ${flat(value)}`)].filter(text => text !== '')
  return `${flat(card.name)}${about.length === 0 ? '' : ` (${about.join(', ')})`}`
}

export function drawKanban(pen: Pen, script: Script): Drawn {
  if (script.head.trim() !== '' || pen.room < 260 || isHuge(script)) return null
  const stages = read(script)
  if (!stages) return null
  const count = stages.reduce((sum, stage) => sum + stage.cards.length, 0)
  if (stages.length > MOST_STAGES || count > MOST_CARDS) return null
  const tries = Array.from({ length: Math.max(1, Math.min(stages.length, Math.floor(pen.room / NARROWEST))) }, (_, at) => board(pen, stages, at + 1))
  // One row shows a board best, so a new row has to save a lot; whole words come first.
  const cost = (one: Picture) => one.height + one.rows * 60 + one.loss * 60
  const small = tries.reduce((found, one) => (cost(one) <= cost(found) ? one : found))
  // Few columns stay narrow, unless their words need the room.
  const best = small.loss === 0 ? small : tries.slice(0, Math.ceil(pen.room / 300)).map((_, at) => board(pen, stages, at + 1, pen.room)).reduce((found, one) => (cost(one) < cost(found) ? one : found), small)
  let { body, height } = best
  // A picture can't be clicked, so it says where the tickets are.
  const [, double, single, bare] = /\bticketBaseUrl['"]?\s*:\s*(?:"([^"]*)"|'([^']*)'|([^\s,}]+))/.exec(script.settings) ?? []
  const base = double ?? single ?? bare ?? ''
  const hasLink = base !== '' && stages.some(stage => stage.cards.some(card => card.ticket !== ''))
  if (hasLink) {
    const { lines } = lay(`Tickets: ${base}`, best.width - 4, 10.5, 4)
    body += part(1, 1, stack(2, height + 8 + tall(lines, 10.5) / 2, lines, { size: 10.5, color: inkFor(pen.paint.quiet, pen.paint.card) }))
    height += 10 + tall(lines, 10.5)
  }
  if (height > TALLEST) return null
  const say = stages.map(stage => `${flat(stage.name)}, ${stage.cards.length === 0 ? 'no cards' : `${plural(stage.cards.length, 'card')}: ${stage.cards.map(told).join('; ')}`}`).join('. ')
  return { body, width: best.width, height, count: `${plural(count, 'card')} in ${plural(stages.length, 'column')}`, say: `Board with ${plural(stages.length, 'column')}. ${say}.${hasLink ? ` Tickets are at ${base}.` : ''}` }
}

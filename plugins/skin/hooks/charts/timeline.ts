// Draws a timeline: a solid ribbon of periods that points the way time goes, with what happened in each on white cards.
import { inkOn } from '../color'
import { box, inkFor, part, path, n, plural, stack, wash, wide, wrap } from './pen'
import type { Drawn, Pen } from './pen'
import { plain } from './source'
import type { Script } from './source'

type Period = { name: string; events: string[] }
type Age = { name: string; periods: Period[] }

// More than this no longer reads at a glance: at 420 px it already takes about three screens.
const [MOST_PERIODS, MOST_EVENTS, TALLEST] = [24, 60, 1800]

const PAD = 10
const POINT = 9
const SLIT = 5
const GAP = 10
/** The narrowest column in which common words still fit on a line. */
const NARROWEST = 104

/** No picture of longer texts reads well, and laying them out would take time. */
const isHuge = ({ lines }: Script) => lines.length > 200 || lines.some(line => line.length > 1000) || lines.reduce((sum, line) => sum + line.length, 0) > 8000

/** A colon parts two texts where a space stands beside it: `09:30` and `a:b` stay whole. */
const MARK = /\s:\s*|:(?:\s+|$)/

function read(script: Script): Age[] | null {
  const ages: Age[] = []
  let last: Period | undefined
  for (const raw of script.lines) {
    const line = raw.trim()
    const named = /^section(?:\s+(.*))?$/i.exec(line)
    if (named) {
      const name = plain(named[1] ?? '')
      // `Section 8 : Vouchers` is a period, not a heading; what is meant can't be known.
      if (name === '' || name.startsWith(':') || /\s:(?:\s|$)/.test(line) || (!line.startsWith('section') && MARK.test(line))) return null
      ages.push({ name, periods: [] })
      last = undefined
      continue
    }
    // An emoji's name such as :rocket: holds colons that part nothing, and a direction belongs on the first line.
    if (/(?:^|\s):[\w+-]+:(?=\s|$)/.test(line) || /^direction\s+\w\w$/i.test(line)) return null
    const isMore = line.startsWith(':')
    const pieces = (isMore ? line.slice(1) : line).split(MARK)
    // A colon inside quotes would be taken for a mark.
    if (['"', '`'].some(quote => line.split(quote).length % 2 === 1 && pieces.some(piece => piece.split(quote).length % 2 === 0))) return null
    const texts = pieces.map(plain)
    // `2002 :` may stand alone, with its events on the lines below.
    if (!isMore && texts.length === 2 && texts[1] === '') texts.pop()
    if (texts.some(text => text === '')) return null
    if (isMore) {
      if (!last) return null
      last.events.push(...texts)
      continue
    }
    const [name, ...events] = texts as [string, ...string[]]
    // `2002:LinkedIn` could be one name or two; only a time such as 09:30 and a web address are surely one.
    if (/:/.test(name.replace(/\d:(?=\d)|:\/\//g, ''))) return null
    if (ages.length === 0) ages.push({ name: '', periods: [] })
    last = { name, events }
    ages.at(-1)!.periods.push(last)
  }
  return ages.length === 0 || ages.some(age => age.periods.length === 0) ? null : ages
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

/** A piece of the ribbon that points right. Only the very first has a straight back: all others come from somewhere. */
const rightward = (x: number, y: number, width: number, height: number, isFirst: boolean, color: string) =>
  path(`M${n(x)} ${n(y)}H${n(x + width - POINT)}L${n(x + width)} ${n(y + height / 2)}L${n(x + width - POINT)} ${n(y + height)}H${n(x)}${isFirst ? '' : `L${n(x + POINT)} ${n(y + height / 2)}`}Z`, `fill="${color}" stroke="${color}" stroke-width="2" stroke-linejoin="round"`)

const downward = (x: number, y: number, width: number, height: number, isFirst: boolean, color: string) =>
  path(`M${n(x)} ${n(y)}${isFirst ? '' : `L${n(x + width / 2)} ${n(y + POINT)}`}H${n(x + width)}V${n(y + height - POINT)}L${n(x + width / 2)} ${n(y + height)}L${n(x)} ${n(y + height - POINT)}Z`, `fill="${color}" stroke="${color}" stroke-width="2" stroke-linejoin="round"`)

type Cell = { name: Lines; events: Lines[] }
const cellOf = (period: Period, nameRoom: number, room: number): Cell =>
  ({ name: lay(period.name, nameRoom, 12, 6, true), events: period.events.map(event => lay(event, room, 11, 14)) })
const lossOf = (cell: Cell) => cell.name.loss + cell.events.reduce((sum, event) => sum + event.loss, 0)

const cardTall = (event: Lines) => tall(event.lines, 11) + 11
const eventsTall = (cell: Cell) => cell.events.reduce((sum, event) => sum + cardTall(event) + 4, -4)

const cards = (pen: Pen, cell: Cell, x: number, y: number, width: number) => {
  let top = y
  return cell.events.map(({ lines }) => {
    const height = tall(lines, 11) + 11
    top += height + 4
    return box(x, top - height - 4, width, height, 6, `fill="${pen.paint.card}"`) + stack(x + 8, top - 4 - height / 2, lines, { size: 11, color: pen.paint.text })
  }).join('')
}

type Picture = { body: string; height: number; width: number; loss: number; shelves: number }

/** How many periods of an age stand beside each other. One of several rows shares them out evenly. */
const columnsOf = ({ periods }: Age, most: number) => Math.ceil(periods.length / Math.ceil(periods.length / most))

/** Left to right, `most` periods beside each other; what is left goes on in the next row, as words on a page do. */
function across(pen: Pen, ages: readonly Age[], most: number): Picture {
  const { paint, room } = pen
  const count = ages.reduce((sum, age) => sum + age.periods.length, 0)
  const shelves: Age[][] = []
  let free = 0
  for (const age of ages) {
    const needs = Math.min(most, age.periods.length)
    if (needs > free) {
      shelves.push([])
      free = most
    }
    shelves.at(-1)!.push(age)
    free -= needs
  }
  let [body, y, loss, at, place] = ['', 0, 0, 0, 0]
  for (const shelf of shelves) {
    const slots = shelf.reduce((sum, age) => sum + columnsOf(age, most), 0)
    // One period left over must not look like the main one.
    const slot = Math.min(shelves.length === 1 ? room : (room / most) * 2, (room - GAP * (shelf.length - 1) - PAD * 2 * shelf.length) / slots)
    const plans = shelf.map(age => {
      const columns = columnsOf(age, most)
      const head: Lines = age.name === '' ? { lines: [], loss: 0 } : lay(age.name, slot * columns, 12, 3, true)
      const cells = age.periods.map(period => cellOf(period, slot - POINT * 2 - 9, slot - SLIT - 16))
      const rows = Array.from({ length: Math.ceil(cells.length / columns) }, (_, row) => cells.slice(row * columns, (row + 1) * columns))
      return { columns, head, rows }
    })
    // Ribbons beside each other lie at one height, so that they read as one.
    const headTall = Math.max(...plans.map(plan => (plan.head.lines.length === 0 ? 0 : tall(plan.head.lines, 12) + 7)))
    const ribbon = Math.max(...plans.flatMap(plan => plan.rows.flat().map(cell => tall(cell.name.lines, 12)))) + 12
    const rowTall = (row: Cell[]) => ribbon + Math.max(0, ...row.map(cell => (cell.events.length === 0 ? 0 : eventsTall(cell) + 6)))
    const height = Math.max(...plans.map(plan => headTall + PAD * 2 + plan.rows.reduce((sum, row) => sum + rowTall(row) + 12, -12)))
    let x = 0
    for (const { columns, head, rows } of plans) {
      const color = pen.color(place)
      place += 1
      loss += head.loss * 2
      const ground = wash(paint, color, 0.1)
      const width = slot * columns + PAD * 2
      body += part(at, count, box(x, y, width, height, 10, `fill="${ground}"`) + stack(x + PAD, y + PAD + tall(head.lines, 12) / 2, head.lines, { color: inkFor(color, ground), bold: true }))
      let top = y + PAD + headTall
      for (const row of rows) {
        row.forEach((cell, column) => {
          const left = x + PAD + column * slot
          const isLast = column === row.length - 1
          body += part(at, count, rightward(left, top, isLast ? slot : slot + POINT - SLIT, ribbon, at === 0, color)
            + stack(left + (at === 0 ? 9 : POINT + 7), top + ribbon / 2, cell.name.lines, { color: inkOn(color), bold: true })
            + cards(pen, cell, left, top + ribbon + 6, slot - (isLast ? 0 : SLIT)))
          loss += lossOf(cell)
          at += 1
        })
        top += rowTall(row) + 12
      }
      x += width + GAP
    }
    y += height + GAP
  }
  return { body, height: y - GAP, width: room, loss, shelves: shelves.length }
}

/** Top to bottom: the ribbon runs down the left, each period with its events beside it. */
function down(pen: Pen, ages: readonly Age[]): Picture {
  const { paint, room } = pen
  const periods = ages.flatMap(age => age.periods)
  const widest = (texts: readonly string[], size: number, isBold: boolean) => Math.max(0, ...texts.flatMap(text => text.split('\n')).map(line => wide(line, size, isBold)))
  const side = Math.max(72, Math.min(room * 0.3, widest(periods.map(period => period.name), 12, true) + 21))
  const events = Math.min(room - PAD * 2 - side - 8, Math.max(120, widest(periods.flatMap(period => period.events), 11, false) + 18))
  const heads = widest(ages.map(age => age.name), 12, true) + 1
  const inner = Math.min(room - PAD * 2, Math.max(side + 8 + events, heads))
  let [body, y, loss, at] = ['', 0, 0, 0]
  ages.forEach((age, place) => {
    const color = pen.color(place)
    const ground = wash(paint, color, 0.1)
    const head = age.name === '' ? { lines: [], loss: 0 } : lay(age.name, inner, 12, 3, true)
    const headTall = head.lines.length === 0 ? 0 : tall(head.lines, 12) + 7
    const cells = age.periods.map(period => cellOf(period, side - 20, inner - side - 8 - 17))
    const talls = cells.map(cell => Math.max(tall(cell.name.lines, 12) + 10 + POINT * 2, eventsTall(cell) + (POINT - SLIT)))
    const height = PAD * 2 + headTall + talls.reduce((sum, one) => sum + one, 0)
    loss += head.loss * 2
    body += part(at, periods.length, box(0, y, inner + PAD * 2, height, 10, `fill="${ground}"`) + stack(PAD, y + PAD + tall(head.lines, 12) / 2, head.lines, { color: inkFor(color, ground), bold: true }))
    let top = y + PAD + headTall
    cells.forEach((cell, row) => {
      const isLast = row === cells.length - 1
      const high = talls[row]!
      body += part(at, periods.length, downward(PAD, top, side, isLast ? high : high + POINT - SLIT, at === 0, color)
        + stack(PAD + side / 2, top + high / 2 + (at === 0 ? -1 : 2), cell.name.lines, { color: inkOn(color), bold: true, at: 'middle' })
        + cards(pen, cell, PAD + side + 8, top + (high - eventsTall(cell)) / 2, inner - side - 8))
      loss += lossOf(cell)
      at += 1
      top += high
    })
    y += height + GAP
  })
  return { body, height: y - GAP, width: inner + PAD * 2, loss, shelves: 1 }
}

const flat = (text: string) => text.replace(/\s*\n\s*/g, ' ')

export function drawTimeline(pen: Pen, script: Script): Drawn {
  const way = script.head.trim().toUpperCase()
  if (way !== '' && way !== 'LR' && way !== 'TD') return null
  if (isHuge(script)) return null
  const ages = read(script)
  if (!ages) return null
  const periods = ages.flatMap(age => age.periods)
  if (periods.length > MOST_PERIODS || periods.reduce((sum, period) => sum + period.events.length, 0) > MOST_EVENTS || pen.room < 260) return null
  const tries = way === 'TD' ? [down(pen, ages)]
    : Array.from({ length: Math.max(1, Math.min(periods.length, 7, Math.floor(pen.room / NARROWEST))) }, (_, at) => across(pen, ages, at + 1))
  // Few rows and little height, but above all whole words.
  const cost = (one: Picture) => one.height + one.shelves * 30 + one.loss * 60
  const best = tries.reduce((found, one) => (cost(one) <= cost(found) ? one : found))
  if (best.height > TALLEST) return null
  const say = ages.map(age => `${age.name === '' ? '' : `${flat(age.name)}. `}${age.periods.map(period => `${flat(period.name)}${period.events.length === 0 ? '' : `: ${period.events.map(flat).join('; ')}`}`).join('. ')}`).join('. ')
  return { body: best.body, width: best.width, height: best.height, count: plural(periods.length, 'period'), say: `Timeline of ${plural(periods.length, 'period')}, in order. ${say}.` }
}

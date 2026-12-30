// Draws a pie: a whole disc, and a list where each share stands on the colour of its slice. The total closes the list.
import { inkOn } from '../color'
import type { Hex } from '../color'
import { box, n, outline, part, path, plural, stack, wide, words, wrap } from './pen'
import type { Drawn, Pen } from './pen'
import { plain } from './source'
import type { Script } from './source'

type Slice = { name: string; written: string; value: number }

/** The disc, and how far the slice that is to stand out is pulled from it. */
const [DISC, PULL] = [88, 9]
const SIDE = (DISC + PULL) * 2
const GUTTER = 32
const ROW = 27
// More than this and neighbours in the disc look alike, and the list is longer than a phone screen at 420.
const MOST_SLICES = 24
const MOST_DIGITS = 21
/** The least a slice takes of the disc, in turns of it: about 2 px, so that a tiny one can still be seen. */
const LEAST_TURN = 0.0055

/** Each value's part of the whole as a whole percentage, rounded by itself. */
export function shares(values: readonly number[]): string[] {
  const top = Math.max(...values, 0)
  // Sums past the largest number there is are taken a size smaller.
  const by = top > 1e300 ? 1e-10 : 1
  const total = values.reduce((sum, value) => sum + value * by, 0)
  const isAlone = values.filter(value => value > 0).length === 1
  return values.map(value => {
    if (!(value > 0)) return '0%'
    if (isAlone) return '100%'
    const share = Number(((value * by * 100) / total).toPrecision(12))
    if (share < 0.5) return '<1%'
    return share >= 99.5 ? '>99%' : `${Math.round(share)}%`
  })
}

const grouped = (digits: string) => {
  const [whole = '', rest] = digits.split('.')
  const front = whole.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',') || '0'
  return rest === undefined ? front : `${front}.${rest}`
}

/** The sum of numbers as they were written, to the last digit. */
function sumOf(written: readonly string[]): string {
  const places = Math.max(...written.map(one => one.split('.')[1]?.length ?? 0))
  const sum = written.reduce((all, one) => {
    const [whole = '', rest = ''] = one.split('.')
    return all + BigInt(`${whole}${rest.padEnd(places, '0')}`)
  }, 0n)
  const digits = String(sum).padStart(places + 1, '0')
  return places === 0 ? digits : `${digits.slice(0, -places)}.${digits.slice(-places)}`.replace(/\.?0+$/, '')
}

function read(script: Script): Slice[] | null {
  const found: Slice[] = []
  const taken = [script.head, ...script.lines].join('\n').trim().replace(/^showData\b\s*/, '')
  const each = /\s*(?:"([^"\n]*)"|'([^'\n]*)')[ \t]*:[ \t]*(\d+(?:\.\d+)?|\.\d+)(?=\s|$)/y
  while (each.lastIndex < taken.length) {
    const hit = each.exec(taken)
    if (!hit) return null
    const name = plain(hit[1] ?? hit[2] ?? '').replace(/\s*\n\s*/g, ' ')
    const written = hit[3]!.replace(/^\./, '0.')
    if (name === '' || written.length > MOST_DIGITS || found.length === MOST_SLICES) return null
    found.push({ name, written, value: Number(written) })
  }
  return found.some(slice => slice.value > 0) ? found : null
}

/** The slice that the settings ask to stand out. */
function chosen(settings: string): string | null {
  const name = /["']?highlightSlice["']?[ \t]*:[ \t]*("[^"\n]*"|'[^'\n]*'|[^\n,}#]+)/.exec(settings)?.[1]
  return name === undefined ? null : plain(name)
}

/** A slice from its tip at `x`, `y`, from one turn to another (0 is the top, 1 all the way round). */
function wedge(x: number, y: number, from: number, to: number): string {
  if (to - from > 0.9999) return `M${n(x)} ${n(y - DISC)}a${DISC} ${DISC} 0 1 1 0 ${DISC * 2}a${DISC} ${DISC} 0 1 1 0 ${-DISC * 2}Z`
  const rim = (turn: number) => `${(x + Math.sin(turn * 2 * Math.PI) * DISC).toFixed(2)} ${(y - Math.cos(turn * 2 * Math.PI) * DISC).toFixed(2)}`
  return `M${x.toFixed(2)} ${y.toFixed(2)}L${rim(from)}A${DISC} ${DISC} 0 ${to - from > 0.5 ? 1 : 0} 1 ${rim(to)}Z`
}

const sum = (list: readonly number[]) => list.reduce((all, one) => all + one, 0)

export function drawPie(pen: Pen, script: Script): Drawn {
  const slices = read(script)
  if (!slices || pen.room < 260) return null
  const { paint, room } = pen
  const total = grouped(sumOf(slices.map(slice => slice.written)))
  const parts = shares(slices.map(slice => slice.value))
  const highlight = chosen(script.settings)
  const isChosen = (slice: Slice) => slice.name === highlight

  // A row: the share on its colour, the name, and the value at the far end.
  const chip = Math.max(...parts.map(share => wide(share, 12, true))) + 14
  const values = Math.max(...slices.map(slice => wide(grouped(slice.written))))
  const around = chip + 10 + 22 + values
  const longest = Math.max(...slices.map(slice => wide(slice.name)))
  const closing = wide('Total', 12, true) + 24 + wide(total, 12, true)
  // No wider than its words ask for: a value far from its name is hard to follow.
  const wanted = Math.max(around + Math.min(longest, 260), 190)
  const beside = room - SIDE - GUTTER
  const fitsTwo = (width: number) => slices.length > 8 && width >= (around + Math.min(longest, 130)) * 2 + GUTTER
  // A long list in one column beside the disc would leave a hole under it, so it goes below where it can stand in two.
  const isBeside = beside >= Math.max(around + Math.min(longest, 110), closing) && (slices.length <= 12 || fitsTwo(beside) || !fitsTwo(room))
  const space = isBeside ? beside : room
  const columns = fitsTwo(space) ? 2 : 1
  const column = Math.min(wanted, (space - GUTTER * (columns - 1)) / columns)
  const list = Math.max(column * columns + GUTTER * (columns - 1), closing)
  if (column - around < Math.min(longest, 56) - 0.01 || list > space + 0.5) return null

  const names = slices.map(slice => wrap(slice.name, column - around, 12, 3))
  const high = names.map(lines => ROW + (lines.length - 1) * 15.6)
  const first = Math.ceil(slices.length / columns)
  const rowsHeight = Math.max(sum(high.slice(0, first)), sum(high.slice(first)))
  const listHeight = rowsHeight + 34
  const width = isBeside ? SIDE + GUTTER + list : Math.max(SIDE, list)
  const height = isBeside ? Math.max(SIDE, listHeight) : SIDE + 12 + listHeight
  if (height > 2000) return null
  const [x, y] = [isBeside ? SIDE / 2 : width / 2, isBeside ? height / 2 : SIDE / 2]
  const left = isBeside ? SIDE + GUTTER : (width - list) / 2
  const top = isBeside ? (height - listHeight) / 2 : SIDE + 12

  // A tiny slice gets a little more than its due, and the large ones pay for it.
  const whole = sum(slices.map(slice => slice.value))
  const raw = slices.map(slice => slice.value / whole)
  const spare = 1 - sum(raw.map(turn => (turn > 0 && turn < LEAST_TURN ? LEAST_TURN : 0)))
  const large = sum(raw.map(turn => (turn < LEAST_TURN ? 0 : turn)))
  const turns = raw.map(turn => (turn === 0 ? 0 : turn < LEAST_TURN ? LEAST_TURN : (turn / large) * spare))

  let [disc, onTop, from] = ['', '', 0]
  slices.forEach((slice, at) => {
    const turn = turns[at]!
    if (turn === 0) return
    const color = pen.color(at)
    const middle = (from + turn / 2) * 2 * Math.PI
    const pull = isChosen(slice) && turn < 0.9999 ? PULL : 0
    const [tipX, tipY] = [x + Math.sin(middle) * pull, y - Math.cos(middle) * pull]
    // A line in the colour of the card keeps neighbours apart, thinner where the slice itself is thin.
    const line = turn > 0.9999 ? 0 : Math.min(2, turn * DISC * 1.5)
    disc += part(at, slices.length, path(wedge(tipX, tipY, from, from + turn), `fill="${color}"${line === 0 ? '' : ` stroke="${paint.card}" stroke-width="${n(line)}" stroke-linejoin="round"`}`), 'trace')
    // The share is written where the slice is wide enough for it, well out towards the rim.
    const far = turn > 0.9999 ? 0 : DISC * 0.68
    if (turn * 2 * Math.PI * (far - 8) > wide(parts[at]!, 12, true) + 8 || turn > 0.5) onTop += words(tipX + Math.sin(middle) * far, tipY - Math.cos(middle) * far, parts[at]!, { color: inkOn(color), bold: true, at: 'middle' })
    from += turn
  })

  let [rows, down] = ['', top]
  slices.forEach((slice, at) => {
    if (at === first) down = top
    const start = left + (at >= first ? column + GUTTER : 0)
    const middle = down + high[at]! / 2
    const color: Hex = pen.color(at)
    // A slice of nought isn't in the disc, so its share stands on no colour.
    const mark = slice.value > 0 ? box(start, middle - 10, chip, 20, 6, `fill="${color}"`) : box(start + 0.75, middle - 9.25, chip - 1.5, 18.5, 5, outline(paint.border))
    rows += part(at, slices.length, mark + words(start + chip / 2, middle, parts[at]!, { color: slice.value > 0 ? inkOn(color) : paint.quiet, bold: true, at: 'middle' })
      + stack(start + chip + 10, middle, names[at]!, { color: paint.text, bold: isChosen(slice) }) + words(start + column, middle, grouped(slice.written), { color: paint.text, at: 'end' }))
    down += high[at]!
  })
  const foot = top + rowsHeight + 6
  rows += path(`M${n(left)} ${n(foot)}H${n(left + list)}`, outline(paint.quiet, 1)) + words(left, foot + 15, 'Total', { color: paint.text, bold: true }) + words(left + list, foot + 15, total, { color: paint.text, bold: true, at: 'end' })

  const told = slices.map((slice, at) => `${slice.name} ${grouped(slice.written)}, ${parts[at]!}${isChosen(slice) ? ', highlighted' : ''}`).join('; ')
  return { body: disc + onTop + rows, width, height, count: plural(slices.length, 'slice'), say: `Total ${total}. ${told}.`, names: slices.map(({ name }, at) => ({ name, color: pen.color(at) })) }
}

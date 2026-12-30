// Treemaps: boxes inside boxes, each as large as its value.
import type { Hex } from '../color'
import { box, inkFor, part, plainNumber, plural, stack, wash, wide, words, wrap } from './pen'
import type { Drawn, Pen } from './pen'
import { plain } from './source'
import type { Script } from './source'
import { treeOf } from './tree'
import type { Leaf } from './tree'

type Lot = { name: string; value: number; inside: Lot[] }
type Area = { x: number; y: number; width: number; height: number }

function lotOf(leaf: Leaf): Lot | null {
  const [, name = leaf.text, value] = /^("[^"]*"|'[^']*'|.*?)\s*[:,]\s*([\d.,]+)$/.exec(leaf.text) ?? []
  const inside = leaf.inside.map(lotOf)
  if (inside.some(one => one === null)) return null
  const lots = inside as Lot[]
  // `1,25` could be two things, so only a comma before each three digits is one that parts thousands.
  const given = value === undefined ? undefined : /^(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d+)?$/.test(value) ? Number(value.replace(/,/g, '')) : NaN
  const sum = lots.reduce((total, one) => total + one.value, 0)
  // One that says it is more than its parts can't be drawn as their sum.
  if (lots.length > 0 && given !== undefined && !(Math.abs(given - sum) < sum * 1e-9)) return null
  const own = lots.length > 0 ? sum : (given ?? NaN)
  return own > 0 && Number.isFinite(own) ? { name: plain(name), value: own, inside: lots } : null
}

/** `lots`, the largest first, on `shelves` shelves of about the same load each. */
function shelve(lots: readonly Lot[], shelves: number): Lot[][] {
  const full: Lot[][] = []
  let [at, load] = [0, lots.reduce((sum, lot) => sum + lot.value, 0)]
  for (let left = shelves; left > 0 && at < lots.length; left -= 1) {
    const share = load / left
    const shelf: Lot[] = []
    let held = 0
    // One more goes on while the shelf comes nearer to its share by it, and each later shelf still gets one.
    while (at < lots.length && (shelf.length === 0 || (lots.length - at >= left && Math.abs(held + lots[at]!.value - share) < Math.abs(held - share)))) {
      held += lots[at]!.value
      shelf.push(lots[at++]!)
    }
    load -= held
    full.push(shelf)
  }
  full.at(-1)!.push(...lots.slice(at))
  return full
}

/** Cuts `area` among `lots`. Every number of shelves is tried, lying and standing, and the one with the squarest boxes is kept. */
function cutUp(lots: readonly Lot[], area: Area): { lot: Lot; area: Area }[] {
  const sorted = [...lots].sort((one, other) => other.value - one.value)
  const total = sorted.reduce((sum, lot) => sum + lot.value, 0)
  let best: { lot: Lot; area: Area }[] = []
  let least = Infinity
  for (let shelves = 1; shelves <= sorted.length; shelves += 1) for (const isLying of [true, false]) {
    const [long, deep] = isLying ? [area.width, area.height] : [area.height, area.width]
    let down = 0
    const placed = shelve(sorted, shelves).flatMap(shelf => {
      const held = shelf.reduce((sum, lot) => sum + lot.value, 0)
      const [thick, from] = [(deep * held) / total, down]
      down += thick
      let along = 0
      return shelf.map(lot => {
        const [size, start] = [(long * lot.value) / held, along]
        along += size
        return { lot, area: isLying ? { x: area.x + start, y: area.y + from, width: size, height: thick } : { x: area.x + from, y: area.y + start, width: thick, height: size } }
      })
    })
    // A long thin box counts by how large it is, so that a sliver spoils less than a big one.
    const thinness = placed.reduce((sum, { lot, area: { width, height } }) => sum + (Math.max(width / height, height / width) * lot.value) / total, 0)
    if (thinness < least) [best, least] = [placed, thinness]
  }
  return best
}

// At 640 px wide and 460 high, 48 boxes are 78 px square on average: room for a name of two words and its value.
const MOST_BOXES = 48
// In pairs these are eight lines, which stay shorter than the lowest picture, so one sees both at once.
const MOST_LISTED = 16
// Each level takes 25 px of the height for its name. After three of them the boxes inside have no room for words.
const MOST_DEPTH = 4
const HEAD = 21
const AIR = 4
const NOTE = 11

/** How the chart wants its values written, in the patterns the docs name. Null where it is another one. */
function formOf(settings: string): ((value: number) => string) | null {
  const found = /valueFormat["']?\s*:\s*(?:"([^"]*)"|'([^']*)'|([^\s}]+))/.exec(settings)
  const pattern = /^(\$?)(?:0,0|,)?(?:\.(\d)(?=[f%]))?([f%]?)$/.exec(found ? (found[1] ?? found[2] ?? found[3] ?? '').trim() : ',')
  if (!pattern) return null
  const [, dollar = '', digits, unit = ''] = pattern
  return value => {
    const size = unit === '%' ? value * 100 : value
    if (digits === undefined) return `${dollar}${plainNumber(size)}${unit === '%' ? '%' : ''}`
    const [whole, ...rest] = size.toFixed(Number(digits)).split('.')
    return `${dollar}${[plainNumber(Number(whole)), ...rest].join('.')}${unit === '%' ? '%' : ''}`
  }
}

const leavesOf = (lot: Lot): Lot[] => (lot.inside.length === 0 ? [lot] : lot.inside.flatMap(leavesOf))
const depthOf = (lot: Lot): number => 1 + Math.max(0, ...lot.inside.map(depthOf))
const flat = (text: string) => text.replace(/\s*\n\s*/g, ' ')

/** `treeOf(lines).map(lotOf)` reads it and `cutUp` places it. */
export function drawTreemap(pen: Pen, { lines, settings }: Script): Drawn {
  const write = formOf(settings)
  const read = treeOf(lines).map(lotOf)
  if (!write || read.length === 0 || read.some(lot => lot === null)) return null
  const lots = read as Lot[]
  const leaves = lots.flatMap(leavesOf)
  if (leaves.length > MOST_BOXES || Math.max(...lots.map(depthOf)) > MOST_DEPTH || [lots, leaves].flat().some(lot => lot.name === '')) return null
  const { paint, room } = pen
  const total = lots.reduce((sum, lot) => sum + lot.value, 0)
  // Beyond twelve digits a number would be written as another one.
  if (!Number.isFinite(total) || leaves.some(leaf => Number(leaf.value.toPrecision(12)) !== leaf.value)) return null
  const largest = Math.max(...leaves.map(leaf => leaf.value))
  // The first level with more than one group gives the colours; without any groups there is nothing to tell apart.
  let top = lots
  while (top.length === 1 && top[0]!.inside.some(lot => lot.inside.length > 0)) top = top[0]!.inside
  const width = room
  const height = Math.round(Math.min(460, Math.max(190, room * 0.36 + leaves.length * 7)))

  type Row = { mark: string; lot: Lot; path: string[]; color: Hex }
  const rows: Row[] = []
  const shapes: string[] = []
  let drawnCount = 0
  const come = (inside: string) => shapes.push(part(drawnCount++, leaves.length, inside))

  /** The words of one box, or null where its whole name and value don't fit. */
  const wordsIn = (lot: Lot, { x, y, width: wide1, height: high }: Area, ink: Hex): string | null => {
    const [inner, name, value] = [wide1 - 14, flat(lot.name), write(lot.value)]
    for (const [size, amount] of wide1 > 130 && high > 74 ? [[13, 20], [12, 12]] as const : [[12, 12], [NOTE, NOTE]] as const) {
      const fits = (text: string[], most: number) => text.length <= most && text.join('').replace(/\s/g, '') === name.replace(/\s/g, '')
      const step = size * 1.3
      const most = Math.floor((high - 12 - amount * 1.3) / step)
      if (wide(value, amount, true) <= inner && most >= 1) {
        const text = wrap(name, inner, size, most + 1)
        if (fits(text, most)) {
          const tall = text.length * step
          return stack(x + 8, y + 7 + tall / 2, text, { size, color: ink }) + words(x + 8, y + 8 + tall + amount * 0.65, value, { size: amount, color: ink, bold: true })
        }
      }
      // A low box holds both side by side.
      const both = wide(name, size) + 7 + wide(value, size, true)
      if (high >= size + 6 && both <= inner) return words(x + 7, y + Math.min(high / 2, 15), name, { size, color: ink }) + words(x + 14 + wide(name, size), y + Math.min(high / 2, 15), value, { size, color: ink, bold: true })
    }
    return null
  }

  /** What is too small for words gets a number, if there is room for one, and a row in the list below. */
  const list = (lot: Lot, area: Area, ink: Hex, color: Hex, path: string[]) => {
    const mark = String(rows.length + 1)
    const isShown = area.width >= wide(mark, NOTE, true) + 5 && area.height >= 14
    rows.push({ mark: isShown ? mark : '', lot, path, color })
    return isShown ? words(area.x + area.width / 2, area.y + area.height / 2, mark, { size: NOTE, color: ink, bold: true, at: 'middle' }) : ''
  }

  const place = (these: readonly Lot[], area: Area, color: Hex | null, path: string[], depth: number) => {
    for (const { lot, area: whole } of cutUp(these, area)) {
      const own = color ?? (top.includes(lot) && top.some(one => one.inside.length > 0) ? pen.color(top.indexOf(lot)) : top.includes(lot) ? paint.accent : null)
      // White between boxes, less of it where they are thin, so that the smallest stays to be seen.
      const gap = Math.min(depth === 0 ? 5 : 3, whole.width / 3, whole.height / 3)
      // None at the rim of the picture, which stays a straight edge.
      const [before, above, after, below] = [whole.x > 0.01, whole.y > 0.01, whole.x + whole.width < width - 0.01, whole.y + whole.height < height - 0.01].map(isInner => (isInner ? gap / 2 : 0)) as [number, number, number, number]
      const at: Area = { x: whole.x + before, y: whole.y + above, width: whole.width - before - after, height: whole.height - above - below }
      const shade = own ?? paint.quiet
      if (lot.inside.length > 0) {
        const [name, value] = [flat(lot.name), write(lot.value)]
        const inner = { x: at.x + AIR, y: at.y + HEAD, width: at.width - AIR * 2, height: at.height - HEAD - AIR }
        const isRoomy = inner.height > 22 && inner.width > 30 && wide(name, 12, true) + wide(value, 12) + 24 <= at.width
        if (isRoomy) {
          const ground = wash(paint, shade, own ? 0.1 : 0.06)
          come(box(at.x, at.y, at.width, at.height, 8, `fill="${ground}"`) + words(at.x + 9, at.y + HEAD / 2 + 0.5, name, { color: inkFor(shade, ground), bold: true })
            + words(at.x + at.width - 9, at.y + HEAD / 2 + 0.5, value, { color: inkFor(shade, ground), at: 'end' }))
          place(lot.inside, inner, own, [...path, name], depth + 1)
          continue
        }
      }
      // The larger its value, the deeper its colour. A group too small to open is one box, and the list says what is in it.
      const fill = wash(paint, shade, 0.2 + 0.26 * Math.min(1, lot.value / largest))
      const ink = inkFor(paint.text, fill)
      const inside = (lot.inside.length === 0 ? wordsIn(lot, at, ink) : null) ?? list(lot, at, ink, shade, path)
      come(box(at.x, at.y, at.width, at.height, 5, `fill="${fill}"`) + inside)
    }
  }
  place(lots, { x: 0, y: 0, width, height }, null, [], 0)

  // The list: number, name, value, and the group it is in.
  if (rows.length > MOST_LISTED) return null
  let y = height + (rows.length > 0 ? 14 : 0)
  // Two side by side where each fits in half the width.
  const contents = (lot: Lot): string => lot.inside.map(one => `${flat(one.name)} ${write(one.value)}${one.inside.length > 0 ? ` (${contents(one)})` : ''}`).join(', ')
  const told = rows.map(({ mark, lot, path, color }) => ({ mark, color, name: wrap(flat(lot.name), width - 110, NOTE, 4, true), value: write(lot.value), more: [lot.inside.length > 0 ? contents(lot) : '', path.length > 0 ? `in ${path.join(' › ')}` : ''].filter(text => text !== '').join(', ') }))
  const sizes = told.map(({ name, value, more }) => 22 + Math.max(...name.map(text => wide(text, NOTE, true))) + 7 + wide(value, NOTE) + (more === '' ? 0 : 9 + wide(more, NOTE)))
  const isPaired = told.length > 2 && sizes.every(size => size <= width / 2 - 10) && told.every(row => row.name.length === 1)
  told.forEach(({ mark, color, name, value, more }, at) => {
    const x = isPaired && at % 2 === 1 ? width / 2 : 0
    const fill = wash(paint, color, 0.3)
    let body = box(x, y, 16, 16, 4, `fill="${fill}"`) + (mark === '' ? '' : words(x + 8, y + 8, mark, { size: mark.length > 1 ? 10.5 : NOTE, color: inkFor(paint.text, fill), bold: true, at: 'middle' }))
    name.forEach((text, by) => (body += words(x + 22, y + 8 + by * 15, text, { size: NOTE, color: paint.text, bold: true })))
    const after = x + 22 + wide(name.at(-1)!, NOTE, true) + 7
    const down = y + (name.length - 1) * 15
    body += words(after, down + 8, value, { size: NOTE, color: paint.text })
    let used = name.length * 15
    if (more !== '') {
      const start = after + wide(value, NOTE) + 9
      if (start + wide(more, NOTE) <= x + (isPaired ? width / 2 : width)) body += words(start, down + 8, more, { size: NOTE, color: paint.quiet })
      else {
        const text = wrap(more, width - 22, NOTE, 6)
        text.forEach((one, by) => (body += words(22, down + 23 + by * 15, one, { size: NOTE, color: paint.quiet })))
        used += text.length * 15
      }
    }
    shapes.push(part(at, told.length, body))
    if (!isPaired || at % 2 === 1 || at === told.length - 1) y += used + 6
  })
  // What a list line had to cut would be told nowhere else.
  if (rows.length > 0 && shapes.slice(-rows.length).some(shape => shape.includes('…') && !told.some(row => `${row.name.join('')}${row.more}`.includes('…')))) return null

  const say = (lot: Lot): string => `${flat(lot.name)} ${write(lot.value)}${lot.inside.length > 0 ? `, made up of ${lot.inside.map(say).join(', ')}` : ''}`
  return { body: shapes.join(''), width, height: rows.length > 0 ? y - 5 : height, count: plural(leaves.length, 'part'), say: lots.map(say).join('. ') }
}

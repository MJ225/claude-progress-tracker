// Sankey charts: what flows from where to where, as bands as wide as their value.
import { box, inkFor, n, part, path, plainNumber, plural, shortNumbers, stack, wide, words, wrap } from './pen'
import type { Drawn, Pen } from './pen'
import type { Script } from './source'

/** `isPassed`: no part of the chart, only the place where a band goes by a column it has nothing to do with. */
type Knot = { isPassed?: true; name: string; column: number; value: number; y: number; high: number; color: string }
type Band = { from: Knot; to: Knot; value: number }

/** One line of values parted by commas, some of them in quotes. */
const cellsIn = (line: string) => [...line.matchAll(/\s*(?:"((?:[^"]|"")*)"|([^,]*))\s*(?:,|$)/g)].map(found => (found[1]?.replace(/""/g, '"') ?? found[2] ?? '').trim())

/**
 * Puts each column in an order in which few bands cross. From left to right, a part goes where its feeders are on
 * average. Then two neighbours change places wherever that leaves less crossing, by the size of what crosses.
 */
function order(columns: readonly Knot[][], bands: readonly Band[]) {
  // How far down its column a part stands, from 0 to 1. Columns of any length compare that way.
  const down = new Map<Knot, number>()
  const place = (column: Knot[]) => column.forEach((one, at) => down.set(one, (at + 0.5) / column.length))
  const others = new Map<Knot, { knot: Knot; value: number; isBefore: boolean }[]>()
  for (const { from, to, value } of bands) {
    others.set(from, [...(others.get(from) ?? []), { knot: to, value, isBefore: false }])
    others.set(to, [...(others.get(to) ?? []), { knot: from, value, isBefore: true }])
  }
  for (const column of columns) {
    const wanted = new Map(column.map((one, at) => {
      const feeders = others.get(one)!.filter(other => other.isBefore)
      const total = feeders.reduce((sum, { value }) => sum + value, 0)
      return [one, total > 0 ? feeders.reduce((sum, { knot, value }) => sum + down.get(knot)! * value, 0) / total : (at + 0.5) / column.length]
    }))
    column.sort((one, other) => wanted.get(one)! - wanted.get(other)!)
    place(column)
  }
  /** What crosses between two parts when `upper` stands over `lower`. */
  const tangle = (upper: Knot, lower: Knot) => {
    let sum = 0
    for (const one of others.get(upper)!) for (const other of others.get(lower)!)
      if (one.isBefore === other.isBefore && down.get(one.knot)! > down.get(other.knot)!) sum += Math.min(one.value, other.value)
    return sum
  }
  for (let round = 0, isBetter = true; isBetter && round < 12; round += 1) {
    isBetter = false
    for (const column of columns) for (let at = 1; at < column.length; at += 1) {
      const [upper, lower] = [column[at - 1]!, column[at]!]
      if (tangle(lower, upper) >= tangle(upper, lower)) continue
      column.splice(at - 1, 2, lower, upper)
      place(column)
      isBetter = true
    }
  }
}

export function drawSankey(pen: Pen, { lines }: Script): Drawn {
  const knots = new Map<string, Knot>()
  const bands: Band[] = []
  const knot = (name: string) => {
    if (!knots.has(name)) knots.set(name, { name, column: 0, value: 0, y: 0, high: 0, color: '' })
    return knots.get(name)!
  }
  for (const line of lines) {
    const [from, to, value, ...more] = cellsIn(line)
    // A thousands comma would make 1,200 a 1.
    if (more.some(cell => cell !== '')) return null
    if (!from || !to || from === to || !(Number(value) > 0)) return null
    bands.push({ from: knot(from), to: knot(to), value: Number(value) })
  }
  const all = [...knots.values()]
  if (bands.length === 0 || all.length > 26) return null
  // Each stands one column after the last that feeds it. Where that never settles, something flows round in a ring.
  for (let round = 0; ; round += 1) {
    if (round > all.length) return null
    let isDone = true
    for (const { from, to } of bands) if (to.column <= from.column) {
      to.column = from.column + 1
      isDone = false
    }
    if (isDone) break
  }
  // One that nothing feeds stands just before what it feeds itself.
  for (const one of all) if (!bands.some(band => band.to === one)) one.column = Math.min(...bands.filter(band => band.from === one).map(band => band.to.column)) - 1
  const last = Math.max(...all.map(one => one.column))
  const sum = (list: Band[]) => list.reduce((total, band) => total + band.value, 0)
  // A band that goes further than the next column gets a lane of its own through each one between.
  const lanes = new Map<Band, Band[]>()
  const passed: Knot[] = []
  for (const band of bands) {
    const stops = [band.from]
    for (let column = band.from.column + 1; column < band.to.column; column += 1) {
      const place: Knot = { isPassed: true, name: '', column, value: band.value, y: 0, high: 0, color: '' }
      passed.push(place)
      stops.push(place)
    }
    stops.push(band.to)
    lanes.set(band, stops.slice(1).map((to, at) => ({ from: stops[at]!, to, value: band.value })))
  }
  const pieces = [...lanes.values()].flat()
  const [out, into] = [(one: Knot) => pieces.filter(band => band.from === one), (one: Knot) => pieces.filter(band => band.to === one)]
  all.forEach((one, at) => {
    one.value = Math.max(sum(out(one)), sum(into(one)))
    one.color = pen.color(at)
  })
  const columns = Array.from({ length: last + 1 }, (_, at) => [...all, ...passed].filter(one => one.column === at))
  const { paint } = pen
  const width = Math.min(pen.room, 680)
  const short = shortNumbers(all.map(one => one.value))
  const ends = Math.max(...columns[last]!.map(one => Math.min(130, wide(one.name)) + 8 + wide(short(one.value), 12, true))) + 10
  const bar = 12
  const step = (width - ends - bar) / last
  if (step < 100) return null
  const gap = 14
  const most = Math.max(...columns.map(column => column.length))
  const high = Math.max(170, Math.min(420, most * 44))
  const scale = Math.min(...columns.map(column => (high - gap * (column.length - 1)) / column.reduce((total, one) => total + one.value, 0)))
  if (!(scale > 0)) return null
  for (const one of [...all, ...passed]) one.high = Math.max(one.isPassed ? 1 : 2, one.value * scale)
  order(columns, pieces)
  // Name and value on one line where there is room, else the value under the name.
  const labels = new Map(all.map(one => {
    const space = one.column === last ? ends - 8 : step - bar - 14
    const value = short(one.value)
    const isOneLine = wide(one.name) + 6 + wide(value, 12, true) <= space
    return [one, { isOneLine, value, lines: isOneLine ? [one.name] : wrap(one.name, space, 12, 2) }]
  }))
  // A name that is not there in full may be taken for another.
  if ([...labels.values()].some(label => !label.isOneLine && label.lines.some(line => line.endsWith('…')))) return null
  // Every column stands in the middle, its parts as far from each other as their words need.
  const room = (one: Knot) => {
    const label = labels.get(one)
    return Math.max(label ? (label.isOneLine ? 16 : (label.lines.length + 1) * 16) : 0, one.high)
  }
  const longest = Math.max(...columns.map(column => column.reduce((total, one) => total + room(one) + gap, -gap)))
  for (const column of columns) {
    let y = (longest - column.reduce((total, one) => total + room(one) + gap, -gap)) / 2
    for (const one of column) {
      one.y = y + room(one) / 2
      y += room(one) + gap
    }
  }
  const x = (one: Knot) => one.column * step
  // Where on its two bars the upper edge of each band is: bands leave and arrive in the order of what they lead to.
  const edges = new Map(pieces.map(band => [band, { start: 0, stop: 0 }]))
  for (const one of [...all, ...passed]) for (const [side, list, far] of [['start', out(one), 'to'], ['stop', into(one), 'from']] as const) {
    let y = one.y - one.high / 2
    for (const band of [...list].sort((a, b) => a[far].y - b[far].y)) {
      edges.get(band)![side] = y
      y += band.value * scale
    }
  }
  const soft = bands.map(band => {
    const thick = Math.max(1, band.value * scale)
    // One shape for the whole way, its upper edge there and its lower edge back.
    const over: string[] = []
    const under: string[] = []
    const way = lanes.get(band)!
    way.forEach((piece, at) => {
      const { start, stop } = edges.get(piece)!
      const [from, to] = [x(piece.from) + bar, x(piece.to)]
      const bend = (to - from) * 0.45
      over.push(`${at === 0 ? 'M' : 'L'}${n(from)} ${n(start)}C${n(from + bend)} ${n(start)} ${n(to - bend)} ${n(stop)} ${n(to)} ${n(stop)}`)
      under.unshift(`${at === way.length - 1 ? 'v' + n(thick) : `L${n(to)} ${n(stop + thick)}`}C${n(to - bend)} ${n(stop + thick)} ${n(from + bend)} ${n(start + thick)} ${n(from)} ${n(start + thick)}`)
    })
    return part(band.from.column, last + 1, path(`${over.join('')}${under.join('')}Z`, `fill="${band.from.color}" fill-opacity="0.2"`), 'trace')
  }).join('')
  const bars = all.map(one => {
    const { isOneLine, lines: name, value } = labels.get(one)!
    const left = x(one) + bar + 6
    const ink = { color: inkFor(paint.text, paint.card) }
    return part(one.column, last + 1, box(x(one), one.y - one.high / 2, bar, one.high, 3, `fill="${one.color}"`)
      + (isOneLine ? words(left, one.y, name[0]!, ink) + words(left + wide(name[0]!) + 6, one.y, value, { ...ink, bold: true })
        : stack(left, one.y - 8, name, ink) + words(left, one.y - 8 + (name.length + 1) * 7.8, value, { ...ink, bold: true })))
  }).join('')
  return {
    body: soft + bars, width, height: longest, count: plural(bands.length, 'flow'),
    say: bands.map(band => `${band.from.name} to ${band.to.name}: ${plainNumber(band.value)}`).join('. '),
  }
}

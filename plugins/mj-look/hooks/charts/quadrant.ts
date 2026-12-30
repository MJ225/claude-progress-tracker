// Draws a quadrant chart: four tinted fields, and every point as a dot with its name beside it.
import { inkOn } from '../color'
import type { Hex } from '../color'
import { box, cut, dot, inkFor, n, outline, part, passes, path, plural, stack, tip, wash, wide, words, wrap } from './pen'
import type { Drawn, Pen } from './pen'
import { plain } from './source'
import type { Script } from './source'

type Point = { name: string; x: number; y: number }
type Axis = { low: string; high: string }
type Chart = { x?: Axis; y?: Axis; fields: (string | undefined)[]; points: Point[] }
/** Points on one and the same spot share a dot. */
type Spot = { x: number; y: number; members: number[]; color: Hex; radius: number }
type Label = { left: number; top: number; width: number; height: number; at: 'start' | 'middle' | 'end'; lead?: Line }
type Line = readonly [readonly [number, number], readonly [number, number]]

// Up to here a dot can still be found by its number at 420, and the list under the chart stays short.
const MOST_POINTS = 32
const DOT = 5.5
/** Between the edge of a field and the lowest or highest value, so that no dot hangs over it. */
const INSET = 11
const LINE = 14.3

const STYLES = String.raw`(?:\s*(?:color|radius|stroke-color|stroke-width)\s*:\s*[^,:\s][^,:]*(?:,|$))+`
const POINT = new RegExp(String.raw`^\s*(.+?)\s*(?::::\s*[\w-]+\s*)?:\s*\[\s*(\d*\.?\d+|\d+\.)\s*,\s*(\d*\.?\d+|\d+\.)\s*\]\s*(?:${STYLES})?$`)
const CLASS = new RegExp(String.raw`^\s*classDef\s+[\w-]+\s+${STYLES}$`)

function read(script: Script): Chart | null {
  const chart: Chart = { fields: [undefined, undefined, undefined, undefined], points: [] }
  if (script.head !== '') return null
  for (const line of script.lines) {
    const point = POINT.exec(line)
    const [, axis, ends] = /^\s*([xy])-axis\s+(.+)$/i.exec(line) ?? []
    const [, field, named] = /^\s*quadrant-([1-4])\s+(.+)$/i.exec(line) ?? []
    if (point) {
      const [name, x, y] = [plain(point[1]!), Number(point[2]), Number(point[3])]
      if (name === '' || !(x <= 1 && y <= 1) || chart.points.length === MOST_POINTS) return null
      chart.points.push({ name, x, y })
    } else if (axis !== undefined) {
      const key = axis.toLowerCase() === 'x' ? 'x' : 'y'
      const [low = '', high = '', ...rest] = ends!.split(/\s*--+>\s*/).map(plain)
      if (chart[key] || low === '' || rest.length > 0) return null
      chart[key] = { low, high }
    } else if (field !== undefined) {
      const at = Number(field) - 1
      if (chart.fields[at] !== undefined || plain(named!) === '') return null
      chart.fields[at] = plain(named!)
    } else if (!CLASS.test(line)) return null
  }
  return chart.points.length > 0 || chart.fields.some(name => name !== undefined) ? chart : null
}

const isApart = (one: Label, other: Label, space: number) =>
  one.left + one.width + space <= other.left || other.left + other.width + space <= one.left || one.top + one.height + space <= other.top || other.top + other.height + space <= one.top

const radiusOf = (spot: Spot) => spot.radius + (spot.members.length > 1 ? 3 : 0)

/** How far a dot's middle is from the words. */
const farFrom = (label: Label, x: number, y: number) =>
  Math.hypot(Math.max(label.left - x, 0, x - label.left - label.width), Math.max(label.top - y, 0, y - label.top - label.height))

/** How far a spot is from a line. */
const offLine = ([[ax, ay], [bx, by]]: Line, x: number, y: number) => {
  const long = (bx - ax) ** 2 + (by - ay) ** 2 || 1
  const along = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / long))
  return Math.hypot(ax + (bx - ax) * along - x, ay + (by - ay) * along - y)
}
const side = ([[ax, ay], [bx, by]]: Line, [x, y]: readonly [number, number]) => Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax))
const isCrossed = (one: Line, other: Line) => side(one, other[0]) !== side(one, other[1]) && side(other, one[0]) !== side(other, one[1])
const isStruck = (label: Label, line: Line) => passes([label.left + label.width / 2, label.top + label.height / 2, label.width + 2, label.height], line[0], line[1])
const isFree = (one: Label, other: Label) => isApart(one, other, 3) && !(one.lead && isStruck(other, one.lead)) && !(other.lead && isStruck(one, other.lead)) && !(one.lead && other.lead && isCrossed(one.lead, other.lead))

/** A clear place beside its dot for each label, or null when there is none for all. */
function placed(spots: readonly Spot[], sizes: readonly (readonly [number, number])[], [left, top, right, bottom]: readonly [number, number, number, number], [across, middle]: readonly [number, number], hasLeads: boolean): Label[] | null {
  const choices = spots.map((spot, at) => {
    const [width, height] = sizes[at]!
    const radius = radiusOf(spot)
    const [near, slant] = [radius + 4, radius * 0.7 + 2.5]
    const startOf = (way: number, by: number) => (way > 0 ? spot.x + by : spot.x - by - width)
    const all: Label[] = [1, -1].flatMap(side => [
      { left: startOf(side, near), top: spot.y - height / 2 },
      { left: startOf(side, near - 1), top: spot.y - height + 5 },
      { left: startOf(side, near - 1), top: spot.y - 5 },
      { left: startOf(side, slant), top: spot.y - slant - height },
      { left: startOf(side, slant), top: spot.y + slant },
    ].map(place => ({ ...place, width, height, at: side > 0 ? 'start' as const : 'end' as const })))
    for (const top of [spot.y - radius - 2 - height, spot.y + radius + 2]) all.splice(top < spot.y ? 6 : 7, 0, { left: spot.x - width / 2, top, width, height, at: 'middle' })
    // Words over the gap between two fields only where nothing else is left.
    const isSplit = (label: Label) => Number(label.left < across + 3 && label.left + label.width > across - 3 || label.top < middle + 3 && label.top + label.height > middle - 3)
    const close = all.sort((a, b) => isSplit(a) - isSplit(b)).filter(label => label.left >= left && label.top >= top && label.left + width <= right && label.top + height <= bottom
      && spots.every((other, place) => place === at || farFrom(label, other.x, other.y) >= Math.max(radiusOf(other) + 2.5, farFrom(label, spot.x, spot.y) + 1)))
    if (!hasLeads) return close
    // In a crowd a number stands further off, tied to its dot by a thin line.
    const led = [20, 30, 42].flatMap(away => Array.from({ length: 16 }, (_, turn): Label => {
      const [dx, dy] = [Math.sin((turn * Math.PI) / 8), -Math.cos((turn * Math.PI) / 8)]
      const [x, y] = [spot.x + dx * (away + width / 2), spot.y + dy * (away + height / 2)]
      return { left: x - width / 2, top: y - height / 2, width, height, at: 'middle', lead: [[spot.x + dx * (radius + 1), spot.y + dy * (radius + 1)], [x - dx * (width / 2 + 1), y - dy * (height / 2 - 1)]] }
    })).filter(label => label.left >= left && label.top >= top && label.left + width <= right && label.top + height <= bottom
      && spots.every((other, place) => place === at || farFrom(label, other.x, other.y) >= radiusOf(other) + 3 && offLine(label.lead!, other.x, other.y) >= radiusOf(other) + 1.5))
    return [...close, ...led]
  })
  // The dot with the fewest places goes first; a wrong turn is taken back, but not for ever.
  const order = spots.map((_, at) => at).sort((a, b) => choices[a]!.length - choices[b]!.length || a - b)
  const found: Label[] = []
  let tries = 0
  const settle = (step: number): boolean => {
    if (step === order.length) return true
    for (const label of choices[order[step]!]!) {
      tries += 1
      if (tries > 1000) return false
      if (order.slice(0, step).some(other => !isFree(label, found[other]!))) continue
      found[order[step]!] = label
      if (settle(step + 1)) return true
    }
    return false
  }
  return settle(0) ? found : null
}

export function drawQuadrant(pen: Pen, script: Script): Drawn {
  const chart = read(script)
  if (!chart || pen.room < 280) return null
  const { paint } = pen
  const { points } = chart
  const colors = [0, 1, 2, 3].map(pen.color)
  const grounds = colors.map(color => wash(paint, color, 0.11))
  const hasPoints = points.length > 0
  const width = pen.room

  const rail = chart.y ? 24 : 0
  const [left, right] = [rail, width]
  const [half, across] = [(right - left) / 2, (left + right) / 2]
  const heads = chart.fields.map(name => (name === undefined ? [] : wrap(name, half - 26, hasPoints ? 12 : 14, 3, true)))
  const headHeight = (one: number, other: number) => (hasPoints ? Math.max(heads[one]!.length, heads[other]!.length) * 15.6 + (heads[one]!.length + heads[other]!.length > 0 ? 12 : 0) : 0)
  const [upper, lower] = [headHeight(0, 1), headHeight(2, 3)]

  const spotsAt = (tall: number): Spot[] => {
    const spots: Spot[] = []
    points.forEach((point, at) => {
      const x = left + INSET + point.x * (right - left - INSET * 2)
      const y = upper + INSET + (1 - point.y) * (tall - INSET * 2)
      const same = spots.find(spot => Math.hypot(spot.x - x, spot.y - y) < 1)
      // A point right on a middle line belongs to no field, so it takes no field's colour.
      const field = point.x === 0.5 || point.y === 0.5 ? null : point.y > 0.5 ? (point.x > 0.5 ? 0 : 1) : point.x > 0.5 ? 3 : 2
      if (same) same.members.push(at)
      else spots.push({ x, y, members: [at], color: field === null ? paint.text : colors[field]!, radius: DOT })
    })
    // Where dots would cover each other they are all smaller.
    const isCrowded = spots.some((spot, at) => spots.slice(at + 1).some(other => Math.hypot(spot.x - other.x, spot.y - other.y) < 8))
    return isCrowded ? spots.map(spot => ({ ...spot, radius: 3.8 })) : spots
  }
  const edges = (tall: number) => [left + 5, upper + 3, right - 5, upper + tall - 3] as const

  // First with every name at its dot, on a taller field if need be; else with numbers and a list.
  const sizes = width > 520 ? [330, 400, 480] : [300, 380, 460]
  const tries = hasPoints ? sizes.flatMap(tall => [150, 96].map(room => {
    const spots = spotsAt(tall)
    const names = spots.map(spot => spot.members.flatMap(at => wrap(points[at]!.name, room, 11, 3)))
    return { tall, spots, names }
  })) : []
  let [tall, spots, names]: [number, Spot[], string[][]] = [hasPoints ? sizes[0]! : width > 520 ? 240 : 220, [], []]
  let labels: Label[] | null = []
  for (const one of tries) {
    [tall, spots, names] = [one.tall, one.spots, one.names]
    const isCut = names.some(lines => lines.some(line => line.endsWith('…')))
    labels = isCut ? null : placed(spots, names.map(lines => [Math.max(...lines.map(line => wide(line, 11))), lines.length * LINE] as const), edges(tall), [across, upper + tall / 2], false)
    if (labels) break
  }
  const hasKey = labels === null
  let isInside = false
  if (hasKey) {
    for (const size of sizes) {
      [tall, spots] = [size, spotsAt(size)]
      isInside = spots.every((spot, at) => spot.members.length === 1 && spots.slice(at + 1).every(other => Math.hypot(spot.x - other.x, spot.y - other.y) > 18.5))
      names = spots.map(spot => [spot.members.map(at => at + 1).join(', ')])
      labels = isInside ? [] : placed(spots, names.map(lines => [wide(lines[0]!, 11, true), LINE] as const), edges(tall), [across, upper + tall / 2], true)
      if (labels) break
    }
  }
  if (!labels) return null

  const foot = upper + tall + lower
  const middle = upper + tall / 2
  const parts: string[] = []
  // Top right, top left, bottom left, bottom right, as the fields are numbered.
  heads.forEach((lines, at) => {
    const [isRight, isTop] = [at === 0 || at === 3, at < 2]
    const [x, y] = [isRight ? across + 1.5 : left, isTop ? 0 : middle + 1.5]
    const high = isTop ? middle - 1.5 : foot - middle - 1.5
    const ink = inkFor(colors[at]!, grounds[at]!)
    const head = hasPoints
      ? stack(x + 12, isTop ? 6 + upper / 2 : foot - 6 - lower / 2, lines, { color: ink, bold: true })
      : stack(x + (half - 1.5) / 2, y + high / 2, lines, { size: 14, color: ink, bold: true, at: 'middle' })
    parts.push(box(x, y, half - 1.5, high, 10, `fill="${grounds[at]!}"`) + (lines.length > 0 ? head : ''))
  })

  // An axis is an arrow from its low end to its high end, with a name at either.
  const axis = ({ low, high }: Axis, long: number, place: (x: number, y: number) => readonly [number, number], turn: string) => {
    const room = high === '' ? long - 40 : long / 2 - 16
    const [first, last] = [cut(low.replace(/\n/g, ' '), room, 11), cut(high.replace(/\n/g, ' '), room, 11)]
    const [from, to] = [wide(first, 11) + 8, long - (last === '' ? 2 : wide(last, 11) + 8)]
    const [start, end] = [place(from, 0), place(to, 0)]
    const line = to - from < 14 ? '' : path(`M${n(start[0])} ${n(start[1])}L${n((start[0] + end[0] * 9) / 10)} ${n((start[1] + end[1] * 9) / 10)}L${n(end[0])} ${n(end[1])}`, outline(paint.quiet, 1)) + tip(start, end, '>', paint.quiet)
    const at = (x: number, text: string, side: 'start' | 'end') => {
      const [px, py] = place(x, 0)
      return text === '' ? '' : words(0, 0, text, { size: 11, color: paint.quiet, at: side, more: ` transform="translate(${n(px)} ${n(py)})${turn}"` })
    }
    return line + at(0, first, 'start') + at(long, last, 'end')
  }
  let height = foot
  if (chart.x) {
    height += 24
    parts.push(axis(chart.x, right - left - 8, (x, y) => [left + 4 + x, foot + 14 + y], ''))
  }
  if (chart.y) parts.push(axis(chart.y, foot - 8, (x, y) => [8 + y, foot - 4 - x], ' rotate(-90)'))

  const inks = inkFor(paint.text, ...grounds)
  spots.forEach((spot, at) => {
    const label = labels![at]
    const count = spot.members.length
    const mark = isInside
      ? dot(spot.x, spot.y, 9, `fill="${spot.color}"`) + words(spot.x, spot.y, names[at]![0]!, { size: 10.5, color: inkOn(spot.color), bold: true, at: 'middle' })
      : dot(spot.x, spot.y, spot.radius, `fill="${spot.color}" stroke="${paint.card}" stroke-width="${spot.radius < DOT ? 0.8 : 1.5}"`) + (count > 1 ? dot(spot.x, spot.y, spot.radius + 2.2, outline(spot.color, 1.2)) : '')
    const x = !label ? 0 : label.at === 'start' ? label.left : label.at === 'end' ? label.left + label.width : label.left + label.width / 2
    parts.push((label?.lead ? path(`M${label.lead.map(([px, py]) => `${n(px)} ${n(py)}`).join('L')}`, outline(paint.quiet, 1)) : '') + mark + (label ? stack(x, label.top + label.height / 2, names[at]!, { size: 11, color: inks, bold: hasKey, at: label.at }) : ''))
  })

  if (hasKey) {
    const longest = Math.max(...points.map(point => wide(point.name.replace(/\n/g, ' '))))
    const columns = Math.max(1, Math.min(3, Math.floor(width / Math.max(130, Math.min(longest + 40, width)))))
    const room = width / columns
    const deep = Math.ceil(points.length / columns)
    const lines = points.map(point => wrap(point.name.replace(/\n/g, ' '), room - 40, 12, 2))
    const high = Math.max(...lines.map(one => one.length)) * 15.6 + 5
    points.forEach((_, at) => {
      const [x, y] = [Math.floor(at / deep) * room, height + 12 + (at % deep) * high + high / 2]
      const { color } = spots.find(spot => spot.members.includes(at))!
      parts.push(dot(x + 12, y, 9, `fill="${color}"`) + words(x + 12, y, String(at + 1), { size: 10.5, color: inkOn(color), bold: true, at: 'middle' }) + stack(x + 28, y, lines[at]!, { color: paint.text }))
    })
    height += 14 + deep * high
  }

  const flat = (text: string) => text.replace(/\n/g, ' ')
  const [topRight, topLeft, bottomLeft, bottomRight] = chart.fields
  const told = [
    ...([['Across', chart.x], ['Up', chart.y]] as const).flatMap(([way, ends]) => (ends ? [`${way}: ${flat(ends.low)}${ends.high === '' ? '' : ` to ${flat(ends.high)}`}`] : [])),
    ...([['Top right', topRight], ['Top left', topLeft], ['Bottom left', bottomLeft], ['Bottom right', bottomRight]] as const).flatMap(([where, name]) => (name === undefined ? [] : [`${where}: ${flat(name)}`])),
    ...points.map(({ name, x, y }) => `${flat(name)} at ${x} across, ${y} up`),
  ]
  const count = hasPoints ? plural(points.length, 'point') : plural(chart.fields.filter(name => name !== undefined).length, 'quadrant')
  return { body: parts.map((one, at) => part(at, parts.length, one)).join(''), width, height, count, say: `${told.join('. ')}.` }
}

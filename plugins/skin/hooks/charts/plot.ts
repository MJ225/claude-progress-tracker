// XY charts: bars and lines on one scale, upright or lying, each value written where there is room for it.
import type { Hex } from '../color'
import { inkOn, mix } from '../color'
import { axisNumbers, box, dot, inkFor, marks, n, outline, part, passes, path, plainNumber, plural, shortNumbers, stack, wash, wide, words, wrap } from './pen'
import type { Drawn, Pen } from './pen'
import { plain, split } from './source'
import type { Script } from './source'

type Point = { value: number; tag: string }
type Series = { isBar: boolean; name: string; points: Point[] }
type Range = { from: number; to: number }
type Table = { isLying: boolean; across: string; names: string[] | null; range: Range | null; up: string; limits: Range | null; series: Series[] }
type Spot = { x: number; y: number; width: number; height: number }

// Six lines or five bars side by side can still be told apart; a bar thinner than 5 px has no length one could compare.
const MOST_LINES = 6
const MOST_BARS = 5
const THINNEST = 5
/** More bars than this in a colour each would be a jumble. */
const MOST_HUES = 8
/** How much of a line's colour lies under it. */
const SOFT = 0.13

const NUMBER = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?'
const RANGE = new RegExp(`^(.*?)\\s*(?<![\\d.])(${NUMBER})\\s*-->\\s*(${NUMBER})$`)
const VALUE = new RegExp(`^(${NUMBER})\\s*("[^"]*"|'[^']*')?$`)
/** The entries of a list. A comma after the last one is no gap, for nothing stands behind it. */
const entries = (list: string) => {
  const parts = split(list, ',').map(one => one.trim())
  return parts.length > 1 && parts.at(-1) === '' ? parts.slice(0, -1) : parts
}
const flat = (text: string) => plain(text).replace(/\s*\n\s*/g, ' ')
/** A name is in quotes or has none in it. */
const isName = (text: string) => /^(?:"[^"]*"|[^"[\]]*)$/.test(text.trim())

function tableOf({ head, lines, settings }: Script): Table | null {
  const way = head.trim().toLowerCase()
  if (!['', 'horizontal', 'vertical'].includes(way)) return null
  const isLying = way === '' ? /chartOrientation["']?\s*:\s*["']?horizontal/i.test(settings) : way === 'horizontal'
  const table: Table = { isLying, across: '', names: null, range: null, up: '', limits: null, series: [] }
  const rangeOf = (text: string): { title: string; range: Range } | null => {
    const [, title, from, to] = RANGE.exec(text) ?? []
    const range = { from: Number(from), to: Number(to) }
    return title !== undefined && isName(title) && range.from < range.to ? { title: flat(title), range } : null
  }
  const seen = new Set<string>()
  // A list may go over several lines.
  const whole = lines.join('\n').replace(/"[^"]*"|\[|\]|\n/g, (() => {
    let depth = 0
    return (found: string) => {
      depth += found === '[' ? 1 : found === ']' ? -1 : 0
      return found === '\n' && depth > 0 ? ' ' : found
    }
  })())
  for (const line of whole.split('\n')) {
    const [, word, rest] = /^\s*(x-axis|y-axis|bar|line)(?![\w-])\s*(.*?)\s*$/.exec(line) ?? []
    if (word === undefined || rest === undefined) return null
    if (word === 'bar' || word === 'line') {
      const [, name, list] = /^("[^"]*"|[^"[\]]*?)\s*\[(.*)\]$/.exec(rest) ?? []
      if (name === undefined || list === undefined) return null
      const points = entries(list).map(one => VALUE.exec(one)).map(found => (found ? { value: Number(found[1]), tag: flat(found[2] ?? '') } : null))
      // With a gap in the row, those after it would stand under the wrong name.
      if (points.some(point => point === null || Math.abs(point.value) > 1e15)) return null
      table.series.push({ isBar: word === 'bar', name: flat(name), points: points as Point[] })
      continue
    }
    if (seen.has(word)) return null
    seen.add(word)
    if (word === 'x-axis') {
      const [, title, list] = /^("[^"]*"|[^"[\]]*?)\s*\[(.*)\]$/.exec(rest) ?? []
      if (title !== undefined && list !== undefined) {
        const names = entries(list)
        if (!names.every(isName) || names.some(name => plain(name) === '')) return null
        Object.assign(table, { across: flat(title), names: names.map(plain) })
        continue
      }
    }
    if (rest.includes('-->')) {
      const found = rangeOf(rest)
      if (!found) return null
      Object.assign(table, word === 'x-axis' ? { across: found.title, range: found.range } : { up: found.title, limits: found.range })
    } else if (!isName(rest)) return null
    else Object.assign(table, word === 'x-axis' ? { across: flat(rest) } : { up: flat(rest) })
  }
  const { series, names, limits } = table
  const most = Math.max(0, ...series.map(one => one.points.length))
  if (most === 0 || (names && names.length < most) || (table.range && most < 2)) return null
  if (limits && series.some(one => one.points.some(({ value }) => value < limits.from || value > limits.to))) return null
  if (series.filter(one => one.isBar).length > MOST_BARS || series.filter(one => !one.isBar).length > MOST_LINES) return null
  return table
}

/** Years are written without a comma. */
const isYears = ({ from, to }: Range) => from >= 1500 && to <= 2200 && Number.isInteger(from) && Number.isInteger(to)

const meets = (one: Spot, other: Spot, air = 0) =>
  Math.abs(one.x - other.x) < (one.width + other.width) / 2 + air && Math.abs(one.y - other.y) < (one.height + other.height) / 2 + air

/** Whether `lines` say all of `text`, with nothing cut off. */
const isWhole = (lines: readonly string[], text: string) => lines.join('').replace(/\s/g, '') === text.replace(/\s/g, '')

const NOTE = 11
const LINE = 14
const SWING = Math.SQRT1_2

export function drawPlot(pen: Pen, script: Script): Drawn {
  const table = tableOf(script)
  if (!table) return null
  return (table.isLying ? null : drawn(pen, table, false)) ?? drawn(pen, table, true)
}

function drawn(pen: Pen, table: Table, isLying: boolean): Drawn {
  const { paint, room } = pen
  const { series, limits, range, across, up } = table
  const bars = series.filter(one => one.isBar)
  const lines = series.filter(one => !one.isBar)
  // Only plain bars with names of their own may lie down where standing gives the names no room.
  if (isLying && !table.isLying && (lines.length > 0 || range || !table.names)) return null
  const all = series.flatMap(one => one.points)
  const values = all.map(point => point.value)
  const count = table.names?.length ?? Math.max(...series.map(one => one.points.length))
  const colorOf = (one: Series) => pen.color(series.indexOf(one))
  // In a skin with colours for the parts of a chart, a few named bars have one each.
  const isMany = paint.design !== undefined && series.length === 1 && bars.length === 1 && table.names !== null && count <= MOST_HUES
  const hueOf = (one: Series, at: number) => (isMany ? pen.color(at) : colorOf(one))

  // The scale. Bars start from nothing unless the chart says otherwise; lines alone may start nearer to their values.
  let [least, most] = [Math.min(...values), Math.max(...values)]
  if (bars.length > 0 || (least > 0 && least < most / 2)) least = Math.min(0, least)
  if (bars.length > 0 || (most < 0 && most > least / 2)) most = Math.max(0, most)
  const round = marks(least, most, 4)
  const [low, high] = limits ? [limits.from, limits.to] : [round[0]!, round.at(-1)!]
  if (!(high > low) || values.some(value => value < low || value > high)) return null

  // The names of the places along the other axis: as given, or the numbers of a range.
  const spread = (at: number) => (range ? range.from + ((range.to - range.from) * at) / (count - 1) : at + 1)
  const line = range ?? { from: 1, to: count }
  const write = (value: number) => (isYears(line) ? String(value) : plainNumber(value))
  const isTidy = Array.from({ length: count }, (_, at) => spread(at)).every(value => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6 * Math.max(1, Math.abs(value)))
  const given = table.names ?? (isTidy ? Array.from({ length: count }, (_, at) => write(Number(spread(at).toPrecision(12)))) : null)

  const full = values.map(plainNumber)
  // Beyond twelve digits two different values would be written the same.
  if (new Set(full).size !== new Set(values).size) return null
  const widest = Math.max(...full.map(text => wide(text, NOTE)))
  const hasLoss = values.some(value => value < 0)
  const crowd = Math.max(1, bars.length)

  // Room for the plot itself: `along` runs from place to place, `long` from the lowest value to the highest.
  const ticksFor = (size: number, apartBy: (text: string) => number): { value: number; text: string }[] => {
    const inner = limits ? marks(low, high, 4).filter(mark => mark > low && mark < high) : round
    const wanted = limits ? [low, high, ...inner] : inner
    const texts = axisNumbers(wanted)
    const kept: { value: number; text: string }[] = []
    wanted.forEach((value, at) => {
      const text = texts[at]!
      if (kept.every(other => (Math.abs(other.value - value) / (high - low)) * size >= (apartBy(text) + apartBy(other.text)) / 2 + 4)) kept.push({ value, text })
    })
    return kept
  }
  const legendOf = series.filter(one => one.name !== '')
  let [left, top, slot, long] = [0, 0, 0, 0]
  let nameLines: string[][] | null = null
  let turnBy = 0
  let foot = 0
  // To the left of nothing, for the values of bars that go that way.
  let lossRoom = 0
  const upTitle = up === '' ? [] : wrap(up, room - 20, NOTE, 3)
  const acrossTitle = across === '' ? [] : wrap(across, room - 20, NOTE, 3)
  if (!isWhole(upTitle, up) || !isWhole(acrossTitle, across)) return null

  if (isLying) {
    const names = given ?? null
    // A range that isn't written place by place gets marks only where the chart stands upright.
    if (!names) return null
    const most = Math.min(room * 0.36, 190)
    nameLines = names.map(name => wrap(name, most, NOTE, 4))
    if (nameLines.some((text, at) => !isWhole(text, names[at]!))) return null
    lossRoom = hasLoss ? Math.max(...all.filter(point => point.value < 0).map(point => wide(point.tag === '' ? plainNumber(point.value) : `${point.tag} ${plainNumber(point.value)}`, NOTE))) + 6 : 0
    left = Math.max(...nameLines.flat().map(text => wide(text, NOTE))) + 10 + lossRoom
    slot = Math.max(...nameLines.map(text => text.length * LINE + 8), bars.length > 0 ? crowd * 17 + 11 : 28)
    top = acrossTitle.length * LINE + (acrossTitle.length > 0 ? 6 : 2)
    // A name on a point stands to its right.
    const tagRoom = Math.max(0, ...all.filter(point => point.tag !== '').map(point => wide(`${point.tag} ${plainNumber(point.value)}`, NOTE)))
    long = room - left - Math.min(room * 0.3, Math.max(widest, tagRoom)) - 10
    if (long < 110) return null
  } else {
    long = lines.length > 0 && bars.length + lines.length > 2 ? 250 : 210
    const numbers = ticksFor(long, () => 12)
    left = Math.max(...numbers.map(tick => wide(tick.text, NOTE))) + 10
    const slotFor = (from: number) => Math.min(bars.length > 0 ? crowd * 46 + 44 : 130, (room - from - 6) / count)
    slot = slotFor(left)
    top = upTitle.length * LINE + (upTitle.length > 0 ? 4 : 0) + 20
    if (given) {
      const flatNames = given.map(name => wrap(name, slot - 7, NOTE, 3))
      if (flatNames.every((text, at) => isWhole(text, given[at]!))) {
        nameLines = flatNames
        foot = Math.max(...flatNames.map(text => text.length)) * LINE + 8
      } else if (table.names) {
        if (lines.length === 0 && count <= 24) return null
        // Names written uphill: each ends under its place. The first may reach out to the left.
        const names = given.map(name => name.replace(/\n/g, ' '))
        const reach = Math.max(...names.map(name => wide(name, NOTE)))
        if (reach > 170) return null
        const out = (from: number, by: number) => Math.max(left, ...names.map((name, at) => wide(name, NOTE) * by - slotFor(from) * (at + 0.5) + 8))
        const slanted = out(out(left, SWING), SWING)
        turnBy = slotFor(slanted) >= 18 ? -45 : -90
        if (turnBy === -45) left = slanted
        slot = slotFor(left)
        if (slot < 14.5) return null
        nameLines = names.map(name => [name])
        foot = turnBy === -45 ? reach * SWING + 18 : reach + 12
      }
    }
    if (!nameLines) foot = LINE + 8
    if (slot < (bars.length > 0 ? crowd * THINNEST * 1.3 : 4)) return null
  }
  const wideAlong = slot * count
  const bottom = isLying ? top + wideAlong : top + long + (hasLoss ? 14 : 0)
  const reach = (value: number) => (isLying ? left + ((value - low) / (high - low)) * long : top + long - ((value - low) / (high - low)) * long)
  const along = (at: number) => (isLying ? top : left) + slot * (at + 0.5)
  const spotOf = (at: number, value: number): [number, number] => (isLying ? [reach(value), along(at)] : [along(at), reach(value)])
  const ticks = ticksFor(long, isLying ? text => wide(text, NOTE) + 8 : () => 12)
  const zero = Math.max(low, Math.min(high, 0))

  // Bars, side by side in their place. Behind a line they step back to a tint, so that the line is seen first.
  const isSoft = lines.length > 0
  const thick = Math.min(isLying ? 17 : 46, (slot * (count === 1 ? 0.6 : 0.76)) / crowd)
  const fillOf = (one: Series): Hex => (isSoft ? wash(paint, colorOf(one), 0.3) : colorOf(one))
  const blocks = bars.flatMap((one, by) => one.points.map((point, at) => {
    const middle = along(at) + (by - (bars.length - 1) / 2) * thick
    const [from, to] = [reach(zero), reach(point.value)]
    const [centre, size] = [(from + to) / 2, Math.abs(from - to)]
    const area: Spot = isLying ? { x: centre, y: middle, width: size, height: thick - 1.5 } : { x: middle, y: centre, width: thick - 1.5, height: size }
    return { one, point, at, middle, from, to, size, area }
  }))
  const tracks = lines.map(one => ({ one, points: one.points.map((point, at) => ({ point, at, spot: spotOf(at, point.value) })) }))
  const strokes = tracks.flatMap(({ points }) => points.slice(1).map((point, at) => [points[at]!.spot, point.spot] as const))
  const hasDots = slot >= 13

  // The words by the values. Each tries its places in turn and stays out where every one is taken.
  type Label = Spot & { lines: string[]; ink: Hex; isBold: boolean; isTurned: boolean; thread?: Spot }
  type Try = { x: number; y: number; side: 'start' | 'middle' | 'end'; isInside?: boolean; isTurned?: boolean; thread?: number }
  const [wideAll, limitY] = [isLying ? room : Math.max(left + wideAlong + 4, Math.min(room, left + wideAlong + 40)), bottom + (isLying ? 0 : 2)]
  // Not up among the title of the axis.
  const ceiling = isLying ? top - 2 : upTitle.length * LINE + (upTitle.length > 0 ? 2 : 0)
  const peak = Math.max(...values)
  const isLone = series.length === 1 && count > 2
  // Under a few lines alone lies a soft fill, and the words by them must read on it too.
  const isFilled = paint.design !== undefined && bars.length === 0 && lines.length <= 3 && !isLying
  const softOf = (one: Series) => mix(paint.card, colorOf(one), SOFT)
  const grounds = isFilled ? lines.map(softOf) : isSoft ? bars.map(fillOf) : []
  const settle = (write: (value: number) => string) => {
    const labels: Label[] = []
    let [missing, lost] = [0, 0]
    const put = (text: string[], ink: Hex, isBold: boolean, tries: readonly Try[], own?: Spot): boolean => {
      const [width, height] = [Math.max(...text.map(one => wide(one, NOTE, isBold))), text.length * LINE - 1]
      for (const { x, y, side, isInside = false, isTurned = false, thread } of tries) {
        const spot: Spot = isTurned ? { x, y: y - (side === 'middle' ? 0 : side === 'start' ? width / 2 : -width / 2), width: height, height: width } : { x: x + (side === 'start' ? width / 2 : side === 'end' ? -width / 2 : 0), y, width, height }
        if (spot.x - spot.width / 2 < left - (isLying ? lossRoom : 5) || spot.x + spot.width / 2 > wideAll || spot.y - spot.height / 2 < ceiling || spot.y + spot.height / 2 > limitY) continue
        if (isInside && own && (spot.width + 4 > own.width || spot.height + (isLying ? 1 : 4) > own.height)) continue
        // Words that stand further off hang on a thread to their point, which no other words may cross.
        const line: Spot | undefined = thread === undefined ? undefined : { x, y: (spot.y + height / 2 + thread) / 2, width: 1, height: thread - spot.y - height / 2 }
        if (labels.some(other => meets(spot, other, 2) || (other.thread && meets(spot, other.thread, 2)) || (line && meets(line, other, 2)))) continue
        // On a tint words may stand; on a solid bar only its own.
        if (!isSoft && !isInside && blocks.some(block => block.size > 0 && meets(spot, block.area, 1))) continue
        const grown = [spot.x, spot.y, spot.width + 3, spot.height + 1] as const
        if (strokes.some(([from, to]) => Math.max(from[0], to[0]) > spot.x - spot.width / 2 - 2 && Math.min(from[0], to[0]) < spot.x + spot.width / 2 + 2 && passes(grown, from, to))) continue
        if (tracks.some(track => track.points.some(point => meets(spot, { x: point.spot[0], y: point.spot[1], width: 7, height: 7 })))) continue
        const base = reach(zero)
        if (isLying ? Math.abs(spot.x - base) < spot.width / 2 : Math.abs(spot.y - base) < spot.height / 2) continue
        labels.push({ ...spot, lines: text, ink: isInside && !isSoft ? inkOn(ink) : inkFor(ink, paint.card, ...grounds), isBold, isTurned, ...(line ? { thread: line } : {}) })
        return true
      }
      return false
    }
    const isCrowded = !hasDots
    const dots = tracks.flatMap(({ one, points }) => points.map(({ point, at, spot }) => ({ one, point, at, spot, isEnd: at === 0 || at === points.length - 1, isPeak: point.value === Math.max(...one.points.map(other => other.value)) || point.value === Math.min(...one.points.map(other => other.value)) })))
    const weight = (one: (typeof dots)[number]) => (one.point.tag !== '' ? 0 : one.isPeak ? 1 : one.isEnd ? 2 : 3)
    for (const { one, point, spot: [x, y], isPeak, isEnd } of [...dots].sort((a, b) => weight(a) - weight(b))) {
      if (isCrowded && point.tag === '' && !isPeak && !isEnd) {
        missing += 1
        continue
      }
      const text = write(point.value)
      const places = (tall: number): Try[] => {
        const [above, below, right, before] = [{ x, y: y - 6 - tall / 2, side: 'middle' }, { x, y: y + 7 + tall / 2, side: 'middle' }, { x: x + 8, y, side: 'start' }, { x: x - 8, y, side: 'end' }] as const
        const corners = [{ x: x + 5, y: y - 5 - tall / 2, side: 'start' }, { x: x - 5, y: y - 5 - tall / 2, side: 'end' }, { x: x + 5, y: y + 5 + tall / 2, side: 'start' }, { x: x - 5, y: y + 5 + tall / 2, side: 'end' }] as const
        const off = point.tag === '' ? [] : [18, 34, 50, 66].map(more => ({ x, y: y - 6 - tall / 2 - more, side: 'middle' as const, thread: y - 6 }))
        return isLying ? [right, before, ...corners, above, below] : [above, below, ...corners, right, before, ...off]
      }
      const isStrong = isLone && point.value === peak
      if (point.tag !== '') {
        const both = [point.tag, text]
        const isPut = isLying
          ? put([both.join(' ')], colorOf(one), isStrong, places(LINE)) || put(both, colorOf(one), isStrong, places(LINE * 2))
          : put(both, colorOf(one), isStrong, places(LINE * 2)) || put([both.join(' ')], colorOf(one), isStrong, places(LINE))
        if (!isPut) lost += 1
      } else if (!put([text], colorOf(one), isStrong, places(LINE))) missing += 1
    }
    // One way for all bars reads calmest: flat past the end, flat at the foot, or turned. The others only help out where it fails.
    const ways = isLying ? ['past', 'near', 'foot'] as const : isSoft ? ['foot', 'past', 'turnedFoot', 'turnedPast'] as const : ['past', 'turnedPast', 'turnedFoot'] as const
    const before = [...labels]
    const unplaced = missing
    let kept = { labels: before, missing: unplaced, strays: Infinity }
    for (const wanted of blocks.length === 0 ? [] : ways) {
      labels.splice(0, labels.length, ...before)
      let [out, strays] = [0, 0]
      for (const { one, point, at, middle, from, to, area } of blocks) {
        const way = point.value < 0 || (point.value === 0 && high <= 0) ? -1 : 1
        const text = write(point.value)
        const spots: Record<'past' | 'near' | 'foot' | 'turnedPast' | 'turnedFoot', Try> = isLying
          ? {
              past: { x: to + way * 5, y: middle, side: way > 0 ? 'start' : 'end' }, near: { x: to - way * 6, y: middle, side: way > 0 ? 'end' : 'start', isInside: true }, foot: { x: from + way * 14, y: middle, side: way > 0 ? 'start' : 'end', isInside: true },
              turnedPast: { x: to, y: middle, side: 'middle', isTurned: true }, turnedFoot: { x: to, y: middle, side: 'middle', isTurned: true },
            }
          : {
              past: { x: middle, y: to - way * 9, side: 'middle' }, near: { x: middle, y: to + way * 11, side: 'middle', isInside: true }, foot: { x: middle, y: from - way * 20, side: 'middle', isInside: true },
              turnedPast: { x: middle, y: to - way * 5, side: way > 0 ? 'start' : 'end', isTurned: true }, turnedFoot: { x: middle, y: from - way * 15, side: way > 0 ? 'start' : 'end', isTurned: true, isInside: true },
            }
        const isStrong = isLone && point.value === peak
        const color = isSoft ? paint.text : hueOf(one, at)
        if (point.tag !== '' && put(isLying ? [`${point.tag} ${text}`] : [point.tag, text], color, isStrong, [isLying ? spots.past : { x: middle, y: to - way * 16, side: 'middle' }], area)) continue
        if (put([text], color, isStrong, [spots[wanted]], area)) continue
        strays += 1
        if (!put([text], color, isStrong, [spots.past, spots.near], area)) out += 1
      }
      if (out * 3 + strays < (kept.missing - unplaced) * 3 + kept.strays) kept = { labels: [...labels], missing: unplaced + out, strays }
    }
    return { labels: kept.labels, missing: kept.missing, lost }
  }
  const short = shortNumbers(values)
  const plainly = settle(plainNumber)
  const shortly = plainly.lost + plainly.missing === 0 ? plainly : settle(short)
  const best = plainly.lost * 1000 + plainly.missing <= shortly.lost * 1000 + shortly.missing ? plainly : shortly
  // A name that has no place in the picture would be lost.
  if (best.lost > 0) return null

  // Faint lines at the marks, which stop short of words that stand on them.
  const faint = `stroke="${paint.border}" stroke-width="1" fill="none"`
  const base = reach(zero)
  let grid = ''
  for (const { value, text } of ticks) {
    const at = reach(value)
    const [from, to] = isLying ? [top, top + wideAlong] : [left, left + wideAlong]
    const holes = best.labels.filter(label => (isLying ? Math.abs(label.x - at) < label.width / 2 + 2 : Math.abs(label.y - at) < label.height / 2 + 1))
      .map(label => (isLying ? [label.y - label.height / 2 - 1, label.y + label.height / 2 + 1] : [label.x - label.width / 2 - 3, label.x + label.width / 2 + 3]) as [number, number]).sort((a, b) => a[0] - b[0])
    let now = from
    let d = ''
    for (const [start, end] of [...holes, [to, to] as [number, number]]) {
      if (start - now > 3) d += isLying ? `M${n(at)} ${n(now)}V${n(start)}` : `M${n(now)} ${n(at)}H${n(start)}`
      now = Math.max(now, end)
    }
    if (d !== '' && Math.abs(at - base) > 0.5) grid += path(d, faint)
    grid += isLying ? words(at, bottom + 12, text, { size: NOTE, color: paint.quiet, at: 'middle' }) : words(left - 8, at, text, { size: NOTE, color: paint.quiet, at: 'end' })
  }
  // The highest first, so that each lower one covers it: laid over each other the colours would turn to mud.
  const heightOf = ({ points }: (typeof tracks)[number]) => points.reduce((sum, { spot }) => sum + spot[1], 0) / points.length
  let under = ''
  if (isFilled) for (const { one, points } of tracks.filter(({ points }) => points.length > 1).sort((a, b) => heightOf(a) - heightOf(b))) {
    const [first, last] = [points[0]!.spot, points.at(-1)!.spot]
    under += part(1, 2, path(`M${n(first[0])} ${n(base)}${points.map(({ spot }) => `L${n(spot[0])} ${n(spot[1])}`).join('')}L${n(last[0])} ${n(base)}Z`, `fill="${softOf(one)}"`), 'rise')
  }
  let body = under + grid

  if (!isLying) upTitle.forEach((text, at) => (body += words(0, LINE / 2 + at * LINE, text, { size: NOTE, color: paint.quiet, bold: true })))
  else acrossTitle.forEach((text, at) => (body += words(0, LINE / 2 + at * LINE, text, { size: NOTE, color: paint.quiet, bold: true })))

  // The ground all bars stand on. Where that isn't nothing, a cut near the foot says that part of the bar is left out.
  const isCut = low > 0 || high < 0
  const cutOf = ({ middle, from, to, size }: (typeof blocks)[number]) => {
    if (!isCut || size < 14) return ''
    const [near, half] = [from + Math.sign(to - from) * 8, thick / 2 + 1]
    const look = `fill="none" stroke="${paint.card}" stroke-width="2.5"`
    return isLying ? path(`M${n(near + 3)} ${n(middle - half)}L${n(near - 3)} ${n(middle + half)}`, look) : path(`M${n(middle - half)} ${n(near + 3)}L${n(middle + half)} ${n(near - 3)}`, look)
  }
  const wordsOf = ({ x, y, lines: text, ink, isBold, isTurned }: Label) =>
    isTurned ? words(x, y, text[0]!, { size: NOTE, color: ink, bold: isBold, at: 'middle', more: ` transform="rotate(-90 ${n(x)} ${n(y)})"` }) : stack(x, y, text, { size: NOTE, color: ink, bold: isBold, at: 'middle' })
  for (const block of blocks) {
    const { area, one, size, at } = block
    if (size > 0) body += part(at, count, box(area.x - area.width / 2, area.y - area.height / 2, area.width, area.height, Math.min(3, size / 2), `fill="${isMany ? hueOf(one, at) : fillOf(one)}"`) + cutOf(block), isLying ? 'out' : comingOf(block.point.value))
    // A bar of no length still leaves a mark, so that its place isn't taken for empty.
    else body += part(at, count, isLying ? box(area.x - 1, area.y - area.height / 2, 2, area.height, 1, `fill="${colorOf(one)}"`) : box(area.x - area.width / 2, area.y - 1, area.width, 2, 1, `fill="${colorOf(one)}"`))
  }
  const strong = `stroke="${paint.quiet}" stroke-width="1.2" stroke-linecap="round"`
  body += path(isLying ? `M${n(base)} ${n(top)}V${n(top + wideAlong)}` : `M${n(left)} ${n(base)}H${n(left + wideAlong)}`, strong)
  tracks.forEach(({ one, points }, at) => {
    const color = colorOf(one)
    // A line that is alone has its points in a second colour.
    const pointColor = isFilled && tracks.length === 1 ? pen.color(1) : color
    // One that runs exactly over another is dashed, so that both are seen.
    const isTwin = tracks.slice(0, at).some(other => other.points.length === points.length && other.points.every((point, by) => point.point.value === points[by]!.point.value))
    const d = points.map(({ spot: [x, y] }, by) => `${by === 0 ? 'M' : 'L'}${n(x)} ${n(y)}`).join('')
    const dots = hasDots || points.length === 1 ? points.map(({ spot: [x, y] }) => dot(x, y, 3.4, `fill="${pointColor}" stroke="${paint.card}" stroke-width="1.4"`)).join('') : ''
    body += part(at + 1, tracks.length + 1, (points.length > 1 ? path(d, isTwin ? `fill="none" stroke="${color}" stroke-width="2.4" stroke-dasharray="7 7"` : outline(color, 2.4)) : '') + dots, 'trace')
  })
  body += part(1, 1, best.labels.map(label => (label.thread ? path(`M${n(label.x)} ${n(label.thread.y - label.thread.height / 2 + 1)}v${n(label.thread.height - 1)}`, `stroke="${label.ink}" stroke-width="1" fill="none"`) : '') + wordsOf(label)).join(''))

  // The names of the places.
  if (nameLines && isLying) nameLines.forEach((text, at) => (body += stack(left - 10 - lossRoom, along(at), text, { size: NOTE, color: paint.text, at: 'end' })))
  else if (nameLines && turnBy === 0) nameLines.forEach((text, at) => text.forEach((one, by) => (body += words(along(at), bottom + 13 + by * LINE, one, { size: NOTE, color: paint.text, at: 'middle' }))))
  else if (nameLines) nameLines.forEach(([text], at) => {
    const [x, y] = [along(at) + (turnBy === -45 ? 3 : 0), bottom + 9]
    body += words(x, y, text!, { size: NOTE, color: paint.text, at: 'end', more: ` transform="rotate(${turnBy} ${n(x)} ${n(y)})"` })
  })
  else {
    // Marks of a range of numbers: its two ends, and round ones between them.
    const kept: { x: number; half: number; text: string }[] = []
    const wanted = [line.from, line.to, ...marks(line.from, line.to, 6).filter(mark => mark > line.from && mark < line.to && (!isYears(line) || Number.isInteger(mark)))]
    for (const value of wanted) {
      const text = write(value)
      const x = along(((value - line.from) / (line.to - line.from)) * (count - 1))
      const half = wide(text, NOTE) / 2
      if (kept.every(other => Math.abs(other.x - x) > other.half + half + 10)) kept.push({ x, half, text })
    }
    for (const { x, text, half } of kept) body += words(Math.max(half, Math.min(x, room - half)), bottom + 13, text, { size: NOTE, color: paint.text, at: 'middle' })
  }

  let height = isLying ? bottom + LINE + 6 : bottom + foot
  const middle = isLying ? left + long / 2 : left + wideAlong / 2
  const below = isLying ? upTitle : acrossTitle
  const width = isLying ? room : Math.max(left + wideAlong + 4, wideAll)
  below.forEach((text, at) => {
    const half = wide(text, NOTE, true) / 2
    body += words(Math.max(half, Math.min(middle, Math.max(width, half * 2) - half)), height + 8 + at * LINE, text, { size: NOTE, color: paint.quiet, bold: true, at: 'middle' })
  })
  height += below.length > 0 ? below.length * LINE + 4 : 0

  // Who is who: a square for bars, a stroke with a dot for a line. Only those that were given a name.
  const wholeWidth = Math.max(width, ...upTitle.map(text => wide(text, NOTE, true)), ...acrossTitle.map(text => wide(text, NOTE, true)))
  if (legendOf.length > 0) {
    height += 10
    let x = isLying ? 0 : left
    const start = x
    for (const one of legendOf) {
      const text = wrap(one.name, wholeWidth - start - 26, NOTE, 4)
      if (!isWhole(text, one.name)) return null
      const size = 22 + Math.max(...text.map(row => wide(row, NOTE)))
      if (x > start && x + size > wholeWidth) {
        x = start
        height += 19
      }
      body += one.isBar ? box(x + 2, height + 3, 11, 11, 3, `fill="${fillOf(one)}"`) : path(`M${n(x)} ${n(height + 8.5)}h15`, outline(colorOf(one), 2.4)) + dot(x + 7.5, height + 8.5, 3.4, `fill="${colorOf(one)}"`)
      text.forEach((row, at) => (body += words(x + 21, height + 8.5 + at * LINE, row, { size: NOTE, color: paint.text })))
      if (text.length > 1) [x, height] = [start, height + text.length * LINE + 5]
      else x += size + 18
    }
    height += x > start ? 19 : 0
  }

  if (height > 2000) return null
  const said = (one: Series) => (one.name !== '' ? one.name : `${one.isBar ? 'Bars' : 'Line'}${series.filter(other => other.isBar === one.isBar).length > 1 ? ` ${series.filter(other => other.isBar === one.isBar).indexOf(one) + 1}` : ''}`)
  return {
    body, width: wholeWidth, height, count: plural(all.length, 'value'),
    ...(isMany ? { names: table.names!.map((name, at) => ({ name, color: pen.color(at) })) } : legendOf.length > 0 ? { names: legendOf.map(one => ({ name: one.name, color: colorOf(one) })) } : {}),
    say: [
      // Lying down, the names stand up the side.
      ...[['Up the side', table.isLying ? across : up], ['Along', table.isLying ? up : across]].flatMap(([side, title]) => (title === '' ? [] : [`${side}: ${title}`])),
      ...(limits ? [`The scale runs from ${plainNumber(low)} to ${plainNumber(high)}`] : []),
      ...series.map(one => `${said(one)}: ${one.points.map((point, at) => `${table.names ? table.names[at]!.replace(/\n/g, ' ') : write(Number(spread(at).toPrecision(6)))} ${plainNumber(point.value)}${point.tag === '' ? '' : ` (${point.tag})`}`).join(', ')}`),
      ...(table.names && table.names.length > Math.max(...series.map(one => one.points.length)) ? [`No value for ${table.names.slice(Math.max(...series.map(one => one.points.length))).join(', ').replace(/\n/g, ' ')}`] : []),
    ].join('. '),
  }
}

/** Bars grow from their foot; those that hang down just come in. */
const comingOf = (value: number) => (value < 0 ? 'rise' : 'up')

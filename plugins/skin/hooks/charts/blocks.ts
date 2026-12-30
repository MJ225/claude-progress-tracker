// Draws a block diagram: the author's own grid of tiles, storage, choices and in-and-outs in colours of their own, big solid arrows for the flow.
import { inkOn, mix } from '../color'
import type { Hex } from '../color'
import { box, dot, n, outline, part, path, plural, stack, tip, wash, wide, words, wrap } from './pen'
import type { Drawn, Pen } from './pen'
import { plain } from './source'
import type { Script } from './source'

type Spot = readonly [number, number]
type Area = { x: number; y: number; w: number; h: number }
/** Where a line may leave a box, and the way it heads there: 0 right, 1 down, 2 left, 3 up. */
type Door = { at: Spot; way: number; toll: number }
/** A course a line may take between boxes. The middle of a gap costs least. */
type Lane = { at: number; toll: number }
/** A straight piece that is there already. Nothing may run beside it closer than `gap`; a rail is the edge of a frame. */
type Run = { from: Spot; to: Spot; gap: number; is: 'line' | 'end' | 'rail'; kin: string }
type Errand = { from: Door[]; to: Door[]; walls: readonly Area[]; kin: string }

const HEADINGS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const
/** How far a line goes straight on before its first turn, so that an arrow head has a stem. */
const STEM = 13
/** How many steps the search for all lines of a chart may take, about 15 ms. A chart that needs more is a tangle. */
const MOST_STEPS = 22_000
type Effort = { left: number }
const CLEAR = 5

const lanesIn = (from: number, to: number): Lane[] => {
  const middle = (from + to) / 2
  const most = Math.max(0, Math.floor(((to - from) / 2 - 6) / 8))
  return Array.from({ length: Math.min(9, most * 2 + 1) }, (_, at) => (at % 2 === 0 ? -1 : 1) * Math.ceil(at / 2) * 8).map(off => ({ at: middle + off, toll: Math.abs(off) * 0.4 + (to - from < 20 ? 8 : 0) }))
}

/** Courses beside the whole picture, the nearest first; `way` is 1 or -1, `by` how far apart they are. */
const lanesBeside = (edge: number, way: number, by: number): Lane[] => Array.from({ length: 7 }, (_, at) => ({ at: edge + way * (STEM + at * by), toll: at * 0.4 }))

/** Whether a line makes a step so small that it looks like a mistake. */
const hasStep = (ways: readonly Spot[][]) => ways.some(way => way.slice(2, -1).some((spot, at) => Math.abs(spot[0] - way[at + 1]![0]) + Math.abs(spot[1] - way[at + 1]![1]) < 8))

const overlap = (a: number, b: number, c: number, d: number) => Math.min(Math.max(a, b), Math.max(c, d)) - Math.max(Math.min(a, b), Math.min(c, d))

/** The cheapest way with square turns, or null: short, few turns, few crossings, never through a wall or along another line. */
function wayBetween({ from, to, walls, kin }: Errand, columns: readonly Lane[], rows: readonly Lane[], runs: readonly Run[], effort: Effort): Spot[] | null {
  const after = ({ at, way }: Door): Spot => [at[0] + HEADINGS[way]![0] * STEM, at[1] + HEADINGS[way]![1] * STEM]
  const course = (lanes: readonly Lane[], axis: 0 | 1) => {
    const tolls = new Map<number, number>()
    const add = (at: number, toll: number) => tolls.set(at, Math.min(toll, tolls.get(at) ?? 99))
    lanes.forEach(lane => add(lane.at, lane.toll))
    for (const door of [...from, ...to]) {
      add(door.at[axis], 1)
      add(after(door)[axis], 5)
    }
    return [...tolls].sort((a, b) => a[0] - b[0])
  }
  const [xs, ys] = [course(columns, 0), course(rows, 1)]
  const [xAt, yAt] = [new Map(xs.map(([x], at) => [x, at])), new Map(ys.map(([y], at) => [y, at]))]
  const tall = ys.length

  // What lies on each course: most steps have little to look at.
  const onCourse = new Map<number, { walls: Area[]; runs: Run[] }>()
  const lyingOn = (at: number, isFlat: boolean) => {
    const key = isFlat ? at : at + 1e6
    const known = onCourse.get(key)
    if (known) return known
    const across = isFlat ? 1 : 0
    const found = {
      walls: walls.filter(({ x, y, w, h }) => (isFlat ? at > y - CLEAR && at < y + h + CLEAR : at > x - CLEAR && at < x + w + CLEAR)),
      runs: runs.filter(run => ((run.from[1] === run.to[1]) === isFlat ? Math.abs(run.from[across] - at) < run.gap : run.is !== 'rail' && overlap(run.from[across], run.to[across], at, at) >= 0)),
    }
    onCourse.set(key, found)
    return found
  }
  /** What a straight piece costs beyond its length, or -1 where it can't go. */
  const price = (a: Spot, b: Spot, isStem: boolean): number => {
    const isFlat = a[1] === b[1]
    const [along, across] = isFlat ? [0, 1] as const : [1, 0] as const
    const spare = isStem ? 0 : CLEAR
    const near = lyingOn(a[across], isFlat)
    for (const { x, y, w, h } of near.walls) if (Math.max(a[0], b[0]) > x - spare && Math.min(a[0], b[0]) < x + w + spare && Math.max(a[1], b[1]) > y - spare && Math.min(a[1], b[1]) < y + h + spare) return -1
    let sum = 0
    for (const run of near.runs) {
      if ((run.from[1] === run.to[1]) === isFlat) {
        const aside = Math.abs(run.from[across] - a[across])
        // Lines from one side of a junction are kin: they may be one line for a while.
        if (overlap(a[along], b[along], run.from[along], run.to[along]) > -3 && (aside > 0.5 || kin === '' || run.kin !== kin)) return -1
      } else {
        const at = run.from[along]
        if (isStem ? overlap(at, at, a[along], b[along]) >= 0 : at === b[along]) {
          if (isStem && (kin === '' || run.kin !== kin)) return -1
          sum += run.is === 'end' ? 260 : 50
        }
      }
    }
    return sum
  }

  const goals = to.flatMap(door => (price(door.at, after(door), true) < 0 ? [] : [{ door, spot: after(door) }]))
  if (goals.length === 0) return null
  const goalAt = new Map<number, typeof goals>()
  for (const goal of goals) {
    const node = xAt.get(goal.spot[0])! * tall + yAt.get(goal.spot[1])!
    goalAt.set(node, [...(goalAt.get(node) ?? []), goal])
  }
  const size = xs.length * tall * 4
  const [spent, before, isDone, prices] = [new Float64Array(size).fill(Infinity), new Int32Array(size).fill(-1), new Uint8Array(size), new Float64Array(size).fill(-2)]
  const left = (node: number) => {
    const [x, y] = [xs[Math.floor(node / tall)]![0], ys[node % tall]![0]]
    let least = Infinity
    for (const { spot } of goals) least = Math.min(least, Math.abs(spot[0] - x) + Math.abs(spot[1] - y) + (spot[0] === x || spot[1] === y ? 0 : 24))
    return least
  }
  // A heap: the cheapest state is always first.
  const heap: [cost: number, state: number][] = []
  const push = (cost: number, state: number) => {
    let at = heap.length
    heap.push([cost, state])
    while (at > 0) {
      const up = (at - 1) >> 1
      if (heap[up]![0] <= cost) break
      heap[at] = heap[up]!
      at = up
    }
    heap[at] = [cost, state]
  }
  const pop = () => {
    const first = heap[0]!
    const last = heap.pop()!
    if (heap.length > 0) {
      let at = 0
      for (;;) {
        let next = at * 2 + 1
        if (next >= heap.length) break
        if (next + 1 < heap.length && heap[next + 1]![0] < heap[next]![0]) next += 1
        if (heap[next]![0] >= last[0]) break
        heap[at] = heap[next]!
        at = next
      }
      heap[at] = last
    }
    return first
  }
  const origin = new Map<number, Door>()
  for (const door of from) {
    const spot = after(door)
    const extra = price(door.at, spot, true)
    if (extra < 0) continue
    const state = (xAt.get(spot[0])! * tall + yAt.get(spot[1])!) * 4 + door.way
    if (spent[state]! <= door.toll + extra) continue
    spent[state] = door.toll + extra
    origin.set(state, door)
    push(spent[state]! + left(state >> 2), state)
  }
  let best: { cost: number; state: number; door: Door } | null = null
  while (heap.length > 0) {
    const [cost, state] = pop()
    if (best && cost >= best.cost) break
    if (isDone[state]) continue
    isDone[state] = 1
    effort.left -= 1
    if (effort.left < 0) return null
    const [node, way] = [state >> 2, state & 3]
    const [i, j] = [Math.floor(node / tall), node % tall]
    for (const { door } of goalAt.get(node) ?? []) {
      if (door.way === way) continue
      const whole = spent[state]! + door.toll + (((door.way + 2) & 3) === way ? 0 : 24)
      if (!best || whole < best.cost) best = { cost: whole, state, door }
    }
    for (let next = 0; next < 4; next += 1) {
      if (((next + 2) & 3) === way) continue
      const [ni, nj] = [i + HEADINGS[next]![0], j + HEADINGS[next]![1]]
      if (ni < 0 || nj < 0 || ni >= xs.length || nj >= tall) continue
      const to = (ni * tall + nj) * 4 + next
      if (isDone[to]) continue
      const [a, b]: [Spot, Spot] = [[xs[i]![0], ys[j]![0]], [xs[ni]![0], ys[nj]![0]]]
      // The same step is looked at from up to three sides.
      const step = node * 4 + next
      if (prices[step] === -2) prices[step] = price(a, b, false)
      const extra = prices[step]!
      if (extra < 0) continue
      const lane = next % 2 === 0 ? ys[j]![1] : xs[i]![1]
      const sum = spent[state]! + Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]) + extra + (next === way ? 0 : 24 + lane)
      if (sum >= spent[to]!) continue
      spent[to] = sum
      before[to] = state
      push(sum + left(to >> 2), to)
    }
  }
  if (!best) return null
  const spots: Spot[] = [best.door.at]
  let state = best.state
  for (;;) {
    spots.push([xs[Math.floor((state >> 2) / tall)]![0], ys[(state >> 2) % tall]![0]])
    if (before[state] === -1) break
    state = before[state]!
  }
  spots.push(origin.get(state)!.at)
  spots.reverse()
  return spots.filter((spot, at) => {
    const [one, other] = [spots[at - 1], spots[at + 1]]
    return !one || !other || !((one[0] === spot[0] && spot[0] === other[0]) || (one[1] === spot[1] && spot[1] === other[1]))
  })
}

/** The pieces of a line; its two ends count as such, as an arrow head may sit there. */
const runsOf = (spots: readonly Spot[], kin: string): Run[] => spots.slice(1).flatMap((to, at) => {
  const from = spots[at]!
  const long = Math.hypot(to[0] - from[0], to[1] - from[1])
  const part = (share: number): Spot => [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share]
  const cuts = [0, ...(at === 0 ? [Math.min(0.5, 12 / long)] : []), ...(at === spots.length - 2 ? [Math.max(0.5, 1 - 12 / long)] : []), 1]
  return cuts.slice(1).map((end, piece): Run => ({ from: part(cuts[piece]!), to: part(end), gap: 7.5, kin, is: (at === 0 && piece === 0) || (at === spots.length - 2 && end === 1) ? 'end' : 'line' }))
})

/** Lays all lines, short ones first, then each once more, now that it knows the others. */
function layLines(count: number, errand: (at: number, laid: readonly (Spot[] | null)[], isAgain: boolean) => Errand, order: readonly number[], columns: readonly Lane[], rows: readonly Lane[], rails: readonly Run[], effort: Effort): Spot[][] | null {
  const laid: (Spot[] | null)[] = Array.from({ length: count }, () => null)
  const runs: Run[][] = Array.from({ length: count }, () => [])
  for (const isAgain of [false, true]) {
    const jobs = Array.from({ length: count }, (_, at) => errand(at, laid, isAgain))
    for (const at of order) {
      const job = jobs[at]!
      if (isAgain && laid[at]?.length === 2) continue
      const way = wayBetween(job, columns, rows, [...rails, ...runs.flatMap((list, other) => (other === at ? [] : list))], effort)
      if (effort.left < 0) return null
      if (!way && isAgain && !laid[at]) return null
      if (way) [laid[at], runs[at]] = [way, runsOf(way, job.kin)]
    }
  }
  return laid as Spot[][]
}

const hits = (a: Area, b: Area, spare = 0) => a.x < b.x + b.w + spare && b.x < a.x + a.w + spare && a.y < b.y + b.h + spare && b.y < a.y + a.h + spare
const areaOf = ({ from, to }: Run): Area => ({ x: Math.min(from[0], to[0]), y: Math.min(from[1], to[1]), w: Math.abs(from[0] - to[0]), h: Math.abs(from[1] - to[1]) })

type Note = { lines: string[]; area: Area }
/** Finds each line's words a clear spot right beside it, or gives null. */
function placeNotes(texts: readonly string[], ways: readonly Spot[][], solids: readonly Area[]): (Note | null)[] | null {
  const runs = ways.map(way => runsOf(way, '').map(areaOf))
  const placed: (Note | null)[] = []
  for (const [at, text] of texts.entries()) {
    if (text === '') {
      placed.push(null)
      continue
    }
    const shapes = [400, 120, 90, 64].map(room => wrap(text, room, 11, 4)).filter((lines, place, all) => lines.join('').replace(/\s/g, '') === text.replace(/\s/g, '') && all.findIndex(other => other.length === lines.length) === place)
    if (shapes.length === 0) shapes.push(wrap(text, 120, 11, 4))
    let best: (Note & { cost: number }) | null = null
    for (const lines of shapes) {
      const [w, h] = [Math.max(...lines.map(line => wide(line, 11))), lines.length * 14.3]
      const way = ways[at]!
      for (const [piece, to] of way.slice(1).entries()) {
        const from = way[piece]!
        const isFlat = from[1] === to[1]
        const long = Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1])
        for (const share of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) for (const side of [-1, 1]) {
          const [x, y] = [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share]
          const area = isFlat ? { x: x - w / 2, y: side < 0 ? y - 3 - h : y + 4, w, h } : { x: side > 0 ? x + 6 : x - 6 - w, y: y - h / 2, w, h }
          const cost = lines.length * 7 + Math.abs(share - 0.5) * 30 + (isFlat === side > 0 ? 3 : 0) + Math.max(0, (isFlat ? w : h) + 8 - long) * 1.5 - Math.min(60, long) * 0.3
          if (best && cost >= best.cost) continue
          if (solids.some(solid => hits(area, solid, 2)) || placed.some(note => note && hits(area, note.area, 5))) continue
          if (runs.some((list, other) => list.some(run => hits(area, run, other === at ? 2 : 6)))) continue
          best = { lines, area, cost }
        }
      }
    }
    if (!best) return null
    placed.push(best)
  }
  return placed
}

/** A line with soft corners; it stops short of an arrow head. */
function lineShape(spots: readonly Spot[], color: string, look: 'plain' | 'thick' | 'dotted', heads: readonly [string, string]): string {
  const pull = (from: Spot, to: Spot, by: number): Spot => {
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1
    return [from[0] + ((to[0] - from[0]) / long) * by, from[1] + ((to[1] - from[1]) / long) * by]
  }
  const own = [...spots]
  if (heads[0] !== '') own[0] = pull(own[0]!, own[1]!, 6)
  if (heads[1] !== '') own[own.length - 1] = pull(own.at(-1)!, own.at(-2)!, 6)
  let d = `M${n(own[0]![0])} ${n(own[0]![1])}`
  own.slice(1).forEach((spot, at) => {
    const next = own[at + 2]
    if (!next) d += `L${n(spot[0])} ${n(spot[1])}`
    else {
      const last = own[at]!
      const by = Math.min(7, Math.hypot(spot[0] - last[0], spot[1] - last[1]) / 2, Math.hypot(spot[0] - next[0], spot[1] - next[1]) / 2)
      const [a, b] = [pull(spot, last, by), pull(spot, next, by)]
      d += `L${n(a[0])} ${n(a[1])}Q${n(spot[0])} ${n(spot[1])} ${n(b[0])} ${n(b[1])}`
    }
  })
  return path(d, `${outline(color, look === 'thick' ? 3 : 1.6)}${look === 'dotted' ? ' stroke-dasharray="2 5"' : ''}`) +
    (heads[0] === '' ? '' : tip(spots[1]!, spots[0]!, heads[0], color)) + (heads[1] === '' ? '' : tip(spots.at(-2)!, spots.at(-1)!, heads[1], color))
}

type Shape = 'square' | 'round' | 'pill' | 'double sided' | 'store' | 'circle' | 'ring' | 'flag' | 'choice' | 'hexagon' | 'lean right' | 'lean left' | 'wide foot' | 'wide top' | 'arrow' | 'group' | 'gap'
type Tile = {
  id: string
  shape: Shape
  /** What is written on it. Null where only its name is known so far. */
  text: string | null
  span: number
  heads: readonly number[]
  inside: Grid | null
  /** It got its place from a line that names it. */
  isFromLink: boolean
  home: Grid
  area: Area
  lines: string[]
}
type Grid = { columns: number | null; tiles: Tile[]; owner: Tile | null; starts: number[]; rowOf: number[] }
type Link = { from: Tile; to: Tile; text: string; look: 'plain' | 'thick' | 'dotted'; heads: [string, string] }

// A tile with two short words is about 100 px wide, so six stand side by side at 640 px, and six such rows fit a window. Each gap
// between them has room for one line that the eye can follow: with more than two lines to every three tiles they run together.
const MOST_TILES = 36
const MOST_LINKS = 24

const OPENINGS: readonly (readonly [string, readonly (readonly [string, Shape])[]])[] = [
  ['(((', [[')))', 'ring']]], ['((', [['))', 'circle']]], ['([', [['])', 'pill']]], ['(', [[')', 'round']]],
  ['[[', [[']]', 'double sided']]], ['[(', [[')]', 'store']]], ['[/', [['/]', 'lean right'], ['\\]', 'wide foot']]], ['[\\', [['\\]', 'lean left'], ['/]', 'wide top']]], ['[', [[']', 'square']]],
  ['{{', [['}}', 'hexagon']]], ['{', [['}', 'choice']]], ['>', [[']', 'flag']]], ['<[', [[']>', 'arrow']]],
]
const SIDES: Record<string, readonly number[]> = { right: [0], down: [1], left: [2], up: [3], x: [0, 2], y: [1, 3] }

function read(lines: readonly string[]): { grid: Grid; links: Link[] } | null {
  const newGrid = (owner: Tile | null): Grid => ({ columns: null, tiles: [], owner, starts: [], rowOf: [] })
  const top = newGrid(null)
  let grid = top
  const known = new Map<string, Tile>()
  const links: Link[] = []
  const add = (id: string, shape: Shape, span: number, isFromLink: boolean): Tile => {
    const tile: Tile = { id, shape, text: null, span, heads: [], inside: null, isFromLink, home: grid, area: { x: 0, y: 0, w: 0, h: 0 }, lines: [] }
    grid.tiles.push(tile)
    if (id !== '') known.set(id, tile)
    return tile
  }

  for (const line of lines) {
    let at = 0
    const take = (pattern: RegExp): RegExpExecArray | null => {
      pattern.lastIndex = at
      const found = pattern.exec(line)
      if (found) at = pattern.lastIndex
      return found
    }
    const skip = () => take(/[\s;]*/y)
    /** A name with what may follow it: its shape and words, and its width. */
    const node = (isLinked: boolean): Tile | null => {
      const id = take(/[\p{L}\p{M}\p{N}_]+(?:[-.][\p{L}\p{M}\p{N}_]+)*/uy)?.[0]
      if (id === undefined || /^(?:end|space|columns|block)$/.test(id)) return null
      let [shape, text, heads]: [Shape | null, string | null, readonly number[]] = [null, null, []]
      const opening = OPENINGS.find(([mark]) => line.startsWith(mark, at))
      if (opening) {
        at += opening[0].length
        const quoted = take(/\s*"([^"]*)"\s*/y)
        const ends = opening[1].map(([mark, name]) => ({ mark, name, place: line.indexOf(mark, at) })).filter(end => end.place >= 0 && (!quoted || end.place === at)).sort((a, b) => a.place - b.place)
        const end = ends[0]
        if (!end) return null
        const given = quoted ? quoted[1]! : line.slice(at, end.place)
        if (!quoted && /["[\](){}<>]/.test(given)) return null
        at = end.place + end.mark.length
        ;[shape, text] = [end.name, plain(given)]
        if (shape === 'arrow') {
          const names = take(/\(([^)]*)\)/y)?.[1]?.split(',').map(name => SIDES[name.trim().toLowerCase()])
          if (!names || names.some(name => !name)) return null
          heads = [...new Set(names.flatMap(name => name!))]
        }
      }
      const width = take(/:(\d+)/y)?.[1]
      take(/:::[\p{L}\p{N}_-]+/uy)
      if (width !== undefined && !(Number(width) >= 1 && Number(width) <= 24)) return null
      const old = known.get(id)
      if (!old) {
        const tile = add(id, shape ?? 'square', Number(width ?? 1), isLinked)
        return Object.assign(tile, { text, heads })
      }
      // Named again: that may add words or a width, but not take back what was said, nor move the block.
      const isNew = shape !== null || width !== undefined
      if (!isLinked && ((!isNew && !old.isFromLink) || old.home !== grid)) return null
      if ((old.text !== null && text !== null && (old.text !== text || old.shape !== shape)) || (old.inside && isNew)) return null
      if (shape !== null) Object.assign(old, { shape, text, heads })
      if (width !== undefined) {
        if (old.span !== 1 && old.span !== Number(width)) return null
        old.span = Number(width)
      }
      if (!isLinked) old.isFromLink = false
      return old
    }

    for (skip(); at < line.length; skip()) {
      const columns = take(/columns\s+(\d+|auto)(?=[\s;]|$)/y)?.[1]
      if (columns !== undefined) {
        const count = columns === 'auto' ? null : Number(columns)
        if (count === 0 || (grid.columns !== null && grid.columns !== count)) return null
        grid.columns = count
        continue
      }
      const space = take(/space(?::(\d+))?(?=[\s;]|$)/y)
      if (space) {
        const span = Number(space[1] ?? 1)
        if (span < 1 || span > 24) return null
        add('', 'gap', span, false)
        continue
      }
      const group = take(/block(?=[\s;:]|$)(?::(?=[\p{L}\p{N}_]))?/uy)
      if (group) {
        let owner: Tile
        if (group[0].endsWith(':')) {
          const count = known.size
          const named = node(false)
          if (!named || known.size === count || !['square'].includes(named.shape)) return null
          owner = named
        } else owner = add('', 'group', 1, false)
        owner.shape = 'group'
        owner.inside = newGrid(owner)
        grid = owner.inside
        continue
      }
      if (take(/end(?=[\s;]|$)/y)) {
        if (!grid.owner || grid.tiles.length === 0) return null
        grid = grid.owner.home
        continue
      }
      // A block, or a row of blocks with lines between them.
      const start = at
      const isLinkNext = () => /\s*(?:[<xo](?=--|==|-\.))?(?:--|==|-\.)/y
      const isLinked = (() => {
        // The first of a row is linked too, which only shows after it.
        const [size, before] = [known.size, new Map([...known].map(([id, tile]) => [id, { ...tile }]))]
        const count = grid.tiles.length
        const tried = node(true)
        const found = tried !== null && take(isLinkNext()) !== null
        at = start
        grid.tiles.length = count
        if (known.size > size) known.delete([...known.keys()].at(-1)!)
        for (const [id, tile] of before) Object.assign(known.get(id)!, tile)
        return found
      })()
      let from = node(isLinked)
      if (!from) return null
      while (isLinked) {
        const opened = take(/\s*([<xo](?=--|==|-\.))?(--+|==+|-\.+-?)([>xo](?![\p{L}\p{N}_])|>)?/uy)
        if (!opened) break
        let [, first = '', body, last = ''] = opened
        let text = ''
        if (last === '' && !/^(?:---+|===+|-\.+-)$/.test(body!)) {
          // The words stand inside the line: `-- "words" -->`.
          const kind = body![0] === '=' ? '=' : body!.includes('.') ? '.' : '-'
          const quoted = take(/\s*"([^"]*)"\s*/y)
          const rest = kind === '=' ? /([^"]*?)(==+)([>xo])?/y : kind === '.' ? /([^"]*?)(\.+-)([>xo])?/y : /([^"]*?)(--+)([>xo])?/y
          const closed = take(rest)
          if (!closed || (quoted && closed[1]!.trim() !== '') || (!closed[3] && closed[2]!.length < 3 && kind !== '.')) return null
          text = plain(quoted ? quoted[1]! : closed[1]!)
          last = closed[3] ?? ''
        } else if (/^(?:--|==)$/.test(body!) && last === '') return null
        const piped = take(/\s*\|\s*(?:"([^"]*)"|([^|"]*))\s*\|/y)
        if (piped) {
          if (text !== '') return null
          text = plain(piped[1] ?? piped[2] ?? '')
        }
        skip()
        const to = node(true)
        if (!to) return null
        links.push({ from, to, text, look: body![0] === '=' ? 'thick' : body!.includes('.') ? 'dotted' : 'plain', heads: [first, last] })
        from = to
      }
      // Two things need a space, a line or a new row between them.
      if (at < line.length && !/[\s;]/.test(line[at]!)) return null
    }
  }
  return grid === top && top.tiles.length > 0 ? { grid: top, links } : null
}

/** Every tile and gap in its row and column. A block that no longer fits in its row starts the next one. */
function settle(grid: Grid): boolean {
  const columns = grid.columns ?? grid.tiles.reduce((sum, tile) => sum + tile.span, 0)
  if (columns > 24) return false
  grid.columns = columns
  let [row, column] = [0, 0]
  for (const tile of grid.tiles) {
    if (tile.span > columns) return false
    if (column + tile.span > columns) {
      // Whether an empty stretch goes on in the next row or starts there, nobody can tell.
      if (tile.shape === 'gap' && column < columns) return false
      ;[row, column] = [row + 1, 0]
    }
    grid.starts.push(column)
    grid.rowOf.push(row)
    column += tile.span
    if (tile.inside && !settle(tile.inside)) return false
  }
  return true
}

const LINE = 15.6
const SLANT = 13
const HEAD = 15
const PAD = 12
const TITLE = 22

const isUpright = (heads: readonly number[]) => heads.every(head => head % 2 === 1)
const isLevel = (heads: readonly number[]) => heads.every(head => head % 2 === 0)
const isWhole = (lines: readonly string[], text: string) => lines.join('').replace(/\s/g, '') === text.replace(/\s/g, '')

/** The words of a tile `w` wide, and how tall it has to be for them. Null when they don't fit. */
function fit(tile: Tile, w: number, isForced = false): { lines: string[]; h: number } | null {
  const text = tile.text ?? tile.id
  const tryRoom = (room: number, tall: (width: number, height: number) => number) => {
    if (room < 8) return null
    const lines = text === '' ? [] : wrap(text, room, 12, 5, true)
    if (!isForced && !isWhole(lines, text)) return null
    const h = tall(Math.max(0, ...lines.map(line => wide(line, 12, true))), lines.length * LINE)
    return h > 150 ? null : { lines, h }
  }
  const best = (rooms: readonly number[], tall: (width: number, height: number) => number) =>
    rooms.map(room => tryRoom(room, tall)).reduce((one, other) => (!one || (other && other.h < one.h - 1) ? other : one), null)
  switch (tile.shape) {
    case 'circle':
    case 'ring': {
      const rim = tile.shape === 'ring' ? 22 : 12
      return best([0.86, 0.78, 0.7, 0.6, 0.5].map(share => share * (w - rim)), (width, height) => {
        const across = Math.max(tile.shape === 'ring' ? 54 : 48, Math.hypot(width, height * 0.9) + rim)
        return across <= w + 0.1 ? across : 999
      })
    }
    case 'choice':
      return best([0.78, 0.7, 0.6, 0.5, 0.4].map(share => share * w), (width, height) => (width + 8 >= w ? 999 : Math.max(56, (height + 4) / (1 - (width + 8) / w))))
    case 'arrow': {
      const [level, upright] = [tile.heads.filter(head => head % 2 === 0).length, tile.heads.filter(head => head % 2 === 1).length]
      if (upright === 0) return tryRoom(text === '' ? 10 : w - level * HEAD - 12, (_, height) => Math.max(height + 10, 18) + 14)
      if (level === 0) return tryRoom(text === '' ? 10 : w - 28, (_, height) => height + 16 + upright * HEAD)
      return tryRoom(text === '' ? 10 : w - level * HEAD - 14, (_, height) => Math.max(height + 12, 26) + upright * HEAD)
    }
    default: {
      const side = { 'round': 12, 'square': 12, 'pill': 18, 'double sided': 20, 'store': 12, 'flag': 18, 'hexagon': 24, 'lean right': 22, 'lean left': 22, 'wide foot': 22, 'wide top': 22, 'group': 0, 'gap': 0 }[tile.shape]
      return tryRoom(w - side * 2, (_, height) => Math.max(44, height + (tile.shape === 'store' ? 32 : 20)))
    }
  }
}

type Gaps = { x: (grid: Grid) => number; y: (grid: Grid) => number }
type Need = { least: number; good: number }

/** How wide a group is at least with its name on top. */
const titleRoom = (tile: Tile) => Math.min(150, wide(tile.text ?? tile.id, 11, true)) + PAD * 2

const needs = new WeakMap<Tile, Need>()
/** The width a tile can't do without, and the one it reads best at. */
function needOf(tile: Tile, gaps: Gaps): Need {
  if (tile.shape === 'gap') return { least: 14, good: 40 }
  if (tile.inside) {
    const { least, good } = columnNeeds(tile.inside, gaps)
    const between = (tile.inside.columns! - 1) * gaps.x(tile.inside) + PAD * 2
    const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, between)
    return { least: Math.max(titleRoom(tile), sum(least)), good: Math.max(titleRoom(tile), sum(good)) }
  }
  const known = needs.get(tile)
  if (known) return known
  let least = 44
  // A steep diamond or a tower of single words is no good either.
  const tall = tile.shape === 'choice' ? 84 : 110
  while (least < 210 && (fit(tile, least)?.h ?? 999) > tall) least += 6
  const goal = Math.max(tile.shape === 'arrow' ? 0 : 44, (fit(tile, least)?.h ?? 44) * 0.62)
  let good = Math.max(least, 76)
  while (good < 190 && (fit(tile, good)?.h ?? 999) > goal) good += 8
  const need = { least, good }
  needs.set(tile, need)
  return need
}

function columnNeeds(grid: Grid, gaps: Gaps): { least: number[]; good: number[] } {
  const count = grid.columns!
  const [least, good] = [Array.from({ length: count }, () => 14), Array.from({ length: count }, () => 14)]
  const order = grid.tiles.map((_, at) => at).sort((a, b) => grid.tiles[a]!.span - grid.tiles[b]!.span)
  for (const at of order) {
    const tile = grid.tiles[at]!
    const need = needOf(tile, gaps)
    if (tile.shape === 'gap' && tile.span > 1) continue
    for (const [list, wanted] of [[least, need.least], [good, need.good]] as const) {
      const places = Array.from({ length: tile.span }, (_, more) => grid.starts[at]! + more)
      // The narrowest columns give way first, so that they stay as even as can be.
      let short = wanted - places.reduce((sum, place) => sum + list[place]!, (tile.span - 1) * gaps.x(grid))
      while (short > 0.01) {
        const low = Math.min(...places.map(place => list[place]!))
        const lowest = places.filter(place => list[place]! <= low + 0.01)
        const next = Math.min(Infinity, ...places.map(place => list[place]!).filter(width => width > low + 0.01))
        const by = Math.min(next - low, short / lowest.length)
        lowest.forEach(place => (list[place] = list[place]! + by))
        short -= by * lowest.length
      }
    }
  }
  return { least, good }
}

/** Columns as even as their words let them be, together `room` wide. */
function evenOut(least: readonly number[], room: number): number[] {
  const at = (level: number) => least.map(width => Math.max(width, level))
  let [low, high] = [0, room]
  for (let step = 0; step < 30; step += 1) {
    const middle = (low + high) / 2
    if (at(middle).reduce((a, b) => a + b, 0) > room) high = middle
    else low = middle
  }
  return at(low)
}

/** Gives every tile of a grid its area; `h` stretches the rows to a given height. Gives back the height. */
function lay(grid: Grid, x: number, y: number, w: number, h: number | null, gaps: Gaps): number | null {
  const [gx, gy] = [gaps.x(grid), gaps.y(grid)]
  const columns = evenOut(columnNeeds(grid, gaps).least, w - (grid.columns! - 1) * gx)
  const lefts = columns.map((_, at) => columns.slice(0, at).reduce((sum, width) => sum + width + gx, x))
  const rows = Array.from({ length: grid.rowOf.at(-1)! + 1 }, () => 0)
  const boxes = grid.tiles.map((tile, at) => {
    const [first, last] = [grid.starts[at]!, grid.starts[at]! + tile.span - 1]
    return { tile, row: grid.rowOf[at]!, x: lefts[first]!, w: lefts[last]! + columns[last]! - lefts[first]!, h: 0 }
  })
  for (const one of boxes) {
    if (one.tile.shape === 'gap') one.h = 10
    else if (one.tile.inside) {
      const own = lay(one.tile.inside, 0, 0, one.w - PAD * 2, null, gaps)
      if (own === null) return null
      one.h = own + PAD * 2 + (hasTitle(one.tile) ? TITLE - 4 : 0)
    } else {
      const fitted = fit(one.tile, one.w) ?? fit(one.tile, one.w, true)
      if (!fitted) return null
      ;[one.h, one.tile.lines] = [fitted.h, fitted.lines]
      // In a wide gap a short arrow would look lost.
      if (one.tile.shape === 'arrow' && isUpright(one.tile.heads)) one.h += (gy - 12) * 0.7
    }
    rows[one.row] = Math.max(rows[one.row]!, one.h)
  }
  const natural = rows.reduce((sum, row) => sum + row, (rows.length - 1) * gy)
  const solid = rows.map((_, row) => boxes.some(one => one.row === row && one.tile.shape !== 'gap'))
  const more = Math.max(0, (h ?? natural) - natural) / Math.max(1, solid.filter(Boolean).length)
  const heights = rows.map((row, at) => row + (solid[at] ? more : 0))
  const tops = heights.map((_, at) => heights.slice(0, at).reduce((sum, height) => sum + height + gy, y))
  for (const one of boxes) {
    const [top, tall] = [tops[one.row]!, heights[one.row]!]
    let area: Area = { x: one.x, y: top, w: one.w, h: tall }
    const middle = (width: number, height: number): Area => ({ x: one.x + (one.w - width) / 2, y: top + (tall - height) / 2, w: width, h: height })
    const { tile } = one
    if (tile.shape === 'circle' || tile.shape === 'ring') area = middle(one.h, one.h)
    else if (tile.shape === 'arrow') {
      const words = Math.max(0, ...tile.lines.map(line => wide(line, 12, true)))
      if (isUpright(tile.heads)) area = middle(Math.min(one.w, Math.max(38, words + 28)), tall)
      else if (isLevel(tile.heads)) area = middle(one.w, one.h)
    } else if (!['square', 'round', 'double sided', 'group', 'gap'].includes(tile.shape)) area = middle(one.w, Math.min(tall, Math.max(one.h, 64)))
    tile.area = area
    if (tile.inside) {
      const head = hasTitle(tile) ? TITLE - 4 : 0
      if (lay(tile.inside, area.x + PAD, area.y + PAD + head, area.w - PAD * 2, area.h - PAD * 2 - head, gaps) === null) return null
    }
  }
  return Math.max(natural, h ?? 0)
}

const hasTitle = (tile: Tile) => (tile.text ?? tile.id) !== ''

/** How far the outline of a tile lies inside its area, `off` from the middle of a side. */
function inset({ shape, area: { w, h }, heads }: Tile, way: number, off: number): number {
  const isSide = way % 2 === 0
  const round = (radius: number) => radius - Math.sqrt(Math.max(0, radius * radius - off * off))
  // From 0 at the top to 1 at the foot.
  const down = 0.5 + off / h
  switch (shape) {
    case 'circle':
    case 'ring': return round(w / 2)
    case 'choice': return isSide ? (Math.abs(off) / h) * w : (Math.abs(off) / w) * h
    case 'hexagon': return isSide ? (Math.abs(off) / h) * 2 * SLANT : 0
    case 'pill': return isSide ? round(h / 2) : 0
    case 'flag': return way === 2 ? SLANT * (1 - (Math.abs(off) / h) * 2) : 0
    case 'store': return isSide ? 0 : 7 * (1 - Math.sqrt(Math.max(0, 1 - ((off / w) * 2) ** 2)))
    case 'lean right': return way === 2 ? SLANT * (1 - down) : way === 0 ? SLANT * down : 0
    case 'lean left': return way === 2 ? SLANT * down : way === 0 ? SLANT * (1 - down) : 0
    case 'wide foot': return isSide ? SLANT * (1 - down) : 0
    case 'wide top': return isSide ? SLANT * down : 0
    case 'arrow': return isSide === isLevel(heads) || (!isLevel(heads) && !isUpright(heads)) ? 0 : 7
    default: return 0
  }
}

function arrowShape({ x, y, w, h }: Area, heads: readonly number[], color: string): string {
  const has = (way: number) => heads.includes(way)
  const [x0, x1, y0, y1] = [x + (has(2) ? HEAD : 0), x + w - (has(0) ? HEAD : 0), y + (has(3) ? HEAD : 0), y + h - (has(1) ? HEAD : 0)]
  const ink = `fill="${color}" stroke="${color}" stroke-width="2" stroke-linejoin="round"`
  const drawn = (spots: readonly Spot[]) => path(`M${spots.map(([a, b]) => `${n(a)} ${n(b)}`).join('L')}Z`, ink)
  const [cx, cy] = [x + w / 2, y + h / 2]
  if (isLevel(heads)) {
    const [a, b] = [y + 7, y + h - 7]
    return drawn([...(has(2) ? [[x0, a], [x0, y + 1], [x + 1, cy], [x0, y + h - 1], [x0, b]] as const : [[x0 + 1, a], [x0 + 1, b]] as const), ...(has(0) ? [[x1, b], [x1, y + h - 1], [x + w - 1, cy], [x1, y + 1], [x1, a]] as const : [[x1 - 1, b], [x1 - 1, a]] as const)])
  }
  if (isUpright(heads)) {
    const [a, b] = [x + 7, x + w - 7]
    return drawn([...(has(3) ? [[a, y0], [x + 1, y0], [cx, y + 1], [x + w - 1, y0], [b, y0]] as const : [[a, y0 + 1], [b, y0 + 1]] as const), ...(has(1) ? [[b, y1], [x + w - 1, y1], [cx, y + h - 1], [x + 1, y1], [a, y1]] as const : [[b, y1 - 1], [a, y1 - 1]] as const)])
  }
  const [level, upright] = [Math.min(14, (y1 - y0) / 2 - 1), Math.min(18, (x1 - x0) / 2 - 1)]
  return drawn([[x0 + 1, y0 + 1], [x1 - 1, y0 + 1], [x1 - 1, y1 - 1], [x0 + 1, y1 - 1]]) + heads.map(way => (way % 2 === 0
    ? drawn([[way === 0 ? x1 - 1 : x0 + 1, cy - level], [way === 0 ? x + w - 1 : x + 1, cy], [way === 0 ? x1 - 1 : x0 + 1, cy + level]])
    : drawn([[cx - upright, way === 1 ? y1 - 1 : y0 + 1], [cx, way === 1 ? y + h - 1 : y + 1], [cx + upright, way === 1 ? y1 - 1 : y0 + 1]]))).join('')
}

/** One colour for each sort of tile: plain, storage, a choice, what goes in or out, and where it starts or ends. */
const hueOf = ({ paint }: Pen, shape: Shape): Hex =>
  shape === 'store' ? paint.service : shape === 'choice' || shape === 'hexagon' ? paint.change : /lean|wide/.test(shape) ? paint.read : shape === 'circle' || shape === 'ring' ? paint.find : paint.accent

function tileShape(pen: Pen, tile: Tile): string {
  const { paint } = pen
  const { x, y, w, h } = tile.area
  const hue = hueOf(pen, tile.shape)
  const edge = mix(paint.card, hue, 0.5)
  const look = `fill="${wash(paint, hue)}" stroke="${edge}" stroke-width="1.3" stroke-linejoin="round"`
  const drawn = (spots: readonly Spot[]) => path(`M${spots.map(([a, b]) => `${n(a)} ${n(b)}`).join('L')}Z`, look)
  const [right, foot, cx, cy] = [x + w, y + h, x + w / 2, y + h / 2]
  const text = (color: string, dx = 0, dy = 0) => stack(cx + dx, cy + dy, tile.lines, { color, bold: true, at: 'middle' })
  const ink = text(paint.text)
  switch (tile.shape) {
    case 'arrow': {
      const by = (way: number, back: number) => ((tile.heads.includes(way) ? 1 : 0) - (tile.heads.includes(back) ? 1 : 0)) * -HEAD / 2
      return arrowShape(tile.area, tile.heads, paint.accent) + text(inkOn(paint.accent), by(0, 2), by(1, 3))
    }
    case 'round': return box(x, y, w, h, 14, look) + ink
    case 'pill': return box(x, y, w, h, h / 2, look) + ink
    case 'double sided': return box(x, y, w, h, 5, look) + path(`M${n(x + 8)} ${n(y)}V${n(foot)}M${n(right - 8)} ${n(y)}V${n(foot)}`, outline(edge, 1.3)) + ink
    case 'store': return path(`M${n(x)} ${n(y + 7)}A${n(w / 2)} 7 0 0 1 ${n(right)} ${n(y + 7)}V${n(foot - 7)}A${n(w / 2)} 7 0 0 1 ${n(x)} ${n(foot - 7)}Z`, look) +
      path(`M${n(x)} ${n(y + 7)}A${n(w / 2)} 7 0 0 0 ${n(right)} ${n(y + 7)}`, outline(edge, 1.3)) + text(paint.text, 0, 5)
    case 'circle': return dot(cx, cy, w / 2, look) + ink
    case 'ring': return dot(cx, cy, w / 2, `fill="${paint.card}" stroke="${hue}" stroke-width="1.6"`) + dot(cx, cy, w / 2 - 5, look) + ink
    case 'choice': return drawn([[cx, y], [right, cy], [cx, foot], [x, cy]]) + ink
    case 'hexagon': return drawn([[x + SLANT, y], [right - SLANT, y], [right, cy], [right - SLANT, foot], [x + SLANT, foot], [x, cy]]) + ink
    case 'flag': return drawn([[x, y], [right, y], [right, foot], [x, foot], [x + SLANT, cy]]) + text(paint.text, 5)
    case 'lean right': return drawn([[x + SLANT, y], [right, y], [right - SLANT, foot], [x, foot]]) + ink
    case 'lean left': return drawn([[x, y], [right - SLANT, y], [right, foot], [x + SLANT, foot]]) + ink
    case 'wide foot': return drawn([[x + SLANT, y], [right - SLANT, y], [right, foot], [x, foot]]) + ink
    case 'wide top': return drawn([[x, y], [right, y], [right - SLANT, foot], [x + SLANT, foot]]) + ink
    default: return box(x, y, w, h, 7, look) + ink
  }
}

export function drawBlocks(pen: Pen, script: Script): Drawn {
  if (script.head !== '') return null
  const chart = read(script.lines)
  if (!chart || !settle(chart.grid)) return null
  const { grid: top, links } = chart
  const parents = (tile: Tile): Tile[] => (tile.home.owner ? [tile.home.owner, ...parents(tile.home.owner)] : [])
  const all: Tile[] = []
  const gather = (grid: Grid): void => grid.tiles.forEach(tile => {
    all.push(tile)
    if (tile.inside) gather(tile.inside)
  })
  gather(top)
  const tiles = all.filter(tile => tile.shape !== 'gap')
  const groups = tiles.filter(tile => tile.inside)
  const solids = tiles.filter(tile => !tile.inside)
  if (solids.length === 0 || tiles.length > MOST_TILES || links.length > MOST_LINKS || groups.some(group => parents(group).length > 2)) return null
  // A line from a block to itself, or to the group it stands in, has no clear way to go.
  if (links.some(({ from, to }) => from === to || parents(from).includes(to) || parents(to).includes(from))) return null

  // Only grids that lines pass through need wide gaps.
  const crossed = new Set<Grid>()
  const held = new Set<Grid>()
  for (const { from, to } of links) {
    const [one, other] = [[...parents(from).map(tile => tile.inside!), top], [...parents(to).map(tile => tile.inside!), top]]
    crossed.add(one.find(grid => other.includes(grid))!)
    ;[...one, ...other].forEach(grid => held.add(grid))
  }
  const effort: Effort = { left: MOST_STEPS }
  for (const [moreX, moreY] of [[0, 0], [10, 8], [26, 16], [52, 28], [84, 40]] as const) {
    const isLast = moreX === 84
    const gaps: Gaps = {
      x: grid => (crossed.has(grid) ? 32 + moreX : held.has(grid) ? 26 + moreX / 2 : 12),
      y: grid => (crossed.has(grid) ? 32 + moreY : held.has(grid) ? 26 + moreY / 2 : 12),
    }
    const drawn = attempt(pen, top, tiles, solids, groups, links, gaps, parents, 8 + moreY / 2, isLast, effort)
    if (drawn === 'too wide' || effort.left < 0) return null
    if (drawn) return drawn
  }
  return null
}

function attempt(pen: Pen, top: Grid, tiles: readonly Tile[], solids: readonly Tile[], groups: readonly Tile[], links: readonly Link[], gaps: Gaps, parents: (tile: Tile) => Tile[], apart: number, isLast: boolean, effort: Effort): Drawn | 'too wide' {
  const { paint, room } = pen
  const between = (top.columns! - 1) * gaps.x(top)
  const { least, good } = columnNeeds(top, gaps)
  const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, between)
  if (sum(least) > room * 1.25 - 2) return 'too wide'
  const widest = Math.min(210, Math.max(...good))
  const width = Math.max(sum(least), Math.min(room - 2, sum(good.map(one => Math.max(one, widest)))))
  if (lay(top, 0, 0, width, null, gaps) === null) return null

  const titles = new Map(groups.filter(hasTitle).map(group => {
    const text = wrap(group.text ?? group.id, group.area.w - PAD * 2, 11, 1, true)[0]!
    return [group, { text, area: { x: group.area.x + PAD, y: group.area.y + 7, w: wide(text, 11, true), h: 14 } }]
  }))
  const bounds = { x: 0, y: 0, w: width, h: Math.max(...tiles.map(tile => tile.area.y + tile.area.h)) }
  let ways: Spot[][] = []
  let notes: (Note | null)[] = []
  if (links.length > 0) {
    // Lines may run in the gaps of every grid, inside the edge of every group, and around it all.
    const [columns, rows]: [Lane[], Lane[]] = [[], []]
    const lanesOf = (grid: Grid) => {
      const real = grid.tiles.map((tile, at) => ({ tile, row: grid.rowOf[at]!, first: grid.starts[at]!, last: grid.starts[at]! + tile.span - 1 }))
      const inner = grid.owner?.area ?? bounds
      const gx = gaps.x(grid)
      const widths = evenOut(columnNeeds(grid, gaps).least, (grid.owner ? grid.owner.area.w - PAD * 2 : width) - (grid.columns! - 1) * gx)
      let x = grid.owner ? grid.owner.area.x + PAD : 0
      if (grid.owner) columns.push(...lanesIn(inner.x, x))
      widths.forEach((one, at) => {
        x += one
        columns.push(...(at < widths.length - 1 ? lanesIn(x, x + gx) : grid.owner ? lanesIn(x, inner.x + inner.w) : []))
        x += gx
      })
      const tops = new Map<number, [number, number]>()
      for (const { tile, row } of real) if (tile.shape !== 'gap') {
        const [low, high] = tops.get(row) ?? [Infinity, -Infinity]
        tops.set(row, [Math.min(low, tile.area.y), Math.max(high, tile.area.y + tile.area.h)])
      }
      const bands = [...tops].sort((a, b) => a[0] - b[0]).map(([, band]) => band)
      const ends = grid.owner ? [inner.y, ...bands.flat(), inner.y + inner.h] : bands.flat().slice(1, -1)
      for (let at = 0; at < ends.length; at += 2) rows.push(...lanesIn(ends[at]!, ends[at + 1]!))
      grid.tiles.forEach(tile => tile.inside && lanesOf(tile.inside))
    }
    lanesOf(top)
    columns.push(...lanesBeside(0, -1, apart), ...lanesBeside(bounds.w, 1, apart))
    rows.push(...lanesBeside(0, -1, apart), ...lanesBeside(bounds.h, 1, apart))

    const rails: Run[] = groups.flatMap(({ area: { x, y, w, h } }) => ([[[x, y], [x + w, y]], [[x, y + h], [x + w, y + h]], [[x, y], [x, y + h]], [[x + w, y], [x + w, y + h]]] as const).map(([from, to]): Run => ({ from, to, gap: 5, is: 'rail', kin: '-' })))
    const walls = links.map(({ from, to }) => {
      const open = new Set([...parents(from), ...parents(to)])
      return [...solids.filter(tile => !parents(tile).some(group => !open.has(group))), ...groups.filter(group => !open.has(group))].map(tile => tile.area).concat([...titles.values()].map(title => title.area))
    })
    const centre = ({ area }: Tile): Spot => [area.x + area.w / 2, area.y + area.h / 2]
    const isPointed = (tile: Tile) => ['circle', 'ring', 'choice', 'arrow'].includes(tile.shape)
    /** The side of a tile that a line leaves by: where it starts, how far it may stray, and where it would like to go. */
    const sideOf = (tile: Tile, other: Tile, way: number) => {
      const axis = way % 2 === 0 ? 1 : 0
      const { x, y, w, h } = tile.area
      const [low, long] = axis === 1 ? [y, h] : [x, w]
      const middle = low + long / 2
      const most = Math.max(0, long / 2 - (isPointed(tile) ? long * 0.3 : axis === 0 && !['square', 'round', 'group', 'double sided'].includes(tile.shape) ? 24 : 10))
      const [from, size] = axis === 1 ? [other.area.y, other.area.h] : [other.area.x, other.area.w]
      // Where the two stand face to face, the line goes straight across.
      const [start, end] = [Math.max(low, from), Math.min(low + long, from + size)]
      const facing = end - start > 16 ? (long <= size ? middle : from + size / 2) : middle
      const wish = isPointed(tile) ? middle : Math.max(middle - most, Math.min(middle + most, facing))
      const edge = [x + w, y + h, x, y][way]!
      const door = (at: number, toll: number): Door => ({ at: axis === 1 ? [edge, at] : [at, edge], way, toll })
      return { middle, most, wish, door }
    }
    const waysOut = (tile: Tile, other: Tile): number[] => {
      const [a, b] = [tile.area, other.area]
      const gaps = [b.x - (a.x + a.w), b.y - (a.y + a.h), a.x - (b.x + b.w), a.y - (b.y + b.h)]
      // Facing sides first, then those beside them, and the far side last.
      return gaps.map((gap, way) => (gap >= -1 ? 0 : gaps[(way + 2) & 3]! >= -1 ? 45 : 16))
    }
    const pairOf = ({ from, to }: Link) => [tiles.indexOf(from), tiles.indexOf(to)].sort((a, b) => a - b).join(' ')
    const pairs = links.map(pairOf)
    const doors = (at: number, isStart: boolean, laid: readonly (Spot[] | null)[], isAgain: boolean): Door[] => {
      const { from, to } = links[at]!
      const [tile, other] = isStart ? [from, to] : [to, from]
      const wayAt = (link: number, isFirst: boolean) => {
        const line = laid[link]
        if (!line) return -1
        const [one, next] = isFirst ? [line[0]!, line[1]!] : [line.at(-1)!, line.at(-2)!]
        return HEADINGS.findIndex(([x, y]) => x === Math.sign(next[0] - one[0]) && y === Math.sign(next[1] - one[1]))
      }
      const out = isAgain ? wayAt(at, isStart) : -1
      if (out < 0) {
        const twins = pairs.flatMap((pair, link) => (pair === pairs[at] ? [link] : []))
        const shift = (twins.indexOf(at) - (twins.length - 1) / 2) * 14
        return waysOut(tile, other).flatMap((toll, way) => {
          const { middle, most, wish, door } = sideOf(tile, other, way)
          // The spot straight across from where the other end would like to be saves a small step.
          const across = sideOf(other, tile, (way + 2) & 3).wish + shift
          return [0, -14, 14].flatMap(more => (Math.abs(wish + shift + more - middle) <= most + 0.1 ? [door(wish + shift + more, toll + Math.abs(more) * 0.5)] : [])).concat(Math.abs(across - middle) <= most ? [door(across, toll + 3)] : []).concat(most < 7 || Math.abs(wish + shift - middle) > most ? [door(middle, toll + 4)] : [])
        })
      }
      // Now that all sides are known, the lines on one side share it, in the order of where they go.
      const axis = out % 2 === 0 ? 1 : 0
      const sharing = links.flatMap((link, place) => [true, false].flatMap(isFirst => {
        const [own, far] = isFirst ? [link.from, link.to] : [link.to, link.from]
        return own === tile && wayAt(place, isFirst) === out ? [{ place, wish: sideOf(tile, far, out).wish, far: centre(far)[axis] }] : []
      })).sort((a, b) => a.wish - b.wish || a.far - b.far || a.place - b.place)
      const side = sideOf(tile, other, out)
      const step = Math.min(14, (side.most * 2) / Math.max(1, sharing.length - 1))
      const spots = sharing.map(one => one.wish)
      spots.forEach((spot, index) => index > 0 && (spots[index] = Math.max(spot, spots[index - 1]! + step)))
      const drift = spots.reduce((total, spot, index) => total + spot - sharing[index]!.wish, 0) / spots.length
      const low = Math.max(side.middle - side.most, Math.min(side.middle + side.most - (spots.at(-1)! - spots[0]!), spots[0]! - drift))
      const own = spots[sharing.findIndex(one => one.place === at)]! - spots[0]! + low
      const tries = [own, side.wish, sideOf(other, tile, (out + 2) & 3).wish, own - 14, own + 14, laid[at]![isStart ? 0 : laid[at]!.length - 1]![axis]]
      return tries.flatMap((spot, index) => (Math.abs(spot - side.middle) <= side.most + 0.1 ? [side.door(spot, index * 2)] : []))
    }
    const far = links.map(({ from, to }) => {
      const [a, b] = [centre(from), centre(to)]
      return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + (Math.min(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) > 2 ? 400 : 0)
    })
    const order = links.map((_, at) => at).sort((a, b) => far[a]! - far[b]! || a - b)
    const laid = layLines(links.length, (at, now, isAgain) => ({ from: doors(at, true, now, isAgain), to: doors(at, false, now, isAgain), walls: walls[at]!, kin: '' }), order, columns, rows, rails, effort)
    if (!laid || (!isLast && hasStep(laid))) return null
    const edges = rails.map(areaOf).map(({ x, y, w, h }) => ({ x: x - 1, y: y - 1, w: w + 2, h: h + 2 }))
    const placed = placeNotes(links.map(link => link.text), laid, [...solids.map(tile => tile.area), ...[...titles.values()].map(title => title.area), ...edges])
    if (!placed) return null
    // A round or slanted side lies further in than its area.
    ways = laid.map((way, at) => {
      const { from, to } = links[at]!
      const reach = (spot: Spot, next: Spot, tile: Tile): Spot => {
        const out = HEADINGS.findIndex(([x, y]) => x === Math.sign(next[0] - spot[0]) && y === Math.sign(next[1] - spot[1]))
        const off = out % 2 === 0 ? spot[1] - centre(tile)[1] : spot[0] - centre(tile)[0]
        const by = inset(tile, out, off)
        return [spot[0] - HEADINGS[out]![0] * by, spot[1] - HEADINGS[out]![1] * by]
      }
      return [reach(way[0]!, way[1]!, from), ...way.slice(1, -1), reach(way.at(-1)!, way.at(-2)!, to)]
    })
    notes = placed
  }

  const reach = [...tiles.map(tile => tile.area), ...ways.flatMap(way => runsOf(way, '').map(areaOf)), ...notes.flatMap(note => (note ? [note.area] : []))]
  const [left, up] = [Math.min(...reach.map(area => area.x)) - 1, Math.min(...reach.map(area => area.y)) - 1]
  const [whole, tall] = [Math.max(...reach.map(area => area.x + area.w)) + 1 - left, Math.max(...reach.map(area => area.y + area.h)) + 1 - up]
  if (whole > room * 1.25) return 'too wide'
  if (tall > 1600) return null

  const count = tiles.length + links.length
  const ground = (depth: number) => mix(paint.card, paint.quiet, 0.055 + depth * 0.045)
  const blocks = tiles.map((tile, at) => {
    if (!tile.inside) return part(at, count, tileShape(pen, tile))
    const title = titles.get(tile)
    const { x, y, w, h } = tile.area
    return part(at, count, box(x, y, w, h, 11, `fill="${ground(parents(tile).length)}" stroke="${mix(paint.card, paint.quiet, 0.35)}" stroke-width="1"`) + (title ? words(title.area.x, title.area.y + 7, title.text, { size: 11, color: paint.text, bold: true }) : ''))
  })
  const lines = links.map(({ look, heads }, at) => {
    const note = notes[at]
    return part(tiles.length + at, count, lineShape(ways[at]!, paint.quiet, look, heads) + (note ? stack(note.area.x + note.area.w / 2, note.area.y + note.area.h / 2, note.lines, { size: 11, color: paint.text, at: 'middle' }) : ''), 'trace')
  })
  return { body: `<g transform="translate(${n(-left)} ${n(-up)})">${blocks.join('')}${lines.join('')}</g>`, width: whole, height: tall, count: plural(solids.filter(tile => tile.shape !== 'arrow').length || solids.length, 'block'), say: sayAll(top, tiles, links) }
}

const WAY_WORDS = ['right', 'down', 'left', 'up']

function sayAll(top: Grid, tiles: readonly Tile[], links: readonly Link[]): string {
  const said = (tile: Tile) => ((tile.text ?? tile.id) || tile.id).replace(/\s+/g, ' ')
  // Two that carry the same words are told apart by their ids.
  const nameOf = (tile: Tile) => (said(tile) !== tile.id && tiles.some(other => other !== tile && said(other) === said(tile)) ? `${said(tile)} [${tile.id}]` : said(tile))
  const sayTile = (tile: Tile): string => {
    if (tile.shape === 'gap') return tile.span > 1 ? `${tile.span} empty places` : 'an empty place'
    const width = tile.span > 1 ? `, ${tile.span} columns wide` : ''
    if (tile.shape === 'arrow') return `an arrow ${tile.heads.map(head => WAY_WORDS[head]).join(' and ')}${tile.text ? ` saying ${said(tile)}` : ''}${width}`
    if (tile.inside) return `${nameOf(tile) === '' ? 'a group' : `group ${nameOf(tile)}`}${width} (${sayGrid(tile.inside)})`
    return `${nameOf(tile)}${tile.shape === 'square' || tile.shape === 'round' ? '' : `, ${{ 'pill': 'a pill', 'double sided': 'a routine', 'store': 'a store', 'circle': 'a circle', 'ring': 'a double circle', 'flag': 'a flag', 'choice': 'a decision', 'hexagon': 'a hexagon', 'lean right': 'a slanted box', 'lean left': 'a box slanted left', 'wide foot': 'a box with a wide foot', 'wide top': 'a box with a wide top', 'group': 'a group' }[tile.shape]}`}${width}`
  }
  const sayGrid = (grid: Grid) => Array.from({ length: grid.rowOf.at(-1)! + 1 }, (_, row) => grid.tiles.filter((_, at) => grid.rowOf[at] === row).map(sayTile).join('; ')).map((row, at, all) => (all.length > 1 ? `row ${at + 1}: ${row}` : row)).join('. ')
  const sayLink = ({ from, to, text, heads, look }: Link) => {
    const ends = { '>': 'arrow', '<': 'arrow', 'x': 'cross', 'o': 'circle' } as Record<string, string>
    const [one, other] = heads
    const joint = one !== '' && other !== '' ? 'both ways with' : one !== '' ? 'from' : other !== '' ? 'to' : 'joined to'
    const marks = [one, other].filter(head => head === 'x' || head === 'o').map(head => ends[head])
    return `${nameOf(from)} ${joint} ${nameOf(to)}${text === '' ? '' : `: ${text.replace(/\s+/g, ' ')}`}${look === 'plain' ? '' : ` (${look})`}${marks.length > 0 ? ` (${marks.join(' and ')} end)` : ''}`
  }
  return `Block diagram. ${sayGrid(top)}.${links.length > 0 ? ` Lines: ${links.map(sayLink).join('; ')}.` : ''}`
}

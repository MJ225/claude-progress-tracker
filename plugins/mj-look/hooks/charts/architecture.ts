// Draws an architecture: services as cards with an icon, placed by the sides their lines leave from, in frames for their groups.
import { mix } from '../color'
import type { Hex } from '../color'
import { box, cut, dot, n, outline, part, path, plural, stack, tip, wash, wide, words, wrap } from './pen'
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

type Thing = {
  id: string
  kind: 'service' | 'junction' | 'group'
  icon: string
  name: string
  home: Thing | null
  kids: Thing[]
  /** Its cells: first within its group, in the end within the whole. */
  col: number
  row: number
  cols: number
  rows: number
}
type End = { thing: Thing; way: number; isGroup: boolean; hasHead: boolean }
type Link = { ends: [End, End]; text: string }
type Row = { isRow: boolean; members: Thing[] }
type Plan = { things: Thing[]; links: Link[]; aligned: Row[] }

// Six cards stand side by side at 640 px, five at 420; four such rows are what one still takes in. More lines than this are a tangle.
const MOST_THINGS = 20
const MOST_LINKS = 28
const MOST_GROUPS = 10

const ID = '[\\p{L}\\p{M}\\p{N}_-]+'
const THING = new RegExp(`^(group|service)\\s+(${ID})\\s*(?:\\(\\s*([^()"]*?)\\s*\\))?\\s*(?:\\[(\\s*"[^"]*"\\s*|[^\\]]*)\\])?(?:\\s*\\bin\\s+(${ID}))?$`, 'u')
const JUNCTION = new RegExp(`^junction\\s+(${ID})(?:\\s+in\\s+(${ID}))?$`, 'u')
const LINK = new RegExp(`^(${ID})(\\{group\\})?\\s*:\\s*([TBLR])\\s*(<)?-(?:\\[(\\s*"[^"]*"\\s*|[^\\]]*)\\])?-(>)?\\s*([TBLR])\\s*:\\s*(${ID})(\\{group\\})?$`, 'u')
const WAYS = 'RBLT'

function read(lines: readonly string[]): Plan | null {
  const known = new Map<string, Thing>()
  const homes = new Map<Thing, string>()
  const [links, aligned]: [Link[], Row[]] = [[], []]
  const add = (kind: Thing['kind'], id: string, icon: string, name: string, home: string | undefined) => {
    if (known.has(id)) return false
    const thing: Thing = { id, kind, icon, name: plain(name) || id, home: null, kids: [], col: 0, row: 0, cols: 1, rows: 1 }
    known.set(id, thing)
    if (home !== undefined) homes.set(thing, home)
    return true
  }
  const later: string[] = []
  for (const given of lines) {
    const line = given.trim()
    const thing = THING.exec(line)
    const junction = JUNCTION.exec(line)
    if (thing) {
      if (!add(thing[1] as Thing['kind'], thing[2]!, thing[3] ?? '', thing[4] ?? '', thing[5])) return null
    } else if (junction) {
      if (!add('junction', junction[1]!, '', '', junction[2])) return null
    } else later.push(line)
  }
  for (const [thing, id] of homes) {
    const home = known.get(id)
    if (home?.kind !== 'group') return null
    thing.home = home
    home.kids.push(thing)
  }
  // A group may not end up inside itself.
  for (const thing of known.values()) if (homesOf(thing).length > known.size) return null
  for (const line of later) {
    const [isAlign, axis, ids] = /^align\s+(row|column)\s+(.+)$/.exec(line) ?? []
    if (isAlign !== undefined) {
      const members = ids!.trim().split(/\s+/).map(id => known.get(id))
      if (members.length < 2 || new Set(members).size < members.length || members.some(member => !member || member.kind === 'group')) return null
      aligned.push({ isRow: axis === 'row', members: members as Thing[] })
      continue
    }
    const found = LINK.exec(line)
    if (!found) return null
    const [, one, isOneGroup, oneWay, start, text, end, otherWay, other, isOtherGroup] = found
    const [from, to] = [known.get(one!), known.get(other!)]
    if (!from || !to || from === to || from.kind === 'group' || to.kind === 'group') return null
    // `{group}` stands for the frame around a service: there must be one, and the line must lead out of it.
    if ((isOneGroup && (!from.home || homesOf(to).includes(from.home))) || (isOtherGroup && (!to.home || homesOf(from).includes(to.home)))) return null
    links.push({
      ends: [{ thing: from, way: WAYS.indexOf(oneWay!), isGroup: isOneGroup !== undefined, hasHead: start !== undefined }, { thing: to, way: WAYS.indexOf(otherWay!), isGroup: isOtherGroup !== undefined, hasHead: end !== undefined }],
      text: plain(text ?? ''),
    })
  }
  return known.size > 0 ? { things: [...known.values()], links, aligned } : null
}

/** The groups around a thing, the nearest first. */
function homesOf(thing: Thing): Thing[] {
  const homes: Thing[] = []
  for (let home = thing.home; home && homes.length < 200; home = home.home) homes.push(home)
  return homes
}

/** A thing to be placed, with the cell of every service it holds. A whole group moves as one. */
type Piece = { thing: Thing; x: number; y: number; w: number; h: number }
/** What a line or a shared row asks of two pieces. The cells are those of its services within their pieces. */
type Tie = { a: number; b: number; from: Spot; to: Spot; way: number; back: number; isAlign: boolean; isRow: boolean }

/**
 * Finds the cells of all that stands in one group. Each piece in turn goes where the sides of its lines cost least: facing
 * sides want one row or column, a corner wants its two ends askew, and no line should run over a third piece.
 */
function settle(kids: readonly Thing[], plan: Plan, mostCols: number, isUpright: boolean): { cols: number; rows: number } | null {
  if (kids.length === 0) return { cols: 1, rows: 1 }
  const pieces: Piece[] = []
  for (const kid of kids) {
    if (kid.kind === 'group') {
      const inside = new Set(plan.things.filter(thing => homesOf(thing).includes(kid)))
      const out = plan.links.flatMap(link => link.ends.filter((end, at) => inside.has(end.thing) && !inside.has(link.ends[1 - at]!.thing)))
      const size = settle(kid.kids, plan, mostCols, out.filter(end => end.way % 2 === 0).length > out.length / 2)
      if (!size) return null
      ;[kid.cols, kid.rows] = [size.cols, size.rows]
    }
    pieces.push({ thing: kid, x: 0, y: 0, w: kid.cols, h: kid.rows })
  }
  /** The piece a service is part of, and its cell in there. */
  const find = (thing: Thing): { at: number; cell: Spot } | null => {
    let [col, row, now] = [0, 0, thing]
    for (;;) {
      const at = kids.indexOf(now)
      if (at >= 0) return { at, cell: [col, row] }
      ;[col, row] = [col + now.col, row + now.row]
      if (!now.home) return null
      now = now.home
    }
  }
  const ties: Tie[] = []
  const tie = (one: Thing, other: Thing, rest: Omit<Tie, 'a' | 'b' | 'from' | 'to'>) => {
    const [a, b] = [find(one), find(other)]
    if (a && b && a.at !== b.at) ties.push({ a: a.at, b: b.at, from: a.cell, to: b.cell, ...rest })
  }
  for (const { ends: [one, other] } of plan.links) tie(one.thing, other.thing, { way: one.way, back: other.way, isAlign: false, isRow: false })
  for (const { isRow, members } of plan.aligned) members.slice(1).forEach((member, at) => tie(members[at]!, member, { way: 0, back: 0, isAlign: true, isRow }))
  /** Several on one side of one: they should stand in one line, in the order they were written. */
  const fans: { a: number; b: number; axis: 0 | 1; isFacing: boolean }[] = []
  const side = (one: Tie, isA: boolean) => (isA ? `${one.a} ${one.from} ${one.way}` : `${one.b} ${one.to} ${one.back}`)
  const real = ties.filter(one => !one.isAlign)
  real.forEach((one, at) => real.slice(at + 1).forEach(other => {
    for (const isA of [true, false]) for (const isOtherA of [true, false]) {
      if (side(one, isA) !== side(other, isOtherA)) continue
      const [a, b] = [isA ? one.b : one.a, isOtherA ? other.b : other.a]
      if (a !== b) fans.push({ a: Math.min(a, b), b: Math.max(a, b), axis: (isA ? one.way : one.back) % 2 === 0 ? 1 : 0, isFacing: [one, other].every(({ way, back }) => ((way + 2) & 3) === back) })
    }
  }))

  const isIn = pieces.map(() => false)
  const holds = (piece: Piece, x0: number, y0: number, x1: number, y1: number) => piece.x <= Math.max(x0, x1) && piece.x + piece.w > Math.min(x0, x1) && piece.y <= Math.max(y0, y1) && piece.y + piece.h > Math.min(y0, y1)
  const priceOf = ({ a, b, from, to, way, back, isAlign, isRow }: Tie): number => {
    const [one, other] = [pieces[a]!, pieces[b]!]
    const [ax, ay, bx, by] = [one.x + from[0], one.y + from[1], other.x + to[0], other.y + to[1]]
    if (isAlign) {
      const [along, across] = isRow ? [bx - ax, by - ay] : [by - ay, bx - ax]
      return (across === 0 ? 0 : 300 + 30 * Math.abs(across)) + (along < 1 ? 300 + 30 * (1 - along) : (along - 1) * 2)
    }
    /** How far the other lies beyond this one, that way. */
    const beyond = (heading: number, dx: number, dy: number) => HEADINGS[heading]![0] * dx + HEADINGS[heading]![1] * dy
    const blocked = (x0: number, y0: number, x1: number, y1: number) => {
      let count = 0
      for (let at = 0; at < pieces.length; at += 1) if (isIn[at] && at !== a && at !== b && holds(pieces[at]!, x0, y0, x1, y1)) count += 1
      return count
    }
    if (((way + 2) & 3) === back) {
      const gap = [other.x - one.x - one.w, other.y - one.y - one.h, one.x - other.x - other.w, one.y - other.y - other.h][way]!
      const across = Math.abs(way % 2 === 0 ? by - ay : bx - ax)
      return (gap < 0 ? 90 - gap * 10 : gap * 1.5) + across * 6 + (across === 0 ? blocked(ax, ay, bx, by) * 14 : 0)
    }
    if (way === back) {
      const [along, across] = way % 2 === 0 ? [bx - ax, by - ay] : [by - ay, bx - ax]
      return Math.abs(along) * 3 + (across === 0 ? 60 : Math.abs(across) * 1.5)
    }
    const [there, here] = [beyond(way, bx - ax, by - ay), beyond(back, ax - bx, ay - by)]
    const corner: Spot = way % 2 === 0 ? [bx, ay] : [ax, by]
    return (there < 1 ? 45 + (1 - there) * 8 : (there - 1) * 2) + (here < 1 ? 45 + (1 - here) * 8 : (here - 1) * 2) + (blocked(ax, ay, ...corner) + blocked(...corner, bx, by)) * 7
  }
  const cost = (limit: number): number => {
    let sum = 0
    for (const one of ties) {
      if (isIn[one.a] && isIn[one.b]) sum += priceOf(one)
      if (sum >= limit) return Infinity
    }
    for (const { a, b, axis, isFacing } of fans) if (isIn[a] && isIn[b]) {
      const [one, other] = [pieces[a]!, pieces[b]!]
      if (axis === 0 ? one.x > other.x : one.y > other.y) sum += 4
      if (isFacing) sum += Math.min(2, Math.abs(axis === 0 ? one.y - other.y : one.x - other.x)) * 5
    }
    const { w, h } = around()
    return sum + (w + h) * 0.5 + Math.max(0, w - mostCols) * 12
  }
  const around = () => {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
    pieces.forEach((piece, at) => {
      if (!isIn[at]) return
      ;[x0, y0, x1, y1] = [Math.min(x0, piece.x), Math.min(y0, piece.y), Math.max(x1, piece.x + piece.w), Math.max(y1, piece.y + piece.h)]
    })
    return x1 < x0 ? { x: 0, y: 0, w: 0, h: 0 } : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
  }
  const isFree = (at: number) => {
    const { x, y, w, h } = pieces[at]!
    return pieces.every((other, place) => place === at || !isIn[place] || other.x >= x + w || x >= other.x + other.w || other.y >= y + h || y >= other.y + other.h)
  }
  /** The best place for one piece, also where the others would first have to make room for it. */
  const place = (at: number, limit: number): number => {
    const piece = pieces[at]!
    const olds = pieces.map(({ x, y }): Spot => [x, y])
    isIn[at] = false
    const { x: x0, y: y0, w: across, h: tall } = around()
    // The others cost at least this much, wherever this one goes.
    const rest = ties.reduce((sum, one) => sum + (isIn[one.a] && isIn[one.b] ? priceOf(one) : 0), 0)
    isIn[at] = true
    const own = ties.filter(one => (one.a === at || one.b === at) && isIn[one.a] && isIn[one.b])
    const ownPrice = () => own.reduce((sum, one) => sum + priceOf(one), 0)
    let [best, spots] = [limit, olds]
    const put = (list: readonly Spot[]) => list.forEach(([x, y], index) => ([pieces[index]!.x, pieces[index]!.y] = [x, y]))
    for (const push of ['none', 'x', 'y'] as const) {
      for (let x = x0 - piece.w; x <= x0 + across; x += 1) for (let y = y0 - piece.h; y <= y0 + tall; y += 1) {
        if (push === 'none') [piece.x, piece.y] = [x, y]
        else {
          put(olds)
          ;[piece.x, piece.y] = [x, y]
          if (isFree(at)) continue
          pieces.forEach((other, index) => {
            if (index === at || !isIn[index]) return
            if (push === 'x' && other.x >= x) other.x += piece.w
            if (push === 'y' && other.y >= y) other.y += piece.h
          })
        }
        if (!isFree(at) || (push === 'none' && rest + ownPrice() >= best)) continue
        const sum = cost(best)
        if (sum < best - 0.01) [best, spots] = [sum, pieces.map(one => [one.x, one.y] as Spot)]
      }
      if (push === 'none') {
        put(spots)
        const isWell = ownPrice() < own.length * 1.5
        put(olds)
        // Nobody has to move for one that stands well.
        if (isWell) break
      }
    }
    put(spots)
    return best
  }

  // Pieces that hang together are placed together, then the bunches side by side.
  const bunch = pieces.map((_, at) => at)
  for (const { a, b } of ties) {
    const [one, other] = [Math.min(bunch[a]!, bunch[b]!), Math.max(bunch[a]!, bunch[b]!)]
    bunch.forEach((name, at) => name === other && (bunch[at] = one))
  }
  const areas: { members: number[]; w: number; h: number }[] = []
  for (const name of new Set(bunch)) {
    const members = bunch.flatMap((one, at) => (one === name ? [at] : []))
    isIn.fill(false)
    const left = [...members]
    let first = true
    let sum = 0
    while (left.length > 0) {
      const pull = (at: number) => ties.filter(one => (one.a === at && isIn[one.b]) || (one.b === at && isIn[one.a])).length
      const next = first ? left[0]! : left.reduce((one, other) => (pull(other) > pull(one) ? other : one))
      left.splice(left.indexOf(next), 1)
      isIn[next] = true
      if (!first) sum = place(next, Infinity)
      first = false
    }
    for (let round = 0; round < 3 && members.length > 2; round += 1) {
      const last = sum
      for (const at of members) sum = place(at, cost(Infinity))
      // Two on one side of a third that would do better in each other's place change over.
      for (const { a, b } of fans) {
        const [one, other] = [pieces[a]!, pieces[b]!]
        if (!isIn[a] || !isIn[b] || one.w !== other.w || one.h !== other.h) continue
        const swap = () => ([one.x, one.y, other.x, other.y] = [other.x, other.y, one.x, one.y])
        swap()
        const now = cost(sum)
        if (now < sum - 0.01) sum = now
        else swap()
      }
      if (sum > last - 0.01) break
    }
    // Rows and columns that ended up empty go.
    for (const [axis, size] of [['x', 'w'], ['y', 'h']] as const) {
      const all = members.map(at => pieces[at]!)
      const [from, to] = [Math.min(...all.map(one => one[axis])), Math.max(...all.map(one => one[axis] + one[size]))]
      let gone = 0
      const moved = all.map(one => one[axis])
      for (let cell = from; cell < to; cell += 1) {
        if (!all.some(one => one[axis] <= cell && one[axis] + one[size] > cell)) gone += 1
        else all.forEach((one, at) => one[axis] === cell && (moved[at] = cell - from - gone))
      }
      all.forEach((one, at) => (one[axis] = moved[at]!))
    }
    areas.push({ members, ...around() })
  }
  let [x, y, tall] = [0, 0, 0]
  for (const { members, w, h } of areas) {
    if (!isUpright && x > 0 && x + w > mostCols) [x, y, tall] = [0, y + tall, 0]
    members.forEach(at => {
      pieces[at]!.x += x
      pieces[at]!.y += y
    })
    if (isUpright) y += h
    else [x, tall] = [x + w, Math.max(tall, h)]
  }
  pieces.forEach(({ thing, x, y }) => ([thing.col, thing.row] = [x, y]))
  return { cols: Math.max(...pieces.map(one => one.x + one.w)), rows: Math.max(...pieces.map(one => one.y + one.h)) }
}

const ICON = 26
const TITLE = 21
const DOT = 5

/** The icons, each on a field of 24 by 24: solid, with its inner lines left open. */
function iconShape(name: string, x: number, y: number, size: number, color: string, ground: string): string {
  const ink = `fill="${color}"`
  const gap = (width: number) => outline(ground, width)
  const shapes = ((): string => {
    switch (name) {
      case 'cloud': return path('M6.5 19.5A5 5 0 0 1 5.6 9.6A6.8 6.8 0 0 1 18.6 9.9A4.9 4.9 0 0 1 18 19.5Z', ink)
      case 'database': return path('M4 6C4 3.2 20 3.2 20 6V18C20 20.8 4 20.8 4 18Z', ink) + path('M4 6.6C4 9.4 20 9.4 20 6.6M4 12.4C4 15.2 20 15.2 20 12.4', gap(1.6))
      case 'disk': return box(3, 3, 18, 18, 4, ink) + dot(12, 11, 5.6, `fill="${ground}"`) + dot(12, 11, 1.9, ink) + path('M7 18.6H11', gap(1.7))
      case 'server': return [3, 13].map(top => box(3, top, 18, 8, 2.4, ink) + dot(7.2, top + 4, 1.3, `fill="${ground}"`) + path(`M12 ${top + 4}H17.4`, gap(1.6))).join('')
      case 'internet': return dot(12, 12, 9.4, ink) + path('M2.6 12H21.4M12 2.6C6.6 7.6 6.6 16.4 12 21.4M12 2.6C17.4 7.6 17.4 16.4 12 21.4', gap(1.5))
      default: return [[3, 3], [13, 3], [3, 13], [13, 13]].map(([left, top]) => box(left!, top!, 8, 8, 2.4, ink)).join('')
    }
  })()
  return `<g transform="translate(${n(x)} ${n(y)}) scale(${Math.round((size / 24) * 1000) / 1000})">${shapes}</g>`
}

/** One colour for each sort of service, the same as for stores and plain blocks in a block diagram. */
const hueOf = ({ paint }: Pen, icon: string): Hex => {
  const hues: Record<string, Hex> = { server: paint.accent, database: paint.service, disk: paint.change, cloud: paint.read, internet: paint.find }
  return hues[icon] ?? paint.rest
}

type Wish = { isTight: boolean; more: number; footed: Set<Thing>; wider: Map<Thing, number> }

export function drawArchitecture(pen: Pen, script: Script): Drawn {
  if (script.head !== '') return null
  const plan = read(script.lines)
  if (!plan) return null
  const groups = plan.things.filter(thing => thing.kind === 'group')
  if (plan.things.length - groups.length > MOST_THINGS || groups.length > MOST_GROUPS || plan.links.length > MOST_LINKS) return null
  if (!plan.things.some(thing => thing.kind === 'service') || groups.some(group => homesOf(group).length > 2)) return null

  const size = settle(plan.things.filter(thing => !thing.home), plan, Math.max(2, Math.floor((pen.room * 1.15 + 34) / 122)), false)
  if (!size) return null
  // From cells within a group to cells within the whole, the outer groups first.
  for (const thing of [...plan.things].sort((a, b) => homesOf(a).length - homesOf(b).length)) if (thing.home) [thing.col, thing.row] = [thing.col + thing.home.col, thing.row + thing.home.row]
  // What was said to stand in line has to.
  for (const { isRow, members } of plan.aligned) {
    const isWrong = members.slice(1).some((member, at) => (isRow ? member.row !== members[at]!.row || member.col <= members[at]!.col : member.col !== members[at]!.col || member.row <= members[at]!.row))
    if (isWrong) return null
  }

  const effort: Effort = { left: MOST_STEPS }
  const wish: Wish = { isTight: false, more: 0, footed: new Set(), wider: new Map() }
  for (let tries = 0; tries < 9; tries += 1) {
    const drawn = attempt(pen, plan, groups, size, wish, effort)
    if (effort.left < 0) return null
    if (drawn === 'too wide') {
      // Once more with small cards, as close as lines allow.
      if (wish.isTight) return null
      Object.assign(wish, { isTight: true, more: 0 })
      continue
    }
    if (drawn === 'again') continue
    if (drawn) return drawn
    wish.more += 12 + wish.more / 2
  }
  return null
}

function attempt(pen: Pen, plan: Plan, groups: readonly Thing[], { cols, rows }: { cols: number; rows: number }, wish: Wish, effort: Effort): Drawn | 'too wide' | 'again' {
  const { paint, room } = pen
  const { things, links } = plan
  const PAD = wish.isTight ? 9 : 13
  const services = things.filter(thing => thing.kind === 'service')
  const cards = things.filter(thing => thing.kind !== 'junction')
  const endsAt = (card: Thing, way: number) => links.reduce((sum, link) => sum + link.ends.filter(end => end.thing === card && end.way === way).length, 0)
  const titleWidth = (group: Thing) => Math.min(190, wide(group.name.replace(/\n/g, ' '), 11.5, true)) + (group.icon === '' ? 0 : 20)

  // The edge of a frame lies outside the frames in it that begin or end at the same row or column.
  const pad = (group: Thing, side: number): number => {
    const edge = (one: Thing) => [one.col + one.cols, one.row + one.rows, one.col, one.row][side]
    const title = (side === 3 && !wish.footed.has(group)) || (side === 1 && wish.footed.has(group)) ? TITLE - 3 : 0
    return PAD + title + Math.max(0, ...group.kids.filter(kid => kid.kind === 'group' && edge(kid) === edge(group)).map(kid => pad(kid, side)))
  }
  const padAt = (side: number, at: number) => Math.max(0, ...groups.filter(group => [group.col + group.cols, group.row + group.rows, group.col, group.row][side] === at).map(group => pad(group, side)))
  /** Many lines on one side of a card need room to turn. */
  const crowd = (way: number, at: number) => Math.max(0, ...cards.flatMap(card => [way, (way + 2) & 3].map(side => ([card.col + 1, card.row + 1, card.col, card.row][side] === at ? (endsAt(card, side) - 2) * 9 : 0))))
  const gapsOf = (count: number, before: number, after: number, least: number) => Array.from({ length: count + 1 }, (_, at) => {
    const pads = padAt(before, at) + padAt(after, at)
    return at === 0 || at === count ? pads : crowd(after, at) + Math.max(least, pads + (padAt(before, at) > 0 && padAt(after, at) > 0 ? 28 : pads > 0 ? 20 : 0)) + wish.more
  })
  const [gapX, gapY] = [gapsOf(cols, 0, 2, wish.isTight ? 28 : 36), gapsOf(rows, 1, 3, wish.isTight ? 28 : 34)]

  // All cards are of one size: as wide as there is room for, as tall as the longest name asks.
  const isCardCol = Array.from({ length: cols }, (_, col) => cards.some(card => (card.kind === 'service' || card.kids.length === 0) && card.col === col))
  const isCardRow = Array.from({ length: rows }, (_, row) => cards.some(card => (card.kind === 'service' || card.kids.length === 0) && card.row === row))
  const gapSum = gapX.reduce((sum, gap) => sum + gap, 0) + isCardCol.filter(isCard => !isCard).length * DOT * 2 + 2
  const cardCols = Math.max(1, isCardCol.filter(Boolean).length)
  const linesAt = (width: number) => services.map(({ name }) => wrap(name, width - (wish.isTight ? 10 : 16), 12, 4, true))
  const isWhole = (width: number) => linesAt(width).every((lines, at) => lines.length <= 3 && lines.join('').replace(/\s/g, '') === services[at]!.name.replace(/\s/g, ''))
  let cardWidth = Math.max(wish.isTight ? 62 : 76, Math.min(124, (room - gapSum) / cardCols))
  const most = Math.min(150, (room * 1.25 - gapSum) / cardCols)
  while (cardWidth < most && !isWhole(cardWidth)) cardWidth += 4
  if (cardWidth * cardCols + gapSum > room * 1.25) return 'too wide'
  const names = linesAt(cardWidth)
  const atSide = (way: number) => Math.max(...cards.map(card => endsAt(card, way)))
  const cardHeight = Math.max(18 + ICON + 5 + Math.max(...names.map(lines => lines.length)) * 15.6, 24 + Math.max(atSide(0), atSide(2)) * 9)

  const colWidths = isCardCol.map(isCard => (isCard ? cardWidth : DOT * 2))
  const spanOf = (group: Thing) => colWidths.slice(group.col, group.col + group.cols).reduce((sum, width) => sum + width, 0) + gapX.slice(group.col + 1, group.col + group.cols).reduce((sum, gap) => sum + gap, 0) + pad(group, 0) + pad(group, 2)
  // Inner frames first, as they make the outer ones wider too.
  for (const group of [...groups].sort((a, b) => a.cols - b.cols)) {
    const short = (wish.wider.get(group) ?? titleWidth(group) + PAD * 2) - spanOf(group)
    if (short > 0) for (let col = group.col; col < group.col + group.cols; col += 1) colWidths[col]! += short / group.cols
  }
  const placesOf = (sizes: readonly number[], gaps: readonly number[]) => sizes.map((_, at) => sizes.slice(0, at).reduce((sum, size) => sum + size, 0) + gaps.slice(0, at + 1).reduce((sum, gap) => sum + gap, 0))
  const rowHeights = isCardRow.map(isCard => (isCard ? cardHeight : DOT * 2))
  const [xs, ys] = [placesOf(colWidths, gapX), placesOf(rowHeights, gapY)]
  const [width, height] = [xs.at(-1)! + colWidths.at(-1)! + gapX.at(-1)!, ys.at(-1)! + rowHeights.at(-1)! + gapY.at(-1)!]
  if (width > room * 1.25) return 'too wide'
  if (height > 1600) return 'too wide'

  const areas = new Map(things.map((thing): [Thing, Area] => {
    if (thing.kind === 'group') {
      const [last, foot] = [thing.col + thing.cols - 1, thing.row + thing.rows - 1]
      const [x, y] = [xs[thing.col]! - pad(thing, 2), ys[thing.row]! - pad(thing, 3)]
      return [thing, { x, y, w: xs[last]! + colWidths[last]! + pad(thing, 0) - x, h: ys[foot]! + rowHeights[foot]! + pad(thing, 1) - y }]
    }
    const [w, h] = thing.kind === 'service' ? [cardWidth, cardHeight] : [DOT * 2, DOT * 2]
    return [thing, { x: xs[thing.col]! + (colWidths[thing.col]! - w) / 2, y: ys[thing.row]! + (rowHeights[thing.row]! - h) / 2, w, h }]
  }))
  const areaAt = (thing: Thing) => areas.get(thing)!
  const centre = (thing: Thing): Spot => [areaAt(thing).x + areaAt(thing).w / 2, areaAt(thing).y + areaAt(thing).h / 2]

  // Lines run in the gaps between cards, between the frames, and around it all.
  const edges: Run[] = groups.flatMap(group => {
    const { x, y, w, h } = areaAt(group)
    return ([[[x, y], [x + w, y]], [[x, y + h], [x + w, y + h]], [[x, y], [x, y + h]], [[x + w, y], [x + w, y + h]]] as const).map(([from, to]): Run => ({ from, to, gap: 5, is: 'rail', kin: '-' }))
  })
  const courses = (places: readonly number[], sizes: readonly number[], whole: number, axis: 0 | 1): Lane[] => {
    const frames = edges.filter(edge => edge.from[axis] === edge.to[axis]).map(edge => edge.from[axis])
    return Array.from({ length: places.length + 1 }, (_, at) => [at === 0 ? 0 : places[at - 1]! + sizes[at - 1]!, at === places.length ? whole : places[at]!] as const).flatMap(([from, to]) => {
      const cuts = [...new Set([from, ...frames.filter(frame => frame > from && frame < to), to])].sort((a, b) => a - b)
      return cuts.slice(1).flatMap((cut, piece) => (cut - cuts[piece]! < 5 ? [] : lanesIn(cuts[piece]!, cut)))
    }).concat(lanesBeside(0, -1, 8 + wish.more / 3), lanesBeside(whole, 1, 8 + wish.more / 3))
  }
  const frameOf = (end: End) => areaAt(end.isGroup ? end.thing.home! : end.thing)
  const sharing = (at: number, side: 0 | 1) => {
    const end = links[at]!.ends[side]
    const axis = end.way % 2 === 0 ? 1 : 0
    const [area, own] = [frameOf(end), centre(end.thing)[axis]]
    const all = links.flatMap((link, place) => ([0, 1] as const).flatMap(one => {
      const [here, far] = [link.ends[one], link.ends[1 - one]!]
      if (here.way !== end.way || here.isGroup !== end.isGroup || (end.isGroup ? here.thing.home !== end.thing.home || Math.abs(centre(here.thing)[axis] - own) > 1 : here.thing !== end.thing)) return []
      const off = centre(far.thing)[axis] - own
      // Seen from here, one that lies straight ahead keeps the middle of the side.
      const isAhead = Math.abs(off) < 1 && ((far.way + 2) & 3) === end.way && (centre(far.thing)[1 - axis]! - centre(here.thing)[1 - axis]!) * HEADINGS[end.way]![1 - axis]! > 0
      return [{ place, one, off, isAhead }]
    })).sort((a, b) => a.off - b.off || a.place - b.place)
    return { axis, area, own, all, mine: all.findIndex(one => one.place === at && one.one === side) }
  }
  const doors = (at: number, side: 0 | 1): Door[] => {
    const end = links[at]!.ends[side]
    const { axis, area, own, all, mine } = sharing(at, side)
    const edge = [area.x + area.w, area.y + area.h, area.x, area.y][end.way]!
    const door = (spot: number, toll: number): Door => ({ at: axis === 1 ? [edge, spot] : [spot, edge], way: end.way, toll })
    if (end.thing.kind === 'junction') return [door(own, 0)]
    const ahead = all.filter(one => one.isAhead)
    const pin = ahead.length === 1 ? all.indexOf(ahead[0]!) : (all.length - 1) / 2
    const card = areaAt(end.thing)
    const reach = (axis === 1 ? card.h : card.w) / 2 - 10
    const step = Math.min(14, reach / Math.max(1, pin, all.length - 1 - pin))
    return [0, -1, 1].map(more => (mine - pin + more) * step).filter(off => Math.abs(off) <= reach + 0.1).map((off, index) => door(own + off, index * 6))
  }
  let ways: Spot[][] = []
  if (links.length > 0) {
    const jobs = links.map((link, at): Errand => {
      // Its own groups are open to a line, unless it only goes to the frame.
      const open = new Set(link.ends.flatMap(end => homesOf(end.thing).slice(end.isGroup ? 1 : 0)))
      const shared = ([0, 1] as const).find(side => link.ends[side].thing.kind === 'junction' && sharing(at, side).all.length > 1)
      return {
        from: doors(at, 0), to: doors(at, 1), kin: shared === undefined ? '' : `${link.ends[shared].thing.id} ${link.ends[shared].way}`,
        walls: things.filter(thing => (thing.kind === 'group' ? !open.has(thing) : homesOf(thing).every(home => open.has(home)))).map(areaAt),
      }
    })
    const far = links.map(({ ends: [one, other] }) => {
      const [a, b] = [centre(one.thing), centre(other.thing)]
      const [dx, dy] = [Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])]
      return dx + dy + (Math.min(dx, dy) > 1 ? 600 : 0)
    })
    const laid = layLines(links.length, at => jobs[at]!, links.map((_, at) => at).sort((a, b) => far[a]! - far[b]! || a - b), courses(xs, colWidths, width, 0), courses(ys, rowHeights, height, 1), edges, effort)
    if (!laid || (hasStep(laid) && wish.more < 40)) return null
    ways = laid
  }

  // A group's name goes where no line crosses the top of its frame, or else at its foot.
  const pieces = ways.flatMap(way => runsOf(way, '').map(areaOf))
  const titles: { group: Thing; area: Area; text: string }[] = []
  for (const group of groups) {
    const { x, y, w, h } = areaAt(group)
    const text = cut(group.name.replace(/\n/g, ' '), Math.min(190, w - PAD * 2 - (group.icon === '' ? 0 : 20)) + 0.5, 11.5, true)
    const size = wide(text, 11.5, true) + (group.icon === '' ? 0 : 20)
    const top = wish.footed.has(group) ? y + h - 23 : y + 8
    const starts = [x + PAD, ...pieces.filter(piece => piece.x > x && piece.x < x + w).map(piece => piece.x + piece.w + 8)].sort((a, b) => a - b)
    const area = starts.map((left): Area => ({ x: left, y: top, w: size, h: 15 })).find(one => one.x + one.w <= x + w - PAD + 1 && !pieces.some(piece => hits(one, piece, 5)))
    if (area) titles.push({ group, area, text })
    else {
      if (!wish.footed.has(group) && !wish.wider.has(group)) wish.footed.add(group)
      else if (!wish.wider.has(group)) {
        wish.footed.delete(group)
        wish.wider.set(group, size * 2 + PAD * 2 + 26)
      } else return null
      return 'again'
    }
  }
  const thick = edges.map(areaOf).map(({ x, y, w, h }) => ({ x: x - 1, y: y - 1, w: w + 2, h: h + 2 }))
  const notes = placeNotes(links.map(link => link.text), ways, [...things.filter(thing => thing.kind !== 'group').map(areaAt), ...titles.map(title => title.area), ...thick])
  if (!notes) return null

  const reach = [...things.map(areaAt), ...pieces, ...notes.flatMap(note => (note ? [note.area] : []))]
  const [left, up] = [Math.min(...reach.map(area => area.x)) - 1, Math.min(...reach.map(area => area.y)) - 1]
  const [whole, tall] = [Math.max(...reach.map(area => area.x + area.w)) + 1 - left, Math.max(...reach.map(area => area.y + area.h)) + 1 - up]
  if (whole > room * 1.25) return 'too wide'

  // Frames first, then the cards as one reads, row by row, then the lines.
  const frames = [...groups].sort((a, b) => homesOf(a).length - homesOf(b).length)
  const stops = things.filter(thing => thing.kind !== 'group').sort((a, b) => a.row - b.row || a.col - b.col)
  const count = frames.length + stops.length + links.length
  const body = [
    ...frames.map(group => {
      const { x, y, w, h } = areaAt(group)
      const ground = mix(paint.card, paint.quiet, 0.055 + homesOf(group).length * 0.045)
      const title = titles.find(one => one.group === group)!
      const hasIcon = group.icon !== ''
      return box(x, y, w, h, 11, `fill="${ground}" stroke="${mix(paint.card, paint.quiet, 0.35)}" stroke-width="1"`) +
        (hasIcon ? iconShape(group.icon, title.area.x, title.area.y, 15, paint.quiet, ground) : '') + words(title.area.x + (hasIcon ? 20 : 0), title.area.y + 7.5, title.text, { size: 11.5, color: paint.text, bold: true })
    }),
    ...stops.map(thing => {
      const { x, y, w, h } = areaAt(thing)
      if (thing.kind === 'junction') return dot(x + DOT, y + DOT, DOT, `fill="${paint.quiet}"`)
      const hue = hueOf(pen, thing.icon)
      const lines = names[services.indexOf(thing)]!
      const ground = wash(paint, hue)
      const used = (thing.icon === '' ? 0 : ICON + 5) + lines.length * 15.6
      const top = y + (h - used) / 2
      return box(x, y, w, h, 7, `fill="${ground}" stroke="${mix(paint.card, hue, 0.5)}" stroke-width="1.3"`) +
        (thing.icon === '' ? '' : iconShape(thing.icon, x + (w - ICON) / 2, top, ICON, hue, ground)) + stack(x + w / 2, y + h - (h - used) / 2 - (lines.length * 15.6) / 2, lines, { color: paint.text, bold: true, at: 'middle' })
    }),
  ].map((shape, at) => part(at, count, shape))
  const lines = links.map(({ ends: [one, other] }, at) => {
    const note = notes[at]
    return part(frames.length + stops.length + at, count, lineShape(ways[at]!, paint.quiet, 'plain', [one.hasHead ? '>' : '', other.hasHead ? '>' : '']) +
      (note ? stack(note.area.x + note.area.w / 2, note.area.y + note.area.h / 2, note.lines, { size: 11, color: paint.text, at: 'middle' }) : ''), 'trace')
  })
  return { body: `<g transform="translate(${n(-left)} ${n(-up)})">${body.join('')}${lines.join('')}</g>`, width: whole, height: tall, count: plural(services.length, 'service'), say: sayAll(plan) }
}

function sayAll({ things, links }: Plan): string {
  const one = (text: string) => text.replace(/\s+/g, ' ')
  // Two of the same name are told apart by their ids.
  const called = (thing: Thing) => one(thing.name) + (thing.name !== thing.id && things.some(other => other !== thing && other.name === thing.name) ? ` [${thing.id}]` : '')
  const nameOf = (thing: Thing) => (thing.kind === 'junction' ? `junction ${thing.id}` : called(thing) + (thing.icon === '' || thing.icon.toLowerCase() === thing.name.toLowerCase() ? '' : ` (${thing.icon})`))
  const sayThing = (thing: Thing): string => (thing.kind === 'group' ? `group ${nameOf(thing)}${thing.kids.length > 0 ? ` with ${thing.kids.map(sayThing).join(', ')}` : ', empty'}` : nameOf(thing))
  const sayEnd = ({ thing, way, isGroup }: End) => `${isGroup ? `the group around ${called(thing)}` : thing.kind === 'junction' ? nameOf(thing) : called(thing)} (${['right', 'bottom', 'left', 'top'][way]})`
  const sayLink = ({ ends: [from, to], text }: Link) => `${sayEnd(from)} ${from.hasHead && to.hasHead ? 'both ways with' : to.hasHead ? 'to' : from.hasHead ? 'from' : 'joined to'} ${sayEnd(to)}${text === '' ? '' : `: ${one(text)}`}`
  return `Architecture. ${things.filter(thing => !thing.home).map(sayThing).join('; ')}.${links.length > 0 ? ` Lines: ${links.map(sayLink).join('; ')}.` : ''}`
}

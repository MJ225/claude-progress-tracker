// Lays out steps and arrows like a small town. Steps that follow on from each other share a street, a straight line down
// the page. Streets stand side by side, the longest first and each next one where its arrows have the least to cross.
// Arrows are drawn last: one that skips a row looks for an alley between the boxes that are already standing.
// For a chart that runs across the page, the caller swaps the two directions.

export type Node = { id: string; width: number; height: number }
export type Edge = { from: string; to: string; label?: { width: number; height: number } }
export type Point = [x: number, y: number]
export type Route = { points: Point[]; isBack: boolean; label?: Point }
/** `wide` is how wide each box has to be drawn: more than asked for where many arrows with labels reach it. */
export type Plan = { at: Map<string, Point>; wide: Map<string, number>; routes: Route[]; width: number; height: number }

/** Between two boxes: room enough for an alley. */
const YARD = 30
/** From a line to its label, and from a label to whatever comes next. */
const ASIDE = 7
/** Two lines side by side. */
const PAIR = 12
/** Where a line stands straight again before it reaches a box. */
const LANDING = 11

type Link = Edge & { at: number }
type Range = { from: number; to: number }
/** What a box and the labels beside its arrows take up, to either side of its middle. */
type Plot = { left: number; right: number }

const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

/** Takes the arrows in the order they were written. One that leads to where it could itself be reached from goes back. */
function rowsOf(nodes: readonly Node[], edges: readonly Edge[]) {
  const next = new Map(nodes.map(node => [node.id, [] as string[]]))
  const row = new Map(nodes.map(node => [node.id, 0]))
  const onward: Link[] = []
  const back: Link[] = []
  const reaches = (from: string, to: string, seen = new Set<string>()): boolean => {
    if (from === to) return true
    if (seen.has(from)) return false
    seen.add(from)
    return next.get(from)!.some(id => reaches(id, to, seen))
  }
  const push = (id: string, least: number) => {
    if (row.get(id)! >= least) return
    row.set(id, least)
    for (const other of next.get(id)!) push(other, least + 1)
  }
  edges.forEach((edge, at) => {
    if (reaches(edge.to, edge.from)) return void back.push({ ...edge, at })
    onward.push({ ...edge, at })
    next.get(edge.from)!.push(edge.to)
    push(edge.to, row.get(edge.from)! + 1)
  })
  // A step that nothing leads to waits until just before it is needed.
  const isLed = new Set(onward.map(link => link.to))
  for (const { id } of nodes) if (!isLed.has(id) && next.get(id)!.length > 0) row.set(id, Math.min(...next.get(id)!.map(other => row.get(other)!)) - 1)
  return { row, next, onward, back }
}

/** Steps that follow on from each other, the longest run first, until every step has its street. */
function streetsOf(nodes: readonly Node[], row: Map<string, number>, next: Map<string, string[]>): string[][] {
  const left = new Set(nodes.map(node => node.id))
  const streets: string[][] = []
  while (left.size > 0) {
    const known = new Map<string, string[]>()
    const run = (id: string): string[] => {
      const found = known.get(id)
      if (found) return found
      const tails = next.get(id)!.filter(other => left.has(other) && row.get(other) === row.get(id)! + 1).map(run)
      const best = [id, ...tails.reduce((one, other) => (other.length > one.length ? other : one), [] as string[])]
      known.set(id, best)
      return best
    }
    const street = [...left].map(run).reduce((one, other) => (other.length > one.length ? other : one))
    for (const id of street) left.delete(id)
    streets.push(street)
  }
  return streets
}

/** The streets from left to right. Each in turn tries every place among those before it. */
function sideBySide(streets: readonly string[][], row: Map<string, number>, links: readonly Link[]): string[][] {
  const home = new Map(streets.flatMap((street, at) => street.map(id => [id, at] as const)))
  type Tie = { one: number; other: number; rows: Range }
  const ties: Tie[] = links.map(link => ({ one: home.get(link.from)!, other: home.get(link.to)!, rows: { from: row.get(link.from)!, to: row.get(link.to)! } })).filter(tie => tie.one !== tie.other)
  const trouble = (order: readonly number[]) => {
    const place = new Map(order.map((street, at) => [street, at]))
    const known = ties.filter(tie => place.has(tie.one) && place.has(tie.other))
    let sum = 0
    known.forEach((tie, at) => {
      const [a, b] = [place.get(tie.one)!, place.get(tie.other)!]
      sum += Math.abs(a - b)
      for (const more of known.slice(at + 1)) {
        const [c, d] = [place.get(more.one)!, place.get(more.other)!]
        if ((a - c) * (b - d) < 0 && tie.rows.from < more.rows.to && more.rows.from < tie.rows.to) sum += 3
      }
    })
    return sum
  }
  let order: number[] = []
  streets.forEach((_, street) => {
    const middle = order.indexOf(0)
    const tries = Array.from({ length: order.length + 1 }, (_, at) => [...order.slice(0, at), street, ...order.slice(at)])
    // Of places equally good, the one on the emptier side and nearest to the first street.
    const lean = (at: number) => (at <= middle ? middle - at + (middle > order.length - 1 - middle ? 0.5 : 0) : at - middle - 1 + (middle > order.length - 1 - middle ? 0 : 0.25))
    const cost = tries.map((one, at) => trouble(one) + lean(at) / 100)
    order = tries[cost.indexOf(Math.min(...cost))]!
  })
  return order.map(street => streets[street]!)
}

export function planOf(nodes: readonly Node[], edges: readonly Edge[], isAcross: boolean): Plan {
  const { row, next, onward, back } = rowsOf(nodes, edges)
  const order = sideBySide(streetsOf(nodes, row, next), row, onward)
  const home = new Map(order.flatMap((street, at) => street.map(id => [id, at] as const)))
  const rows = Math.max(...row.values()) + 1
  const loops = back.filter(link => link.from === link.to)
  const returns = back.filter(link => link.from !== link.to)

  // Where each arrow meets its box, counted from the middle. One from the same street always stands in the middle.
  const spread = (links: readonly Link[], other: (link: Link) => number, own: number, room: (at: number) => number) => {
    const sorted = [...links].sort((one, two) => other(one) - other(two) || one.at - two.at)
    let x = 0
    const found = sorted.map((link, at) => ({ link, x: at === 0 ? 0 : (x += room(at)) }))
    const zero = found.find(({ link }) => Math.abs(other(link) - own) < 0.5)?.x ?? x / 2
    return found.map(({ link, x: at }) => ({ link, x: at - zero }))
  }
  /** The same, set closer where the box is too narrow for them all. */
  const within = (width: number, ...given: [Parameters<typeof spread>[0], Parameters<typeof spread>[1], number]) => {
    const put = spread(...given, () => PAIR)
    const share = Math.min(1, (width * 0.38) / Math.max(1, ...put.map(({ x }) => Math.abs(x))))
    return put.map(({ link, x }) => ({ link, x: x * share }))
  }
  const landing = new Map<number, number>()
  const isLeft = (at: number, of: number) => at === 0 && (of > 1 || isAcross)
  const wide = new Map(nodes.map(node => [node.id, node.width]))
  const plots = new Map<string, Plot>()
  for (const node of nodes) {
    const into = onward.filter(link => link.to === node.id)
    const sorted = [...into].sort((one, two) => home.get(one.from)! - home.get(two.from)! || one.at - two.at)
    // The first has its label on the outer side; each after it needs room for one before the next line.
    const put = into.some(link => link.label)
      ? spread(into, link => home.get(link.from)!, home.get(node.id)!, at => (at > 1 && sorted[at - 1]!.label ? sorted[at - 1]!.label!.width + ASIDE * 2 : PAIR))
      : within(node.width, into, link => home.get(link.from)!, home.get(node.id)!)
    const plot = { left: node.width / 2, right: node.width / 2 }
    for (const { link, x } of put) {
      landing.set(link.at, x)
      wide.set(node.id, Math.max(wide.get(node.id)!, Math.abs(x) * 2 + 20))
    }
    plot.left = plot.right = wide.get(node.id)! / 2
    put.forEach(({ link, x }, at) => {
      if (!link.label) return
      if (isLeft(at, put.length)) plot.left = Math.max(plot.left, ASIDE + link.label.width - x)
      else plot.right = Math.max(plot.right, ASIDE + link.label.width + x)
    })
    for (const loop of loops) if (loop.from === node.id) plot.right = Math.max(plot.right, wide.get(node.id)! / 2 + 24 + (loop.label ? ASIDE + loop.label.width : 2))
    plots.set(node.id, plot)
  }

  // The first street stands still. The others come as near to what they are joined to as those before them allow.
  const x = new Map<string, number>()
  const first = order.findIndex(street => street.length === Math.max(...order.map(one => one.length)))
  const stand = (street: readonly string[], side: 1 | -1) => {
    const [near, far] = side === 1 ? (['left', 'right'] as const) : (['right', 'left'] as const)
    let least = -Infinity
    for (const id of street) for (const [other, at] of x) if (row.get(other) === row.get(id)) least = Math.max(least, at * side + plots.get(other)![far] + plots.get(id)![near] + YARD)
    const joined = onward.flatMap(({ from, to }) => (street.includes(from) && x.has(to) ? [x.get(to)!] : street.includes(to) && x.has(from) ? [x.get(from)!] : []))
    const wish = joined.length > 0 ? mean(joined) * side : 0
    for (const id of street) x.set(id, Math.max(least, wish) * side)
  }
  for (const id of order[first]!) x.set(id, 0)
  for (const street of order.slice(first + 1)) stand(street, 1)
  for (const street of order.slice(0, first).reverse()) stand(street, -1)

  // An arrow that skips rows goes down the one alley, clear of every box on its way, that takes it least out of its way.
  const alleys: { link: Link; x: number; rows: Range }[] = []
  const skipping = onward.filter(link => row.get(link.to)! - row.get(link.from)! > 1).sort((one, two) => row.get(one.to)! - row.get(one.from)! - row.get(two.to)! + row.get(two.from)!)
  for (const link of skipping) {
    const between = { from: row.get(link.from)! + 1, to: row.get(link.to)! - 1 }
    const taken = [
      ...nodes.filter(({ id }) => row.get(id)! >= between.from && row.get(id)! <= between.to).map(({ id }) => [x.get(id)! - plots.get(id)!.left - ASIDE, x.get(id)! + plots.get(id)!.right + ASIDE] as const),
      ...alleys.filter(alley => alley.rows.from <= between.to && between.from <= alley.rows.to).map(alley => [alley.x - PAIR + 2, alley.x + PAIR - 2] as const),
    ]
    const [start, end] = [x.get(link.from)!, x.get(link.to)! + landing.get(link.at)!]
    const open = [start, end, ...taken.flat()].filter(at => !taken.some(([left, right]) => at > left + 0.01 && at < right - 0.01))
    const detour = open.map(at => Math.abs(at - start) + Math.abs(at - end))
    alleys.push({ link, x: open[detour.indexOf(Math.min(...detour))]!, rows: between })
  }
  const alleyOf = (link: Link) => alleys.find(alley => alley.link.at === link.at)?.x
  const leaving = new Map<number, number>()
  for (const { id, width } of nodes) {
    const out = onward.filter(link => link.from === id)
    for (const put of within(width, out, link => alleyOf(link) ?? x.get(link.to)!, x.get(id)!)) leaving.set(put.link.at, put.x)
    // With no labels to make room for, arrows can land in the order they really come in.
    const into = onward.filter(link => link.to === id)
    if (into.some(link => link.label)) continue
    for (const put of within(width, into, link => alleyOf(link) ?? x.get(link.from)!, x.get(id)!)) landing.set(put.link.at, put.x)
  }

  // Down the page: a row of boxes, a stretch where arrows swing over, and one where they stand beside their labels.
  const tall = Array.from({ length: rows }, (_, at) => Math.max(...nodes.filter(node => row.get(node.id) === at).map(node => Math.max(node.height, ...loops.filter(loop => loop.from === node.id).map(loop => loop.label?.height ?? 0)))))
  const isOuter = (id: string) => !loops.some(loop => loop.from === id)
    && ![...x].some(([other, at]) => row.get(other) === row.get(id) && at > x.get(id)!)
    && !alleys.some(alley => alley.rows.from <= row.get(id)! && row.get(id)! <= alley.rows.to && alley.x > x.get(id)!)
  const isUnder = (at: number) => returns.some(link => [link.from, link.to].some(id => row.get(id) === at && !isOuter(id)))
  const tops: number[] = []
  const swing: number[] = []
  let y = 0
  tall.forEach((height, at) => {
    tops.push(y)
    y += height
    if (at === rows - 1) return
    const passing = onward.filter(link => row.get(link.from)! <= at && row.get(link.to)! > at)
    const far = Math.max(0, ...passing.map(link => Math.abs(x.get(link.from)! - (alleyOf(link) ?? x.get(link.to)!))))
    swing.push(22 + Math.min(18, far / 12) + (isUnder(at) ? 8 : 0))
    y += swing[at]! + LANDING + Math.max(0, ...onward.filter(link => link.label && row.get(link.to) === at + 1).map(link => link.label!.height + 3))
  })
  if (isUnder(rows - 1)) y += 16
  const foot = (at: number) => tops[at]! + tall[at]!
  const middle = (id: string): Point => [x.get(id)!, tops[row.get(id)!]! + tall[row.get(id)!]! / 2]
  const size = new Map(nodes.map(node => [node.id, node]))

  const routes = new Map<number, Route>()
  for (const link of onward) {
    const [above, below] = [row.get(link.from)!, row.get(link.to)!]
    const [start, end] = [x.get(link.from)! + leaving.get(link.at)!, x.get(link.to)! + landing.get(link.at)!]
    const alley = alleyOf(link)
    const points: Point[] = [[start, middle(link.from)[1] + size.get(link.from)!.height / 2], [start, foot(above)]]
    if (alley !== undefined) points.push([alley, foot(above) + swing[above]!], [alley, foot(below - 1)])
    points.push([end, foot(below - 1) + swing[below - 1]!], [end, middle(link.to)[1] - size.get(link.to)!.height / 2])
    const into = onward.filter(other => other.to === link.to).sort((one, two) => landing.get(one.at)! - landing.get(two.at)!)
    const side = isLeft(into.findIndex(other => other.at === link.at), into.length) ? -1 : 1
    routes.set(link.at, { points, isBack: false, ...(link.label ? { label: [end + side * (ASIDE + link.label.width / 2), foot(below - 1) + swing[below - 1]! + link.label.height / 2 + 1] } : {}) })
  }

  // What leads back goes round on the right, outside all it passes, the shortest way nearest.
  for (const { at, from, label } of loops) {
    const [right, mid] = [x.get(from)! + wide.get(from)! / 2, middle(from)[1]]
    const reach = size.get(from)!.height * 0.24
    routes.set(at, { points: [[right, mid + reach], [right + 22, mid + reach], [right + 22, mid - reach], [right, mid - reach]], isBack: true, ...(label ? { label: [right + 22 + ASIDE + label.width / 2, mid] } : {}) })
  }
  const lanes: { x: number; right: number; rows: Range }[] = []
  const reachOf = (link: Link): Range => ({ from: row.get(link.to)!, to: row.get(link.from)! })
  for (const link of [...returns].sort((one, two) => reachOf(one).to - reachOf(one).from - reachOf(two).to + reachOf(two).from)) {
    const span = reachOf(link)
    const beside = [
      ...nodes.filter(({ id }) => row.get(id)! >= span.from && row.get(id)! <= span.to + 1).map(({ id }) => x.get(id)! + plots.get(id)!.right),
      ...alleys.filter(alley => alley.rows.from <= span.to + 1 && span.from <= alley.rows.to).map(alley => alley.x),
      ...lanes.filter(lane => lane.rows.from <= span.to && span.from <= lane.rows.to).map(lane => lane.right - 6),
    ]
    const lane = Math.max(...beside) + 20
    lanes.push({ x: lane, right: lane + (link.label ? ASIDE + link.label.width : 0), rows: span })
    // From the side where that is free, else from the foot of the box and along under its row, where no label stands.
    const corner = (id: string, lean: number): Point[] => {
      const [mid, half, tallness] = [middle(id), wide.get(id)! / 2, size.get(id)!.height]
      if (isOuter(id)) return [[mid[0] + half, mid[1] + tallness * lean], [lane, mid[1] + tallness * lean]]
      const [out, under] = [mid[0] + half * (lean > 0 ? 0.62 : 0.82), foot(row.get(id)!) + 9]
      return [[out, mid[1] + tallness / 2], [out, under], [lane, under]]
    }
    const points = [...corner(link.from, 0.2), ...corner(link.to, -0.2).reverse()]
    const ends = [points.find(point => point[0] === lane)![1], points.findLast(point => point[0] === lane)![1]]
    routes.set(link.at, { points, isBack: true, ...(link.label ? { label: [lane + ASIDE + link.label.width / 2, mean(ends)] } : {}) })
  }

  const edge = Math.min(...nodes.map(({ id }) => x.get(id)! - plots.get(id)!.left), ...alleys.map(alley => alley.x - 2))
  const right = Math.max(...nodes.map(({ id }) => x.get(id)! + plots.get(id)!.right), ...alleys.map(alley => alley.x + 2), ...lanes.map(lane => lane.right + 2))
  const moved = ([left, top]: Point): Point => [left - edge, top]
  return {
    at: new Map(nodes.map(node => [node.id, moved(middle(node.id))])), wide, width: right - edge, height: y,
    routes: edges.map((_, at) => {
      const { points, label, isBack } = routes.get(at)!
      return { points: points.map(moved), isBack, ...(label ? { label: moved(label) } : {}) }
    }),
  }
}

const show = (point: Point) => point.map(value => Math.round(value * 10) / 10).join(' ')

/** An arrow that goes on: straight where two points are in line, and a soft swing where they are not. */
export function onwardLine(points: readonly Point[], turn: (point: Point) => Point): string {
  let line = `M${show(turn(points[0]!))}`
  points.slice(1).forEach((to, at) => {
    const from = points[at]!
    const half = (from[1] + to[1]) / 2
    if (Math.abs(from[0] - to[0]) < 0.6) line += `L${show(turn(to))}`
    else line += `C${show(turn([from[0], half]))} ${show(turn([to[0], half]))} ${show(turn(to))}`
  })
  return line
}

/** An arrow that leads back: straight stretches, and at each corner a bend as wide as the shorter of its two sides allows. */
export function backLine(points: readonly Point[], turn: (point: Point) => Point): string {
  const last = points.length - 1
  const long = points.slice(1).map((to, at) => Math.hypot(to[0] - points[at]![0], to[1] - points[at]![1]) || 1)
  // A stretch between two bends is shared by both.
  const spare = long.map((one, at) => (at === 0 || at === last - 1 ? one * 0.8 : one / 2))
  const along = (at: number, by: number, share: number): Point => [points[at]![0] + (points[by]![0] - points[at]![0]) * share, points[at]![1] + (points[by]![1] - points[at]![1]) * share]
  let line = `M${show(turn(points[0]!))}`
  for (let at = 1; at < last; at += 1) {
    const bend = Math.min(18, spare[at - 1]!, spare[at]!)
    line += `L${show(turn(along(at, at - 1, bend / long[at - 1]!)))}Q${show(turn(points[at]!))} ${show(turn(along(at, at + 1, bend / long[at]!)))}`
  }
  return `${line}L${show(turn(points[last]!))}`
}

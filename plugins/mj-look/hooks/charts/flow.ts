// Flowcharts: boxes, pills and decisions, joined by arrows, down the page or across it.
import type { Hex } from '../color'
import { backLine, onwardLine, planOf } from './streets'
import type { Edge, Node, Point } from './streets'
import { box, inkFor, n, outline, part, path, plural, stack, tip, wash, wide, wrap } from './pen'
import type { Drawn, Pen } from './pen'
import { plain, split } from './source'
import type { Script } from './source'

type Shape = 'box' | 'pill' | 'choice' | 'store' | 'circle' | 'double' | 'slant'
export type Step = { id: string; text: string; shape: Shape }
export type Arrow = { from: string; to: string; text: string; line: 'solid' | 'dotted' | 'thick' | 'none'; tip: string; tail: string }
export type Flow = { way: 'TD' | 'BT' | 'LR' | 'RL'; steps: Step[]; arrows: Arrow[] }

export const MOST_STEPS = 36
/** With more than this it is a tangle, whatever the way it is laid out. */
const MOST_ARROWS = 72

// Longest marks first, since `((` also starts with `(`.
const SHAPES: readonly [open: string, close: string, shape: Shape][] = [
  ['(((', ')))', 'circle'], ['((', '))', 'circle'], ['([', '])', 'pill'], ['[(', ')]', 'store'], ['[[', ']]', 'double'], ['{{', '}}', 'choice'],
  ['[/', '/]', 'slant'], ['[\\', '\\]', 'slant'], ['[/', '\\]', 'slant'], ['[\\', '/]', 'slant'], ['(', ')', 'pill'], ['[', ']', 'box'], ['{', '}', 'choice'], ['>', ']', 'box'],
]
const NAMED: Record<string, Shape> = {
  diam: 'choice', diamond: 'choice', decision: 'choice', question: 'choice', hex: 'choice', hexagon: 'choice', cyl: 'store', cylinder: 'store', db: 'store', database: 'store',
  stadium: 'pill', pill: 'pill', terminal: 'pill', rounded: 'pill', event: 'pill', circle: 'circle', circ: 'circle', 'dbl-circ': 'circle', subproc: 'double', subroutine: 'double', 'lean-r': 'slant', 'lean-l': 'slant',
}

const ID = /^\s*([\p{L}\p{N}_](?:[\p{L}\p{N}_.]|-(?![-.=>]))*)/u
const TEXTED = /^\s*(?:\w+@)?([<xo](?=[-=]))?(--|==|-\.)(?![xo]\s)\s*([^-=.|>\s](?:.*?\S)??)\s*(-{2,}|={2,}|\.+-)([>xo](?=\s|\w|$))?/
const BARE = /^\s*(?:\w+@)?([<xo](?=[-=]))?(-{2,}|={2,}|-\.+-|~{3,})(>|[xo](?=\s|\|))?\s*(?:\|([^|]*)\|)?/

export function flowOf({ head, lines }: Script): Flow | null {
  const [, asked] = /^\s*(TB|TD|BT|LR|RL)?\b/i.exec(head) ?? []
  const way = ({ TB: 'TD', TD: 'TD', BT: 'BT', LR: 'LR', RL: 'RL' } as const)[(asked ?? 'TD').toUpperCase() as 'TB']
  const steps = new Map<string, Step>()
  const arrows: Arrow[] = []
  const named = new Set(lines.flatMap(line => [...line.matchAll(/(\w+)@(?=[<xo]?(?:--|==|-\.|~~))/g)].map(found => found[1]!)))
  const rest = head.slice(asked?.length ?? 0).replace(/^\s*;?/, '')
  for (const line of [rest, ...lines].flatMap(one => split(one, ';'))) {
    let left = line.trim()
    if (left === '' || /^direction\b/i.test(left)) continue
    // Boxes round other boxes are not drawn here.
    if (/^subgraph\b/i.test(left) || left.trim() === 'end') return null
    // Only says how an arrow moves.
    if (named.has(/^(\w+)@\{/.exec(left)?.[1] ?? '')) continue
    let before: string[] | null = null
    let link: Omit<Arrow, 'from' | 'to'> | null = null
    while (left.trim() !== '') {
      const group: string[] = []
      for (;;) {
        const found = ID.exec(left)
        if (!found) return null
        const id = found[1]!
        left = left.slice(found[0].length)
        const known = steps.get(id)
        let step: Step | undefined
        const given = /^@\{([\s\S]*?)\}/.exec(left)
        const shape = given ? undefined : SHAPES.find(([open, close]) => left.startsWith(open) && left.includes(close, open.length))
        if (given) {
          // Only what is said here changes; the rest is as it was given before.
          const text = /\blabel:\s*("[^"]*"|[^,}]+)/.exec(given[1]!)?.[1]
          const shape = /\bshape:\s*([\w-]+)/.exec(given[1]!)?.[1]
          step = { id, text: text === undefined ? known?.text ?? id : plain(text), shape: shape === undefined ? known?.shape ?? 'box' : NAMED[shape] ?? 'box' }
          left = left.slice(given[0].length)
        } else if (shape) {
          const [open, close, kind] = shape
          const quoted = new RegExp(`^\\s*"[^"]*"\\s*`).exec(left.slice(open.length))
          const end = left.indexOf(close, open.length + (quoted?.[0].length ?? 0))
          if (end === -1) return null
          step = { id, text: plain(left.slice(open.length, end)), shape: kind }
          left = left.slice(end + close.length)
        }
        if (step) steps.set(id, step)
        else if (!known) steps.set(id, { id, text: id, shape: 'box' })
        left = left.replace(/^:::[\w-]+/, '')
        group.push(id)
        const more = /^\s*&/.exec(left)
        if (!more) break
        left = left.slice(more[0].length)
      }
      if (before && link) for (const from of before) for (const to of group) {
        // A step that leads to itself twice does so once, for both reasons.
        const same = from === to ? arrows.find(arrow => arrow.from === from && arrow.to === to) : undefined
        if (same) same.text = [same.text, link.text].filter(text => text !== '').join('\n')
        else arrows.push({ ...link, from, to })
      }
      before = group
      if (left.trim() === '') break
      const found: RegExpExecArray | null = TEXTED.exec(left) ?? BARE.exec(left)
      if (!found) return null
      left = left.slice(found[0].length)
      const isTexted = found.length === 6
      const [tail, stroke, tip, text] = isTexted ? [found[1], found[2]!, found[5], found[3]] : [found[1], found[2]!, found[3], found[4]]
      link = { text: plain(text ?? ''), line: stroke.startsWith('~') ? 'none' : stroke.startsWith('=') ? 'thick' : stroke.includes('.') ? 'dotted' : 'solid', tip: tip ?? '', tail: tail ?? '' }
      if (left.trim() === '') return null
    }
    if (steps.size > MOST_STEPS || arrows.length > MOST_ARROWS) return null
  }
  return steps.size === 0 ? null : { way, steps: [...steps.values()], arrows }
}

/** What a step is in the chart, which is what colours it. */
const roleOf = (pen: Pen, step: Step, flow: Flow): Hex => {
  const { paint } = pen
  if (step.shape === 'choice') return paint.change
  if (step.shape === 'store') return paint.service
  if (step.shape === 'double' || step.shape === 'slant') return paint.find
  const others = flow.arrows.filter(arrow => arrow.from !== arrow.to)
  if (others.length > 0 && others.some(arrow => arrow.to === step.id) && !others.some(arrow => arrow.from === step.id)) return paint.good
  return paint.accent
}

function outlineOf(shape: Shape, x: number, y: number, width: number, height: number, look: string): string {
  const [left, top, right, foot] = [x - width / 2, y - height / 2, x + width / 2, y + height / 2]
  if (shape === 'choice') {
    const point = 16
    return path(`M${n(left)} ${n(y)}L${n(left + point)} ${n(top)}H${n(right - point)}L${n(right)} ${n(y)}L${n(right - point)} ${n(foot)}H${n(left + point)}Z`, `${look} stroke-linejoin="round"`)
  }
  if (shape === 'slant') return path(`M${n(left + 9)} ${n(top)}H${n(right)}L${n(right - 9)} ${n(foot)}H${n(left)}Z`, `${look} stroke-linejoin="round"`)
  if (shape === 'store') {
    const lid = 5
    return path(`M${n(left)} ${n(top + lid)}a${n(width / 2)} ${lid} 0 0 1 ${n(width)} 0V${n(foot - lid)}a${n(width / 2)} ${lid} 0 0 1 ${n(-width)} 0ZM${n(left)} ${n(top + lid)}a${n(width / 2)} ${lid} 0 0 0 ${n(width)} 0`, look)
  }
  const sides = shape === 'double' ? path(`M${n(left + 6)} ${n(top)}V${n(foot)}M${n(right - 6)} ${n(top)}V${n(foot)}`, look) : ''
  return box(left, top, width, height, shape === 'pill' || shape === 'circle' ? height / 2 : 7, look) + sides
}

const SIZE = 12
const GAP = 16

function measured(step: Step, room: number) {
  const lines = wrap(step.text === '' ? ' ' : step.text, room, SIZE, 4)
  const side = { box: 14, pill: 18, choice: 25, store: 14, circle: 18, double: 19, slant: 21 }[step.shape]
  const width = Math.max(44, Math.max(...lines.map(line => wide(line, SIZE))) + side * 2)
  return { lines, width, height: lines.length * GAP + (step.shape === 'store' ? 24 : 18) }
}

/** Boxes and arrows laid out one way. `own` gives boxes that are more than a shape round some words. */
export function laidOut(pen: Pen, flow: Flow, room: number, own?: (id: string) => { width: number; height: number; draw: (x: number, y: number, width: number) => string }): { body: string; width: number; height: number } {
  const isAcross = flow.way === 'LR' || flow.way === 'RL'
  const isTurned = flow.way === 'BT' || flow.way === 'RL'
  const { paint } = pen
  const sizes = new Map(flow.steps.map(step => [step.id, own ? { ...own(step.id), lines: [] } : measured(step, room)]))
  const labels = flow.arrows.map(arrow => (arrow.text === '' ? null : wrap(arrow.text, isAcross ? 110 : 130, 11, 3)))
  const nodes: Node[] = flow.steps.map(({ id }) => {
    const { width, height } = sizes.get(id)!
    return isAcross ? { id, width: height, height: width } : { id, width, height }
  })
  const edges: Edge[] = flow.arrows.map((arrow, at) => {
    const lines = labels[at]
    if (!lines) return { from: arrow.from, to: arrow.to }
    const [width, height] = [Math.max(...lines.map(line => wide(line, 11))), lines.length * 14]
    return { from: arrow.from, to: arrow.to, label: isAcross ? { width: height, height: width + 8 } : { width, height } }
  })
  const plan = planOf(nodes, edges, isAcross)
  const turn = ([x, y]: [number, number]): [number, number] => {
    const down = isTurned ? plan.height - y : y
    return isAcross ? [down, x] : [x, down]
  }
  const level = (id: string) => plan.at.get(id)![1]
  const order = [...flow.steps].sort((one, other) => level(one.id) - level(other.id))
  const lines = flow.arrows.map((arrow, at) => {
    const route = plan.routes[at]!
    if (arrow.line === 'none') return ''
    const color = paint.quiet
    // The line stops short of the point of its head, or a thick one would show round it.
    const points = route.points.map(point => [...point] as Point)
    const [first, last] = [points[0]!, points.at(-1)!]
    const heads: string[] = []
    // An arrow that goes on always arrives straight down; one that leads back comes in from the side it turned at.
    const before: Point = route.isBack ? toward(last, points.at(-2)!) : [last[0], last[1] - 1]
    const after: Point = route.isBack ? toward(first, points[1]!) : [first[0], first[1] + 1]
    if (arrow.tip !== '') heads.push(tip(turn(before), turn(last), arrow.tip, color))
    if (arrow.tail !== '') heads.push(tip(turn(after), turn(first), arrow.tail === '<' ? '>' : arrow.tail, color))
    if (arrow.tip !== '') for (const side of [0, 1] as const) last[side] += (before[side] - last[side]) * 6
    if (arrow.tail !== '') for (const side of [0, 1] as const) first[side] += (after[side] - first[side]) * 6
    const stroke = `${outline(color, arrow.line === 'thick' ? 3 : 1.5)}${arrow.line === 'dotted' ? ' stroke-dasharray="1.5 5"' : ''}`
    const label = route.label && labels[at] ? stack(...turn(route.label), labels[at]!, { size: 11, color: paint.quiet, at: 'middle' }) : ''
    return part(level(arrow.from), plan.height, path((route.isBack ? backLine : onwardLine)(points, turn), stroke) + heads.join('') + label, 'trace')
  })
  const boxes = order.map(step => {
    const { lines: text, width: asked, height: high } = sizes.get(step.id)!
    const [width, height] = isAcross ? [asked, plan.wide.get(step.id)!] : [plan.wide.get(step.id)!, high]
    if (own) return part(level(step.id), plan.height, own(step.id).draw(...turn(plan.at.get(step.id)!), width))
    const color = roleOf(pen, step, flow)
    const ground = wash(paint, color)
    const [x, y] = turn(plan.at.get(step.id)!)
    return part(level(step.id), plan.height, outlineOf(step.shape, x, y, width, height, `fill="${ground}" stroke="${color}" stroke-width="1.3"`)
      + stack(x, y + (step.shape === 'store' ? 3 : 0), text, { size: SIZE, color: inkFor(paint.text, ground), at: 'middle' }))
  })
  const [width, height] = isAcross ? [plan.height, plan.width] : [plan.width, plan.height]
  return { body: `<g transform="translate(2 2)">${lines.join('')}${boxes.join('')}</g>`, width: width + 4, height: height + 4 }
}

/** The spot one step from `from` on the way to `to`. */
function toward(from: Point, to: Point): Point {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1
  return [from[0] + (to[0] - from[0]) / long, from[1] + (to[1] - from[1]) / long]
}

/** The smallest a chart may shrink to before its words are too small to read. */
export const SMALLEST = 0.8

export function drawFlow(pen: Pen, script: Script): Drawn {
  const flow = flowOf(script)
  if (!flow) return null
  const ways: Flow[] = [flow]
  // One that runs across and is too wide is drawn down the page instead.
  if (flow.way === 'LR' || flow.way === 'RL') ways.push({ ...flow, way: flow.way === 'LR' ? 'TD' : 'BT' })
  let drawn: ReturnType<typeof laidOut> | undefined
  search: for (const way of ways)
    for (const room of [170, 120]) {
      drawn = laidOut(pen, way, room)
      if (drawn.width * SMALLEST <= pen.room) break search
      drawn = undefined
    }
  if (!drawn) return null
  const name = (id: string) => flow.steps.find(step => step.id === id)!.text.replace(/\n/g, ' ')
  const joined = flow.arrows.filter(arrow => arrow.line !== 'none').map(arrow => `${name(arrow.from)} ${arrow.tip === '' && arrow.tail === '' ? 'is joined to' : 'leads to'} ${name(arrow.to)}${arrow.text === '' ? '' : ` (${arrow.text.replace(/\n/g, ' ')})`}`)
  return { ...drawn, count: plural(flow.steps.length, 'step'), say: (joined.length > 0 ? joined : flow.steps.map(step => name(step.id))).join('. ') }
}


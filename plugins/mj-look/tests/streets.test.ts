// The layout of steps and arrows, checked by measuring: nothing may cover anything else, whatever the chart.
import { describe, expect, test } from 'claude-code/testing'

import { backLine, onwardLine, planOf } from '../hooks/charts/streets'
import type { Edge, Node, Plan, Point } from '../hooks/charts/streets'

/** Spots along a drawn line, close together. */
function spotsOn(line: string): Point[] {
  const found: Point[] = []
  let now: Point = [0, 0]
  for (const [, mark, rest] of line.matchAll(/([MLCQ])([^MLCQ]*)/g)) {
    const given = rest!.trim().split(' ').map(Number)
    const points = Array.from({ length: given.length / 2 }, (_, at): Point => [given[at * 2]!, given[at * 2 + 1]!])
    if (mark !== 'M')
      for (let step = 1; step <= 24; step += 1) {
        // Each bend is a line between lines between its points.
        let all = [now, ...points]
        while (all.length > 1) all = all.slice(1).map((to, at): Point => [all[at]![0] + (to[0] - all[at]![0]) * (step / 24), all[at]![1] + (to[1] - all[at]![1]) * (step / 24)])
        found.push(all[0]!)
      }
    now = points.at(-1)!
  }
  return found
}

type Rect = { left: number; right: number; top: number; foot: number }
const around = ([x, y]: Point, width: number, height: number, less = 0): Rect => ({ left: x - width / 2 + less, right: x + width / 2 - less, top: y - height / 2 + less, foot: y + height / 2 - less })
const isIn = ([x, y]: Point, { left, right, top, foot }: Rect) => x > left && x < right && y > top && y < foot
const meet = (one: Rect, other: Rect) => one.left < other.right && other.left < one.right && one.top < other.foot && other.top < one.foot

function faults(nodes: readonly Node[], edges: readonly Edge[], plan: Plan): string[] {
  const found: string[] = []
  const boxes = nodes.map(node => ({ id: node.id, rect: around(plan.at.get(node.id)!, plan.wide.get(node.id)!, node.height, 1) }))
  const labels = edges.flatMap((edge, at) => (edge.label ? [{ at, rect: around(plan.routes[at]!.label!, edge.label.width, edge.label.height, 0.5) }] : []))
  const same = (point: Point) => point
  plan.routes.forEach((route, at) => {
    const spots = spotsOn((route.isBack ? backLine : onwardLine)(route.points, same))
    for (const { id, rect } of boxes) if (spots.some(spot => isIn(spot, rect))) found.push(`arrow ${at} runs through box ${id}`)
    for (const label of labels) if (spots.some(spot => isIn(spot, label.rect))) found.push(`arrow ${at} runs through the label of ${label.at}`)
    if (spots.some(([x, y]) => x < -0.5 || x > plan.width + 0.5 || y < -0.5 || y > plan.height + 0.5)) found.push(`arrow ${at} leaves the picture`)
    const [first, last] = [route.points[0]!, route.points.at(-1)!]
    const touches = (point: Point, id: string) => isIn(point, around(plan.at.get(id)!, plan.wide.get(id)!, nodes.find(node => node.id === id)!.height, -1))
    if (!touches(first, edges[at]!.from) || !touches(last, edges[at]!.to)) found.push(`arrow ${at} does not reach its boxes`)
  })
  boxes.forEach((one, at) => {
    for (const other of boxes.slice(at + 1)) if (meet(one.rect, other.rect)) found.push(`boxes ${one.id} and ${other.id} meet`)
    for (const label of labels) if (meet(one.rect, label.rect)) found.push(`the label of ${label.at} covers box ${one.id}`)
  })
  labels.forEach((one, at) => {
    for (const other of labels.slice(at + 1)) if (meet(one.rect, other.rect)) found.push(`labels of ${one.at} and ${other.at} meet`)
    if (one.rect.left < -0.5 || one.rect.right > plan.width + 0.5 || one.rect.top < -0.5 || one.rect.foot > plan.height + 0.5) found.push(`the label of ${one.at} leaves the picture`)
  })
  return found
}

const box = (id: string, width = 90, height = 34): Node => ({ id, width, height })
const label = (width = 40, height = 14) => ({ width, height })
const by = (from: string, to: string, text?: Edge['label']): Edge => ({ from, to, ...(text ? { label: text } : {}) })

describe('steps and arrows', () => {
  test('steps that follow on stand in one straight line', () => {
    const plan = planOf([box('a'), box('b', 140), box('c')], [by('a', 'b'), by('b', 'c')], false)
    expect(new Set([...plan.at.values()].map(([x]) => x)).size).toBe(1)
    for (const route of plan.routes) expect(new Set(route.points.map(([x]) => x)).size).toBe(1)
  })

  test('the last arrow of a ring leads back, round the outside', () => {
    const plan = planOf([box('a'), box('b'), box('c')], [by('a', 'b'), by('b', 'c'), by('c', 'a', label())], false)
    expect(plan.routes.map(route => route.isBack)).toEqual([false, false, true])
    expect(backLine(plan.routes[2]!.points, point => point)).toContain('Q')
    expect(Math.max(...plan.routes[2]!.points.map(([x]) => x))).toBeGreaterThan(plan.at.get('a')![0] + 45)
  })

  test('two answers stand on either side of their lines', () => {
    const plan = planOf([box('a'), box('b'), box('c')], [by('a', 'b', label()), by('a', 'c', label())], false)
    expect(faults([box('a'), box('b'), box('c')], [by('a', 'b', label()), by('a', 'c', label())], plan)).toEqual([])
  })

  test('a box that many arrows with labels reach is drawn wide enough for them all', () => {
    const nodes = ['a', 'b', 'c', 'd', 'z'].map(id => box(id, 60))
    const edges = ['a', 'b', 'c', 'd'].map(id => by(id, 'z', label(70)))
    const plan = planOf(nodes, edges, false)
    expect(plan.wide.get('z')!).toBeGreaterThan(160)
    expect(faults(nodes, edges, plan)).toEqual([])
  })

  test('in eighty made-up charts nothing covers anything', () => {
    let seed = 7
    const upTo = (most: number) => {
      seed = (seed + 0x9e3779b9) | 0
      const mixed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b)
      return ((mixed ^ (mixed >>> 15)) >>> 0) % most
    }
    const wrong: string[] = []
    for (let chart = 0; chart < 80; chart += 1) {
      const nodes = Array.from({ length: 2 + upTo(19) }, (_, at) => box(`n${at}`, 44 + upTo(140), 30 + upTo(40)))
      const all = Array.from({ length: 1 + upTo(nodes.length + 6) }, (): Edge => by(`n${upTo(nodes.length)}`, `n${upTo(nodes.length)}`, upTo(3) === 0 ? label(16 + upTo(100), 14 + 14 * upTo(3)) : undefined))
      // A step leads to itself once at most; the reader sees to that.
      const edges = all.filter((edge, at) => edge.from !== edge.to || !all.slice(0, at).some(one => one.from === edge.from && one.to === edge.to))
      const isAcross = upTo(2) === 0
      const found = faults(nodes, edges, planOf(nodes, edges, isAcross))
      if (found.length > 0) wrong.push(`chart ${chart}: ${found.slice(0, 3).join('; ')} in ${edges.map(edge => `${edge.from}-${edge.to}${edge.label ? '*' : ''}`).join(' ')}`)
    }
    expect(wrong).toEqual([])
  })
})

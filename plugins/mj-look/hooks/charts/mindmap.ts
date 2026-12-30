// Mind maps: the subject as a pill on the left, its branches running right, each in a colour of its own.
import { inkOn } from '../color'
import { box, inkFor, n, outline, part, path, plural, stack, wash, wide, wrap } from './pen'
import type { Drawn, Pen } from './pen'
import type { Script } from './source'
import { treeOf, wordsIn } from './tree'
import type { Leaf } from './tree'

type Spot = { lines: string[]; width: number; height: number; deep: number; branch: number; y: number; inside: Spot[] }

const GAP = 34

export function drawMindmap(pen: Pen, { lines }: Script): Drawn {
  const [root, ...others] = treeOf(lines)
  if (!root || others.length > 0) return null
  let count = 0
  const { paint } = pen
  const make = (leaf: Leaf, deep: number, branch: number, room: number): Spot => {
    count += 1
    const text = wrap(wordsIn(leaf.text), room, 12, 4, deep === 0)
    const width = Math.max(...text.map(line => wide(line, 12, deep === 0))) + (deep < 2 ? 26 : 14)
    return { lines: text, width, height: text.length * 16 + (deep < 2 ? 14 : 8), deep, branch, y: 0, inside: leaf.inside.map((one, at) => make(one, deep + 1, deep === 0 ? at : branch, room)) }
  }
  let [body, width, height] = ['', 0, 0]
  // Shorter lines when it would not fit.
  for (const room of [190, 130, 96]) {
    count = 0
    const all = make(root, 0, 0, room)
    if (count > 52) return null
    const wides: number[] = []
    const measure = (spot: Spot) => {
      wides[spot.deep] = Math.max(wides[spot.deep] ?? 0, spot.width)
      spot.inside.forEach(measure)
    }
    measure(all)
    const left = wides.map((_, at) => wides.slice(0, at).reduce((sum, one) => sum + one + GAP, 0))
    let foot = 0
    const place = (spot: Spot): void => {
      if (spot.inside.length === 0) {
        spot.y = foot + spot.height / 2
        foot += spot.height + 8
        return
      }
      const from = foot
      spot.inside.forEach(place)
      spot.y = (spot.inside[0]!.y + spot.inside.at(-1)!.y) / 2
      // One taller than all its branches together makes room for itself.
      const over = from - (spot.y - spot.height / 2)
      if (over > 0) {
        const down = (one: Spot) => {
          one.y += over
          one.inside.forEach(down)
        }
        down(spot)
        foot += over
      }
      foot = Math.max(foot, spot.y + spot.height / 2 + 8)
    }
    place(all)
    const [links, pills]: [string[], string[]] = [[], []]
    const draw = (spot: Spot) => {
      const x = left[spot.deep]!
      const color = spot.deep === 0 ? paint.accent : pen.color(spot.branch + 1)
      const ground = spot.deep === 0 ? paint.accent : spot.deep === 1 ? wash(paint, color) : paint.card
      const shape = spot.deep < 2 ? box(x, spot.y - spot.height / 2, spot.width, spot.height, 14, `fill="${ground}" stroke="${color}" stroke-width="1.3"`)
        : path(`M${n(x)} ${n(spot.y + spot.height / 2)}H${n(x + spot.width)}`, outline(color))
      pills.push(part(spot.deep, wides.length, shape + stack(x + (spot.deep < 2 ? 13 : 7), spot.y, spot.lines, { color: spot.deep === 0 ? inkOn(paint.accent) : inkFor(paint.text, ground), bold: spot.deep === 0 })))
      for (const one of spot.inside) {
        const [from, to, start, end] = [x + spot.width, left[spot.deep + 1]!, spot.y + (spot.deep < 2 ? 0 : spot.height / 2), one.y + (one.deep < 2 ? 0 : one.height / 2)]
        // Straight past the boxes in its own column, then over to the branch.
        const bend = Math.max(from, to - GAP)
        links.push(part(one.deep, wides.length, path(`M${n(from)} ${n(start)}H${n(bend)}C${n(bend + GAP / 2)} ${n(start)} ${n(to - GAP / 2)} ${n(end)} ${n(to)} ${n(end)}`, outline(pen.color(one.branch + 1), 1.8)), 'trace'))
        draw(one)
      }
    }
    draw(all)
    body = links.join('') + pills.join('')
    width = left.at(-1)! + wides.at(-1)! + 2
    height = foot - 6
    if (width <= pen.room) break
  }
  const say = (leaf: Leaf): string => wordsIn(leaf.text) + (leaf.inside.length > 0 ? `: ${leaf.inside.map(say).join(leaf.inside.some(one => one.inside.length > 0) ? '; ' : ', ')}` : '')
  return { body: `<g transform="translate(1 1)">${body}</g>`, width, height, count: plural(count - 1, 'idea'), say: say(root) }
}

// Radars: a round web with a line out for each measure, and a see-through shape for each series.
import { dot, legend, n, part, path, plainNumber, plural, stack, wide, wrap } from './pen'
import type { Drawn, Pen } from './pen'
import { plain, split } from './source'
import type { Script } from './source'

const NAMED = /^\s*([\w-]+)\s*(?:\[\s*("[^"]*"|[^\]]*)\s*\])?\s*$/

// Ten measures stand 36 degrees apart: a name of 80 px at the top still clears the two beside it on the smallest web.
const MEASURES = { least: 3, most: 10 }
// Four shapes on top of each other let half of the card through, so the web and the lowest one stay to be seen.
const MOST_CURVES = 4
const SEE_THROUGH = 0.15
// From its middle to its rim, in pixels: a tenth of the scale is a word's height on the largest web, and on the smallest still wider than three lines.
const WEB = { least: 72, most: 120 }
/** Rings at each quarter of the scale, which one reads without numbers. */
const RINGS = [0.25, 0.5, 0.75, 1]

export function drawRadar(pen: Pen, { lines }: Script): Drawn {
  const axes: { id: string; name: string }[] = []
  const curves: { name: string; given: string }[] = []
  let [least, most]: (number | undefined)[] = [0, undefined]
  // A curve may go on over several lines.
  const whole = lines.join('\n').replace(/\{[^}]*\}/g, found => found.replace(/\n/g, ' ')).split('\n')
  for (const line of whole) {
    const [, word, rest] = /^\s*(axis|curve|min|max|ticks|graticule|showLegend)\b\s*(.*)$/i.exec(line) ?? []
    if (word === undefined) return null
    if (/^axis$/i.test(word)) {
      for (const one of split(rest!, ',')) {
        const [, id, name] = NAMED.exec(one) ?? []
        if (id === undefined) return null
        axes.push({ id, name: plain(name ?? id) })
      }
    } else if (/^curve$/i.test(word)) {
      for (const one of split(rest!, ',')) {
        const [, head, given] = /^([^{]*)\{([^}]*)\}\s*$/.exec(one.trim()) ?? []
        const [, id, name] = NAMED.exec(head ?? '') ?? []
        if (id === undefined) return null
        curves.push({ name: plain(name ?? id), given: given! })
      }
    } else if (/^min$/i.test(word)) least = Number(rest)
    else if (/^max$/i.test(word)) most = Number(rest)
  }
  if (axes.length < MEASURES.least || axes.length > MEASURES.most || curves.length === 0 || curves.length > MOST_CURVES) return null
  const values = curves.map(({ given }) => {
    const parts = split(given, ',').map(one => one.split(':').map(piece => piece.trim()))
    // In the order of the axes, or each with the name of its own. One too many belongs to no axis that is drawn.
    const isNamed = parts.every(part => part.length === 2)
    const own = new Map(parts.map(([name, value]) => [name, value]))
    return parts.length === axes.length && (!isNamed || own.size === axes.length) ? axes.map((axis, at) => Number((isNamed ? own.get(axis.id) : parts[at]![0]) || NaN)) : [NaN]
  })
  if (values.some(row => row.some(value => !Number.isFinite(value) || value < least!))) return null
  most ??= Math.max(...values.flat())
  if (!(most > least!) || values.flat().some(value => value > most!)) return null
  const { paint } = pen
  const angle = (at: number) => (at / axes.length) * Math.PI * 2 - Math.PI / 2
  const names = axes.map(axis => wrap(axis.name, 104, 12, 2))
  const [sides, ends] = [Math.max(...names.flat().map(one => wide(one))) + 14, names.some(lines => lines.length > 1) ? 42 : 34]
  const radius = Math.min(WEB.most, (pen.room - sides * 2) / 2)
  if (radius < WEB.least) return null
  const [x, y] = [radius + sides, radius + ends]
  const spot = (at: number, far: number) => [x + Math.cos(angle(at)) * far, y + Math.sin(angle(at)) * far] as const
  const web = RINGS.map(share => dot(x, y, radius * share, `fill="none" stroke="${paint.border}" stroke-width="1"`)).join('')
    + axes.map((_, at) => path(`M${n(x)} ${n(y)}L${spot(at, radius).map(n).join(' ')}`, `stroke="${paint.border}" stroke-width="1"`)).join('')
  const labels = names.map((lines, at) => {
    const [cos, sin] = [Math.cos(angle(at)), Math.sin(angle(at))]
    const [left, top] = spot(at, radius + 10)
    return stack(left, top + sin * lines.length * 7, lines, { color: paint.text, at: Math.abs(cos) < 0.15 ? 'middle' : cos > 0 ? 'start' : 'end' })
  }).join('')
  const shapes = values.map((row, at) => {
    const color = pen.color(at)
    const points = row.map((value, axis) => spot(axis, ((value - least!) / (most! - least!)) * radius))
    return part(at, values.length, path(`M${points.map(point => point.map(n).join(' ')).join('L')}Z`, `fill="${color}" fill-opacity="${SEE_THROUGH}" stroke="${color}" stroke-width="2" stroke-linejoin="round"`) + points.map(([left, top]) => dot(left, top, 3, `fill="${color}"`)).join(''))
  }).join('')
  const width = x * 2
  const foot = y + radius + ends
  const key = curves.length > 1 ? legend(pen, curves.map(curve => curve.name), width, foot) : { body: '', height: 0 }
  return {
    names: curves.map(({ name }, at) => ({ name, color: pen.color(at) })),
    body: web + shapes + labels + key.body, width, height: foot + key.height, count: curves.length > 1 ? plural(curves.length, 'series', 'series') : plural(axes.length, 'measure'),
    say: curves.map((curve, at) => `${curve.name}: ${axes.map((axis, place) => `${axis.name} ${plainNumber(values[at]![place]!)}`).join(', ')}`).join('. '),
  }
}

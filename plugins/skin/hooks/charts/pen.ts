// What every chart is drawn with: letter widths, colours, shapes, and the way parts come in.
import { apart, contrast, mix, readable, shade } from '../color'
import type { Hex } from '../color'
import type { Paint } from '../skins'

/** What a chart gives back: its shapes and size. Null when it can't be drawn well. */
export type Drawn = { body: string; width: number; height: number; count: string; say: string; names?: Named[] } | null
/** Something in a chart that has a colour of its own. */
export type Named = { name: string; color: Hex }

export type Pen = {
  paint: Paint
  /** The width there is, in pixels. */
  room: number
  /** A colour of its own for each series: the accent first. */
  color: (at: number) => Hex
}

// Widths of the Mac's interface font at 12 px, in hundredths of the size, from the space on.
const PLAIN = '28 31 48 63 63 93 71 30 38 38 47 63 30 47 30 30 63 46 60 63 64 62 64 59 64 64 30 30 63 63 63 51 92 67 66 72 73 60 57 75 74 27 54 66 57 87 74 77 64 77 65 64 63 74 67 97 68 66 66 38 30 38 63 55 50 55 61 56 61 57 36 61 59 25 25 54 25 87 58 59 61 61 39 51 36 58 54 77 52 54 54 38 26 38 63'.split(' ').map(Number)
const HEAVY = '27 34 54 66 66 100 73 33 41 41 48 66 33 48 33 32 67 50 63 65 67 65 67 61 68 67 33 33 66 66 66 54 92 71 68 73 74 61 59 76 77 30 58 69 59 90 76 78 66 78 68 66 65 75 71 100 71 69 67 41 32 41 66 58 50 58 64 58 64 59 40 63 62 27 27 58 28 91 61 61 63 63 42 54 40 61 57 82 56 58 56 41 29 41 66'.split(' ').map(Number)

/** How wide `text` comes out, with a little to spare for another font. */
export function wide(text: string, size = 12, isBold = false): number {
  const widths = isBold ? HEAVY : PLAIN
  let sum = 0
  for (const letter of text) {
    const code = letter.codePointAt(0)!
    sum += widths[code - 32] ?? (code < 0x2e80 ? 72 : code > 0xffff ? 128 : 101)
  }
  return (sum / 100) * size * 1.03
}

/** What names were shortened to while a chart is drawn, with the names that became it. */
const shortened = new Map<string, Set<string>>()
const note = (text: string, short: string) => shortened.set(short, (shortened.get(short) ?? new Set()).add(text))

/** Draws, or gives null where two different names came out the same, so nobody could tell them apart. */
export function toldApart<T extends { body: string }>(draw: () => T | null): T | null {
  shortened.clear()
  const drawn = draw()
  const isMixedUp = (short: string) => short.split('\n').some(line => line.includes('…') && drawn!.body.includes(`>${safe(line)}<`))
  // Only what is in the picture counts, not what was tried on the way.
  return drawn && [...shortened].some(([short, names]) => names.size > 1 && isMixedUp(short)) ? null : drawn
}

export const cut = (text: string, room: number, size = 12, isBold = false): string => {
  const short = shorten(text, room, size, isBold)
  if (short !== text) note(text, short)
  return short
}

const shorten = (text: string, room: number, size: number, isBold: boolean): string => {
  if (wide(text, size, isBold) <= room) return text
  let short = ''
  let left = room - wide('…', size, isBold)
  for (const letter of text) {
    left -= wide(letter, size, isBold)
    if (left < 0) break
    short += letter
  }
  return `${short.trimEnd()}…`
}

/** Scripts that put no spaces between words may break after any letter. */
const UNSPACED = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/

/** `text` in lines no wider than `room`; the last of `most` lines ends in dots when there is more. */
export function wrap(text: string, room: number, size = 12, most = 3, isBold = false): string[] {
  const lines: string[] = []
  for (const given of text.split('\n')) {
    let now = ''
    const pieces = given.split(/\s+/).filter(part => part !== '')
      .flatMap(word => (UNSPACED.test(word) ? (word.match(/[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]|[^\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]+/g) ?? []) : [word]).map((text, at) => ({ word: text, joint: at === 0 ? ' ' : '' })))
    for (const { word, joint } of pieces) {
      const longer = now === '' ? word : `${now}${joint}${word}`
      if (now === '' || wide(longer, size, isBold) <= room) now = longer
      else {
        lines.push(now)
        now = word
      }
    }
    lines.push(now)
  }
  const kept = lines.slice(0, most)
  if (lines.length > most) kept[most - 1] = `${kept[most - 1]}…`
  const short = kept.map(line => shorten(line, room, size, isBold))
  if (short.some((line, at) => line !== lines[at])) note(text, short.join('\n'))
  return short
}

export const safe = (text: string) =>
  // eslint-disable-next-line no-control-regex
  text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** A number short enough for a drawing's source. */
export const n = (value: number) => String(Math.round(value * 10) / 10)

type Ink = { size?: number; color: string; bold?: boolean; at?: 'start' | 'middle' | 'end'; more?: string }

/** One line of words; `y` is its middle. */
export const words = (x: number, y: number, text: string, { size = 12, color, bold = false, at = 'start', more = '' }: Ink) =>
  `<text x="${n(x)}" y="${n(y + size * 0.36)}"${size === 12 ? '' : ` font-size="${size}"`} fill="${color}"${bold ? ' font-weight="600"' : ''}${at === 'start' ? '' : ` text-anchor="${at}"`}${more}>${safe(text)}</text>`

/** Several lines, one under the other, their middle at `y`. */
export const stack = (x: number, y: number, lines: readonly string[], ink: Ink) => {
  const step = (ink.size ?? 12) * 1.3
  return lines.map((line, at) => words(x, y + (at - (lines.length - 1) / 2) * step, line, ink)).join('')
}

export const box = (x: number, y: number, width: number, height: number, radius: number, rest: string) =>
  `<rect x="${n(x)}" y="${n(y)}" width="${n(Math.max(0, width))}" height="${n(Math.max(0, height))}" rx="${n(Math.min(radius, height / 2, width / 2))}" ${rest}/>`

export const dot = (x: number, y: number, radius: number, rest: string) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(radius)}" ${rest}/>`

export const path = (d: string, rest: string) => `<path d="${d}" ${rest}/>`

export const outline = (color: string, width = 1.5) => `fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"`

/** The head of an arrow, its point at `to`, coming from `from`. */
export function tip(from: readonly [number, number], to: readonly [number, number], kind: string, color: string): string {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1
  const [x, y] = [(to[0] - from[0]) / long, (to[1] - from[1]) / long]
  const at = (along: number, aside: number) => `${n(to[0] - x * along - y * aside)} ${n(to[1] - y * along + x * aside)}`
  if (kind === 'x') return path(`M${at(8, 4)}L${at(1, -4)}M${at(8, -4)}L${at(1, 4)}`, outline(color))
  if (kind === 'o') return `<circle cx="${n(to[0] - x * 4)}" cy="${n(to[1] - y * 4)}" r="3.4" fill="${color}"/>`
  return path(`M${at(0, 0)}L${at(8, 4.4)}L${at(6, 0)}L${at(8, -4.4)}Z`, `fill="${color}" stroke="${color}" stroke-width="1" stroke-linejoin="round"`)
}

/** A part that comes in after the ones before it. `how`: it rises, grows from its foot, grows from its left, or is traced. */
export const part = (at: number, of: number, inside: string, how: 'rise' | 'up' | 'out' | 'trace' = 'rise') =>
  `<g class="${{ rise: 'r', up: 'u', out: 'o', trace: 't' }[how]}" style="animation-delay:${Math.round((Math.min(at, of) / Math.max(1, of)) * 45) / 100}s">${inside}</g>`

const MOVES =
  '<style>@media (prefers-reduced-motion:no-preference){.r{animation:r .4s ease-out both}.u{animation:u .4s cubic-bezier(.2,.8,.3,1) both;transform-box:fill-box;transform-origin:50% 100%}' +
  '.o{animation:o .4s cubic-bezier(.2,.8,.3,1) both;transform-box:fill-box;transform-origin:0 50%}.t{animation:t .4s ease-out both}' +
  '@keyframes r{from{opacity:0;transform:translateY(5px)}}@keyframes u{from{transform:scaleY(0)}}@keyframes o{from{transform:scaleX(0)}}@keyframes t{from{opacity:0}}}</style>'

/** The whole picture. A still one leaves out all that moves, so that a second look is calm. */
export function frame({ body, width, height }: { body: string; width: number; height: number }, isMoving: boolean, scale = 1) {
  const still = body.replace(/ style="animation-delay:[\d.]+s"/g, '').replace(/<g class="[ruot]">/g, '<g>')
  const [w, h] = [Math.ceil(width), Math.ceil(height)]
  return {
    source: `<svg xmlns="http://www.w3.org/2000/svg" width="${n(w * scale)}" height="${n(h * scale)}" viewBox="0 0 ${w} ${h}" font-family="system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif" font-size="12">${isMoving ? MOVES + body : still}</svg>`,
    width: Math.round(w * scale),
    height: Math.round(h * scale),
  }
}

/** Colours for the parts of a chart: the accent, then always the one least like all before it, the skin's own first. */
export function seriesOf(paint: Paint): (at: number) => Hex {
  // A skin may name the first few, which then come in that order.
  const first = paint.design?.series ?? [paint.accent]
  const row: Hex[] = [...first]
  const pick = (left: Hex[], most: number) => {
    while (left.length > 0 && row.length < most) {
      const nearest = left.map(color => Math.min(...row.map(used => apart(color, used))))
      row.push(...left.splice(nearest.indexOf(Math.max(...nearest)), 1))
    }
  }
  const own = [paint.change, paint.service, paint.find, paint.read, paint.run, ...(paint.design ? [] : [paint.error]), paint.good, paint.web, paint.rest]
  // Two of a skin's kinds may look much the same; only those that can be told apart count.
  pick(own.filter((color, at) => ![...first, ...own.slice(0, at)].some(used => apart(color, used) < 13)), 10)
  let hasShades = false
  return at => {
    // Working these out takes a while, and few charts have so many parts.
    if (at >= row.length && !hasShades) {
      hasShades = true
      const shades = [...first, ...own].flatMap(color => [330, 480, 620, 760].map(strength => readable(shade(color, strength), [paint.card], 3)))
      pick(shades.filter((color, place) => shades.indexOf(color) === place && !row.includes(color)), 40)
    }
    return row[at % row.length]!
  }
}

/** A colour as a wash behind words. */
export const wash = (paint: Paint, color: string, amount = 0.13) => mix(paint.card, paint.design && color === paint.error ? paint.design.wrong : color, amount)

/** `color`, made to read as words on `ground`. */
export const inkFor = (color: Hex, ...grounds: Hex[]) => readable(color, grounds, 4.5)

/** Whether a straight line from `from` to `to` passes through a box, given by its middle and size. */
export function passes([x, y, width, height]: readonly [number, number, number, number], from: readonly [number, number], to: readonly [number, number]): boolean {
  let [start, end] = [0, 1]
  for (const [at, by, middle, half] of [[from[0], to[0] - from[0], x, width / 2], [from[1], to[1] - from[1], y, height / 2]] as const) {
    if (by === 0) {
      if (Math.abs(at - middle) >= half) return false
      continue
    }
    const [one, other] = [(middle - half - at) / by, (middle + half - at) / by]
    start = Math.max(start, Math.min(one, other))
    end = Math.min(end, Math.max(one, other))
  }
  return start < end
}

export const reads = (color: string, ground: string) => contrast(color, ground) >= 4.5

/** A number with all its digits, set apart by thousands: 1,250 or 12.99. What a sum leaves behind far down is not one of them. */
export function plainNumber(value: number): string {
  const [whole, ...rest] = String(Number(value.toPrecision(12))).split('.')
  return [whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ','), ...rest].join('.')
}

const unitOf = (size: number): [name: string, by: number] => (size >= 1e9 ? ['B', 1e9] : size >= 1e6 ? ['M', 1e6] : ['k', 1e3])

/** Writes large numbers short, as 1.2M, with as many digits as it takes to tell all of `values` apart. */
export function shortNumbers(values: readonly number[]): (value: number) => string {
  const written = (digits: number) => (value: number) => {
    const size = Math.abs(value)
    if (size < 10_000) return plainNumber(value)
    // 999,960 is 1M in three digits, not 1000k.
    const [name, by] = unitOf(Math.abs(Number(value.toPrecision(digits))))
    return `${Number((value / by).toPrecision(digits))}${name}`
  }
  const count = new Set(values).size
  const digits = [3, 4, 5, 6, 7].find(one => new Set(values.map(written(one))).size === count)
  return digits === undefined ? plainNumber : written(digits)
}

/** The numbers beside an axis: all in one unit, each exactly where its line is. */
export function axisNumbers(ticks: readonly number[]): string[] {
  const most = Math.max(...ticks.map(Math.abs))
  const [name, by] = most >= 10_000 ? unitOf(most) : ['', 1] as const
  return ticks.map(tick => (tick === 0 ? '0' : `${plainNumber(tick / by)}${name}`))
}

/** Round marks for an axis that holds `least` to `most`: steps of 1, 2, 2.5 or 5 times a power of ten. */
export function marks(least: number, most: number, about = 5): number[] {
  const span = most - least || Math.abs(most) || 1
  const rough = span / about
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map(by => by * power).find(one => one >= rough * 0.999)!
  const from = Math.floor(least / step + 1e-9)
  const to = Math.ceil(most / step - 1e-9)
  return Array.from({ length: Math.max(2, to - from + 1) }, (_, at) => Number(((from + at) * step).toPrecision(12)))
}

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`

/** Coloured squares with names, in rows of their own under a chart. */
export function legend(pen: Pen, names: readonly string[], width: number, y: number, colors?: readonly string[]): { body: string; height: number } {
  let [x, row] = [0, 0]
  const rows: { x: number; name: string; at: number }[][] = [[]]
  names.forEach((name, at) => {
    const short = cut(name, width - 24)
    const size = 16 + wide(short) + 18
    if (x > 0 && x + size - 18 > width) {
      row += 1
      x = 0
      rows.push([])
    }
    rows[row]!.push({ x, name: short, at })
    x += size
  })
  const body = rows.map((line, at) => {
    const last = line.at(-1)!
    const left = (width - (last.x + 16 + wide(last.name))) / 2
    return line.map(one => box(left + one.x, y + at * 20 + 5, 10, 10, 3, `fill="${colors?.[one.at] ?? pen.color(one.at)}"`) + words(left + one.x + 16, y + at * 20 + 10, one.name, { color: pen.paint.quiet })).join('')
  }).join('')
  return { body, height: rows.length * 20 }
}

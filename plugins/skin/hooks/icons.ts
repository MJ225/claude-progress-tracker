// Every picture the mod draws, as small vector drawings of our own. Each has a stated size, so a redraw never moves the page.
import type { Kind } from './skins'

export type Picture = { source: string; width: number; height: number }

const picture = (width: number, height: number, body: string, view = `0 0 ${width} ${height}`): Picture => ({
  source: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${view}">${body}</svg>`,
  width,
  height,
})

/** Styles that move, left out of the picture whole when things should stay still. */
const moving = (rules: string, isStill: boolean) =>
  isStill ? '' : `<style>@media (prefers-reduced-motion: no-preference){${rules}}</style>`

const line = (color: string, width = 1.5) => `fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"`

/** The seven kinds, drawn on a 14 by 14 grid. */
const GLYPHS: Record<Kind, string> = {
  // Two facing pages.
  read: '<path d="M7 3.6C5.6 2.6 3.6 2.4 1.8 2.8v7.6c1.8-.4 3.8-.2 5.2.8 1.4-1 3.4-1.2 5.2-.8V2.8C10.4 2.4 8.4 2.6 7 3.6v7.6"/>',
  // A nib over the line it leaves.
  change: '<path d="M8.9 2.2l2.6 2.6-5.6 5.6-3 .5.4-3.1zM8.4 12h3.6"/>',
  // A step to the right, then a cursor.
  run: '<path d="M2.4 3.6L5.8 7l-3.4 3.4M7.8 10.6h4"/>',
  // A lens low on the left, its handle up on the right.
  find: '<circle cx="5.8" cy="8.2" r="3.5"/><path d="M8.4 5.6l3.4-3.4"/>',
  // A world with one tilted ring.
  web: '<circle cx="7" cy="7" r="4.9"/><path d="M2.4 8.7c2.6 1.5 7.4.3 9.2-3.4M7 2.1c-2.5 2.8-2.5 7 0 9.8"/>',
  // Two halves that meet.
  service: '<path d="M5.6 4H4a3 3 0 0 0 0 6h1.6M8.4 4H10a3 3 0 0 1 0 6H8.4M5.4 7h3.2"/>',
  // Three beads on a slant.
  rest: '<circle cx="3" cy="10.6" r="1.3"/><circle cx="7" cy="7" r="1.3"/><circle cx="11" cy="3.4" r="1.3"/>',
}

/** The grounds a glyph may stand on besides the square: a leaf, round at two corners and sharp at the others, or a disc. */
const GROUNDS = {
  leaf: '<path d="M11 .5h7.5a3 3 0 0 1 3 3V11A10.5 10.5 0 0 1 11 21.5H3.5a3 3 0 0 1-3-3V11A10.5 10.5 0 0 1 11 .5Z"',
  disc: '<circle cx="11" cy="11" r="10.5"',
  none: '',
}
export type Ground = { shape: keyof typeof GROUNDS; ring: string }

/** What a card of a tool begins with: its glyph on a coloured square, or on a disc with a turning arc until the call has ended. */
export function tile(kind: Kind, ground: string, ink: string, isRunning: boolean, isStill: boolean, letter?: string, own?: Ground): Picture {
  const glyph = (scale: number) => letter ? `<g transform="translate(11 11) scale(${scale}) translate(-11 -11)">${letter}</g>` :
    `<g transform="translate(11 11) scale(${scale}) translate(-7 -7)" ${line(ink)}>${GLYPHS[kind]}</g>`
  if (!isRunning && own) return picture(22, 22, `${GROUNDS[own.shape] === '' ? '' : `${GROUNDS[own.shape]} fill="${ground}"/>`}${glyph(1)}`)
  if (!isRunning) return picture(22, 22, `<rect x="0.5" y="0.5" width="21" height="21" rx="6" fill="${ground}"/>${glyph(1)}`)
  const style = moving('.t{animation:t .3s ease-out both}.r{animation:r 1.1s linear infinite;transform-origin:11px 11px}@keyframes t{from{opacity:0}}@keyframes r{to{transform:rotate(360deg)}}', isStill)
  return picture(22, 22,
    `${style}<g class="t"><circle cx="11" cy="11" r="7.8" fill="${ground}"/>${glyph(0.78)}` +
    `<circle cx="11" cy="11" r="9.9" ${line(own?.ring ?? ground, 1.6)} opacity="0.25"/>` +
    `<path class="r" d="M11 1.1a9.9 9.9 0 0 1 9.9 9.9" ${line(own?.ring ?? ground, 1.8)}/></g>`)
}

export type Busy = 'thinking' | 'running' | 'writing' | 'waiting'

/** What Claude is doing, as a small moving picture beside the app's own words. */
export function busy(what: Busy, color: string, isStill: boolean): Picture {
  const [rules, body] = {
    // Two arcs that breathe apart and together.
    thinking: [
      '.a{animation:a 2.2s ease-in-out infinite;transform-origin:9px 9px}.b{animation:b 2.2s ease-in-out infinite;transform-origin:9px 9px}@keyframes a{50%{transform:rotate(-50deg)}}@keyframes b{50%{transform:rotate(50deg)}}',
      `<path class="a" d="M3 9a6 6 0 0 1 6-6" ${line(color, 1.8)}/><path class="b" d="M15 9a6 6 0 0 1-6 6" ${line(color, 1.8)}/><circle cx="9" cy="9" r="1.7" fill="${color}"/>`,
    ],
    // A block that travels between two stops.
    running: [
      '.m{animation:m 1.2s cubic-bezier(.6,0,.4,1) infinite alternate}@keyframes m{from{transform:translateX(0)}to{transform:translateX(5.4px)}}',
      `<path d="M2.4 4v10M15.6 4v10" ${line(color, 1.6)}/><rect class="m" x="4.8" y="7.5" width="3" height="3" rx="0.8" fill="${color}"/>`,
    ],
    // Three lines that write themselves, one after the other.
    writing: [
      '.l{stroke-dasharray:12;animation:l 2s ease-in-out infinite}.l2{animation-delay:.25s}.l3{animation-delay:.5s}@keyframes l{0%{stroke-dashoffset:12}45%,80%{stroke-dashoffset:0}100%{stroke-dashoffset:-12}}',
      `<path class="l" d="M3 5h12" ${line(color, 1.7)}/><path class="l l2" d="M3 9h12" ${line(color, 1.7)}/><path class="l l3" d="M3 13h8" ${line(color, 1.7)}/>`,
    ],
    // A weight that swings from a pin.
    waiting: [
      '.w{animation:w 1.6s ease-in-out infinite alternate;transform-origin:9px 3px}@keyframes w{from{transform:rotate(28deg)}to{transform:rotate(-28deg)}}',
      `<path d="M6 3h6" ${line(color, 1.7)}/><g class="w"><path d="M9 3v8" ${line(color, 1.5)}/><circle cx="9" cy="12.6" r="2.1" fill="${color}"/></g>`,
    ],
  }[what] as [string, string]
  return picture(18, 18, moving(rules, isStill) + body)
}

/** A 44 by 7 bar. It slides once from what it showed before to what it shows now. */
export function bar(percent: number, before: number, color: string, track: string, isStill: boolean): Picture {
  const share = (value: number) => Math.max(0, Math.min(100, value)) / 100
  const width = Number((44 * share(percent)).toFixed(1))
  const from = Number((44 * share(before)).toFixed(1))
  const style = from === width ? '' : moving(`.f{animation:f .7s ease-out}@keyframes f{from{width:${from}px}}`, isStill)
  return picture(44, 7, `${style}<clipPath id="c"><rect width="44" height="7" rx="3.5"/></clipPath><g clip-path="url(#c)"><rect width="44" height="7" fill="${track}"/><rect class="f" width="${width}" height="7" rx="3.5" fill="${color}"/></g>`)
}

export const chevron = (isOpen: boolean, color: string): Picture =>
  picture(14, 14, `<path d="${isOpen ? 'M3 8.8L7 5l4 3.8' : 'M3 5.2L7 9l4-3.8'}" ${line(color, 1.6)}/>`)

const SHEETS = '<path d="M5 3.2V2.4c0-.6.4-1 1-1h5.2c.6 0 1 .4 1 1v6.4c0 .6-.4 1-1 1h-.8"/><rect x="1.8" y="4.2" width="7.4" height="8.4" rx="1"/>'

/** Two sheets; `lines` on the front one for plain text, `plus` for the new code of a change. */
export const sheets = (mark: 'none' | 'lines' | 'plus', color: string): Picture =>
  picture(16, 16, `<g ${line(color, 1.2)}>${SHEETS}${{ none: '', lines: '<path d="M3.6 6.9h3.8M3.6 8.6h3.8M3.6 10.3h2.4"/>', plus: '<path d="M5.5 6.6v3.6M3.7 8.4h3.6"/>' }[mark]}</g>`, '0 0 14 14')

/** Six dots in a skin's own colours. */
export const dots = (colors: readonly string[]): Picture =>
  picture(colors.length * 16 - 4, 12, colors.map((color, at) => `<circle cx="${at * 16 + 6}" cy="6" r="5.5" fill="${color}"/>`).join(''))

export const tick = (color: string): Picture => picture(14, 14, `<path d="M2.8 7.6l2.9 2.9 5.6-6.6" ${line(color, 2)}/>`)

/** A single dot, with room around it. `size` is how wide the picture is. */
export const bead = (color: string, size = 10): Picture => picture(size, size, `<circle cx="${size / 2}" cy="${size / 2}" r="${size * 0.4}" fill="${color}"/>`)

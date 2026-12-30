// Five skins that have shapes of their own as well as colours: Sea Chart, High Tide, Greenhouse, Kingfisher and Lanternfish.
// Each is made for one mode, light or dark, and keeps it whatever the app is set to.
import type { ThemeStyle } from 'claude-code'

import type { Mode } from '../types'
import type { Hex } from './color'
import type { Kind, Palette, Skin } from './skins'

type Type = NonNullable<ThemeStyle['Text']>
type Stop = { at: number; color: Hex }

export type Design = {
  mode: Mode
  /** The parts of a chart, in the order they are written. */
  series: readonly Hex[]
  /** One for each usage meter. None is amber, which is kept for a week that runs short. */
  meters: readonly [Hex, Hex, Hex]
  amber: Hex
  /** Solid tiles for figures, one after the other. */
  tiles: readonly { fill: Hex; ink: Hex }[]
  side: Hex
  sunk: Hex
  stripe: Hex
  /** Code inside a sentence. */
  code: Hex
  head: Hex
  onHead: Hex
  /** Behind a card's title. */
  cardHead: Hex
  /** A red that leans to orange, so that a pale wash of it is never pink. */
  wrong: Hex
  warning: { ground: Hex; border: Hex }
  /** The page from top to bottom, where it isn't one colour. */
  page?: readonly Stop[]
  /** The type of replies. A size is in points. */
  type: { text: Type; heading: Type }
  /** The person's own messages. */
  mine: { color: Hex; backgroundColor: Hex; [rule: string]: unknown }
  /**
   * How a tool call stands: `lines`, on the page with a hairline under it; `chain`, its icon on a line that runs on to
   * the next; `slab`, its icon filling the left end; `cards`, in a card.
   */
  rows: 'lines' | 'chain' | 'slab' | 'cards'
  icon: { shape: 'leaf' | 'disc' | 'none'; ink: Hex | 'kind' }
  /** The line of a chain. */
  thread?: Hex
  /** `ruled`: no frame, a strong line under the head. `heat`: tints that deepen with the number. `pills`: good and bad numbers stand on a pill. */
  table: 'ruled' | 'heat' | 'striped' | 'pills'
  /** The strong line under the head of a table, and how thick it is in points. */
  rule?: { color: Hex; high: number }
  /** The app has two sizes of rounded corner. */
  corners: 'round' | 'single'
  /** A coloured line along the top of each card. */
  hasTopLine?: true
}

type Given = Omit<Design, 'series' | 'tiles' | 'side' | 'sunk' | 'code' | 'head' | 'onHead'> & {
  graph: string
  tiles: string
  /** page card side sunk text quiet border accent ink2 head onHead good error warning run read change pro. */
  colors: string
  /** The kinds of tool call that `colors` leaves out. */
  kinds: Pick<Palette, 'web' | 'service' | 'rest'>
}

const list = (text: string) => text.split(' ') as Hex[]

function made(id: string, name: string, { graph, tiles, colors, kinds, ...rest }: Given): Skin {
  const [page, card, side, sunk, text, quiet, border, accent, code, head, onHead, good, error, warning, run, read, change, find] = list(colors) as [Hex, ...Hex[]] & Record<number, Hex>
  const palette = { page, card, text, quiet, border, accent, good, error, warning, run, read, change, find, ...kinds } as Palette
  const pairs = tiles.split(' ').map(pair => pair.split('/') as [Hex, Hex]).map(([fill, ink]) => ({ fill, ink }))
  return { id, name, light: palette, dark: palette, design: { ...rest, series: list(graph), tiles: pairs, side, sunk, code, head, onHead } as Design }
}

const sans = (fontSize: number, lineHeight: number): Type => ({ fontFamily: ['sans'], fontSize, lineHeight })
const serif = (fontSize: number, lineHeight: number): Type => ({ fontFamily: ['serif'], fontSize, lineHeight })
const room = { paddingX: 18, paddingY: 11 }
const flow = (from: Hex, to: Hex) => ({ gradient: { stops: [from, to], angle: 135 } })

export const DESIGNED: readonly Skin[] = [
  made('sea-chart', 'Sea Chart', {
    mode: 'light',
    graph: '#1f5fbf #f2a600 #0aa596 #f0702c #5b4bd6',
    tiles: '#16386b/#ffffff #0b7468/#ffffff #ffb93d/#2b1b00',
    colors: '#f7fafd #ffffff #e3edf7 #edf3fa #10233f #4b6080 #c6d6e8 #1450a3 #0b6177 #16386b #ffffff #0c7046 #b3261e #875300 #16386b #0b6177 #a8450a #4a45b5',
    kinds: { web: '#1450a3', service: '#0c7046', rest: '#4b6080' },
    meters: ['#1f5fbf', '#0aa596', '#5b4bd6'], amber: '#f2a600',
    stripe: '#ffffff', cardHead: '#dde8f5', wrong: '#f0702c', warning: { ground: '#ffe6a3', border: '#e9b949' },
    type: { text: sans(15, 24), heading: { ...sans(23, 30), fontWeight: 'bold', color: '#16386b' } },
    mine: { color: '#f3f8ff', backgroundColor: '#16386b', radius: 22, ...room },
    rows: 'chain', icon: { shape: 'disc', ink: '#ffffff' }, thread: '#9db8d8', table: 'heat', corners: 'round',
  }),
  made('high-tide', 'High Tide', {
    mode: 'dark',
    graph: '#58a6ff #ffc64d #23c9ae #ff8552 #a596ff',
    tiles: '#8ac2ff/#0b1b36 #ffc64d/#2a1c00 #0f7d72/#ffffff',
    colors: '#0b1b36 #122748 #081428 #0e203d #e2ecfa #9db2d3 #28446f #8ac2ff #7fe0d0 #1c3d70 #eef5ff #86dcae #ff9068 #ffcf7a #ffcf7a #8ac2ff #6fdccb #b4bfff',
    kinds: { web: '#ffb08a', service: '#86dcae', rest: '#9db2d3' },
    meters: ['#58a6ff', '#23c9ae', '#a596ff'], amber: '#ffc64d',
    stripe: '#162e54', cardHead: '#1c3d70', wrong: '#ff9068', warning: { ground: '#4a3c17', border: '#8a6d2a' },
    // The top is a shade deeper than the blue it was drawn with, so that words on it read at 10 to 1.
    page: [{ at: 0, color: '#163566' }, { at: 0.32, color: '#112a54' }, { at: 1, color: '#091730' }],
    type: { text: sans(15.5, 26), heading: { ...sans(23, 31), fontWeight: 'semibold' } },
    mine: { color: '#0b1b36', backgroundColor: '#c4deff', fill: flow('#e9f4ff', '#9fcdff'), radius: [20, 20, 5, 20], shadow: { y: 3, blur: 24, color: '#8ac2ff' }, ...room },
    rows: 'cards', icon: { shape: 'disc', ink: '#0b1b36' }, table: 'pills', corners: 'round',
  }),
  made('greenhouse', 'Greenhouse', {
    mode: 'light',
    graph: '#0f8a4f #f2a600 #2f86d6 #e8602c #6a4ce2',
    tiles: '#0f5f3c/#ffffff #ffc233/#2b1d00 #1f66b0/#ffffff',
    colors: '#fafdfb #ffffff #e6f2e9 #edf6ef #14291e #4a6153 #cbdfd0 #0a6244 #5a43c4 #0f4d33 #ffffff #39700a #b42318 #8a5200 #8a5200 #1f66b0 #b03c14 #5a43c4',
    kinds: { web: '#0b6a72', service: '#0a6244', rest: '#4a6153' },
    meters: ['#0f8a4f', '#2f86d6', '#6a4ce2'], amber: '#f2a600',
    stripe: '#ffffff', cardHead: '#ffffff', wrong: '#e8602c', warning: { ground: '#ffe08a', border: '#ffe08a' },
    type: { text: serif(17, 28), heading: { ...serif(27, 33), fontWeight: 'semibold', color: '#0f4d33' } },
    mine: { color: '#f4fbf6', backgroundColor: '#0f4d33', radius: [26, 5, 26, 5], ...room },
    rows: 'lines', icon: { shape: 'leaf', ink: '#ffffff' }, table: 'ruled', rule: { color: '#0f4d33', high: 3 }, corners: 'round',
  }),
  made('kingfisher', 'Kingfisher', {
    mode: 'light',
    graph: '#0a7fd4 #f47a1f #00a48f #5a4fd0 #eba500',
    tiles: '#0a5fa8/#ffffff #ff9a3d/#2b1400 #00756a/#ffffff',
    colors: '#ffffff #ffffff #f3f9fd #f1f8fc #0c2536 #46617a #c2dcea #0a5fa8 #a83f00 #0b3a5e #ffffff #006f4a #b8250a #855000 #a83f00 #0a5fa8 #006d62 #4a45b5',
    kinds: { web: '#0a6a86', service: '#855000', rest: '#46617a' },
    meters: ['#0a7fd4', '#00a48f', '#5a4fd0'], amber: '#eba500',
    stripe: '#f1f8fc', cardHead: '#ffffff', wrong: '#f47a1f', warning: { ground: '#ffcf5c', border: '#ffcf5c' },
    type: { text: sans(15, 24), heading: { ...sans(25, 31), fontWeight: 'bold' } },
    mine: { color: '#ffffff', backgroundColor: '#056b89', fill: flow('#0a5fa8', '#00756a'), radius: [6, 22, 6, 22], ...room },
    rows: 'slab', icon: { shape: 'none', ink: '#ffffff' }, table: 'striped', rule: { color: '#f47a1f', high: 4 }, corners: 'single', hasTopLine: true,
  }),
  made('lanternfish', 'Lanternfish', {
    mode: 'dark',
    graph: '#2fd4bd #ff8a4c #4aa3f5 #ffc94a #a18bff',
    tiles: '#2fd4bd/#04201c #ffa65c/#2a1200 #1f5c8f/#ffffff',
    colors: '#071a22 #0d2630 #06151c #0a2029 #dcefee #93b3b6 #1f434f #5fe3d0 #ffb27a #12404a #dffaf5 #8be28f #ff9068 #ffcf70 #ffb27a #5fe3d0 #ffd97a #b9a8ff',
    kinds: { web: '#7fbcff', service: '#8be28f', rest: '#93b3b6' },
    meters: ['#2fd4bd', '#4aa3f5', '#a18bff'], amber: '#ffc94a',
    stripe: '#123240', cardHead: '#0a2029', wrong: '#ff9068', warning: { ground: '#36331f', border: '#6b5c33' },
    page: [{ at: 0, color: '#0f3b4c' }, { at: 0.3, color: '#0a2835' }, { at: 1, color: '#05131b' }],
    type: { text: sans(15.5, 26), heading: { ...sans(23, 31), fontWeight: 'semibold' } },
    mine: { color: '#2a1300', backgroundColor: '#ffb56f', fill: flow('#ffd08a', '#ff9a55'), radius: [20, 20, 5, 20], shadow: { y: 3, blur: 24, color: '#ffa65c' }, ...room },
    rows: 'cards', icon: { shape: 'disc', ink: 'kind' }, table: 'pills', corners: 'round',
  }),
]

/** The solid colour behind the icon of a call, and the icon's own. */
export const iconInks = ({ icon }: Design, kind: Kind, color: Hex, faint: Hex): { ground: Hex; ink: Hex; ring: Hex; kind: Kind } =>
  icon.ink === 'kind' ? { ground: faint, ink: color, ring: color, kind } : { ground: color, ink: icon.ink, ring: icon.shape === 'none' ? icon.ink : color, kind }

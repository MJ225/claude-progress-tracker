// Every skin that comes with the mod, and the colours a drawing takes from one.
import type { ThemeSetArgs } from 'claude-code'

import type { Tint, Mode } from '../types'
import { inkOn, isHex, mix, readable } from './color'
import type { Hex } from './color'
import { DESIGNED } from './designs'
import type { Design } from './designs'
import { themeIn, themeOf } from './theme'
import type { Look } from './theme'

/** The sorts of tool call that have a colour each. */
export const KINDS = ['run', 'read', 'change', 'find', 'web', 'service', 'rest'] as const
export type Kind = (typeof KINDS)[number]

export type Palette = Record<Kind | 'accent' | 'text' | 'quiet' | 'border' | 'page' | 'card' | 'good' | 'error' | 'warning', Hex>

export type Skin = {
  id: string
  name: string
  light: Palette
  dark: Palette
  /** In light mode, icon tiles and card edges take the brighter dark-mode colours. */
  hasBrightTiles?: true
  /** Behind the head of a table: deep and calm, where the accent is bright. Without it, the accent made deep. */
  head?: Record<Mode, Hex>
  /** Shapes, type and more colours of its own, all for one mode. */
  design?: Design
  /** For one of the person's own: the skin whose design it has. */
  base?: string
}

const FIRST: readonly Skin[] = [
  {
    id: 'daybreak',
    name: 'Daybreak',
    head: { light: '#2a3470', dark: '#2b3763' },
    light: {
      run: '#794d00', read: '#006a80', change: '#b64d03', find: '#981ddf', web: '#0062ba', service: '#017b53', rest: '#4b5471',
      accent: '#3943eb', text: '#1e2441', quiet: '#565e79', border: '#cfd5ea', page: '#f2f4fb', card: '#fcfdff',
      good: '#00702f', error: '#be001d', warning: '#985400',
    },
    dark: {
      run: '#efc786', read: '#7ab2b8', change: '#f08c4a', find: '#e1bdfe', web: '#67a5ff', service: '#91e1c0', rest: '#aeb6d2',
      accent: '#96b1fe', text: '#e3e7f4', quiet: '#969eb5', border: '#272d41', page: '#171b28', card: '#1c2130',
      good: '#b5e1b3', error: '#ec7c82', warning: '#d5a774',
    },
  },
  {
    id: 'tokyo-bright',
    name: 'Tokyo Bright',
    hasBrightTiles: true,
    head: { light: '#1f4480', dark: '#2c4170' },
    light: {
      run: '#946403', read: '#0275a5', change: '#bc4500', find: '#7b0ed1', web: '#3558f8', service: '#007c68', rest: '#4a5983',
      accent: '#0060e0', text: '#1f3a93', quiet: '#516394', border: '#b9cbf5', page: '#e2ecff', card: '#ffffff',
      good: '#007939', error: '#ca024e', warning: '#a15400',
    },
    dark: {
      run: '#f9c647', read: '#58ccff', change: '#ff9556', find: '#bd96ff', web: '#719eff', service: '#55dec4', rest: '#b4bcdf',
      accent: '#77a6fe', text: '#dce2fb', quiet: '#9ba4cc', border: '#353a5c', page: '#191b2b', card: '#23263d',
      good: '#72e483', error: '#ff7590', warning: '#f5a84b',
    },
  },
]
export const SKINS: readonly Skin[] = [...FIRST, ...DESIGNED]

/** The shapes a skin has besides its colours, if any. */
export const designOf = (skin: Skin): Design | undefined => skin.design ?? (skin.base === undefined ? undefined : DESIGNED.find(one => one.id === skin.base)?.design)
/** The mode a skin is drawn in: its own where it has one, else the app's. */
export const modeOf = (skin: Skin, mode: Mode): Mode => designOf(skin)?.mode ?? mode

export const isOwnId = (id: unknown): id is string => typeof id === 'string' && /^own-[a-z0-9-]{1,40}$/.test(id)

let own: readonly Skin[] = []
/** Takes over the person's own skins, as they were stored. */
export const keepOwn = (skins: readonly Skin[]) => {
  // One that did not change stays the same object, as its colours are remembered by it.
  own = skins.map(skin => own.find(old => JSON.stringify(old) === JSON.stringify(skin)) ?? skin)
}
/** The skins that come with the mod, then the person's own. */
export const allSkins = (): readonly Skin[] => [...SKINS, ...own]

export const skinOf = (id: string | undefined): Skin => allSkins().find(skin => skin.id === id) ?? SKINS[0]!

/** The skin a person means by `words`: its id, its name or the start of either. */
export function findSkin(words: string): Skin | undefined {
  const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')
  const asked = plain(words)
  if (asked === '') return undefined
  return allSkins().find(skin => plain(skin.name) === asked) ?? allSkins().find(skin => plain(skin.name).startsWith(asked))
}

/** Every colour a drawing uses, for one skin in one mode. All text colours read at 4.5 to 1 or better on `card`. */
export type Paint = Omit<Palette, 'page'> & {
  page: Hex
  /** The solid colour of a kind's icon tile and card edge. */
  tile: Record<Kind, Hex>
  /** Behind code, command output and title bars. */
  sunk: Hex
  /** Every other table row. */
  stripe: Hex
  /** Behind added and removed lines. */
  added: Hex
  removed: Hex
  /** Behind a bar's fill. */
  track: Hex
  onAccent: Hex
  /** The head of a table, and the words on it. */
  head: Hex
  onHead: Hex
  design?: Design
}

const fill = <V,>(of: (kind: Kind) => V) => Object.fromEntries(KINDS.map(kind => [kind, of(kind)])) as Record<Kind, V>

const made = new WeakMap<Skin, Map<string, Paint>>()

export function paintOf(skin: Skin, asked: Mode, tint?: Tint | null): Paint {
  const design = designOf(skin)
  const mode = design?.mode ?? asked
  const paints = made.get(skin) ?? new Map<string, Paint>()
  made.set(skin, paints)
  const key = `${mode} ${tint?.role ?? ''} ${tint?.color ?? ''}`
  const known = paints.get(key)
  if (known) return known
  const base = { ...skin[mode] }
  const bright = { ...(skin.hasBrightTiles ? skin.dark : base) }
  if (tint && isHex(tint.color) && tint.role in base) {
    base[tint.role] = tint.color
    bright[tint.role] = tint.color
  }
  const sunk = design?.sunk ?? mix(base.card, base.page, mode === 'light' ? 0.6 : 0.5)
  const stripe = design?.stripe ?? mix(base.card, base.accent, mode === 'light' ? 0.05 : 0.07)
  const added = mix(base.card, base.good, mode === 'light' ? 0.1 : 0.14)
  const removed = mix(base.card, design?.wrong ?? base.error, mode === 'light' ? 0.09 : 0.14)
  // Where a skin has its own shapes, more of its words stand on the page itself.
  const page = design ? [base.page, ...(design.page ?? []).map(stop => stop.color)] : []
  const grounds = [base.card, sunk, stripe, ...page, ...(design ? [design.cardHead] : [])]
  const onHead = design?.onHead ?? (mode === 'light' ? '#ffffff' : readable(base.text, [base.card], 10))
  // A new accent, kept or being tried, gives the heads its own hue.
  const isRecoloured = tint?.role === 'accent' || (skin.base !== undefined && base.accent !== DESIGNED.find(one => one.id === skin.base)?.light.accent)
  const head = (isRecoloured ? undefined : design?.head ?? skin.head?.[mode]) ?? base.accent
  const kinds = fill(kind => readable(base[kind], grounds, 4.5))
  const paint: Paint = {
    ...base,
    ...kinds,
    accent: readable(base.accent, grounds, 4.5),
    good: readable(base.good, [...grounds, added], 4.5),
    error: readable(base.error, [...grounds, removed], 4.5),
    warning: readable(base.warning, grounds, 4.5),
    quiet: readable(base.quiet, [...grounds, base.page, added, removed], 4.5),
    // Cards hold most words. Sentences also stand on the page, and lines of a change on a wash of green or red.
    text: readable(readable(base.text, [base.card, sunk, ...page], 10), [base.page, added, removed], 7),
    tile: fill(kind => bright[kind]),
    sunk,
    stripe,
    added,
    removed,
    track: mix(base.card, base.border, 0.9),
    onAccent: inkOn(readable(base.accent, grounds, 4.5)),
    head: readable(head, [onHead], 7),
    onHead,
    ...(design ? { design } : {}),
  }
  paints.set(key, paint)
  return paint
}

/**
 * The app's own colours for one skin: both halves, so the app picks the one that fits its light or dark setting. A skin
 * made for one mode gives that half alone.
 */
export function appColors(skin: Skin, tint?: Tint | null) {
  const design = designOf(skin)
  const half = (mode: Mode, push: number): Look => {
    const { page, card, border, text, quiet, accent, error, good, warning, find } = paintOf(skin, mode, tint)
    const firm = (color: Hex) => mix(color, mode === 'light' ? '#000000' : '#ffffff', push)
    return {
      mode, page, card, border, text, quiet: firm(quiet),
      jobs: { accent: firm(accent), danger: firm(error), success: firm(good), warning: firm(warning), pro: firm(find) },
      mine: design?.mine.backgroundColor ?? mix(card, accent, mode === 'light' ? 0.09 : 0.14),
      ...(design ? { onMine: design.mine.color, ...(design.mode === 'light' ? { paleDanger: design.wrong } : {}) } : {}),
    }
  }
  // The app leaves out a whole theme with one colour too faint, so each try is a little firmer than the last.
  for (let step = 0; ; step += 1) {
    const push = step / 25
    const { theme, faint } = design ? themeIn(skin.id, skin.name, half(design.mode, push), design.mode === 'light' ? design.head : design.side) : themeOf(skin.id, skin.name, half('light', push), half('dark', push))
    if (push >= 0.4 || faint.length === 0) return { theme, faint, push }
  }
}

/** What `$.theme.set` takes for these choices, or null when the app keeps its own look. */
export function appTheme(choice: { skin: string; hasColors: boolean; hasMono: boolean; tint: Tint | null }): ThemeSetArgs | null {
  const skin = skinOf(choice.skin)
  const design = designOf(skin)
  const colors = choice.hasColors ? { colors: appColors(skin, choice.tint).theme } : {}
  if (design) {
    const { text, heading } = design.type
    // Its cards are for this mode, so the app's words in them must be too, even where the window is left alone.
    if (!choice.hasColors) return { overrideColorScheme: design.mode }
    return {
      ...colors,
      overrideColorScheme: design.mode,
      ...(design.page ? { backdrop: { gradient: { stops: design.page.map(stop => ({ ...stop })) } } } : {}),
      style: { Text: text, Heading: heading, UserMessage: design.mine },
    } as ThemeSetArgs
  }
  const style = choice.hasMono ? { style: { Text: { fontFamily: ['mono'] as const }, ToolUse: { fontFamily: ['mono'] as const } } } : {}
  return choice.hasColors || choice.hasMono ? { ...colors, ...style } : null
}

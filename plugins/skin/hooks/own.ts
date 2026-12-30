// Skins of the person's own: one colour of a skin changed and kept, or a whole one that Claude made from plain words.
import type { Mode, Tint } from '../types'
import { contrast, isHex, mix } from './color'
import type { Hex } from './color'
import { appColors, designOf, isOwnId, paintOf, SKINS } from './skins'
import type { Palette, Skin } from './skins'

const ROLES = Object.keys(SKINS[0]!.light) as (keyof Palette)[]
/** What a new skin must bring for each mode. The rest is worked out from these where it is not given. */
const NEEDED = ['accent', 'page', 'card', 'text'] as const
export const MOST = 40

const isFields = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
/** A name goes on a button and to the app, so it is one short line of ordinary letters. */
export const cleanName = (value: unknown) => (typeof value === 'string' ? value.replace(/[^\p{L}\p{N} '&-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 28).trim() : '')

function paletteOf(value: unknown): Palette | undefined {
  if (!isFields(value) || !ROLES.every(role => isHex(value[role]))) return undefined
  return Object.fromEntries(ROLES.map(role => [role, (value[role] as string).toLowerCase()])) as Palette
}

/** One stored or shared skin, or undefined where a part of it is missing or odd. */
export function asSkin(value: unknown): Skin | undefined {
  if (!isFields(value) || !isOwnId(value.id)) return undefined
  const [name, light, dark] = [cleanName(value.name), paletteOf(value.light), paletteOf(value.dark)]
  if (name === '' || !light || !dark) return undefined
  const head = isFields(value.head) && isHex(value.head.light) && isHex(value.head.dark) ? { head: { light: value.head.light, dark: value.head.dark } } : {}
  const base = SKINS.find(skin => skin.design && skin.id === value.base)?.id
  return { id: value.id, name, light, dark, ...(base === undefined ? {} : { base }), ...(value.hasBrightTiles === true ? { hasBrightTiles: true as const } : {}), ...head }
}

export const asSkins = (value: unknown): Skin[] => (Array.isArray(value) ? value.map(asSkin).filter(skin => skin !== undefined).slice(0, MOST) : [])

const isNamed = (name: string) => (skin: Skin) => skin.name.toLowerCase() === name.toLowerCase()
export const isTaken = (skins: readonly Skin[], name: string) => [...SKINS, ...skins].some(isNamed(name))

/**
 * The skins with `skin` among them, or null where there is no room for one more. One of the same name is changed where
 * it stands and keeps its id, since a folder or another chat may know it by that.
 */
export function withSkin(skins: readonly Skin[], skin: Skin): Skin[] | null {
  const at = skins.findIndex(isNamed(skin.name))
  if (at !== -1) return skins.map((one, place) => (place === at ? { ...skin, id: one.id } : one))
  return skins.length < MOST ? [...skins, skin] : null
}

/** A skin that came with a folder, taken in among the person's own. It never takes the place of one of theirs. */
export function takenIn(skins: readonly Skin[], skin: Skin): Skin[] | null {
  if (skins.some(one => one.id === skin.id)) return [...skins]
  let name = skin.name
  for (let count = 2; isTaken(skins, name); count += 1) name = `${skin.name.slice(0, 24).trim()} ${count}`
  return withSkin(skins, { ...skin, name })
}

/** A skin with its one changed colour built in. A new accent gives the heads of tables its own hue. */
export function tinted(skin: Skin, tint: Tint, id: string, name: string): Skin {
  const color = tint.color as Hex
  const { head, design, ...rest } = skin
  return { ...rest, ...(design ? { base: skin.id } : {}), ...(head && tint.role !== 'accent' ? { head } : {}), id, name, light: { ...skin.light, [tint.role]: color }, dark: { ...skin.dark, [tint.role]: color } }
}

export const SKIN_TOOL = {
  name: 'make_skin',
  title: 'Make a skin',
  description:
    'Makes a skin (a colour theme) for this app from what the person asked for, puts it on at once and keeps it. Give a short name and, for both light and dark, ' +
    'at least accent, page, card and text as #rrggbb. The page is softly tinted, the card a little lighter than the page, text strong on both; the accent and the kinds must read on the card. ' +
    'The seven kinds (run, read, change, find, web, service, rest) mark sorts of tool calls (commands, file reads, edits, searches, web, connectors, the rest) and should be easy to tell apart. The same name again replaces that skin.',
  searchHint: 'skin theme colours colors restyle look appearance dark light palette',
  whenToUse: 'The person asks in plain words for a new look, skin, theme or colours for this app, or a change to one made before.',
  inputSchema: {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'Two or three words of your own; not the name of a known theme.' },
      ...Object.fromEntries((['light', 'dark'] as const).map(mode => [mode, {
        type: 'object',
        properties: Object.fromEntries(ROLES.map(role => [role, { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }])),
        required: [...NEEDED],
      }])),
    },
    required: ['name', 'light', 'dark'],
  },
}

/** What in a skin can't be read, even with its words made as strong as they go. The app drops a whole theme, silently, for one faint colour. */
export function faults(skin: Skin): string[] {
  const only = designOf(skin)?.mode
  const dim = (['light', 'dark'] as const).filter(mode => only === undefined || only === mode).filter(mode => {
    const { text, card, page } = paintOf(skin, mode)
    return contrast(text, card) < 9.9 || contrast(text, page) < 6.9
  })
  return [...dim.map(mode => `In ${mode}, no words stand out enough on the card and the page`), ...appColors(skin).faint.map(one => `The app would refuse ${one}`)]
}

/** The skin a request asks for, or what is wrong with it, in words Claude can act on. */
export function builtFrom(input: Record<string, unknown>, id: string): { skin: Skin } | { wrong: string } {
  const name = cleanName(input.name)
  if (name === '') return { wrong: 'The skin needs a name.' }
  if (SKINS.some(skin => skin.name.toLowerCase() === name.toLowerCase())) return { wrong: `"${name}" comes with the mod. Choose another name.` }
  const half = (mode: Mode): Palette | string => {
    const given = isFields(input[mode]) ? input[mode] : {}
    const missing = NEEDED.filter(role => !isHex(given[role]))
    if (missing.length > 0) return `${mode} needs ${missing.join(', ')} as #rrggbb.`
    const [page, card, text] = [given.page, given.card, given.text] as Hex[] as [Hex, Hex, Hex]
    const usual = { ...SKINS[0]![mode], quiet: mix(card, text, 0.68), border: mix(card, text, mode === 'light' ? 0.16 : 0.18) }
    const palette = Object.fromEntries(ROLES.map(role => [role, isHex(given[role]) ? (given[role] as string).toLowerCase() : usual[role]])) as Palette
    const isRight = mode === 'light' ? contrast(page, '#000000') > 12 : contrast(page, '#ffffff') > 10
    if (!isRight) return `The ${mode} page ${page} is too ${mode === 'light' ? 'dark' : 'light'} to read on. Move it closer to ${mode === 'light' ? 'white' : 'black'}.`
    if (contrast(card, page) > 1.6) return `The ${mode} card ${card} stands too far from the page ${page}. Bring them closer.`
    return palette
  }
  const [light, dark] = [half('light'), half('dark')]
  const wrong = [light, dark].filter(one => typeof one === 'string')
  if (typeof light === 'string' || typeof dark === 'string') return { wrong: wrong.join(' ') }
  const skin: Skin = { id, name, light, dark }
  const wrongs = faults(skin)
  if (wrongs.length > 0) return { wrong: `${wrongs.slice(0, 3).join('; ')}. Take a lighter page and card in light, or darker ones in dark.` }
  return { skin }
}

/** The words for the file that shares a folder's skin: its name for one that comes with the mod, all of it for one's own. */
export const sharedText = (skin: Skin) => `${JSON.stringify(SKINS.includes(skin) ? { skin: skin.id } : { skin }, null, 2)}\n`

/** What such a file says. It came with the folder, perhaps from someone else, so only a name and colours that can be read are taken from it. */
export function sharedIn(text: string): Skin | undefined {
  try {
    const { skin } = JSON.parse(text) as { skin?: unknown }
    const one = SKINS.find(known => known.id === skin) ?? asSkin(skin)
    return one && faults(one).length === 0 ? one : undefined
  } catch {
    return undefined
  }
}


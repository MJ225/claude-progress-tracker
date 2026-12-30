// The app's own colours for a skin. The app names its colours by strength: `gray-0` to `gray-900` for the page and
// its words, and `role-<job>-<strength>` for blue, red, green, amber and purple. The higher the number, the darker.
import type { ThemeSetArgs } from 'claude-code'

import { contrast, mix, shade } from './color'
import type { Hex } from './color'

export type Tokens = Record<string, Hex>

/** What one half of a skin hands over: its page, its cards, its words and a colour for each job. */
export type Look = {
  mode: 'light' | 'dark'
  page: Hex
  card: Hex
  border: Hex
  text: Hex
  quiet: Hex
  jobs: Record<Job, Hex>
  /** Behind a message of the person's, and the words on it where those are not the usual ones. */
  mine: Hex
  onMine?: Hex
  /** What pale washes of red are made from, where that isn't the red itself. */
  paleDanger?: Hex
}

const JOBS = ['accent', 'danger', 'success', 'warning', 'pro'] as const
type Job = (typeof JOBS)[number]

const GRAYS = [
  0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700, 750,
  800, 810, 820, 830, 840, 850, 860, 870, 880, 890, 900,
]

const STRENGTHS: Record<Job, readonly number[]> = {
  accent: [50, 100, 250, 300, 400, 450, 600, 700, 800, 850],
  danger: [100, 250, 300, 400, 450, 600, 700, 800],
  success: [100, 250, 400, 450, 600, 700, 800],
  warning: [100, 200, 250, 300, 600, 700, 800],
  pro: [100, 250, 300, 400, 450, 600, 700, 800],
}

/** The four layers of the app, back to front, and where its words sit, as strengths of grey. */
const PLACES = {
  light: { layers: [20, 10, 0, 0], text: 900, quiet: [400, 600] },
  dark: { layers: [900, 850, 830, 800], text: 50, quiet: [200, 400] },
} as const

/** The layer between the page and a card, a little nearer the card. */
const between = (look: Look) => mix(look.page, look.card, 0.6)

/** The front layer. A dark one is lifted off its card, or menus would melt into it. */
const front = (look: Look) => (look.mode === 'light' ? look.card : mix(look.card, look.border, 0.4))

/** The greys a skin names itself. Every other grey is somewhere on the way from one of these to the next. */
function fixed(look: Look): [number, Hex][] {
  return look.mode === 'light'
    ? [[0, look.card], [10, between(look)], [20, look.page], [400, look.quiet], [600, look.quiet], [900, look.text]]
    : [
        [0, mix(look.text, '#ffffff', 0.8)], [50, look.text], [200, look.quiet], [400, look.quiet],
        [800, front(look)], [830, look.card], [850, between(look)], [900, look.page],
      ]
}

function grays(look: Look): Tokens {
  const marks = fixed(look)
  const at = (strength: number): Hex => {
    const next = marks.findIndex(([mark]) => mark >= strength)
    const [to, end] = marks[next]!
    if (to === strength) return end
    const [from, start] = marks[next - 1]!
    return mix(start, end, (strength - from) / (to - from))
  }
  return Object.fromEntries(GRAYS.map(strength => [`gray-${strength}`, at(strength)]))
}

/** How deep a solid button is. Amber stays pale, as in the app: a deep amber is brown. */
const BUTTON: Record<Job, Record<Look['mode'], number>> = {
  accent: { light: 450, dark: 450 }, danger: { light: 500, dark: 450 }, success: { light: 450, dark: 450 },
  warning: { light: 200, dark: 200 }, pro: { light: 490, dark: 490 },
}

/** One job's colours: the same hue from pale to deep, and a solid button of it with words that read on it. */
function job(name: Job, look: Look): Tokens {
  const own = look.jobs[name]
  const ramp = Object.fromEntries(STRENGTHS[name].map(strength => [`role-${name}-${strength}`, shade(name === 'danger' && strength < 400 ? (look.paleDanger ?? own) : own, strength)]))
  const button = shade(own, BUTTON[name][look.mode])
  const white = look.mode === 'light' ? look.card : '#ffffff'
  const ink = name === 'warning' ? (look.mode === 'light' ? look.text : look.page) : contrast(white, button) >= 4.5 ? white : '#000000'
  return {
    ...ramp,
    [`role-${name}-fill`]: button,
    [`role-${name}-fill-hover`]: shade(own, BUTTON[name][look.mode] + (name === 'warning' ? 100 : 45)),
    [`role-${name}-on`]: ink,
  }
}

/** `night` is the page of the dark half: the app's small hints are dark in both. */
function half(look: Look, night: Hex): Tokens {
  return {
    ...grays(look),
    ...Object.assign({}, ...JOBS.map(name => job(name, look))),
    'role-tooltip-bg': night, 'role-tooltip-fg': '#ffffff',
    'fill-git-added': look.mode === 'light' ? mix(look.jobs.success, '#000000', 0.2) : look.jobs.success,
    'text-git-added': look.jobs.success, 'text-git-removed': look.jobs.danger,
    'bg-user-message': look.mine, 'text-user-message': look.onMine ?? look.text,
  }
}

/**
 * The pairs that must read. The app leaves out a whole theme when words in it fall under 3 to 1, so that is the floor on
 * a wash of colour or a pressed button. On the plain layers, where nearly all words stand, it is 4.5 to 1.
 * One line for each pair that falls short.
 */
export function tooFaint(tokens: Tokens, mode: Look['mode']): string[] {
  const { layers, text, quiet } = PLACES[mode]
  const isLight = mode === 'light'
  const faint: string[] = []
  const check = (name: string, ground: Hex, least: number) => {
    const ratio = contrast(tokens[name]!, ground)
    if (ratio < least) faint.push(`${mode}: ${name} on ${ground} is ${ratio.toFixed(2)}, needs ${least}`)
  }
  // What the app lays over a layer behind a button or a box to type in: a little of its strongest grey.
  const veil = tokens[`gray-${isLight ? 900 : 0}`]!
  for (const layer of layers) {
    const ground = tokens[`gray-${layer}`]!
    for (const strength of [text, ...quiet]) {
      check(`gray-${strength}`, ground, 4.5)
      check(`gray-${strength}`, mix(ground, veil, 0.15), 3)
    }
    for (const name of JOBS) {
      const words = `role-${name}-${isLight ? 600 : name === 'danger' || name === 'success' ? 250 : 300}`
      check(words, ground, 4.5)
      check(words, mix(ground, tokens[`role-${name}-${name === 'warning' ? 200 : 450}`]!, 0.2), 3)
    }
    if (!isLight) check('role-warning-100', ground, 4.5)
    // A line someone is writing a note on.
    check(`gray-${text}`, mix(ground, tokens['role-warning-fill']!, 0.45), 3)
  }
  for (const name of JOBS) {
    check(`role-${name}-on`, tokens[`role-${name}-fill`]!, 4.5)
    check(`role-${name}-on`, tokens[`role-${name}-fill-hover`]!, 3)
  }
  check('text-user-message', tokens['bg-user-message']!, 4.5)
  return faint
}

/** What `$.theme.set` takes as `colors`, and the pairs in it that don't read. */
export function themeOf(id: string, label: string, light: Look, dark: Look) {
  const inputs = { light: half(light, dark.page), dark: half(dark, dark.page) }
  const colors = { v: 1, id, label, inputs } as NonNullable<ThemeSetArgs['colors']>
  return { theme: colors, faint: [...tooFaint(inputs.light, 'light'), ...tooFaint(inputs.dark, 'dark')] }
}

/** The same for a skin that is made for one mode alone. `hint` is behind the app's small hints. */
export function themeIn(id: string, label: string, look: Look, hint: Hex) {
  const inputs = { [look.mode]: half(look, hint) }
  return { theme: { v: 1, id, label, inputs } as NonNullable<ThemeSetArgs['colors']>, faint: tooFaint(inputs[look.mode]!, look.mode) }
}

import { describe, expect, test } from 'claude-code/testing'

import { contrast, shade } from '../hooks/color'
import { asSkin, tinted } from '../hooks/own'
import { appColors, designOf, KINDS, paintOf, SKINS } from '../hooks/skins'
import { tooFaint } from '../hooks/theme'
import type { Skin } from '../hooks/skins'
import type { Tokens } from '../hooks/theme'

const MODES = ['light', 'dark'] as const
/** Five of the skins are for one mode alone. */
const modesOf = (skin: Skin) => MODES.filter(mode => (designOf(skin)?.mode ?? mode) === mode)
const BOTH = SKINS.filter(skin => !designOf(skin))

describe('the skins', () => {
  test('are these seven, in this order', () => {
    expect(SKINS.map(skin => skin.name)).toEqual(['Daybreak', 'Tokyo Bright', 'Sea Chart', 'High Tide', 'Greenhouse', 'Kingfisher', 'Lanternfish'])
  })

  for (const skin of SKINS)
    for (const mode of modesOf(skin)) {
      test(`${skin.name} ${mode}: every colour reads on its card`, () => {
        const paint = paintOf(skin, mode)
        for (const ground of [paint.card, paint.sunk]) {
          expect(contrast(paint.text, ground)).toBeGreaterThanOrEqual(10)
          for (const role of [...KINDS, 'accent', 'good', 'error', 'warning', 'quiet'] as const)
            expect(contrast(paint[role], ground)).toBeGreaterThanOrEqual(4.5)
        }
        expect(contrast(paint.good, paint.added)).toBeGreaterThanOrEqual(4.5)
        expect(contrast(paint.error, paint.removed)).toBeGreaterThanOrEqual(4.5)
        expect(contrast(paint.onAccent, paint.accent)).toBeGreaterThanOrEqual(4.5)
      })
    }

  const tints = [null, { role: 'accent', color: '#00aa55' }, { role: 'accent', color: '#ffee00' }, { role: 'accent', color: '#050505' }] as const
  for (const skin of SKINS)
    for (const tint of tints) {
      test(`${skin.name} in the app${tint ? ` with ${tint.color}` : ''}: every word reads, so the app takes the whole set`, () => {
        const { theme, faint, push } = appColors(skin, tint)
        expect(faint).toEqual([])
        expect(push).toBe(0)
        const inputs = theme.inputs as Record<'light' | 'dark', Record<string, string>>
        expect(Object.keys(inputs).sort()).toEqual([...modesOf(skin)].sort())
        for (const mode of modesOf(skin)) {
          expect(Object.keys(inputs[mode]).length).toBeGreaterThan(80)
          for (const [name, value] of Object.entries(inputs[mode])) expect(`${name} ${/^#[0-9a-f]{6}$/.test(value)}`).toBe(`${name} true`)
        }
      })
    }

  test('the head of a table: the deep colour of each skin, and words on it at 7 to 1 or better, whatever the accent', () => {
    const heads = BOTH.map(skin => MODES.map(mode => paintOf(skin, mode).head))
    expect(heads).toEqual([['#2a3470', '#2b3763'], ['#1f4480', '#2c4170']])
    for (const skin of SKINS)
      for (const mode of modesOf(skin)) {
        if (!designOf(skin)) expect(paintOf(skin, mode).onHead).toBe(mode === 'light' ? '#ffffff' : paintOf(skin, mode).text)
        for (const tint of tints) {
          const { head, onHead } = paintOf(skin, mode, tint)
          expect(contrast(onHead, head)).toBeGreaterThanOrEqual(7)
        }
      }
  })

  test('a skin kept with another colour keeps its table heads, unless that colour is the accent', () => {
    const kept = (role: 'read' | 'accent') => asSkin(JSON.parse(JSON.stringify(tinted(SKINS[0]!, { role, color: '#0a7f5a' }, 'own-a', 'Mine'))))!
    expect(paintOf(kept('read'), 'light').head).toBe('#2a3470')
    expect(paintOf(kept('accent'), 'light').head).toBe(paintOf(SKINS[0]!, 'light', { role: 'accent', color: '#0a7f5a' }).head)
    expect(paintOf(kept('accent'), 'light').head).not.toBe('#2a3470')
  })

  test('the app gets the exact page, card and words of each skin', () => {
    for (const skin of SKINS) {
      const inputs = appColors(skin).theme.inputs as Record<'light' | 'dark', Record<string, string>>
      const [day, night] = [paintOf(skin, 'light'), paintOf(skin, 'dark')]
      if (inputs.light) expect([inputs.light['gray-20'], inputs.light['gray-0'], inputs.light['gray-900'], inputs.light['gray-600']]).toEqual([day.page, day.card, day.text, day.quiet])
      if (inputs.dark) expect([inputs.dark['gray-900'], inputs.dark['gray-830'], inputs.dark['gray-50'], inputs.dark['gray-200']]).toEqual([night.page, night.card, night.text, night.quiet])
    }
  })

  test('a set with one faint word is caught', () => {
    const inputs = appColors(SKINS[0]!).theme.inputs as Record<'light' | 'dark', Tokens>
    expect(tooFaint(inputs.light, 'light')).toEqual([])
    expect(tooFaint({ ...inputs.light, 'gray-600': '#aab0c4' }, 'light').length).toBeGreaterThan(0)
    expect(tooFaint({ ...inputs.dark, 'role-accent-300': '#33405f' }, 'dark').length).toBeGreaterThan(0)
  })

  test('a shade keeps its hue, and a higher number is darker', () => {
    for (const color of ['#3943eb', '#be001d', '#00702f', '#985400', '#b5e1b3'] as const) {
      const shades = [50, 100, 250, 450, 600, 800].map(strength => shade(color, strength))
      const onWhite = shades.map(value => contrast(value, '#ffffff'))
      expect([...onWhite].sort((a, b) => a - b)).toEqual(onWhite)
    }
    expect(shade('#808080', 0)).toBe('#ffffff')
    expect(shade('#3943eb', 450).slice(5) > shade('#3943eb', 450).slice(1, 3)).toBe(true)
  })

  test('contrast, against figures worked out by hand from the WCAG formula', () => {
    const near = (one: string, other: string) => Number(contrast(one, other).toFixed(2))
    expect([near('#ff0000', '#ffffff'), near('#00ff00', '#ffffff'), near('#0000ff', '#ffffff'), near('#777777', '#ffffff'), near('#000000', '#ffffff')]).toEqual([4, 1.37, 8.59, 4.48, 21])
  })

  // Every colour the app gets comes from these, so none may shift unnoticed.
  const SHADES = [
    ['#3943eb', ['#dddefc', '#989ef5', '#646cef', '#2833e9', '#0b1172']],
    ['#be001d', ['#ffd7dd', '#ff7c90', '#ef1f3e', '#ab001a', '#4f000c']],
    ['#00702f', ['#bcebd0', '#30bc6b', '#008e3c', '#006129', '#002a11']],
    ['#985400', ['#ffdbad', '#f78900', '#b86600', '#7e4500', '#351e00']],
    ['#b5e1b3', ['#d2e6d1', '#79b376', '#3b8b37', '#285f25', '#112910']],
    ['#fffafa', ['#e5dfdf', '#b3a1a1', '#907474', '#654e4e', '#2a2121']],
    ['#808080', ['#e1e1e1', '#a5a5a5', '#7b7b7b', '#535353', '#232323']],
  ] as const
  test('strengths 100, 300, 450, 600 and 800 of a colour', () => {
    for (const [color, shades] of SHADES) expect([100, 300, 450, 600, 800].map(strength => shade(color, strength))).toEqual([...shades])
  })

  test('the app gets every name it knows, each with the colour of its own job', () => {
    const steps = (job: string, list: number[]) => [...list.map(strength => `role-${job}-${strength}`), `role-${job}-fill`, `role-${job}-fill-hover`, `role-${job}-on`]
    const GRAY = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700, 750, 800, 810, 820, 830, 840, 850, 860, 870, 880, 890, 900]
    const names = [
      ...GRAY.map(strength => `gray-${strength}`), ...steps('accent', [50, 100, 250, 300, 400, 450, 600, 700, 800, 850]), ...steps('danger', [100, 250, 300, 400, 450, 600, 700, 800]),
      ...steps('success', [100, 250, 400, 450, 600, 700, 800]), ...steps('warning', [100, 200, 250, 300, 600, 700, 800]), ...steps('pro', [100, 250, 300, 400, 450, 600, 700, 800]),
      'role-tooltip-bg', 'role-tooltip-fg', 'fill-git-added', 'text-git-added', 'text-git-removed', 'bg-user-message', 'text-user-message',
    ]
    for (const skin of SKINS)
      for (const mode of modesOf(skin)) {
        const inputs = (appColors(skin).theme.inputs as Record<string, Tokens>)[mode]!
        const paint = paintOf(skin, mode)
        expect(Object.keys(inputs).sort()).toEqual([...names].sort())
        for (const [job, own] of [['accent', paint.accent], ['danger', paint.error], ['success', paint.good], ['warning', paint.warning], ['pro', paint.find]] as const)
          for (const strength of job === 'danger' && designOf(skin) ? [600, 800] : [100, 600, 800]) expect(`${job} ${inputs[`role-${job}-${strength}`]}`).toBe(`${job} ${shade(own, strength)}`)
        expect([inputs['role-tooltip-bg'], inputs['text-git-added'], inputs['text-git-removed']]).toEqual([designOf(skin) ? (mode === 'light' ? paint.head : designOf(skin)!.side) : paintOf(skin, 'dark').page, paint.good, paint.error])
        // From white to black without a step back.
        const greys = GRAY.map(strength => contrast(inputs[`gray-${strength}`]!, '#000000'))
        expect(greys.every((value, at) => at === 0 || value <= greys[at - 1]!)).toBe(true)
        expect(new Set(GRAY.map(strength => inputs[`gray-${strength}`])).size).toBeGreaterThan(24)
      }
  })

  test('each kind of pair that must read is looked at', () => {
    const { light, dark } = appColors(SKINS[0]!).theme.inputs as Record<'light' | 'dark', Tokens>
    const caught = (mode: 'light' | 'dark', change: Tokens) => tooFaint({ ...(mode === 'light' ? light : dark), ...change }, mode).length
    expect(caught('light', { 'role-danger-on': light['role-danger-fill']! })).toBe(2)
    expect(caught('light', { 'role-pro-fill-hover': light['role-pro-on']! })).toBe(1)
    expect(caught('light', { 'text-user-message': light['bg-user-message']! })).toBe(1)
    expect(caught('dark', { 'role-warning-100': dark['gray-800']! })).toBe(4)
    // Only the front layer of the four is bad here.
    expect(caught('dark', { 'gray-800': '#8a8a8a' })).toBeGreaterThan(0)
    // Words on a line someone writes a note on.
    expect(caught('dark', { 'role-warning-fill': '#ffffff', 'role-warning-on': '#000000', 'role-warning-fill-hover': '#ffffff' })).toBeGreaterThan(0)
  })

  test('a colour that is all but white or black does not turn the buttons bright', () => {
    for (const color of ['#fffafa', '#f8faff', '#000001', '#0a0a0c'] as const) {
      const [r, g, b] = [1, 3, 5].map(at => parseInt(shade(color, 450).slice(at, at + 2), 16)) as [number, number, number]
      expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(40)
    }
  })

  test('colours too faint to use are made firmer, a step at a time and no more than ten', () => {
    const weak = { ...SKINS[0]!, id: 'weak', light: { ...SKINS[0]!.light, page: '#7a7a7a', card: '#808080' } } as (typeof SKINS)[number]
    const { faint, push } = appColors(weak)
    expect(faint.length).toBeGreaterThan(0)
    expect(push).toBe(0.4)
  })
})

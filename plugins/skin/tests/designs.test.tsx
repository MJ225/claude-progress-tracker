import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { contrast } from '../hooks/color'
import { passagesOf } from '../hooks/inked'
import { asSkin, tinted } from '../hooks/own'
import { asPrefs } from '../hooks/prefs'
import { appTheme, designOf, paintOf, SKINS } from '../hooks/skins'
import { amountsOf, columnsOf, extrasOf, moodOf } from '../hooks/table'
import { band, begin, message, mountOf, pane, partsOf, row, USAGE, wordsOf, world } from './world'
import type { Part } from './world'

const OWN = SKINS.filter(skin => skin.design)
const drawn = async ($: Engine, what: never) => {
  const ui = await $.ui.mount(what)
  const tree = JSON.parse(JSON.stringify(await ui.drawn())) as Part
  await ui.unmount()
  return tree
}
const TABLE = `| Product | Orders | Failed | Price | Revenue | Change |
| --- | --- | --- | --- | --- | --- |
| Dress | 412 | 0 | $59 | $24,300 | +18% |
| Shirt | 380 | 3 | $40 | $15,200 | −7% |
| Coat | 96 | 1 | $145 | $13,900 | 0% |`
const SMALL = '| Product | Share |\n| --- | --- |\n| Dress | 42% |\n| Shirt | 26% |\n| Coat | 24% |'
const PIE = '```mermaid\npie\n"Dress" : 42\n"Shirt" : 26\n"Coat" : 24\n```'
const LINES = '```mermaid\nxychart-beta\nx-axis [Aug, Sep, Oct]\nline "Visits" [240, 310, 380]\nline "Orders" [120, 150, 210]\n```'
const REPLY = [TABLE, PIE, SMALL, LINES, 'Next:\n\n- Restock `dress` today\n- Ask the shop', '> [!WARNING]\n> Nine are left.', '> [!CAUTION]\n> It is gone for good.', '- [x] Checked\n- [ ] Sent', '```diff\n-a = 1\n+a = 2\n```'].join('\n\n')
const COST = mountOf('CommandOutput', { command: 'cost', text: 'Total cost: $0.55\nTime with Claude: 6m 20s\nLines changed: 214 added, 38 removed', isErrored: false }, 'cost')
const ALL = [
  row('Read', { file_path: '/shop/a.csv' }, '1\ta', { tool_use_id: 'one' }), row('Bash', { command: 'npm test' }, undefined, { tool_use_id: 'two', isRunning: true }),
  row('Bash', { command: 'npm test' }, 'Exit code 1\nbad', { tool_use_id: 'three', isErrored: true }),
  row('Edit', { file_path: '/shop/a.ts', old_string: 'a = 1', new_string: 'a = 2' }, 'The file /shop/a.ts has been updated.', { tool_use_id: 'four' }),
  message(REPLY, 'reply'), COST, band(), pane(),
]

/** Red with more blue than green in it, which is what pink is. */
const isPink = (color: string) => {
  const [r, g, b] = [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16)) as [number, number, number]
  return r >= b && b - g > 12
}
/** Each piece of text with a colour, and what it stands on. */
function textsOf(tree: unknown, ground: readonly string[]): { color: string; ground: readonly string[]; words: string }[] {
  if (Array.isArray(tree)) return tree.flatMap(one => textsOf(one, ground))
  if (typeof tree !== 'object' || tree === null) return []
  const { type, props = {}, children } = tree as Part
  const now = typeof props.backgroundColor === 'string' && props.backgroundColor.startsWith('#') ? [props.backgroundColor] : ground
  const own = type === 'Text' && typeof props.color === 'string' && props.color.startsWith('#') ? [{ color: props.color, ground: now, words: wordsOf(tree) }] : []
  return [...own, ...textsOf(children ?? [], now)]
}

describe('the skins with shapes of their own', () => {
  for (const skin of OWN) {
    const design = designOf(skin)!
    const paint = paintOf(skin, design.mode)
    const pages = [paint.page, ...(design.page ?? []).map(stop => stop.color)]

    test(`${skin.name}: main words read at 10 to 1, all others at 4.5 to 1, on all they stand on`, () => {
      for (const ground of [...pages, paint.card, paint.sunk, paint.stripe]) {
        expect(contrast(paint.text, ground)).toBeGreaterThanOrEqual(10)
        for (const color of [paint.quiet, paint.accent, paint.good, paint.error, paint.warning, design.code]) expect(`${color} on ${ground}: ${contrast(color, ground) >= 4.5}`).toBe(`${color} on ${ground}: true`)
      }
      expect(contrast(paint.text, design.cardHead)).toBeGreaterThanOrEqual(7)
      expect(contrast(paint.quiet, design.cardHead)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(paint.text, design.warning.ground)).toBeGreaterThanOrEqual(7)
      for (const { fill, ink } of design.tiles) expect(contrast(ink, fill)).toBeGreaterThanOrEqual(4.5)
      const { color, backgroundColor, fill } = design.mine as { color: string; backgroundColor: string; fill?: { gradient: { stops: string[] } } }
      for (const ground of [backgroundColor, ...(fill?.gradient.stops ?? [])]) expect(contrast(color, ground)).toBeGreaterThanOrEqual(4.5)
      if (design.type.heading.color) for (const ground of pages) expect(contrast(design.type.heading.color as string, ground)).toBeGreaterThanOrEqual(7)
    })

    test(`${skin.name}: in all that is drawn every word reads, and nothing is pink`, async ($, on) => {
      const app = world(on, { prefs: { skin: skin.id } })
      app.usage = USAGE
      await begin($, app)
      for (const what of ALL) {
        const tree = await drawn($, what as never)
        expect(tree.type).not.toBe('engine')
        for (const { color, ground, words } of textsOf(tree, pages))
          for (const one of ground) expect(`${words}: ${color} on ${one}: ${contrast(color, one) >= 4.5}`).toBe(`${words}: ${color} on ${one}: true`)
        if (what === ALL.at(-1)) continue
        for (const [color] of JSON.stringify(tree).matchAll(/#[0-9a-f]{6}\b/g)) expect(`${color} ${isPink(color)}`).toBe(`${color} false`)
      }
      // Its mode is its own, whatever the app is set to.
      app.app = design.mode === 'light' ? 'dark' : 'light'
      await app.clock.advance(30_000)
      expect(JSON.stringify(await drawn($, message(TABLE, 'late') as never))).toContain(paint.head)
    })

    test(`${skin.name}: the app is told its mode, its type, its page and how messages look`, () => {
      const theme = appTheme({ skin: skin.id, hasColors: true, hasMono: true, tint: null }) as Record<string, any>
      expect(theme.overrideColorScheme).toBe(design.mode)
      expect(Object.keys(theme.colors.inputs)).toEqual([design.mode])
      expect(theme.style.Text.fontFamily).toEqual([skin.id === 'greenhouse' ? 'serif' : 'sans'])
      expect(theme.style.UserMessage).toEqual(design.mine)
      expect(theme.backdrop?.gradient.stops.length).toBe(design.mode === 'dark' ? 3 : undefined)
      // Over a page of several colours the app drops coloured words.
      if (theme.backdrop) expect([theme.style.Text.color, theme.style.Heading.color]).toEqual([undefined, undefined])
      const plain = appTheme({ skin: skin.id, hasColors: false, hasMono: true, tint: null }) as Record<string, any>
      expect(plain).toEqual({ overrideColorScheme: design.mode })
    })

    test(`${skin.name}: charts take its colours in the order of the data`, async ($, on) => {
      const app = world(on, { prefs: { skin: skin.id } })
      await begin($, app)
      const tree = await drawn($, message(PIE + '\n\n' + SMALL, 'pie') as never)
      const pie = partsOf(tree).map(part => String(part.props.source ?? '')).find(source => source.length > 1500)!
      for (const color of design.series.slice(0, 3)) expect(pie).toContain(color)
      // The table beside it has a dot of the same colour by each name.
      const beads = partsOf(tree).map(part => String(part.props.source ?? '')).filter(source => source.length < 300 && source.includes('<circle')).map(source => /fill="(#\w{6})"/.exec(source)?.[1])
      expect(beads).toEqual(design.series.slice(0, 3))
    })
  }

  for (const percent of [60, 80, 95]) test(`meters at ${percent}%: a colour each, amber for a week that runs short, red for a full one`, async ($, on) => {
    const design = designOf(OWN[0]!)!
    const app = world(on, { prefs: { skin: OWN[0]!.id } })
    app.usage = ({ context: { percent, windowTokens: 200_000, usedTokens: percent * 2000 }, rateLimits: [{ kind: 'five_hour', percentUsed: percent }, { kind: 'seven_day', percentUsed: percent }] }) as never
    await begin($, app)
    const text = JSON.stringify(await drawn($, band() as never))
    const found = [...design.meters, design.amber].map(color => text.includes(color))
    expect(found).toEqual(percent === 60 ? [true, true, true, false] : percent === 80 ? [true, true, false, true] : [false, false, false, false])
  })

  test('an app that knows neither the type nor the page of a skin still gets its colours', async ($, on) => {
    const app = world(on, { prefs: { skin: 'lanternfish' } })
    app.refusesStyle = true
    await begin($, app)
    expect(app.themes).toHaveLength(1)
    expect(Object.keys(app.themes[0]!).sort()).toEqual(['backdrop', 'colors', 'overrideColorScheme'])
    app.refusesBackdrop = true
    await $.command.run({ command: 'skin', args: 'High Tide' } as never)
    expect(Object.keys(app.themes.at(-1)!)).toEqual(['colors'])
  })

  test('with the window left alone the app takes the mode by itself', async ($, on) => {
    const app = world(on, { prefs: { skin: 'high-tide', hasColors: false } })
    await begin($, app)
    expect(app.themes).toEqual([{ overrideColorScheme: 'dark' }])
  })

  test('recoloured and kept, a skin keeps its shapes', () => {
    const kept = asSkin(JSON.parse(JSON.stringify(tinted(OWN[1]!, { role: 'accent', color: '#ffb000' }, 'own-a', 'Mine'))))!
    expect(kept.base).toBe(OWN[1]!.id)
    expect(designOf(kept)).toBe(designOf(OWN[1]!))
    expect(paintOf(kept, 'light').accent).toBe('#ffb000')
    expect(paintOf(kept, 'dark').head).toBe(paintOf(OWN[1]!, 'dark', { role: 'accent', color: '#ffb000' }).head)
    expect(paintOf(tinted(OWN[1]!, { role: 'run', color: '#ffb000' }, 'own-c', 'Run'), 'dark').head).toBe(designOf(OWN[1]!)!.head)
    expect(asSkin({ ...kept, base: 'daybreak' })!.base).toBeUndefined()
    expect(asSkin({ ...kept, base: 7 })!.base).toBeUndefined()
  })
})

describe('what is saved', () => {
  test('settings from before these skins read as they were', async ($, on) => {
    const saved = { skin: 'tokyo-bright', hasColors: true, hasMono: false, isCalm: true, hasStrip: true, startsHidden: false, tint: null }
    expect(asPrefs(saved)).toMatchObject(saved)
    const mine = JSON.parse(JSON.stringify(tinted(SKINS[0]!, { role: 'run', color: '#0a7f5a' }, 'own-b', 'Mine')))
    expect(asSkin(mine)).toEqual(mine)
    expect('base' in mine).toBe(false)
    const app = world(on, { prefs: saved })
    await begin($, app)
    expect(JSON.stringify(await drawn($, message(TABLE, 'old') as never))).toContain(paintOf(SKINS[1]!, 'light').head)
    expect(app.themes[0]).not.toHaveProperty('overrideColorScheme')
  })
})

describe('lists with coloured points', () => {
  const linesOf = (text: string) => passagesOf(text, true).flatMap(one => (one.kind === 'list' ? one.lines.map(line => `${line.deep} ${line.text}`) : [one.kind]))
  test('one that is being written stays drawn, and a tab sets a point in', () => {
    expect(linesOf('- a\n- b\n- ')).toEqual(['0 a', '0 b'])
    expect(linesOf('- a\n\t- b\n  - c')).toEqual(['0 a', '1 b', '1 c'])
  })
})

describe('numbers in a table', () => {
  const table = (head: string[], ...rows: string[][]) => ({ kind: 'table', head, align: head.map(() => null), rows, source: '' }) as never
  test('amounts are told from years, ranks, ids and mixed cells', () => {
    const of = (title: string, ...cells: string[]) => amountsOf(table(['Name', title], ...cells.map(cell => ['x', cell])), 1)
    expect(of('Sales', '1,200', '~3.5k', '', '40')).toEqual([1200, 3500, undefined, 40])
    expect(of('Cost', '$5', '$1.5M')).toEqual([5, 1_500_000])
    for (const [title, ...cells] of [['Year', '2024', '2025'], ['Founded', '1999', '2004'], ['Rank', '1', '2'], ['ID', '17', '20'], ['Size', '5 MB', '3 GB'], ['Change', '+4%', '−2%'], ['Sales', '5', 'none yet'], ['Sales', '5', '5'], ['When', '1.2.3', '1.2.4'], ['User ID', '10023', '10044'], ['Position', '4', '9'], ['Sold', '1.200', '950']] as [string, ...string[]][])
      expect(`${title} ${of(title, ...cells) === null}`).toBe(`${title} true`)
  })
  test('good and bad are said only where it is plain', () => {
    const right = { align: 'right', wantsZero: false } as never
    const zero = { align: 'right', wantsZero: true } as never
    expect([moodOf('Change', right, '+18%'), moodOf('Change', right, '−7%'), moodOf('Change', right, '0%'), moodOf('Change', right, '12')]).toEqual(['good', 'wrong', undefined, undefined])
    expect([moodOf('Cost change', right, '+18%'), moodOf('Latency', right, '−7%')]).toEqual([undefined, undefined])
    for (const [title, column, cell, about] of [['Crash-free users', zero, '99.8%', '1.2'], ['Bugs fixed', zero, '14', '1.2'], ['Error code', zero, '404', 'x'], ['Change', right, '+2%', 'Churn'], ['Change', right, '-1%', 'Crash rate'], ['Change', right, '+50%', 'CPI'], ['Change', right, '-50%', 'Load time']] as const)
      expect(`${title} ${about} ${moodOf(title, column, cell, about)}`).toBe(`${title} ${about} undefined`)
    expect(moodOf('Change', right, '+18%', 'Revenue')).toBe('good')
    expect([moodOf('Failed', zero, '0'), moodOf('Failed', zero, '3')]).toEqual(['good', 'wrong'])
  })
  test('one column of bars, none in a narrow or a huge table', () => {
    const one = table(['Name', 'Orders', 'Revenue'], ['Dress', '412', '$24,300'], ['Shirt', '103', '$15,200'])
    expect(extrasOf(one, columnsOf(one), 90, false).bar).toMatchObject({ at: 1, shares: [100, 25] })
    expect(extrasOf(one, columnsOf(one), 34, false).bar).toBeUndefined()
    const huge = table(['Name', 'Orders'], ...Array.from({ length: 300 }, (_, at) => ['x', String(at)]))
    expect(extrasOf(huge, columnsOf(huge), 90, true)).toEqual({ heat: new Map() })
  })
})

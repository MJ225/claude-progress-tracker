import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { contrast } from '../hooks/color'
import { passagesOf, settled } from '../hooks/inked'
import { wordsOf as plainOf } from '../hooks/reply'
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
  test('one right under a line of text, with room between its points, or with links', () => {
    expect(passagesOf('Next:\n- a\n- b', true)).toEqual([{ kind: 'app', text: 'Next:' }, { kind: 'list', lines: [{ deep: 0, mark: '•', text: 'a' }, { deep: 0, mark: '•', text: 'b' }] }])
    expect(linesOf('Set `x` first:\n- a\n- b')).toEqual(['text', '0 a', '0 b'])
    expect(linesOf('### Next\n- a\n\nMore.\n\n- b')).toEqual(['app', '0 a', 'app', '0 b'])
    expect(linesOf('Text.\n\n- a\n\n- b\n  - c\n\n- d\n\nEnd.')).toEqual(['app', '0 a', '0 b', '1 c', '0 d', 'app'])
    expect(linesOf('- See [the guide](https://example.com/a_b)\n- b')).toEqual(['0 See [the guide](https://example.com/a_b)', '0 b'])
  })
  test('what only the app draws right stays whole, and takes no other list with it', () => {
    for (const text of ['- a\n\n  More of a.\n\n- b', '- [x] a\n- [ ] b', '- See [a](src/a.ts)\n- b', '- Open `src/a.ts`\n- b', '1. a\n2. b', 'Born in\n1985. Then', '- a\nand on'])
      expect(passagesOf(text, true)).toEqual([{ kind: 'app', text }])
    expect(linesOf('- a\n\n  More of a.\n\nThen:\n\n- b')).toEqual(['app', '0 b'])
  })
  test('marks that are still being typed are never seen', () => {
    const full = '- **Name**: set *this* in `code` or [the guide](https://example.com/a)\n- **Two** words'
    for (let end = 5; end <= full.length; end += 1) {
      const found = passagesOf(full.slice(0, end), true)
      expect(`${full.slice(0, end)} | ${found.map(one => one.kind)}`).toBe(`${full.slice(0, end)} | list`)
      const seen = found.flatMap(one => (one.kind === 'list' ? one.lines.map(line => plainOf(line.text)) : [])).join('')
      // An address in brackets is only sure to be one once its round bracket is there.
      expect(`${full.slice(0, end)} | ${/[*`]|\]\(/.test(seen)}`).toBe(`${full.slice(0, end)} | false`)
    }
    for (const text of ['- 2 * 3', '- 2*3', '- a ** b', '- see [1]', '- **a** b', 'x']) expect(settled(text)).toBe(text)
  })
  test('the dots are drawn, and a web link still opens', async ($, on) => {
    const app = world(on, { prefs: { skin: 'sea-chart' } })
    await begin($, app)
    const tree = await drawn($, message('Next:\n- **Restock** the shelf\n\n- See [the guide](https://example.com/a)', 'dots') as never)
    expect(partsOf(tree).filter(part => part.type === 'Svg')).toHaveLength(2)
    expect(partsOf(tree).find(part => part.type === 'Link')?.props.href).toBe('https://example.com/a')
    expect(wordsOf(tree)).toContain('Restock')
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
    const mood = (title: string, cell: string, about = 'x') => moodOf(title, /error|fail|bug|crash|issue/i.test(title) ? zero : right, cell, about)
    for (const [title, cell] of [['Revenue change', '+18%'], ['Orders', '+40'], ['Latency', '−25 ms'], ['Load time', '-0.4 s'], ['Cost change', '−$5'], ['Costs', '−12%'], ['Errors', '−3'], ['Failed', '0'], ['Churn', '-2%']] as const)
      expect(`${title} ${cell} ${mood(title, cell)}`).toBe(`${title} ${cell} good`)
    for (const [title, cell] of [['Revenue', '−7%'], ['Δ latency', '+10 ms'], ['Cost change', '+$5'], ['Failed', '3'], ['Errors', '+2'], ['Churn', '+2%']] as const)
      expect(`${title} ${cell} ${mood(title, cell)}`).toBe(`${title} ${cell} wrong`)
    // The sign alone, a name that can be read two ways, and numbers that are no change at all.
    for (const [title, cell] of [
      ['Δ', '−25 ms'], ['Δ', '+10 ms'], ['Change', '+18%'], ['Change', '−7%'], ['UTC offset', '+5:30'], ['UTC offset', '+9'], ['UTC', '−5'], ['Time zone', '+1'], ['Value', '−5'], ['Temperature', '-5'], ['', '−5'],
      ['Balance', '−$40'], ['Cost', '−$500'], ['Revenue', '412'], ['Latency', '25 ms'], ['Revenue', '+0%'], ['Errors', '0 ms'], ['Errors', '<5'], ['Crash-free users', '99.8%'], ['Bugs fixed', '14'], ['Error code', '404'],
      ['Users lost', '+3'], ['Cost per order', '+3%'], ['Revenue / cost', '+3%'], ['Size', '+4%'], ['Ad spend', '+4%'],
    ] as const) expect(`${title} ${cell} ${mood(title, cell)}`).toBe(`${title} ${cell} undefined`)
    expect(mood('Growth', '+2%', 'Churn')).toBeUndefined()
  })
  test('one word that is not known leaves a column plain, since it may turn the others round', () => {
    const titles = ['Cost savings', 'Cost reduction', 'Cost efficiency', 'Churn reduction', 'Latency improvement', 'Load time saved', 'Downtime reduction', 'Revenue loss', 'Revenue decline', 'Revenue at risk', 'Uptime drop', 'Accuracy loss', 'Returned orders', 'Sales shortfall', 'Error budget', 'Error budget left', 'Error reduction', 'Errors handled', 'Failed logins blocked', 'Page time', 'Tax refund', 'Refunds received']
    const moodIn = (title: string, cell: string) => {
      const one = table(['Name', title], ['x', cell])
      return moodOf(title, columnsOf(one)[1]!, cell, 'x')
    }
    for (const title of titles) for (const cell of ['+12%', '−12%', '12%', '12']) expect(`${title} ${cell} ${moodIn(title, cell)}`).toBe(`${title} ${cell} undefined`)
    for (const [title, up, down, bare] of [
      ['Revenue', 'good', 'wrong', undefined], ['Orders', 'good', 'wrong', undefined], ['Revenue change', 'good', 'wrong', undefined], ['Revenue vs last month', 'good', 'wrong', undefined], ['Total orders (YoY)', 'good', 'wrong', undefined],
      ['Errors', 'wrong', 'good', 'wrong'], ['Average error rate', 'wrong', 'good', 'wrong'], ['Latency', 'wrong', 'good', undefined], ['Δ latency', 'wrong', 'good', undefined], ['Latency p95 (ms)', 'wrong', 'good', undefined],
    ] as const) expect([title, moodIn(title, '+12%'), moodIn(title, '−12%'), moodIn(title, '12')]).toEqual([title, up, down, bare])
  })
  test('a column that only has signs is drawn plain', async ($, on) => {
    const app = world(on, { prefs: { skin: 'lanternfish' } })
    await begin($, app)
    const paint = paintOf(SKINS.find(skin => skin.id === 'lanternfish')!, 'dark')
    const colors = async (title: string) => textsOf(await drawn($, message(`| Page | ${title} |\n| --- | --- |\n| Home | −25 ms |\n| Search | +10 ms |`, title) as never), []).filter(one => one.words.includes(' ms')).map(one => one.color)
    expect(await colors('Δ')).toEqual([paint.text, paint.text])
    expect(new Set(await colors('Latency')).size).toBe(2)
  })
  test('the name of a row can leave its number plain', () => {
    const moodIn = (title: string, about: string, cell: string) => {
      const one = table(['Name', title], [about, cell])
      return moodOf(title, columnsOf(one)[1]!, cell, about)
    }
    for (const title of ['Growth', 'YoY growth', 'Growth rate']) for (const about of ['Debt', 'Support tickets', 'CAC', 'Ad spend', 'Returns', 'Shop']) expect(`${title} ${about} ${moodIn(title, about, '+12%')}`).toBe(`${title} ${about} undefined`)
    for (const about of ['Debt', 'Support tickets', 'CAC', 'Ad spend', 'Returns']) expect(`${about} ${moodIn('Revenue change', about, '+12%')}`).toBe(`${about} undefined`)
    expect(moodIn('Days since last crash', 'Shop', '45')).toBeUndefined()
    expect(moodIn('Revenue growth', 'Shop', '+12%')).toBe('good')
  })
  test('one column of bars, none in a narrow or a huge table', () => {
    const one = table(['Name', 'Orders', 'Revenue'], ['Dress', '412', '$24,300'], ['Shirt', '103', '$15,200'])
    expect(extrasOf(one, columnsOf(one), 90, false).bar).toMatchObject({ at: 1, shares: [100, 25] })
    expect(extrasOf(one, columnsOf(one), 34, false).bar).toBeUndefined()
    const huge = table(['Name', 'Orders'], ...Array.from({ length: 300 }, (_, at) => ['x', String(at)]))
    expect(extrasOf(huge, columnsOf(huge), 90, true)).toEqual({ heat: new Map() })
  })
})

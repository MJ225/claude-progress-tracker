// Charts: what gets drawn, what stays code, and how cards share a row.
import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { pictureOf } from '../hooks/charts'
import { CHART_NOTE, isTold } from '../hooks/note'
import { DEFAULTS } from '../hooks/prefs'
import { designOf, paintOf, SKINS } from '../hooks/skins'
import { chart, CHARTS } from './samples'
import { begin, message, partsOf, wordsOf, world } from './world'
import type { Part } from './world'

const PAINT = paintOf(SKINS[0]!, 'light')
const drawn = async ($: Engine, text: string, columns = 78, id = 'm1') => {
  const ui = await $.ui.mount({ ...(message(text, id) as object), viewport: { columns, rows: 40 } } as never)
  const tree = JSON.parse(JSON.stringify(await ui.drawn())) as Part
  await ui.unmount()
  return tree
}
const big = (tree: Part) => partsOf(tree).filter(part => part.type === 'Svg' && String(part.props.alt).includes('. '))
const picture = (source: string, room = 640, isMoving = false) => pictureOf(source, PAINT, room, isMoving)

const TITLES: Record<string, string> = {
  flow: 'Flowchart', across: 'Flowchart', journey: 'Journey', git: 'Git',
  gantt: 'Gantt', timeline: 'Timeline',
  bars: 'Chart', pie: 'Pie', radar: 'Radar', sankey: 'Flow', treemap: 'Treemap',
  mindmap: 'Mind map', quadrant: 'Quadrants', kanban: 'Board',
  architecture: 'Architecture', c4: 'System context', block: 'Blocks', packet: 'Packet',
}

describe('every type', () => {
  for (const [name, source] of Object.entries(CHARTS))
    for (const skin of SKINS)
      for (const mode of designOf(skin) ? [designOf(skin)!.mode] : (['light', 'dark'] as const))
        test(`${name} in ${skin.name} ${mode}: a picture with a size, a count and its values in words`, () => {
          for (const room of [640, 420]) {
            const made = pictureOf(source, paintOf(skin, mode), room)
            // The widest may be left as code in a narrow chat, never in a usual one.
            if (!made && room === 420) continue
            expect(made).not.toBeNull()
            expect(made!.type).toBe(TITLES[name]!)
            expect(made!.width).toBeGreaterThan(60)
            expect(made!.width).toBeLessThanOrEqual(room)
            expect(made!.height).toBeGreaterThan(40)
            expect(made!.count).toMatch(/^\d/)
            expect(made!.say.length).toBeGreaterThan(20)
            expect(made!.source).toMatch(/^<svg [\s\S]*<\/svg>$/)
            expect(made!.source).not.toMatch(/NaN|undefined|Infinity|<script|<a |<title/)
          }
        })

  test('words that name a sign of SVG stay words', () => {
    const made = picture('flowchart TD\n  A["<b>1 & 2</b>"] --> B["x < y"]')!
    expect(made.source).not.toContain('<b>')
    expect(made.source).toContain('&lt;')
  })

  test('title and count', () => {
    expect(picture(CHARTS.pie!)).toMatchObject({ title: 'What a loaf costs', count: '5 slices' })
    expect(picture(CHARTS.pie!)!.say).toContain('46')
    expect(picture(CHARTS.gantt!)!.say).toContain('Sign the lease')
  })

  test('no two series share a colour', () => {
    const slices = Array.from({ length: 16 }, (_, at) => `  "Part ${at}" : ${at + 1}`)
    const fills = [...picture(`pie\n${slices.join('\n')}`)!.source.matchAll(/<rect[^>]*fill="(#[0-9a-f]{6})"/g)].map(found => found[1])
    expect(new Set(fills).size).toBeGreaterThanOrEqual(16)
  })

  test('styling lines are passed over', () => {
    const plain = 'flowchart TD\n  A[One] --> B[Two]'
    expect(picture(`${plain}\n  style A fill:#f00\n  classDef hot fill:#f00\n  class B hot\n  linkStyle 0 stroke:red`)!.source).toBe(picture(plain)!.source)
  })
})

describe('what stays code', () => {
  const boxes = (count: number) => `flowchart TD\n${Array.from({ length: count - 1 }, (_, at) => `  n${at} --> n${at + 1}`).join('\n')}`
  const slices = (count: number) => `pie\n${Array.from({ length: count }, (_, at) => `  "P${at}" : 5`).join('\n')}`
  const lines = (count: number) => `xychart-beta\n${Array.from({ length: count }, (_, at) => `  line [${at}, 5, 9]`).join('\n')}`
  const REFUSED: Record<string, string> = {
    'a sequence': 'sequenceDiagram\n  A->>B: hi',
    'a state chart': 'stateDiagram-v2\n  [*] --> On',
    'classes': 'classDiagram\n  A <|-- B',
    'entities': 'erDiagram\n  A ||--o{ B : has',
    'a subgraph': 'flowchart TD\n  subgraph one\n  A --> B\n  end',
    'too many boxes': boxes(41),
    'too many slices': slices(25),
    'too many lines': lines(7),
    'a slice below nought': 'pie\n  "A" : -4\n  "B" : 5',
    'no slices': 'pie title Nothing',
    'words for numbers': 'xychart-beta\n  bar [one, two]',
    'an unknown type': 'hologram\n  A',
    'nothing at all': '   ',
  }
  for (const [name, source] of Object.entries(REFUSED))
    test(name, async ($, on) => {
      expect(picture(source)).toBeNull()
      if (source.trim() === '') return
      const app = world(on)
      await begin($, app)
      const tree = await drawn($, chart(source))
      expect(big(tree)).toHaveLength(0)
      expect(partsOf(tree).some(part => part.type === 'engine')).toBe(false)
      expect(JSON.stringify(tree)).toContain(source.trim().split('\n')[0]!.trim().split(' ')[0]!)
    })

  test('at the limit it is still drawn, and past it no more', () => {
    const many = (count: number, line: (at: number) => string) => Array.from({ length: count }, (_, at) => line(at)).join('\n')
    const LIMITS: [string, number, (count: number) => string][] = [
      ['blocks', 36, count => `block-beta\ncolumns 6\n${many(count, at => `b${at}["B${at}"]`)}`],
      ['lines between them', 24, count => `block-beta\ncolumns 6\n${many(36, at => `b${at}["B${at}"]`)}\n${many(count, at => `b${at + Math.floor(at / 5)} --> b${at + Math.floor(at / 5) + 1}`)}`],
      ['fields', 48, count => `packet-beta\n${many(count, at => `${at * 8}-${at * 8 + 7}: "F${at}"`)}`],
      ['measures', 10, count => `radar-beta\naxis ${many(count, at => `m${at}`).replace(/\n/g, ', ')}\ncurve a{${many(count, at => String(at + 1)).replace(/\n/g, ',')}}`],
      ['curves', 4, count => `radar-beta\naxis a, b, c\n${many(count, at => `curve k${at}{1, 2, ${at + 1}}`)}`],
      ['boxes in a treemap', 48, count => `treemap-beta\n"All"\n${many(count, at => `  "T${at}": 5`)}`],
    ]
    for (const [name, most, chart] of LIMITS) expect([picture(chart(most)) !== null, picture(chart(most + 1)) !== null], name).toEqual([true, false])
  })
  test('the same for slices and lines', () => {
    expect(picture(slices(24))).not.toBeNull()
    expect(picture(lines(6))).not.toBeNull()
  })

  test('a broken line never throws', () => {
    for (const source of Object.values(CHARTS))
      for (let end = 5; end < source.length; end += 53) expect(() => picture(source.slice(0, end))).not.toThrow()
  })
})

describe('the card', () => {
  test('type, title and count on top, the picture with words for who hears it, and a copy of the source', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const ui = await $.ui.mount(message(`Here:\n\n${chart(CHARTS.pie!)}`))
    const tree = JSON.parse(JSON.stringify(await ui.drawn())) as Part
    expect(wordsOf(tree)).toContain('What a loaf costs')
    expect(wordsOf(tree)).toContain('5 slices')
    expect(partsOf(tree).some(part => part.type === 'Svg' && part.props.alt === 'Pie')).toBe(true)
    expect(big(tree)[0]!.props.alt).toMatch(/^Pie: What a loaf costs\. .*Flour/)
    // Nothing on the drawing answers to a click.
    expect(partsOf(tree).filter(part => part.type === 'Button')).toHaveLength(1)
    await ui.press({ key: partsOf(tree).find(part => part.type === 'Button')!.key ?? String(partsOf(tree).find(part => part.type === 'Button')!.props.key) })
    expect(app.copied).toEqual([CHARTS.pie!.trim()])
    await ui.unmount()
  })

  const pair = `${chart(CHARTS.pie!)}\n\n${chart(CHARTS.bars!)}`
  test('two together stand side by side where there is room, else one under the other', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const halves = (tree: Part) => partsOf(tree).filter(part => part.props.width === '50%').length
    const [wide, narrow] = [await drawn($, pair, 100), await drawn($, pair, 60)]
    expect([halves(wide), halves(narrow)]).toEqual([2, 0])
    expect([big(wide).length, big(narrow).length]).toEqual([2, 2])
    // With words between them they are not together.
    expect(halves(await drawn($, pair.replace('\n\n', '\n\nThen:\n\n'), 100))).toBe(0)
  })

  test('switched off, a chart is the app\'s', async ($, on) => {
    const app = world(on, { prefs: { hasCharts: false } })
    await begin($, app)
    expect((await drawn($, chart(CHARTS.pie!))).type).toBe('engine')
  })
})

describe('motion', () => {
  const moves = (tree: Part) => /<animate|@keyframes|animation:/.test(String(big(tree)[0]!.props.source))
  const answer = async ($: Engine, app: ReturnType<typeof world>) => {
    app.messages = [{ role: 'user', text: 'Draw it' }, { role: 'assistant', text: chart(CHARTS.pie!) }]
    await $.turn.start({ turnId: 't1' } as never)
  }
  test('a new chart comes in moving once, and is still from then on', async ($, on) => {
    const app = world(on)
    await begin($, app)
    await answer($, app)
    expect(moves(await drawn($, chart(CHARTS.pie!)))).toBe(true)
    await app.clock.advance(2_000)
    expect(moves(await drawn($, chart(CHARTS.pie!)))).toBe(false)
  })
  test('one from earlier does not move', async ($, on) => {
    const app = world(on)
    await begin($, app)
    expect(moves(await drawn($, chart(CHARTS.pie!)))).toBe(false)
  })
  for (const [name, given, still] of [['with Keep still on', { prefs: { isCalm: true } }, false], ['when the Mac asks for less motion', {}, true]] as const)
    test(`none ${name}`, async ($, on) => {
      const app = world(on, given)
      app.still = still
      await begin($, app)
      await answer($, app)
      expect(moves(await drawn($, chart(CHARTS.pie!)))).toBe(false)
    })
})

describe('pies and journeys', () => {
  test('a pie is whole, with the total as the last line of its list, wide or narrow', () => {
    const source = (room: number) => pictureOf('pie\n"Bread": 6\n"Cake": 3\n"Tea": 0', PAINT, room)!.source
    for (const room of [640, 420, 300]) {
      const words = [...source(room).matchAll(/<text[^>]*>([^<]*)</g)].map(found => found[1])
      expect(words.slice(-2)).toEqual(['Total', '9'])
      expect(words.filter(text => text === '67%')).toHaveLength(2)
    }
    // Billions, with names that take less room than the least a list allows, at any width.
    for (let room = 300; room <= 760; room += 5) expect(picture('pie\n"Asia": 4800000000\n"Africa": 1500000000\n"Europe": 740000000', room), String(room)).not.toBeNull()
    // Long numbers beside short names are no reason to give up.
    expect(picture('pie\n"A": 123456789012345\n"B": 98765432109876')).not.toBeNull()
  })
  test('a step has as many full blocks as its score', () => {
    const paint = PAINT
    const drawn = picture('journey\nBuy: 4: Pat\nWait: 2: Pat\nPay: 3.5: Pat')!
    const widths = (color: string) => [...drawn.source.matchAll(/<rect[^>]*width="([\d.]+)" height="9"[^>]*fill="(#\w+)"/g)].filter(found => found[2] === color).map(found => Number(found[1]))
    expect([widths(paint.good), widths(paint.error), widths(paint.warning)]).toEqual([[36, 36, 36, 36], [36, 36], [36, 36, 36, 18]])
    expect(drawn.say).toContain('Wait, 2 of 5, Pat')
  })
})

describe('the note to Claude', () => {
  test('what it promises is drawn in a narrow window too', () => {
    const count = (words: RegExp) => Number(words.exec(CHART_NOTE.text)![1])
    const [items, steps, boxes, measures, curves] = [/At most (\d+) items/, /flowchart (\d+) steps/, /C4Context (\d+) boxes/, /(\d+) measures/, /(\d+) curves/].map(count) as [number, number, number, number, number]
    expect(CHART_NOTE.text).toContain('3 levels deep')
    expect(CHART_NOTE.text).toContain('2 in and 2 out')
    const name = (at: number) => `${['Order', 'Bake bread', 'Pack boxes', 'Send invoice', 'Call the shop'][at % 5]} ${at + 1}`
    const each = (many: number, line: (at: number) => string, between = '\n') => Array.from({ length: many }, (_, at) => line(at)).join(between)
    // Every step but the first has one before it, and each of those two after it; then two come together again.
    const joined = (many: number, line: (from: number, to: number) => string) => `${each(many - 1, at => line(Math.floor(at / 2), at + 1))}\n${line(many - 2, many - 1)}`
    const PROMISED: Record<string, string> = {
      flowchart: `flowchart TD\n${each(items, at => `s${at}["${name(at)}"]`)}\n${each(items - 1, at => `s${at} --> s${at + 1}`)}`,
      'flowchart that branches': `flowchart TD\n${each(steps, at => `s${at}["${name(at)}"]`)}\n${joined(steps, (from, to) => `s${from} --> s${to}`)}`,
      C4: `C4Context\n${each(boxes, at => `System(s${at}, "${name(at)}", "Does work")`)}\n${joined(boxes, (from, to) => `Rel(s${from}, s${to}, "Uses")`)}`,
      journey: `journey\nsection A\n${each(items, at => `${name(at)}: ${(at % 5) + 1}: Pat`)}`,
      git: `gitGraph\n${each(items, () => 'commit')}`,
      gantt: `gantt\ndateFormat YYYY-MM-DD\n${each(items, at => `${name(at)} :t${at}, 2026-01-${String(at + 1).padStart(2, '0')}, 3d`)}`,
      timeline: `timeline\n${each(items, at => `${2000 + at} : ${name(at)}`)}`,
      bars: `xychart-beta\nx-axis [${each(items, at => `"${name(at)}"`, ', ')}]\nbar [${each(items, at => String(at + 3), ', ')}]`,
      pie: `pie\n${each(items, at => `"${name(at)}" : ${at + 3}`)}`,
      radar: `radar-beta\naxis ${each(measures, at => `a${at}["${name(at)}"]`, ', ')}\n${each(curves, curve => `curve c${curve}["Shop ${curve}"]{${each(measures, at => String(((at + curve) % 5) + 1), ', ')}}`)}`,
      sankey: `sankey-beta\n${each(7, at => `${name(at)},Shop,${at + 3}`)}\n${each(7, at => `Shop,${name(at + 7)},${at + 3}`)}`,
      treemap: `treemap-beta\n"All"\n${each(3, group => `  "Group ${group}"\n${each(5, at => `    "${name(group * 5 + at)}": ${at * 3 + 5}`)}`)}`,
      'mind map': `mindmap\n  root((Shop))\n${each(items - 1, at => `${at % 4 === 0 ? '    ' : '      '}${name(at)}`)}`,
      quadrant: `quadrantChart\n${each(items, at => `${name(at)}: [${(((at * 37) % 97) / 100 + 0.01).toFixed(2)}, ${(((at * 53) % 89) / 100 + 0.05).toFixed(2)}]`)}`,
      kanban: `kanban\n${each(3, group => `g${group}[List ${group}]\n${each(5, at => `  k${group}${at}[${name(at)}]`)}`)}`,
      architecture: `architecture-beta\n${each(items, at => `service s${at}(server)[${name(at)}]`)}\n${each(items - 1, at => (at % 4 === 3 ? `s${at - 3}:B --> T:s${at + 1}` : `s${at}:R --> L:s${at + 1}`))}`,
      block: `block-beta\ncolumns 4\n${each(items, at => `b${at}["${name(at)}"]`)}\n${joined(items, (from, to) => `b${from} --> b${to}`)}`,
      packet: `packet-beta\n${each(items, at => `${at * 8}-${at * 8 + 7}: "${name(at)}"`)}`,
    }
    for (const [kind, source] of Object.entries(PROMISED)) for (const room of [420, 640]) expect(picture(source, room) !== null, `${kind} at ${room}`).toBe(true)
  })
  test('is short, and sent only where charts can be seen and are wanted', () => {
    expect(CHART_NOTE.text.length).toBeLessThan(720)
    // What it says is so: each kind it names is drawn, with a title set as it says.
    const named = CHART_NOTE.text.split('These draw: ')[1]!.split('. ')[0]!.replace(/ \(.*?\)/, '').split(', ')
    expect(named).toEqual([...new Set(Object.values(CHARTS).map(source => source.split(/[\s:]/)[0]))])
    for (const source of Object.values(CHARTS)) expect(picture(`---\ntitle: Bread sold\n---\n${source.replace(/^( *)title .*$/m, '').replace(/^pie title .*$/m, 'pie')}`)!.title).toBe('Bread sold')
    expect([['desktop'], ['terminal', 'desktop'], ['terminal'], []].map(surfaces => isTold(surfaces, DEFAULTS))).toEqual([true, true, false, false])
    for (const off of [{ hasCharts: false }, { hasChartNote: false }, { isOn: false }]) expect(isTold(['desktop'], { ...DEFAULTS, ...off })).toBe(false)
  })
})

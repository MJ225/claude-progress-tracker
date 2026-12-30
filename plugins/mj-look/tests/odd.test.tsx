// Odd input: tables, changes, reset times, files of a turn, choices stored under other names.
import { describe, expect, test } from 'claude-code/testing'

import { changeOf, diffLines, kindOf, nameOf } from '../hooks/calls'
import { asPrefs, DEFAULTS } from '../hooks/prefs'
import { partsOf } from '../hooks/reply'
import type { TablePart } from '../hooks/reply'
import { paintOf, SKINS } from '../hooks/skins'
import { FIVE_HOURS, freshAt, leftWords, nextUsage, noteOf } from '../hooks/usage'
import { band, begin, message, mountOf, pane, partsOf as elementsOf, row, wordsOf, world } from './world'
import type { Part } from './world'

const NOW = Date.UTC(2026, 11, 30, 10, 0)
const MIN = 60_000

describe('tables', () => {
  /** What can be lost: all but bars, spaces and the backslash before a bar. */
  const lettersOf = (text: string) => text.replace(/\\(?=\|)|[|\s]/g, '')
  const tableIn = (text: string) => partsOf(text, { tables: true })?.find(part => part.kind === 'table') as TablePart | undefined

  test('a bar after a backslash is a letter of its cell', () => {
    expect(tableIn('| Way | Sign |\n|---|---|\n| either | a \\| b |\n| both \\|\\| | \\|x\\| |')!.rows).toEqual([['either', 'a | b'], ['both ||', '|x|']])
  })
  test('a bar inside code stays in the code', () => {
    expect(tableIn('| Call | Use |\n|---|---|\n| `a | b` | pipes |\n| ``x ` | y`` | `p \\| q` |')!.rows).toEqual([['`a | b`', 'pipes'], ['``x ` | y``', '`p | q`']])
    // Unless it is needed to part two cells.
    expect(tableIn('| A | B |\n|---|---|\n| 5` tall | 6` wide |')!.rows).toEqual([['5` tall', '6` wide']])
  })
  test('no bars at the ends, or only at one', () => {
    for (const text of ['A | B\n--- | ---\n1 | 2', '| A | B\n| --- | ---\n| 1 | 2', 'A | B |\n--- | --- |\n1 | 2 |'])
      expect(tableIn(text), text).toMatchObject({ head: ['A', 'B'], rows: [['1', '2']] })
  })
  test('empty cells, short rows and a single column', () => {
    expect(tableIn('| A | B | C |\n|---|---|---|\n| | 2 | |\n| 1 |')!.rows).toEqual([['', '2', ''], ['1', '', '']])
    expect(tableIn('| Only |\n| --- |\n| one |')).toMatchObject({ head: ['Only'], rows: [['one']] })
  })
  test('the marks under the headings say which side a column keeps to', () => {
    expect(tableIn('|a|b|c|d|\n|:-|--:|:---:|-|\n|1|2|3|4|')!.align).toEqual(['left', 'right', 'center', null])
  })
  test('what only looks like a table is none', () => {
    for (const text of ['a | b\n---', 'a | b\n| x | y |', '| a | b |\n|---|', '| a | b |\n| - - | --- |', '| a | b |\n|:|---|', '| a | b |', '|\n|'])
      expect(tableIn(text), text).toBeUndefined()
  })
  test('while it is typed: an open code span with bars in it does not make the table jump', () => {
    for (const row of ['| `a | b | c` | done |', '| `a | b | c | d || e` | `x | y | z | w` |', '| ``a | ` | b | c`` | 1 |', '| one | `a \\| b | c | d |` |', '`a | b | c | d` | done'])
      for (let end = 1; end <= row.length; end += 1) {
        const table = tableIn(`| A | B |\n|---|---|\n| 1 | 2 |\n${row.slice(0, end)}`)
        expect(table, row.slice(0, end)).toBeDefined()
        expect(lettersOf(table!.rows[1]!.join('')), row.slice(0, end)).toBe(lettersOf(row.slice(0, end)))
      }
  })
  test('a row with more cells than headings leaves the table to the app, closed or not, last or not', () => {
    for (const row of ['| 1 | 2 | and more', '| 1 | 2 | and more |', '1 | 2 | and more', '| 1 | 2 | `x` and more', '| `x` | 2 | 3 | 4'])
      for (const after of ['', '\n| 3 | 4 |', '\n\nWords.']) expect(tableIn(`| A | B |\n|---|---|\n${row}${after}`), row + after).toBeUndefined()
  })
  test('a link with a title is the app\'s, which shows the title', () => {
    expect(tableIn('| A | B |\n|---|---|\n| [a](https://a.example "Its title") | 2 |')).toBeUndefined()
  })
  test('nor does code that holds a tag, stars, a named letter or a picture', () => {
    for (const row of ['| `Map<string | number>` | done |', '| x | `Promise<string | null>` |', '| `a | ***b*** | c` | `&amp; | ![x` |', '| x | a<br>b |'])
      for (const bare of [row, row.slice(2, -2)])
        for (const head of ['| A | B |\n|---|---|', 'A | B\n--- | ---'])
          for (let end = 1; end <= bare.length; end += 1) expect(tableIn(`${head}\n${bare.slice(0, end)}`), bare.slice(0, end)).toBeDefined()
  })
  test('a plain link before a bracket or a quote is no titled one; a title counts in the last cell too', () => {
    for (const cell of ['[Docs](https://e.example) (v2)', '[Docs](https://e.example) "quoted"', 'see [a](https://e.example), (b)'])
      expect(tableIn(`| A | B |\n|---|---|\n| ${cell} | 2 |`), cell).toBeDefined()
    for (const row of ['| 1 | [a](https://e.example "Its title")', '1 | [a](https://e.example/b_(c) "Its title")']) expect(tableIn(`| A | B |\n|---|---|\n${row}`), row).toBeUndefined()
  })
  test('a very long row is read quickly', () => {
    const line = `| ${'`a '.repeat(8000)} | b |`
    const began = Date.now()
    tableIn(`| A | B |\n|---|---|\n${line}\n${line}`)
    partsOf(`\`\`\`${'a'.repeat(30_000)}\``, { tables: true })
    tableIn(`| A | B |\n|---|---|\n| ${'](]('.repeat(8000)} | 2 |`)
    expect(Date.now() - began).toBeLessThan(400)
  })
})

describe('fences', () => {
  const kinds = (text: string) => partsOf(text, { tables: true })?.map(part => part.kind) ?? null
  test('a longer fence holds a shorter one, and the two marks do not close each other', () => {
    expect(partsOf('````md\n```js\nx\n```\n````', { tables: true })).toEqual([{ kind: 'code', language: 'md', source: '```js\nx\n```' }])
    expect(kinds('~~~txt\n```\n~~~')).toEqual(['code'])
    expect(kinds('```txt\n~~~')).toBeNull()
  })
  test('words after the language would have no place in our card', () => {
    expect(kinds('```js title="cart.js"\nx\n```')).toBeNull()
    expect(kinds('``` js  \nx\n```')).toEqual(['code'])
  })
  test('blank lines around a card are not kept with the words', () => {
    expect(partsOf('\n\nBefore\n\n```js\nx\n```\n\n\nAfter\n', { tables: true })).toEqual([{ kind: 'words', text: 'Before' }, { kind: 'code', language: 'js', source: 'x' }, { kind: 'words', text: 'After' }])
  })
})

describe('changes', () => {
  const lines = (oldStart: number, newStart: number, ...text: string[]) =>
    diffLines([{ oldStart, newStart, lines: text }]).map(({ mark, old, now }) => [mark, old ?? null, now ?? null])

  test('only added lines have only new places', () => {
    expect(lines(7, 8, '+a', '+b')).toEqual([['+', null, 8], ['+', null, 9]])
    expect(lines(0, 1, '+a', '+b')).toEqual([['+', null, 1], ['+', null, 2]])
  })
  test('only removed lines have only old places', () => {
    expect(lines(3, 2, '-a', '-b')).toEqual([['-', 3, null], ['-', 4, null]])
    expect(lines(1, 0, '-a')).toEqual([['-', 1, null]])
    expect(changeOf('Edit', { filePath: '/a', structuredPatch: [{ oldStart: 1, newStart: 0, lines: ['-a', '-b'] }] })).toMatchObject({ added: 0, removed: 2 })
  })
  test('two places in a file: a break between them, and each keeps its own count', () => {
    const rows = diffLines([{ oldStart: 2, newStart: 2, lines: ['-a', ' b'] }, { oldStart: 40, newStart: 39, lines: [' c', '+', '\\ No newline at end of file'] }])
    expect(rows.map(({ mark, old, now }) => [mark, old ?? null, now ?? null])).toEqual([['-', 2, null], [' ', 3, 2], ['…', null, null], [' ', 40, 39], ['+', null, 40]])
    expect(diffLines([])).toEqual([])
  })
  test('the columns are as wide as the longest number', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const patch = { filePath: '/a/b.ts', structuredPatch: [{ oldStart: 998, newStart: 998, lines: ['-a', '+b', '+c', '+d'] }] }
    const ui = await $.ui.mount(row('Edit', { file_path: '/a/b.ts', old_string: 'a', new_string: 'b' }, patch, { tool_use_id: 'e1' }))
    await ui.press({ key: 'e1-arrow' })
    const tree = JSON.parse(JSON.stringify(await ui.drawn())) as Part
    expect(elementsOf(tree).filter(part => part.type === 'Box' && part.props.width === 4.5)).toHaveLength(8)
    expect(wordsOf(tree)).toContain('1000')
  })
})

describe('reset times', () => {
  const read = (resetsAt?: string) => nextUsage({}, { context: {}, rateLimits: [{ kind: 'five_hour', percentUsed: 41.4, ...(resetsAt === undefined ? {} : { resetsAt }) }] } as never)
  test('one to come is shown, in the words it leaves', () => {
    const usage = read('2026-12-30T12:43:00Z')
    expect(usage.fiveHour).toEqual({ percent: 41, before: 0, resetsAt: NOW + 163 * MIN })
    expect(noteOf(usage.fiveHour!, FIVE_HOURS, NOW, true)?.text).toBe('↻ 2h 43m')
  })
  test('one that has passed: the limit is empty again, with no note', () => {
    const { fiveHour } = freshAt(read('2026-12-30T09:59:00Z'), NOW)
    expect(fiveHour).toEqual({ percent: 0, before: 41 })
    expect(noteOf(fiveHour!, FIVE_HOURS, NOW, true)).toBeUndefined()
  })
  test('none, or one that is no time: the percentage alone', () => {
    for (const odd of [undefined, '', 'soon']) {
      const usage = freshAt(read(odd), NOW)
      expect(usage.fiveHour).toEqual({ percent: 41, before: 0 })
      expect(noteOf(usage.fiveHour!, FIVE_HOURS, NOW, true)).toBeUndefined()
    }
  })
  test('a limit the app leaves out keeps what it showed; memory after a compact does not', () => {
    const old = { memory: { percent: 80, before: 70 }, week: { percent: 30, before: 0, resetsAt: NOW } }
    expect(nextUsage(old, { context: {}, rateLimits: [] } as never)).toEqual({ week: old.week })
  })
  test('time left at the edges', () => {
    expect([0, -5, 1, MIN, 59.5 * MIN, 60 * MIN, 24 * 60 * MIN, 24 * 60 * MIN - 1, 26 * 60 * MIN].map(leftWords)).toEqual(['1m', '1m', '1m', '1m', '1h 0m', '1h 0m', '1d 0h', '1d 0h', '1d 2h'])
  })
})

test('code left open in the last row: a table while Claude writes, the app\'s own once the answer has ended', async ($, on) => {
  const app = world(on)
  await begin($, app)
  const isApps = (tree: unknown) => elementsOf(JSON.parse(JSON.stringify(tree)) as Part).some(part => part.type === 'engine')
  await $.turn.start({ text: 'go', turnId: 't1' })
  const ui = await $.ui.mount(message('| A | B |\n|---|---|\n| x | `Map<string | number |'))
  expect(isApps(await ui.drawn())).toBe(false)
  await $.turn.complete({ turnId: 't1', answer: '' } as never)
  await app.clock.advance(1)
  expect(isApps(await ui.drawn())).toBe(true)
})

test('a file made in this turn is green in later rows, one changed amber, and neither in the next turn', async ($, on) => {
  const app = world(on)
  await begin($, app)
  const paint = paintOf(SKINS[0]!, 'light')
  let id = 0
  const use = async (tool: string, file_path: string, result: unknown) => {
    app.result = { result }
    id += 1
    await $.tool.run({ tool, tool_use_id: `f${id}`, file_path } as never)
  }
  const ink = async (file_path: string) => {
    await use('Read', file_path, 'x')
    const ui = await $.ui.mount(row('Read', { file_path }, 'x', { tool_use_id: `f${id}` }))
    const color = elementsOf(JSON.parse(JSON.stringify(await ui.drawn()))).find(part => part.type === 'Text' && part.props.wrap === 'truncate-end')!.props.color
    await ui.unmount()
    return color
  }
  const patch = { structuredPatch: [{ oldStart: 1, newStart: 1, lines: ['-a', '+b'] }] }
  await $.turn.start({ text: 'go', turnId: 't1' })
  await use('Write', '/n.ts', { type: 'create', filePath: '/n.ts', content: 'a', structuredPatch: [] })
  await use('Edit', '/n.ts', { filePath: '/n.ts', ...patch })
  await use('Edit', '/o.ts', { filePath: '/o.ts', ...patch })
  expect([await ink('/n.ts'), await ink('/o.ts'), await ink('/p.ts')]).toEqual([paint.good, paint.warning, paint.text])
  // A helper's turn is part of the same one.
  await $.turn.start({ text: 'go', turnId: 'a1', agentId: 'h1' })
  expect(await ink('/n.ts')).toBe(paint.good)
  await $.turn.start({ text: 'next', turnId: 't2' })
  expect([await ink('/n.ts'), await ink('/o.ts')]).toEqual([paint.text, paint.text])
  await use('Edit', '/n.ts', { filePath: '/n.ts', ...patch })
  expect(await ink('/n.ts')).toBe(paint.warning)
})

test('a command that first steps into the chat\'s own folder: the row starts after that, the opened row has it all', async ($, on) => {
  const app = world(on)
  await begin($, app)
  const command = 'cd "/shop" && pytest -q'
  await $.tool.run({ tool: 'Bash', tool_use_id: 'b1', command } as never)
  const ui = await $.ui.mount(row('Bash', { command }, 'ok', { tool_use_id: 'b1' }))
  const line = wordsOf(await ui.drawn())
  expect(line).toContain('pytest -q')
  expect(line).not.toContain('/shop')
  await ui.press({ key: 'b1-arrow' })
  expect(JSON.stringify(await ui.drawn())).toContain(JSON.stringify(command).slice(1, -1))
})

test('a question card: one topic is bold, several stand apart and quiet', async ($, on) => {
  const app = world(on)
  await begin($, app)
  const topics = async (...headers: unknown[]) => {
    const ui = await $.ui.mount(mountOf('AskUserQuestion', { questions: headers.map(header => ({ header, question: 'Which?', options: [] })) }, 'q1'))
    const tree = JSON.parse(JSON.stringify(await ui.drawn())) as Part
    await ui.unmount()
    return elementsOf(tree).filter(part => part.type === 'Text').map(part => [wordsOf(part), part.props.weight ?? null])
  }
  expect(await topics('Colour')).toEqual([['Colour', 'bold']])
  expect(await topics('Colour', ' ', 'Size')).toEqual([['Colour', null], ['/', null], ['Size', null]])
  expect(await topics('', undefined)).toEqual([])
})

test('names of tools', () => {
  expect(nameOf('mcp__claude_ai_Notion__create-pages')).toEqual({ name: 'create pages', from: 'Notion' })
  expect(nameOf('mcp__shop')).toEqual({ name: 'shop', from: 'shop' })
  expect(nameOf('mcp__0a1b2c3d-0000-4000-8000-0a1b2c3d4e5f__find__it')).toEqual({ name: 'find it' })
  expect(['mcp__ccd_session__x', 'mcp__a__render_page', 'constructor', 'Agent', 'Skill', 'LS'].map(kindOf)).toEqual([null, null, null, null, 'rest', 'find'])
})

describe('choices stored under other names', () => {
  test('keep their meaning', () => {
    expect(['card', 'select', 'plain', 'text', 'off', 'odd', 'toString', 3, undefined].map(tables => asPrefs({ tables }).tables)).toEqual(['card', 'select', 'plain', 'select', 'plain', 'card', 'card', 'card', 'card'])
    const tints = { read: 'read', edit: 'change', run: 'run', search: 'find', web: 'web', connector: 'service', other: 'rest', accent: 'accent' }
    for (const [old, now] of Object.entries(tints)) expect(asPrefs({ tint: { role: old, color: '#ff0000' } }).tint, old).toEqual({ role: now, color: '#ff0000', skin: DEFAULTS.skin })
    for (const role of ['toString', '', undefined, 3]) expect(asPrefs({ tint: { role, color: '#ff0000' } })).toEqual(DEFAULTS)
  })
  test('are used from the first drawing on', async ($, on) => {
    const app = world(on, { prefs: { tables: 'off', tint: { role: 'edit', color: '#0a7f5a' } } })
    await begin($, app)
    const ui = await $.ui.mount(pane())
    await ui.press({ key: 'group-replies' })
    const face = async () => elementsOf(JSON.parse(JSON.stringify(await ui.drawn()))).find(part => String(part.props.label).startsWith('Tables:'))!.props.label
    const seen = [await face()]
    for (let clicks = 0; clicks < 3; clicks += 1) {
      await ui.press({ key: 'turn-tables' })
      seen.push(await face())
    }
    expect(seen).toEqual(['Tables: Off', 'Tables: Card', 'Tables: Text', 'Tables: Off'])
    expect(app.store.get('prefs')).toMatchObject({ tables: 'plain', tint: { role: 'change', color: '#0a7f5a' } })
    await ui.unmount()
    expect(wordsOf(JSON.parse(JSON.stringify(await (await $.ui.mount(band())).drawn())))).not.toBe('')
  })
})

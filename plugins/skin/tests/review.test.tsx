// The odd cases: results that are huge, cut or missing, and calls that end badly.
import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { changeFor, changeOf, diffLines, failedTests, foundIn, kindOf, numberedOf, outcomeOf, textOf } from '../hooks/calls'
import { toned, within } from '../hooks/output'
import { needsApp, partsOf as split, wordsOf as cellWords } from '../hooks/reply'
import { FIVE_HOURS, freshAt, nextUsage } from '../hooks/usage'
import { band, begin, call, message, mountOf, NOON, partsOf, row, USAGE, wordsOf, world } from './world'
import type { Part } from './world'

const result = (tool: string, output: unknown, id = 'c1') => mountOf('ToolResult', { tool_use_id: id, tool, output, isErrored: false }, id)
const isHidden = (tree: unknown) => (tree as Part).type === 'Box' && (tree as Part).props.display === 'none'
const shown = async (ui: { drawn: () => Promise<unknown> }) => JSON.parse(JSON.stringify(await ui.drawn())) as Part
const drawn = async ($: Engine, what: never) => {
  const ui = await $.ui.mount(what)
  const tree = await shown(ui)
  await ui.unmount()
  return tree
}
const kinds = (markdown: string) => split(markdown, { tables: true })?.map(part => part.kind) ?? null
const TABLE = '| a | b |\n| --- | --- |\n| 1 | 2 |'

describe('a result is never lost', () => {
  const output = { stdout: 'all of it', stderr: '' }

  test('it stays until our card is there, and goes once it is', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const under = await $.ui.mount(result('Bash', output))
    expect(isHidden(await shown(under))).toBe(false)
    const card = await $.ui.mount(row('Bash', { command: 'ls' }, output))
    expect((await shown(card)).type).toBe('Box')
    await app.clock.advance(1)
    expect(isHidden(await shown(under))).toBe(true)
  })

  test('a very colourful output still draws, within what one drawing may hold', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const dense = { stdout: Array.from({ length: 400 }, (_, i) => Array.from({ length: 20 }, (_, j) => (i * j) % 10).join(' ')).join('\n'), stderr: '' }
    const card = await $.ui.mount(row('Bash', { command: 'x' }, dense))
    await card.press({ key: 'c1-arrow' })
    await card.press({ key: 'c1-out-more' })
    const tree = await shown(card)
    expect(tree.type).toBe('Box')
    expect(partsOf(tree).length).toBeLessThan(5000)
    expect(wordsOf(tree)).toContain('Show less')
  })
})

test('only tools known here become cards', () => {
  for (const tool of ['SendUserMessage', 'ReportFindings', 'SuggestPluginInstall', 'SomethingNew', 'constructor']) expect(kindOf(tool), tool).toBeNull()
})

describe('replies', () => {
  test('a fence inside a list or a quote ends where it ends, and the words after it stay words', () => {
    expect(kinds('- ```\n  a\n  ```\n\nsome words\n\n```js\nx()\n```')).toEqual(['words', 'code'])
    expect(kinds('> ```\n> a\n> ```\n\nsome words\n\n```js\nx()\n```')).toEqual(['words', 'code'])
    // Four spaces in, a closing fence is only more code.
    expect(split('```js\na\n    ```\nb\n```', { tables: true })).toEqual([{ kind: 'code', language: 'js', source: 'a\n    ```\nb' }])
  })

  test('a table ends where the next block starts', () => {
    for (const next of ['- one', '1. one', '<div>', '# Head', '> quote', '***']) expect(kinds(`${TABLE}\n${next}`), next).toEqual(['table', 'words'])
  })

  test('a table the app draws better stays the app\'s', () => {
    for (const cell of ['$x_1$', '\\(a^2\\)', '***x***', '&lt;', '<b>x</b>', '![a](b.png)', 'a[^1]']) expect(kinds(`${TABLE}\n| ${cell} | 2 |`), cell).toBeNull()
    expect(kinds(`${TABLE}\n| 1 | 2 | 3 |`)).toBeNull()
    // Money, code and line breaks are plain enough.
    for (const cell of ['$5 to $9', '`$x$ &lt;`', 'a<br>b', '<https://a.b>']) expect(kinds(`${TABLE}\n| ${cell} | 2 |`), cell).toEqual(['table'])
  })

  test('a reply with links named at its foot stays whole', () => {
    for (const link of ['[d]:https://a.b', '> [d]: https://a.b', '- [d]: https://a.b', '[d]: https://a.b']) expect(kinds(`${TABLE}\n\n${link}`), link).toBeNull()
  })
})

test('a choice made in another chat is kept when this one changes something else', async ($, on) => {
  const app = world(on)
  await begin($, app)
  await app.store.set('prefs', { ...(app.store.get('prefs') as object), foldsCode: false })
  await $.command.run({ command: 'skin', args: 'tokyo bright' } as never)
  expect(app.store.get('prefs')).toMatchObject({ skin: 'tokyo-bright', foldsCode: false })
})

describe('usage', () => {
  test('after a compact the old memory number goes', () => {
    const old = nextUsage({}, USAGE as never)
    expect(nextUsage(old, { context: { window: 1 }, rateLimits: [] } as never).memory).toBeUndefined()
  })

  test('a limit whose time is up reads empty', async ($, on) => {
    expect(freshAt({ fiveHour: { percent: 97, before: 90, resetsAt: NOON } }, NOON + 1).fiveHour).toEqual({ percent: 0, before: 97 })
    expect(freshAt({ fiveHour: { percent: 97, before: 90, resetsAt: NOON + FIVE_HOURS } }, NOON).fiveHour?.percent).toBe(97)
    const app = world(on)
    app.usage = { ...USAGE, rateLimits: [{ kind: 'five_hour', percentUsed: 97, resetsAt: new Date(NOON + 60_000).toISOString() }] }
    await begin($, app)
    expect(wordsOf(await drawn($, band()))).toContain('97%')
    await app.clock.advance(120_000)
    expect(wordsOf(await drawn($, band()))).not.toContain('97%')
  })
})

test('switched on after a start with it off, it has the right mode and time at once', async ($, on) => {
  const app = world(on, { prefs: { isOn: false } })
  app.app = 'dark'
  await begin($, app)
  await $.command.run({ command: 'skin', args: 'on' } as never)
  expect(app.store.get('room')).toMatchObject({ mode: 'dark' })
  expect(wordsOf(await drawn($, band()))).toContain('2h 43m')
})

describe('groups', () => {
  const calls = [call('Read', { file_path: '/a' }, 'x', { tool_use_id: 'a' }), call('Grep', { pattern: 'b' }, 'Error: no', { tool_use_id: 'b', isErrored: true })]
  const group = (over: Record<string, unknown>) => mountOf('ToolGroup', { calls, isExpanded: false, ...over }, 'g1')

  test('one with a failed call says so', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const words = wordsOf(await drawn($, group({ isCallsOnly: true })))
    expect(words).toContain('✕ 1 failed')
    // Its head has no tick: the first one belongs to the call that went well.
    expect(words.indexOf('✕ 1 failed')).toBeLessThan(words.indexOf('✓'))
  })

  test('the app leaves out a failed result, so the opened group holds the app\'s rows, which have it', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const bare = calls.map(({ output, ...one }) => (one.isErrored ? one : { ...one, output }))
    const tree = await drawn($, group({ calls: bare }))
    expect(wordsOf(tree)).toContain('✕ 1 failed')
    expect(partsOf(tree).filter(part => part.type === 'engine')).toHaveLength(1)
    expect(wordsOf(tree)).not.toContain('nothing printed')
  })

  test('one that lost its first calls is not counted wrong', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const cut = { ...(group({}) as unknown as Record<string, unknown>), requestId: 'group:older' } as never
    expect((await drawn($, cut)).type).toBe('engine')
  })
})

test('a coloured test summary counts its failures', () => {
  const output = { stdout: '\u001b[31m\u001b[1m3 failed\u001b[0m, \u001b[32m12 passed\u001b[0m in 0.52s', stderr: '' }
  expect(outcomeOf({ tool: 'Bash', input: { command: 'pytest' }, output, isRunning: false, isErrored: true, isInterrupted: false }).words).toBe('✕ 3 failed')
})

describe('very big results', () => {
  test('one long word is quick to colour', () => {
    const began = performance.now()
    expect(toned('q'.repeat(60_000)).map(piece => piece.text).join('')).toHaveLength(60_000)
    expect(performance.now() - began).toBeLessThan(200)
  })

  test('a long last line does not break the card', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const lines = [...Array.from({ length: 40 }, (_, at) => `line ${at}`), 'z'.repeat(150_000)]
    const card = await $.ui.mount(row('Bash', { command: 'x' }, { stdout: lines.join('\n'), stderr: '' }))
    await card.press({ key: 'c1-arrow' })
    const tree = await shown(card)
    expect(tree.type).toBe('Box')
    expect(JSON.stringify(tree).length).toBeLessThan(100_000)
  })

  test('a change of very long lines keeps its buttons', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const output = { filePath: '/a/b.txt', type: 'update', structuredPatch: [{ oldStart: 1, newStart: 1, lines: Array.from({ length: 200 }, () => `+${'w'.repeat(1900)}`) }] }
    expect(changeOf('Edit', output)?.added).toBe(200)
    const card = await $.ui.mount(row('Edit', { file_path: '/a/b.txt' }, output))
    await card.press({ key: 'c1-arrow' })
    const more = partsOf(await shown(card)).find(part => String(part.props.key ?? part.key).endsWith('-more'))
    if (more) await card.press({ key: String(more.props.key ?? more.key) })
    const tree = await shown(card)
    const labels = partsOf(tree).filter(part => part.type === 'Button').map(part => part.props.label)
    expect(labels).toContain('Copy only the new code')
    expect(JSON.stringify(tree).length).toBeLessThan(100_000)
  })
})

// The desktop app gives a drawing a result's text and no more.
describe('results as the app gives them', () => {
  const done = 'The file /a/cart.ts has been updated successfully.'
  const input = { file_path: '/a/cart.ts', old_string: 'a\nb', new_string: 'a\nc\nd' }

  test('an edit shows the change noted while it ran', async ($, on) => {
    const app = world(on)
    await begin($, app)
    app.result = { result: { filePath: '/a/cart.ts', structuredPatch: [{ oldStart: 41, oldLines: 2, newStart: 41, newLines: 3, lines: [' a', '-b', '+c', '+d'] }] } }
    await $.tool.run({ tool: 'Edit', tool_use_id: 'e1', ...input } as never)
    const card = await $.ui.mount(row('Edit', input, done, { tool_use_id: 'e1' }))
    await card.press({ key: 'e1-arrow' })
    const words = wordsOf(await shown(card))
    for (const word of ['+2', '−1', '41', '42']) expect(words).toContain(word)
  })

  test('without a note it shows what the input asked for, and claims no line numbers', () => {
    const change = changeFor('Edit', input, done)!
    expect(change).toMatchObject({ added: 2, removed: 1, isNew: false, hunks: [{ lines: [' a', '-b', '+c', '+d'] }] })
    expect(diffLines(change.hunks).every(line => line.old === undefined && line.now === undefined)).toBe(true)
    expect(changeFor('Write', { file_path: '/n', content: 'x\ny\n' }, 'File created successfully at: /n')).toMatchObject({ added: 2, isNew: true })
    expect(changeFor('Write', { file_path: '/n', content: 'x' }, 'The file /n has been updated successfully.')).toBeNull()
  })

  test('a read keeps its own line numbers', () => {
    expect(numberedOf('   41\tone\n   42\t\n   43\tthree\n\n<system-reminder>\nx\n</system-reminder>')).toEqual({ source: 'one\n\nthree', startLine: 41, after: '' })
    expect(numberedOf('File unchanged since last read')).toBeUndefined()
  })

  test('a search is a list without its heading', () => {
    expect(foundIn('Found 2 files\n/a/one.ts\n/a/two.ts')).toEqual({ lines: ['/a/one.ts', '/a/two.ts'], count: 2, notes: [], isPart: false })
    expect(foundIn('No matches found')?.lines).toEqual([])
    expect(foundIn('a.ts-1-x\na.ts:2:y\n--\nb.ts:9:y\n[Showing results with pagination = limit: 2]')).toEqual({ lines: ['a.ts-1-x', 'a.ts:2:y', 'b.ts:9:y'], count: 2, notes: ['Showing results with pagination = limit: 2'], isPart: false })
  })

  test('a call sent to the background, and an error in its wrapping', () => {
    const base = { tool: 'Bash', input: { command: 'x' }, isRunning: false, isErrored: false, isInterrupted: false }
    expect(outcomeOf({ ...base, output: 'Command running in background with ID: b7. Output is being written to: /x' }).words).toBe('✓ in the background')
    expect(textOf('<tool_use_error>File has not been read yet.</tool_use_error>')).toBe('File has not been read yet.')
  })

  test('pictures stay with the app, and so does their result', async ($, on) => {
    const app = world(on)
    await begin($, app)
    expect((await drawn($, row('Read', { file_path: '/a/b.png' }, 'x'))).type).toBe('engine')
    expect((await drawn($, row('Bash', { command: 'x' }, undefined))).type).toBe('engine')
    const shot = (id: string) => row('mcp__browser__shot', { x: 1 }, 'taken', { tool_use_id: id })
    // Not seen to run: whether it holds a picture is not known.
    expect((await drawn($, shot('p0'))).type).toBe('engine')
    app.result = { result: [{ type: 'text', text: 'taken' }, { type: 'image', source: {} }] }
    await $.tool.run({ tool: 'mcp__browser__shot', tool_use_id: 'p1', x: 1 } as never)
    expect((await drawn($, shot('p1'))).type).toBe('engine')
    expect(isHidden(await drawn($, result('mcp__browser__shot', 'taken', 'p1')))).toBe(false)
    app.result = { result: [{ type: 'text', text: 'sent' }] }
    await $.tool.run({ tool: 'mcp__browser__shot', tool_use_id: 'p2', x: 1 } as never)
    expect((await drawn($, shot('p2'))).type).toBe('Box')
  })
})

describe('replies and groups with more in them than usual', () => {
  test('all the words around a table are drawn, not only the first', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const tree = await drawn($, message(`Intro.\n\n${TABLE}\n\nMiddle.\n\n${TABLE}\n\nOutro.`))
    const parts = partsOf(tree)
    // The app fills one of its own drawings in a tree and leaves the others blank.
    expect(parts.filter(part => part.type === 'engine')).toHaveLength(0)
    expect(parts.filter(part => part.type === 'Markdown').map(part => part.props.text)).toEqual(['Intro.', 'Middle.', 'Outro.'])
  })

  test('a shell block, a picture, and what is switched off, stay the app\'s own beside a table', async ($, on) => {
    const app = world(on, { prefs: { hasCharts: false, hasMaths: false, hasAlerts: false } })
    await begin($, app)
    const fence = '```'
    const own = [`${fence}bash\nls\n${fence}`, `${fence}mermaid\ngraph TD\n${fence}`, `1. Run\n   ${fence}sh\n   ls\n   ${fence}`, '$$\nx^2\n$$', 'So $x^2$ grows.', '\\(x\\)', '![a](https://a.b/c.png)', '> [!NOTE]\n> Mind this.']
    for (const [at, words] of own.entries()) {
      const tree = await drawn($, message(`Intro.\n\n${TABLE}\n\n${words}\n\n${TABLE}\n\nOutro.`, `own${at}`))
      const parts = partsOf(tree)
      expect(parts.filter(part => part.type === 'engine').length, words).toBe(1)
      expect(parts.filter(part => part.type === 'Markdown').map(part => part.props.text), words).toEqual(['Intro.', 'Outro.'])
      // Two of them cannot both be the app's in one drawing, so the whole reply is.
      expect((await drawn($, message(`${words}\n\n${TABLE}\n\n${words}`, `two${at}`))).type, words).toBe('engine')
    }
    for (const words of ['It costs $5 and $6.', 'Set `$HOME$` first.', `${fence}bashful\nx`]) expect(needsApp(words), words).toBe(false)
  })

  test('names with underscores in a cell keep them', () => {
    expect(cellWords('mcp__github__search')).toBe('mcp__github__search')
    expect(cellWords('__bold__ word')).toBe('bold word')
  })

  test('a cut line is said to be cut, and no copy is promised that the app cannot give', async ($, on) => {
    expect(within(['x'.repeat(50_000)])).toMatchObject({ left: 0, isCut: true })
    expect(within(['x'])).toMatchObject({ left: 0, isCut: false })
    const app = world(on)
    await begin($, app)
    const open = async (id: string, text: string) => {
      const card = await $.ui.mount(row('WebFetch', { url: 'https://a.b' }, text, { tool_use_id: id }))
      await card.press({ key: `${id}-arrow` })
      await card.press({ key: `${id}-out-more` })
      return wordsOf(await shown(card))
    }
    const lines = Array.from({ length: 900 }, () => 'y'.repeat(100)).join('\n')
    expect(await open('t1', lines)).toContain('Copy takes all of it.')
    const cut = await open('t2', `${lines}\n[…truncated 10 of 90010 characters]`)
    expect(cut).toContain('The app passed on only the first part')
    expect(cut).not.toContain('Copy takes all of it.')
  })

  test('copying a long input takes all of it', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const card = await $.ui.mount(row('Write', { file_path: '/a', content: 'z'.repeat(30_000) }, 'The file /a has been updated successfully.'))
    await card.press({ key: 'c1-arrow' })
    await card.press({ key: 'c1-in-copy-none' })
    expect(app.copied[0]!.length).toBeGreaterThan(30_000)
  })

  const read = (id: string, over: Record<string, unknown> = {}) => call('Read', { file_path: `/${id}.txt` }, '1\tx', { tool_use_id: id, ...over })

  test('a group with a stopped call says so', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const words = wordsOf(await drawn($, mountOf('ToolGroup', { calls: [read('a'), read('b', { isInterrupted: true })], isExpanded: false }, 'g1')))
    expect(words).toContain('1 stopped')
    expect(words).not.toContain('✓')
  })

  test('a group of big reads, all open, still holds every call', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const big = Array.from({ length: 380 }, (_, at) => `${at + 1}\t${'w'.repeat(99)}`).join('\n')
    const ids = ['a', 'b', 'c', 'd']
    const ui = await $.ui.mount(mountOf('ToolGroup', { calls: ids.map(id => read(id, { output: big })), isExpanded: false }, 'g1'))
    await ui.press({ key: 'a-group-arrow' })
    for (const id of ids) {
      await ui.press({ key: `${id}-arrow` })
      await ui.press({ key: `${id}-out-more` })
    }
    const tree = await shown(ui)
    expect(tree.type).toBe('Box')
    expect(JSON.stringify(tree).length).toBeLessThan(100_000)
    for (const id of ids) expect(wordsOf(tree)).toContain(`${id}.txt`)
  })

  test('a line of code that looks like a named link does not turn the cards off', () => {
    expect(kinds('```ts\n[key: string]: number\n```\n\nBye')).toEqual(['code', 'words'])
  })

  test('a table stays a card while its last cell is still being typed', () => {
    const row = '| `Map<string>` | a<br>b |'
    for (let at = 1; at <= row.length; at += 1) expect(kinds(`${TABLE}\n${row.slice(0, at)}`), row.slice(0, at)).toEqual(['table'])
    // Once whole, a cell only the app can draw hands the table over.
    expect(kinds(`${TABLE}\n| 1 | $x_1$ |`)).toBeNull()
  })

  test('a picture is the app\'s from the start', async ($, on) => {
    const app = world(on)
    await begin($, app)
    expect((await drawn($, row('Read', { file_path: '/a/b.png' }, undefined, { isRunning: true }))).type).toBe('engine')
  })

  test('counts from an edit\'s input are right, or not given', () => {
    const edit = (old_string: string, new_string: string, more = {}) => changeFor('Edit', { file_path: '/a', old_string, new_string, ...more }, 'The file /a has been updated.')
    expect(edit('a\nb\nc', 'A\nb\nC')).toMatchObject({ added: 2, removed: 2 })
    expect(edit('a\n', '')).toMatchObject({ added: 0, removed: 1 })
    expect(edit('', 'a\nb\n')).toMatchObject({ added: 2, removed: 0 })
    expect(edit('a', 'b', { replace_all: true })?.isRough).toBe(true)
    expect(changeFor('Write', { file_path: '/n', content: '' }, 'File created successfully at: /n')).toMatchObject({ added: 0 })
  })

  test('failures of several packages add up', () => {
    expect(failedTests('# fail 0\n# fail 3')).toBe(3)
    expect(failedTests('10 examples, 0 failures\n4 examples, 2 failures')).toBe(2)
  })

  test('kept changes do not grow without end; an old one is shown from its input', async ($, on) => {
    const app = world(on)
    await begin($, app)
    app.result = { result: { filePath: '/a', structuredPatch: [{ oldStart: 7, oldLines: 1, newStart: 7, newLines: 1, lines: ['-a', `+${'b'.repeat(90_000)}`] }] } }
    const input = { file_path: '/a', old_string: 'a', new_string: 'b' }
    for (let at = 0; at < 24; at += 1) await $.tool.run({ tool: 'Edit', tool_use_id: `k${at}`, ...input } as never)
    const open = async (id: string) => {
      const card = await $.ui.mount(row('Edit', input, 'The file /a has been updated.', { tool_use_id: id }))
      await card.press({ key: `${id}-arrow` })
      const words = wordsOf(await shown(card))
      await card.unmount()
      return words
    }
    expect(await open('k23')).toContain('7')
    const old = await open('k0')
    expect(old).not.toContain('7')
    expect(old).toContain('+1')
  })
})

describe('calls and changes that did not go to plan', () => {
  test('only calls that become cards are listened to, so every other tool runs as before', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const tools = ['mcp__progress-tracker__steps', 'mcp__visualize__show_widget', 'mcp__ccd_session__start_session', 'Agent', 'TodoWrite', 'WebFetch', 'mcp__notion__search', 'Bash', 'Read']
    for (const tool of tools) await $.tool.run({ tool, tool_use_id: tool, command: 'ls', file_path: '/a' } as never)
    expect([...new Set(app.notedFor)]).toEqual(['mcp__notion__search', 'Bash', 'Read'])
  })

  const open = async ($: Engine, what: never, ...keys: string[]) => {
    const ui = await $.ui.mount(what)
    for (const key of keys) await ui.press({ key })
    const tree = await shown(ui)
    await ui.unmount()
    return wordsOf(tree)
  }

  test('failed test runs in a group count as open', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const output = `3 failed, 2 passed in 1.0s\n${Array.from({ length: 60 }, () => 'v'.repeat(1500)).join('\n')}`
    const calls = ['a', 'b', 'c', 'd'].map(id => call('Bash', { command: 'pytest' }, output, { tool_use_id: id }))
    const tree = await drawn($, mountOf('ToolGroup', { calls, isExpanded: false }, 'g1'))
    expect(JSON.stringify(tree).length).toBeLessThan(100_000)
    expect(partsOf(tree).some(part => part.props.key === 'd-out-copy-none')).toBe(true)
  })

  test('a bare carriage return in a file loses nothing', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const card = await $.ui.mount(row('Read', { file_path: '/a.log' }, '1\tstart\n2\t10%\r50%\n3\tend'))
    await card.press({ key: 'c1-arrow' })
    await card.press({ key: 'c1-out-copy-none' })
    expect(app.copied[0]).toBe('start\n10%50%\nend')
  })

  test('a read that the app cut says so once', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const text = `${Array.from({ length: 900 }, (_, at) => `${at + 1}\t${'y'.repeat(90)}`).join('\n')}\n[…truncated 10 of 90010 characters]`
    const words = await open($, row('Read', { file_path: '/a.log' }, text), 'c1-arrow', 'c1-out-more')
    expect(words).toContain('The app passed on only the first part')
    expect(words).not.toContain('Copy takes all of it.')
    expect(words).not.toContain('Also said')
  })

  test('matches are counted right', () => {
    expect(foundIn('a.ts:1:x\na.ts:2:y\n[…truncated 9 of 99 characters]')).toMatchObject({ count: 2, isPart: true })
    expect(foundIn('a.ts:3\nb.ts:5\n\nFound 8 total occurrences across 2 files.')).toMatchObject({ count: 8, lines: ['a.ts:3', 'b.ts:5'] })
    expect(foundIn('a.log-1-at 10:30:00 start\na.log:2:ERROR\na.log-3-at 10:30:05 end')?.count).toBe(1)
    expect(foundIn('2024-01-02.log:5:x\n2024-01-02.log:7:x')?.count).toBe(2)
    expect(foundIn('4-before\n5:match\n6-after')?.count).toBe(1)
  })

  test('a stopped edit claims no change', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const words = await open($, row('Edit', { file_path: '/a', old_string: 'q', new_string: 'r' }, 'The user said no.', { isInterrupted: true }), 'c1-arrow')
    expect(words).toContain('The user said no.')
    expect(words).not.toContain('+1')
  })

  test('tags, and shell blocks by other names, are the app\'s', () => {
    for (const words of ['<!-- note -->', '<details><summary>More</summary>', '```{.bash}\nls\n```']) expect(needsApp(words), words).toBe(true)
    for (const words of ['See <https://a.b>.', 'If a < b then c.', 'Use `<div>` here.']) expect(needsApp(words), words).toBe(false)
    for (const name of ['sh:deploy.sh', 'bash{1,3}', '{.bash}']) expect(kinds(`\`\`\`${name}\nls\n\`\`\``), name).toBeNull()
    expect(kinds('```shader\nx\n```')).toEqual(['code'])
  })

  test('a long line in a change is said to be cut', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const input = { file_path: '/a', old_string: 'q', new_string: 'r'.repeat(5000) }
    expect(await open($, row('Edit', input, 'The file /a has been updated.'), 'c1-arrow')).toContain('The end of a very long line is not drawn.')
  })

  test('a last line break that came or went gives no counts', () => {
    expect(changeFor('Edit', { file_path: '/a', old_string: '}', new_string: '}\n' }, 'The file /a has been updated.')?.isRough).toBe(true)
  })

  test('a table left to the app is left whole', () => {
    expect(kinds('| a | $x_1$ |\n|---|---|\n| 1 | 2 |\n| - | - |\n| 3 | 4 |')).toBeNull()
  })
})

import { describe, expect, test } from 'claude-code/testing'
import type { EngineInterface } from 'claude-code'
import type { Engine } from 'claude-code/testing'

import { paintOf, SKINS } from '../hooks/skins'
import { band, begin, beside, call, message, mountOf, NOON, pane, partsOf, row, USAGE, wordsOf, world } from './world'
import type { Part } from './world'

const LIGHT = paintOf(SKINS[0]!, 'light')
const DARK = paintOf(SKINS[0]!, 'dark')
const TABLE = '| Suite | Failed | Time |\n| --- | --- | --- |\n| cart | 0 | 1.2 |\n| login | 3 | 0.8 |'
const drawn = async ($: Engine, what: never) => {
  const ui = await $.ui.mount(what)
  const tree = JSON.parse(JSON.stringify(await ui.drawn())) as Part
  await ui.unmount()
  return tree
}
const isEngine = (tree: Part) => tree.type === 'engine'
const svgs = (tree: Part) => partsOf(tree).filter(part => part.type === 'Svg')
const buttons = (tree: Part) => partsOf(tree).filter(part => part.type === 'Button')
const run = (output: unknown, over: Record<string, unknown> = {}) => row('Bash', { command: 'npm test' }, output, over)

describe('what must hold in every chat', () => {
  test('light or dark goes by the app, not by the Mac', async ($, on) => {
    const app = world(on)
    app.mac = 'dark'
    await begin($, app)
    expect((await drawn($, run({ stdout: 'ok', stderr: '' }))).props.backgroundColor).toBe(LIGHT.card)
    // The app turns dark: the drawings follow within 30 seconds. The Mac is asked only when the app follows it.
    app.app = 'dark'
    await app.clock.advance(30_000)
    expect((await drawn($, run({ stdout: 'ok', stderr: '' }))).props.backgroundColor).toBe(DARK.card)
    expect(app.ran.some(argv => argv.includes('AppleInterfaceStyle'))).toBe(false)
    app.app = 'system'
    app.mac = 'light'
    await app.clock.advance(30_000)
    expect((await drawn($, run({ stdout: 'ok', stderr: '' }))).props.backgroundColor).toBe(LIGHT.card)
  })

  test('a row is in one font from end to end', async ($, on) => {
    const app = world(on)
    await begin($, app)
    expect(app.themes[0]).toMatchObject({ style: { Text: { fontFamily: ['mono'] }, ToolUse: { fontFamily: ['mono'] } } })
    const texts = partsOf(await drawn($, run({ stdout: '3 failed', stderr: '' }))).filter(part => part.type === 'Text')
    // A Text inside another takes its font.
    const inner = new Set(texts.flatMap(text => partsOf(text.children ?? [])))
    for (const text of texts) if (!inner.has(text)) expect(text.props.mono, wordsOf(text)).toBe(true)
  })

  test('copy icons stand under a table, clear of it', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const tree = await drawn($, message(TABLE))
    const card = partsOf(tree).find(part => part.props.key === 'm1:0')!
    const [frame, copies] = card.children as Part[]
    // Two rows, one under the other: the table whole, then its icons at the right.
    expect(card.props.flexDirection).toBe('column')
    expect(buttons(frame!)).toHaveLength(0)
    expect(copies!.props).toMatchObject({ width: '100%', justifyContent: 'flex-end' })
    expect(buttons(copies!).map(one => one.props.label)).toEqual(['Copy this table', 'Copy this table as plain text'])
    for (const part of partsOf(tree)) {
      expect(part.props.position).toBeUndefined()
      for (const side of ['marginTop', 'marginBottom', 'margin', 'marginY']) expect(part.props[side]).toBeUndefined()
    }
  })

  test('the header of a table touches its frame', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const frame = (partsOf(await drawn($, message(TABLE))).find(part => part.props.key === 'm1:0')!.children as Part[])[0]!
    // The app pads a Box with an outline unless the Box says otherwise.
    for (const pad of ['paddingX', 'paddingY', 'gap']) expect(frame.props[pad]).toBeUndefined()
    expect(frame.props).toMatchObject({ padding: 0, overflow: 'hidden', borderStyle: 'round', borderColor: LIGHT.border })
    expect((frame.children as Part[])[0]!.props).toMatchObject({ width: '100%', backgroundColor: LIGHT.head })
  })

  test('every picture states its size, so a redraw keeps your place in the chat', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const trees = [
      await drawn($, run({ stdout: 'ok', stderr: '' })), await drawn($, run(undefined, { isRunning: true })), await drawn($, message(TABLE)),
      await drawn($, band()), await drawn($, pane()), await drawn($, mountOf('Spinner', { word: 'Working', message: null, suffix: '…', mode: 'thinking' })),
    ]
    const all = trees.flatMap(svgs)
    expect(all.length).toBeGreaterThan(10)
    for (const { props } of all) {
      expect(typeof props.width).toBe('number')
      expect(typeof props.height).toBe('number')
      expect(props.source).toContain(`width="${props.width}" height="${props.height}"`)
    }
    // A finished card holds nothing that moves, so drawing it again shows the same thing.
    for (const { props } of svgs(trees[0]!)) expect(props.source).not.toContain('animation')
  })

  test('each settings tab is as tall as the others and stands in the same place', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const ui = await $.ui.mount(pane())
    const shape = async () => {
      const tree = JSON.parse(JSON.stringify(await ui.drawn())) as Part
      const places = (tree.children as Part[]).map(part => part.props.key)
      return { places, props: partsOf(tree).find(part => part.props.key === 'settings')!.props }
    }
    const first = await shape()
    expect(first.props).toMatchObject({ height: 16, overflow: 'hidden' })
    for (const id of ['usage', 'replies', 'tools', 'colour', 'app']) {
      await ui.press({ key: `group-${id}` })
      expect(await shape()).toEqual(first)
    }
  })

  test('in a narrow chat cards take the whole width, and only the target gives way', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const tree = await drawn($, row('Bash', { command: `echo ${'long '.repeat(80)}` }, 'Exit code 1\n3 failed, 9 passed in 0.5s', { isErrored: true }))
    expect(tree.props.width).toBe('100%')
    const words = partsOf(tree).find(part => part.type === 'Text' && wordsOf(part) === '✕ 3 failed')
    expect(words?.props).toMatchObject({ weight: 'bold', color: LIGHT.error })
    const holders = partsOf(tree).filter(part => part.type === 'Box' && ((part.children ?? []) as Part[]).some(child => child?.type === 'Text' && child.props.wrap === 'truncate-end'))
    expect(holders.map(box => [box.props.flexShrink, box.props.minWidth])).toEqual([[1, 0]])
    const strip = await drawn($, band({ bodyColumns: 40 }))
    expect((strip.children as Part[])[0]!.props).toMatchObject({ flexGrow: 1, minWidth: 0, flexWrap: 'wrap' })
  })

  test('a command goes by what it does, and is whole once its card is open', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const input = { command: 'cd /elsewhere && mkdir -p notes\nprintf hi > notes/a.txt', description: 'Create the notes file' }
    const ways: [string, unknown, Record<string, unknown>][] = [['done', 'ok', {}], ['busy', undefined, { isRunning: true }], ['failed', 'Exit code 1\nno room', { isErrored: true }]]
    for (const [id, output, over] of ways) {
      const ui = await $.ui.mount(row('Bash', input, output, { tool_use_id: id, ...over }))
      const now = async () => JSON.stringify(await ui.drawn())
      expect(await now(), id).toContain('Create the notes file')
      if (id !== 'failed') {
        expect(await now(), id).not.toContain('mkdir')
        await ui.press({ key: `${id}-arrow` })
      }
      for (const part of ['Create the notes file', 'cd /elsewhere', 'mkdir -p notes', 'notes/a.txt']) expect(await now(), `${id}: ${part}`).toContain(part)
    }
  })

  test('the strip is as tall while Claude works as before', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const [idle, busy] = [await drawn($, band()), await drawn($, band({ isWorking: true }))]
    const place = (tree: Part) => partsOf(tree).find(part => part.props.key === 'compact-place')!
    expect(place(idle).props).toEqual(place(busy).props)
    expect(place(idle).props).toMatchObject({ width: 10, height: 1.5, flexShrink: 0 })
    expect(buttons(place(idle))).toHaveLength(1)
    expect(buttons(place(busy))).toHaveLength(0)
    const others = (tree: Part) => (tree.children as Part[]).filter(part => part.props.key !== 'compact-place')
    // A press gets a new number each time it is drawn.
    const plain = (parts: Part[]) => JSON.stringify(parts, (key, value) => (key === 'press' ? undefined : value))
    expect(plain(others(busy))).toBe(plain(others(idle)))
  })

  test('nothing is drawn above the message box while usage is folded away', async ($, on) => {
    const app = world(on)
    await begin($, app)
    // The icon has a place, so nothing needs saying.
    expect(isEngine(await drawn($, beside()))).toBe(true)
    const ui = await $.ui.mount(band())
    await ui.press({ key: 'hide' })
    expect(isEngine((await ui.drawn()) as never)).toBe(true)
    expect(app.toasts).toEqual([])
    // Hidden in this chat only: the choice for the next ones is as it was.
    expect(app.store.get('prefs')).toMatchObject({ startsHidden: false })
    // Nor one before the first reading.
    app.usage = { context: { windowTokens: 1 }, rateLimits: [] }
  })
})

test('every outline states its padding, so the app adds none of its own', async ($, on) => {
  const app = world(on)
  await begin($, app)
  const trees = [
    await drawn($, run('Exit code 1\n3 failed in 0.5s', { isErrored: true })), await drawn($, message(TABLE)), await drawn($, message('```ts\nconst a = 1\n```')),
    await drawn($, band()), await drawn($, pane()),
  ]
  const outlined = trees.flatMap(partsOf).filter(part => part.props.borderStyle !== undefined)
  expect(outlined.length).toBeGreaterThan(15)
  for (const part of outlined) expect(part.props.padding).toBeDefined()
})

describe('the hidden strip', () => {
  const FRESH = { prefs: { startsHidden: undefined } }
  const click = async ($: Engine, app: ReturnType<typeof world>) => {
    const ui = await $.ui.mount(beside())
    await (ui as unknown as { pointer: (event: object) => Promise<void> }).pointer({ type: 'down', button: 'left', x: 1, y: 0 })
    await app.clock.advance(50)
    await ui.unmount()
  }
  const hasIcon = async ($: Engine) => !isEngine(await drawn($, beside()))
  const hasBand = async ($: Engine) => !isEngine(await drawn($, band()))

  test('a new chat starts with nothing in the row, and only the icon', async ($, on) => {
    const app = world(on, FRESH)
    await begin($, app)
    expect(await hasBand($)).toBe(false)
    const icon = await drawn($, beside())
    expect(partsOf(icon).find(part => part.props.position)?.props).toMatchObject({ position: 'absolute', anchor: 'above', right: 0 })
    await app.clock.advance(60_000)
    expect(app.toasts).toEqual([])
  })

  test('a click on the icon opens it, the arrow hides it again, and both are kept with the chat', async ($, on) => {
    const app = world(on, FRESH)
    await begin($, app)
    await click($, app)
    expect([await hasBand($), await hasIcon($)]).toEqual([true, false])
    expect(app.kept).toEqual(['strip'])
    // The next new chat knows nothing of it.
    expect(app.store.get('prefs')).toEqual({ startsHidden: undefined })
    const ui = await $.ui.mount(band())
    await ui.press({ key: 'hide' })
    await ui.unmount()
    expect([await hasBand($), await hasIcon($)]).toEqual([false, true])
    expect(app.kept).toEqual(['strip', 'strip'])
  })

  test('the icon turns amber from 75% and red from 90%', async ($, on) => {
    const app = world(on, FRESH)
    await begin($, app)
    const color = async (percent: number) => {
      await $.session.measure({ ...USAGE, rateLimits: [{ kind: 'five_hour', percentUsed: percent }], changed: ['rateLimits'] } as never)
      return partsOf(await drawn($, beside())).find(part => part.props.key === 'strip-back')!.props.props
    }
    expect(await color(74)).toMatchObject({ color: LIGHT.accent })
    expect(await color(75)).toMatchObject({ color: LIGHT.warning })
    expect(await color(90)).toMatchObject({ color: LIGHT.error })
  })

  test('with no room for the icon, a message names the command, once and not in every chat', async ($, on) => {
    const app = world(on, FRESH)
    await begin($, app)
    await drawn($, beside({ floatRows: 0 }))
    await drawn($, band())
    await app.clock.advance(30_000)
    expect(app.toasts).toEqual(['Usage is folded away. /skin strip shows it.'])
    expect(app.store.get('told')).toBe(true)
    await app.clock.advance(60_000)
    const ask = async () => (await $.command.run({ command: 'skin', args: 'strip' } as never)).text
    expect(await ask()).toBe('Usage is showing in this chat.')
    expect(await hasBand($)).toBe(true)
    expect(await ask()).toContain('/skin strip shows it again')
    expect(await hasBand($)).toBe(false)
    expect(app.toasts).toHaveLength(1)
  })

  test('a later chat with no room for the icon says nothing more', async ($, on) => {
    const app = world(on, { ...FRESH, told: true })
    await begin($, app)
    await drawn($, beside({ floatRows: 0 }))
    await drawn($, band())
    await app.clock.advance(30_000)
    expect(app.toasts).toEqual([])
  })

  test('how a chat starts is for the next chat: this one stays as it is', async ($, on) => {
    const app = world(on, FRESH)
    await begin($, app)
    const ui = await $.ui.mount(pane())
    await ui.press({ key: 'group-usage' })
    await ui.press({ key: 'turn-startsHidden' })
    expect(app.store.get('prefs')).toMatchObject({ startsHidden: false })
    expect([await hasBand($), await hasIcon($)]).toEqual([false, true])
    // Nor does a change made in another chat move this one.
    app.store.set('prefs', { startsHidden: true })
    await app.clock.advance(30_000)
    expect(await hasBand($)).toBe(false)
  })

  test('with the strip switched off there is no icon, and the command brings it back', async ($, on) => {
    const app = world(on, { prefs: { startsHidden: true, hasStrip: false } })
    await begin($, app)
    expect([await hasBand($), await hasIcon($)]).toEqual([false, false])
    await $.command.run({ command: 'skin', args: 'strip' } as never)
    expect(await hasBand($)).toBe(true)
  })
})

describe('tool rows', () => {
  test('passed, failed, stopped and running', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const fine = await drawn($, run({ stdout: 'all good', stderr: '' }))
    expect(wordsOf(fine)).toContain('✓')
    expect(partsOf(fine)[1]!.props.backgroundColor).toBe(LIGHT.run)
    // Closed when it went well, open by itself when it failed.
    expect(wordsOf(fine)).not.toContain('all good')
    const bad = await drawn($, run('Exit code 1\n3 failed, 9 passed in 0.5s', { isErrored: true, tool_use_id: 'c2' }))
    expect(wordsOf(bad)).toContain('✕ 3 failed')
    expect(wordsOf(bad)).toContain('9')
    expect(bad.props.borderColor).toBe(LIGHT.error)
    expect(partsOf(bad)[1]!.props.backgroundColor).toBe(LIGHT.error)
    expect(wordsOf(await drawn($, run('stopped', { isInterrupted: true, isErrored: true, tool_use_id: 'c3' })))).toContain('stopped')
    const busy = await drawn($, run(undefined, { isRunning: true, tool_use_id: 'c4' }))
    expect(svgs(busy)[0]!.props.source).toContain('animation:r')
    expect(wordsOf(busy)).not.toContain('✓')
  })

  test('the arrow opens and closes the details, and the app\'s own result block stays away', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const ui = await $.ui.mount(run({ stdout: 'all good', stderr: '' }))
    await ui.press({ key: 'c1-arrow' })
    expect(wordsOf(await ui.drawn())).toContain('all good')
    await ui.press({ key: 'c1-out-copy-none' })
    expect(app.copied).toEqual(['all good'])
    expect(app.toasts).toEqual(['Output copied'])
    await ui.press({ key: 'c1-arrow' })
    expect(wordsOf(await ui.drawn())).not.toContain('all good')
    expect((await drawn($, mountOf('ToolResult', { tool_use_id: 'c1', tool: 'Bash', output: { stdout: 'all good', stderr: '' }, isErrored: false }))).props.display).toBe('none')
  })

  test('agents, plans, to-dos, questions, the app\'s own tools and pictures keep the app\'s look', async ($, on) => {
    const app = world(on)
    await begin($, app)
    for (const tool of ['Agent', 'Task', 'TodoWrite', 'ExitPlanMode', 'AskUserQuestion', 'WrapUp', 'mcp__ccd_turn__wrap_up', 'mcp__visualize__show_widget']) {
      expect(isEngine(await drawn($, row(tool, {}, { ok: true }))), tool).toBe(true)
      expect(isEngine(await drawn($, mountOf('ToolResult', { tool_use_id: 'c1', tool, output: { ok: true }, isErrored: false }))), tool).toBe(true)
    }
    const picture = { type: 'image', file: { base64: 'x', type: 'image/png' } }
    expect(isEngine(await drawn($, row('Read', { file_path: '/a.png' }, picture)))).toBe(true)
    expect(isEngine(await drawn($, mountOf('ToolResult', { tool_use_id: 'c1', tool: 'Read', output: picture, isErrored: false })))).toBe(true)
  })

  test('an edit: counts, both line numbers, and the file name green when it is new', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const patch = { filePath: '/a/cart.ts', structuredPatch: [{ oldStart: 4, oldLines: 2, newStart: 4, newLines: 3, lines: [' a', '-b', '+c', '+d'] }] }
    app.result = { result: { type: 'create', filePath: '/a/new.ts', content: 'x', structuredPatch: [] } }
    app.tookMs = 12_000
    const wrote = $.tool.run({ tool: 'Write', tool_use_id: 'w1', file_path: '/a/new.ts', content: 'x' } as never)
    await app.clock.advance(12_000)
    await wrote
    const made = await drawn($, row('Read', { file_path: '/a/new.ts' }, 'x', { tool_use_id: 'w1' }))
    const name = partsOf(made).find(part => part.type === 'Text' && part.props.wrap === 'truncate-end')
    expect(name?.props.color).toBe(LIGHT.good)
    expect(wordsOf(made)).toContain('12s')
    const ui = await $.ui.mount(row('Edit', { file_path: '/a/cart.ts', old_string: 'b', new_string: 'c\nd' }, patch, { tool_use_id: 'e1' }))
    expect(wordsOf(await ui.drawn())).toContain('+2')
    expect(partsOf(await ui.drawn()).find(part => part.props.wrap === 'truncate-end')?.props.color).toBe(LIGHT.warning)
    await ui.press({ key: 'e1-arrow' })
    const grounds = partsOf(await ui.drawn()).map(part => part.props.backgroundColor)
    expect(grounds.filter(ground => ground === LIGHT.added)).toHaveLength(2)
    expect(grounds.filter(ground => ground === LIGHT.removed)).toHaveLength(1)
    await ui.press({ key: 'e1-out-copy-plus' })
    expect(app.copied).toEqual(['c\nd'])
  })

  const reads = [
    call('Read', { file_path: '/a/one.ts' }, '1\tone', { tool_use_id: 'r1' }), call('Read', { file_path: '/a/two.ts' }, '1\ttwo', { tool_use_id: 'r2' }),
    call('Grep', { pattern: 'coupon' }, { mode: 'content', content: 'a.ts:4:coupon', numFiles: 1 }, { tool_use_id: 'r3' }),
  ]
  const group = (over: Record<string, unknown> = {}) => mountOf('ToolGroup', { calls: reads, isActive: false, isExpanded: false, isCallsOnly: true, ...over }, 'g1')

  test('a first step into a folder is left out only where the chat was in it when the command ran', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const command = 'cd /till && rm -rf dist'
    const run = (id: string, over: Record<string, unknown> = {}) => $.tool.run({ tool: 'Bash', tool_use_id: id, command, ...over } as never)
    const hasStep = async (id: string, isRunning = false) => {
      const one = isRunning ? { ...call('Bash', { command }, undefined, { tool_use_id: id }), isRunning } : call('Bash', { command }, 'ok', { tool_use_id: id })
      const alone = wordsOf(await drawn($, mountOf('ToolUse', one, id)))
      expect(alone).toContain('rm -rf dist')
      if (!isRunning) return alone.includes('cd /till')
      const bundled = wordsOf(await drawn($, mountOf('ToolGroup', { calls: [reads[0], one], isActive: true, isExpanded: false, isCallsOnly: true }, 'g2')))
      expect(bundled).toContain('rm -rf dist')
      expect(bundled.includes('cd /till')).toBe(alone.includes('cd /till'))
      return alone.includes('cd /till')
    }
    await run('c1')
    expect(await hasStep('c1')).toBe(true)
    app.root = '/till'
    await $.turn.start({ text: 'go', turnId: 't9' })
    // The old row still says where it ran.
    expect(await hasStep('c1')).toBe(true)
    await run('c2')
    expect(await hasStep('c2')).toBe(false)
    // One that ran unseen, and one of a helper, which may be in a folder of its own.
    expect(await hasStep('c3')).toBe(true)
    await run('c4', { agentId: 'a1' })
    expect(await hasStep('c4')).toBe(true)
    // While it runs, and after the chat moves on in the middle of it.
    app.tookMs = 5000
    const going = run('c5')
    await app.clock.advance(1000)
    expect(await hasStep('c5', true)).toBe(false)
    app.root = '/shop'
    await app.clock.advance(4000)
    await going
    expect([await hasStep('c5'), await hasStep('c2'), await hasStep('c1')]).toEqual([false, false, true])
  })

  test('reads and searches in a row share a card that opens', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const ui = await $.ui.mount(group())
    expect(wordsOf(await ui.drawn())).toContain('2 reads, 1 search')
    expect(wordsOf(await ui.drawn())).not.toContain('one.ts')
    await ui.press({ key: 'r1-group-arrow' })
    expect(wordsOf(await ui.drawn())).toContain('one.ts')
    await ui.press({ key: 'r1-arrow' })
    expect(partsOf(await ui.drawn()).some(part => part.type === 'Code')).toBe(true)
  })

  test('a group with a call the app keeps, or with folding off, is the app\'s', async ($, on) => {
    const app = world(on, { prefs: { foldsCalls: false } })
    await begin($, app)
    expect(isEngine(await drawn($, group()))).toBe(true)
  })
})

describe('replies', () => {
  test('words stay the app\'s, tables and code become cards, in order', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const tree = await drawn($, message(`Hello\n\n${TABLE}\n\n\`\`\`ts\nconst a = 1\n\`\`\`\n\nBye`))
    expect((tree.children as Part[]).map(part => part.props.key ?? part.props.text)).toEqual(['Hello', 'm1:1', 'm1:2', 'Bye'])
    // Nothing to redraw: the app's own message, untouched.
    expect(isEngine(await drawn($, message('Only words.')))).toBe(true)
    expect(isEngine(await drawn($, message('```bash\nls\n```')))).toBe(true)
  })

  test('numbers on the right, and a nought under Failed in green', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const cells = partsOf(await drawn($, message(TABLE))).filter(part => part.type === 'Box' && String(part.props.width).endsWith('%') && part.props.justifyContent)
    const nought = cells.find(cell => wordsOf(cell).trim() === '0')!
    expect(nought.props.justifyContent).toBe('flex-end')
    expect((nought.children as Part[])[0]!.props.color).toBe(LIGHT.good)
  })

  test('long code folds; copy takes all of it', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const code = Array.from({ length: 40 }, (_, at) => `line ${at + 1}`).join('\n')
    const ui = await $.ui.mount(message(`\`\`\`ts\n${code}\n\`\`\``))
    const shown = async () => String(partsOf(await ui.drawn()).find(part => part.type === 'Code')?.props.source).split('\n').length
    expect(await shown()).toBe(30)
    expect(wordsOf(await ui.drawn())).toContain('10 more')
    await ui.press({ key: 'm1:0-copy-none' })
    expect(app.copied).toEqual([code])
    await ui.press({ key: 'm1:0-more' })
    expect(await shown()).toBe(40)
  })

  test('tables as the app draws them, or as text to select', async ($, on) => {
    const app = world(on, { prefs: { tables: 'plain' } })
    await begin($, app)
    expect(isEngine(await drawn($, message(TABLE)))).toBe(true)
    app.store.set('prefs', { tables: 'select' })
    await app.clock.advance(30_000)
    expect(partsOf(await drawn($, message(TABLE))).find(part => part.type === 'Markdown')).toBeDefined()
  })
})

describe('the usage strip', () => {
  test('three meters with names, bars, numbers and notes', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const tree = await drawn($, band())
    const words = wordsOf(tree)
    expect(words).toContain('Memory 62% 5-hour 41% ↻ 2h 43m Week 30% ↻ 3d 0h')
    expect(svgs(tree).slice(0, 3).map(one => one.props.alt)).toEqual(['Chat memory, 62 percent used', '5-hour limit, 41 percent used', 'Weekly limit, 30 percent used'])
    expect(words).not.toContain('Daybreak')
  })

  test('each meter has the colour of its level, and Compact stands out once memory fills up', async ($, on) => {
    const app = world(on)
    app.usage = { context: { percent: 76 }, rateLimits: [{ kind: 'five_hour', percentUsed: 80, resetsAt: new Date(NOON + 60_000).toISOString() }, { kind: 'seven_day', percentUsed: 95 }] }
    await begin($, app)
    const tree = await drawn($, band())
    const color = (words: string) => partsOf(tree).find(part => part.type === 'Text' && wordsOf(part) === words)?.props.color
    expect([color('76%'), color('80%'), color('95%')]).toEqual([LIGHT.warning, LIGHT.warning, LIGHT.error])
    expect(color('Compact')).toBe(LIGHT.onAccent)
    const ui = await $.ui.mount(band())
    await ui.press({ key: 'compact' })
    expect(app.compacted).toBe(1)
  })

  test('bars slide when a number changes, not when the minutes count down', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const bars = async () => svgs(await drawn($, band())).slice(0, 3).map(one => one.props.source)
    const before = await bars()
    await app.clock.advance(60_000)
    expect(await bars()).toEqual(before)
    await $.session.measure({ ...USAGE, context: { ...USAGE.context, percent: 66 }, changed: ['context'] } as never)
    const after = await bars()
    expect(after[0]).not.toBe(before[0])
    expect(after.slice(1)).toEqual(before.slice(1))
  })
})

describe('settings', () => {
  test('the command: open, switch, off, on, and an unknown name', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const ask = async (args: string) => (await $.command.run({ command: 'skin', args } as never)).text
    expect(await ask('')).toContain('panel beside the chat')
    expect(app.opened).toEqual(['look'])
    expect(await ask('Tokyo Bright')).toBe('Tokyo Bright is on.')
    expect(app.themes).toHaveLength(2)
    expect(await ask('off')).toContain('/skin on')
    expect(app.cleared).toBe(1)
    for (const what of [run({ stdout: 'x', stderr: '' }), message(TABLE), band(), beside()]) expect(isEngine(await drawn($, what))).toBe(true)
    expect(await ask('strip')).toBe('There is no strip without the skin. /skin on switches it on.')
    await ask('on')
    // Off and back on keeps the skin that was chosen.
    expect((await drawn($, run({ stdout: 'x', stderr: '' }))).props.backgroundColor).toBe(paintOf(SKINS[1]!, 'light').card)
    expect(await ask('Midnight')).toBe('There is no skin called "midnight". There is Daybreak, Tokyo Bright, Sea Chart, High Tide, Greenhouse, Kingfisher and Lanternfish.'.replace('midnight', 'Midnight'))
  })

  test('the panel: all skins on one page, each in its own colours, and every setting is kept', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const ui = await $.ui.mount(pane())
    expect((await ui.findAll({ type: 'Button' })).map(one => one.props.label)).toEqual(expect.arrayContaining(SKINS.slice(1).map(({ name }) => `Use ${name}`)))
    await ui.press({ key: 'use-tokyo-bright' })
    expect((app.store.get('prefs') as { skin: string }).skin).toBe('tokyo-bright')
    for (const [group, keys] of [['app', ['hasColors', 'hasMono', 'isCalm']], ['usage', ['hasStrip', 'startsHidden', 'hasTimeLeft', 'hasCompact']], ['replies', ['hasCopy', 'foldsCode']], ['tools', ['foldsCalls', 'opensGroups']]] as const) {
      await ui.press({ key: `group-${group}` })
      for (const key of keys) {
        const before = (app.store.get('prefs') as Record<string, boolean>)[key]
        await ui.press({ key: `turn-${key}` })
        expect((app.store.get('prefs') as Record<string, boolean>)[key], key).toBe(!before)
      }
    }
    await ui.press({ key: 'group-colour' })
    await ui.press({ key: 'role-run' })
    await ui.input({ key: 'tint', text: '00aa55' })
    expect(app.store.get('prefs')).toMatchObject({ tint: { role: 'run', color: '#00aa55' } })
  })

  test('a style the app does not know is left out, and the colours still come', async ($, on) => {
    const app = world(on)
    app.refusesStyle = true
    await begin($, app)
    expect(app.themes).toHaveLength(1)
    expect('style' in app.themes[0]!).toBe(false)
  })

  test('nothing moves with Keep still on, or when the Mac asks for less motion', async ($, on) => {
    const app = world(on)
    app.still = true
    await begin($, app)
    for (const what of [run(undefined, { isRunning: true }), band(), mountOf('Spinner', { word: 'Working', message: null, suffix: '…', mode: 'thinking' })])
      for (const { props } of svgs(await drawn($, what))) expect(props.source).not.toContain('animation')
  })
})

describe('alongside others', () => {
  test('the terminal is left alone', async ($, on) => {
    const app = world(on)
    app.surfaces = ['terminal']
    await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
    await app.clock.advance(60_000)
    expect([app.themes.length, app.commands.length, app.ran.length]).toEqual([0, 0, 0])
  })

  const other = {
    name: 'other',
    register(on: never) {
      for (const component of ['ToolUse', 'AssistantMessage', 'Spinner'])
        (on as (...args: unknown[]) => void)('ui.render', { component }, ($: never, e: never) => {
          const { Text } = ($ as EngineInterface).ui.resolve(e as { surface: 'desktop'; component: 'ToolUse' })
          return <Text>theirs</Text>
        })
    },
  }
  test("another mod's drawing beneath stays as it is", { plugins: [other as never] }, async ($, on) => {
    const app = world(on)
    await begin($, app)
    for (const what of [run({ stdout: 'x', stderr: '' }), message(TABLE)]) expect(wordsOf(await drawn($, what)) || 'engine').toMatch(/theirs|engine/)
  })

  test('an indicator for each kind of work, in its own colour', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const seen = new Set<string>()
    for (const [mode, words] of [['thinking', 'Claude is thinking'], ['tool-use', 'A tool is at work'], ['responding', 'Writing'], ['requesting', 'No answer yet']] as const) {
      const tree = await drawn($, mountOf('Spinner', { word: 'Working', message: null, suffix: '…', mode }))
      expect(svgs(tree)[0]!.props.alt).toBe(words)
      seen.add(/(?:stroke|fill)="(#[0-9a-f]{6})"/.exec(String(svgs(tree)[0]!.props.source))![1]!)
      expect(partsOf(tree).some(isEngine)).toBe(true)
    }
    expect(seen.size).toBe(4)
  })
})

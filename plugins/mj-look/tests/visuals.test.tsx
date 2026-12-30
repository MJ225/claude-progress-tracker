// Alerts, tasks, changes, colours, inline code, command answers, the page of samples, and skins of one's own.
import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { contrast } from '../hooks/color'
import { piecesOf } from '../hooks/commands'
import { asSkin, builtFrom, sharedIn, sharedText, tinted } from '../hooks/own'
import { appColors, paintOf, SKINS } from '../hooks/skins'
import type { Skin } from '../hooks/skins'
import { VISUALS } from './samples'
import { begin, message, mountOf, pane, partsOf, wordsOf, world } from './world'
import type { Part } from './world'

const LIGHT = paintOf(SKINS[0]!, 'light')
const drawn = async ($: Engine, what: never) => {
  const ui = await $.ui.mount(what)
  const tree = JSON.parse(JSON.stringify(await ui.drawn())) as Part
  await ui.unmount()
  return tree
}
const alts = (tree: Part) => partsOf(tree).filter(part => part.type === 'Svg').map(part => String(part.props.alt))
const buttons = (tree: Part) => partsOf(tree).filter(part => part.type === 'Button')
const look = async ($: Engine, args: string) => (await $.command.run({ command: 'look', args } as never)).text

describe('in a reply', () => {
  test('five alerts, each with a bold name in a colour of its own', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const names = partsOf(await drawn($, message(VISUALS.alerts!))).filter(part => part.type === 'Text' && part.props.weight === 'bold')
    expect(names.map(wordsOf)).toEqual(['Note', 'Tip', 'Important', 'Warning', 'Caution'])
    expect(new Set(names.map(name => name.props.color)).size).toBe(5)
    expect([names[1]!.props.color, names[3]!.props.color, names[4]!.props.color]).toEqual([LIGHT.good, LIGHT.warning, LIGHT.error])
  })

  test('a quote that is no alert stays the app\'s', async ($, on) => {
    const app = world(on)
    await begin($, app)
    expect((await drawn($, message('> [!HELLO]\n> just a quote'))).type).toBe('engine')
  })

  test('tasks: boxes, a count, and done ones in the quiet colour', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const tree = await drawn($, message(VISUALS.tasks!))
    expect(wordsOf(tree)).toContain('3 to do')
    expect(wordsOf(tree)).toContain('2 of 5 ticked')
    expect(alts(tree).filter(alt => alt === 'Done')).toHaveLength(2)
    expect(alts(tree).filter(alt => alt === 'To do')).toHaveLength(3)
    const text = (words: string) => partsOf(tree).find(part => part.type === 'Text' && wordsOf(part).trim() === words)!.props.color
    expect([text('Paint the walls'), text('Hang the lamps')]).toEqual([LIGHT.quiet, LIGHT.text])
  })

  test('a change gets the edit card, and copies as a whole or only what is new', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const ui = await $.ui.mount(message(VISUALS.change!))
    const tree = JSON.parse(JSON.stringify(await ui.drawn())) as Part
    expect(wordsOf(tree)).toContain('total.ts +2 −1')
    const plus = buttons(tree).find(button => button.props.label === 'Copy only the new code')!
    await ui.press({ key: String(plus.key ?? plus.props.key) })
    expect(app.copied[0]).toContain('const off = cart.sum')
    expect(app.copied[0]).not.toContain('cart.sum - cart.coupon\n')
    await ui.unmount()
  })

  test('a dot beside a colour in a table, one for each', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const sources = partsOf(await drawn($, message(VISUALS.colours!))).filter(part => part.type === 'Svg').map(part => String(part.props.source))
    for (const color of ['#007939', '#fff9ee', '#b64d03', '#006a80']) expect(sources.some(source => source.toLowerCase().includes(color))).toBe(true)
  })

  for (const [code, color] of [['skin', LIGHT.accent], ['red', LIGHT.error]] as const)
    test(`code among words, ${code}`, async ($, on) => {
      const app = world(on, { prefs: { code } })
      await begin($, app)
      const tree = await drawn($, message(VISUALS.code!))
      expect(partsOf(tree).find(part => part.type === 'Text' && wordsOf(part) === 'npm test')!.props.color).toBe(color)
      expect(wordsOf(tree)).not.toContain('`')
    })
  test('code among words, the app\'s way', async ($, on) => {
    const app = world(on, { prefs: { code: 'app' } })
    await begin($, app)
    expect((await drawn($, message(VISUALS.code!))).type).toBe('engine')
  })

  test('the terminal is left alone', async ($, on) => {
    const app = world(on)
    app.surfaces = ['terminal']
    await begin($, app)
    for (const text of Object.values(VISUALS)) expect((await drawn($, { ...(message(text) as object), surface: 'terminal' } as never)).type).toBe('engine')
  })
})

describe('answers of the app\'s commands', () => {
  const answer = (command: string, text: string, isErrored = false) => mountOf('CommandOutput', { command, args: '', text, isErrored }, 'o1')
  const FIGURES = 'Chats this week:  9\nLongest one:      2h 05m'
  test('pairs line up, tables are tables', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const figures = wordsOf(await drawn($, answer('stats', FIGURES)))
    for (const words of ['/stats', 'Chats this week', '9', '2h 05m']) expect(figures).toContain(words)
    const context = await drawn($, answer('context', '| Category | Tokens |\n| --- | --- |\n| Messages | 52k |'))
    expect(buttons(context).map(button => button.props.label)).toContain('Copy this table')
    const headed = wordsOf(await drawn($, answer('context', '## Where it went\n\n| Category | Tokens |\n| --- | --- |\n| Messages | 52k |')))
    expect(headed).toContain('Where it went')
    expect(headed).not.toContain('##')
  })
  test('a paragraph is figures or it is not, and a list stays a list', () => {
    expect(piecesOf('Total cost:  $0.55\n**Time:** 6m 20s\nBy model:\n    big one:  1.3k in, 2k out')).toEqual([{ kind: 'figures', figures: [{ name: 'Total cost', value: '$0.55' }, { name: 'Time', value: '6m 20s' }, { name: 'By model', value: '' }, { name: 'big one', value: '1.3k in, 2k out' }] }])
    const points = '- Bread: sold\n- Cake: left'
    const both = piecesOf(`${points}\n\n| a | b |\n| --- | --- |\n| 1 | 2 |`)!
    expect(both.map(piece => piece.kind)).toEqual(['words', 'table'])
    expect(both[0]).toEqual({ kind: 'words', text: points })
    // A sentence among them, one figure alone, an address or a clock's time makes no figures.
    for (const text of ['Bread: 4\nCake: 5\nThat is all there was today.', 'Bread: 4', 'https://e.x/a\nhttps://e.x/b', 'at 12:30\nat 13:30', '1. Bread: 4\n2. Cake: 5']) expect(piecesOf(text), text).toBeNull()
    expect(piecesOf('## Today\nBread: 4\nCake: 5\n\nCome again.')!.map(piece => piece.kind)).toEqual(['heading', 'figures', 'words'])
  })
  test('an error, a plain sentence, and all of it when switched off, are the app\'s', async ($, on) => {
    const app = world(on)
    await begin($, app)
    expect((await drawn($, answer('stats', FIGURES, true))).type).toBe('engine')
    expect((await drawn($, answer('model', 'Set model to opus'))).type).toBe('engine')
    await $.command.run({ command: 'look', args: '' } as never)
    app.store.set('prefs', { hasCommands: false })
    await app.clock.advance(30_000)
    await $.session.start({ cwd: '/', surface: null, isInteractive: false })
    await app.clock.advance(1)
    expect((await drawn($, answer('stats', FIGURES))).type).toBe('engine')
  })

  test('copy the last reply, or the last code in it', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const say = async (command: string) => (await $.command.run({ command, args: '' } as never)).text
    expect(await say('copy-reply')).toBe('There is no reply yet.')
    app.messages = [{ role: 'user', text: 'hi' }, { role: 'assistant', text: 'One:\n```js\na()\n```\nTwo:\n```js\nb()\n```\nBye.' }]
    expect([await say('copy-reply'), await say('copy-code')]).toEqual(['The reply is copied.', 'The code is copied.'])
    expect(app.copied.map(text => text.length > 10)).toEqual([true, false])
    expect(app.copied[1]).toBe('b()')
    app.messages = [{ role: 'assistant', text: 'No code here' }]
    expect(await say('copy-code')).toBe('There is no code in the last answer.')
  })
})

describe('letters for symbols', () => {
  test('alerts and tools get a letter', async ($, on) => {
    const app = world(on, { prefs: { hasLetters: true } })
    await begin($, app)
    const sources = partsOf(await drawn($, message(VISUALS.alerts!))).filter(part => part.type === 'Svg').map(part => String(part.props.source))
    expect(sources.length).toBe(5)
    for (const source of sources) expect(source).toContain('<text')
  })
})

describe('the page of samples', () => {
  test('opens by command and holds one of everything', async ($, on) => {
    const app = world(on)
    await begin($, app)
    await look($, 'sample')
    expect(app.opened).toContain('look-sample')
    const tree = await drawn($, mountOf('Pane', { title: 'x', isFocused: false, bodyColumns: 80, placement: 'dock', scroll: { offset: 0, bodyRows: 40 } }, 'look-sample'))
    expect(JSON.stringify(tree).length).toBeLessThan(100_000)
    const words = wordsOf(tree)
    for (const piece of ['Note', 'Caution', 'done', 'Memory', 'Output']) expect(words).toContain(piece)
    for (const alt of ['Math']) expect(alts(tree)).toContain(alt)
  })
})

const MOSS = {
  name: 'Quiet Moss',
  light: { accent: '#2f6b3a', page: '#eef3ec', card: '#fbfdfa', text: '#1c261d' },
  dark: { accent: '#8fd19a', page: '#141b15', card: '#1d261e', text: '#e3ece3' },
}

describe('skins of one\'s own', () => {
  test('one from Claude: made, on at once, and kept', async ($, on) => {
    const app = world(on)
    await begin($, app)
    expect(app.tools).toContain('make_skin')
    const before = app.themes.length
    const answer = await $.tool.run({ tool: 'mcp__mj-look__make_skin', tool_use_id: 'm', ...MOSS } as never)
    expect(JSON.stringify(answer)).toContain('Quiet Moss')
    expect(app.themes.length).toBeGreaterThan(before)
    expect((app.store.get('skins') as { name: string }[]).map(skin => skin.name)).toEqual(['Quiet Moss'])
    expect(wordsOf(await drawn($, pane()))).toContain('Quiet Moss')
    expect((await drawn($, message('| a |\n| --- |\n| b |'))).type).not.toBe('engine')
    // The same name again takes its place.
    await $.tool.run({ tool: 'mcp__mj-look__make_skin', tool_use_id: 'n', ...MOSS, light: { ...MOSS.light, accent: '#7a4a12' } } as never)
    expect(app.store.get('skins')).toHaveLength(1)
  })

  test('one that can\'t be read is refused with a reason', () => {
    expect(builtFrom(MOSS, 'own-1')).toHaveProperty('skin')
    const wrong = (over: object) => (builtFrom({ ...MOSS, ...over }, 'own-1') as { wrong: string }).wrong
    expect(wrong({ name: '' })).toContain('name')
    expect(wrong({ name: 'daybreak' })).toContain('another name')
    expect(wrong({ light: { accent: 'green' } })).toContain('light needs accent')
    expect(wrong({ light: { ...MOSS.light, page: '#333333' } })).toContain('too dark')
    // Words as dark as their card are made to read, so that needs no refusal.
    const dim = builtFrom({ ...MOSS, dark: { ...MOSS.dark, text: '#1d261e' } }, 'own-1') as { skin: Skin }
    expect(contrast(paintOf(dim.skin, 'dark').text, paintOf(dim.skin, 'dark').card)).toBeGreaterThan(9.9)
  })

  test('/look new hands the wish to Claude', async ($, on) => {
    const app = world(on)
    await begin($, app)
    await look($, 'new a calm forest')
    await app.clock.advance(10)
    expect(app.asked).toHaveLength(1)
    expect(app.asked[0]).toContain('a calm forest')
    expect(await look($, 'new')).toContain('/look new')
    expect(app.asked).toHaveLength(1)
  })

  test('one changed colour can be kept under a name, and taken away again', async ($, on) => {
    const app = world(on, { prefs: { tint: { role: 'accent', color: '#0a7f5a' } } })
    await begin($, app)
    const ui = await $.ui.mount(pane())
    await ui.press({ key: 'group-colour' })
    await ui.input({ key: 'keep', text: 'Sea Glass' })
    await app.clock.advance(1)
    expect(app.store.get('prefs')).toMatchObject({ tint: null })
    const [kept] = app.store.get('skins') as { id: string; name: string; light: { accent: string } }[]
    expect(kept).toMatchObject({ name: 'Sea Glass', light: { accent: '#0a7f5a' } })
    expect((app.store.get('prefs') as { skin: string }).skin).toBe(kept!.id)
    await ui.press({ key: `drop-${kept!.id}` })
    expect(app.store.get('skins')).toEqual([])
    expect((app.store.get('prefs') as { skin: string }).skin).toBe(SKINS[0]!.id)
    await ui.unmount()
  })

  test('a skin for one folder leaves the usual one as it is', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const ui = await $.ui.mount(pane())
    await ui.press({ key: 'turn-here' })
    await ui.press({ key: 'use-tokyo-bright' })
    await ui.unmount()
    expect(app.store.get('folders')).toEqual({ '/shop': 'tokyo-bright' })
    expect((app.store.get('prefs') as { skin?: string }).skin ?? 'daybreak').toBe('daybreak')
    expect(wordsOf(await drawn($, pane()))).toContain('Use Daybreak')
  })

  test('shared with a folder: written there, and picked up by who opens it', async ($, on) => {
    const app = world(on, { prefs: { skin: 'tokyo-bright' } })
    await begin($, app)
    expect(await look($, 'share')).toContain('Tokyo Bright')
    expect(app.files['/shop/.claude/look.json']).toBe(sharedText(SKINS[1]!))
  })
  test('a shared skin is used where nothing else was picked', async ($, on) => {
    const app = world(on)
    app.files['/shop/.claude/look.json'] = sharedText(SKINS[1]!)
    await begin($, app)
    expect(wordsOf(await drawn($, pane()))).toContain('Use Daybreak')
  })

  test('a strange shared file is passed over', () => {
    const own = tinted(SKINS[0]!, { role: 'accent', color: '#0a7f5a' }, 'own-a', 'Mine')
    expect(sharedIn(sharedText(own))).toEqual(own)
    for (const text of ['', '{', '[]', '{"skin":"none"}', '{"skin":{"id":"own-a","name":"x"}}', '{"skin":{"id":"../x"}}']) expect(sharedIn(text)).toBeUndefined()
    expect(asSkin({ ...own, light: { ...own.light, card: 'url(x)' } })).toBeUndefined()
  })

  test('every colour the app gets from a made skin can be read', () => {
    const made = builtFrom(MOSS, 'own-1')
    if (!('skin' in made)) throw new Error(made.wrong)
    expect(appColors(made.skin).faint).toEqual([])
  })
})

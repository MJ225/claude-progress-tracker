import type { EngineInterface } from 'claude-code'
import { describe, expect, test } from 'claude-code/testing'
import type { Engine, FoundElement } from 'claude-code/testing'

import { answer, finish, partsOf, row, STEPS, world } from './world'
import type { Part } from './world'

declare const console: { log: (line: string) => void }

type World = ReturnType<typeof world>
async function show($: Engine, app: World, steps: unknown = STEPS) {
  app.replies = [answer(steps)]
  await finish($)
  await app.clock.advance(1000)
}
const rowsOf = async (ui: { findAll: (q: object) => Promise<FoundElement[]> }) =>
  (await ui.findAll({ type: 'Box' })).filter(box => box.key?.startsWith('row-'))

describe('the desktop list', () => {
  test('a small quiet heading, then the labels, with no numbers and no shortcut keys', async ($, on) => {
    const app = world(on)
    await show($, app)
    const ui = await $.ui.mount(row())
    const buttons = await ui.findAll({ type: 'Button' })
    expect(buttons.map(b => b.key)).toEqual(['close', 'step-0', 'step-1', 'step-2'])
    expect(buttons.map(b => b.props.hotkey)).toEqual([undefined, undefined, undefined, undefined])
    const texts = await ui.findAll({ type: 'Text' })
    expect(texts.map(t => t.text)).toEqual(['Next action', ...STEPS.map(s => s.label)])
    expect(texts[0]!.props).toMatchObject({ color: 'inactive', size: 'caption', weight: 'medium' })
    // The labels are ordinary text: normal weight, the app's main colour.
    for (const label of texts.slice(1)) expect([label.props.weight, label.props.color]).toEqual([undefined, undefined])
  })

  test('the close mark ends the heading line, 10 px, on a button with a name', async ($, on) => {
    const app = world(on)
    await show($, app)
    const ui = await $.ui.mount(row())
    const top = await ui.find({ key: 'top' })
    expect(top?.props).toMatchObject({ height: 0.8, justifyContent: 'space-between' })
    expect((await ui.find({ key: 'close' }))?.props).toMatchObject({ plain: true, label: 'Hide suggestions' })
    const marks = await ui.findAll({ type: 'Svg' })
    expect(marks.map(mark => mark.props.width)).toEqual([10, 15, 15, 15])
  })

  test('rows are low, touch each other, and are buttons from edge to edge', async ($, on) => {
    const app = world(on)
    for (const count of [1, 2, 3]) {
      await show($, app, STEPS.slice(0, count))
      const ui = await $.ui.mount(row())
      const list = await ui.find({ key: 'rows' })
      expect(list?.props).toMatchObject({ flexDirection: 'column', marginX: -1 })
      expect(list?.props.gap).toBeUndefined()
      const rows = await rowsOf(ui)
      expect(rows).toHaveLength(count)
      for (const one of rows) expect(one.props).toMatchObject({ height: 1.35, padding: 0, overflow: 'hidden', justifyContent: 'center' })
      // The button is larger than its row on every side, so none of the row is dead.
      for (const part of partsOf(await ui.drawn()).filter(part => String(part.props.key).startsWith('step-')))
        expect(part.children).toMatchObject([{ type: 'Box', props: { width: '100%', height: 2.05 } }])
      await ui.unmount()
    }
  })

  test('no fill, no outline to be seen, and no shade of its own under the pointer', async ($, on) => {
    const app = world(on)
    await show($, app)
    const ui = await $.ui.mount(row())
    const all = partsOf(await ui.drawn())
    expect(all.length).toBeGreaterThan(20)
    for (const part of all) {
      expect(part.props.backgroundColor).toBeUndefined()
      expect(part.hover).toBeUndefined()
      if (part.props.borderStyle !== undefined) expect(part.props.borderColor).toBe('#00000000')
    }
    for (const button of await ui.findAll({ type: 'Button' })) expect(button.props.plain).toBe(true)
  })

  test('each icon has the colour of the kind in its label', async ($, on) => {
    const app = world(on)
    await show($, app)
    const ui = await $.ui.mount(row())
    const icons = (await ui.findAll({ type: 'Svg' })).slice(1)
    ;['#e8483c', '#15955a', '#cb6d06'].forEach((colour, i) => {
      expect(icons[i]!.props.source).toContain(`stroke="${colour}"`)
      // Without a stated size the app loses its scroll position.
      expect(icons[i]!.props).toMatchObject({ width: 15, height: 15 })
    })
  })

  test('the label decides over the prompt', async ($, on) => {
    const app = world(on)
    await show($, app, [{ label: 'Fix the coupon', prompt: 'Run test_cart.py' }])
    const ui = await $.ui.mount(row())
    expect((await ui.findAll({ type: 'Svg' }))[1]!.props.source).toContain('stroke="#e8483c"')
  })

  test('the same layout when narrow; only a label that does not fit makes its row taller', async ($, on) => {
    const app = world(on)
    await show($, app, [{ label: 'Rewrite the pricing section of the launch page', prompt: 'a' }, STEPS[1]])
    for (const [bodyColumns, heights, lines] of [[110, [1.35, 1.35], 1], [40, [2.35, 1.35], 2]] as const) {
      const ui = await $.ui.mount(row('desktop', { bodyColumns }))
      expect((await rowsOf(ui)).map(one => one.props.height)).toEqual([...heights])
      expect((await ui.findAll({ type: 'Text' }))[1]!.props.maxLines).toBe(lines)
      await ui.unmount()
    }
  })

  test('draws nothing at all with nothing to show, under a survey, at work or in a helper view', async ($, on) => {
    const app = world(on)
    on('ui.render', ($, e) => {
      const { Text } = $.ui.resolve(e)
      return <Text>beneath</Text>
    })
    const only = async (props = {}) => {
      const ui = await $.ui.mount(row('desktop', props))
      expect((await ui.drawn()) as never).toMatchObject({ type: 'Text' })
      expect((await ui.find({ type: 'Text' }))?.text).toBe('beneath')
      await ui.unmount()
    }
    await only()
    await show($, app)
    await only({ hasSurvey: true })
    await only({ isWorking: true })
    await only({ view: { agentId: 'h1' } })
  })

  const neighbour = {
    name: 'neighbour',
    register(on: never) {
      ;(on as (...args: unknown[]) => void)('ui.render', { component: 'AbovePrompt' }, ($: never, e: never) => {
        const { Text } = ($ as EngineInterface).ui.resolve(e as { surface: 'desktop'; component: 'AbovePrompt' })
        return <Text>progress</Text>
      })
    },
  }
  test("another mod's row stays", { plugins: [neighbour as never] }, async ($, on) => {
    const app = world(on)
    await show($, app)
    const theirs = await $.ui.mount({ ...row(), plugin: 'neighbour' })
    // The app stacks one row per mod; both are drawn.
    expect((await theirs.findAll({ type: 'Svg' })).length).toBe(4)
    expect((await theirs.find({ type: 'Text', text: 'progress' }))?.text).toBe('progress')
  })
})

describe('while thinking', () => {
  test('three dots light in turn, and rest when less motion is asked for', async ($, on) => {
    const app = world(on)
    app.replyAfterMs = 5000
    await finish($)
    await app.clock.advance(1000)
    const ui = await $.ui.mount(row())
    // The heading stands where it stays when the rows arrive.
    expect((await ui.find({ key: 'top' }))?.props.height).toBe(0.8)
    expect((await ui.find({ type: 'Text', text: 'Next action' }))?.props).toMatchObject({ color: 'inactive', size: 'caption' })
    expect(await ui.findAll({ type: 'Button' })).toHaveLength(0)
    const lit = async () => (await ui.findAll({ type: 'Text', in: 'dots' })).map(dot => dot.props.color === 'text')
    expect(await lit()).toEqual([true, false, false])
    await ui.advance(320)
    expect(await lit()).toEqual([false, true, false])
    await ui.advance(320)
    expect(await lit()).toEqual([false, false, true])
    await ui.setMotionReduced(true)
    expect(await lit()).toEqual([false, false, false])
    await ui.advance(3200)
    expect(await lit()).toEqual([false, false, false])
  })
})

describe('a click', () => {
  test('hides the row and fills the box on every surface, and sends nothing', async ($, on) => {
    const app = world(on)
    for (const surface of ['desktop', 'terminal', 'vscode', 'mobile'] as const) {
      await show($, app)
      const ui = await $.ui.mount(row(surface))
      await ui.press({ key: 'step-1' })
      expect(await ui.findAll({ type: 'Button' })).toHaveLength(0)
      await ui.unmount()
    }
    expect(app.filled).toHaveLength(4)
    expect(app.filled[0]?.text).toBe(STEPS[1]!.prompt)
    expect(app.submitted).toBe(0)
    expect(app.toasts).toHaveLength(0)
  })

  test('keeps words already typed', async ($, on) => {
    const app = world(on)
    app.draft = 'Before that,'
    await show($, app)
    const ui = await $.ui.mount(row())
    await ui.press({ key: 'step-0' })
    expect(app.filled).toEqual([{ text: `\n${STEPS[0]!.prompt}`, mode: 'append' }])
  })

  test('says so when the box could not be filled', async ($, on) => {
    const app = world(on)
    app.fill = { isFilled: false }
    await show($, app)
    const ui = await $.ui.mount(row())
    await ui.press({ key: 'step-0' })
    expect(app.toasts).toEqual(['Your pick did not get into the message box. Try it again.'])
    // And the suggestions are still there to try again.
    expect(await ui.findAll({ type: 'Button' })).toHaveLength(4)
    expect(app.store.size).toBe(1)
  })

  test('the close mark hides the row and fills nothing', async ($, on) => {
    const app = world(on)
    await show($, app)
    const ui = await $.ui.mount(row())
    await ui.press({ key: 'close' })
    expect(await ui.findAll({ type: 'Button' })).toHaveLength(0)
    expect(app.filled).toHaveLength(0)
  })
})

test('the terminal: a plain list on keys 4, 5, 6 and 9, the first as faint text', async ($, on) => {
  const app = world(on)
  app.surfaces = ['terminal']
  await show($, app)
  const ui = await $.ui.mount(row('terminal'))
  const buttons = await ui.findAll({ type: 'Button' })
  expect(buttons.map(b => b.props.hotkey)).toEqual(['4', '5', '6', '9'])
  expect(app.suggested).toEqual([STEPS[0]!.prompt])
})

// Checks nothing: it prints what the row draws, for looking at in a browser.
test('previews', async ($, on) => {
  const app = world(on)
  const mixed = [
    { label: '/commit the coupon fix', prompt: '/commit' },
    { label: 'Open a PR', prompt: 'Open a PR' },
    { label: 'Fix the coupon', prompt: 'Fix' },
  ]
  const more = [
    { label: 'Compare both price pages', prompt: 'a' },
    { label: 'Write the launch email', prompt: 'b' },
    { label: 'Yes, percent is 10', prompt: 'c' },
  ]
  const long = [
    { label: 'Rewrite the pricing section of the launch page', prompt: 'a' },
    { label: 'Run test_cart.py', prompt: 'b' },
    { label: 'Why did the tests in test_cart.py miss this?', prompt: 'c' },
  ]
  for (const [name, steps, bodyColumns] of [
    ['usual', STEPS, 110], ['kinds-1', mixed, 110], ['kinds-2', more, 110],
    ['two-lines', long, 110], ['two', STEPS.slice(0, 2), 110], ['narrow', long, 54], ['very-narrow', long, 30],
  ] as const) {
    await show($, app, steps)
    const ui = await $.ui.mount(row('desktop', { bodyColumns }))
    console.log(`PREVIEW ${name} ${JSON.stringify(await ui.drawn())}`)
    await ui.unmount()
  }
  app.replyAfterMs = 5000
  await finish($)
  await app.clock.advance(1000)
  const ui = await $.ui.mount(row())
  console.log(`PREVIEW thinking ${JSON.stringify(await ui.drawn())}`)
})

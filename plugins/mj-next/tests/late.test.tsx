// Things that come late: a guess, a write, an answer.
import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { finish, row, start, world } from './world'

const guesses = ($: Engine, text: string) => $.prompt.suggest({ text, origin: { kind: 'suggestion' } } as never)

test("the app's guess about an earlier reply is not offered after a later one", async ($, on) => {
  const app = world(on)
  await start($, 't1')
  await finish($, { turnId: 't1' })
  await start($, 't2')
  await guesses($, 'about the first reply')
  await finish($, { turnId: 't2' })
  await app.clock.advance(1000)
  app.suggested.length = 0
  const ui = await $.ui.mount(row())
  await ui.press({ key: 'close' })
  expect(app.suggested).toEqual([])
})

test('a list closed while it is being saved stays closed, with no faint text', async ($, on) => {
  const app = world(on)
  app.setAfterMs = 500
  await start($)
  await finish($)
  await app.clock.advance(300)
  const ui = await $.ui.mount(row())
  await ui.press({ key: 'close' })
  await app.clock.advance(2000)
  expect([app.suggested, app.store.size]).toEqual([[], 0])
})

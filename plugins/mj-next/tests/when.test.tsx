import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { answer, failure, finish, LONG, row, start, STEPS, world, wrote } from './world'

const labels = async ($: Engine, props = {}) => {
  const ui = await $.ui.mount(row('desktop', props))
  const found = (await ui.findAll({ type: 'Button' })).filter(b => b.key !== 'close').map(b => b.props.label)
  await ui.unmount()
  return found
}
const ALL = STEPS.map(step => step.label)
const helper = { id: 'h1', status: 'running', kind: 'local_agent', type: 'Explore' } as const

describe('when it asks', () => {
  test('after a finished reply, and only once', async ($, on) => {
    const app = world(on)
    await start($)
    await finish($)
    expect(app.asked).toHaveLength(0)
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(1)
    expect(await labels($)).toEqual(ALL)
  })

  test('the reply does not wait for it', async ($, on) => {
    const app = world(on)
    app.replyAfterMs = 30_000
    await start($)
    const done = await finish($)
    expect(done.text).toBe(LONG)
    expect(app.asked).toHaveLength(0)
  })

  test('not after a short, stopped or failed reply', async ($, on) => {
    const app = world(on)
    await start($)
    await finish($, { answer: 'word '.repeat(14) })
    await finish($, { reason: 'aborted' })
    await finish($, { reason: 'error' })
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(0)
    await finish($, { answer: 'word '.repeat(15) })
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(1)
  })

  describe('a finished job gets them, however it closes', () => {
    const CLOSE = 'Fixed the login bug in auth.ts. All tests pass now.'
    const turn = async ($: Engine, app: ReturnType<typeof world>, turnId: string, lines: string[], over = {}) => {
      await start($, turnId)
      wrote(app, ...lines)
      await finish($, { turnId, answer: lines.at(-1)!, ...over })
      await app.clock.advance(60_000)
      return app.asked.length
    }

    test('a long one', async ($, on) => {
      const app = world(on)
      expect(await turn($, app, 't1', [CLOSE], { durationMs: 10 * 60_000 })).toBe(1)
      expect(await labels($)).toEqual(ALL)
      expect(await turn($, app, 't2', [CLOSE], { durationMs: 60_000 })).toBe(2)
      expect(await turn($, app, 't3', [CLOSE], { durationMs: 59_000 })).toBe(2)
    })

    test('a quick one with a single tool, first in the chat or later', async ($, on) => {
      const app = world(on)
      expect(await turn($, app, 't1', ['tool:Edit', CLOSE])).toBe(1)
      expect(await labels($)).toEqual(ALL)
      expect(await turn($, app, 't2', ['tool:Bash', 'Done.'])).toBe(2)
    })

    test('a short plain answer gets none', async ($, on) => {
      const app = world(on)
      expect(await turn($, app, 't1', ['Yes, it does.'])).toBe(0)
      expect(await labels($)).toEqual([])
      // The app's closing card is no work, but beside a real tool it hides none.
      expect(await turn($, app, 't2', ['tool:mcp__app__wrap_up', 'Yes, it does.'])).toBe(0)
      expect(await turn($, app, 't3', ['tool:Bash', 'tool:mcp__app__wrap_up', 'Done.'])).toBe(1)
    })

    test('nothing of a job carries over to the plain answer after it', async ($, on) => {
      const app = world(on)
      expect(await turn($, app, 't1', ['tool:Read', 'tool:Edit', CLOSE], { durationMs: 10 * 60_000 })).toBe(1)
      expect(await turn($, app, 't2', ['Yes, it does.'])).toBe(1)
      expect(await labels($)).toEqual([])
      // Nor from one that was stopped or failed.
      expect(await turn($, app, 't3', ['tool:Edit', CLOSE], { reason: 'aborted', durationMs: 10 * 60_000 })).toBe(1)
      expect(await turn($, app, 't4', ['Yes, it does.'])).toBe(1)
      expect(await turn($, app, 't5', ['tool:Edit', CLOSE], { reason: 'error' })).toBe(1)
      expect(await turn($, app, 't6', ['Yes, it does.'])).toBe(1)
    })

    test('its helpers are waited for, and one that ends midway brings none', async ($, on) => {
      const app = world(on)
      await start($, 't1')
      await start($, 'a1', 'h1')
      app.agents = [helper]
      wrote(app, 'tool:Agent', 'A helper is on it.')
      await finish($, { answer: 'A helper is on it.' })
      await app.clock.advance(60_000)
      expect(app.asked).toHaveLength(0)
      app.agents = []
      await finish($, { agentId: 'h1', turnId: 'a1', durationMs: 10 * 60_000 })
      await start($, 't2', undefined, '')
      await app.clock.advance(60_000)
      expect(app.asked).toHaveLength(0)
      await finish($, { turnId: 't2', answer: 'All done.' })
      await app.clock.advance(60_000)
      expect(app.asked).toHaveLength(1)
      expect(app.asked[0]).not.toContain('NONE')
    })

    test('where the chat can\'t tell, it counts as a job', async ($, on) => {
      const app = world(on)
      wrote(app, 'Hello.')
      await start($)
      wrote(app, 'tool:Edit', 'Done.')
      // Compacted midway: the row it counts from is gone.
      app.rows.shift()
      await finish($, { answer: 'Done.' })
      await app.clock.advance(60_000)
      expect(app.asked).toHaveLength(1)
      // The app hands out no rows at all, at the start or at the end.
      for (const [turnId, isRefused] of [['t2', [true, true]], ['t3', [false, true]], ['t4', [true, false]]] as const) {
        app.isUnread = isRefused[0]
        await start($, turnId)
        app.isUnread = isRefused[1]
        await finish($, { turnId, answer: 'Done.' })
        await app.clock.advance(60_000)
      }
      expect(app.asked).toHaveLength(4)
      expect(await labels($)).toEqual(ALL)
    })

    test('right after a slash command, whose own rows are no part of it', async ($, on) => {
      const app = world(on)
      wrote(app, 'tool:Edit', 'Done.')
      app.rows.push({ role: 'user', text: '<local-command-stdout>Reloaded: 2 plugins</local-command-stdout>', toolUses: [], uuid: 'out' })
      expect(await turn($, app, 't1', ['Yes, it does.'])).toBe(0)
      app.rows.push({ role: 'user', text: '<command-name>/reload-plugins</command-name>', toolUses: [], uuid: 'out-2' })
      expect(await turn($, app, 't2', ['tool:Bash', 'Done.'])).toBe(1)
      expect(await labels($)).toEqual(ALL)
    })

    test('Claude may say it has no idea after a plain answer, never after a job', async ($, on) => {
      const app = world(on)
      await turn($, app, 't1', [LONG])
      expect(app.asked[0]).toContain('NONE')
      await turn($, app, 't2', ['tool:Bash', 'Done.'])
      expect(app.asked[1]).not.toContain('NONE')
      expect(app.asked[1]).toContain('at least two')
      await turn($, app, 't3', ['Done.'], { durationMs: 60_000 })
      expect(app.asked[2]).not.toContain('NONE')
    })

    test('an answer of no use after a job is asked for once more, and only once', async ($, on) => {
      const app = world(on)
      app.replies = [answer('NONE'), answer(STEPS)]
      expect(await turn($, app, 't1', ['tool:Bash', 'Done.'])).toBe(2)
      expect(await labels($)).toEqual(ALL)
      app.replies = [answer('NONE')]
      expect(await turn($, app, 't2', ['tool:Bash', 'Done.'])).toBe(4)
      expect(await labels($)).toEqual([])
      expect(await turn($, app, 't3', [LONG])).toBe(5)
    })

    test('no words at all count as an answer of no use, and a failure beside it has its own second try', async ($, on) => {
      const app = world(on)
      app.replies = [failure('empty-reply'), answer(STEPS)]
      expect(await turn($, app, 't1', ['tool:Bash', 'Done.'])).toBe(2)
      expect(await labels($)).toEqual(ALL)
      app.replies = [answer('NONE'), failure('api-error'), answer(STEPS)]
      expect(await turn($, app, 't2', ['tool:Bash', 'Done.'])).toBe(5)
      expect(await labels($)).toEqual(ALL)
      app.replies = [failure('empty-reply')]
      expect(await turn($, app, 't3', [LONG])).toBe(6)
    })

    test('a new turn that begins while the chat is read is not asked about', async ($, on) => {
      const app = world(on)
      await start($)
      wrote(app, 'tool:Bash', 'Done.')
      app.readAfterMs = 50
      const ending = finish($, { answer: 'Done.' })
      app.readAfterMs = 0
      await start($, 't2')
      await app.clock.advance(60_000)
      await ending
      await app.clock.advance(60_000)
      expect(app.asked).toHaveLength(0)
    })

    test('the debug log says why there is no list, with nothing from the chat', async ($, on) => {
      const app = world(on)
      await turn($, app, 't1', ['Yes, zebra.'])
      await turn($, app, 't2', ['Zebra.'], { reason: 'aborted' })
      app.replies = [answer('zebra')]
      await turn($, app, 't3', ['tool:Bash', 'Zebra.'])
      app.surfaces = []
      await turn($, app, 't4', ['tool:Bash', 'Zebra.'])
      const why = app.logs.filter(line => line.startsWith('no suggestions'))
      expect(why).toHaveLength(4)
      // A list that comes at the second try has no such line, and what an error says is left out.
      app.surfaces = ['desktop']
      app.replies = [answer('zebra'), answer(STEPS)]
      await turn($, app, 't5', ['tool:Bash', 'Zebra.'])
      expect(app.logs.filter(line => line.startsWith('no suggestions'))).toHaveLength(4)
      app.replies = [new Error('zebra')]
      await turn($, app, 't6', ['tool:Bash', 'Zebra.'])
      app.replies = [failure('refusal')]
      await turn($, app, 't7', ['tool:Bash', 'Zebra.'])
      app.replies = [answer(STEPS)]
      app.replyAfterMs = 40_000
      await turn($, app, 't8', ['tool:Bash', 'Zebra.'])
      await start($, 't9')
      await finish($, { turnId: 't9' })
      await start($, 't10')
      const all = app.logs.filter(line => line.startsWith('no suggestions')).slice(4)
      expect(all).toHaveLength(4)
      expect(all[1]).toContain('refusal')
      expect(all[2]).toContain('half a minute')
      expect(all[3]).toContain('new turn')
      expect(app.logs.join(' ').toLowerCase()).not.toContain('zebra')
      // One reply, one reason, also when it is given up on halfway or no window is open.
      app.replyAfterMs = 40_000
      await finish($, { turnId: 't10' })
      await app.clock.advance(1000)
      await start($, 't11')
      await app.clock.advance(60_000)
      app.surfaces = []
      await turn($, app, 't12', ['tool:Bash', 'Zebra.'])
      await start($, 't13')
      const last = app.logs.filter(line => line.startsWith('no suggestions')).slice(8)
      expect(last).toHaveLength(2)
      expect(last[0]).toContain('new turn')
      expect(last[1]).toContain('no window')
      expect(why.join(' ').toLowerCase()).not.toContain('zebra')
    })
  })

  test('how many words it takes is a setting', { options: { wordsNeeded: 0 } }, async ($, on) => {
    const app = world(on)
    await start($)
    await finish($, { answer: 'Done.' })
    await app.clock.advance(1000)
    expect(app.asked).toHaveLength(1)
  })

  test('a language without spaces between words counts too', async ($, on) => {
    const app = world(on)
    await start($)
    await finish($, { answer: '\u5b8c\u6210\u4e86\u3002' })
    await app.clock.advance(1000)
    expect(app.asked).toHaveLength(0)
    await finish($, { answer: '\u4fee\u6b63\u304c\u7d42\u308f\u308a\u307e\u3057\u305f'.repeat(4) })
    await app.clock.advance(1000)
    expect(app.asked).toHaveLength(1)
  })

  test('not in a run with no screen; a window that opens later gets them', async ($, on) => {
    const app = world(on)
    app.surfaces = []
    await finish($)
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(0)
    app.surfaces = ['desktop']
    await $.session.attach({ surface: 'desktop', clientId: 'd1' })
    await app.clock.advance(1000)
    expect(app.asked).toHaveLength(1)
  })

  test('not when a helper finishes mid-job, once when the whole job ends', async ($, on) => {
    const app = world(on)
    await start($, 't1')
    await start($, 'a1', 'h1')
    await start($, 'a2', 'h2')
    app.agents = [helper, { ...helper, id: 'h2' }]
    await finish($, { answer: `Two helpers are on it. ${LONG}` })
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(0)

    // The first helper ends and Claude says so; the second still works.
    app.agents = [{ ...helper, status: 'completed' }, { ...helper, id: 'h2' }]
    await finish($, { agentId: 'h1', turnId: 'a1' })
    await app.clock.advance(60_000)
    await start($, 't2')
    await finish($, { turnId: 't2' })
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(0)

    app.agents = app.agents.map(one => ({ ...one, status: 'completed' as const }))
    await finish($, { agentId: 'h2', turnId: 'a2' })
    await start($, 't3')
    await finish($, { turnId: 't3' })
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(1)
    expect(await labels($)).toEqual(ALL)
  })

  test('nothing is asked when a helper ends while Claude is still working', async ($, on) => {
    const app = world(on)
    await start($, 't1')
    await start($, 'a1', 'h1')
    app.agents = [{ ...helper, status: 'completed' }]
    await finish($, { agentId: 'h1', turnId: 'a1' })
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(0)
    await finish($)
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(1)
  })

  test('a short closing reply still gets them after helpers held them back', async ($, on) => {
    const app = world(on)
    await start($, 't1')
    await start($, 'a1', 'h1')
    app.agents = [helper]
    await finish($, { answer: `A helper is on it. ${LONG}` })
    await app.clock.advance(1000)
    app.agents = [{ ...helper, status: 'completed' }]
    await finish($, { agentId: 'h1', turnId: 'a1' })
    await start($, 't2', undefined, '')
    await finish($, { turnId: 't2', answer: 'All done.' })
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(1)
    expect(await labels($)).toEqual(ALL)
    // That job is over: the length counts again.
    await start($, 't3')
    await finish($, { turnId: 't3', answer: 'Yes.' })
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(1)
  })

  describe('a message typed after helpers held a reply back', () => {
    const typed = async ($: Engine, app: ReturnType<typeof world>, isDone: boolean) => {
      await start($, 't1')
      await start($, 'a1', 'h1')
      app.agents = [helper]
      await finish($, { answer: `A helper is on it. ${LONG}` })
      await app.clock.advance(1000)
      if (isDone) {
        app.agents = [{ ...helper, status: 'completed' }]
        await finish($, { agentId: 'h1', turnId: 'a1' })
        await app.clock.advance(1000)
      }
      await start($, 't2')
      await finish($, { turnId: 't2', answer: 'Yes, it does.' })
      await app.clock.advance(60_000)
    }

    test('starts something new once they are done', async ($, on) => {
      const app = world(on)
      await typed($, app, true)
      expect(app.asked).toHaveLength(0)
    })

    test('leaves the job open while one still works', async ($, on) => {
      const app = world(on)
      await typed($, app, false)
      expect(app.asked).toHaveLength(0)
      app.agents = [{ ...helper, status: 'completed' }]
      await finish($, { agentId: 'h1', turnId: 'a1' })
      await app.clock.advance(60_000)
      expect(app.asked).toHaveLength(1)
      expect(await labels($)).toEqual(ALL)
    })
  })

  test('Claude going on by itself before anything was asked keeps the job open; a typed turn does not', async ($, on) => {
    const app = world(on)
    await finish($)
    await start($, 't2', undefined, '')
    await finish($, { turnId: 't2', answer: 'All done.' })
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(1)
    await finish($, { turnId: 't3' })
    await start($, 't4')
    await finish($, { turnId: 't4', answer: 'Yes.' })
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(1)
  })

  test('a helper still listed after its run holds nothing up, and one gone from the list is noticed without an event', async ($, on) => {
    const app = world(on)
    await start($, 'a1', 'h1')
    app.agents = [helper]
    await finish($, { agentId: 'h1', turnId: 'a1' })
    await finish($)
    await app.clock.advance(2000)
    expect(app.asked).toHaveLength(1)
    await start($, 't2')
    app.agents = [{ ...helper, id: 'h2' }]
    await finish($, { turnId: 't2' })
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(1)
    app.agents = []
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(2)
  })

  test('Claude waking by itself keeps the job open after rows were shown, a short reply or a failed turn', async ($, on) => {
    const app = world(on)
    const wake = async (turnId: string, over = {}) => {
      await start($, turnId, undefined, '')
      await finish($, { turnId, answer: 'Build passed.', ...over })
      await app.clock.advance(5000)
    }
    await start($, 't1')
    await finish($)
    await app.clock.advance(5000)
    await wake('t2')
    expect(app.asked).toHaveLength(2)
    expect(await labels($)).toEqual(ALL)
    await start($, 't3')
    await finish($, { turnId: 't3', answer: 'A helper is on it.' })
    await wake('t4')
    expect(app.asked).toHaveLength(3)
    await wake('t5', { reason: 'error' })
    expect(app.asked).toHaveLength(3)
    await wake('t6')
    expect(app.asked).toHaveLength(4)
    // A failed turn closes the job: the next typed one is judged by its length.
    await wake('t7', { reason: 'error' })
    await start($, 't8')
    await finish($, { turnId: 't8', answer: 'Yes.' })
    await app.clock.advance(5000)
    expect(app.asked).toHaveLength(4)
  })

  test('a helper that ended a moment ago gets time to wake Claude', async ($, on) => {
    const app = world(on)
    await start($, 'a1', 'h1')
    app.agents = [helper]
    await finish($)
    // The look at the helpers comes 20 s after the first one, right after this one ends.
    await app.clock.advance(20_100)
    app.agents = []
    await finish($, { agentId: 'h1', turnId: 'a1' })
    await app.clock.advance(1000)
    expect(app.asked).toHaveLength(0)
    await start($, 't2', undefined, '')
    await finish($, { turnId: 't2' })
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(1)
  })

  test('a helper that works again holds them back again', async ($, on) => {
    const app = world(on)
    app.agents = [helper]
    await start($, 'a1', 'h1')
    await finish($, { agentId: 'h1', turnId: 'a1' })
    await start($, 'a2', 'h1')
    await finish($)
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(0)
  })

  test('one more try after a failed request, and none after the session ends', async ($, on) => {
    const app = world(on)
    app.replies = [failure('api-error'), answer(STEPS)]
    await finish($)
    await app.clock.advance(5000)
    expect(app.asked).toHaveLength(2)
    expect(await labels($)).toEqual(ALL)
    await finish($)
    await $.session.end({ reason: 'other', sessionId: 'chat-1', resume: undefined as never })
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(2)
  })

  test('a window opened long after the reply does not pay for a chat no longer cached', async ($, on) => {
    const app = world(on)
    app.surfaces = []
    await finish($)
    await app.clock.advance(3 * 60 * 60 * 1000)
    app.surfaces = ['desktop']
    await $.session.attach({ surface: 'desktop', clientId: 'd1' })
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(0)
    // One that came back in time, with a helper at work: a later window cancels nothing.
    app.surfaces = []
    await finish($)
    await app.clock.advance(1000)
    app.surfaces = ['desktop']
    app.agents = [helper]
    await $.session.attach({ surface: 'desktop', clientId: 'd2' })
    await app.clock.advance(2 * 60 * 60 * 1000)
    await $.session.attach({ surface: 'desktop', clientId: 'd3' })
    app.agents = []
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(1)
  })

  test('the dots give up after half a minute, and a late answer stays out', async ($, on) => {
    const app = world(on)
    app.replyAfterMs = 120_000
    await finish($)
    const texts = async () => {
      const ui = await $.ui.mount(row())
      const found = await ui.findAll({ type: 'Text' })
      await ui.unmount()
      return found.length
    }
    await app.clock.advance(20_000)
    expect(await texts()).toBeGreaterThan(0)
    await app.clock.advance(15_000)
    expect(await texts()).toBe(0)
    await app.clock.advance(200_000)
    expect(await texts()).toBe(0)
  })

  test('still once when the last helper ends and Claude has no more to say', async ($, on) => {
    const app = world(on)
    app.agents = [helper]
    await finish($)
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(0)
    app.agents = [{ ...helper, status: 'killed' }]
    await $.session.state({ status: 'idle' })
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(1)
  })

  test("another mod's helper holds nothing up", async ($, on) => {
    const app = world(on)
    app.agents = [{ ...helper, spawnedBy: 'other-mod' }]
    await finish($)
    await app.clock.advance(1000)
    expect(app.asked).toHaveLength(1)
  })

  test('asks again shortly if the turn was not quite over, then gives up', async ($, on) => {
    const app = world(on)
    app.replies = [failure('nothing-to-fork'), answer(STEPS)]
    await finish($)
    await app.clock.advance(5000)
    expect(app.asked).toHaveLength(2)
    expect(await labels($)).toEqual(ALL)
    app.replies = [failure('nothing-to-fork')]
    await start($, 't2')
    await finish($, { turnId: 't2' })
    await app.clock.advance(60_000)
    expect(app.asked).toHaveLength(6)
    expect(await labels($)).toEqual([])
  })
})

describe('what is dropped', () => {
  test('a new turn hides them; a helper starting does not', async ($, on) => {
    const app = world(on)
    await finish($)
    await app.clock.advance(1000)
    await start($, 'a1', 'h1')
    expect(await labels($)).toEqual(ALL)
    expect(await labels($, { isWorking: true })).toEqual(ALL)
    await start($, 't2')
    expect(await labels($)).toEqual([])
  })

  test('an answer that comes after a newer turn began', async ($, on) => {
    const app = world(on)
    app.replyAfterMs = 5000
    await finish($)
    await app.clock.advance(1000)
    expect(app.asked).toHaveLength(1)
    await start($, 't2')
    await app.clock.advance(60_000)
    expect(await labels($)).toEqual([])
    expect((await (await $.ui.mount(row())).findAll({ type: 'Text' })).length).toBe(0)
  })

  test('nothing useful, an error or bad text shows nothing', async ($, on) => {
    const app = world(on)
    for (const reply of [answer([]), answer('no idea'), failure('api-error'), failure('empty-reply')]) {
      app.replies = [reply]
      await finish($)
      await app.clock.advance(1000)
      const ui = await $.ui.mount(row())
      expect(await ui.findAll({ type: 'Text' })).toHaveLength(0)
      await ui.unmount()
    }
  })

  test('of two commands, only the one that can be run here is offered', async ($, on) => {
    const app = world(on)
    app.replies = [answer([{ label: '/nope now', prompt: '/nope now' }, { label: '/commit', prompt: '/commit' }])]
    await finish($)
    await app.clock.advance(1000)
    expect(await labels($)).toEqual(['/commit'])
  })

  test('with the setting off, no command is asked for or offered', { options: { suggestCommands: false } }, async ($, on) => {
    const app = world(on)
    app.replies = [answer([{ label: '/commit', prompt: '/commit' }, STEPS[0]])]
    await finish($)
    await app.clock.advance(1000)
    expect(app.asked[0]).toContain('leaves slash commands and skills out')
    expect(await labels($)).toEqual([ALL[0]])
  })
})

describe('leaving the chat and coming back', () => {
  const open = ($: Engine) => $.session.start({ cwd: '/', surface: null, isInteractive: false })

  test('what was kept is shown again', async ($, on) => {
    const app = world(on, { 'offer:chat-1': { at: 999_000, steps: STEPS } })
    await open($)
    await app.clock.advance(10)
    expect(await labels($)).toEqual(ALL)
    expect(app.asked).toHaveLength(0)
  })

  // The test kit cannot fake a swap that went through, only one that did not.
  test('a chat swap that did not happen leaves the row alone', async ($, on) => {
    const app = world(on)
    await finish($)
    await app.clock.advance(1000)
    app.store.clear()
    await $.session.load({ id: 'chat-2' })
    await app.clock.advance(10)
    expect(await labels($)).toEqual(ALL)
  })

  test('kept when ready, forgotten on a new turn, a pick and a dismissal', async ($, on) => {
    const app = world(on)
    const show = async () => {
      await finish($)
      await app.clock.advance(1000)
      expect(app.store.get('offer:chat-1')).toMatchObject({ steps: STEPS })
    }
    await show()
    await start($, 't2')
    await app.clock.settle()
    expect(app.store.size).toBe(0)
    for (const key of ['step-1', 'close']) {
      await show()
      const ui = await $.ui.mount(row())
      await ui.press({ key })
      await ui.unmount()
      await app.clock.settle()
      expect(app.store.size).toBe(0)
    }
  })
})

describe("beside the app's own question card", () => {
  const CARD = 'mcp__ccd_turn__wrap_up'
  const actions = [{ label: 'Fix the bug' }, { label: 'Fix and finish' }, { label: 'Run it first' }]
  const REPLIES = [
    { label: 'Fix the bug', prompt: 'Fix the minutes line in time_label.py.' },
    { label: 'Run it', prompt: 'Run it first.' },
    { label: 'Fix the bug in time_label.py', prompt: 'Mend the minutes line.' },
    { label: 'What about days?', prompt: 'How should time_label.py show more than 24 hours?' },
    { label: 'Fix the readme', prompt: 'Fix the readme too.' },
  ]
  const card = ($: Engine, over: Record<string, unknown> = {}) =>
    $.tool.call({ tool: CARD, tool_use_id: 'w1', recap: 'Made it.', ask: 'What next?', actions, ...over } as never)
  const reply = async ($: Engine, app: ReturnType<typeof world>, steps: unknown[], turnId = 't1') => {
    app.replies = [answer(steps)]
    await finish($, { turnId })
    await app.clock.advance(1000)
  }

  test('offers only what the card does not, in the same single request', async ($, on) => {
    const app = world(on)
    await start($)
    await card($)
    await reply($, app, [REPLIES[0], REPLIES[3], REPLIES[1]])
    expect(await labels($)).toEqual(['What about days?'])
    expect(app.asked).toHaveLength(1)
    expect(app.asked[0]).toContain('"Fix the bug", "Fix and finish", "Run it first"')
    expect(app.asked[0]).not.toContain('their likeliest answer')
  })

  test('three are left to show when some of the answers repeat the card', async ($, on) => {
    const app = world(on)
    await start($)
    await card($)
    const others = ['Add tests', 'Handle decimals', 'Show seconds'].map(label => ({ label, prompt: `${label} in time_label.py.` }))
    await reply($, app, [REPLIES[0], REPLIES[1], ...others])
    expect(await labels($)).toEqual(['Add tests', 'Handle decimals', 'Show seconds'])
    expect(app.asked).toHaveLength(1)
    expect(app.asked[0]).toContain('Draft 5 messages')
    // Never more than three, whatever comes back.
    await start($, 't2')
    await card($)
    await reply($, app, [REPLIES[4], REPLIES[3], ...others], 't2')
    expect(await labels($)).toHaveLength(3)
  })

  test('a longer wording of a button is still that button, a shared first word is not', async ($, on) => {
    const app = world(on)
    await start($)
    await card($)
    await reply($, app, REPLIES.slice(2))
    expect(await labels($)).toEqual(['What about days?', 'Fix the readme'])
  })

  test('choices in plain words, with no card, are still suggested', async ($, on) => {
    const app = world(on)
    await start($)
    await reply($, app, REPLIES.slice(0, 3))
    expect(await labels($)).toEqual(REPLIES.slice(0, 3).map(step => step.label))
    expect(app.asked[0]).toContain('their likeliest answer')
  })

  test('a refused card, or one in a helper chat, does not count', async ($, on) => {
    const app = world(on)
    await start($)
    app.called = { deny: 'no' }
    await card($)
    app.called = { result: {} }
    await card($, { agentId: 'h1' })
    await reply($, app, REPLIES.slice(0, 3))
    expect(app.asked[0]).toContain('their likeliest answer')
  })

  test('the card is asked for once, and its answer comes back as it was', async ($, on) => {
    const app = world(on)
    await start($)
    app.called = { result: { asks: true, nextStep: { recap: 'Made it.' } } }
    expect(await card($)).toMatchObject(app.called as object)
    expect(app.calls).toBe(1)
  })

  test('a failed card and other tools do not count, the terminal card does', async ($, on) => {
    const app = world(on)
    await start($)
    app.called = { result: 'no', isError: true }
    await card($)
    app.called = { result: {} }
    await card($, { tool: 'mcp__shop__list_offers' })
    await reply($, app, REPLIES)
    expect(app.asked[0]).toContain('their likeliest answer')
    await start($, 't2')
    await card($, { tool: 'WrapUp' })
    await reply($, app, REPLIES, 't2')
    expect(app.asked[1]).toContain('Fix and finish')
  })

  test('a card that settles after the next turn began is not taken for that turn', async ($, on) => {
    const app = world(on)
    await start($)
    app.calledAfterMs = 500
    const late = card($)
    await app.clock.settle()
    await start($, 't2')
    await app.clock.advance(600)
    await late
    await reply($, app, REPLIES, 't2')
    expect(app.asked[0]).toContain('their likeliest answer')
  })

  test('the next turn forgets the card', async ($, on) => {
    const app = world(on)
    await start($)
    await card($)
    await start($, 't2')
    await reply($, app, REPLIES, 't2')
    expect(app.asked[0]).toContain('their likeliest answer')
  })
})

describe('faint text in the empty message box', () => {
  const ready = async ($: Engine, app: ReturnType<typeof world>) => {
    await finish($)
    await app.clock.advance(1000)
  }
  const guesses = ($: Engine) => $.prompt.suggest({ text: 'the app\'s guess', origin: { kind: 'suggestion' } } as never)

  test('the whole first prompt is offered, and nothing is filled or sent', async ($, on) => {
    const app = world(on)
    await ready($, app)
    expect(app.suggested).toEqual([STEPS[0]!.prompt])
    expect([app.filled.length, app.submitted]).toEqual([0, 0])
  })

  test('it stands over the app\'s own guess only while the list shows', async ($, on) => {
    const app = world(on)
    await guesses($)
    await ready($, app)
    await guesses($)
    await start($, 't2')
    await guesses($)
    expect(app.suggested).toEqual(["the app's guess", STEPS[0]!.prompt, STEPS[0]!.prompt, "the app's guess"])
  })

  // No call takes faint text back, so the app's own guess goes in its place.
  test('closing the list gives the place back to the app\'s own guess, if it made one', async ($, on) => {
    const app = world(on)
    await ready($, app)
    await guesses($)
    const ui = await $.ui.mount(row())
    await ui.press({ key: 'close' })
    expect(app.suggested).toEqual([STEPS[0]!.prompt, STEPS[0]!.prompt, "the app's guess"])
    await guesses($)
    expect(app.suggested.at(-1)).toBe("the app's guess")
    await ui.unmount()
    // The next reply starts afresh: nothing of the last guess is left.
    await start($, 't2')
    await ready($, app)
    const again = await $.ui.mount(row())
    app.suggested.length = 0
    await again.press({ key: 'close' })
    expect(app.suggested).toEqual([])
  })

  test('comes back with the list when the chat is opened again', async ($, on) => {
    const app = world(on, { 'offer:chat-1': { at: 999_000, steps: STEPS } })
    await $.session.start({ cwd: '/', surface: null, isInteractive: false })
    await app.clock.advance(10)
    expect(app.suggested).toEqual([STEPS[0]!.prompt])
  })

  test('off by its setting', { options: { faintText: false } }, async ($, on) => {
    const app = world(on)
    await ready($, app)
    await guesses($)
    const ui = await $.ui.mount(row())
    await ui.press({ key: 'close' })
    expect(app.suggested).toEqual(["the app's guess"])
  })
})

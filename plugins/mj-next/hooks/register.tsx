import { atom, read, update } from 'claude-code'
import type { AgentInfo, EngineInterface, Register } from 'claude-code'

import type { Offer, Step } from '../types'
import { question, WITH_SPARES } from './ask'
import { choicesIn, withoutChoices } from './choices'
import { commandsIn, MOST, stepsIn, withRealCommands } from './clean'
import { rowLines } from './fit'
import { kindOf } from './kinds'
import { CLOSE, icon } from './look'

const offer = atom({ plugin: 'mj-next', key: 'offer' } as const, null, { shape: 'offer-1' })
const helpers = atom({ plugin: 'mj-next', key: 'helpers' } as const, [])

const HEADING = 'Next action'
const THINKING = 'Drafting what to ask next'
// The turn has to be over before its chat can be asked about.
const SETTLE_MS = 150
// A helper's report usually wakes Claude for one more reply: leave it time to start.
const HELPER_MS = 1500
const TRIES = 4
// Past this the row is not worth keeping busy: it goes away with no suggestions.
const LIMIT_MS = 30_000
// A look at helpers still at work, in case the event that ends one is missed.
const WATCH_MS = 20_000
// The chat is cached for about an hour. After that, asking costs many times more.
const CACHED_MS = 55 * 60 * 1000
// Sizes on the desktop, in the app's cells: a row of about 20 px, a column of about 8 px.
// The heading's line: 16 px.
const TOP = 0.8
// A suggestion on one line: 27 px. Each further line adds a whole row.
const ROW = 1.35
// How much of a row's Button is cut off at each side, and above and below together.
const SPARE = 0.7
const CLEAR = '#00000000'
// Work that took this long was a job, whatever Claude says at the end of it.
const JOB_MS = 60_000
const KEEP_MS = 14 * 24 * 60 * 60 * 1000
// The app's own card with a question and its answers as buttons. It closes a reply, plain answers too.
const CARD = /wrap_?up$/i

type Saved = { at: number; steps: Step[] }

let withCommands = true
let withFaint = true

// Counts the person's turns. An answer that comes back under an older count is dropped.
let turn = 0
// A reply is finished and its suggestions are still owed.
let isOwed = false
// A long reply of this job was held back while helpers worked. The reply that
// closes the job then gets suggestions, however short it is.
let isHeld = false
// The reply they are owed for closed a job, so Claude may not answer that it has no idea.
let isJob = false
// The debug log has the reason why the last reply got no list.
let isExplained = false
let running: AbortController | undefined
let isWatching = false
// Helpers that ended a moment ago, whose report may be about to wake Claude.
let justEnded = 0
// When a reply finished with no window to show suggestions in.
let missedAt: number | undefined
// Helpers whose run has ended. One may stay listed as running, waiting for more work.
const ended = new Set<string>()
// The answers on the app's own question card, while the reply it closed is the last one.
let choices: string[] = []
// The app's own faint guess after that reply.
let guess = ''
// The person's turn is under way: a guess that comes now is about the reply before it.
let isBusy = false
// The last row of the chat as this turn began: what comes after it is this turn's. An empty
// chat has none, and before the first turn that was heard it is not known.
let before: string | 'none' | undefined

async function savedKey($: EngineInterface) {
  return `offer:${await $.session.id()}`
}

/** Shows the first suggestion as faint text in the empty message box: Tab or the right arrow takes it. */
function showFaint($: EngineInterface, steps: readonly Step[]) {
  if (!withFaint || steps.length === 0) return
  // The box refuses by itself while it holds words or a turn runs.
  $.prompt.suggest({ text: steps[0]!.prompt }).catch(error => $.ui.log(`no faint text: ${String(error)}`, { to: 'debug' }))
}

/** The person closed the list. */
async function dismiss($: EngineInterface) {
  await clear($)
  // No call takes faint text back, and an empty one is refused. The app's own guess, where it
  // made one, can take its place; else ours stands until something is typed or a turn starts.
  if (withFaint && guess !== '') await $.prompt.suggest({ text: guess }).catch(() => {})
}

/** Empties the row, and forgets it for the next time the chat is opened. */
async function clear($: EngineInterface) {
  // Written even when it is empty: a write under way then misses, and looks at `turn` again.
  await update($, offer, () => null)
  void savedKey($).then(key => $.store.delete(key))
}

/** A new turn, or another chat: nothing asked for earlier may show any more. */
function moveOn() {
  turn += 1
  isOwed = false
  choices = []
  guess = ''
  running?.abort()
  running = undefined
}

/** Notes where the chat stands, so that the end of the turn can tell what the turn added. */
async function markStart($: EngineInterface) {
  before = undefined
  const rows = await $.session.messages({ last: 1 }).catch(() => undefined)
  if (rows && !('deny' in rows)) before = rows.length === 0 ? 'none' : rows[0]!.uuid
}

/** Why a reply gets no list, said once. For the debug log, so never with anything from the chat in it. */
function without($: EngineInterface, why: string) {
  if (isExplained) return
  isExplained = true
  $.ui.log(`no suggestions: ${why}`, { to: 'debug' })
}

/**
 * Whether Claude's own helpers are still at work, so that the job goes on. A mod's helper is no part
 * of it, and one that only waits (on a server it started, say) may wait for good.
 */
async function areHelpersAtWork($: EngineInterface) {
  const isAtWork = (one: AgentInfo) => one.spawnedBy === undefined && (one.status === 'pending' || one.status === 'running') && !ended.has(one.id)
  return (await $.agent.list()).some(isAtWork)
}

/**
 * Whether Claude used a tool, other than the closing card, in the turn that ends now. Read from the chat, because a hook on
 * every tool call would keep the app from moving slow web calls to the background. Where the
 * chat can't tell, it counts as used: a list too many is a smaller fault than none after a job.
 */
async function usedTool($: EngineInterface): Promise<boolean> {
  if (before === undefined) return true
  const rows = await $.session.messages(before === 'none' ? { last: 200 } : { after: before }).catch(() => undefined)
  return rows === undefined || 'deny' in rows || rows.some(row => row.toolUses.some(use => !CARD.test(use.tool)))
}

/** Asks for suggestions if they are owed and the whole job is over. */
async function settle($: EngineInterface) {
  const asked = turn
  if (!isOwed || running || justEnded > 0) return
  // With no window on the chat there is nobody to read them. `session.attach` takes it up again.
  if ((await $.session.surfaces()).length === 0) {
    if (missedAt === undefined) without($, 'no window is open on the chat')
    missedAt ??= await $.clock.now()
    return
  }
  missedAt = undefined
  // Taken now: by the time the answer comes, another chat may be loading.
  const key = await savedKey($)
  const atWork = await areHelpersAtWork($)
  if (asked !== turn || !isOwed || running || justEnded > 0) return
  if (atWork) {
    isHeld = true
    if (isWatching) return
    isWatching = true
    $.clock.after(WATCH_MS, () => {
      isWatching = false
      void settle($)
    })
    return
  }

  isOwed = false
  isHeld = false
  const stop = new AbortController()
  running = stop
  await update($, offer, (now): Offer | null => (asked === turn ? { phase: 'thinking' } : now))
  const limit = $.clock.after(LIMIT_MS, () => {
    if (running !== stop) return
    without($, 'no answer within half a minute')
    running = undefined
    stop.abort()
    void update($, offer, now => (asked === turn && now?.phase === 'thinking' ? null : now))
  })
  let steps: Step[] = []
  try {
    steps = await ask($, stop.signal)
  } catch (error) {
    if (running === stop) without($, error instanceof Error ? error.name : 'asking failed')
  }
  limit.cancel()
  // Whoever moved on, or the time limit, has cleared the row already.
  if (running !== stop) return
  running = undefined
  await update($, offer, (now): Offer | null => {
    if (asked !== turn) return now
    return steps.length > 0 ? { phase: 'ready', steps } : null
  })
  if (steps.length === 0 || asked !== turn) return
  await save($, key, steps)
  // A click on the cross, or a new turn, while that was being written.
  if (asked === turn && (await read($, offer))?.phase === 'ready') showFaint($, steps)
  else await $.store.delete(key)
}

async function ask($: EngineInterface, signal: AbortSignal): Promise<Step[]> {
  const [shown, isAfterJob] = [choices, isJob]
  let mayAskAgain = isAfterJob
  let failures = 0
  for (;;) {
    const reply = await $.model.fork({ prompt: question(withCommands, shown, isAfterJob) }, { signal })
    if (reply.isAnswered) {
      const u = reply.usage
      $.ui.log(
        `suggestions cost: ${u.cache_read_input_tokens} cached, ${u.cache_creation_input_tokens} written, ${u.input_tokens} new, ${u.output_tokens} out`,
        { to: 'debug' },
      )
      let steps = withoutChoices(stepsIn(reply.text, WITH_SPARES), shown)
      if (steps.some(step => commandsIn(`${step.label}\n${step.prompt}`).length > 0)) {
        const names = withCommands ? (await $.command.list()).map(command => command.name) : []
        steps = withRealCommands(steps, new Set(names))
      }
      if (steps.length > 0) return steps.slice(0, MOST)
    }
    // Someone moved on, or the time is up, and has said so.
    if (signal.aborted) return []
    if (reply.isAnswered || reply.reason === 'empty-reply') {
      if (!mayAskAgain) {
        without($, 'the answer held none that could be used')
        return []
      }
      // A job always leaves something to suggest.
      mayAskAgain = false
      $.ui.log('nothing to use in the answer, so asking once more', { to: 'debug' })
      continue
    }
    failures += 1
    const tries = reply.reason === 'nothing-to-fork' ? TRIES : reply.reason === 'api-error' ? 2 : 1
    if (failures >= tries) {
      without($, reply.reason)
      return []
    }
    await $.clock.sleep(SETTLE_MS * 2 ** failures, { signal })
  }
}

async function save($: EngineInterface, key: string, steps: Step[]) {
  const now = await $.clock.now()
  await $.store.set(key, { at: now, steps } satisfies Saved)
  // Chats never opened again would leave theirs behind for good.
  const keys = (await $.store.keys()).filter(key => key.startsWith('offer:'))
  if (keys.length <= 50) return
  for (const one of keys) {
    const old = (await $.store.get(one)) as Saved | undefined
    if (old && now - old.at > KEEP_MS) await $.store.delete(one)
  }
}

/** Brings back what stood here when the chat was last open. */
async function restore($: EngineInterface) {
  const asked = turn
  const now = await read($, offer)
  if (now?.phase === 'ready') return
  const saved = (await $.store.get(await savedKey($))) as Saved | undefined
  if (asked !== turn || running) return
  if (saved) {
    await update($, offer, (): Offer => ({ phase: 'ready', steps: saved.steps }))
    showFaint($, saved.steps)
  }
  // The mod was loaded anew while its dots showed, and the answer they stood for is lost.
  else if (now) await update($, offer, () => null)
}

/** Puts a step in the message box. It is never sent from here. */
async function pick($: EngineInterface, step: Step, steps: Step[]) {
  const asked = turn
  const key = await savedKey($)
  await clear($)
  let isUnsure = false
  try {
    const { text } = await $.prompt.read()
    const filled = await $.prompt.fill(
      // Words already typed stay, with the suggestion under them.
      text.trim() === ''
        ? { text: step.prompt }
        : { text: `${text.endsWith('\n') ? '' : '\n'}${step.prompt}`, mode: 'append' },
    )
    if (filled.isFilled) return
    isUnsure = filled.refusal === 'unanswered'
  } catch (error) {
    $.ui.log(`message box not filled: ${String(error)}`, { to: 'debug' })
  }
  // The box is as it was, so the suggestions are still of use.
  if (!isUnsure && asked === turn) {
    await update($, offer, (now): Offer | null => now ?? { phase: 'ready', steps })
    await save($, key, steps)
  }
  $.ui.toast(
    isUnsure
      ? 'No word back from the message box. See if your pick is in it.'
      : 'Your pick did not get into the message box. Try it again.',
  )
}

const USUAL = { wordsNeeded: 15, suggestCommands: true, faintText: true }

/** Every setting, with its usual value in place of one that is missing or of the wrong kind. */
function settingsFrom(given: Readonly<Record<string, unknown>>): typeof USUAL {
  const fitting = Object.entries(USUAL).filter(([name, usual]) => typeof given[name] === typeof usual)
  return { ...USUAL, ...Object.fromEntries(fitting.map(([name]) => [name, given[name]])) }
}

// Chinese, Japanese, Thai and others put no space between words. About two letters make one.
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/gu
const wordsIn = (text: string) => (text.match(/[\p{L}\p{N}]\S*/gu)?.length ?? 0) + Math.floor((text.match(UNSPACED)?.length ?? 0) / 2)

export const register: Register = (on, options) => {
  const settings = settingsFrom(options)
  withCommands = settings.suggestCommands
  withFaint = settings.faintText

  on('session.start', ($, e, next) => {
    // Not awaited: opening a chat should not wait for this.
    $.clock.after(0, () => void restore($))
    return next(e)
  })

  on('session.end', ($, e, next) => {
    moveOn()
    isBusy = false
    isHeld = false
    return next(e)
  })

  // Another conversation takes this one's place: resumed, cleared, branched or rewound.
  on('session.load', async ($, e, next) => {
    const loaded = await next(e)
    if (loaded.skip !== undefined) return loaded
    moveOn()
    isBusy = false
    isHeld = false
    const isResumed = e.id !== undefined && e.messages === undefined
    if (isResumed) {
      await update($, offer, () => null)
      $.clock.after(0, () => void restore($))
    } else await clear($)
    return loaded
  }).catch(($, e, next) => next(e)) // Trouble here never stands in the way of the swap.

  on('session.attach', async ($, e, next) => {
    if (missedAt !== undefined && (await $.clock.now()) - missedAt > CACHED_MS) {
      isOwed = false
      isHeld = false
    }
    if (isOwed) $.clock.after(SETTLE_MS, () => void settle($))
    return next(e)
  })

  on('session.state', ($, e, next) => {
    if (isOwed && e.status === 'idle') $.clock.after(HELPER_MS, () => void settle($))
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    const { agentId } = e
    if (agentId !== undefined) {
      ended.delete(agentId)
      await update($, helpers, list => (list.includes(agentId) ? list : [...list, agentId]))
      return next(e)
    }
    isBusy = true
    // Nobody typed this turn: Claude goes on with the same job by itself.
    if (e.text === '') isHeld = true
    else if (isOwed || running) without($, 'a new turn began first')
    moveOn()
    const asked = turn
    // A typed message starts something new, unless helpers still work on what came before it.
    if (isHeld && e.text !== '' && !(await areHelpersAtWork($).catch(() => true)) && asked === turn) isHeld = false
    await clear($)
    await markStart($)
    return next(e)
  })

  on('tool.call', { tool: CARD }, async ($, e, next) => {
    const asked = turn
    const done = await next(e)
    if (asked === turn && e.agentId === undefined && done.deny === undefined && done.isError !== true) {
      const given = choicesIn(e)
      choices = given.length > 0 ? given : choicesIn(done.result)
    }
    return done
  }).catch(($, e, next) => next(e)) // Trouble here never stands in the way of the card.

  // The app makes a faint guess of its own, sometimes after ours. While the list shows, ours stands.
  on('prompt.suggest', { origin: { kind: 'suggestion' } }, async ($, e, next) => {
    if (!isBusy) guess = e.text
    const now = withFaint ? await read($, offer) : null
    return next(now?.phase === 'ready' ? { ...e, text: now.steps[0]!.prompt } : e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const { agentId } = e
    if (agentId !== undefined) {
      ended.add(agentId)
      await update($, helpers, list => list.filter(id => id !== agentId))
      justEnded += 1
      $.clock.after(HELPER_MS, () => {
        justEnded -= 1
        void settle($)
      })
      return next(e)
    }
    isBusy = false
    isExplained = false
    missedAt = undefined
    if (e.reason !== 'answer') isHeld = false
    if (e.reason === 'answer') {
      const asked = turn
      // Only a short plain answer goes without: a job gets them, however few words close it.
      const wasJob = isHeld || e.durationMs >= JOB_MS || (await usedTool($))
      if (asked !== turn) {
        without($, 'a new turn began first')
        return next(e)
      }
      isJob = wasJob
      isOwed = wasJob || wordsIn(e.answer) >= settings.wordsNeeded
      if (!isOwed) without($, 'a short answer, and no tool used')
    } else {
      isOwed = false
      without($, `the turn ended with ${e.reason}`)
    }
    // Claude's turn ends when this hook returns, so the asking starts a moment after.
    if (isOwed) $.clock.after(SETTLE_MS, () => void settle($))
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const now = await read($, offer)
    if (now === null || e.props.hasSurvey || e.props.view.agentId !== undefined) return next(e)
    // The app may call a helper's work "working" too; that hides nothing.
    if (e.props.isWorking && (await read($, helpers)).length === 0) return next(e)

    if (now.phase === 'thinking') {
      if (e.surface === 'desktop') {
        const { Box, Client, Text } = $.ui.resolve(e)
        // The heading stands where it will stand over the rows.
        return (
          <Box key="top" height={TOP} alignItems="center" gap="sm">
            <Text color="inactive" size="caption" weight="medium">
              {HEADING}
            </Text>
            <Client key="dots" module="./dots.tsx" width={3} height={1} />
          </Box>
        )
      }
      if (e.surface === 'terminal') {
        const { Box, Client, Text } = $.ui.resolve(e)
        return (
          <Box gap={1} alignItems="center">
            <Client key="dots" module="./dots.tsx" width={3} height={1} />
            <Text dimColor>{THINKING}</Text>
          </Box>
        )
      }
      const { Text } = $.ui.resolve(e)
      return <Text dimColor>{THINKING}…</Text>
    }

    const { steps } = now
    if (e.surface === 'terminal') {
      const { Box, Button } = $.ui.resolve(e)
      return (
        <Box flexDirection="column">
          {steps.map((step, i) => (
            <Button key={`step-${i}`} plain hotkey={String(4 + i)} label={step.label} onPress={() => pick($, step, steps)} />
          ))}
          <Button key="close" plain dimColor hotkey="9" label="Dismiss" onPress={() => dismiss($)} />
        </Box>
      )
    }

    if (e.surface !== 'desktop') {
      const { Box, Button } = $.ui.resolve(e)
      return (
        <Box flexDirection="column">
          {steps.map((step, i) => (
            <Button key={`step-${i}`} label={step.label} onPress={() => pick($, step, steps)} />
          ))}
          <Button key="close" label="Hide suggestions" onPress={() => dismiss($)} />
        </Box>
      )
    }

    const { Box, Button, Svg, Text } = $.ui.resolve(e)
    // Widths, side paddings and side gaps count in characters of about 8.7 px, heights in lines of
    // 20 px, paddings and gaps from top to bottom in half lines. A Box with an outline is padded
    // unless it says otherwise, and the app rounds a Button's shade by 12 px. So each row cuts
    // off a Button a little larger than itself, which leaves corners of 7 px.
    return (
      <Box flexDirection="column" gap={0.6}>
        <Box key="top" height={TOP} alignItems="center" justifyContent="space-between">
          <Text color="inactive" size="caption" weight="medium">
            {HEADING}
          </Text>
          <Box key="end" flexShrink={0} marginRight={-0.7}>
            <Button key="close" plain label="Hide suggestions" onPress={() => dismiss($)}>
              <Box width={2.55} height={1.1} alignItems="center" justifyContent="center">
                <Svg source={CLOSE.source} alt="" width={CLOSE.size} height={CLOSE.size} />
              </Box>
            </Button>
          </Box>
        </Box>
        <Box key="rows" flexDirection="column" marginX={-1}>
          {steps.map((step, i) => {
            const lines = rowLines(step.label, e.props.bodyColumns)
            const { source, size } = icon(kindOf(step.label, step.prompt))
            return (
              <Box
                key={`row-${i}`}
                flexDirection="column"
                justifyContent="center"
                height={lines + ROW - 1}
                padding={0}
                overflow="hidden"
                borderStyle="single"
                borderColor={CLEAR}
              >
                <Box flexDirection="column" flexShrink={0} marginX={-SPARE}>
                  <Button key={`step-${i}`} plain label={step.label} onPress={() => pick($, step, steps)}>
                    <Box width="100%" height={lines + ROW - 1 + SPARE} paddingX={0.88 + SPARE} alignItems="center" gap={1}>
                      <Box flexShrink={0}>
                        <Svg source={source} alt="" width={size} height={size} />
                      </Box>
                      <Box flexGrow={1} flexShrink={1} minWidth={0}>
                        <Text maxLines={lines}>{step.label}</Text>
                      </Box>
                    </Box>
                  </Button>
                </Box>
              </Box>
            )
          })}
        </Box>
      </Box>
    )
  })
}

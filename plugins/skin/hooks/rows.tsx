// Cards for what Claude does: one line to a call, with all of it a click away.
import type { RenderElement } from 'claude-code'

import type { Change, Ran } from '../types'
import { answerCard, changeCard, codeCard, matchCard, outputCard } from './blocks'
import { APP_CUT, changeFor, groupTitle, foundIn, isFields, kindOf, nameOf, numberedOf, outcomeOf, pathOf, plainText, printed, targetOf, textOf, tookWords } from './calls'
import { fateFrom } from './fate'
import { iconButton, show } from './draw'
import type { Acts, IsOpen, Kit, Look } from './draw'
import { inkOn, mix } from './color'
import type { Hex } from './color'
import { iconInks } from './designs'
import type { Design } from './designs'
import { letter } from './glyphs'
import { chevron, tile } from './icons'
import type { Kind } from './skins'

export type Call = {
  id: string
  tool: string
  input: unknown
  output?: unknown
  isRunning: boolean
  isErrored: boolean
  isInterrupted: boolean
}

/** Whether the card can show this call whole. Where it can't, the row and its result stay the app's own. */
export function isOurs(call: Pick<Call, 'tool' | 'input' | 'output' | 'isRunning' | 'isErrored' | 'isInterrupted'>, ran: Ran | null): boolean {
  const kind = kindOf(call.tool)
  if (kind === null) return false
  // Known from the start, so that the row is the app's from the start.
  if (kind === 'read' && /\.(png|jpe?g|gif|webp|bmp|svg|heic|pdf|ipynb)$/i.test(pathOf(fieldsOf(call.input)) ?? '')) return false
  if (call.isRunning) return true
  // The app gives only a result's text: with none there is something else, such as a picture.
  if ((call.output === undefined && !call.isInterrupted) || textOf(call.output) === undefined || ran?.hasMore) return false
  // A connector's pictures are known only if it was seen to run.
  return kind !== 'service' || call.isErrored || call.isInterrupted || ran !== null
}

const fieldsOf = (input: unknown) => (isFields(input) ? input : {})

/** The whole input, a line to each part of it. */
function inputText(call: Call): string {
  const input = fieldsOf(call.input)
  if (kindOf(call.tool) === 'run' && typeof input.command === 'string') return input.command
  return Object.entries(input).map(([key, value]) => `${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`).join('\n')
}

function details(kit: Kit, look: Look, acts: Acts, isOpen: IsOpen, call: Call, isFailed: boolean, change: Change | null): RenderElement[] {
  const kind = kindOf(call.tool)!
  const input = plainText(inputText(call))
  // The input and the result share what one drawing may hold.
  const small = { ...look, room: Math.min(20_000, look.room ?? Infinity) }
  const code = (id: string, source: string, more: { name: string; language?: string; path?: string; startLine?: number; isPart?: boolean }) =>
    codeCard(kit, id === 'in' ? small : look, acts, isOpen, { id: `${call.id}-${id}`, source, folds: true, ...more })
  // A change says all that its input does, and better.
  const first = change || input === '' ? [] : [kind === 'run' ? code('in', input, { name: 'Command', language: 'bash' }) : answerCard(kit, small, acts, isOpen, `${call.id}-in`, 'Input', input)]
  if (call.isRunning) return first
  const id = `${call.id}-out`
  if (change) return [changeCard(kit, look, acts, isOpen, id, { ...change, hunks: change.hunks.map(hunk => ({ ...hunk, lines: hunk.lines.map(plainText) })) })]
  const text = (kind === 'run' ? printed : plainText)(textOf(call.output) ?? '')
  if (kind === 'run' || isFailed) return [...first, outputCard(kit, look, acts, isOpen, id, text, isFailed)]
  if (kind === 'read' && text !== '') {
    const path = pathOf(fieldsOf(call.input))
    const file = isFields(call.output) && isFields(call.output.file) ? call.output.file : undefined
    const numbered = file ? { source: text, startLine: typeof file.startLine === 'number' && file.startLine > 0 ? file.startLine : 1, after: '' } : numberedOf(text)
    if (numbered) return [
      ...first,
      code('out', numbered.source.replace(/\n$/, ''), { name: path?.split('/').at(-1) ?? 'Result', ...(path ? { path } : {}), startLine: numbered.startLine, isPart: APP_CUT.test(text) }),
      ...(numbered.after.replace(APP_CUT, '') === '' ? [] : [answerCard(kit, look, acts, isOpen, `${id}-after`, 'Also said', numbered.after)]),
    ]
  }
  // A tool search may answer with no text at all, which does not mean that it found nothing.
  const found = kind === 'find' && !(call.tool === 'ToolSearch' && text === '') ? foundIn(text) : undefined
  if (found) return [...first, matchCard(kit, look, acts, isOpen, id, found)]
  if (/^\s*[[{]/.test(text) && text.trim().length > 2) return [...first, code('out', text, { name: 'Result', language: 'json' })]
  return [...first, answerCard(kit, look, acts, isOpen, id, 'Result', text)]
}

/** For those who like letters better than symbols. */
const LETTERS: Record<Kind, string> = { run: 'T', read: 'R', change: 'E', find: 'S', web: 'W', service: 'C', rest: 'O' }

type Header = { kind: Kind; name: RenderElement[]; rest: (RenderElement | null)[]; isRunning: boolean; edge: string; arrow: RenderElement; body: RenderElement[]; key: string; isList?: true }

/** A call in one of the shapes that a skin may bring. */
function shaped(kit: Kit, look: Look, design: Design, { kind, name, rest, isRunning, edge, arrow, body, key, isList }: Header): RenderElement {
  const { Box } = kit
  const { paint, isStill, prefs } = look
  const { ground, ink, ring } = iconInks(design, kind, edge as Hex, mix(paint.card, edge, 0.24))
  const icon = show(kit, tile(kind, ground, ink, isRunning, isStill, prefs.hasLetters ? letter(LETTERS[kind], 22, ink) : undefined, { shape: design.icon.shape, ring }))
  const isFramed = design.rows === 'slab' || design.rows === 'cards'
  const line = (more: Record<string, unknown>, first?: RenderElement) => (
    <Box width="100%" alignItems="center" gap={1} {...more}>{first ?? null}{name}{rest.filter(part => part !== null)}{arrow}</Box>
  )
  const inside = (more: Record<string, unknown>) => (body.length === 0 ? null : <Box flexDirection="column" width="100%" gap={isList && !isFramed ? 0 : 0.5} {...more}>{body}</Box>)
  const frame = { width: '100%', overflow: 'hidden', padding: 0, borderStyle: design.corners, borderColor: edge === paint.error ? paint.error : paint.border, backgroundColor: paint.card } as const
  switch (design.rows) {
    case 'lines':
      return (
        <Box key={key} flexDirection="column" width="100%">
          {line({ paddingY: 0.6 }, <Box flexShrink={0}>{icon}</Box>)}
          {inside({ paddingLeft: 3.4, paddingBottom: isList ? 0 : 0.9 })}
          <Box width="100%" height={0.05} backgroundColor={paint.border} />
        </Box>
      )
    case 'chain': {
      const link = (more: Record<string, unknown>) => <Box width={0.25} flexShrink={0} {...more} backgroundColor={design.thread ?? paint.border} />
      return (
        <Box key={key} width="100%" alignItems="stretch" gap={1}>
          <Box flexDirection="column" alignItems="center" flexShrink={0} width={2.8}>
            {link({ height: 0.35 })}
            <Box flexShrink={0}>{icon}</Box>
            {link({ flexGrow: 1, minHeight: 0.35 })}
          </Box>
          <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
            {line({ paddingY: 0.7 })}
            {inside({ paddingBottom: isList ? 0 : 0.9 })}
          </Box>
        </Box>
      )
    }
    case 'slab':
      return (
        <Box key={key} {...frame} alignItems="stretch">
          <Box width={3.8} flexShrink={0} justifyContent="center" alignItems="flex-start" paddingY={0.6} backgroundColor={edge}>{icon}</Box>
          <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
            {line({ paddingX: 1.1, paddingY: 0.6 })}
            {inside({ paddingX: 1.1, paddingBottom: 0.9 })}
          </Box>
        </Box>
      )
    case 'cards':
      return (
        <Box key={key} {...frame} flexDirection="column">
          {line({ paddingX: 1.2, paddingY: 0.7 }, <Box flexShrink={0}>{icon}</Box>)}
          {inside({ paddingX: 1.2, paddingBottom: 0.9 })}
        </Box>
      )
  }
}

function card(kit: Kit, look: Look, header: Header): RenderElement {
  const { Box } = kit
  const { paint, isStill, prefs } = look
  if (paint.design) return shaped(kit, look, paint.design, header)
  const { kind, name, rest, isRunning, edge, arrow, body, key } = header
  return (
    <Box key={key} width="100%" alignItems="stretch" overflow="hidden" padding={0} borderStyle="round" borderColor={edge === paint.error ? paint.error : paint.border} backgroundColor={paint.card}>
      <Box width={0.4} flexShrink={0} backgroundColor={edge} />
      <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
        <Box width="100%" alignItems="center" gap={1} paddingX={1.1} paddingY={0.5}>
          <Box flexShrink={0}>{show(kit, tile(kind, paint.tile[kind], inkOn(paint.tile[kind]), isRunning, isStill, prefs.hasLetters ? letter(LETTERS[kind], 22, inkOn(paint.tile[kind])) : undefined))}</Box>
          {name}
          {rest.filter(part => part !== null)}
          {arrow}
        </Box>
        {body.length > 0 ? <Box flexDirection="column" width="100%" gap={0.5} paddingX={1.1} paddingBottom={0.9}>{body}</Box> : null}
      </Box>
    </Box>
  )
}

/** Names of written files stand out in rows: green for one that is new, amber for one that was there. */
const FATE_INK = { new: 'good', changed: 'warning' } as const

export function callCard(kit: Kit, look: Look, acts: Acts, isOpen: IsOpen, call: Call, ran: Ran | null): RenderElement {
  const { Box, Text } = kit
  const { paint, isMono, prefs } = look
  const kind = kindOf(call.tool)!
  const input = fieldsOf(call.input)
  const { state, words } = outcomeOf({ ...call, input })
  const isFailed = state === 'failed'
  const { name, from } = nameOf(call.tool)
  const target = targetOf(call.tool, input, ran?.home)
  // Of a stopped edit only a change that was seen is claimed.
  const change = call.isErrored || call.isRunning ? null : call.isInterrupted ? ran?.change ?? null : changeFor(call.tool, input, call.output, ran?.change)
  const fate = !target.isFile ? undefined : ran?.fate ?? (change ? fateFrom(change) : undefined)
  const isShown = isOpen(call.id, isFailed && !prefs.isCalm)
  const text = (value: string, color: string, isBold = false) => (
    <Box flexShrink={0}><Text color={color} mono={isMono} {...(isBold ? { weight: 'bold' as const } : {})}>{value}</Text></Box>
  )
  return card(kit, look, {
    key: `call-${call.id}`,
    kind,
    isRunning: state === 'running',
    edge: isFailed ? paint.error : paint.tile[kind],
    name: [text(name, paint[kind], true), ...(from ? [text(from, paint.quiet)] : [])],
    rest: [
      // Only this part gives way when the row is short of room.
      target.text === '' ? null : (
        <Box flexShrink={1} minWidth={0}>
          <Text wrap="truncate-end" mono={isMono} color={paint[(fate && FATE_INK[fate]) ?? 'text']}>{plainText(target.text)}</Text>
        </Box>
      ),
      state === 'running' ? null : text(words, isFailed ? paint.error : state === 'stopped' ? paint.warning : paint.good, true),
      change && !change.isRough ? text(`+${change.added}`, paint.good) : null,
      change && !change.isRough ? text(`−${change.removed}`, paint.error) : null,
      <Box flexGrow={1} flexShrink={1} minWidth={0} />,
      ran?.ms === undefined ? null : text(tookWords(ran.ms), paint.quiet),
    ],
    arrow: iconButton(kit, `${call.id}-arrow`, isShown ? 'Hide details' : 'Show details', chevron(isShown, paint.quiet), acts.turn(call.id, !isShown)),
    body: isShown ? details(kit, look, acts, isOpen, call, isFailed, change) : [],
  })
}

const endedIn = (calls: readonly Call[], state: 'failed' | 'stopped') => calls.filter(call => !call.isRunning && outcomeOf({ ...call, input: fieldsOf(call.input) }).state === state).length

/** A click on its arrow decides whether a group stands open. Before any click, a failed call in it opens it, and so does the setting. */
export const isGroupOpen = (look: Look, isOpen: IsOpen, id: string, calls: readonly Call[]) =>
  isOpen(id, look.prefs.opensGroups || (endedIn(calls, 'failed') > 0 && !look.prefs.isCalm))

/** Several reads and searches as one card. Opened, it holds a card for each, or has `rows` under it where the app draws those. */
export function groupCard(kit: Kit, look: Look, acts: Acts, isOpen: IsOpen, id: string, calls: readonly Call[], ranOf: (id: string) => Ran | null, rows?: RenderElement): RenderElement {
  const { Box, Text } = kit
  const { paint, isMono } = look
  const kinds = calls.map(call => kindOf(call.tool)!)
  const isRunning = calls.some(call => call.isRunning)
  const [failures, stopped] = [endedIn(calls, 'failed'), endedIn(calls, 'stopped')]
  const isShown = isGroupOpen(look, isOpen, id, calls)
  const last = calls.at(-1)!
  const took = calls.map(call => ranOf(call.id)?.ms ?? 0).reduce((sum, ms) => sum + ms, 0)
  const text = (value: string, color: string, isBold = false) => (
    <Box flexShrink={0}><Text color={color} mono={isMono} {...(isBold ? { weight: 'bold' as const } : {})}>{value}</Text></Box>
  )
  // Open calls share what one drawing may hold, half of it for what each was given.
  const opened = calls.filter(call => isOpen(call.id, endedIn([call], 'failed') > 0 && !look.prefs.isCalm)).length
  const share = { ...look, room: Math.min(40_000, Math.floor(70_000 / Math.max(1, opened) / 2)) }
  const head = card(kit, look, {
    key: `group-${id}`,
    kind: kinds[0]!,
    isRunning,
    edge: failures > 0 ? paint.error : paint.tile[kinds[0]!],
    name: [<Box flexShrink={1} minWidth={0}><Text wrap="truncate-end" mono={isMono} weight="bold" color={paint[kinds[0]!]}>{groupTitle(kinds)}</Text></Box>],
    rest: [
      isRunning ? <Box flexShrink={1} minWidth={0}><Text wrap="truncate-end" mono={isMono} color={paint.quiet}>{plainText(targetOf(last.tool, fieldsOf(last.input), ranOf(last.id)?.home).text)}</Text></Box> : failures > 0 ? text(`✕ ${failures} failed`, paint.error, true) : stopped > 0 ? text(`${stopped} stopped`, paint.warning, true) : text('✓', paint.good, true),
      <Box flexGrow={1} flexShrink={1} minWidth={0} />,
      !isRunning && took > 0 ? text(tookWords(took), paint.quiet) : null,
    ],
    arrow: iconButton(kit, `${id}-arrow`, isShown ? 'Hide these calls' : 'Show these calls', chevron(isShown, paint.quiet), acts.turn(id, !isShown)),
    body: !isShown || rows ? [] : calls.map(call => callCard(kit, share, acts, isOpen, call, ranOf(call.id))),
    isList: true,
  })
  // The app's own rows may not stand inside a box of a stated width, so they go under the card.
  return rows ? <Box flexDirection="column" gap={0.5}>{head}{rows}</Box> : head
}

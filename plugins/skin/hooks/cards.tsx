// Cards for what a reply holds besides tables and code: charts, maths, alerts and tasks, and how several of them share a row.
import type { RenderElement } from 'claude-code'

import { changeCard, framed, replyCode, tableCard, word } from './blocks'
import { pictureOf } from './charts'
import type { Picture as Chart } from './charts'
import { readable } from './color'
import type { Hex } from './color'
import { show } from './draw'
import type { Acts, IsOpen, Kit, Look } from './draw'
import type { Alert, AlertPart, TasksPart } from './extras'
import { alertSign, capitals, taskBox } from './glyphs'
import { changeIn } from './diff'
import { inked } from './inked'
import { withFullLinks } from './marks'
import { formulaOf } from './maths/draw'
import type { Formula } from './maths/draw'
import { wordsOf } from './reply'
import type { Part } from './reply'
import { columnsOf, nameKey } from './table'
import type { Paint } from './skins'

/** One letter's width in the app, and what a card's sides take. */
const LETTER = 8.7
const SIDES = 22
const USUAL_COLUMNS = 78
/** Below this many columns two cards beside each other are too narrow to read. */
const PAIR_COLUMNS = 76

/** Letters all pictures in one reply may hold, so that the reply stays within what one drawing may. */
const MOST_LETTERS = 88_000

export type Drawn = { chart: Chart } | { formula: Formula }

const kept = new Map<string, { paint: Paint; drawn: Drawn | null }>()

/** The picture for a chart or a formula. Kept for a while, since a reply still coming in is drawn again and again. */
function drawnOf(part: Part, look: Look, room: number, isMoving: boolean): Drawn | null {
  if (part.kind !== 'chart' && part.kind !== 'maths') return null
  const key = `${part.kind} ${room} ${isMoving} ${part.source}`
  const known = kept.get(key)
  if (known?.paint === look.paint) return known.drawn
  const made = part.kind === 'chart' ? pictureOf(part.source, look.paint, room, isMoving) : formulaOf(part.source, look.paint, room)
  const drawn = made && (part.kind === 'chart' ? { chart: made as Chart } : { formula: made as Formula })
  if (kept.size > 60) kept.delete(kept.keys().next().value!)
  kept.set(key, { paint: look.paint, drawn })
  return drawn
}

const roomIn = (columns: number, isHalf: boolean) => Math.floor((isHalf ? (columns - 1.5) / 2 : columns) * LETTER - SIDES)

/** `hues`: the colours of a chart beside a table, by the names both have. */
export type Shown = { part: Part; id: string; drawn: Drawn | null; isHalf: boolean; hues?: ReadonlyMap<string, Hex> }

/** Whether a table still reads in half the width. */
const isNarrow = (part: Part, columns: number) => {
  if (part.kind !== 'table') return false
  const widths = columnsOf(part)
  return widths.length <= 4 && widths.reduce((sum, column) => sum + column.least + 3, 0) <= columns / 2 - 2 && Math.max(...part.rows.flat().map(cell => cell.length), 0) <= 40
}

/** Tells each table that stands next to a chart which colours its names have there. */
function giveHues(all: Shown[]) {
  for (const [at, one] of all.entries()) {
    if (one.part.kind !== 'table') continue
    const { rows } = one.part
    for (const drawn of [all[at - 1]?.drawn, all[at + 1]?.drawn]) {
      const names = drawn && 'chart' in drawn ? drawn.chart.names : undefined
      if (!names || one.hues) continue
      const hues = new Map(names.map(({ name, color }) => [nameKey(name), color]))
      const found = rows.filter(row => hues.has(nameKey(wordsOf(row[0] ?? '')))).length
      if (found >= 2 && found * 2 >= rows.length) one.hues = hues
    }
  }
}

/** The parts in rows: charts and tables that stand together go two and two where there is room for both. */
export function rowsOf(parts: readonly Part[], ids: readonly string[], look: Look, columns = USUAL_COLUMNS, isMoving: (id: string, isHalf: boolean) => boolean, isGrowing = false): Shown[][] {
  let letters = 0
  const fits = (drawn: Drawn | null) => {
    const size = drawn === null ? 0 : 'chart' in drawn ? drawn.chart.source.length + drawn.chart.say.length : drawn.formula.source.length + drawn.formula.say.length
    if (letters + size > MOST_LETTERS) return false
    letters += size
    return true
  }
  const rows: Shown[][] = []
  for (let at = 0; at < parts.length; at += 1) {
    const pair = [at, at + 1].map(place => {
      const part = parts[place]
      if (!part || (part.kind !== 'chart' && part.kind !== 'table')) return null
      const drawn = drawnOf(part, look, roomIn(columns, true), isMoving(ids[place]!, true))
      return drawn || isNarrow(part, columns) ? { part, id: ids[place]!, drawn, isHalf: true } : null
    })
    // A table still being typed may yet get too wide for half a row.
    const mayPair = columns >= PAIR_COLUMNS && !(isGrowing && at + 2 === parts.length)
    if (mayPair && pair[0] && pair[1] && pair.every(one => fits(one!.drawn))) {
      rows.push(pair as Shown[])
      at += 1
      continue
    }
    const drawn = drawnOf(parts[at]!, look, roomIn(columns, false), isMoving(ids[at]!, false))
    rows.push([{ part: parts[at]!, id: ids[at]!, drawn: fits(drawn) ? drawn : null, isHalf: false }])
  }
  if (look.paint.design) giveHues(rows.flat())
  return rows
}

function pictureCard(kit: Kit, look: Look, acts: Acts, id: string, source: string, drawn: Drawn): RenderElement {
  const { Box, Text } = kit
  const { paint } = look
  const isChart = 'chart' in drawn
  const [type, title, count, picture] = isChart
    ? [drawn.chart.type, drawn.chart.title, drawn.chart.count, drawn.chart]
    : ['Math', undefined, drawn.formula.lines > 1 ? `${drawn.formula.lines} lines` : undefined, drawn.formula]
  const say = `${type}${title ? `: ${title}` : ''}. ${picture.say}`
  return framed(kit, look, acts, {
    id,
    title: [
      <Box flexShrink={0}>{show(kit, capitals(type, paint.quiet), type)}</Box>,
      <Box flexGrow={1} flexShrink={1} minWidth={0}>{title ? <Text color={paint.text} weight="bold" size="footnote" mono={look.isMono} wrap="truncate-end">{title}</Text> : null}</Box>,
      count ? <Box flexShrink={0}>{word(kit, look, count, paint.quiet)}</Box> : null,
    ],
    body: [<Box width="100%" justifyContent="center" paddingX={1} paddingY={1.2}>{show(kit, picture, say)}</Box>],
    copies: [isChart
      ? { mark: 'none', label: 'Copy what this chart was drawn from', text: source, said: 'Chart source copied' }
      : { mark: 'none', label: 'Copy this formula', text: source, said: 'Formula copied' }],
  })
}

const HUES: Partial<Record<Alert, Record<'light' | 'dark', Hex>>> = { note: { light: '#1f5fd6', dark: '#7fb0ff' }, important: { light: '#08747c', dark: '#4fd0cb' } }
export const alertColor = ({ paint, mode }: Look, tone: Alert): Hex =>
  tone === 'tip' ? paint.good : tone === 'warning' ? paint.warning : tone === 'caution' ? paint.error : readable(HUES[tone]![mode], [paint.card], 4.5)

export function alertCard(kit: Kit, look: Look, id: string, { tone, title, text }: AlertPart): RenderElement {
  const { Box, Markdown, Text } = kit
  const { design } = look.paint
  // A warning stands on a colour of its own where the skin has one.
  const own = tone === 'warning' ? design?.warning : undefined
  const color = own ? readable(alertColor(look, tone), [own.ground], 4.5) : alertColor(look, tone)
  const name = tone[0]!.toUpperCase() + tone.slice(1)
  return (
    <Box key={id} flexDirection="column" width="100%" gap={0.6} paddingX={1.3} paddingY={0.9} borderStyle={design?.corners ?? 'round'} borderColor={own?.border ?? color} backgroundColor={own?.ground ?? look.paint.card}>
      <Box alignItems="center" gap={0.8}>
        {show(kit, alertSign(tone, color, look.prefs.hasLetters), title === undefined ? '' : name)}
        <Text color={color} weight="bold" mono={look.isMono}>{title === undefined ? name : inked(kit, look, title, true)}</Text>
      </Box>
      {text === '' ? null : <Markdown text={withFullLinks(text, look.root)} />}
    </Box>
  )
}

export function tasksCard(kit: Kit, look: Look, acts: Acts, id: string, { tasks, source, written = source }: TasksPart): RenderElement {
  const { Box, Text } = kit
  const { paint } = look
  const left = tasks.filter(task => !task.isDone).length
  return framed(kit, look, acts, {
    id,
    title: [
      <Box flexGrow={1} flexShrink={1} minWidth={0}>{left === 0 ? word(kit, look, 'All done', paint.good, true) : word(kit, look, `${left} to do`, paint.text, true)}</Box>,
      word(kit, look, `${tasks.length - left} of ${tasks.length} ticked`, paint.quiet),
    ],
    body: [
      <Box flexDirection="column" width="100%" gap={0.7} paddingX={1.1} paddingY={0.9}>
        {tasks.map(task => (
          <Box width="100%" gap={0.9} paddingLeft={task.deep * 2}>
            <Box flexShrink={0} paddingTop={0.2}>{show(kit, taskBox(task.isDone, paint.good, readable(paint.card, [paint.good], 3), paint.quiet, look.prefs.hasLetters), task.isDone ? 'Done' : 'To do')}</Box>
            <Box flexGrow={1} flexShrink={1} minWidth={0}><Text color={task.isDone ? paint.quiet : paint.text} mono={look.isMono}>{inked(kit, look, task.text)}</Text></Box>
          </Box>
        ))}
      </Box>,
    ],
    copies: [{ mark: 'none', label: 'Copy this list', text: written, said: 'List copied' }],
  })
}

/** Any part but plain words. A chart or formula that can't be drawn well is shown as what it was written from. */
export function partCard(kit: Kit, look: Look, acts: Acts, isOpen: IsOpen, { part, id, drawn, isHalf, hues }: Shown, columns: number | undefined): RenderElement | null {
  switch (part.kind) {
    case 'chart':
    case 'maths':
      if (drawn) return pictureCard(kit, look, acts, id, part.source, drawn)
      return replyCode(kit, look, acts, isOpen, id, { kind: 'code', language: part.kind === 'chart' ? 'mermaid' : 'math', source: part.source })
    case 'table':
      return tableCard(kit, look, acts, id, part, isHalf ? Math.floor((columns ?? USUAL_COLUMNS) / 2) : columns, hues)
    case 'code': {
      const change = part.language === 'diff' ? changeIn(part.source) : null
      if (change) return changeCard(kit, look, acts, isOpen, id, change, part.source)
      return replyCode(kit, look, acts, isOpen, id, part)
    }
    case 'alert':
      return alertCard(kit, look, id, part)
    case 'tasks':
      return tasksCard(kit, look, acts, id, part)
    case 'words':
      return null
  }
}


// The cards inside replies and opened rows: code, command output, changes, lists and tables.
import type { RenderElement } from 'claude-code'

import { APP_CUT, diffLines, newCode } from './calls'
import type { DiffLine } from './calls'
import type { Found } from './calls'
import type { Change } from '../types'
import { copyRow, moreLine, show } from './draw'
import type { Acts, Copy, IsOpen, Kit, Look } from './draw'
import { foldMiddle, LONG, toned, within } from './output'
import type { Tone } from './output'
import { colourDots } from './glyphs'
import { coloursIn, inked } from './inked'
import { addedIn } from './diff'
import { hasFileLink, withFullLinks } from './marks'
import type { CodePart, TablePart } from './reply'
import { columnsOf, extrasOf, isGoodZero, isTight, moodOf, nameKey, tableText } from './table'
import type { Column } from './table'
import { mix, readable } from './color'
import type { Hex } from './color'
import type { Design } from './designs'
import { bead } from './icons'
import { wordsOf } from './reply'

type Frame = { id: string; title: (RenderElement | null)[]; body: RenderElement[]; copies: Copy[]; edge?: string }

const many = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`

/** A number for a card that stays the same: its place in the reply where the id ends in one. */
const placeIn = (id: string) => Number(/:(\d+)$/.exec(id)?.[1] ?? [...id].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) % 997, 0))

/** A card with a title bar, and its copy icons underneath. */
export function framed(kit: Kit, look: Look, acts: Acts, { id, title, body, copies, edge }: Frame): RenderElement {
  const { Box } = kit
  const { paint } = look
  const { design } = paint
  return (
    <Box key={id} flexDirection="column" width="100%">
      <Box flexDirection="column" width="100%" overflow="hidden" padding={0} borderStyle={design?.corners ?? 'round'} borderColor={edge ?? paint.border} backgroundColor={paint.card}>
        {design?.hasTopLine ? <Box width="100%" height={0.2} backgroundColor={edge ?? design.series[placeIn(id) % design.series.length]!} /> : null}
        <Box width="100%" alignItems="center" gap={1} paddingX={1.1} paddingY={0.5} backgroundColor={design?.cardHead ?? paint.sunk}>{title.filter(part => part !== null)}</Box>
        {body}
      </Box>
      {copyRow(kit, look, acts, id, copies)}
    </Box>
  )
}

export const word = (kit: Kit, look: Look, text: string, color: string, isBold = false) => {
  const { Text } = kit
  return <Text color={color} size="footnote" mono={look.isMono} {...(isBold ? { weight: 'bold' as const } : {})}>{text}</Text>
}

const isPartOf = (text: string) => APP_CUT.test(text.slice(-200))

/** What to say of the part of a text that is not drawn; `isPart` where the app itself passed on only its start. */
function undrawn(kit: Kit, look: Look, isPart: boolean, { left, isCut }: { left: number; isCut: boolean }): RenderElement[] {
  const { Box } = kit
  const said = [
    left > 0 ? `${many(left, 'more line')} not drawn.` : '',
    isCut ? 'The end of a very long line is not drawn.' : '',
    isPart ? 'The app passed on only the first part of this.' : left > 0 || isCut ? 'Copy takes all of it.' : '',
  ].filter(words => words !== '').join(' ')
  return said === '' ? [] : [<Box width="100%" paddingX={1.1} paddingY={0.5}>{word(kit, look, said, look.paint.quiet)}</Box>]
}

type Source = { id: string; source: string; language?: string; path?: string; name: string; startLine?: number; folds: boolean; isPart?: boolean }

/** Code with line numbers. It folds when long; the copy icon always takes all of it. */
export function codeCard(kit: Kit, look: Look, acts: Acts, isOpen: IsOpen, code: Source): RenderElement {
  const { Box, Code } = kit
  const lines = code.source.split('\n')
  const isLong = code.folds && lines.length > LONG
  const isAll = !isLong || isOpen(`${code.id}:more`, false)
  const fit = within(isAll ? lines : lines.slice(0, LONG), undefined, look.room)
  const { shown } = fit
  const isDiff = code.language === 'diff'
  return framed(kit, look, acts, {
    id: code.id,
    title: [word(kit, look, code.name, look.paint.text, true), word(kit, look, many(lines.length, 'line'), look.paint.quiet)],
    body: [
      <Box width="100%" paddingX={1.1} paddingY={0.5}>
        <Code source={shown.join('\n')} startLine={code.startLine ?? 1} {...(code.language ? { language: code.language } : {})} {...(code.path ? { path: code.path } : {})} />
      </Box>,
      ...undrawn(kit, look, code.isPart ?? isPartOf(code.source), fit),
      ...(isLong ? [moreLine(kit, look, `${code.id}-more`, isAll ? 'Show less' : `${lines.length - LONG} more`, acts.turn(`${code.id}:more`, !isAll))] : []),
    ],
    copies: [
      { mark: 'none', label: isDiff ? 'Copy this change' : 'Copy this code', text: code.source, said: isDiff ? 'Change copied' : 'Code copied' },
      ...(isDiff ? [{ mark: 'plus' as const, label: 'Copy only the new code', text: addedIn(code.source), said: 'New code copied' }] : []),
    ],
  })
}

export const replyCode = (kit: Kit, look: Look, acts: Acts, isOpen: IsOpen, id: string, part: CodePart) =>
  codeCard(kit, look, acts, isOpen, { id, source: part.source, language: part.language, name: part.language || 'text', folds: look.prefs.foldsCode })

const MOST_COLOURED = 1500

/** Lines of output as one text, so that a selection runs across them, with its telling words coloured. */
function output(kit: Kit, look: Look, lines: readonly string[]): RenderElement {
  const { Text } = kit
  const { paint } = look
  const colors: Record<Exclude<Tone, 'plain'>, string> = { path: paint.web, number: paint.find, good: paint.good, error: paint.error, warning: paint.warning }
  const parts: (string | RenderElement)[] = []
  let coloured = 0
  const plain = (text: string) => {
    const last = parts.length - 1
    if (typeof parts[last] === 'string') parts[last] += text
    else parts.push(text)
  }
  lines.forEach((line, at) => {
    if (at > 0) plain('\n')
    for (const piece of toned(line)) {
      // A drawing holds only so many pieces. Past that the words stay, in plain ink.
      if (piece.tone === 'plain' || coloured >= MOST_COLOURED) plain(piece.text)
      else if (++coloured) parts.push(<Text color={colors[piece.tone]} {...(piece.tone === 'path' || piece.tone === 'number' ? {} : { weight: 'semibold' as const })}>{piece.text}</Text>)
    }
  })
  return <Text mono color={paint.text} size="footnote">{parts}</Text>
}

/** Letters for each end of a folded output. */
const HALF = 18_000

/** What a command printed. Long output keeps its start and its end, with the middle folded. */
export function outputCard(kit: Kit, look: Look, acts: Acts, isOpen: IsOpen, id: string, text: string, isFailed: boolean): RenderElement {
  const { Box } = kit
  const lines = text.replace(/\s+$/, '').split('\n')
  const folded = foldMiddle(lines)
  const isAll = folded.hidden === 0 || isOpen(`${id}:more`, false)
  const half = look.room === undefined ? HALF : look.room / 2
  const head = within(isAll ? lines : folded.head, undefined, isAll ? look.room : half)
  const tail = within(folded.tail, undefined, half)
  const pad = (inside: RenderElement) => <Box width="100%" paddingX={1.1} paddingY={0.5}>{inside}</Box>
  const isEmpty = text.trim() === ''
  const turn = acts.turn(`${id}:more`, !isAll)
  return framed(kit, look, acts, {
    id,
    ...(isFailed ? { edge: look.paint.error } : {}),
    title: [
      word(kit, look, 'Output', look.paint.text, true),
      word(kit, look, isEmpty ? 'nothing printed' : many(lines.length, 'line'), look.paint.quiet),
      isFailed ? <Box padding={0} borderStyle="round" borderColor={look.paint.error} paddingX={0.5}>{word(kit, look, 'failed', look.paint.error, true)}</Box> : null,
    ],
    body: isEmpty ? [] : [
      pad(output(kit, look, head.shown)),
      ...undrawn(kit, look, isAll && isPartOf(text), head),
      ...(folded.hidden > 0 ? [moreLine(kit, look, `${id}-more`, isAll ? 'Show less' : `${folded.hidden} lines in between`, turn)] : []),
      ...(isAll ? [] : [pad(output(kit, look, tail.shown)), ...undrawn(kit, look, isPartOf(text), tail)]),
    ],
    copies: [{ mark: 'none', label: 'Copy the output', text: isEmpty ? '' : text, said: 'Output copied' }],
  })
}

/** Plain words that may be long: an answer from the web or a connector. */
export function answerCard(kit: Kit, look: Look, acts: Acts, isOpen: IsOpen, id: string, name: string, text: string): RenderElement {
  const { Box, Text } = kit
  const lines = text.replace(/\s+$/, '').split('\n').flatMap(line => line.match(/[\s\S]{1,400}/g) ?? [''])
  const isLong = lines.length > LONG
  const isAll = !isLong || isOpen(`${id}:more`, false)
  const fit = within(isAll ? lines : lines.slice(0, LONG), undefined, look.room)
  return framed(kit, look, acts, {
    id,
    title: [word(kit, look, name, look.paint.text, true)],
    body: text.trim() === '' ? [] : [
      <Box width="100%" paddingX={1.1} paddingY={0.5}><Text color={look.paint.text} size="footnote" mono={look.isMono}>{fit.shown.join('\n')}</Text></Box>,
      ...undrawn(kit, look, isPartOf(text), fit),
      ...(isLong ? [moreLine(kit, look, `${id}-more`, isAll ? 'Show less' : 'Show all', acts.turn(`${id}:more`, !isAll))] : []),
    ],
    copies: [{ mark: 'none', label: 'Copy the result', text: text.trim() === '' ? '' : text, said: 'Result copied' }],
  })
}

/** What a search found, one match to a line, the file and line number apart from the text. */
export function matchCard(kit: Kit, look: Look, acts: Acts, isOpen: IsOpen, id: string, { lines: matches, count, notes, isPart }: Found): RenderElement {
  const { Box, Text } = kit
  const { paint } = look
  const isLong = matches.length > LONG
  const isAll = !isLong || isOpen(`${id}:more`, false)
  const fit = within(isAll ? matches : matches.slice(0, LONG), undefined, look.room)
  return framed(kit, look, acts, {
    id,
    title: [word(kit, look, 'Matches', paint.text, true), word(kit, look, String(count), paint.quiet)],
    body: matches.length === 0 ? [<Box paddingX={1.1} paddingY={0.5}>{word(kit, look, 'Nothing found', paint.quiet)}</Box>] : [
      <Box width="100%" flexDirection="column" paddingX={1.1} paddingY={0.5}>
        {fit.shown.map(match => {
          const [, place, rest] = /^((?:[^:\s]+\/)*[^:\s]+:\d+)[:-](.*)$/.exec(match) ?? []
          return <Text mono size="footnote" color={paint.text}>{place === undefined ? match : [<Text color={paint.web}>{place}</Text>, `  ${rest!.trim()}`]}</Text>
        })}
      </Box>,
      ...undrawn(kit, look, isPart, fit),
      ...(isLong ? [moreLine(kit, look, `${id}-more`, isAll ? 'Show less' : `Show all ${many(matches.length, 'line')}`, acts.turn(`${id}:more`, !isAll))] : []),
      ...notes.map(note => <Box paddingX={1.1} paddingY={0.5}>{word(kit, look, note, paint.quiet)}</Box>),
    ],
    copies: [{ mark: 'none', label: 'Copy the matches', text: matches.join('\n'), said: 'Matches copied' }],
  })
}

const LONGEST_LINE = 2000

/** An edit: old and new line numbers, and the lines that came and went. `source`: the change as it was written, which is what gets copied. */
export function changeCard(kit: Kit, look: Look, acts: Acts, isOpen: IsOpen, id: string, change: Change, source?: string): RenderElement {
  const { Box, Text } = kit
  const { paint } = look
  const all = diffLines(change.hunks)
  const isLong = all.length > LONG * 2
  const isAll = !isLong || isOpen(`${id}:more`, false)
  const long = all.map(line => line.text.slice(0, LONGEST_LINE))
  const rows = all.slice(0, within(long.slice(0, isAll ? 300 : LONG), undefined, look.room).shown.length)
  const highest = all.reduce((most, { old = 0, now = 0 }) => Math.max(most, old, now), 0)
  // Two columns as wide as the longest number: the line's place before the change, and after it.
  const places = (line: DiffLine) => [line.old, line.now].map(place => (
    <Box width={`${highest}`.length + 0.5} flexShrink={0} justifyContent="flex-end"><Text mono size="footnote" color={paint.quiet}>{`${place ?? ' '}`}</Text></Box>
  ))
  const text = source ?? change.hunks.map(hunk => hunk.lines.join('\n')).join('\n')
  return framed(kit, look, acts, {
    id,
    title: [
      word(kit, look, change.path.split('/').at(-1)!, change.isNew ? paint.good : paint.warning, true),
      change.isRough ? null : word(kit, look, `+${change.added}`, paint.good, true),
      change.isRough ? null : word(kit, look, `−${change.removed}`, paint.error, true),
    ],
    body: [
      ...rows.map(line => {
        const [ground, side, ink] =
          line.mark === '+' ? [paint.added, paint.good, paint.good] : line.mark === '-' ? [paint.removed, paint.error, paint.error] : [paint.card, paint.card, paint.quiet]
        if (line.mark === '…') return line.text === ''
          ? <Box width="100%" justifyContent="center" backgroundColor={paint.sunk}>{word(kit, look, '⋯', paint.quiet)}</Box>
          : <Box width="100%" paddingX={1.1} paddingY={0.3} backgroundColor={paint.sunk}>{word(kit, look, line.text.slice(0, LONGEST_LINE), paint.quiet, true)}</Box>
        return (
          <Box width="100%" alignItems="stretch" gap={0.5} backgroundColor={ground}>
            <Box width={0.35} flexShrink={0} backgroundColor={side} />
            {places(line)}
            <Box width={1} flexShrink={0} justifyContent="center"><Text mono size="footnote" color={ink} weight="bold">{line.mark === '-' ? '−' : line.mark}</Text></Box>
            <Box flexGrow={1} flexShrink={1} minWidth={0}><Text mono size="footnote" color={paint.text}>{line.text === '' ? ' ' : line.text.slice(0, LONGEST_LINE)}</Text></Box>
          </Box>
        )
      }),
      ...undrawn(kit, look, false, { left: Math.max(0, (isLong && !isAll ? LONG : all.length) - rows.length), isCut: rows.some(line => line.text.length > LONGEST_LINE) }),
      ...(isLong ? [moreLine(kit, look, `${id}-more`, isAll ? 'Show less' : `${all.length - LONG} more`, acts.turn(`${id}:more`, !isAll))] : []),
    ],
    copies: [
      { mark: 'none', label: 'Copy this change', text, said: 'Change copied' },
      { mark: 'plus', label: 'Copy only the new code', text: newCode(change.hunks), said: 'New code copied' },
    ],
  })
}

/** A cell's text for the app's element for words: breaks as that knows them, and nothing at its start that would make it a list or a heading. */
const asOneLine = (text: string) => text.replace(/(`+).+?\1(?!`)|\s*<br\s*\/?>\s*/gi, (whole, code) => (code ? whole : '  \n')).replace(/^(\s*)(#{1,6}\s|[-+*]\s|>)/gm, '$1\\$2').replace(/^(\s*\d+)([.)]\s)/gm, '$1\\$2')

function cell(kit: Kit, look: Look, column: Column, text: string, isHead: boolean, tight: boolean): RenderElement {
  const { Box, Markdown, Text } = kit
  const { paint } = look
  const color = isHead ? paint.onHead : isGoodZero(column, text) ? paint.good : paint.text
  // Only the app's element for words opens files.
  if (hasFileLink(text) && !isHead) return (
    <Box
      width={`${column.width}%`} flexShrink={1} minWidth={0}
      justifyContent={column.align === 'right' ? 'flex-end' : column.align === 'center' ? 'center' : 'flex-start'}
      paddingX={tight ? 0.7 : 1.5} paddingY={tight ? 0.5 : 0.9}
    >
      <Markdown text={withFullLinks(asOneLine(text), look.root)} />
    </Box>
  )
  const spans = inked(kit, look, text, isHead)
  const colours = isHead ? [] : coloursIn(text)
  return (
    <Box
      width={`${column.width}%`} flexShrink={1} minWidth={0}
      justifyContent={column.align === 'right' ? 'flex-end' : column.align === 'center' ? 'center' : 'flex-start'}
      paddingX={tight ? 0.7 : 1.5} paddingY={tight ? 0.5 : 0.9} {...(colours.length > 0 ? { alignItems: 'center' as const, gap: 0.8 } : {})}
    >
      {colours.length > 0 ? <Box flexShrink={0}>{show(kit, colourDots(colours, paint.border), '')}</Box> : null}
      <Text color={color} mono={look.isMono} {...(tight ? { size: 'footnote' as const } : {})} {...(isHead ? { weight: 'bold' as const } : column.align === 'right' ? { tabular: true } : {})}
        {...(!isHead && isGoodZero(column, text) ? { weight: 'semibold' as const } : {})}>
        {spans.length === 0 ? ' ' : spans}
      </Text>
    </Box>
  )
}

const sideOf = ({ align }: Column) => (align === 'right' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start')

/** A table in one of the shapes that a skin may bring, with all that its numbers have to show. */
function shapedTable(kit: Kit, look: Look, design: Design, table: TablePart, columns: readonly Column[], tight: boolean, room: number, hues?: ReadonlyMap<string, Hex>): RenderElement {
  const { Box, Text } = kit
  const { paint } = look
  const { heat, bar } = extrasOf(table, columns, room, design.table === 'heat')
  const isRuled = design.table === 'ruled'
  // Colours of the skin only: the deepest tint still lets the words on it read at 10 to 1.
  const tint = (place: 0 | 1, depth: number) => mix(paint.card, design.series[place === 0 ? 0 : 2]!, 0.05 + 0.2 * depth)
  const pads = { paddingX: tight ? 0.7 : 1.5, paddingY: tight ? 0.5 : 0.9 }
  const own = (column: Column, text: string, line: number, at: number): RenderElement => {
    // The first column says what a row is about.
    const mood = at === 0 ? undefined : moodOf(table.head[at]!, column, text, table.rows[line]![0])
    const [hue, warm] = [at === 0 ? hues?.get(nameKey(wordsOf(text))) : undefined, heat.get(at)]
    const depth = warm?.depth[line]
    const share = bar?.at === at ? bar.shares[line] : undefined
    const hasMark = mood !== undefined || depth !== undefined || bar?.at === at || (at === 0 && hues !== undefined)
    if (!hasMark || hasFileLink(text)) return cell(kit, look, { ...column, wantsZero: false }, text, false, tight)
    const color = mood === undefined ? paint.text : mood === 'good' ? paint.good : paint.error
    const pill = mood !== undefined && design.table === 'pills' ? mix(paint.card, color, 0.2) : undefined
    const ground = depth === undefined ? undefined : tint(warm!.place, depth)
    const spans = inked(kit, look, text)
    const words = (
      <Text color={mood === undefined ? color : readable(color, [pill ?? ground ?? paint.card], 4.5)} mono={look.isMono} {...(tight ? { size: 'footnote' as const } : {})} {...(column.align === 'right' ? { tabular: true } : {})}
        {...(mood === undefined ? {} : { weight: 'semibold' as const })}>
        {spans.length === 0 ? ' ' : spans}
      </Text>
    )
    return (
      <Box width={`${column.width}%`} flexShrink={1} minWidth={0} alignItems="center" justifyContent={sideOf(column)} gap={0.8} {...pads} {...(ground === undefined ? {} : { backgroundColor: ground })}>
        {at === 0 && hues ? <Box flexShrink={0} width={1.4}>{hue === undefined ? null : show(kit, bead(hue, 12))}</Box> : null}
        {bar?.at === at ? <Box flexGrow={1} flexShrink={1} minWidth={0}>{share === undefined || share === 0 ? null : <Box width={`${share}%`} height={0.35} backgroundColor={design.series[0]!} />}</Box> : null}
        {bar?.at === at ? <Box flexShrink={0} width={bar.letters * 1.15 + 1.4} justifyContent="flex-end">{words}</Box>
          : pill === undefined ? words : <Box flexShrink={0} padding={0} paddingX={0.7} borderStyle="round" borderColor={pill} backgroundColor={pill}>{words}</Box>}
      </Box>
    )
  }
  const headLook = isRuled ? { ...look, paint: { ...paint, onHead: paint.head } } : look
  const hairline = <Box width="100%" height={0.05} backgroundColor={paint.border} />
  return (
    <Box flexDirection="column" width="100%" overflow="hidden" padding={0} {...(isRuled ? {} : { borderStyle: design.corners, borderColor: paint.border, backgroundColor: paint.card })}>
      <Box width="100%" alignItems="center" {...(isRuled ? {} : { backgroundColor: paint.head })}>{columns.map((column, at) => cell(kit, headLook, column, table.head[at]!, true, tight))}</Box>
      {design.rule ? <Box width="100%" height={design.rule.high / 20} backgroundColor={design.rule.color} /> : null}
      {table.rows.flatMap((row, line) => [
        <Box width="100%" alignItems={heat.size > 0 ? 'stretch' : 'center'} {...(isRuled ? {} : { backgroundColor: line % 2 === 1 ? paint.stripe : paint.card })}>
          {columns.map((column, at) => own(column, row[at]!, line, at))}
        </Box>,
        ...(isRuled || (design.table === 'heat' && line < table.rows.length - 1) ? [hairline] : []),
      ])}
    </Box>
  )
}

/** With more rows than this a table is in the app's own type, which is lighter to draw. */
const MOST_ROWS = 200

/** A table as a card. The header is the frame's own first row, edge to edge, with nothing between the two. */
export function tableCard(kit: Kit, look: Look, acts: Acts, id: string, table: TablePart, room?: number, hues?: ReadonlyMap<string, Hex>): RenderElement {
  const { Box, Markdown } = kit
  const { paint, prefs } = look
  const columns = columnsOf(table)
  const tight = isTight(columns, room)
  const isApps = prefs.tables === 'select' || table.rows.length > MOST_ROWS || table.head.some(hasFileLink)
  const frame = { flexDirection: 'column', width: '100%', overflow: 'hidden', padding: 0, borderStyle: paint.design?.corners ?? 'round', borderColor: paint.border, backgroundColor: paint.card } as const
  return (
    <Box key={id} flexDirection="column" width="100%">
      {isApps ? (
        <Box {...frame} paddingX={1.1} paddingY={0.5}><Markdown text={withFullLinks(table.source, look.root)} /></Box>
      ) : paint.design ? shapedTable(kit, look, paint.design, table, columns, tight, room ?? 78, hues) : (
        <Box {...frame}>
          <Box width="100%" alignItems="center" backgroundColor={paint.head}>{columns.map((column, at) => cell(kit, look, column, table.head[at]!, true, tight))}</Box>
          {table.rows.map((row, line) => (
            <Box width="100%" alignItems="center" backgroundColor={line % 2 === 1 ? paint.stripe : paint.card}>
              {columns.map((column, at) => cell(kit, look, column, row[at]!, false, tight))}
            </Box>
          ))}
        </Box>
      )}
      {copyRow(kit, look, acts, id, [
        { mark: 'none', label: 'Copy this table', text: table.written ?? table.source, said: 'Table copied' },
        { mark: 'lines', label: 'Copy this table as plain text', text: tableText(table), said: 'Table copied as plain text' },
      ])}
    </Box>
  )
}

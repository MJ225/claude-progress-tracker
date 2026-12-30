// What the app's own commands print, such as /cost and /context, in tables and cards.
import type { RenderElement } from 'claude-code'

import { framed, tableCard, word } from './blocks'
import { printed } from './calls'
import type { Acts, Kit, Look } from './draw'
import { inked } from './inked'
import { isPlain, withFullLinks } from './marks'
import { partsOf } from './reply'
import type { TablePart } from './reply'

const HEADING = /^#{1,6}\s+(.+?)\s*#*$/
/** What begins a line that is no figure: a point of a list, a quote, a row of a table, code. */
const MARKED = /^\s*(?:[-*+•>|`#]|\d+[.)]\s)/

/** A value of more letters than this takes a row of its own. */
const LONG = 32

type Figure = { name: string; value: string }
export type Piece = { kind: 'figures'; figures: Figure[] } | { kind: 'table'; table: TablePart } | { kind: 'heading'; text: string } | { kind: 'words'; text: string }

/** One line as a figure: a few words, a colon, and what stands after it. With nothing after it, it heads the lines below. */
function figureIn(written: string): Figure | null {
  const line = written.replace(/\*\*/g, '')
  const colon = `${line} `.search(/:\s/)
  const name = line.slice(0, colon).trim()
  if (colon < 1 || MARKED.test(line) || /[`|*]/.test(name) || name.split(/\s+/).length > 6) return null
  return { name, value: line.slice(colon + 1).trim() }
}

/** The figures in a paragraph, if every line of it is one and two or more have a value. */
function figuresIn(paragraph: string): Figure[] | null {
  const figures = paragraph.split('\n').map(figureIn)
  return figures.every(figure => figure !== null) && figures.filter(figure => figure.value !== '').length > 1 ? figures : null
}

/** Paragraph by paragraph: figures, headings, tables and words. Null when it is all words, which the app draws well itself. */
export function piecesOf(output: string): Piece[] | null {
  const text = printed(output).replace(/\s+$/, '')
  const pieces: Piece[] = []
  for (const part of partsOf(text, { tables: true }) ?? [{ kind: 'words' as const, text }]) {
    if (part.kind === 'table') {
      pieces.push({ kind: 'table', table: part })
      continue
    }
    // Code among it means that this is no plain list of figures.
    if (part.kind !== 'words') return null
    // A heading is a paragraph of its own, with or without empty lines around it.
    for (const paragraph of part.text.replace(/^#{1,6}\s.*$/gm, '\n$&\n').split(/\n\s*\n/)) {
      const lines = paragraph.replace(/^(?:\s*\n)+|\s+$/g, '')
      if (lines === '') continue
      const [heading, figures, before] = [HEADING.exec(lines), figuresIn(lines), pieces.at(-1)]
      if (heading) pieces.push({ kind: 'heading', text: heading[1]!.replace(/\*\*/g, '') })
      else if (figures && before?.kind === 'figures') before.figures.push(...figures)
      else if (figures) pieces.push({ kind: 'figures', figures })
      // Words that follow each other stay one text, so that a list with gaps is still one list.
      else if (before?.kind === 'words') before.text += `\n\n${lines}`
      else pieces.push({ kind: 'words', text: lines })
    }
  }
  return pieces.some(piece => piece.kind === 'figures' || piece.kind === 'table') ? pieces : null
}

export function commandCard(kit: Kit, look: Look, acts: Acts, id: string, command: string, pieces: readonly Piece[], columns: number | undefined): RenderElement {
  const { Box, Markdown, Text } = kit
  const { paint, isMono } = look
  /** Solid tiles, their colours in turn. */
  const solid = (figures: readonly Figure[], tiles: readonly { fill: string; ink: string }[]) => {
    let count = -1
    return (
      <Box width="100%" flexWrap="wrap" gap={1} paddingX={1.1} paddingY={1}>{figures.map(({ name: under, value }) => {
        if (value === '') return <Box width="100%" paddingY={0.2}>{word(kit, look, under, paint.accent, true)}</Box>
        count += 1
        const { fill, ink } = tiles[count % tiles.length]!
        return (
          <Box flexDirection="column" flexGrow={1} minWidth={14} {...(value.length > LONG ? { width: '100%' } : {})} padding={0} paddingX={1.3} paddingY={0.9} borderStyle="round" borderColor={fill} backgroundColor={fill}>
            <Text color={ink} mono={isMono} weight="bold" size={value.length > 14 ? 'body' : 'title'} tabular>{isPlain(value) ? inked(kit, look, value, true) : value}</Text>
            {word(kit, look, under, ink)}
          </Box>
        )
      })}</Box>
    )
  }
  let isNamed = false
  return (
    <Box key={id} flexDirection="column" width="100%" gap={1}>
      {pieces.map((piece, at) => {
        if (piece.kind === 'heading') return <Text color={paint.text} weight="bold" mono={isMono}>{piece.text}</Text>
        if (piece.kind === 'words') return <Markdown text={withFullLinks(piece.text, look.root)} />
        if (piece.kind === 'table') return tableCard(kit, look, acts, `${id}:${at}`, piece.table, columns)
        const name = isNamed ? 'More' : `/${command}`
        isNamed = true
        return framed(kit, look, acts, {
          id: `${id}:${at}`,
          title: [word(kit, look, name, paint.accent, true)],
          // Tiles, the value large and its name small beneath, as many beside each other as there is room for.
          body: [paint.design ? solid(piece.figures, paint.design.tiles) : <Box width="100%" flexWrap="wrap" paddingX={0.6} paddingY={0.5}>{piece.figures.map(({ name: under, value }) => (value === ''
            ? <Box width="100%" paddingX={0.6} paddingY={0.4}>{word(kit, look, under, paint.accent, true)}</Box>
            : (
              <Box flexDirection="column" minWidth={11} {...(value.length > LONG ? { width: '100%' } : {})} paddingX={0.6} paddingY={0.4}>
                <Text color={paint.text} mono={isMono} weight="semibold" tabular>{isPlain(value) ? inked(kit, look, value) : value}</Text>
                {word(kit, look, under, paint.quiet)}
              </Box>
            )))}</Box>],
          copies: [{ mark: 'none', label: 'Copy these figures', text: piece.figures.map(({ name: under, value }) => `${under}: ${value}`.trim()).join('\n'), said: 'Figures copied' }],
        })
      })}
    </Box>
  )
}

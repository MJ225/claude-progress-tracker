// From a chart as Claude wrote it to a picture, or to null when its source should be shown instead.
import type { Paint } from '../skins'
import { drawArchitecture } from './architecture'
import { drawBlocks } from './blocks'
import { drawC4 } from './c4'
import { drawFlow, SMALLEST } from './flow'
import { drawGantt } from './gantt'
import { drawGit } from './git'
import { drawJourney } from './journey'
import { drawKanban } from './kanban'
import { drawMindmap } from './mindmap'
import { drawPacket } from './packet'
import { frame, seriesOf, toldApart } from './pen'
import type { Drawn, Named, Pen } from './pen'
import { drawPie } from './pie'
import { drawPlot } from './plot'
import { drawQuadrant } from './quadrant'
import { drawRadar } from './radar'
import { drawSankey } from './sankey'
import { scriptOf } from './source'
import type { Script } from './source'
import { drawTimeline } from './timeline'
import { drawTreemap } from './treemap'

export type Picture = { type: string; title?: string; count: string; say: string; names?: Named[]; source: string; width: number; height: number }

type Draw = (pen: Pen, script: Script) => Drawn
/** Each kind of chart: the name on its card, what draws it, and the words it may begin with. */
const KINDS: readonly [name: string, draw: Draw, ...words: string[]][] = [
  // How something goes.
  ['Flowchart', drawFlow, 'flowchart', 'graph'],
  ['Journey', drawJourney, 'journey'],
  ['Git', drawGit, 'gitgraph'],
  // When it happens.
  ['Gantt', drawGantt, 'gantt'],
  ['Timeline', drawTimeline, 'timeline'],
  // How much of it.
  ['Chart', drawPlot, 'xychart', 'xychart-beta'],
  ['Pie', drawPie, 'pie'],
  ['Radar', drawRadar, 'radar', 'radar-beta'],
  ['Flow', drawSankey, 'sankey', 'sankey-beta'],
  ['Treemap', drawTreemap, 'treemap', 'treemap-beta'],
  // What there is to think about, and to do.
  ['Mind map', drawMindmap, 'mindmap'],
  ['Quadrants', drawQuadrant, 'quadrantchart'],
  ['Board', drawKanban, 'kanban'],
  // What it is made of.
  ['Architecture', drawArchitecture, 'architecture', 'architecture-beta'],
  ['System context', drawC4, 'c4context'],
  ['Containers', drawC4, 'c4container'],
  ['Components', drawC4, 'c4component'],
  ['C4', drawC4, 'c4dynamic', 'c4deployment'],
  ['Blocks', drawBlocks, 'block', 'block-beta'],
  ['Packet', drawPacket, 'packet', 'packet-beta'],
]
const BY_WORD = new Map(KINDS.flatMap(([name, draw, ...words]) => words.map((word): [string, { name: string; draw: Draw }] => [word, { name, draw }])))

/** The tallest a picture may be; a taller one is easier to read as text. */
const TALLEST = 1800
/** One picture's share of what a whole reply may hold. */
const LONGEST = 48_000
/** A chart written at more length than this holds more words than a picture has room for. */
const MOST_WRITTEN = 16_000

export function pictureOf(source: string, paint: Paint, room: number, isMoving = false): Picture | null {
  if (source.length > MOST_WRITTEN) return null
  try {
    const script = scriptOf(source)
    const kind = script && BY_WORD.get(script.kind)
    if (!script || !kind) return null
    const drawn = toldApart(() => kind.draw({ paint, room, color: seriesOf(paint) }, script))
    if (!drawn || ![drawn.width, drawn.height].every(size => Number.isFinite(size) && size > 0) || /NaN|Infinity/.test(drawn.body)) return null
    const scale = Math.min(1, room / Math.ceil(drawn.width))
    if (scale < SMALLEST - 0.001 || drawn.height * scale > TALLEST) return null
    const picture = frame(drawn, isMoving, scale)
    if (picture.source.length > LONGEST) return null
    return { ...picture, type: kind.name, count: drawn.count, say: drawn.say, ...(drawn.names ? { names: drawn.names } : {}), ...(script.title ? { title: script.title } : {}) }
  } catch {
    // Whatever was wrong with it, its source is still there to read.
    return null
  }
}

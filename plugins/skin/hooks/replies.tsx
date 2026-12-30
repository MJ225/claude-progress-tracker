// A whole reply drawn in parts: which are ours, which stay the app's, and which charts come in moving.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, RenderElement } from 'claude-code'

import { tableCard } from './blocks'
import { partCard, rowsOf } from './cards'
import type { Shown } from './cards'
import { opened } from './open'
import type { Acts, Kit, Look } from './draw'
import { plainInWords } from './maths/display'
import { passage, passagesOf, settled } from './inked'
import { hasFileLink, withFullLinks } from './marks'
import { beforeOpenCode, hasNamedLink, needsApp, partsOf, writtenOf } from './reply'
import type { Part } from './reply'

/** Letters one drawing of a reply may take, all its marks among them. The app refuses 100,000. */
export const MOST_DRAWN = 92_000
const REFUSED = 98_000
const RISE_MS = 1300

/** The charts that have begun to come in: whether each still does, and the place it does so in. */
const rising = new Map<string, { isOn: boolean; place?: string }>()
/** Whether each reply that ends in a table beside something else is the one now being typed. */
const fresh = new Map<string, boolean>()
let isAnswering = false

export const answers = (isOn: boolean) => {
  isAnswering = isOn
  if (!isOn) return
  rising.clear()
  fresh.clear()
}

/** Whether a chart is one Claude has just written, rather than one scrolled back to while Claude is busy. */
async function isFresh($: EngineInterface, source: string): Promise<boolean> {
  try {
    const messages = await $.session.messages()
    let asked = messages.length - 1
    while (asked >= 0 && !(messages[asked]!.role === 'user' && messages[asked]!.text.trim() !== '')) asked -= 1
    return !messages.slice(0, Math.max(0, asked)).some(message => message.role === 'assistant' && message.text.includes(source))
  } catch {
    return false
  }
}

/** Says which charts move. Each does so once: when it is done, a note in the chat's state has it drawn still. */
async function movers($: EngineInterface, look: Look, parts: readonly Part[], ids: readonly string[]): Promise<Set<string>> {
  const found = new Set<string>()
  if (look.isStill) return found
  for (const [at, part] of parts.entries()) {
    if (part.kind !== 'chart') continue
    const id = ids[at]!
    const isDone = await read($, atom({ plugin: 'skin', key: 'risen', id } as const, false))
    if (isDone) continue
    if (!rising.has(id)) {
      if (!isAnswering) continue
      const isOn = await isFresh($, part.source)
      rising.set(id, { isOn })
      if (isOn) $.clock.after(RISE_MS, async () => {
        rising.set(id, { isOn: false })
        await update($, atom({ plugin: 'skin', key: 'risen', id } as const, false), () => true)
      })
    }
    if (rising.get(id)!.isOn) found.add(id)
  }
  return found
}

const placeOf = (isHalf: boolean, columns: number | undefined) => `${isHalf ? 'half' : 'whole'} ${columns}`

export type Cut = { text: string; parts: Part[] | null }

/** What of a text is drawn here. `parts` is null where the app draws it whole, with `text` in place of the text given. */
export function cutOf(given: string, { prefs, paint }: Look, isWhole = false): Cut {
  const text = prefs.hasMaths ? plainInWords(given) : given
  if (hasNamedLink(text)) return { text, parts: null }
  const parts = partsOf(text, { isWhole, tables: prefs.tables !== 'plain', extras: { charts: prefs.hasCharts, maths: prefs.hasMaths, alerts: prefs.hasAlerts, tasks: prefs.hasAlerts } }, given)
  if (parts) return { text, parts }
  // For the colour of a little code no link to a file is put at risk.
  const hasOwnWords = !hasFileLink(paint.design ? settled(text) : text) && prefs.code !== 'app' && !needsApp(text) && passagesOf(text, !!paint.design).some(one => one.kind !== 'app')
  return { text, parts: hasOwnWords ? [{ kind: 'words', text }] : null }
}

/** The one stretch of words that is the app's own drawing, or null where there would have to be two. */
function appsPart(parts: readonly Part[]): number | undefined | null {
  const apps = parts.flatMap((part, at) => (part.kind === 'words' && needsApp(part.text) ? [at] : []))
  // Code still being typed can wait for its button, so that the cards above don't come and go.
  const last = parts.at(-1)!
  if (apps.length > 1 && apps.at(-1) === parts.length - 1 && last.kind === 'words' && !needsApp(beforeOpenCode(last.text))) apps.pop()
  if (apps.length > 1) return null
  if (apps.length === 1) return apps[0]
  const linked = parts.findIndex(part => part.kind === 'words' && hasFileLink(part.text))
  return linked === -1 ? undefined : linked
}

/**
 * The parts, drawn. The app fills only the first of its own drawings in a tree, so one stretch of words may be the
 * app's; with two that must be, the answer is null and the whole reply is.
 */
export async function drawnParts($: EngineInterface, kit: Kit, look: Look, acts: Acts, name: string, parts: readonly Part[], columns: number | undefined, isTyping: () => Promise<boolean>, theirs: (text: string, isFirst: boolean) => Promise<RenderElement>): Promise<RenderElement | null> {
  const { Box, Markdown } = kit
  const apps = appsPart(parts)
  if (apps === null) return null
  const ids = parts.map((_, at) => `${name}:${at}`)
  const isOpen = await opened($, ids.map(id => `${id}:more`))
  const moving = await movers($, look, parts, ids)
  const isMoving = (id: string, isHalf: boolean) => moving.has(id) && [undefined, placeOf(isHalf, columns)].includes(rising.get(id)?.place)
  const [before, last] = [parts.at(-2), parts.at(-1)!]
  let isGrowing = false
  if (last.kind === 'table' && (before?.kind === 'chart' || before?.kind === 'table') && (await isTyping())) {
    if (!fresh.has(name)) fresh.set(name, await isFresh($, before.kind === 'table' ? (before.written ?? before.source) : before.source))
    isGrowing = fresh.get(name)!
  }
  const rows = rowsOf(parts, ids, look, columns, isMoving, isGrowing)
  // One that gets another size on its way in is drawn still, or it would come in twice.
  for (const { id, isHalf } of rows.flat()) if (moving.has(id)) rising.set(id, isMoving(id, isHalf) ? { isOn: true, place: placeOf(isHalf, columns) } : { isOn: false })

  const written = parts.map(part => writtenOf(part))
  const plain = (text: string) => <Markdown text={withFullLinks(text, look.root)} />
  const light = { ...look, prefs: { ...look.prefs, tables: 'select' as const } }
  /** The ways to draw a row, the best first and the one that takes the least last. */
  const waysOf = (row: readonly Shown[], at: number): (() => RenderElement[])[] => {
    const [first] = row
    if (row.length === 2) return [
      () => [
        <Box width="100%" gap={1.5} alignItems="flex-start">
          {row.map(one => <Box width="50%" flexShrink={1} minWidth={0}>{partCard(kit, look, acts, isOpen, one, columns)}</Box>)}
        </Box>,
      ],
      () => [plain(`${written[at]}\n\n${written[at + 1]}`)],
    ]
    const { part, id } = first!
    if (part.kind === 'words') return [...(look.prefs.code === 'app' ? [] : [() => passagesOf(part.text, !!look.paint.design).map(one => passage(kit, look, one))]), () => [plain(part.text)]]
    return [
      () => [partCard(kit, look, acts, isOpen, first!, columns)!],
      ...(part.kind === 'table' ? [() => [tableCard(kit, light, acts, id, part, columns)]] : []),
      () => [plain(written[at]!)],
    ]
  }
  const drawn: RenderElement[] = []
  let at = 0
  // What the parts still to come take at the least is kept free for them.
  let [used, rest] = [0, written.reduce((sum, text) => sum + JSON.stringify(text).length + 100, 0)]
  for (const row of rows) {
    for (const text of written.slice(at, at + row.length)) rest -= JSON.stringify(text).length + 100
    if (apps === at) {
      drawn.push(await theirs(written[at]!, at === 0))
      used += written[at]!.length
    } else {
      const ways = waysOf(row, at)
      for (const [place, way] of ways.entries()) {
        const made = way()
        const size = JSON.stringify(made).length
        if (place < ways.length - 1 && used + size + rest > MOST_DRAWN) continue
        drawn.push(...made)
        used += size
        break
      }
    }
    at += row.length
  }
  // With links to so many files that even the lightest way is too much, the app draws it all.
  if (used > REFUSED) return null
  // The app takes no width on a Box that holds its own words.
  return <Box flexDirection="column" gap={1}>{drawn}</Box>
}

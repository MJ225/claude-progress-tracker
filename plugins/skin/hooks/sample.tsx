// One page with every element on it, for checking a skin.
import type { RenderElement } from 'claude-code'

import type { Usage } from '../types'
import { partCard, rowsOf } from './cards'
import { commandCard, piecesOf } from './commands'
import type { Acts, IsOpen, Kit, Look } from './draw'
import { plainInWords } from './maths/display'
import { passage, passagesOf } from './inked'
import { partsOf } from './reply'
import { callCard, groupCard } from './rows'
import type { Call } from './rows'
import { strip } from './strip'

const fence = (language: string, source: string) => `\`\`\`${language}\n${source}\n\`\`\``

const REPLY = [
  'Plain words with `code` in a sentence, and maths such as $x^2 + \\alpha$.',
  '| Shop | Orders | Failed | Colour |\n| --- | --- | --- | --- |\n| North | 128 | 0 | #be001d |\n| South | 64 | 3 | #007939 |',
  fence('ts', "// The price after a coupon\nexport const total = (sum: number, coupon: number) =>\n  sum * (1 - coupon / 100)"),
  fence('diff', "@@ -4,2 +4,2 @@\n const size = 'M'\n-const price = 900\n+const price = 850"),
  fence('mermaid', 'pie title Cost of a dress\n"Fabric" : 42\n"Stitching" : 28\n"Shipping" : 18\n"Ads" : 12'),
  fence('mermaid', 'xychart-beta\ntitle "Orders by month"\nx-axis [Sep, Oct, Nov, Dec]\nbar [240, 380, 520, 470]\nline [200, 300, 420, 500]'),
  fence('mermaid', 'flowchart LR\nA([Order]) --> B{Paid?}\nB -->|yes| C[Pack]\nB -->|no| D[Remind]\nC --> E([Sent])'),
  fence('mermaid', 'gantt\ntitle Winter set\ndateFormat YYYY-MM-DD\nsection Make\nSketch :done, a, 2026-11-02, 6d\nSew :b, after a, 9d\nsection Sell\nPhotos :crit, c, after b, 4d'),
  '$$\nx = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}\n$$',
  '> [!NOTE]\n> Something to know.', '> [!TIP]\n> Something that helps.', '> [!IMPORTANT]\n> Something not to miss.', '> [!WARNING]\n> Something to watch.', '> [!CAUTION]\n> Something that can go wrong.',
  '- [x] A thing that is done\n- [ ] A thing that is not',
].join('\n\n')

const made = (id: string, tool: string, input: unknown, output: unknown, over: Partial<Call> = {}): Call => ({ id: `sample-${id}`, tool, input, output, isRunning: false, isErrored: false, isInterrupted: false, ...over })

const CALLS: Call[] = [
  made('change', 'Edit', { file_path: '/shop/price.ts', old_string: 'const price = 900', new_string: 'const price = 850' }, 'done'),
  made('fail', 'Bash', { command: 'npm test' }, 'FAIL price.test.ts:12\n  expected 850, received 900\n1 failed, 7 passed', { isErrored: true }),
  made('busy', 'Grep', { pattern: 'coupon' }, undefined, { isRunning: true }),
  made('web', 'WebFetch', { url: 'https://example.com' }, 'A page.'),
  made('link', 'mcp__notion__search', { query: 'launch plan' }, 'Two pages.'),
  made('rest', 'Skill', { skill: 'water-plants' }, 'Loaded.'),
]
const GROUP: Call[] = [made('g1', 'Read', { file_path: '/shop/price.ts' }, 'x'), made('g2', 'Read', { file_path: '/shop/cart.ts' }, 'x')]
const FIGURES = 'Chats this week: 9\nLongest one: 2h 05m\nFiles touched: 31, of which 6 new'

const parts = () => partsOf(plainInWords(REPLY), { tables: true, extras: { charts: true, maths: true, alerts: true, tasks: true } }) ?? []

/** Ids of what can be opened on the page. */
export const SAMPLE_IDS = [...CALLS.flatMap(({ id }) => [id, `${id}-in:more`, `${id}-out:more`]), `${GROUP[0]!.id}-group`]

export function samplePage(kit: Kit, look: Look, acts: Acts, isOpen: IsOpen, now: number, columns: number, press: { compact: () => void; hide: () => void }): RenderElement {
  const { Box, Text } = kit
  const usage: Usage = {
    memory: { percent: 62, before: 62 }, fiveHour: { percent: 84, before: 84, resetsAt: now + 9_780_000 }, week: { percent: 97, before: 97, resetsAt: now + 3 * 86_400_000 },
  }
  const all = parts()
  const ids = all.map((_, at) => `sample:${at}`)
  const name = (words: string) => <Text color={look.paint.quiet} size="footnote" weight="semibold">{words}</Text>
  return (
    <Box key="sample" flexDirection="column" width="100%" gap={1.2}>
      {name('Tool calls')}
      {CALLS.map(call => callCard(kit, look, acts, (id, atFirst) => isOpen(id, atFirst || id === 'sample-change'), call, call.isRunning ? null : { ms: 1240 }))}
      {groupCard(kit, look, acts, isOpen, `${GROUP[0]!.id}-group`, GROUP, () => ({ ms: 80 }))}
      {name('A reply')}
      {rowsOf(all, ids, look, columns, () => false).flatMap(row => row.length === 2
        ? [<Box width="100%" gap={1.5} alignItems="flex-start">{row.map(one => <Box width="50%" flexShrink={1} minWidth={0}>{partCard(kit, look, acts, isOpen, one, columns)}</Box>)}</Box>]
        : row[0]!.part.kind === 'words' ? passagesOf(row[0]!.part.text, !!look.paint.design).map(one => passage(kit, look, one)) : [partCard(kit, look, acts, isOpen, row[0]!, columns)!])}
      {name("A command's answer")}
      {commandCard(kit, look, acts, 'sample-stats', 'stats', piecesOf(FIGURES)!, columns)}
      {name('Usage')}
      {strip(kit, look, { usage, now, isTwelveHour: true, isWorking: false }, press)}
    </Box>
  )
}

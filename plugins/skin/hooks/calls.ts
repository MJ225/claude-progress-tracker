// What a tool call was, what it acted on and how it ended, in the few words its card shows.
import type { Change, Hunk } from '../types'
import type { Kind } from './skins'

/** Connectors that draw something themselves. */
const DRAWS_ITSELF = /(widget|visuali[sz]e|progress-tracker|chart|artifact|render|mcp-registry)/i

/** The tools that get a card. All others are the app's: helpers, plans, to-dos, questions, and any that is new. */
const TOOLS: Record<Exclude<Kind, 'service'>, string> = {
  run: 'Bash BashOutput KillShell PowerShell',
  read: 'Read NotebookRead ReadMcpResourceTool',
  change: 'Edit MultiEdit Write NotebookEdit',
  find: 'Grep Glob LS ToolSearch',
  web: 'WebFetch WebSearch',
  rest: 'Skill LSP Monitor ScheduleWakeup CronCreate CronDelete CronList',
}
const KIND_BY_TOOL = new Map(Object.entries(TOOLS).flatMap(([kind, names]) => names.split(' ').map(name => [name, kind as Kind] as const)))

/** Which connector a tool belongs to, and what the tool is called there; undefined for one of Claude Code's own. */
function connectorOf(tool: string): { server: string; action: string } | undefined {
  const [, server, action = ''] = /^mcp__(.*?)(?:__(.*))?$/s.exec(tool) ?? []
  return server === undefined ? undefined : { server, action }
}

export function kindOf(tool: string): Kind | null {
  const connector = connectorOf(tool)
  if (!connector) return KIND_BY_TOOL.get(tool) ?? null
  // Those of the app itself bring their own cards, such as the question at the end of a reply.
  return connector.server.startsWith('ccd_') || DRAWS_ITSELF.test(tool) ? null : 'service'
}

type Fields = Record<string, unknown>
export const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value)
const words = (value: unknown) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined)

export type CallName = { name: string; from?: string }

const spaced = (name: string) => name.replace(/[_-]+/g, ' ').trim()

export function nameOf(tool: string): CallName {
  const connector = connectorOf(tool)
  if (!connector) return { name: tool }
  const { server, action } = connector
  const name = spaced(action) || server
  // A connector may be known only by a long id, which tells a person nothing.
  return /^[0-9a-f-]{30,}$/i.test(server) ? { name } : { name, from: spaced(server.replace(/^(plugin_|claude_ai_)/, '')) }
}

const FILE_KEYS = ['file_path', 'notebook_path', 'path']
export const pathOf = (input: Fields) => FILE_KEYS.map(key => words(input[key])).find(path => path !== undefined)

/** The end of a path: its name, with the folder it is in. */
export const shortPath = (path: string) => path.split('/').filter(Boolean).slice(-2).join('/') || path

// A step into a folder that has to work out before the rest may run.
const FIRST_STEP = /^\s*cd[ \t]+("[^"$`]+"|'[^']+'|(?:\\.|[^\s;&|\\'"$`*?])+)[ \t]*&&(?:\s|\\\n)*(?=[^\s;&|\\])/
/** A command that leaves a part of itself running behind: a step before it counts for that part alone. An & that sends output somewhere is no such thing. */
const leavesBehind = (command: string) => /(?<!&)&(?!&)/.test(command.replace(/[<>]&/g, ''))

/** A command without a first step into `home`, the folder the chat was in when it ran. Any other step says where the rest took place, so it stays. */
export function withoutFirstStep(command: string, home: string | undefined): string {
  const step = home === undefined || leavesBehind(command) ? null : FIRST_STEP.exec(command)
  if (!step) return command
  const [taken, name] = [step[0], step[1]!]
  const path = /^["']/.test(name) ? name.slice(1, -1) : name.replace(/\\(.)/g, '$1')
  return path === home ? command.slice(taken.length) : command
}

/** What a command runs, without the remarks above it. */
const runsIn = (command: string) => {
  const lines = command.split('\n')
  const from = lines.findIndex(line => !/^\s*(#|$)/.test(line))
  return lines.slice(Math.max(0, from)).join('\n')
}

export type Target = { text: string; isFile: boolean }

/** What a call is about, in one line. A command goes by what Claude says it does, where it says so. `home` is the folder the chat was in when the call ran, if that was seen. */
export function targetOf(tool: string, input: Fields, home?: string): Target {
  const kind = kindOf(tool)
  const path = pathOf(input)
  if (path !== undefined && (kind === 'read' || kind === 'change')) return { text: shortPath(path), isFile: true }
  const first =
    kind === 'run' ? words(input.description)?.replace(/\s+/g, ' ') ?? runsIn(withoutFirstStep(words(input.command) ?? '', home)) :
    kind === 'find' ? words(input.pattern) ?? words(input.query) ?? path :
    kind === 'web' ? words(input.url)?.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') ?? words(input.query) :
    words(input.query) ?? words(input.name) ?? words(input.title) ?? words(input.skill) ?? Object.values(input).map(words).find(Boolean)
  return { text: (first ?? '').split('\n')[0]!.slice(0, 300), isFile: false }
}

/** The numbers in every line that fits, added up: a run may test several packages. */
const count = (text: string, pattern: RegExp, ...groups: number[]) =>
  [...text.matchAll(pattern)].reduce((sum, found) => sum + groups.reduce((part, group) => part + Number(found[group] ?? 0), 0), 0)

/** How many tests failed, from the closing line of the common test tools; 0 when no such line says so. */
export function failedTests(text: string): number {
  return (
    count(text, /^=+ .*?\b(\d+) failed\b.* in [\d.:]+/gm, 1) ||
    count(text, /^(\d+) failed\b[^\n]* in [\d.]+s/gm, 1) ||
    count(text, /^\s*Tests:?\s+(?:[^\n]*?\s)?(\d+) failed\b/gm, 1) ||
    count(text, /^\s*(\d+) failing\b/gm, 1) ||
    count(text, /test result: FAILED\. \d+ passed; (\d+) failed/g, 1) ||
    count(text, /^(?:#|ℹ) fail (\d+)/gm, 1) ||
    count(text, /^FAILED \((?:failures=(\d+))?(?:, )?(?:errors=(\d+))?/gm, 1, 2) ||
    count(text, /\d+ examples?, (\d+) failures?/g, 1) ||
    count(text, /^\s*(\d+) fail$/gm, 1) ||
    (text.match(/^--- FAIL:/gm)?.length ?? 0)
  )
}

const TEST_COMMAND = /\b(pytest|jest|vitest|mocha|rspec|unittest|(npm|pnpm|yarn|bun|cargo|go|node|make|deno|plugin)\b[^|;&]*\btest)\b/

export type Outcome = { state: 'running' | 'ok' | 'failed' | 'stopped'; words: string }

type Call = { tool: string; input: Fields; output?: unknown; isRunning: boolean; isErrored: boolean; isInterrupted: boolean }

export function outcomeOf({ tool, input, output, isRunning, isErrored, isInterrupted }: Call): Outcome {
  if (isRunning) return { state: 'running', words: '' }
  const text = printed(textOf(output) ?? '')
  if (isInterrupted || (isFields(output) && output.interrupted === true)) return { state: 'stopped', words: 'stopped' }
  const isTest = kindOf(tool) === 'run' && TEST_COMMAND.test(String(input.command ?? ''))
  const failures = kindOf(tool) === 'run' && (isErrored || isTest) ? failedTests(text) : 0
  if (failures > 0) return { state: 'failed', words: `✕ ${failures} failed` }
  if (isErrored) {
    const code = /^\s*(?:error:\s*)?(?:command )?(?:exit|exited)(?: with)?(?: code| status)?:?\s*(\d+)/i.exec(text)?.[1]
    return { state: 'failed', words: code === undefined ? '✕ failed' : `✕ exit ${code}` }
  }
  const isApart = isFields(output) && typeof output.backgroundTaskId === 'string' || /^Command running in background with ID: /m.test(text.slice(0, 2000)) 
  return { state: 'ok', words: isApart ? '✓ in the background' : '✓' }
}

/** Codes that colour or move the cursor in a terminal, and other letters that cannot be drawn, taken out. */
export const plainText = (text: string) =>
  text
    .replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, '')
    .replace(/\u001b\[[0-9;:?]*[ -/]*[@-~]/g, '')
    .replace(/\r\n/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '')

/** The same for what a command printed: of a line rewritten in place, its last form. */
export const printed = (text: string) => plainText(text.replace(/\r\n/g, '\n').replace(/^.*\r(?=[^\n])/gm, ''))

const blockText = (block: unknown) => (isFields(block) && block.type === 'text' && typeof block.text === 'string' ? block.text : undefined)

/** A result as text; undefined where it holds something else, such as a picture. */
export function textOf(output: unknown): string | undefined {
  if (output === undefined || output === null) return ''
  if (typeof output === 'string') return output.replace(/^\s*<tool_use_error>([\s\S]*)<\/tool_use_error>\s*$/, '$1')
  if (Array.isArray(output)) {
    const texts = output.map(blockText)
    return texts.every(text => text !== undefined) ? texts.join('\n') : undefined
  }
  if (!isFields(output)) return String(output)
  if (output.type === 'file_unchanged') return 'The file has not changed since it was last read.'
  if (typeof output.stdout === 'string') {
    if (output.isImage === true || (Array.isArray(output.structuredContent) && output.structuredContent.length > 0)) return undefined
    return [output.stdout, output.stderr].filter(part => typeof part === 'string' && part !== '').join('\n')
  }
  if (Array.isArray(output.content)) return textOf(output.content)
  if (isFields(output.file)) return typeof output.file.content === 'string' && output.type === 'text' ? output.file.content : undefined
  for (const key of ['result', 'content', 'text', 'output']) if (typeof output[key] === 'string') return output[key]
  return JSON.stringify(output, null, 2)
}

/** A file as the read tool gives it, a number before each line: its lines, the first one's number, and any words after them. */
export function numberedOf(text: string): { source: string; startLine: number; after: string } | undefined {
  const lines = text.split('\n')
  const found: string[] = []
  let startLine = 0
  for (const line of lines) {
    const [, number, words] = /^ *(\d+)[\t→]([^\n]*)$/.exec(line) ?? []
    if (number === undefined || (found.length > 0 && Number(number) !== startLine + found.length)) break
    if (found.length === 0) startLine = Number(number)
    found.push(words!)
  }
  if (found.length === 0) return undefined
  const after = lines.slice(found.length).join('\n').replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim()
  return { source: found.join('\n'), startLine, after }
}


const isHunk = (value: unknown): value is Hunk =>
  isFields(value) && typeof value.oldStart === 'number' && typeof value.newStart === 'number' && Array.isArray(value.lines) && value.lines.every(line => typeof line === 'string')

const linesOf = (text: string) => (text === '' ? [] : text.replace(/\n$/, '').split('\n'))

/** A file that was not there before: every line of it is new. */
const allNew = (text: string): Hunk => ({ oldStart: 0, newStart: 1, lines: linesOf(text).map(line => `+${line}`) })

/** `hunks` as one change to `path`, with its lines counted. */
function changeTo(path: string, isNew: boolean, hunks: Hunk[]): Change {
  const count = { '+': 0, '-': 0 }
  for (const { lines } of hunks) for (const line of lines) if (line[0] === '+' || line[0] === '-') count[line[0]] += 1
  return { path, isNew, added: count['+'], removed: count['-'], hunks }
}

/** What an edit changed; null for anything that is not a finished edit. */
export function changeOf(tool: string, output: unknown): Change | null {
  if (kindOf(tool) !== 'change' || !isFields(output) || typeof output.filePath !== 'string') return null
  const { filePath, type, content, structuredPatch } = output
  const hunks = Array.isArray(structuredPatch) ? structuredPatch.filter(isHunk) : []
  const isNew = type === 'create'
  // The record of a new file has no places in it, only the file.
  if (isNew && hunks.length === 0 && typeof content === 'string' && content !== '') hunks.push(allNew(content))
  return changeTo(filePath, isNew, hunks)
}

const MOST_COMPARED = 400_000
/** An edit's old and new text line by line, for a call whose own record is gone. Where in the file it stood is not known. */
function guessed(before: string, now: string): { hunk: Hunk; isRough: boolean } {
  const [old, fresh] = [linesOf(before), linesOf(now)]
  let top = 0
  while (top < old.length && top < fresh.length && old[top] === fresh[top]) top += 1
  let end = 0
  while (end < old.length - top && end < fresh.length - top && old.at(-1 - end) === fresh.at(-1 - end)) end += 1
  const [gone, come] = [old.slice(top, old.length - end), fresh.slice(top, fresh.length - end)]
  // A last line break that came or went is a line only in some places, which the input does not tell.
  const isLoose = before !== '' && now !== '' && before.endsWith('\n') !== now.endsWith('\n')
  const isHuge = gone.length * come.length > MOST_COMPARED
  const isRough = isHuge || isLoose
  const middle: string[] = []
  if (isHuge) middle.push(...gone.map(line => `-${line}`), ...come.map(line => `+${line}`))
  else {
    // The longest run of lines both share, counted from the end.
    const wide = come.length + 1
    const shared = new Uint32Array((gone.length + 1) * wide)
    for (let a = gone.length - 1; a >= 0; a -= 1)
      for (let b = come.length - 1; b >= 0; b -= 1)
        shared[a * wide + b] = gone[a] === come[b] ? shared[(a + 1) * wide + b + 1]! + 1 : Math.max(shared[(a + 1) * wide + b]!, shared[a * wide + b + 1]!)
    let [a, b] = [0, 0]
    while (a < gone.length || b < come.length) {
      if (a < gone.length && b < come.length && gone[a] === come[b]) (middle.push(` ${gone[a]}`), (a += 1), (b += 1))
      else if (b >= come.length || (a < gone.length && shared[(a + 1) * wide + b]! >= shared[a * wide + b + 1]!)) (middle.push(`-${gone[a]}`), (a += 1))
      else (middle.push(`+${come[b]}`), (b += 1))
    }
  }
  const around = (lines: readonly string[]) => lines.map(line => ` ${line}`)
  return { isRough, hunk: { oldStart: 0, newStart: 0, lines: [...around(old.slice(Math.max(0, top - 3), top)), ...middle, ...around(old.slice(old.length - end, old.length - end + 3))] } }
}

/** The change a finished edit made: as noted while it ran, else as its result has it, else as its input asked for. */
export function changeFor(tool: string, input: Fields, output: unknown, noted?: Change): Change | null {
  const own = noted ?? changeOf(tool, output)
  const path = pathOf(input)
  if (own || kindOf(tool) !== 'change' || typeof output !== 'string' || path === undefined) return own ?? null
  if (typeof input.content === 'string')
    return /^File created/.test(output) ? changeTo(path, true, [allNew(input.content)]) : null
  const edits = (Array.isArray(input.edits) ? input.edits.filter(isFields) : [input]).flatMap(({ old_string: before, new_string: now, replace_all: isEvery }) => {
    if (typeof before !== 'string' || typeof now !== 'string') return []
    const { hunk, isRough } = guessed(before, now)
    return [{ hunk, isRough: isRough || isEvery === true }]
  })
  if (edits.length === 0) return null
  return { ...changeTo(path, false, edits.map(edit => edit.hunk)), ...(edits.some(edit => edit.isRough) ? { isRough: true as const } : {}) }
}

export type DiffLine = { mark: '+' | '-' | ' ' | '…'; old?: number; now?: number; text: string }

/** One changed place: each of its lines with the number it has in the old file, the new one, or both. */
function numbered({ oldStart, newStart, lines }: Hunk): DiffLine[] {
  let [old, now] = [oldStart, newStart]
  // Where the place is not known, no numbers are made up.
  const isPlaced = old > 0 || now > 0
  // A remark such as that the file ends without a line break is no line of it.
  return lines.filter(line => line[0] !== '\\').map(line => {
    const text = line.slice(1)
    if (line[0] === '+') return { mark: '+', text, ...(isPlaced ? { now: now++ } : {}) }
    if (line[0] === '-') return { mark: '-', text, ...(isPlaced ? { old: old++ } : {}) }
    return { mark: ' ', text, ...(isPlaced ? { old: old++, now: now++ } : {}) }
  })
}

/** The changed places one after the other, with a `…` between two of them and above one that has a head. */
export const diffLines = (hunks: readonly Hunk[]): DiffLine[] =>
  hunks.flatMap((hunk, at) => [...(at > 0 || hunk.head ? [{ mark: '…' as const, text: hunk.head ?? '' }] : []), ...numbered(hunk)])

export const newCode = (hunks: readonly Hunk[]) =>
  hunks.map(hunk => hunk.lines.filter(line => line.startsWith('+')).map(line => line.slice(1)).join('\n')).filter(Boolean).join('\n')

/** The app cuts a very long text before it passes it on, and ends it with these words. */
export const APP_CUT = /\s*\[…?\s*truncated [\d,]+ of [\d,]+ characters\]\s*$/

/** What a search found: its lines, how many of them are matches, and what it said besides. */
export type Found = { lines: string[]; count: number; notes: string[]; isPart: boolean }

/** Undefined where the result is not a list. */
export function foundIn(output: unknown): Found | undefined {
  const text = isFields(output) && typeof output.content === 'string' && output.content !== '' ? output.content
    : isFields(output) && Array.isArray(output.filenames) ? output.filenames.join('\n')
    : textOf(output)
  if (text === undefined || text.startsWith('{')) return undefined
  if (/^No (files|matches) found/.test(text)) return { lines: [], count: 0, notes: [], isPart: false }
  const all = text.replace(APP_CUT, '').split('\n').filter(line => line !== '')
  const total = all.map(line => /^Found (\d+) total occurrences?\b/.exec(line)?.[1]).find(found => found !== undefined)
  const isHeading = (line: string) => /^Found \d+ (total )?(files?|lines?|occurrences?|matches)\b/.test(line)
  const isNote = (line: string) => /^\[Showing results|^\(Results are truncated/.test(line)
  const lines = all.filter(line => !isHeading(line) && !isNote(line) && line !== '--')
  // A match is marked `path:12:`, a line around it `path-12-` with the same path; in a single file neither has one.
  const places = new Set(lines.map(line => /^(?:(.*?):)?\d+:/.exec(line)).filter(found => found !== null).map(found => found[1] ?? ''))
  const isAround = (line: string) =>
    (places.has('') && /^\d+-/.test(line)) || [...line.matchAll(/-(?=\d+-)/g)].some(({ index }) => index > 0 && places.has(line.slice(0, index)))
  return {
    lines,
    count: total !== undefined ? Number(total) : places.size === 0 ? lines.length : lines.filter(line => !isAround(line)).length,
    notes: all.filter(isNote).map(line => line.replace(/^[[(]|[\])]$/g, '')),
    isPart: APP_CUT.test(text),
  }
}

const GROUP_WORD: Record<Kind, [one: string, more: string]> = {
  run: ['command', 'commands'], read: ['read', 'reads'], change: ['edit', 'edits'], find: ['search', 'searches'], web: ['web call', 'web calls'], service: ['connector call', 'connector calls'], rest: ['other call', 'other calls'],
}

/** `2 reads, 1 search`, in the order the kinds first came. */
export function groupTitle(kinds: readonly Kind[]): string {
  return [...new Set(kinds)].map(kind => {
    const count = kinds.filter(other => other === kind).length
    return `${count} ${GROUP_WORD[kind][count === 1 ? 0 : 1]}`
  }).join(', ')
}

/** `0.4s`, `12s`, `3m 20s`. */
export function tookWords(ms: number): string {
  if (ms < 950) return `${Math.max(0.1, Math.round(ms / 100) / 10)}s`
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  return minutes < 60 ? `${minutes}m ${seconds % 60}s` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

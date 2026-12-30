import type { Step } from '../types'

/** Two lines of a row in a window about 400 px wide. */
export const LONGEST_LABEL = 52
/** About six lines of the message box: past that a click no longer shows at a glance what it put there. */
export const LONGEST_PROMPT = 480
export const MOST = 3

const ESCAPE = '\u001B'

/** What follows an escape character, without the order to the terminal that it opens with. A broken order takes no words with it. */
function afterOrder(piece: string, next: string | undefined): string {
  // `[31m`: numbers and marks, then a letter.
  if (piece[0] === '[') return piece.replace(/^\[[\d:;<=>?]*[ -/]*[@-~]?/, '')
  // `]0;title`: a window's title or a link's address, up to a bell or to `\` after the next escape.
  if (piece[0] === ']') {
    const bell = piece.indexOf('\u0007')
    return bell >= 0 ? piece.slice(bell + 1) : next?.[0] === '\\' ? '' : piece.replace(/^\]\d*;?/, '')
  }
  // `(B` picks a set of letters. `7` or `M` counts only when it stands alone, since it may as well begin a sentence.
  return piece.replace(/^(?:[()][0AB]|\\|[78=>DEHMNOZ^_]$)/, '')
}

function withoutOrders(text: string): string {
  const [first = '', ...others] = text.replaceAll('\u009B', `${ESCAPE}[`).split(ESCAPE)
  return first + others.map((piece, at) => afterOrder(piece, others[at + 1])).join('')
}

const SPACE = /[\t\p{Zs}]/u
const CONTROL = /\p{Cc}/u
// What Unicode itself lists as having no look of its own.
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Cf}]/u
const TURNS_TEXT = /\p{Bidi_Control}/u
const ONE_MARK = /[\u061C\u200E\u200F]/
const PICTURE = /[\p{Extended_Pictographic}\p{Emoji_Modifier}]/u
// Writing in which a joiner between two letters is part of the spelling: all but these.
const LETTER = /[\p{L}\p{M}]/u
const NEEDS_NO_JOINER = /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Hebrew}\p{Script=Thai}\p{Script=Lao}\p{Script=Georgian}\p{Script=Armenian}\p{Script=Ethiopic}\p{Script=Inherited}\p{Script=Common}]/u
const isJoining = (letter: string) => LETTER.test(letter) && !NEEDS_NO_JOINER.test(letter)

/** Whether a letter nobody sees shapes the ones beside it, as inside one emoji or a Persian word. `base` is `before` without its vowel marks. */
function shapes(letter: string, before: string, after: string, base: string): boolean {
  if (letter === '\uFE0F') return PICTURE.test(before) || (/[\d#*]/.test(before) && after === '\u20E3')
  if (letter === '\u200D' && (PICTURE.test(before) || before === '\uFE0F') && PICTURE.test(after)) return true
  return (letter === '\u200C' || letter === '\u200D') && isJoining(base) && (isJoining(after) || /\p{M}/u.test(after))
}

function hides(letter: string): boolean {
  const code = letter.codePointAt(0)!
  // Half a character, or one that means whatever its sender wants.
  if (/[\p{Cs}\p{Co}]/u.test(letter) || (code & 0xfffe) === 0xfffe) return true
  // Blanks that count as letters, and notes tucked between the lines.
  if (code === 0x2800 || (code >= 0xfff9 && code <= 0xfffb)) return true
  if (!INVISIBLE.test(letter)) return false
  // Up here stand whole alphabets nobody can see. The rest make text run backwards, or are empty letters.
  return code > 0xffff || (TURNS_TEXT.test(letter) && !ONE_MARK.test(letter)) || /\p{Lo}/u.test(letter)
}

/** `text` as it may be shown and filled in, or null when it was made to deceive. */
export function clean(text: string): string | null {
  const letters = [...withoutOrders(text).replace(/\r\n?|[\u0085\u2028\u2029]/g, '\n')]
  let plain = ''
  let base = ''
  for (const [at, letter] of letters.entries()) {
    if (hides(letter)) return null
    if (letter === '\n') plain += letter
    else if (SPACE.test(letter)) plain += ' '
    else if (CONTROL.test(letter)) continue
    else if (!INVISIBLE.test(letter) || shapes(letter, letters[at - 1] ?? '', letters[at + 1] ?? '', base)) plain += letter
    if (!/\p{M}/u.test(letter)) base = letter
  }
  // No gap so wide or so tall that what comes after it is out of view.
  const lines = plain.split('\n').map(line => line.replace(/ {12,}/g, ' ').trimEnd())
  return lines.filter((line, at) => line !== '' || lines[at - 1] !== '').join('\n').trim()
}

/** One line, no list number or bullet in front, cut at a word past the limit. */
function labelOf(text: string): string {
  const line = text.replace(/\s+/g, ' ').replace(/^(?:\(?\d{1,2}[.):](?:\s+|(?=\p{Lu}))|[-*•]\s+)+/u, '').trim()
  if (line.length <= LONGEST_LABEL) return line
  // By whole characters as they are seen: an emoji may be several units long.
  let cut = ''
  for (const { segment } of new Intl.Segmenter().segment(line)) {
    if (cut.length + segment.length > LONGEST_LABEL - 1) break
    cut += segment
  }
  const space = cut.lastIndexOf(' ')
  return `${(space > LONGEST_LABEL / 2 ? cut.slice(0, space) : cut).trimEnd()}…`
}

/** The slash command a text opens with, without its slash. A file path is none. */
export const commandIn = (text: string): string | undefined => /^\/([a-z0-9][\w:.-]*)(?=\s|$)/i.exec(text)?.[1]

/** Every slash command a text opens with or says to run. */
export function commandsIn(text: string): string[] {
  const opening = text.split('\n').flatMap(line => commandIn(line) ?? [])
  const told = [...text.matchAll(/\b(?:run|use|try|call|invoke)\s+\/([a-z][\w:-]*)(?![\w/:-]|\.\w)/gi)].map(found => found[1]!)
  return [...opening, ...told]
}

/** One JSON object with no other inside it. A brace between quotes counts for nothing, and quotes close on the line they open on. */
const OBJECT = /\{(?:[^{}"]|"(?:[^"\\\n]|\\.)*")*\}/g
/** Far more than was asked for. The rest of an answer this long is not looked at. */
const LONGEST_ANSWER = 10_000

function stepOf(json: string): Step | undefined {
  let given: { button?: unknown; message?: unknown }
  try {
    given = JSON.parse(json) as typeof given
  } catch {
    return undefined
  }
  if (typeof given.button !== 'string' || typeof given.message !== 'string') return undefined
  const label = labelOf(clean(given.button) ?? '')
  const prompt = clean(given.message) ?? ''
  return label === '' || prompt === '' || prompt.length > LONGEST_PROMPT ? undefined : { label, prompt }
}

/** The steps in Claude's answer. Each is read by itself, so one that is broken or cut short costs only itself. */
export function stepsIn(answer: string, most = MOST): Step[] {
  const used = new Set<string>()
  const steps = (answer.slice(0, LONGEST_ANSWER).match(OBJECT) ?? []).flatMap(json => stepOf(json) ?? []).filter(({ label, prompt }) => {
    const names = [`button ${label.toLowerCase()}`, `message ${prompt.toLowerCase()}`]
    if (names.some(name => used.has(name))) return false
    for (const name of names) used.add(name)
    return true
  })
  return steps.slice(0, most)
}

/** The steps that would work: `names` are the commands there are to run in this chat. */
export function withRealCommands(steps: readonly Step[], names: ReadonlySet<string>): Step[] {
  return steps.filter(({ label, prompt }) => {
    const promised = commandIn(label)
    const run = commandIn(prompt)
    if (promised !== undefined && promised !== run) return false
    return commandsIn(`${label}\n${prompt}`).every(name => names.has(name))
  })
}

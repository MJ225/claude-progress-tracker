// Long text made short, and command output with its telling words picked out.
export type Tone = 'plain' | 'path' | 'number' | 'good' | 'error' | 'warning'
export type Piece = { text: string; tone: Tone }

const list = (words: string) => words.split(' ')
/** What a word in a command's output tells, whatever its case. */
const MEANING = new Map<string, Tone>([
  ...list('error errors fail fails failed failing failure failures fatal panic panicked crash crashed exception exceptions traceback denied refused unreachable').map((word): [string, Tone] => [word, 'error']),
  ...list('warn warning warnings deprecated skipped todo').map((word): [string, Tone] => [word, 'warning']),
  ...list('ok pass passes passed passing success successful successfully succeeded').map((word): [string, Tone] => [word, 'good']),
])
/** Turns round what comes after it, at once or one word later. */
const NOT = new Set(list('no not never without cannot zero 0 nor'))

/** Kinds of files whose names are picked out where no folder is named. */
const KINDS = 'md|txt|csv|sql|log|json|ya?ml|toml|lock|html?|s?css|[cm]?[jt]sx?|py|rb|rs|go|java|kt|swift|php|cc?|cpp|hh?|sh|png|jpe?g|svg|pdf'
const NAME = String.raw`[\w@.+-]+`
/** A place that says it is one: by how it begins, by several folders, or by a file's ending. In 24/7 there is not even a letter. */
const PLACE = String.raw`(?<![\w/])(?=[\d/]*[^\d/\s])(?:(?:~|\.{1,2})?\/${NAME}(?:\/${NAME})*\/?|(?:${NAME}\/){2,}(?:${NAME})?|(?:${NAME}\/)?[\w@+-][\w@.+-]*\.(?:${KINDS})(?![\w-]))(?::\d+){0,2}`
const BITS = new RegExp(String.raw`(?<path>https?:\/\/[^\s"')]+|${PLACE})|(?<number>(?<![\w.])\d+(?:[.,]\d+)*(?:%|ms|min|s|m|h|x|[kKMG]?i?B)?(?!\w))|(?<word>[A-Za-z][\w-]*)|(?<sign>[✓✔✗✘⚠]|^\s*[×✕])`, 'g')
const SIGNS: Record<string, Tone> = { '✓': 'good', '✔': 'good', '⚠': 'warning' }

/** Past this a line is data more than words, and looking through it takes too long. */
const COLOURED = 500

/** A line in pieces, each with what it tells. A word with a `no` before it, or a `: 0` after it, tells of nothing. `not ok` is one that went wrong. */
export function toned(line: string): Piece[] {
  const seen = line.slice(0, COLOURED)
  const found: { from: number; end: number; tone: Tone }[] = []
  // The last two words, the nearer one first.
  let before: { text: string; from: number; end: number }[] = []
  for (const { 0: text, index: from, groups } of seen.matchAll(BITS)) {
    const end = from + text.length
    const word = text.toLowerCase()
    const [near, far] = before
    if (groups!.path !== undefined) found.push({ from, end, tone: 'path' })
    else if (groups!.sign !== undefined) found.push({ from, end, tone: SIGNS[text] ?? 'error' })
    else {
      const isJoined = near !== undefined && seen.slice(near.end, from).trim() === ''
      const isTurned = isJoined && (NOT.has(near.text) || (far !== undefined && NOT.has(far.text) && seen.slice(far.end, near.from).trim() === ''))
      const tone = /^\w+(?:Error|Exception)$/.test(text) ? 'error' : MEANING.get(word)
      if (tone === 'good' && isTurned && near.text !== '0') {
        const start = NOT.has(near.text) ? near.from : from
        found.splice(0, found.length, ...found.filter(piece => piece.end <= start), { from: start, end, tone: 'error' })
      } else if (word === 'found' && isJoined && near.text === 'not') found.push({ from: near.from, end, tone: 'error' })
      else if (tone && !isTurned && !/^\s*[:=]\s*0(?!\d|[.,]\d)/.test(seen.slice(end))) found.push({ from, end, tone })
      else if (groups!.number !== undefined && !(word === '0')) found.push({ from, end, tone: 'number' })
      before = [{ text: word, from, end }, ...before.slice(0, 1)]
      continue
    }
    before = []
  }
  const pieces: Piece[] = []
  let at = 0
  for (const { from, end, tone } of found) {
    if (from > at) pieces.push({ text: line.slice(at, from), tone: 'plain' })
    pieces.push({ text: line.slice(from, end), tone })
    at = end
  }
  if (at < line.length) pieces.push({ text: line.slice(at), tone: 'plain' })
  return pieces
}

/** Lines of code or output a card shows before it folds: about a screen of a small laptop. A change folds at twice that. */
export const LONG = 30
/** The most lines a card draws even when opened whole; the copy button takes the rest too. */
export const MOST = 400
const MOST_LETTERS = 40_000

/** Lines that fit one drawing, how many are left out, and whether the first is so long that its own end is. */
export function within(lines: readonly string[], most = MOST, mostLetters = MOST_LETTERS): { shown: string[]; left: number; isCut: boolean } {
  let letters = 0
  const end = lines.findIndex((line, at) => at >= most || (letters += line.length + 1) > mostLetters)
  const shown = end === -1 ? [...lines] : lines.slice(0, Math.max(1, end)).map(line => line.slice(0, mostLetters))
  return { shown, left: lines.length - shown.length, isCut: end !== -1 && lines[0]!.length > mostLetters }
}

/** Of a long output, more of its end than its start: errors and totals stand last. */
const [TOP, END] = [8, 18]

export function foldMiddle(lines: readonly string[]): { head: string[]; hidden: number; tail: string[] } {
  if (lines.length <= LONG) return { head: [...lines], hidden: 0, tail: [] }
  return { head: lines.slice(0, TOP), hidden: lines.length - TOP - END, tail: lines.slice(-END) }
}

// The lines of a chart as Claude wrote them, without comments, settings and styling, which the skin takes the place of.

export type Script = {
  /** The first word: `flowchart`, `pie` and so on, in small letters. */
  kind: string
  /** What follows it on the first line. */
  head: string
  title?: string
  /** The lines after the first, with their indent. */
  lines: string[]
  /** What was set at the top, such as `showCommitLabel: false`. */
  settings: string
}

/** Charts made of plain words, where a line may well start with one of the words below. */
const WORDY = new Set(['mindmap', 'kanban', 'timeline', 'journey', 'pie', 'gantt', 'sankey-beta', 'sankey', 'quadrantchart'])
const UNTITLED = new Set(['mindmap', 'kanban', 'sankey-beta', 'sankey', 'block', 'block-beta'])
const NOTE = /^\s*(accTitle|accDescr)\s*[:{]/
/** The same words may name a step: `click --> pay` and `style[Guide]` are part of the chart. */
const STYLING = /^\s*(?:(?:classDef|class|style|linkStyle|click)\s+(?![xo<]?(?:--|==|-\.|~~))[\w"*]|(?:accTitle|accDescr)\s*[:{]|Update(?:ElementStyle|RelStyle|LayoutConfig|BoundaryStyle)\s*\()/

export function scriptOf(source: string): Script | null {
  let text = source.replace(/\r/g, '')
  let title: string | undefined
  let settings = ''
  const front = /^\s*---[ \t]*\n([\s\S]*?)\n[ \t]*---[ \t]*(?:\n|$)/.exec(text)
  if (front) {
    title = /^[ \t]*title:[ \t]*(.+)$/m.exec(front[1]!)?.[1]
    settings = front[1]!
    text = text.slice(front[0].length)
  }
  text = text.replace(/%%\{[\s\S]*?\}%%/g, found => {
    settings += found
    return ''
  })
  text = text.replace(/^[ \t]*accDescr\s*\{[\s\S]*?\}/gm, '')
  // What is said of a step or a card may go over several lines.
  text = text.replace(/@\{[^{}]*\}/g, found => found.replace(/"[^"]*"/g, words => words.replace(/\s*\n\s*/g, '<br>')).replace(/\s*\n\s*/g, ' , '))
  const lines = text.split('\n').map(line => line.replace(/(^|\s)%%.*$/, '').trimEnd()).filter(line => line.trim() !== '')
  const first = lines.shift()?.trim()
  if (first === undefined) return null
  const [, kind, rest] = /^([A-Za-z][\w-]*):?\s*(.*)$/.exec(first) ?? []
  if (kind === undefined) return null
  // A pie may carry its title on the first line.
  const [, head = rest!, named] = kind.toLowerCase() === 'pie' ? (/^(.*?)\s*\btitle\s+(.+)$/.exec(rest!) ?? []) : []
  title ??= named
  const [isWordy, hasTitle] = [WORDY.has(kind.toLowerCase()), !UNTITLED.has(kind.toLowerCase())]
  const kept: string[] = []
  // The first line that begins with `title` names the chart. Any after it is a line like the others.
  let isNamed = named !== undefined
  // A step of a flowchart may be called `title` as well.
  const isStep = (line: string) => /^(?:flowchart|graph)/i.test(kind) && (/^\s*title(?::::|@\{|[[({>]|\s*(?:[<xo]?(?:--|==|-\.|~~)|&))/.test(line) || /^\s*title\s*[[({>][^\])}]*[\])}]\s*$/.test(line) && lines.some(other => other !== line && /(?:^|[>&|-]\s*)title\s*(?:$|[&;]|[<xo]?(?:--|==|-\.|~~))/.test(other)))
  for (const line of lines) {
    const found = hasTitle && !isNamed && !isStep(line) ? /^\s*title\b[ \t:]+(.+)$/.exec(line) : null
    if (found) [title, isNamed] = [found[1], true]
    else if (!(isWordy ? NOTE : STYLING).test(line)) kept.push(line)
  }
  return { kind: kind.toLowerCase(), head, lines: kept, settings, ...(title === undefined ? {} : { title: plain(title) }) }
}

/** A tag of the web, and not two signs that compare, as in `x<y and y>z`. */
const TAG = /<\/?(?:b|i|u|s|em|strong|small|big|sub|sup|span|div|p|code|pre|tt|kbd|mark|del|ins|font|center|a|img|h[1-6]|[uo]l|li)(?:\s+[\w-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))*\s*\/?>/gi
const LETTERS: Record<string, string> = {
  quot: '"', amp: '&', lt: '<', gt: '>', apos: "'", nbsp: ' ', mdash: '\u2014', ndash: '\u2013', hellip: '\u2026', bull: '\u2022', middot: '\u00b7', times: '\u00d7', deg: '\u00b0',
  rarr: '\u2192', larr: '\u2190', le: '\u2264', ge: '\u2265', ne: '\u2260', euro: '\u20ac', pound: '\u00a3', copy: '\u00a9', lsquo: '\u2018', rsquo: '\u2019', ldquo: '\u201c', rdquo: '\u201d',
}

/** A place on a Windows disk. A and B are no disks any more, but often the name of a choice. */
const FOLDER = /(?<![A-Za-z0-9_])[C-Zc-z]:(?:\\[^\\\s]+(?:(?: [^\\\s]+){1,2}(?=\\))?)+/g
const CHOICE = /\b(?:option|plan|step|phase|case|group|team|type|class|part|tier|level|version|variant)\s+$/i

/** In a folder `\n` begins a name such as `\notes`. It is a new line where no name would go on like that, or after a word such as `Option C:`. */
function inFolder(path: string, at: number, text: string): string {
  if (/^.:\\n/.test(path) && CHOICE.test(text.slice(0, at))) return path
  const goesOn = /^ +\S/.test(text.slice(at + path.length))
  return path.replace(/\\(?!n(?![a-z\d]))/g, (mark, from: number) => (goesOn && /^\\n\d+$/.test(path.slice(from)) ? mark : '\u0001'))
}

/** Words without quotes, marks and tags; `<br>` starts a new line. */
export function plain(text: string): string {
  return text.trim().replace(/^(["'`])((?:(?!\1)[\s\S])*)\1$/, '$2').replace(/^`([\s\S]*)`$/, '$1')
    .replace(/<br\s*\/?>/gi, '\n').replace(FOLDER, inFolder).replace(/\\n/g, '\n').replace(/\u0001/g, '\\').replace(TAG, '')
    .replace(/\*\*(?!\s)(.+?)(?<!\s)\*\*/g, '$1').replace(/\bfa[bsrl]?:fa-[\w-]+\s*/g, '')
    .replace(/&?#(?:x([0-9a-f]{2,6})|(\d{2,7}));/gi, (_, hex, code) => String.fromCodePoint(Math.min(0x10ffff, hex ? parseInt(hex, 16) : Number(code))))
    .replace(/[&#]([a-z]{2,6});/g, (found, name) => LETTERS[name] ?? found)
    .trim()
}

/** `text` cut at each `mark` that stands outside quotes and brackets. */
export function split(text: string, mark: string): string[] {
  const parts = ['']
  let quote = ''
  let depth = 0
  for (const letter of text) {
    if (quote !== '') {
      if (letter === quote) quote = ''
    } else if (letter === '"') quote = letter
    else if ('[({'.includes(letter)) depth += 1
    else if ('])}'.includes(letter)) depth -= 1
    else if (letter === mark && depth <= 0) {
      parts.push('')
      continue
    }
    parts[parts.length - 1] += letter
  }
  return parts
}

/** The numbers in a list such as `[1, 2.5, -3]`, or null when one is not a number. */
export function numbers(list: string): number[] | null {
  const parts = split(list, ',').map(part => part.trim())
  if (parts.at(-1) === '') parts.pop()
  // With a gap in the row, those after it would stand under the wrong name.
  const values = parts.map(part => (part === '' ? NaN : Number(part.replace(/^\+/, ''))))
  return values.length > 0 && values.every(Number.isFinite) ? values : null
}

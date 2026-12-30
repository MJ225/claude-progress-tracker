// Reads a formula into a tree. It never gives up: what it does not know stays as typed, and what is unfinished ends where the text ends.
import { ACCENTS, BIG, GREEK, GREEK_CAPITALS, inAlphabet, LIMITS, NAMED, SIGNS, SPACES, TYPED } from './signs'
import type { Accent, Alphabet as Letters, Role } from './signs'

/** How letters stand: slanted as in a formula, upright, or both of these heavy. */
export type Hand = 'slant' | 'upright' | 'heavy' | 'heavy-slant'

export type Term =
  | { is: 'sign'; text: string; role: Role; hand: Hand }
  /** Plain words among the maths; a function's name; a command nobody knows. */
  | { is: 'words'; text: string; what: 'text' | 'name' | 'unknown'; hand: Hand; hasLimits?: true }
  | { is: 'row'; terms: Term[] }
  | { is: 'big'; sign: string }
  | { is: 'raised'; base: Term; above?: Term; below?: Term; isStacked?: boolean }
  | { is: 'over'; top: Term; bottom: Term; hasLine: boolean; size?: 'large' | 'small' }
  | { is: 'root'; inside: Term; degree?: Term }
  | { is: 'held'; left: string; right: string; inside: Term }
  | { is: 'fence'; sign: string; size: number; role: Role }
  | { is: 'accent'; mark: Accent; inside: Term }
  | { is: 'brace'; isOver: boolean; inside: Term }
  | { is: 'arrow'; sign: string; above?: Term; below?: Term }
  | { is: 'grid'; rows: Term[][]; sides: string; left: string; right: string; isTight: boolean; isDisplay: boolean; lines?: number[] }
  | { is: 'frame'; inside: Term }
  /** Crossed out. */
  | { is: 'struck'; inside: Term }
  | { is: 'gap'; em: number }

/** Only a few commands have a second form with a star. After any other a star is a sign. */
const NAME = /^\\((?:operatorname|hspace|vspace|tag)\*|[a-zA-Z]+|[\s\S])/
const row = (terms: Term[]): Term => (terms.length === 1 ? terms[0]! : { is: 'row', terms })

/** Blocks of lines, with how their cells stand: right, left or in the middle, over and over. These need nothing round them. */
const ALONE: Record<string, string> = { equation: 'c', displaymath: 'c', gather: 'c', multline: 'c', align: 'rl', alignat: 'rl', flalign: 'rl', eqnarray: 'rcl' }
/** And these stand within another. */
const WITHIN: Record<string, string> = { gathered: 'c', multlined: 'c', aligned: 'rl', alignedat: 'rl', split: 'rl' }
export const standsAlone = (name: string) => Object.hasOwn(ALONE, name)

/** What stands round a table of numbers, by the letter its name begins with. */
const ROUND: Record<string, [left: string, right: string]> = { '': ['', ''], p: ['(', ')'], b: ['[', ']'], B: ['{', '}'], v: ['|', '|'], V: ['‖', '‖'] }

/** The two sides of a table of cells, or undefined for a name that is none. */
function sidesOf(name: string): [left: string, right: string] | undefined {
  const [, letter] = /^([pbBvV]?)(?:small)?matrix$/.exec(name) ?? []
  if (letter !== undefined) return ROUND[letter]
  const [, choices] = /^(d?r?)cases$/.exec(name) ?? []
  if (choices !== undefined) return choices.includes('r') ? ['', '}'] : ['{', '']
  return name === 'array' ? ['', ''] : undefined
}

/** How long each unit is, as a share of the size of the letters. */
const UNITS: Record<string, number> = { em: 1, ex: 0.45, mu: 1 / 18, pt: 0.1, bp: 0.1, px: 0.07, mm: 0.28, cm: 2.8, in: 7.2 }
const LENGTH = /^\s*(-?)\s*(\d+\.?\d*|\.\d+)\s*(em|ex|mu|pt|bp|px|mm|cm|in)/

const HANDS: Record<string, Hand> = { mathrm: 'upright', mathbf: 'heavy', mathit: 'slant', mathsf: 'upright', mathtt: 'upright', mathnormal: 'slant', boldsymbol: 'heavy-slant', bm: 'heavy-slant', rm: 'upright', bf: 'heavy' }
const ALPHABETS: Record<string, Letters> = { mathcal: 'script', mathscr: 'script', mathbb: 'double', Bbb: 'double', mathfrak: 'old' }
const FENCES: Record<string, number> = { big: 1.2, Big: 1.6, bigg: 2.1, Bigg: 2.6 }
/** Says something about the page or the numbering, nothing about the formula. */
const SILENT = new Set(['displaystyle', 'textstyle', 'scriptstyle', 'scriptscriptstyle', 'limits', 'nolimits', 'nonumber', 'notag', 'hline', 'allowbreak', 'nobreak', 'middle', 'strut', 'left', 'right', 'mathstrut', 'centering', 'Large', 'large', 'normalsize', 'small'])
const TAKES_ONE = new Set(['label', 'vspace', 'color', 'phantom', 'hphantom', 'vphantom'])

const MOST_DEEP = 40

type Alphabet = { hand: Hand; letters?: Letters }

class Reader {
  at = 0
  deep = 0
  text: string
  alphabet: Alphabet
  constructor(text: string, alphabet: Alphabet = { hand: 'slant' }) {
    this.text = text
    this.alphabet = alphabet
  }

  get rest() {
    return this.text.slice(this.at)
  }
  space() {
    // A remark starts a line, or ends one where nothing comes after it. Any other % is one that was meant.
    const isRemark = () => this.text[this.at] === '%' && (/(?:^|\n)\s*$/.test(this.text.slice(0, this.at)) || this.text[this.at + 1] === '\n')
    while (/\s/.test(this.text[this.at] ?? '') || isRemark()) {
      if (this.text[this.at] === '%') {
        const end = this.text.indexOf('\n', this.at)
        this.at = end === -1 ? this.text.length : end
      } else this.at += 1
    }
  }
  /** The name of the command that stands here, without going past it. */
  name(): string | undefined {
    return NAME.exec(this.text.slice(this.at, this.at + 40))?.[1]
  }

  /** What stands between braces here, as typed. The last brace may be missing. */
  braced(open = '{', close = '}'): string | undefined {
    this.space()
    if (this.text[this.at] !== open) return undefined
    let depth = 0
    const from = this.at + 1
    for (let at = this.at; at < this.text.length; at += 1) {
      const letter = this.text[at]
      if (letter === '\\') at += 1
      else if (letter === open || letter === '{') depth += 1
      else if (letter === close || letter === '}') depth -= 1
      if (depth <= 0 && at >= from) {
        this.at = at + 1
        return this.text.slice(from, at)
      }
    }
    this.at = this.text.length
    return this.text.slice(from)
  }
  inside(text: string, alphabet = this.alphabet): Term {
    if (this.deep > MOST_DEEP) return { is: 'words', text, what: 'unknown', hand: 'upright' }
    const reader = new Reader(text, alphabet)
    reader.deep = this.deep + 1
    return row(reader.all())
  }
  /** What a command takes: a group in braces, or the next single thing. */
  taken(): Term {
    const group = this.braced()
    if (group !== undefined) return this.inside(group)
    this.space()
    if (this.at >= this.text.length || '}&^_'.includes(this.text[this.at]!)) return { is: 'row', terms: [] }
    if (/\d/.test(this.text[this.at]!)) return { is: 'sign', text: this.text[this.at++]!, role: 'letter', hand: 'upright' }
    return this.one() ?? { is: 'row', terms: [] }
  }
  /** One of the signs that can stand round something; '' for a dot. */
  fence(): { sign: string; role: Role } {
    this.space()
    const name = this.name()
    if (name !== undefined) {
      this.at += name.length + 1
      const known = SIGNS.get(name)
      return known ? { sign: known.sign, role: known.role } : { sign: '', role: 'letter' }
    }
    const sign = this.text[this.at] ?? ''
    this.at += sign.length
    return { sign: sign === '.' ? '' : sign === '<' ? '⟨' : sign === '>' ? '⟩' : sign, role: TYPED.get(sign) ?? 'letter' }
  }

  all(): Term[] {
    const terms: Term[] = []
    while (this.at < this.text.length) {
      const before = this.at
      const old = /^\s*\\(choose|over|atop)(?![a-zA-Z])/.exec(this.text.slice(before, before + 40))
      // The old way to write a fraction: all before it over all after it.
      if (old) {
        this.at += old[0].length
        const over: Term = { is: 'over', top: row(terms), bottom: row(this.all()), hasLine: old[1] === 'over' }
        return [old[1] === 'choose' ? { is: 'held', left: '(', right: ')', inside: over } : over]
      }
      const term = this.one()
      if (term) terms.push(this.raised(term))
      if (this.at === before) this.at += 1
    }
    return terms
  }

  /** `base` with all that is raised or lowered beside it, in whatever order it was typed. */
  raised(base: Term): Term {
    const beside: Record<'above' | 'below', Term[]> = { above: [], below: [] }
    let isStacked: boolean | undefined
    for (let isMore = true; isMore; ) {
      this.space()
      const [word] = /^(?:\\(?:no)?limits(?![a-zA-Z])|['′]+|[\^_])/.exec(this.text.slice(this.at, this.at + 40)) ?? ['']
      this.at += word.length
      if (word === '') isMore = false
      else if (word === '^') beside.above.push(this.taken())
      else if (word === '_') beside.below.push(this.taken())
      else if (word.startsWith('\\')) isStacked = word === '\\limits'
      else beside.above.push({ is: 'sign', text: '′'.repeat(word.length), role: 'letter', hand: 'upright' })
    }
    if (beside.above.length + beside.below.length === 0) return base
    const parts = Object.fromEntries(Object.entries(beside).filter(([, terms]) => terms.length > 0).map(([side, terms]) => [side, row(terms)]))
    return { is: 'raised', base, ...parts, ...(isStacked === undefined ? {} : { isStacked }) }
  }

  letter(letter: string): Term {
    const { hand, letters } = this.alphabet
    if (letters) return { is: 'sign', text: inAlphabet(letter, letters), role: 'letter', hand: 'upright' }
    return { is: 'sign', text: letter, role: 'letter', hand }
  }

  one(): Term | null {
    this.space()
    const next = this.text[this.at]
    if (next === undefined) return null
    if (next === '\\') return this.command()
    if (next === '{') {
      const group = this.inside(this.braced()!)
      // A sign in braces of its own is an ordinary letter: the comma in 12{,}000 takes no room.
      return group.is === 'sign' ? { ...group, role: 'letter' } : group
    }
    if (next === '^' || next === '_') return { is: 'row', terms: [] }
    if (next === '~') {
      this.at += 1
      return { is: 'gap', em: 0.25 }
    }
    if (next === '}' || next === '&') {
      this.at += 1
      return null
    }
    const number = /^\d+(?:[.,]\d+)*/.exec(this.rest)
    if (number?.[0] === '1' && this.alphabet.letters === 'double') {
      this.at += 1
      return this.letter('1')
    }
    if (number) {
      this.at += number[0].length
      return { is: 'sign', text: number[0], role: 'letter', hand: this.alphabet.hand.startsWith('heavy') ? 'heavy' : 'upright' }
    }
    // Upright letters that stand together are one word, as in a unit or a name.
    const word = this.alphabet.hand === 'slant' || this.alphabet.letters ? null : /^[A-Za-z]{2,}/.exec(this.rest)
    if (word && this.alphabet.hand !== 'heavy-slant') {
      this.at += word[0].length
      return { is: 'words', text: word[0], what: 'name', hand: this.alphabet.hand }
    }
    const letter = String.fromCodePoint(this.text.codePointAt(this.at)!)
    this.at += letter.length
    if (/\p{L}/u.test(letter)) return this.letter(letter)
    const sign = letter === '-' ? '−' : letter === '*' ? '∗' : letter
    return { is: 'sign', text: sign, role: TYPED.get(sign) ?? 'letter', hand: 'upright' }
  }

  command(): Term | null {
    const name = this.name()
    if (name === undefined) {
      this.at += 1
      return { is: 'words', text: '\\', what: 'unknown', hand: 'upright' }
    }
    const from = this.at
    this.at += name.length + 1
    const { hand } = this.alphabet
    const known = SIGNS.get(name)
    if (known) return { is: 'sign', text: known.sign, role: known.role, hand: 'upright' }
    if (name === 'bmod' || name === 'mod') return { is: 'words', text: ' mod ', what: 'name', hand: 'upright' }
    const small = GREEK.get(name)
    if (small) return { is: 'sign', text: small, role: 'letter', hand: hand === 'heavy' || hand === 'heavy-slant' ? 'heavy-slant' : 'slant' }
    const capital = GREEK_CAPITALS.get(name)
    if (capital) return { is: 'sign', text: capital, role: 'letter', hand: hand.startsWith('heavy') ? 'heavy' : 'upright' }
    if (BIG.has(name)) return { is: 'big', sign: BIG.get(name)! }
    if (NAMED.has(name)) return { is: 'words', text: name, what: 'name', hand: 'upright' }
    if (LIMITS.has(name)) return { is: 'words', text: LIMITS.get(name)!, what: 'name', hand: 'upright', hasLimits: true }
    if (SPACES.has(name)) return { is: 'gap', em: SPACES.get(name)! }
    if (name === '\\') return { is: 'gap', em: 1 }
    if (/^[dtc]?frac$/.test(name)) return { is: 'over', top: this.taken(), bottom: this.taken(), hasLine: true, ...(name === 'tfrac' ? { size: 'small' as const } : name === 'frac' ? {} : { size: 'large' as const }) }
    if (/^[dt]?binom$/.test(name)) return { is: 'held', left: '(', right: ')', inside: { is: 'over', top: this.taken(), bottom: this.taken(), hasLine: false } }
    if (name === 'sqrt') {
      const degree = this.braced('[', ']')
      return { is: 'root', inside: this.taken(), ...(degree ? { degree: this.inside(degree) } : {}) }
    }
    if (name === 'left') return this.held()
    const size = /^(big|Big|bigg|Bigg)([lrm]?)$/.exec(name)
    if (size) {
      const { sign, role } = this.fence()
      return { is: 'fence', sign, size: FENCES[size[1]!]!, role: size[2] === 'l' ? 'open' : size[2] === 'r' ? 'shut' : size[2] === 'm' ? 'match' : role }
    }
    if (/^(text(rm|bf|it|sf|tt|normal|up)?|mbox|hbox)$/.test(name)) {
      const text = this.braced() ?? ''
      return { is: 'words', text: text.replace(/\$([^$]*)\$/g, '$1').replace(/\\([%&_#$ ])/g, '$1').replace(/\s+/g, ' '), what: 'text', hand: name === 'textbf' ? 'heavy' : name === 'textit' ? 'slant' : 'upright' }
    }
    if (name.startsWith('operatorname')) return { is: 'words', text: (this.braced() ?? '').replace(/\\[,;: !]/g, ' '), what: 'name', hand: 'upright', ...(name.endsWith('*') ? { hasLimits: true } : {}) }
    if (HANDS[name]) {
      const alphabet = { hand: HANDS[name]! }
      const group = this.braced()
      if (group !== undefined) return this.inside(group, alphabet)
      return name === 'rm' || name === 'bf' ? null : this.inside(this.text[this.at++] ?? '', alphabet)
    }
    if (ALPHABETS[name]) {
      this.space()
      const group = this.braced() ?? this.text[this.at++] ?? ''
      return this.inside(group, { hand: 'upright', letters: ALPHABETS[name]! })
    }
    if (ACCENTS.has(name)) return { is: 'accent', mark: ACCENTS.get(name)!, inside: this.taken() }
    if (name === 'overbrace' || name === 'underbrace') {
      const brace: Term = { is: 'brace', isOver: name === 'overbrace', inside: this.taken() }
      const noted = this.raised(brace)
      return noted.is === 'raised' ? { ...noted, isStacked: true } : noted
    }
    if (name === 'overset' || name === 'stackrel') {
      const above = this.taken()
      return { is: 'raised', base: this.taken(), above, isStacked: true }
    }
    if (name === 'underset') {
      const below = this.taken()
      return { is: 'raised', base: this.taken(), below, isStacked: true }
    }
    if (/^x(right|left|leftright|Right|Left)arrow$/.test(name)) {
      const below = this.braced('[', ']')
      const sign = { xrightarrow: '→', xleftarrow: '←', xleftrightarrow: '↔', xRightarrow: '⇒', xLeftarrow: '⇐' }[name] ?? '→'
      return { is: 'arrow', sign, above: this.taken(), ...(below ? { below: this.inside(below) } : {}) }
    }
    if (name === 'not') {
      this.space()
      const next = this.one()
      // A stroke laid over the sign; where the two together are one sign of Unicode, they become it.
      return next?.is === 'sign' ? { ...next, text: `${next.text}\u0338`.normalize('NFC') } : next
    }
    if (name === 'pmod') return row([{ is: 'gap', em: 0.5 }, { is: 'held', left: '(', right: ')', inside: row([{ is: 'words', text: 'mod ', what: 'name', hand: 'upright' }, this.taken()]) }])
    if (name === 'boxed' || name === 'fbox') return { is: 'frame', inside: this.taken() }
    if (name === 'tag' || name === 'tag*') return row([{ is: 'gap', em: 2 }, { is: 'words', text: `(${this.braced() ?? ''})`, what: 'text', hand: 'upright' }])
    if (name === 'substack') return this.grid(this.braced() ?? '', 'c', '', '', true, false)
    if (name === 'textcolor' || name === 'colorbox') {
      this.braced()
      return this.taken()
    }
    if (/^[bx]?cancel$/.test(name)) return { is: 'struck', inside: this.taken() }
    if (name === 'mathop' || name === 'mathrel' || name === 'mathbin' || name === 'mathord' || name === 'mathopen' || name === 'mathclose' || name === 'mathinner' || name === 'smash' || name === 'ensuremath') return this.taken()
    if (/^(?:[hm]space\*?|m?kern|[hm]skip)$/.test(name)) return this.room()
    if (name === 'begin') return this.surrounded()
    if (name === 'end') {
      this.braced()
      return null
    }
    if (TAKES_ONE.has(name)) {
      const group = this.braced()
      return name.endsWith('phantom') && group !== undefined && name !== 'vphantom' ? { is: 'gap', em: Math.min(8, group.length * 0.5) } : null
    }
    if (SILENT.has(name)) return null
    return { is: 'words', text: this.text.slice(from, this.at), what: 'unknown', hand: 'upright' }
  }

  /** Room of a length that is given in braces, or just stands there. Without one there is none. */
  room(): Term {
    const group = this.braced()
    const [length = '', minus, count, unit] = LENGTH.exec(group ?? this.text.slice(this.at, this.at + 40)) ?? []
    if (group === undefined) this.at += length.length
    const em = count === undefined ? 0 : Number(count) * UNITS[unit!]! * (minus === '-' ? -1 : 1)
    return { is: 'gap', em: Math.max(-1, Math.min(8, em)) }
  }

  /** From `\left` to its own `\right`, or to the end. */
  held(): Term {
    const left = this.fence().sign
    const from = this.at
    let depth = 0
    const marks = /\\(left|right)(?![a-zA-Z])/g
    marks.lastIndex = from
    for (let found = marks.exec(this.text); found; found = marks.exec(this.text)) {
      depth += found[1] === 'left' ? 1 : -1
      if (depth >= 0) continue
      const inside = this.inside(this.text.slice(from, found.index))
      this.at = found.index + found[0].length
      return { is: 'held', left, right: this.fence().sign, inside }
    }
    this.at = this.text.length
    return { is: 'held', left, right: '', inside: this.inside(this.text.slice(from)) }
  }

  surrounded(): Term {
    const name = (this.braced() ?? '').trim()
    const from = this.at
    const marks = /\\(begin|end)\s*\{([^}]*)\}/g
    marks.lastIndex = from
    let [depth, end, after] = [1, this.text.length, this.text.length]
    for (let found = marks.exec(this.text); found; found = marks.exec(this.text)) {
      depth += found[1] === 'begin' ? 1 : -1
      if (depth > 0) continue
      ;[end, after] = [found.index, found.index + found[0].length]
      break
    }
    let body = this.text.slice(from, end)
    this.at = after
    const plain = name.replace(/\*$/, '')
    let sides = 'c'
    let lines: number[] = []
    if (plain === 'array') {
      const start = new Reader(body)
      start.braced('[', ']')
      const columns = start.braced() ?? 'c'
      body = body.slice(start.at)
      // Only the sides and the lines between columns count, not what else may be put between them.
      const marks = columns.replace(/[@!><]\s*\{(?:[^{}]|\{[^{}]*\})*\}/g, '').replace(/[pmb]\s*\{[^{}]*\}/g, 'l').replace(/[^lcr|]/g, '')
      sides = marks.replace(/\|/g, '') || 'c'
      lines = [...new Set([...marks.matchAll(/\|/g)].map(({ index }) => marks.slice(0, index).replace(/\|/g, '').length))]
    }
    if (/^align(ed)?at$/.test(plain)) body = body.replace(/^\s*\{\d*\}/, '')
    const lined = { ...ALONE, ...WITHIN }[plain]
    if (lined) return this.grid(body, lined, '', '', false, true)
    const around = sidesOf(plain)
    // In some tables the starred kind says first how its columns stand.
    if (around && plain !== name) body = body.replace(/^\s*\[([lcr])\]/, (_, side) => ((sides = side), ''))
    const isChoice = plain.endsWith('cases')
    if (around) return { ...this.grid(body, isChoice ? 'l' : sides, ...around, plain.includes('small'), isChoice && plain.startsWith('d')), ...(lines.length > 0 ? { lines } : {}) }
    return row([{ is: 'words', text: `\\begin{${name}}`, what: 'unknown', hand: 'upright' }, this.inside(body)])
  }

  grid(body: string, sides: string, left: string, right: string, isTight: boolean, isDisplay: boolean): Extract<Term, { is: 'grid' }> {
    const rows = cells(body).map(line => line.map(cell => this.inside(cell)))
    return { is: 'grid', rows, sides, left, right, isTight, isDisplay }
  }
}

/** Rows and cells of a table of maths, as typed. Marks inside braces or an inner table are not its own. */
export function cells(body: string): string[][] {
  const rows: string[][] = [['']]
  let depth = 0
  const add = (text: string) => {
    const last = rows.at(-1)!
    last[last.length - 1] += text
  }
  for (let at = 0; at < body.length; at += 1) {
    const [found] = /^\\(?:(?:begin|end)\s*\{[^}]*\}|(?:left|right)(?![a-zA-Z])|\\(?:\s*\[-?[\d.]+\s*(?:em|ex|pt|px|mm|cm)\])?|[a-zA-Z]+|[\s\S]?)/.exec(body.slice(at, at + 200)) ?? []
    if (found !== undefined) {
      if (/^\\(begin|left)/.test(found) && !/^\\left[a-z]/i.test(found)) depth += 1
      else if (/^\\(end|right)/.test(found) && !/^\\right[a-z]/i.test(found)) depth -= 1
      if (depth <= 0 && (found.startsWith('\\\\') || found === '\\cr' || found === '\\newline')) rows.push([''])
      else add(found)
      at += found.length - 1
      continue
    }
    const letter = body[at]!
    if (letter === '{') depth += 1
    if (letter === '}') depth -= 1
    if (letter === '&' && depth <= 0) rows.at(-1)!.push('')
    else add(letter)
  }
  if (rows.length > 1 && rows.at(-1)!.every(cell => cell.trim() === '')) rows.pop()
  return rows
}

/** A whole formula: one term for each of its lines when it has several, side marks kept apart. */
export function read(source: string): Term {
  const reader = new Reader(source)
  const lines = cells(source)
  if (lines.length > 1 || lines[0]!.length > 1) return reader.grid(source, lines.some(line => line.length > 1) ? 'rl' : 'c', '', '', false, true)
  return row(reader.all())
}

/** How many lines a formula has. */
export const linesIn = (term: Term) => (term.is === 'grid' && term.isDisplay && term.left + term.right === '' ? term.rows.length : 1)


// A formula in ordinary characters, for maths inside a sentence and for whoever hears a chart or formula read out.
import { read } from './read'
import type { Term } from './read'
import { hasPartner } from './signs'
import type { Accent, Role } from './signs'

const RAISED = new Map([...'0123456789+−=()abcdefghijklmnoprstuvwxyzABDEGHIJKLMNOPRTUVWβγδθϕχ′∗'].map((letter, at) => [letter, [...'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻᴬᴮᴰᴱᴳᴴᴵᴶᴷᴸᴹᴺᴼᴾᴿᵀᵁⱽᵂᵝᵞᵟᶿᵠᵡ′*'][at]!]))
const LOWERED = new Map([...'0123456789+−=()aehijklmnoprstuvxβγρϕχ'].map((letter, at) => [letter, [...'₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓᵦᵧᵨᵩᵪ'][at]!]))
const MARKS: Record<Accent, string> = { hat: '\u0302', bar: '\u0304', arrow: '\u20d7', dot: '\u0307', dots: '\u0308', tilde: '\u0303', check: '\u030c', cup: '\u0306', ring: '\u030a', acute: '\u0301', grave: '\u0300', under: '\u0332' }

const inAll = (text: string, letters: Map<string, string>) => {
  const changed = [...text.replace(/ /g, '')].map(letter => letters.get(letter))
  return changed.length > 0 && changed.every(letter => letter !== undefined) ? changed.join('') : undefined
}
/** In round brackets, unless it is one thing already. */
const whole = (text: string) => (/^[\p{L}\p{M}\p{N}.′⁰-₉ᵃ-ᶿ⁺-ⁿ]*$/u.test(text) || /^\([^()]*\)$/.test(text) ? text : `(${text})`)

/** One letter or one number, with what is raised beside it. A root over anything more needs brackets to show where it ends. */
const isOne = (text: string) => /^(?:\p{L}[\p{M}′]*|[\d.,]+)[⁰¹²³⁴⁵⁶⁷⁸⁹ᵃ-ᶿ⁺-ₜ]*$/u.test(text)
/** Under a fraction line, `2a` with none would read as a half times a. */
const wholeBelow = (text: string) => (/^[\d.,]+\p{L}/u.test(text) ? `(${text})` : whole(text))

/** An arrow with its words in the middle of it: `–heat→`. */
function labelled(sign: string, words: string): string {
  if (words === '') return sign
  if (sign === '↔') return `←${words}→`
  const shaft = '⇒⇐'.includes(sign) ? '=' : '–'
  return '←⇐'.includes(sign) ? sign + words + shaft : shaft + words + sign
}

export function plainOf(term: Term): string {
  switch (term.is) {
    case 'sign':
      return term.role === 'match' || term.role === 'join' ? ` ${term.text} ` : term.role === 'pause' ? `${term.text} ` : term.text
    case 'words':
      return term.what === 'text' ? term.text : `\u0001${term.text}\u0001`
    case 'row': {
      let before: Role | undefined
      let isDivided = false
      return term.terms.map(one => {
        const text = plainOf(one)
        if (one.is === 'gap') return text
        // Over a fraction, a second stroke would be read as going on from the first.
        const isBelow = isDivided && one.is === 'over' && one.hasLine
        isDivided = one.is === 'sign' && /^[/÷]$/.test(one.text)
        if (isBelow) return `(${tidy(text)})`
        const isLoose = one.is === 'sign' && one.role === 'join' && !hasPartner(before)
        before = one.is === 'sign' ? (isLoose ? 'letter' : one.role) : one.is === 'arrow' ? 'match' : one.is === 'big' || (one.is === 'words' && one.what === 'name') ? 'name' : 'letter'
        return isLoose ? text.trim() : text
      }).join('')
    }
    case 'big':
      return term.sign
    case 'raised': {
      const base = plainOf(term.base).replace(/\u0001$/, '')
      // What a brace holds together is one thing, and what stands at the brace is said of it.
      if (term.base.is === 'brace') return `${whole(tidy(base))} (${tidy(plainOf(term.above ?? term.below!))})`
      const isName = (term.base.is === 'words' && term.base.what !== 'text') || term.base.is === 'big'
      const raised = (text: string) => (/^(.|[\d.]+)$/u.test(text) ? text : `(${text})`)
      const below = term.below && tidy(plainOf(term.below))
      const above = term.above && tidy(plainOf(term.above))
      const low = below === undefined || below === '' ? '' : (inAll(below, LOWERED) ?? `_${/^\w+$/.test(below) ? below : raised(below)}`)
      const high = above === undefined || above === '' ? '' : (inAll(above, RAISED) ?? (above === '∘' ? '°' : `^${raised(above)}`))
      const held = term.base.is === 'over' || term.base.is === 'root' || term.base.is === 'raised' ? `(${tidy(base)})` : term.base.is === 'row' && term.base.terms.length > 1 ? whole(tidy(base)) : base
      return `${held}${low}${high}${isName ? '\u0001' : ''}`
    }
    case 'over':
      return term.hasLine ? `\u0001${whole(tidy(plainOf(term.top)))}/${wholeBelow(tidy(plainOf(term.bottom)))}\u0001` : `${tidy(plainOf(term.top))} over ${tidy(plainOf(term.bottom))}`
    case 'root': {
      const degree = term.degree && tidy(plainOf(term.degree))
      const inside = tidy(plainOf(term.inside))
      const raised = degree ? inAll(degree, RAISED) : ''
      // With no small letter for it, x^(1/q) says the same.
      if (raised === undefined) return `${isOne(inside) ? inside : `(${inside})`}^(1/${degree})\u0001`
      return `${degree === '3' ? '∛' : degree === '4' ? '∜' : `${raised}√`}${isOne(inside) || inside === '' ? inside : `(${inside.replace(/^\(([^()]*)\)$/, '$1')})`}\u0001`
    }
    case 'held':
      return `${term.left}${tidy(plainOf(term.inside))}${term.right}`
    case 'fence':
      return term.sign
    case 'accent': {
      const inside = tidy(plainOf(term.inside))
      // A mark over several letters goes on their brackets, since without it they would mean something else.
      return term.mark === 'under' ? inside : [...inside].length === 1 ? inside + MARKS[term.mark] : inside === '' ? '' : `(${inside})${MARKS[term.mark]}`
    }
    case 'struck':
      return [...tidy(plainOf(term.inside))].map(letter => (letter === ' ' ? letter : `${letter}\u0336`)).join('')
    case 'brace':
    case 'frame':
      return plainOf(term.inside)
    case 'arrow':
      return ` ${labelled(term.sign, [term.above, term.below].map(one => (one ? tidy(plainOf(one)) : '')).filter(one => one !== '').join('; '))} `
    case 'grid': {
      const rows = term.rows.map(cells => cells.map(cell => tidy(plainOf(cell))).join(term.left + term.right === '' ? ' ' : ', ')).join('; ')
      return `${term.left}${rows}${term.right}`
    }
    case 'gap':
      return term.em > 0.2 ? ' ' : ''
  }
}

/** One space where there were several. A \u0001 is a space where two words or letters would otherwise run together. */
const tidy = (text: string) =>
  text.replace(/\u0001+(?=[\s([{,;:)\]}|/⁰-ₜ′°^_]|$)|(?<=^|[\s([{|/])\u0001+/g, '').replace(/\u0001+/g, ' ').replace(/ {2,}/g, ' ').replace(/ ([,;)\]])/g, '$1').trim()

export const plainMaths = (source: string) => tidy(plainOf(read(source)))

/** Whether what stands between two dollar signs is maths, and not two prices, two names of a shell or signs of money. */
function isMaths(inside: string): boolean {
  if (/["“”‘’]/.test(inside) || !/[\p{L}\d]/u.test(inside)) return false
  if (/\\[a-zA-Z]|[\^{}]|(?<![\p{L}\d_])\p{L}_[\p{L}\d](?![\p{L}\d_])/u.test(inside)) return true
  // Words, a list and a lone number are talk of something else. What stands in brackets may well be a list.
  const open = inside.replace(/\([^()]*\)/g, '')
  return !/\p{L}{3,}|(?:^|\s)[a-z]{2}(?=\s|$)|,\s|^[,;:.!?/–—-]|^\d[\d.,]*[kKmMbB]?$/u.test(open)
}

/** The same for what stands in the long brackets of a formula, where words and an = make one too. */
export const isFormula = (inside: string) => isMaths(inside) || /[=<>≤≥≈]/.test(inside)

/** Code and what stands between tags for it; a dollar sign that is only one; then maths in each of its four kinds of brackets. */
const INLINE = /(`+)[^`](?:[\s\S]*?[^`])?\1(?!`)|<(pre|code|kbd|samp)\b[^>]*>[\s\S]*?<\/\2>|\\\$|(?<!\$)\$\$(?![\s$])([^$\n]*?[^\s$])\$\$(?!\$)|(?<![\w$\\\])}])\$(?![\s$]|\{\w+\}(?![\^_$])|(?<=[^\s*+(][+*]\$)[^\w\\({\u0370-\u03ff])((?:\\\$|[^$\n])*?[^\s\\$])\$(?![\w${])|\\\((.{1,600}?)\\\)|\\\[(.{1,600}?)\\\]/g
/** A command nobody knows says nothing in a sentence, so all of it stays as typed. */
const hasUnknown = (term: Term) => JSON.stringify(term).includes('"what":"unknown"')

/** `text` with the maths in its sentences turned into ordinary characters. Code stays as it is. */
export function withPlainMaths(text: string): string {
  if (!/\$|\\[([]/.test(text)) return text
  return text.replace(INLINE, (found, _code, _tag, double: string | undefined, single: string | undefined, round: string | undefined, square: string | undefined) => {
    const inside = double ?? single ?? round ?? square
    if (inside === undefined || !(square === undefined ? isMaths(inside) : isFormula(inside))) return found
    try {
      // Signs that would mean something else in a reply's text are kept apart from it.
      const term = read(inside)
      return hasUnknown(term) ? found : tidy(plainOf(term)).replace(/([*_`~<>#|[\]\\])/g, '\\$1')
    } catch {
      return found
    }
  })
}

// Which marks in a line of words can be drawn here, and where its links lead.
import { isShown } from './files'

export const outsideCode = (text: string) => text.replace(/(`+)(.+?)\1(?!`)/g, '')

/** Marks that only the app draws right: maths, named letters, tags, pictures, links with a title, footnotes, three stars in a row. */
const APP_MARKS = /\]\((?:[^\s()]|\([^\s()]*\))+\s+["'(]|\$(?!\s)[^$]*[^\s$]\$(?!\d)|\\[([]|&(#\w+|[a-z]\w*);|<(?!br\s*\/?>|https?:)[a-z/!]|!\[|\[\^|\*\*\*|___/i
/** A link to a file or to a place in the text. The elements given to a mod open web addresses only. */
const FILE_LINK = /\]\(\s*(?!\s|https?:\/\/)[^)]/i

export const hasFileLink = (text: string) => FILE_LINK.test(outsideCode(text))
/** An address with spaces stands between two signs that would else begin a tag. */
const withoutSpaced = (text: string) => outsideCode(text).replace(/\]\(<[^<>\n]*>\)/g, ']')
export const isDrawable = (text: string) => !APP_MARKS.test(withoutSpaced(text))
export const isPlain = (text: string) => isDrawable(text) && !hasFileLink(text)

/** The same for words still being typed: code, a tag, a link or a price that has only begun may yet turn out to be plain. */
export const isDrawableSoFar = (text: string) => !APP_MARKS.test(withoutSpaced(text).replace(/(?:`|<[^>]*$|\]\([^)]*$)[^]*$|\$$/, ''))

/** How many columns the start of a line takes, a tab going on to the next fourth one. */
function columnsIn(start: string): number {
  let columns = 0
  for (const letter of start) columns += letter === '\t' ? 4 - (columns % 4) : 1
  return columns
}

/** For each line, whether it is code: between fences, closed yet or not, or set in by four after an empty line. */
export function codeRows(lines: readonly string[]): boolean[] {
  /** The marks that opened the code, where the words of its point of a list begin, and whether it is in a quote. */
  let open: { mark: string; inset: number; isQuoted: boolean } | undefined
  let isSetIn = false
  /** Where the words begin of each point of a list that the line may go on with, the innermost last. */
  let insets: number[] = []
  return lines.map((line, at) => {
    const deep = columnsIn(/^\s*/.exec(line)![0])
    const [, lead = '', fence] = /^([\s>]*(?:(?:[-*+]|\d{1,9}[.)])\s+)*)(`{3,}(?=[^`]*$)|~{3,})/.exec(line) ?? []
    const isEmpty = line.trim() === ''
    if (open) {
      // Code in a point of a list or in a quote ends with it.
      if (isEmpty || (deep >= open.inset && (!open.isQuoted || /^\s*>/.test(line)))) {
        // Marks set in deeper than those that opened the code are part of it.
        if (fence?.startsWith(open.mark) && /^[\s>]*[`~]+\s*$/.test(line) && (open.isQuoted || deep < open.inset + 4)) open = undefined
        return true
      }
      open = undefined
    }
    if (!isEmpty) {
      const isAfterGap = at === 0 || lines[at - 1]!.trim() === ''
      const isHeading = /^ {0,3}#{1,6}\s/.test(line)
      const mark = /^\s{0,3}([-*_])\s*(?:\1\s*){2,}$/.test(line) ? undefined : /^\s*(?:[-*+]|\d{1,9}[.)])(?:\s|$)/.exec(line)?.[0]
      const around = insets.filter(one => one <= deep)
      const isFar = deep >= (around.at(-1) ?? 0) + 4
      // Set in too far, a mark right under other words is no point of its own but goes on with them.
      const isPoint = mark !== undefined && !isFar
      if (isAfterGap || isPoint || isHeading) insets = around
      isSetIn = isFar && deep >= (insets.at(-1) ?? 0) + 4 && (isSetIn || isAfterGap || /^ {0,3}#{1,6}\s/.test(lines[at - 1]!))
      if (isSetIn) return true
      if (isPoint) insets.push(columnsIn(mark))
    }
    if (fence === undefined) return false
    // Marks further left than the words of a point do not belong to it.
    if (!/^\s*(?:[-*+]|\d{1,9}[.)])\s/.test(line)) insets = insets.filter(one => one <= deep)
    open = { mark: fence, inset: insets.at(-1) ?? 0, isQuoted: lead.includes('>') }
    return true
  })
}

const LINK = /(?<![`\\])(`+)(?!`)(?:(?!\n\s*\n)[^])*?(?<!`)\1(?!`)|\]\(\s*(?:<([^<>\n]*)>|((?:[^\s()]|\([^\s()]*\))+))(\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/g

/** A name as an address spells it, with every sign that means something there written as a number. */
const encoded = (name: string) => name.replace(/[^\w\-.~!$'*+,=:@]/gu, letter => `%${[...new TextEncoder().encode(letter)].map(byte => byte.toString(16).toUpperCase().padStart(2, '0')).join('%')}`)

/** The name that an address spells. Undefined where it holds what no name should: a slash, or signs that can't be seen. */
function decoded(name: string): string | undefined {
  try {
    const real = decodeURIComponent(name.replace(/%(?![0-9a-f]{2})/gi, '%25'))
    return /[/\\\p{Cc}\p{Cf}]/u.test(real) ? undefined : real
  } catch {
    return undefined
  }
}

/** Pictures. In `logo@dark.png` the @ is part of the name; mail goes to no such address. */
const PICTURE = /\.(?:png|jpe?g|gif|svg|webp|ico|pdf)$/i

/** The full address of a file that a link names, seen from the folder `root`, with its path where it is outside. Undefined where that can't be told for sure, or a click might start something. */
function addressOf(written: string, root: string): { address: string; outside?: string } | undefined {
  const target = written.replace(/\\([!-/:-@[-`{-~])/g, '$1').replace(/&amp;/gi, '&').replace(/^file:\/\/(?=\/)/i, '')
  // An address for mail, one of the web without its start, or one of a program on this computer, is no file.
  if ((/^[^\s/@]+@[\w-]+(?:\.[\w-]+)+$/.test(target) && !PICTURE.test(target)) || /^(?:[\w-]+\.)+(?:(?:co|in|gov|edu|info|me|uk)\/|(?:io|dev|ai)(?:[:/]|$))|^(?:[\w-]+\.){2,}app(?:[:/]|$)/i.test(target)) return undefined
  if (/^(?:www\.|localhost\/|\d{1,3}(?:\.\d{1,3}){3}(?:[:/]|$)|(?:[\w-]+\.)+(?:com|org|net)(?:[:/]|$))/i.test(target)) return undefined
  // A line's number is no part of the name. Nor is a place within the file.
  const path = target.replace(/(?::\d+(?:[-:]\d+)?|#L\d+(?:C\d+)?(?:-L?\d+(?:C\d+)?)?|(?<=\.\w{1,8})#[^/#.]*)$/, '')
  const isPort = /:\d+$/.test(target) && !/[/.]/.test(path)
  // With no ending before it, a # may be part of a name or not.
  if (path === '' || isPort || /#[^/#]+$/.test(path) || /^(?:[a-z][a-z\d+.-]*:|[#~?\\]|\/\/)/i.test(path) || /&(?:#\w+|[a-z]\w*);/i.test(path) || (root === '' && !path.startsWith('/'))) return undefined
  const home = root.split('/').filter(step => step !== '')
  const steps = path.startsWith('/') ? [] : [...home]
  for (const step of path.split('/')) {
    const name = decoded(step)
    if (name === undefined) return undefined
    if (name === '..') steps.pop()
    else if (name !== '.' && name !== '') steps.push(name)
  }
  if (!isShown(steps.at(-1) ?? '')) return undefined
  const isInside = home.length > 0 && home.every((step, at) => step.normalize() === steps[at]?.normalize())
  return { address: `file:///${steps.map(encoded).join('/')}`, ...(isInside ? {} : { outside: `/${steps.join('/')}` }) }
}

/**
 * The text with its links to files as full addresses, which the app's element for words does open. A link that can't be
 * made to work, or leads to something that a click might start, has its address beside its words, so that nothing of it
 * is lost. One that leads out of the folder shows where to.
 */
export function withFullLinks(text: string, root: string): string {
  if (!/\]\(|\]:|<file:/i.test(text)) return text
  const lines = text.split('\n')
  const isCode = codeRows(lines)
  const done: string[] = []
  for (let at = 0; at < lines.length; ) {
    let end = at + 1
    while (end < lines.length && isCode[end] === isCode[at]) end += 1
    const piece = lines.slice(at, end).join('\n')
    done.push(isCode[at] ? piece : withLinks(piece, root))
    at = end
  }
  return done.join('\n')
}

/** Written as code, no letter of it is taken for a mark. */
const asCode = (words: string) => (words.includes('`') ? `\`\` ${words} \`\`` : `\`${words}\``)

const isWeb = (target: string) => /^https?:\/\//i.test(target)
/** Whether an address that wasn't understood might still lead somewhere on this computer. */
const isOdd = (target: string) => !isWeb(target) && /[:&\\]/.test(target)

/** Words between links, with no way left to a file: a link in a form not known here, one kept at the foot of a text, or a bare address. */
const muted = (text: string) => (/[:&]/.test(text)
  ? text.replace(/(\\*)\](?=\(\s*<?(\S{0,200}))/g, (whole, before: string, target: string) => (before.length % 2 === 0 && isOdd(target) ? `${before}\\]` : whole))
    .replace(/^((?:[ \t>]|[-*+][ \t]|\d{1,9}[.)][ \t])*)\[(?=(?!\^)(?:[^\]\\]|\\[^]){1,300}\]:\s*<?(\S{1,200}))/gm, (whole, before: string, target: string) => (isOdd(target) ? `${before}\\[` : whole))
    .replace(/<(?=file:)/gi, '\\<')
  : text)

function withLinks(text: string, root: string): string {
  let [done, from] = ['', 0]
  for (const found of text.matchAll(LINK)) {
    const [whole, code, spaced, plain, title = ''] = found
    const target = spaced ?? plain
    const address = target === undefined || isWeb(target) ? undefined : addressOf(target, root)
    done += muted(text.slice(from, found.index))
    // Code that goes on over lines may be none to the app, where a new point or heading begins in it.
    if (code !== undefined) done += whole.includes('\n') ? muted(whole) : whole
    else if (target === undefined || isWeb(target)) done += whole
    else if (address === undefined) done += `\\] (${asCode(target)})`
    else done += `](${address.address}${title})${address.outside === undefined ? '' : ` (${asCode(address.outside)})`}`
    from = found.index + whole.length
  }
  return done + muted(text.slice(from))
}

// A change as Claude writes it in a reply, read into the shape the edit card draws.
import type { Change, Hunk } from '../types'

/**
 * The lines that name a file, by number. Such a pair looks just like a line taken out that began with two dashes and
 * one put in that began with two pluses, so what stands around it decides: the lines a place still has to come, a new
 * place right after it, or nothing changed so far. Two names with an `a/` and a `b/` before them leave no doubt.
 */
const NAMES = /^--- (?:"?a\/|\/dev\/null\b).*\n\+\+\+ (?:"?b\/|\/dev\/null\b)/

export function namingLines(lines: readonly string[]): Set<number> {
  const found = new Set<number>()
  let [before, after, hasBegun] = [0, 0, false]
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at]!
    const place = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(line)
    if (place) [before, after, hasBegun] = [Number(place[1] ?? 1), Number(place[2] ?? 1), true]
    else if (/^@@/.test(line)) [before, after, hasBegun] = [0, 0, true]
    else if (/^(?:diff --git |index [0-9a-f]+\.\.)/.test(line)) [before, after, hasBegun] = [0, 0, false]
    else if (line.startsWith('--- ') && lines[at + 1]?.startsWith('+++ ') && (NAMES.test(`${line}\n${lines[at + 1]}`) || (!(before > 0 && after > 0) && (!hasBegun || lines[at + 2]?.startsWith('@@'))))) {
      found.add(at).add(at + 1)
      at += 1
      ;[before, after, hasBegun] = [0, 0, false]
    } else if (!line.startsWith('\\')) {
      if (!line.startsWith('+')) before -= 1
      if (!line.startsWith('-')) after -= 1
      if (/^[+-]/.test(line)) hasBegun = true
    }
  }
  return found
}

/** A change made on Windows has other line ends, which are no part of its lines. */
const linesOf = (source: string) => source.split(/\r?\n/)

/** Only what a change puts in. */
export function addedIn(source: string): string {
  const lines = linesOf(source)
  const naming = namingLines(lines)
  return lines.filter((line, at) => line.startsWith('+') && !naming.has(at)).map(line => line.slice(1)).join('\n')
}

const nameOn = (line: string) => line.slice(4).replace(/\t.*$/, '').trim().replace(/^"(.*)"$/, '$1').replace(/^[ab]\//, '')

/** The name on the line that begins a file, where both halves of it agree; else the second, as far as it can be told. */
const nameIn = (line: string) => /^diff --git a\/(.+) b\/\1$/.exec(line)?.[1] ?? / "?b\/(.+?)"?$/.exec(line)?.[1] ?? ''

type File = { name: string; note: string; hunks: Hunk[] }

/** Null when the text isn't a change: no line comes or goes. */
export function changeIn(source: string): Change | null {
  const files: File[] = []
  const start = () => files[files.push({ name: '', note: '', hunks: [] }) - 1]!
  let file: File | undefined
  let open: Hunk | undefined
  let hasPlace = false
  /** A line above has begun this file, and its two names are still to come. */
  let isBegun = false
  let old = ''
  const place = (oldStart: number, newStart: number, words: string) => {
    file ??= start()
    open = { oldStart, newStart, lines: [], ...(words === '' ? {} : { head: words }) }
    file.hunks.push(open)
  }
  const lines = linesOf(source)
  const naming = namingLines(lines)
  // Words before the first file, such as a mail's, and its last lines, which tell with what it was made.
  let isAround = lines.some(line => line.startsWith('diff --git '))
  for (const [at, line] of lines.entries()) {
    if (/^-- ?$/.test(line) && /^\d+\.\d/.test(lines[at + 1] ?? '')) isAround = true
    else if (/^(?:@@|diff --git )/.test(line) || naming.has(at)) isAround = false
    const found = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(line)
    if (found) {
      isBegun = false
      place(Number(found[1]), Number(found[2]), found[3]!.trim())
      hasPlace = true
    } else if (/^@@/.test(line)) {
      place(0, 0, line.replace(/^@@+|@@+$/g, '').trim())
      hasPlace = true
    } else if (line.startsWith('diff --git ')) {
      file = start()
      file.name = nameIn(line)
      open = undefined
      hasPlace = false
      isBegun = true
    } else if (naming.has(at) && line.startsWith('-')) {
      // A file named here for the first time, unless a line above has just begun it.
      if (!isBegun) file = start()
      isBegun = false
      open = undefined
      old = nameOn(line)
    } else if (naming.has(at)) {
      const name = nameOn(line)
      file!.name = name === '/dev/null' ? old : name
      if (name === '/dev/null') file!.note = 'deleted'
      else if (old === '/dev/null') file!.note = 'new'
    } else if (file && !hasPlace && file.hunks.length === 0 && /^(index [0-9a-f]+\.\.|(new|deleted) file mode|(old|new) mode \d|(dis)?similarity |rename |copy )/.test(line)) {
      if (/^new file mode/.test(line)) file.note = 'new'
      if (/^deleted file mode/.test(line)) file.note = 'deleted'
      if (/^new mode/.test(line) && file.note === '') file.note = 'other rights'
      if (/^rename from /.test(line)) file.note = `was ${line.slice(12)}`
      if (/^rename to /.test(line)) file.name = line.slice(10)
    } else if (/^\\ No newline/.test(line) || (/^index [0-9a-f]+\.\./.test(line) && !open)) continue
    else {
      // With no place given, no line numbers are made up.
      if (!open) place(0, 0, '')
      const isMarked = line !== '' && '+- '.includes(line[0]!)
      open!.lines.push(isMarked && !isAround ? line : ` ${line}`)
    }
  }
  const named = files.filter(one => one.name !== '')
  const isChange = (hunk: Hunk) => hunk.lines.some(line => /^[+-]/.test(line))
  // Words before the first name, such as who made the change, are no file.
  const count = files.filter(one => one.name !== '' || one.hunks.some(isChange)).length
  const isSeveral = count > 1 && named.length > 0
  const hunks = files.flatMap(({ name, note, hunks: all }) => {
    const told = isSeveral ? [name, note] : note === 'new' ? [] : [note]
    const full = all.filter(hunk => hunk.lines.length > 0)
    // A file with nothing but a new name is said as well.
    const shown: Hunk[] = full.length === 0 && isSeveral && name !== '' ? [{ oldStart: 0, newStart: 0, lines: [] }] : full
    return shown.map(({ head = '', ...hunk }, at) => {
      const words = [...(at === 0 ? told : []), head].filter(one => one !== '').join(' · ')
      return words === '' ? hunk : { ...hunk, head: words }
    })
  })
  const all = hunks.flatMap(hunk => hunk.lines)
  const [added, removed] = ['+', '-'].map(mark => all.filter(line => line.startsWith(mark)).length) as [number, number]
  if (added + removed === 0) return null
  return { path: isSeveral ? `${count} files` : named[0]?.name ?? 'Change', isNew: !isSeveral && named[0]?.note === 'new', added, removed, hunks }
}

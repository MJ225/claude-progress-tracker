// Draws a packet: rows of bits, each field a tile as wide as its bits, with its name and the bits it takes.
import type { Hex } from '../color'
import { cut, inkFor, n, part, path, plainNumber, plural, stack, wash, wide, words, wrap } from './pen'
import type { Drawn, Pen } from './pen'
import { plain } from './source'
import type { Script } from './source'

type Field = { name: string; from: number; to: number }
/** What a field takes of one row, or of several whole rows on end. */
type Piece = { field: number; from: number; to: number; row: number; rows: number; at: number; of: number }
type Face = { isUp: boolean; lines: string[]; bits: string; need: number }

// A name of one word and its bits need some 80 px, so a row of 640 px holds eight fields, and six such rows are seen at once.
const MOST_FIELDS = 48
/** One line of small words, read upward, needs this much width. */
const NARROWEST = 10.5
const LONGEST_UP = 120
const ROW = 46

/** What the settings say of `name`: the last word on it counts. */
function setting(settings: string, name: string): string | undefined {
  const clean = settings.replace(/(^|\s)#.*$/gm, '$1')
  return [...clean.matchAll(new RegExp(`(?<![\\w-])["']?${name}["']?[ \\t]*:[ \\t]*["']?([^\\s"',}]+)`, 'g'))].at(-1)?.[1]
}

function read(script: Script): Field[] | null {
  const fields: Field[] = []
  let next = 0
  for (const line of [script.head, ...script.lines]) {
    if (line.trim() === '') continue
    const [, plus, start, end, twice, once] = /^\s*(?:\+\s*(\d{1,7})|(\d{1,7})(?:\s*-\s*(\d{1,7}))?)\s*:\s*(?:"([^"]*)"|'([^']*)')\s*$/.exec(line) ?? []
    const name = plain(twice ?? once ?? '')
    if (name === '') return null
    const from = plus === undefined ? Number(start) : next
    const to = plus === undefined ? Number(end ?? start) : next + Number(plus) - 1
    // A gap, an overlap or a field that runs backward.
    if (from !== next || to < from) return null
    fields.push({ name, from, to })
    next = to + 1
  }
  return fields.length > 0 && fields.length <= MOST_FIELDS ? fields : null
}

/** The fields cut where a row ends. Whole rows of one field stay together. */
function piecesOf(fields: readonly Field[], perRow: number): Piece[] {
  return fields.flatMap(({ from, to }, field) => {
    const pieces: Piece[] = []
    let start = from
    while (start <= to) {
      const row = Math.floor(start / perRow)
      const whole = start % perRow === 0 ? Math.floor((to - start + 1) / perRow) : 0
      const end = whole > 0 ? start + whole * perRow - 1 : Math.min(to, (row + 1) * perRow - 1)
      pieces.push({ field, from: start, to: end, row, rows: Math.max(1, whole), at: pieces.length, of: 0 })
      start = end + 1
    }
    return pieces.map(piece => ({ ...piece, of: pieces.length }))
  })
}

export function drawPacket(pen: Pen, script: Script): Drawn {
  const fields = read(script)
  const perRow = Number(setting(script.settings, 'bitsPerRow') ?? 32)
  const order = setting(script.settings, 'bitOrder') ?? 'ascending'
  if (!fields || !Number.isInteger(perRow) || perRow < 1 || perRow > 1024 || !/^(a|de)scending$/.test(order)) return null
  const isDown = order === 'descending'
  const { paint } = pen
  const bit = Math.max(pen.room / perRow, Math.min((pen.room * 1.25) / perRow, NARROWEST + 2))
  const gap = bit < 16 ? 2 : 3
  const width = bit * perRow
  const pieces = piecesOf(fields, perRow)
  if (pieces.length > MOST_FIELDS * 2) return null
  const widthOf = (piece: Piece) => (piece.rows > 1 ? width : (piece.to - piece.from + 1) * bit) - gap
  if (pieces.some(piece => widthOf(piece) < NARROWEST)) return null

  /** The bits in the order in which they stand. */
  const span = (from: number, to: number) => (from === to ? String(from) : isDown ? `${to}–${from}` : `${from}–${to}`)
  const longBits = (piece: Piece) => {
    const { from, to } = fields[piece.field]!
    const count = plural(piece.to - piece.from + 1, 'bit').replace(/^\d+/, digits => plainNumber(Number(digits)))
    const more = piece.of > 1 ? `part ${piece.at + 1} of ${piece.of}, ${plainNumber(to - from + 1)} bits in all` : count
    return [`${span(piece.from, piece.to)} · ${more}${piece.rows > 3 ? ` · ${plainNumber(piece.rows)} rows` : ''}`, `${span(piece.from, piece.to)} · ${piece.of > 1 ? `part ${piece.at + 1} of ${piece.of}` : count}`, span(piece.from, piece.to)]
  }

  const faceOf = (piece: Piece): Face => {
    const room = widthOf(piece) - (bit < 16 ? 4 : 8)
    const { name } = fields[piece.field]!
    const bits = longBits(piece).find(text => wide(text, 10.5) <= room)
    // Every word has to fit as it is, or the name is written upward.
    const lines = name.split('\n').flatMap(line => line.split(/\s+/)).every(word => wide(word, 12, true) <= room || /[\u2e80-\u9fff]/.test(word)) ? wrap(name, room, 12, 4, true) : []
    if (bits !== undefined && lines.length > 0 && lines.length <= 3 && !lines.at(-1)!.endsWith('…')) return { isUp: false, lines, bits, need: Math.max(ROW, lines.length * 15.6 + 30) }
    const least = longBits(piece).at(-1)!
    const most = Math.max(1, Math.min(3, Math.floor((widthOf(piece) - 1) / 14)))
    const flat = name.replace(/\s*\n\s*/g, ' ')
    const up = most === 1 ? [cut(flat, LONGEST_UP, 11, true)] : wrap(flat, LONGEST_UP * 0.7, 11, most, true)
    return { isUp: true, lines: up, bits: least, need: Math.max(...up.map(line => wide(line, 11, true))) + 10 + wide(least, 10.5) + 14 }
  }
  const faces = pieces.map(faceOf)
  // Small numbers may stand upright, but then all of them do.
  const isUpright = pieces.every((piece, at) => !faces[at]!.isUp || wide(faces[at]!.bits, 10.5) <= widthOf(piece) - 1)

  const tall = new Map<number, number>()
  pieces.forEach((piece, at) => {
    const face = faces[at]!
    const need = face.isUp && isUpright ? face.need - wide(face.bits, 10.5) + 11 : face.need
    // Many whole rows are drawn as three; the words say how many they are.
    tall.set(piece.row, Math.max(tall.get(piece.row) ?? 0, need, Math.min(3, piece.rows) * (ROW + gap) - gap))
  })
  const tops = new Map<number, number>()
  let height = 0
  for (const [row, high] of tall) {
    tops.set(row, height)
    height += high + gap
  }
  height -= gap
  if (height > 2000) return null

  const body = pieces.map((piece, at) => {
    const { isUp, lines, bits } = faces[at]!
    const own = widthOf(piece)
    const across = (piece.from % perRow) * bit
    const left = isDown && piece.rows === 1 ? width - across - own - gap / 2 : across + gap / 2
    const [top, high] = [tops.get(piece.row)!, tall.get(piece.row)!]
    const color = pen.color(piece.field)
    const ground: Hex = wash(paint, color, 0.17)
    // Where a field goes on in the next row, its tile has no corners on that side.
    const [isFirst, isLast] = [piece.at === 0, piece.at === piece.of - 1]
    const round = Math.min(6, own / 4)
    const [before, after] = [isFirst ? round : 0, isLast ? round : 0]
    const [near, far] = isDown ? [after, before] : [before, after]
    const tile = `M${n(left + near)} ${n(top)}H${n(left + own - far)}q${far} 0 ${far} ${far}V${n(top + high - far)}q0 ${far} ${-far} ${far}H${n(left + near)}q${-near} 0 ${-near} ${-near}V${n(top + near)}q0 ${-near} ${near} ${-near}Z`
    const [middle, ink, small] = [left + own / 2, inkFor(paint.text, ground), inkFor(paint.quiet, ground)]
    const upward = (x: number, y: number) => ` transform="translate(${n(x)} ${n(y)}) rotate(-90)"`
    const written = isUp
      ? lines.map((line, row) => words(0, 0, line, { size: 11, color: ink, bold: true, more: upward(middle + (row - (lines.length - 1) / 2) * 13.5, top + high - 7) })).join('')
        + (isUpright ? words(middle, top + 12, bits, { size: 10.5, color: small, at: 'middle' }) : words(0, 0, bits, { size: 10.5, color: small, at: 'end', more: upward(middle, top + 7) }))
      : stack(middle, top + high / 2 - 8, lines, { color: ink, bold: true, at: 'middle' }) + words(middle, top + high / 2 + lines.length * 7.8 + 1, bits, { size: 10.5, color: small, at: 'middle' })
    return part(at, pieces.length, path(tile, `fill="${ground}"`) + written)
  }).join('')

  const bits = fields.at(-1)!.to + 1
  const told = fields.map(({ name, from, to }) => `${name.replace(/\n/g, ' ')}, ${from === to ? `bit ${from}` : `bits ${from} to ${to}, ${to - from + 1} bits`}`).join('; ')
  return { body, width, height, count: plural(fields.length, 'field'), say: `${plural(bits, 'bit')}, ${perRow} in a row${isDown ? ', the highest on the left' : ''}. ${told}.` }
}

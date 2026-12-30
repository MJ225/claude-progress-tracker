// Draws a journey: over each step five blocks, as many of them filled as its score, with the low points set on a red ground.
import type { Hex } from '../color'
import { box, dot, inkFor, n, part, path, plural, stack, wash, wide, words, wrap } from './pen'
import type { Drawn, Pen } from './pen'
import { plain } from './source'
import type { Script } from './source'

type Step = { name: string; score: number; actors: string[] }
type Stretch = { name: string; steps: Step[] }

// At 420 px thirty steps already fill six rows; the ups and downs of more can't be taken in at a glance.
const [MOST_STEPS, TALLEST] = [30, 1600]

const POINT = 9
const SLIT = 5
const GAP = 12
const NARROWEST = 76
/** A block, the space above the next, and the room over them for the score in figures. */
const BLOCK = { width: 36, height: 9, apart: 3, over: 27 }
const PLOT = BLOCK.over + 5 * (BLOCK.height + BLOCK.apart) + 8

/** No picture of longer texts reads well, and laying them out would take time. */
const isHuge = ({ lines }: Script) => lines.length > 200 || lines.some(line => line.length > 1000) || lines.reduce((sum, line) => sum + line.length, 0) > 8000

function read(script: Script): Stretch[] | null {
  const stretches: Stretch[] = []
  for (const raw of script.lines) {
    const line = raw.trim()
    const named = /^section(?:\s+(.*))?$/i.exec(line)
    if (named) {
      const name = plain(named[1] ?? '')
      // `Section chosen: 1: Me` is a step, not a heading.
      if (name === '' || name.startsWith(':') || /:\s*[\d.]+\s*(?::.*)?$/.test(line)) return null
      stretches.push({ name, steps: [] })
      continue
    }
    // From the right, as a step's name may hold a colon: the score comes last, or before the people.
    const texts = line.split(':').map(text => text.trim())
    const isScore = (text: string | undefined) => text !== undefined && /^\d(?:\.\d)?$/.test(text)
    const at = texts.length > 2 && isScore(texts.at(-2)) ? texts.length - 2 : texts.length - 1
    // In `Weekly 1:1: 4` or `Meet at 9:3` no one can tell the score from a ratio or a time.
    if ((at < texts.length - 1 && isScore(texts.at(-1))) || /\d:\d(?:\.\d)?$/.test(line.split(':').slice(0, at + 1).join(':'))) return null
    const score = isScore(texts[at]) ? Number(texts[at]) : 0
    const name = plain(line.split(':').slice(0, at).join(':'))
    if (score < 1 || score > 5 || name === '') return null
    const actors = (texts[at + 1] ?? '').split(',').map(actor => plain(actor).replace(/\s*\n\s*/g, ' ')).filter(actor => actor !== '')
    if (stretches.length === 0) stretches.push({ name: '', steps: [] })
    stretches.at(-1)!.steps.push({ name, score, actors: [...new Set(actors)] })
  }
  return stretches.length === 0 || stretches.some(stretch => stretch.steps.length === 0) ? null : stretches
}

type Lines = { lines: string[]; loss: number }
const NONE: Lines = { lines: [], loss: 0 }

/** `text` in lines; a word wider than `room` goes on in the next line. `loss` says how much the words suffer by it. */
function lay(text: string, room: number, size: number, most: number, isBold = false): Lines {
  let loss = 0
  const broken = (word: string) => {
    if (wide(word, size, isBold) <= room) return word
    loss += 1
    const pieces = ['']
    for (const letter of word.match(/\P{M}\p{M}*|\p{M}+/gu) ?? []) {
      const now = pieces.at(-1)!
      if (wide(now + letter, size, isBold) > room) {
        // Better after a sign such as - or / than in the middle of a name.
        const [, before = now, after = ''] = /^(.{4,}[-/_.,:;=&?])(.*)$/.exec(now) ?? []
        pieces.splice(-1, 1, before, after)
      }
      pieces[pieces.length - 1] += letter
    }
    return pieces.join('\n')
  }
  // Chinese and Japanese break by themselves, but not a Latin word that stands among them.
  const whole = text.replace(/[^\s\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]+/g, broken)
  const lines = wrap(whole, room, size, most, isBold)
  return { lines, loss: loss + (lines.join('').replace(/\s/g, '') === whole.replace(/\s/g, '') ? 0 : 8) }
}

const tall = (lines: readonly string[], size: number) => lines.length * size * 1.3

const person = (x: number, y: number, color: string) =>
  dot(x + 4, y - 2.4, 2.1, `fill="${color}"`) + path(`M${n(x + 0.4)} ${n(y + 4.4)}a3.6 3.6 0 0 1 7.2 0Z`, `fill="${color}"`)

const isLow = (step: Step) => step.score <= 2

type Spot = { step: Step; name: Lines; actors: Lines; x: number; row: number }
type Row = { y: number; height: number }
type Picture = { body: string; width: number; height: number; loss: number; rows: number }

const columnsOf = ({ steps }: Stretch, most: number) => Math.ceil(steps.length / Math.ceil(steps.length / most))

/** The way with `most` steps beside each other; it goes on in the next row, as words on a page do. */
function walk(pen: Pen, stretches: readonly Stretch[], most: number, hasActors: boolean, widest = 170): Picture {
  const { paint, room } = pen
  const shelves: Stretch[][] = []
  let free = 0
  for (const stretch of stretches) {
    const needs = Math.min(most, stretch.steps.length)
    if (needs > free) {
      shelves.push([])
      free = most
    }
    shelves.at(-1)!.push(stretch)
    free -= needs
  }
  const count = stretches.reduce((sum, stretch) => sum + stretch.steps.length, 0)
  const ground = wash(paint, paint.accent, 0.07)
  const head = wash(paint, paint.accent, 0.2)
  const red = wash(paint, paint.error, 0.13)
  const spots: Spot[] = []
  const rows: Row[] = []
  let [grounds, y, loss, width, isFirst] = ['', 0, 0, 0, true]
  for (const shelf of shelves) {
    const slots = shelf.reduce((sum, stretch) => sum + columnsOf(stretch, most), 0)
    const slot = Math.min(shelves.length === 1 ? widest : room, (room - (POINT - SLIT) - SLIT * shelf.length) / slots)
    const names = shelf.map(stretch => (stretch.name === '' ? NONE : lay(stretch.name, slot * columnsOf(stretch, most) - POINT - 16, 12, 3, true)))
    const ribbon = names.every(name => name.lines.length === 0) ? 0 : Math.max(...names.map(name => tall(name.lines, 12))) + 14
    const deep = Math.max(...shelf.map(stretch => Math.ceil(stretch.steps.length / columnsOf(stretch, most))))
    const top = y + (ribbon === 0 ? 0 : ribbon + 4)
    const from = rows.length
    // First how high each row is, then where all stands.
    const laid = shelf.map(stretch => stretch.steps.map(step => ({ step, name: lay(step.name, slot - 10, 12, 8, isLow(step)), actors: hasActors && step.actors.length > 0 ? lay(step.actors.join(', '), slot - 24, 10.5, 8) : NONE })))
    let under = top
    for (let row = 0; row < deep; row += 1) {
      const here = laid.flatMap((steps, at) => steps.slice(row * columnsOf(shelf[at]!, most), (row + 1) * columnsOf(shelf[at]!, most)))
      const height = PLOT + Math.max(...here.map(({ name, actors }) => tall(name.lines, 12) + (actors.lines.length === 0 ? 0 : tall(actors.lines, 10.5) + 5))) + 9
      rows.push({ y: under, height })
      under += height
    }
    let x = 0
    shelf.forEach((stretch, at) => {
      const columns = columnsOf(stretch, most)
      const size = slot * columns
      const name = names[at]!
      grounds += part(spots.length, count, box(x, top, size, under - top, 8, `fill="${ground}"`)
        + (name.lines.length === 0 ? '' : path(`M${n(x + 1)} ${n(y + 1)}H${n(x + size - 1)}L${n(x + size + POINT - 1)} ${n(y + ribbon / 2)}L${n(x + size - 1)} ${n(y + ribbon - 1)}H${n(x + 1)}${isFirst ? '' : `L${n(x + POINT + 1)} ${n(y + ribbon / 2)}`}Z`, `fill="${head}" stroke="${head}" stroke-width="2" stroke-linejoin="round"`)
          + stack(x + (isFirst ? 9 : POINT + 8), y + ribbon / 2, name.lines, { color: inkFor(paint.text, head), bold: true })))
      isFirst = false
      loss += name.loss * 2
      laid[at]!.forEach((one, place) => {
        const row = from + Math.floor(place / columns)
        const left = x + (place % columns) * slot
        loss += one.name.loss + one.actors.loss
        if (isLow(one.step)) grounds += part(spots.length, count, box(left + 2, rows[row]!.y + 2, slot - 4, rows[row]!.height - 4, 7, `fill="${red}"`))
        spots.push({ ...one, x: left + slot / 2, row })
      })
      x += size + SLIT
    })
    width = Math.max(width, x - SLIT + (ribbon === 0 ? 0 : POINT))
    y = under + GAP
  }
  const steps = spots.map(({ step, name, actors, x, row }, place) => {
    const color: Hex = isLow(step) ? paint.error : step.score < 4 ? paint.warning : paint.good
    const under = isLow(step) ? red : ground
    const quiet = inkFor(paint.quiet, under)
    const foot = rows[row]!.y + PLOT
    const left = x - (Math.max(0, ...actors.lines.map(one => wide(one, 10.5))) + 12) / 2
    const track = wash(paint, color, 0.24)
    // From the bottom up; of a score such as 3.5 the fourth block is filled halfway.
    const blocks = [0, 1, 2, 3, 4].map(at => {
      const [y, full] = [rows[row]!.y + BLOCK.over + (4 - at) * (BLOCK.height + BLOCK.apart), Math.min(1, Math.max(0, step.score - at))]
      const block = (width: number, fill: string) => box(x - BLOCK.width / 2, y, width, BLOCK.height, 2.5, `fill="${fill}"`)
      return (full < 1 ? block(BLOCK.width, track) : '') + (full > 0 ? block(BLOCK.width * full, color) : '')
    }).join('')
    return part(place, count, blocks + words(x, rows[row]!.y + 15, String(step.score), { size: 15, color: inkFor(color, under), bold: true, at: 'middle' })
      + stack(x, foot + tall(name.lines, 12) / 2, name.lines, { color: isLow(step) ? inkFor(paint.error, under) : inkFor(paint.text, under), bold: isLow(step), at: 'middle' })
      + (actors.lines.length === 0 ? '' : person(left, foot + tall(name.lines, 12) + 12, quiet) + stack(left + 12, foot + tall(name.lines, 12) + 5 + tall(actors.lines, 10.5) / 2, actors.lines, { size: 10.5, color: quiet })))
  }).join('')
  return { body: grounds + steps, width, height: y - GAP, loss, rows: rows.length }
}

const flat = (text: string) => text.replace(/\s*\n\s*/g, ' ')

export function drawJourney(pen: Pen, script: Script): Drawn {
  if (script.head.trim() !== '' || pen.room < 260 || isHuge(script)) return null
  const stretches = read(script)
  if (!stretches) return null
  const steps = stretches.flatMap(stretch => stretch.steps)
  if (steps.length > MOST_STEPS) return null
  // People who are there all the way are named once.
  const whole = steps[0]!.actors
  const isSame = steps.length > 1 && whole.length > 0 && steps.every(step => step.actors.length === whole.length && whole.every(actor => step.actors.includes(actor)))
  const tries = Array.from({ length: Math.max(1, Math.min(steps.length, 9, Math.floor((pen.room - 10) / NARROWEST))) }, (_, at) => walk(pen, stretches, at + 1, !isSame))
  const cost = (one: Picture) => one.height + one.rows * 40 + one.loss * 60
  const small = tries.reduce((found, one) => (cost(one) <= cost(found) ? one : found))
  // Few steps stay close together, unless their words need the room.
  const best = small.loss === 0 ? small : tries.slice(0, Math.ceil(pen.room / 170)).map((_, at) => walk(pen, stretches, at + 1, !isSame, pen.room)).reduce((found, one) => (cost(one) < cost(found) ? one : found), small)
  let { body, height } = best
  if (isSame) {
    const { lines } = lay(`${whole.join(', ')} · every step`, best.width - 16, 11, 3)
    const quiet = inkFor(pen.paint.quiet, pen.paint.card)
    body += part(1, 1, person(2, height + 15, quiet) + stack(15, height + 8 + tall(lines, 11) / 2, lines, { size: 11, color: quiet }))
    height += 10 + tall(lines, 11)
  }
  if (height > TALLEST) return null
  const say = stretches.map(stretch => `${stretch.name === '' ? '' : `${flat(stretch.name)}. `}${stretch.steps.map(step => `${flat(step.name)}, ${step.score} of 5${step.actors.length === 0 ? '' : `, ${step.actors.join(', ')}`}`).join('; ')}`).join('. ')
  return { body, width: best.width, height, count: plural(steps.length, 'step'), say: `${plural(steps.length, 'step')}, scored by how they felt; 5 is best. ${say}.` }
}

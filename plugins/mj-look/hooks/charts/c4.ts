// C4 charts: people, systems and their parts as cards, each headed by the place it belongs to, joined by arrows.
import type { Hex } from '../color'
import { box, dot, inkFor, n, outline, part, path, plural, stack, wash, wide, words, wrap } from './pen'
import type { Drawn, Pen } from './pen'
import { laidOut, SMALLEST } from './flow'
import type { Arrow, Step } from './flow'
import { plain, split } from './source'
import type { Script } from './source'

type Sort = 'person' | 'system' | 'container' | 'component' | 'node' | 'boundary'
type Form = '' | 'database' | 'queue'
type Place = { id: string; name: string; sort: string; type: string; about: string; within: Place | null; isEmpty: boolean; at: number }
type Element = { id: string; name: string; sort: Sort; form: Form; isOutside: boolean; made: string; about: string; place: Place | null }
type Relation = { from: string; to: string; text: string; made: string; about: string; mark: string; isBoth: boolean }
type Model = { elements: Element[]; places: Place[]; relations: Relation[] }

// Four cards of 140 stand side by side at 640. With more than this many cards or arrows nobody follows a line any more.
const MOST_ELEMENTS = 24
const MOST_RELATIONS = 36
const MOST_HEIGHT = 2000

const LOOKS = ['sprite', 'tags', 'link']
const [NAMED, MADE, NODE] = [['alias', 'label', 'descr', ...LOOKS], ['alias', 'label', 'techn', 'descr', ...LOOKS], ['alias', 'label', 'type', 'descr', ...LOOKS]]
const RELATION = ['from', 'to', 'label', 'techn', 'descr', ...LOOKS]

/** What stands between the brackets of a call, by name. Null where the docs know no such argument. */
function given(text: string, order: readonly string[]): Record<string, string> | null {
  const found: Record<string, string> = {}
  let isNamed = false
  for (const [at, piece] of split(text, ',').entries()) {
    const [, name, value] = /^\s*\$(\w+)\s*=([\s\S]*)$/.exec(piece) ?? []
    if (name === undefined && (isNamed || /^\s*\$\w+\s*$/.test(piece))) return null
    if (name !== undefined) isNamed = true
    const key = name ?? order[at]
    if (key === undefined || !order.includes(key) || key in found) return null
    found[key] = plain(value ?? piece)
  }
  return found
}

/** Where the bracket closes that is open at `from`, leaving out what stands in quotes. */
function closing(text: string, from: number): number {
  let [depth, isQuoted] = [0, false]
  for (let at = from; at < text.length; at += 1) {
    const letter = text[at]!
    if (letter === '"') isQuoted = !isQuoted
    else if (isQuoted) continue
    else if (letter === '(') depth += 1
    else if (letter === ')' && --depth === 0) return at
  }
  return -1
}

function modelOf({ head, lines, kind }: Script): Model | null {
  const text = `${head}\n${lines.join('\n')}`
  const elements: Element[] = []
  const places: Place[] = []
  const relations: Relation[] = []
  let place: Place | null = null
  let at = 0
  for (;;) {
    at += /^\s*/.exec(text.slice(at))![0].length
    if (at >= text.length) break
    if (text[at] === '}') {
      if (!place) return null
      place = place.within
      at += 1
      continue
    }
    const [, call] = /^(\w+)[ \t]*\(/.exec(text.slice(at)) ?? []
    if (call === undefined) return null
    const start = text.indexOf('(', at)
    const end = closing(text, start)
    if (end === -1) return null
    const inside = text.slice(start + 1, end)
    at = end + 1
    const [opening] = /^\s*\{/.exec(text.slice(at)) ?? []

    const [, sort, form = '', outside] = /^(Person|System|Container|Component)(Db|Queue)?(_Ext)?$/.exec(call) ?? []
    const bounds = /^(?:(Enterprise|System|Container)_)?Boundary$/.exec(call)
    const isNode = /^(?:Deployment_Node|Node|Node_L|Node_R)$/.test(call)
    if (bounds || isNode) {
      const own = given(inside, isNode ? NODE : bounds![1] ? ['alias', 'label', 'tags', 'link'] : ['alias', 'label', 'type', 'tags', 'link'])
      if (!own?.alias || !own.label) return null
      if (place) place.isEmpty = false
      const next: Place = { id: own.alias, name: own.label, sort: isNode ? 'node' : (bounds![1] ?? '').toLowerCase(), type: own.type ?? '', about: own.descr ?? '', within: place, isEmpty: true, at: places.length }
      places.push(next)
      if (opening) {
        at += opening.length
        place = next
      }
      continue
    }
    if (opening) return null
    if (sort !== undefined) {
      if (sort === 'Person' && form !== '') return null
      const own = given(inside, sort === 'Person' || sort === 'System' ? NAMED : MADE)
      if (!own?.alias || !own.label) return null
      if (place) place.isEmpty = false
      elements.push({ id: own.alias, name: own.label, sort: sort.toLowerCase() as Sort, form: form === 'Db' ? 'database' : form === 'Queue' ? 'queue' : '', isOutside: outside !== undefined, made: own.techn ?? '', about: own.descr ?? '', place })
      continue
    }
    // The words for up, down, left and right say where a card would stand. The arrow still goes from the first to the second.
    // For back, the examples in the docs disagree on which end the arrow points to, so such a chart stays code.
    if (/^(?:BiRel|RelIndex|Rel(?:_(?:U|Up|D|Down|L|Left|R|Right))?)$/.test(call)) {
      const own = given(inside, call === 'RelIndex' ? ['index', 'from', 'to', 'label', 'techn', 'descr', ...LOOKS] : RELATION)
      // Without a name for it, the fifth place of RelIndex holds tags, not a technology.
      if (!own?.from || !own.to || (call === 'RelIndex' && (!own.index || split(inside, ',').filter(piece => !/^\s*\$/.test(piece)).length > 4))) return null
      relations.push({ from: own.from, to: own.to, text: own.label ?? '', made: own.techn ?? '', about: own.descr ?? '', mark: '', isBoth: call === 'BiRel' })
      continue
    }
    // How things look or where they stand, which the skin decides.
    if (!/^(?:Lay_(?:U|Up|D|Down|L|Left|R|Right)|AddElementTag|AddRelTag|[uU]pdate(?:ElementStyle|RelStyle|LayoutConfig))$/.test(call)) return null
  }
  if (place) return null
  // A place with nothing in it is a thing of its own, which arrows may lead to.
  for (const one of places) if (one.isEmpty) elements.push({ id: one.id, name: one.name, sort: one.sort === 'node' ? 'node' : 'boundary', form: '', isOutside: false, made: one.type, about: one.about, place: one.within })
  const known = new Set(elements.map(element => element.id))
  if (elements.length === 0 || elements.length > MOST_ELEMENTS || relations.length > MOST_RELATIONS) return null
  if (new Set([...elements.map(element => element.id), ...places.filter(one => !one.isEmpty).map(one => one.id)]).size !== elements.length + places.filter(one => !one.isEmpty).length) return null
  if (relations.some(one => !known.has(one.from) || !known.has(one.to))) return null
  // In a dynamic chart the order of the lines is the order of events, whatever number a line gives.
  if (kind === 'c4dynamic') relations.forEach((one, order) => (one.mark = String(order + 1)))
  return { elements, places: places.filter(one => !one.isEmpty), relations }
}

const pathOf = (place: Place | null): string[] => (place ? [...pathOf(place.within), place.name] : [])
const flat = (text: string) => text.replace(/\s*\n\s*/g, ' ')
const sortOf = ({ sort, form }: Element) => (form === '' ? sort : sort === 'system' ? `system ${form}` : sort === 'container' ? form : `component ${form}`)

/** A small sign for what a card is, in a square of 12 from `x`, its middle at `y`. */
function signOf({ sort, form }: Element, x: number, y: number, color: Hex): string {
  const line = outline(color, 1.4)
  if (form === 'database') return path(`M${n(x + 1)} ${n(y - 3.4)}a5 2 0 0 1 10 0V${n(y + 3.4)}a5 2 0 0 1 -10 0ZM${n(x + 1)} ${n(y - 3.4)}a5 2 0 0 0 10 0`, line)
  if (form === 'queue') return [0, 4.4, 8.8].map(by => box(x + by, y - 4.5, 3, 9, 1, `fill="${color}"`)).join('')
  if (sort === 'person') return dot(x + 6, y - 3, 2.9, `fill="${color}"`) + path(`M${n(x + 0.8)} ${n(y + 5.6)}a5.2 4.6 0 0 1 10.4 0Z`, `fill="${color}"`)
  if (sort === 'system') return box(x + 1, y - 5, 10, 10, 2.5, `fill="${color}"`)
  if (sort === 'container') return box(x + 0.7, y - 4.8, 10.6, 9.6, 2, line) + path(`M${n(x + 0.7)} ${n(y - 1.6)}h10.6`, line)
  if (sort === 'component') return [[1, -5], [6.6, -5], [1, 0.6], [6.6, 0.6]].map(([right, down]) => box(x + right!, y + down!, 4.4, 4.4, 1.2, `fill="${color}"`)).join('')
  return box(x + 0.7, y - 4.8, 10.6, 4, 1.2, line) + box(x + 0.7, y + 1, 10.6, 4, 1.2, line)
}

type Card = { width: number; height: number; draw: (x: number, y: number, width: number, height?: number) => string }

const EDGE = 11
const SMALL = 10.5

function cardOf(pen: Pen, element: Element, width: number, color: Hex): Card {
  const { paint } = pen
  const room = width - EDGE * 2
  const { place, isOutside, made, name, about } = element
  const kind = `${sortOf(element)}${isOutside ? ', outside' : ''}`
  const what = `${kind[0]!.toUpperCase()}${kind.slice(1)}`
  const both = made === '' ? what : `${what} · ${flat(made)}`
  const caption = wide(both, SMALL) <= room - 17 ? [both] : [...wrap(what, room - 17, SMALL, 2), ...(made === '' ? [] : wrap(flat(made), room - 17, SMALL, 3))]
  const title = wrap(name, room, 12, 4, true)
  const text = about === '' ? [] : wrap(about, room, SMALL, 8)
  const strip = place ? wrap(pathOf(place).map(flat).join(' › '), room, SMALL, 4) : []
  const head = strip.length === 0 ? 0 : strip.length * 13.65 + 7
  const height = head + 9 + caption.length * 13.65 + 4 + title.length * 15.6 + (text.length === 0 ? 0 : 3 + text.length * 13.65) + 9
  return {
    width, height,
    draw: (x, y, wideness, tallness = height) => {
      const [left, top] = [x - wideness / 2, y - tallness / 2]
      const ground = isOutside ? paint.card : wash(paint, color, 0.09)
      const band = wash(paint, color, 0.24)
      const look = `fill="none" stroke="${color}" stroke-width="1.3"${isOutside ? ' stroke-dasharray="4 3"' : ''}`
      let down = top + head + 9
      const lines = (list: readonly string[], size: number, ink: Hex, from = 0, isBold = false) => {
        const tall = list.length * size * 1.3
        const drawn = stack(left + EDGE + from, down + tall / 2, list, { size, color: ink, bold: isBold })
        down += tall
        return drawn
      }
      let body = box(left, top, wideness, tallness, 8, `fill="${ground}"`)
      if (place) body += path(`M${n(left)} ${n(top + head)}V${n(top + 8)}a8 8 0 0 1 8 -8H${n(left + wideness - 8)}a8 8 0 0 1 8 8V${n(top + head)}Z`, `fill="${band}"`) + stack(left + EDGE, top + head / 2, strip, { size: SMALL, color: inkFor(paint.text, band) })
      body += box(left, top, wideness, tallness, 8, look) + signOf(element, left + EDGE, down + 6.8, color)
      body += lines(caption, SMALL, inkFor(color, ground), 17)
      down += 4
      body += lines(title, 12, inkFor(paint.text, ground), 0, true)
      down += 3
      return body + lines(text, SMALL, inkFor(paint.quiet, ground))
    },
  }
}

/** Whether `laidOut` has room for all of these words beside an arrow: three lines of 130. */
const isFitting = (text: string) => {
  const lines = wrap(text, 130, 11, 9)
  return lines.length <= 3 && lines.join('').replace(/\s/g, '') === text.replace(/\s/g, '')
}
/** The words on an arrow, or null when they don't fit beside it whole. */
function spoken({ mark, text, made, about }: Relation): string | null {
  const label = [`${mark === '' ? '' : `${mark}. `}${flat(text)}`, made === '' ? '' : `[${flat(made)}]`, flat(about)].filter(line => line.trim() !== '').join('\n')
  return isFitting(label) ? label : null
}

/** Things joined by arrows, each lot by itself; then those that stand alone. */
function lotsOf({ elements, relations }: Model): Element[][] {
  const home = new Map(elements.map(element => [element.id, element.id]))
  for (const { from, to } of relations) {
    const [one, other] = [home.get(from)!, home.get(to)!]
    if (one !== other) for (const [id, lot] of home) if (lot === other) home.set(id, one)
  }
  return [...new Set(home.values())].map(lot => elements.filter(element => home.get(element.id) === lot)).sort((one, other) => Number(one.length === 1) - Number(other.length === 1))
}

type Sheet = { body: string; width: number; height: number }

type Lots = { drawn: Sheet[]; alone: Card[] }

/** Every lot drawn by itself, with cards of `width`. Null where the words of an arrow don't fit. */
function lotsDrawn(pen: Pen, model: Model, width: number, texts: readonly string[], colorOf: (element: Element) => Hex): Lots | null {
  const cards = new Map(model.elements.map(element => [element.id, cardOf(pen, element, width, colorOf(element))]))
  const isJoined = new Set(model.relations.flatMap(one => [one.from, one.to]))
  const drawn: Sheet[] = []
  const alone: Card[] = []
  for (const lot of lotsOf(model)) {
    if (!isJoined.has(lot[0]!.id)) {
      alone.push(cards.get(lot[0]!.id)!)
      continue
    }
    const steps: Step[] = lot.map(({ id }) => ({ id, text: '', shape: 'box' }))
    const arrows: Arrow[] = []
    model.relations.forEach((one, at) => {
      if (!lot.some(({ id }) => id === one.from)) return
      // What leads to itself for two reasons does so once, for both.
      const loop = one.from === one.to ? arrows.find(arrow => arrow.from === one.from && arrow.to === one.to) : undefined
      if (loop) loop.text += `\n${texts[at]!}`
      else arrows.push({ from: one.from, to: one.to, text: texts[at]!, line: 'solid', tip: '>', tail: one.isBoth && one.from !== one.to ? '<' : '' })
    })
    if (arrows.some(arrow => !isFitting(arrow.text))) return null
    drawn.push(laidOut(pen, { way: 'TD', steps, arrows }, width, id => cards.get(id)!))
  }
  return { drawn, alone }
}

/** Lots stand side by side while there is room, and what nothing leads to comes last, in rows. */
function sheetOf({ drawn, alone }: Lots, width: number, limit: number): Sheet {
  const gap = 24
  let [x, y, tall, right] = [0, 0, 0, 0]
  let body = ''
  for (const one of drawn) {
    if (x > 0 && x + one.width > limit) [x, y, tall] = [0, y + tall + gap, 0]
    body += `<g transform="translate(${n(x)} ${n(y)})">${one.body}</g>`
    right = Math.max(right, x + one.width)
    x += one.width + gap
    tall = Math.max(tall, one.height)
  }
  if (alone.length > 0) {
    if (drawn.length > 0) y += tall + gap
    const across = Math.max(1, Math.min(alone.length, Math.floor((Math.max(limit, right) - 2 + 14) / (width + 14))))
    for (let from = 0; from < alone.length; from += across) {
      const row = alone.slice(from, from + across)
      tall = Math.max(...row.map(card => card.height))
      row.forEach((card, at) => (body += part(from + at, alone.length, card.draw(1 + at * (width + 14) + width / 2, y + 1 + tall / 2, width, tall))))
      y += tall + 14
    }
    right = Math.max(right, across * (width + 14) - 12)
    return { body, width: right, height: y - 12 }
  }
  return { body, width: right, height: y + tall }
}

/** Rows under the picture: a mark, a name in bold, and what is said of it. */
function rowsUnder(pen: Pen, rows: readonly { sign: (y: number) => string; indent: number; name: string; text: string }[], width: number, top: number): Sheet {
  let y = top
  let body = ''
  rows.forEach(({ sign, indent, name, text }, at) => {
    const names = wrap(name, width - indent, 11, 6, true)
    const start = indent + wide(names.at(-1)!, 11, true) + 8
    // What is said follows on the same line where it fits there whole, else it goes below.
    const isBeside = text === '' || start + wide(text, 11) <= width
    const lines = text === '' || isBeside ? [] : wrap(text, width - indent, 11, 12)
    let inside = sign(y + 8)
    names.forEach((line, by) => (inside += words(indent, y + 8 + by * 15, line, { size: 11, color: pen.paint.text, bold: true })))
    y += names.length * 15
    if (text !== '' && isBeside) inside += words(start, y - 7, text, { size: 11, color: pen.paint.quiet })
    lines.forEach((line, by) => (inside += words(indent, y + 8 + by * 15, line, { size: 11, color: pen.paint.quiet })))
    y += lines.length * 15 + 5
    body += part(at, rows.length, inside)
  })
  return { body, width, height: y - 5 }
}

export function drawC4(pen: Pen, script: Script): Drawn {
  const model = modelOf(script)
  if (!model) return null
  const { elements, places, relations } = model
  const { paint, room } = pen
  // With places in the chart colour says where a thing is, else what it is.
  const direct = places.filter(place => elements.some(element => element.place === place))
  const colorAt = (place: Place) => pen.color(Math.max(0, direct.indexOf(place)))
  const colorOf = ({ place, sort }: Element): Hex => (place ? colorAt(place) : direct.length > 0 ? paint.rest : pen.color(['system', 'person', 'container', 'component', 'node', 'boundary'].indexOf(sort)))

  const twice = (list: readonly string[]) => new Set(list.filter((name, at) => list.indexOf(name) !== at))
  const [shared, still] = [twice(elements.map(one => one.name)), twice(elements.map(one => `${one.name}|${pathOf(one.place).join('|')}`))]
  const nameOf = (id: string) => {
    const element = elements.find(one => one.id === id)!
    const { name, place } = element
    if (!shared.has(name)) return flat(name)
    return `${flat(name)} (${still.has(`${name}|${pathOf(place).join('|')}`) || !place ? id : pathOf(place).map(flat).join(' › ')})`
  }

  const spokenAll = relations.map(spoken)
  // Letters, so that they aren't taken for an order; where there is one, its numbers do.
  const marks = relations.map((one, at) => (one.mark !== '' ? one.mark : at < 26 ? String.fromCharCode(97 + at) : `a${String.fromCharCode(97 + at - 26)}`))
  const isMarked = new Set(marks).size === marks.length && marks.every(mark => mark.length <= 6)
  const tries = [
    ...(spokenAll.every(text => text !== null) ? [{ texts: spokenAll as string[], isKeyed: false }] : []),
    ...(isMarked && relations.length > 0 ? [{ texts: marks, isKeyed: true }] : []),
  ]
  const known = new Map<string, Lots | null>()
  for (const { texts, isKeyed } of tries) for (const scale of [1, SMALLEST]) for (const width of [184, 160, 138]) {
    const [limit, key] = [room / scale, `${isKeyed} ${width}`]
    if (!known.has(key)) known.set(key, lotsDrawn(pen, model, width, texts, colorOf))
    const lots = known.get(key)
    const sheet = lots ? sheetOf(lots, width, limit) : null
    if (!sheet || sheet.width > limit) continue
    const full = Math.max(sheet.width, Math.min(room, 560))
    let { body, height } = sheet
    if (isKeyed) {
      const indent = Math.max(...marks.map(mark => wide(mark, 11, true))) + 12
      const list = rowsUnder(pen, relations.map((one, at) => ({
        indent, name: `${nameOf(one.from)} ${one.isBoth ? '↔' : '→'} ${nameOf(one.to)}`, text: [flat(one.text), one.made === '' ? '' : `[${flat(one.made)}]`, flat(one.about)].filter(text => text !== '').join(' '),
        sign: (y: number) => words(0, y, marks[at]!, { size: 11, color: inkFor(paint.accent, paint.card), bold: true }),
      })), full, height + 18)
      body += list.body
      height = list.height
    }
    // What was said of the places themselves, once for all cards in them.
    const isMixed = new Set(places.map(place => place.sort)).size > 1
    const told = places.filter(place => place.type !== '' || place.about !== '' || (isMixed && place.sort !== ''))
    if (told.length > 0) {
      const said = (place: Place) => [place.sort === 'node' || place.sort === '' ? '' : `${place.sort} boundary`, flat(place.type), flat(place.about)].filter(text => text !== '').join(', ')
      const rows = told.map(place => ({ place, name: told.some(other => other.name === place.name && said(other) !== said(place)) ? pathOf(place).map(flat).join(' › ') : flat(place.name), text: said(place) }))
        .filter((row, at, all) => all.findIndex(other => other.name === row.name && other.text === row.text) === at)
      const list = rowsUnder(pen, rows.map(({ place, name, text }) => ({
        indent: 18, name, text,
        sign: (y: number) => (direct.includes(place) && rows.filter(row => row.name === name).length === 1 && told.filter(other => other.name === place.name).length === 1 ? box(0, y - 5, 10, 10, 3, `fill="${colorAt(place)}"`) : box(0.7, y - 4.3, 8.6, 8.6, 3, outline(paint.quiet, 1.4))),
      })), full, height + 18)
      body += list.body
      height = list.height
    }
    if (height > MOST_HEIGHT) continue
    const isListed = isKeyed || told.length > 0
    return {
      body, height: height + 1, width: isListed ? full : sheet.width, count: plural(elements.length, 'element'),
      say: [
        ...elements.map(one => `${nameOf(one.id)}: ${sortOf(one)}${one.isOutside ? ', outside' : ''}${one.made === '' ? '' : `, ${flat(one.made)}`}${one.place ? `, in ${pathOf(one.place).map(flat).join(', ')}` : ''}${one.about === '' ? '' : `. ${flat(one.about)}`}`),
        ...relations.map(one => `${one.mark === '' ? '' : `${one.mark}. `}${nameOf(one.from)} ${one.isBoth ? 'to and from' : 'to'} ${nameOf(one.to)}${[one.text, one.made, one.about].some(text => text !== '') ? `: ${[one.text, one.made, one.about].filter(text => text !== '').map(flat).join(', ')}` : ''}`),
        ...places.map(place => `${flat(place.name)}: ${place.sort === 'node' ? 'node' : `${place.sort} boundary`.trim()}${place.type === '' ? '' : `, ${flat(place.type)}`}${place.about === '' ? '' : `, ${flat(place.about)}`}`),
      ].join('. '),
    }
  }
  return null
}

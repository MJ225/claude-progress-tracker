// Lays a formula out as boxes with a height above the line and a depth below it, and draws it.
import type { Paint } from '../skins'
import { n, safe } from '../charts/pen'
import { linesIn, read } from './read'
import type { Hand, Term } from './read'
import { plainOf } from './plain'
import { hasPartner, isIntegral, ROOM, SPACES } from './signs'
import type { Accent, Role } from './signs'

type Box = { width: number; up: number; down: number; role: Role | 'none'; draw: (x: number, y: number) => string }
/** `size` in pixels; `deep` counts how far inside raised parts it stands; `isWide`: limits go above and below. */
type State = { size: number; deep: number; isWide: boolean }

// Widths of STIX Two, which every Mac has, in hundredths of the size.
const table = (letters: string, widths: string) => {
  const sizes = widths.split(' ').map(Number)
  return new Map([...letters].map((letter, at) => [letter, sizes[at]! / 100]))
}
const LATIN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
const ASCII = Array.from({ length: 95 }, (_, at) => String.fromCharCode(32 + at)).join('')
const SLANTED = new Map([
  ...table(LATIN, '53 50 41 54 41 29 45 55 28 27 50 27 83 56 49 52 52 38 37 30 56 43 69 45 45 43 68 59 66 70 61 58 70 76 34 40 66 57 87 71 71 57 71 62 53 61 73 64 91 64 61 61'),
  ...table('αβγδεζηθικλμνξοπρστυφχψωϑϕϖϱςϵ', '56 51 47 47 36 35 50 51 27 48 50 56 47 38 45 59 50 53 40 50 60 47 63 66 51 58 83 48 36 39'),
])
const UPRIGHT = new Map([
  ...table(ASCII, '24 28 33 57 50 69 74 19 34 34 41 72 25 32 25 39 50 50 50 50 50 50 50 50 50 50 25 25 70 72 70 41 91 72 62 67 73 63 59 72 78 36 40 70 59 90 74 74 57 74 66 50 60 75 68 94 66 65 59 35 39 35 48 51 22 48 52 45 54 46 31 48 58 29 26 54 28 85 58 51 54 52 38 40 32 57 48 75 48 48 46 31 27 31 56'),
  ...table('ΓΔΘΛΞΠΣΥΦΨΩ', '57 67 74 71 65 76 60 65 72 72 78'),
])
const MARKS = table('+−=<>≤≥≠≈≡∼≅∝±∓×÷⋅·∗∘∙•⊕⊗∈∉∋⊂⊃⊆⊇∪∩∅∖∧∨¬∀∃∇∂∞→←↔⇒⇐⇔↦↑↓⟶⟹∣∥⊥∠∴∵…⋯⋮⋱ℝℕℤℚℂℓℏℜℑ℘ℵ′°†‡△□◇★∑∏∐∫∬∭∮⋃⋂⟨⟩⌊⌋⌈⌉',
  '72 72 72 72 72 72 72 72 72 72 72 72 72 72 72 72 72 28 28 54 44 46 46 86 86 72 72 72 72 72 72 72 64 64 78 54 64 64 72 57 57 75 48 95 95 95 95 89 89 95 95 52 52 161 161 27 54 72 72 64 64 89 95 52 96 73 69 65 75 70 53 57 78 67 85 70 30 41 51 51 117 93 109 89 94 114 114 68 102 135 68 95 95 34 34 35 35 35 35')

for (const [sign, width] of table('⋆⊖⊙⊔⊓⨿≪≫≃⊊⊈∤⊢⊣⊨≺≻⪯⪰≍≐≔≲≳⋈⟸⟺⟼⟵⟷↪↩⇀⇌⇋↕⇑⇓↗↘↙↖⇝↠∄ℶ∡⊤■♣♡♠✓√ȷ♯♭♮∁£§¶©⨁⨂⋁⋀⨆',
  '48 72 86 64 64 71 96 96 72 72 72 41 72 72 72 72 72 72 72 72 72 84 72 72 83 161 161 161 161 161 95 95 98 95 95 52 72 72 95 95 95 95 95 95 57 65 72 72 93 72 72 72 77 79 26 45 47 44 47 50 49 61 78 115 115 95 95 95')) MARKS.set(sign, width)
for (const [letter, width] of table('абвгдежзийклмнопрстуфхцчшщъыьэюяАБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЭЮЯ',
  '48 52 51 43 53 46 75 44 61 61 52 55 70 61 51 59 54 45 46 48 71 48 59 54 81 81 57 73 49 47 77 52 72 62 62 55 66 63 94 55 78 78 66 68 90 78 74 76 57 67 60 63 73 66 76 65 105 104 67 104 65')) UPRIGHT.set(letter, width)

for (const [sign, width] of [...table('≀⊘⊞⊟⊠⊡◯⋄⋉⋊◃▹▽≊≜≕≁≇⋘⋙≶≷≮≯≰≱⪇⪈≨≩⋦⋧⊀⊁⋠⋡⊲⊳⊴⊵ℷ⊎⋓⋒⊋⊉⊏⊐⊑⊒⊻⊼⊩⊬⊭≬↛↚⇏⇕↞↼⇁↽↻↺∢◊∦⌣⌢‵ðϝ♢¥®⌜⌞⌝⌟⨄⨀∯⪉⪊⪵⪶⋨⋩⪹⪺⋪⋫⋬⋭⊮⊯Ϝ',
  '29 86 93 93 93 93 124 54 83 83 68 68 117 72 72 84 72 72 130 130 72 72 70 70 72 72 72 72 72 72 72 72 72 72 72 72 72 72 72 72 52 64 64 64 72 72 72 72 72 72 64 64 88 81 81 48 95 95 95 72 95 98 98 98 100 100 72 81 62 104 104 30 53 39 72 50 41 47 47 47 47 95 115 102 72 72 72 72 72 72 72 72 65 65 65 65 99 99 59'), ...table('𝒜𝔸𝔄ℬ𝔹𝔅𝒞ℭ𝒟𝔻𝔇ℰ𝔼𝔈ℱ𝔽𝔉𝒢𝔾𝔊ℋℍℌℐ𝕀𝒥𝕁𝔍𝒦𝕂𝔎ℒ𝕃𝔏ℳ𝕄𝔐𝒩𝔑𝒪𝕆𝔒𝒫ℙ𝔓𝒬𝔔ℛ𝒮𝕊𝔖𝒯𝕋𝔗𝒰𝕌𝔘𝒱𝕍𝔙𝒲𝕎𝔚𝒳𝕏𝔛𝒴𝕐𝔜𝒵ℨ𝟙',
  '78 65 70 75 67 73 63 64 84 72 77 57 60 65 71 59 68 62 71 71 95 72 73 50 31 55 52 68 86 72 75 70 57 59 104 85 96 91 73 74 75 73 70 67 73 70 77 79 57 64 75 71 61 68 76 68 70 68 67 73 101 98 95 77 67 68 64 66 68 69 64 40')]) MARKS.set(sign, width)
for (const [letter, width] of table('ΑΒΕΖΗΙΚΜΝΟΡΤΧ',
  '72 62 63 59 78 36 70 90 74 74 57 60 66')) UPRIGHT.set(letter, width)

/** A small letter of a borrowed alphabet, such as 𝔤. */
const BORROWED = /[\u{1d4b6}-\u{1d4cf}\u{1d51e}-\u{1d537}\u{1d552}-\u{1d56b}ℊℯℴ]/u

/** For a letter that no table has: whole squares in the East, else as wide as most of its kind. */
const usualWidth = (letter: string) => (BORROWED.test(letter) ? (/[mw]/.test(letter.normalize('NFKC')) ? 0.88 : 0.6) : letter.codePointAt(0)! > 0xffff ? 1.3 : letter.codePointAt(0)! >= 0x2e80 ? 1 : /\p{Lu}/u.test(letter) ? 0.68 : /\p{L}/u.test(letter) ? 0.54 : 0.8)

const widthOf = (text: string, hand: Hand) => {
  const own = hand === 'slant' || hand === 'heavy-slant' ? SLANTED : UPRIGHT
  let sum = 0
  for (const letter of text) sum += /[\u0300-\u036f]/.test(letter) ? 0 : (MARKS.get(letter) ?? own.get(letter) ?? UPRIGHT.get(letter) ?? SLANTED.get(letter) ?? usualWidth(letter))
  return sum * (hand.startsWith('heavy') ? 1.07 : 1)
}
const heightOf = (text: string): [number, number] => {
  if (BORROWED.test(text)) return [0.74, 0.26]
  // A stroke across a sign reaches above it and below.
  if (text.normalize('NFD').includes('\u0338')) return [0.8, 0.26]
  const isLow = /^[acegmnopqrsuvwxyzαγεικνοπρστυωςϵıμηφχ.,…⋯]*$/.test(text)
  return [isLow ? 0.48 : 0.72, /[gjpqyβγζηϕφρχψςμξQ(){}[\]|,;‖⟨⟩]/.test(text) ? 0.22 : /f/.test(text) ? 0.12 : 0.02]
}

const NONE: Box = { width: 0, up: 0, down: 0, role: 'none', draw: () => '' }

/** Half way up a small letter, where signs, fraction lines and tall things have their middle. */
const AXIS = 0.25

/** The colour of what is done to something, such as a sum or a sine. */
const DOES = (paint: Paint) => paint.find
/** How thick the lines of a formula are, as a share of the size. */
const LINE = 1 / 18

/**
 * The marks over a letter, each as one stroke on a field that goes from -1 to 1 across and from 0 to 1 up. `wide` and
 * `tall` say how large that field is over a single letter. A dot is a stroke with no length and a round end.
 */
const OVER: Record<Exclude<Accent, 'under'>, { d: string; wide: number; tall: number; isLong?: true; weight?: number }> = {
  bar: { d: 'M-1 0.5L1 0.5', wide: 0.44, tall: 0.1, isLong: true },
  arrow: { d: 'M-1 0.5L1 0.5', wide: 0.5, tall: 0.18, isLong: true },
  hat: { d: 'M-1 0L0 1L1 0', wide: 0.36, tall: 0.15, isLong: true },
  check: { d: 'M-1 1L0 0L1 1', wide: 0.36, tall: 0.15, isLong: true },
  tilde: { d: 'M-1 0.2C-0.7 1.1 -0.35 1.1 0 0.5C0.35 -0.1 0.7 -0.1 1 0.8', wide: 0.42, tall: 0.14, isLong: true },
  cup: { d: 'M-1 1C-0.7 -0.3 0.7 -0.3 1 1', wide: 0.36, tall: 0.15 },
  ring: { d: 'M0 0C-1.35 0 -1.35 1 0 1C1.35 1 1.35 0 0 0', wide: 0.17, tall: 0.17 },
  dot: { d: 'M0 0.5L0 0.5', wide: 0.2, tall: 0.12, weight: 0.12 },
  dots: { d: 'M-1 0.5L-1 0.5M1 0.5L1 0.5', wide: 0.25, tall: 0.12, weight: 0.12 },
  acute: { d: 'M-0.5 0L1 1', wide: 0.16, tall: 0.16 },
  grave: { d: 'M0.5 0L-1 1', wide: 0.16, tall: 0.16 },
}

class Setter {
  paint: Paint
  constructor(paint: Paint) {
    this.paint = paint
  }

  text(text: string, size: number, hand: Hand, color: string, role: Box['role'] = 'letter', extra = ''): Box {
    const [up, down] = heightOf(text)
    const style = `${size === 22 ? '' : ` font-size="${n(size)}"`}${hand === 'slant' || hand === 'heavy-slant' ? ' font-style="italic"' : ''}${hand.startsWith('heavy') ? ' font-weight="700"' : ''}${color === this.paint.text ? '' : ` fill="${color}"`}`
    return { width: widthOf(text, hand) * size, up: up * size, down: down * size, role, draw: (x, y) => `<text x="${n(x)}" y="${n(y)}"${style}${extra}>${safe(text)}</text>` }
  }

  line(boxes: readonly Box[]): Box {
    return {
      width: boxes.reduce((sum, box) => sum + box.width, 0), up: Math.max(0, ...boxes.map(box => box.up)), down: Math.max(0, ...boxes.map(box => box.down)), role: 'letter',
      draw: (x, y) => {
        let at = x
        return boxes.map(box => {
          const drawn = box.draw(at, y)
          at += box.width
          return drawn
        }).join('')
      },
    }
  }

  gap = (width: number): Box => ({ ...NONE, width })

  row(terms: readonly Term[], state: State): Box {
    const placed: Box[] = []
    let [before, alone]: [Role | undefined, Role] = [undefined, 'letter']
    for (const term of terms) {
      const box = this.box(term, state)
      if (box.role !== 'none') {
        const role: Role = box.role === 'join' && !hasPartner(before) ? 'letter' : box.role
        if (before) placed.push(this.gap(this.between(before, role, state)))
        ;[before, alone] = [role, box.role]
      }
      placed.push(box)
    }
    return { ...this.line(placed), role: terms.length === 1 ? alone : 'letter' }
  }

  /** The room between two neighbours: the larger of what the two ask for, and none on the inside of a bracket. */
  between(left: Role, right: Role, { size, deep }: State): number {
    if (left === 'open' || right === 'shut' || (left === 'name' && right === 'open')) return 0
    // Small raised parts stand close, but names and commas still need to be told from what follows.
    const isHeard = (role: Role) => deep === 0 || role === 'name' || role === 'pause'
    return size * (deep === 0 ? 1 : 0.7) * Math.max(isHeard(left) ? ROOM[left][1] : 0, isHeard(right) ? ROOM[right][0] : 0)
  }

  /** A bracket as tall as it must be, drawn when a letter would be too short. */
  bracket(sign: string, up: number, down: number, size: number, role: Role): Box {
    if (sign === '') return this.gap(size * 0.08)
    const middle = AXIS * size
    const reach = Math.max(up - middle, down + middle, size * 0.48)
    const color = this.paint.text
    if (reach <= size * 0.56) return this.text(sign, size, 'upright', color, role)
    const half = reach * 0.98
    const wide = Math.min(size * 0.55, size * 0.3 + half * 0.05)
    const thin = Math.max(1.1, size * 0.055)
    const draw = (x: number, y: number) => {
      const [top, foot, centre] = [y - middle - half, y - middle + half, y - middle]
      const [near, far] = role === 'shut' ? [x + size * 0.06, x + wide - size * 0.06] : [x + wide - size * 0.06, x + size * 0.06]
      const stroke = `fill="none" stroke="${color}" stroke-width="${n(thin)}" stroke-linecap="round" stroke-linejoin="round"`
      const path = (d: string) => `<path d="${d}" ${stroke}/>`
      if (sign === '(' || sign === ')') {
        // Full in the middle and fine at the ends.
        const bend = Math.min(size * 0.42, half * 0.3)
        return `<path d="M${n(near)} ${n(top)}C${n(far - Math.sign(near - far) * bend * 0.1)} ${n(centre - half * 0.45)} ${n(far - Math.sign(near - far) * bend * 0.1)} ${n(centre + half * 0.45)} ${n(near)} ${n(foot)}C${n(far + Math.sign(near - far) * thin * 1.7)} ${n(centre + half * 0.45)} ${n(far + Math.sign(near - far) * thin * 1.7)} ${n(centre - half * 0.45)} ${n(near)} ${n(top)}Z" fill="${color}" stroke="${color}" stroke-width="0.6" stroke-linejoin="round"/>`
      }
      if (sign === '[' || sign === ']') return path(`M${n(near)} ${n(top)}H${n(far)}V${n(foot)}H${n(near)}`)
      if (sign === '⌊' || sign === '⌋') return path(`M${n(far)} ${n(top)}V${n(foot)}H${n(near)}`)
      if (sign === '⌈' || sign === '⌉') return path(`M${n(near)} ${n(top)}H${n(far)}V${n(foot)}`)
      if (sign === '⟨' || sign === '⟩') return path(`M${n(near)} ${n(top)}L${n(far)} ${n(centre)}L${n(near)} ${n(foot)}`)
      if (sign === '{' || sign === '}') {
        const spine = (near + far) / 2
        const round = Math.min(half * 0.3, size * 0.3)
        return path(`M${n(near)} ${n(top)}Q${n(spine)} ${n(top)} ${n(spine)} ${n(top + round)}V${n(centre - round)}Q${n(spine)} ${n(centre)} ${n(far)} ${n(centre)}Q${n(spine)} ${n(centre)} ${n(spine)} ${n(centre + round)}V${n(foot - round)}Q${n(spine)} ${n(foot)} ${n(near)} ${n(foot)}`)
      }
      if (sign === '|' || sign === '∣') return path(`M${n(x + wide / 2)} ${n(top)}V${n(foot)}`)
      if (sign === '‖' || sign === '∥') return path(`M${n(x + wide * 0.32)} ${n(top)}V${n(foot)}M${n(x + wide * 0.68)} ${n(top)}V${n(foot)}`)
      if (sign === '/') return path(`M${n(x + wide * 0.95)} ${n(top)}L${n(x)} ${n(foot)}`)
      return this.text(sign, size, 'upright', color).draw(x, y)
    }
    return { width: wide, up: middle + half, down: half - middle, role, draw }
  }

  smaller(state: State): State {
    return { size: Math.max(9, state.size * (state.deep === 0 ? 0.72 : 0.84)), deep: state.deep + 1, isWide: false }
  }

  /** Something over and something under, all on one middle. */
  stacked(base: Box, above: Box | undefined, below: Box | undefined, size: number): Box {
    const width = Math.max(base.width, above?.width ?? 0, below?.width ?? 0)
    const space = size * 0.18
    const middle = (box: Box, x: number) => x + (width - box.width) / 2
    return {
      width, role: base.role,
      up: base.up + (above ? space + above.up + above.down : 0), down: base.down + (below ? space + below.up + below.down : 0),
      draw: (x, y) => base.draw(middle(base, x), y) + (above ? above.draw(middle(above, x), y - base.up - space - above.down) : '') + (below ? below.draw(middle(below, x), y + base.down + space + below.up) : ''),
    }
  }

  raised(term: Extract<Term, { is: 'raised' }>, state: State): Box {
    const { base: of } = term
    const base = this.box(of, state)
    const [above, below] = [term.above, term.below].map(part => part && this.box(part, this.smaller(state)))
    const takesLimits = (of.is === 'big' && !isIntegral(of.sign)) || (of.is === 'words' && of.hasLimits === true)
    if (term.isStacked ?? (state.isWide && takesLimits)) return this.stacked(base, above, below, state.size)
    const { size } = state
    // What is raised hangs from the top of its base, a little of it above; what is lowered hangs from the foot.
    const lift = above ? Math.max(Math.max(base.up, size * 0.68) - above.up * 0.6, above.down + size * 0.26) : 0
    let drop = below ? Math.max(base.down + below.up * 0.42, size * 0.15) : 0
    const free = lift - (above?.down ?? 0) + drop - (below?.up ?? 0)
    if (above && below) drop += Math.max(0, size * 0.1 - free)
    // An integral leans, so what stands above it moves right and what stands below moves left.
    const lean = of.is === 'big' && isIntegral(of.sign) ? size * 0.12 : of.is === 'sign' && of.hand === 'slant' ? size * 0.05 : 0
    const back = of.is === 'big' && isIntegral(of.sign) ? size * 0.22 : 0
    const width = base.width + Math.max(above ? above.width + lean : 0, below ? below.width - back : 0) + size * 0.05
    return {
      width, role: base.role === 'none' ? 'letter' : base.role, up: Math.max(base.up, above ? lift + above.up : 0), down: Math.max(base.down, below ? drop + below.down : 0),
      draw: (x, y) => base.draw(x, y) + (above ? above.draw(x + base.width + lean, y - lift) : '') + (below ? below.draw(x + base.width - back, y + drop) : ''),
    }
  }

  over(term: Extract<Term, { is: 'over' }>, state: State): Box {
    const isLarge = state.isWide || term.size === 'large'
    const inner: State = term.size === 'small' || !isLarge ? { ...this.smaller(state), deep: state.deep + 1 } : { ...state, isWide: false }
    const [top, bottom] = [this.box(term.top, inner), this.box(term.bottom, inner)]
    const { size } = state
    const axis = AXIS * size
    const space = size * (isLarge ? 0.2 : 0.1)
    const width = Math.max(top.width, bottom.width) + size * 0.2
    const side = term.hasLine ? size * 0.08 : 0
    return {
      width: width + side * 2, role: 'letter', up: axis + space + top.down + top.up, down: Math.max(0, space + bottom.up + bottom.down - axis),
      draw: (x, y) => top.draw(x + side + (width - top.width) / 2, y - axis - space - top.down) + bottom.draw(x + side + (width - bottom.width) / 2, y - axis + space + bottom.up)
        + (term.hasLine ? `<path d="M${n(x + side)} ${n(y - axis)}h${n(width)}" stroke="${this.paint.text}" stroke-width="${n(Math.max(1, size * 0.055))}"/>` : ''),
    }
  }

  root(term: Extract<Term, { is: 'root' }>, state: State): Box {
    const inside = this.box(term.inside, { ...state, isWide: false })
    const { size } = state
    const [up, down] = [Math.max(inside.up, size * 0.7) + size * 0.2, Math.max(inside.down, size * 0.1) + size * 0.04]
    const degree = term.degree && this.box(term.degree, { ...state, size: Math.max(8, size * 0.52), deep: state.deep + 2, isWide: false })
    // A curl, a heavy stroke down, a light one up, and a roof that ends in a short drop at the right.
    const [curl, heel, neck] = [size * 0.16, size * 0.34, size * 0.7]
    const shoulder = down - Math.min(size * 0.5, (up + down) * 0.5)
    const shift = degree ? Math.max(0, degree.width - size * 0.3) : 0
    const above = degree ? size * 0.16 - shoulder + degree.down : 0
    return {
      width: shift + neck + inside.width + size * 0.22, role: 'letter', up: Math.max(up + 1, degree ? above + degree.up : 0), down,
      draw: (x, y) => {
        const [left, right] = [x + shift, x + shift + neck + inside.width + size * 0.12]
        const at = (across: number, below: number) => `${n(left + across)} ${n(y + below)}`
        const pen = (weight: number) => `fill="none" stroke="${this.paint.text}" stroke-width="${n(Math.max(1, size * weight))}" stroke-linejoin="round" stroke-linecap="round"`
        return inside.draw(left + neck, y) + (degree ? degree.draw(x, y - above) : '')
          + `<path d="M${at(size * 0.03, shoulder + size * 0.1)}Q${at(size * 0.07, shoulder - size * 0.04)} ${at(curl, shoulder)}" ${pen(LINE)}/><path d="M${at(curl, shoulder)}L${at(heel, down)}" ${pen(0.1)}/>`
          + `<path d="M${at(heel, down)}L${at(size * 0.6, -up)}H${n(right)}v${n(size * 0.13)}" ${pen(LINE)}/>`
      },
    }
  }

  accent(mark: Accent, term: Term, state: State): Box {
    const inside = this.box(term, state)
    const { size } = state
    const stroke = (weight: number) => `fill="none" stroke="${this.paint.text}" stroke-width="${n(Math.max(1, size * weight))}" stroke-linecap="round" stroke-linejoin="round"`
    if (mark === 'under') {
      const drop = inside.down + size / 9
      return { ...inside, down: drop + size / 12, draw: (x, y) => `${inside.draw(x, y)}<path d="M${n(x)} ${n(y + drop)}h${n(inside.width)}" ${stroke(LINE)}/>` }
    }
    const { d, wide, tall, isLong, weight = LINE } = OVER[mark]
    // Over several letters a long mark reaches from the first to the last. Any other keeps its size.
    const half = (isLong && inside.width > size ? inside.width - size / 12 : size * wide) / 2
    const lean = term.is === 'sign' && term.hand === 'slant' ? inside.up / 10 : 0
    const foot = inside.up + size / 8
    return {
      ...inside, up: foot + size * (tall + 0.05),
      draw: (x, y) => {
        const middle = x + inside.width / 2 + lean
        const place = (across: number, up: number) => `${n(middle + across * half)} ${n(y - foot - up * size * tall)}`
        const tip = mark === 'arrow' ? `M${place(1, 0.5)}m${n(-size / 10)} ${n(-size / 12)}l${n(size / 10)} ${n(size / 12)}l${n(-size / 10)} ${n(size / 12)}` : ''
        return `${inside.draw(x, y)}<path d="${d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, across, up) => place(Number(across), Number(up)))}${tip}" ${stroke(weight)}/>`
      },
    }
  }

  grid(term: Extract<Term, { is: 'grid' }>, state: State): Box {
    const size = state.size * (term.isTight ? 0.72 : 1)
    const inner: State = { size, deep: term.isTight ? state.deep + 1 : state.deep, isWide: term.isDisplay }
    const rows = term.rows.map(cells => cells.map(cell => this.box(cell, inner)))
    const count = Math.max(...rows.map(cells => cells.length))
    const widths = Array.from({ length: count }, (_, column) => Math.max(0, ...rows.map(cells => cells[column]?.width ?? 0)))
    const isLined = term.isDisplay && term.sides.startsWith('rl')
    // The left half of a line and the right one meet at a sign such as =, which gets the room it has in any line. Whole
    // lines side by side stand far apart, and the columns of a table one letter's width.
    const [atSign, apart, usual] = [ROOM.match[0], SPACES.get('qquad')!, SPACES.get('quad')!].map(em => em * size)
    const gaps = widths.map((_, column) => (column === count - 1 ? 0 : !isLined ? usual! : column % 2 === 0 ? atSign! : apart!))
    const space = size * (term.isDisplay ? 0.55 : term.isTight ? 0.2 : 0.38)
    const heights = rows.map(cells => ({ up: Math.max(size * 0.6, ...cells.map(cell => cell.up)), down: Math.max(size * 0.18, ...cells.map(cell => cell.down)) }))
    const height = heights.reduce((sum, row) => sum + row.up + row.down, 0) + space * (rows.length - 1)
    const middle = AXIS * state.size
    const lines = (term.lines ?? []).filter(at => at <= count)
    const width = widths.reduce((sum, value) => sum + value, 0) + gaps.reduce((sum, value) => sum + value, 0)
    const [up, down] = [height / 2 + middle, height / 2 - middle]
    const [left, right] = [term.left, term.right].map((sign, at) => (sign === '' ? NONE : this.bracket(sign, up + size * 0.05, down + size * 0.05, state.size, at === 0 ? 'open' : 'shut')))
    const pad = term.left + term.right === '' ? 0 : size * 0.2
    return {
      width: width + left!.width + right!.width + (term.left ? pad : 0) + (term.right ? pad : 0), up: Math.max(up, left!.up, right!.up), down: Math.max(down, left!.down, right!.down), role: 'letter',
      draw: (x, y) => {
        const from = x + left!.width + (term.left ? pad : 0)
        let top = y - up
        const cells = rows.map((cells, line) => {
          const base = top + heights[line]!.up
          top = base + heights[line]!.down + space
          let at = from
          return cells.map((cell, column) => {
            const side = term.sides[column % term.sides.length]
            const inset = side === 'r' ? widths[column]! - cell.width : side === 'l' ? 0 : (widths[column]! - cell.width) / 2
            const drawn = cell.draw(at + inset, base)
            at += widths[column]! + gaps[column]!
            return drawn
          }).join('')
        }).join('')
        // A line stands in the middle of the room between two columns, or just outside the first or the last.
        const line = (at: number) => from + (at === 0 ? -size * 0.2 : at === count ? width + size * 0.2 : widths.slice(0, at).reduce((sum, value) => sum + value, 0) + gaps.slice(0, at).reduce((sum, value) => sum + value, 0) - gaps[at - 1]! / 2)
        const drawnLines = lines.map(at => `<path d="M${n(line(at))} ${n(y - up)}V${n(y + down)}" stroke="${this.paint.text}" stroke-width="1"/>`).join('')
        return left!.draw(x, y) + cells + drawnLines + right!.draw(from + width + (term.right ? pad : 0), y)
      },
    }
  }

  /**
   * Colour shows how a formula is built. The accent is where two sides meet: =, ≤, →. A second one is on what is done:
   * sums, integrals, sin and lim. Words are quiet, and all else is in the colour of text.
   */
  box(term: Term, state: State): Box {
    const { size } = state
    const { paint } = this
    switch (term.is) {
      case 'sign': {
        const color = term.role === 'match' ? paint.accent : paint.text
        return this.text(term.text, size, term.hand, color, term.role)
      }
      case 'words': {
        const isSaid = term.what === 'text'
        return this.text(term.text, isSaid ? size * 0.9 : size, term.hand, term.what === 'name' ? DOES(paint) : paint.quiet, isSaid ? 'letter' : 'name', ' xml:space="preserve"')
      }
      case 'row':
        return this.row(term.terms, state)
      case 'big': {
        const isLong = isIntegral(term.sign)
        const large = size * (state.isWide ? (isLong ? 1.75 : 1.5) : 1.1)
        const own = this.text(term.sign, large, 'upright', DOES(paint), 'name')
        // Large signs stand with their middle on the axis.
        const [up, down] = [large * (isLong ? 0.73 : 0.72), large * (isLong ? 0.2 : 0.2)]
        const lift = AXIS * size - (up - down) / 2
        return { ...own, up: up + lift, down: down - lift, draw: (x, y) => own.draw(x, y - lift) }
      }
      case 'raised':
        return this.raised(term, state)
      case 'over':
        return this.over(term, state)
      case 'root':
        return this.root(term, state)
      case 'held': {
        const inside = this.box(term.inside, state)
        const all = this.line([this.bracket(term.left, inside.up, inside.down, size, 'open'), inside, this.bracket(term.right, inside.up, inside.down, size, 'shut')])
        return { ...all, role: 'letter' }
      }
      case 'fence':
        return this.bracket(term.sign, (AXIS + term.size / 2) * size, (term.size / 2 - AXIS) * size, size, term.role)
      case 'accent':
        return this.accent(term.mark, term.inside, state)
      case 'brace': {
        const inside = this.box(term.inside, state)
        const tall = size * 0.28
        const draw = (x: number, y: number) => {
          const [edge, way] = term.isOver ? [y - inside.up - size * 0.08, -1] : [y + inside.down + size * 0.08, 1]
          const [half, round] = [x + inside.width / 2, Math.min(size * 0.3, inside.width / 5)]
          const mid = edge + way * tall * 0.5
          return inside.draw(x, y) + `<path d="M${n(x)} ${n(edge)}Q${n(x)} ${n(mid)} ${n(x + round)} ${n(mid)}H${n(half - round)}Q${n(half)} ${n(mid)} ${n(half)} ${n(edge + way * tall)}Q${n(half)} ${n(mid)} ${n(half + round)} ${n(mid)}H${n(x + inside.width - round)}Q${n(x + inside.width)} ${n(mid)} ${n(x + inside.width)} ${n(edge)}" fill="none" stroke="${paint.quiet}" stroke-width="1.2" stroke-linecap="round"/>`
        }
        return { ...inside, draw, ...(term.isOver ? { up: inside.up + tall + size * 0.1 } : { down: inside.down + tall + size * 0.1 }) }
      }
      case 'arrow': {
        const [above, below] = [term.above, term.below].map(part => part && this.box(part, this.smaller(state)))
        const width = Math.max(size * 1.2, (above?.width ?? 0) + size * 0.7, (below?.width ?? 0) + size * 0.7)
        const axis = AXIS * size
        const shaft: Box = {
          width, up: axis + size * 0.12, down: size * 0.12 - axis, role: 'match',
          draw: (x, y) => {
            const [from, to, at, head] = [x + 1, x + width - 1, y - axis, size * 0.16]
            const lines = term.sign === '⇒' || term.sign === '⇐' ? `M${n(from + (term.sign === '⇐' ? head * 0.7 : 0))} ${n(at - 2)}H${n(to - (term.sign === '⇒' ? head * 0.7 : 0))}M${n(from + (term.sign === '⇐' ? head * 0.7 : 0))} ${n(at + 2)}H${n(to - (term.sign === '⇒' ? head * 0.7 : 0))}` : `M${n(from)} ${n(at)}H${n(to)}`
            const right = '→⇒↔'.includes(term.sign) ? `M${n(to - head)} ${n(at - head)}L${n(to)} ${n(at)}L${n(to - head)} ${n(at + head)}` : ''
            const left = '←⇐↔'.includes(term.sign) ? `M${n(from + head)} ${n(at - head)}L${n(from)} ${n(at)}L${n(from + head)} ${n(at + head)}` : ''
            return `<path d="${lines}${right}${left}" fill="none" stroke="${paint.accent}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>`
          },
        }
        return this.stacked(shaft, above, below, size * 0.5)
      }
      case 'grid':
        return this.grid(term, state)
      case 'struck': {
        const inside = this.box(term.inside, state)
        return { ...inside, draw: (x, y) => `${inside.draw(x, y)}<path d="M${n(x)} ${n(y + inside.down + 1)}L${n(x + inside.width)} ${n(y - inside.up - 1)}" stroke="${paint.accent}" stroke-width="1.3" stroke-linecap="round"/>` }
      }
      case 'frame': {
        const inside = this.box(term.inside, state)
        const pad = size * 0.3
        return {
          width: inside.width + pad * 2, up: inside.up + pad, down: inside.down + pad, role: 'letter',
          draw: (x, y) => `<rect x="${n(x + 1)}" y="${n(y - inside.up - pad + 1)}" width="${n(inside.width + pad * 2 - 2)}" height="${n(inside.up + inside.down + pad * 2 - 2)}" rx="5" fill="none" stroke="${paint.accent}" stroke-width="1.3"/>${inside.draw(x + pad, y)}`,
        }
      }
      case 'gap':
        return this.gap(term.em * size)
    }
  }
}

export type Formula = { source: string; width: number; height: number; lines: number; say: string }

const SIZE = 22
/** Smaller than this a formula can't be read. */
const LEAST = 0.45

/** A formula as a picture no wider than `room`, or null when that would make it too small to read, or there is nothing in it. */
export function formulaOf(source: string, paint: Paint, room: number): Formula | null {
  try {
    const term = read(source.trim())
    const box = new Setter(paint).box(term, { size: SIZE, deep: 0, isWide: true })
    const [width, height] = [Math.ceil(box.width + 6), Math.ceil(box.up + box.down + 6)]
    if (!Number.isFinite(width + height) || box.width < 1 || height > 3000) return null
    const scale = Math.min(1, room / width)
    if (scale < LEAST) return null
    const body = box.draw(3, box.up + 3)
    if (/NaN|Infinity/.test(body) || body.length > 60_000) return null
    return {
      source: `<svg xmlns="http://www.w3.org/2000/svg" width="${n(width * scale)}" height="${n(height * scale)}" viewBox="0 0 ${width} ${height}" font-family="'STIX Two Text','STIX Two Math','Times New Roman',serif" font-size="${SIZE}" fill="${paint.text}">${body}</svg>`,
      width: Math.round(width * scale), height: Math.round(height * scale), lines: linesIn(term), say: plainOf(term).replace(/\u0001/g, ' ').replace(/\s+/g, ' ').trim(),
    }
  } catch {
    return null
  }
}


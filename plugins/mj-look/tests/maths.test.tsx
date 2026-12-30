// Formulas: as cards, in a sentence, and next to money.
import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { plainInWords } from '../hooks/maths/display'
import { formulaOf } from '../hooks/maths/draw'
import { plainMaths } from '../hooks/maths/plain'
import { paintOf, SKINS } from '../hooks/skins'
import { MATHS } from './samples'
import { begin, message, partsOf, wordsOf, world } from './world'
import type { Part } from './world'

const PAINT = paintOf(SKINS[0]!, 'light')
const drawn = async ($: Engine, text: string) => {
  const ui = await $.ui.mount(message(text))
  const tree = JSON.parse(JSON.stringify(await ui.drawn())) as Part
  await ui.unmount()
  return tree
}
const formula = (source: string, room = 640) => formulaOf(source, PAINT, room)
const written = (source: string) => [...formula(source)!.source.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(found => found[1]).join('')

describe('as a card', () => {
  for (const [name, text] of Object.entries({ dollars: '$$\nx^2 = 4\n$$', 'dollars on one line': '$$x^2 = 4$$', brackets: '\\[ x^2 = 4 \\]', block: '```math\nx^2 = 4\n```' }))
    test(`between ${name}`, async ($, on) => {
      const app = world(on)
      await begin($, app)
      const ui = await $.ui.mount(message(`So:\n\n${text}`))
      const tree = JSON.parse(JSON.stringify(await ui.drawn())) as Part
      const alts = partsOf(tree).filter(part => part.type === 'Svg').map(part => String(part.props.alt))
      expect(alts).toContain('Math')
      expect(alts.some(alt => alt.includes('x² = 4'))).toBe(true)
      const copy = partsOf(tree).find(part => part.type === 'Button')!
      await ui.press({ key: String(copy.key ?? copy.props.key) })
      expect(app.copied).toEqual(['x^2 = 4'])
      await ui.unmount()
    })

  test('several lines are counted', async ($, on) => {
    const app = world(on)
    await begin($, app)
    expect(wordsOf(await drawn($, MATHS.aligned!))).toContain('2 lines')
    expect(wordsOf(await drawn($, MATHS.quadratic!))).not.toContain('line')
  })

  test('letters slant, numbers stand, signs are in the accent and words are quiet', () => {
    const { source } = formula('x = 2 \\text{ if odd}')!
    const of = (sign: string) => new RegExp(`<text[^>]*>${sign}</text>`).exec(source)![0]
    expect(of('x')).toContain('italic')
    expect(of('2')).not.toContain('italic')
    expect(of('=')).toContain(PAINT.accent)
    expect(source.toLowerCase()).toContain(PAINT.quiet)
  })

  test('signs that join stand free, and one with nothing before it stands close', () => {
    const width = (source: string) => formula(source, 4000)!.width
    expect(width('a - b')).toBeGreaterThan(width('{a}{-}{b}') + 6)
    expect(width('- b')).toBe(width('{-}b'))
    expect(width('(- b)')).toBe(width('({-}b)'))
    expect(width('a, b')).toBeGreaterThan(width('a{,}b') + 2)
    expect(width('\\sin (x)')).toBeLessThan(width('\\sin x()'))
  })

  test('a wide one shrinks to fit', () => {
    const long = Array.from({ length: 22 }, (_, at) => `x_{${at}}`).join(' + ')
    const [free, tight] = [formula(long, 4000)!, formula(long, 640)!]
    expect(free.width).toBeGreaterThan(640)
    expect(tight.width).toBeLessThanOrEqual(640)
    expect(tight.height).toBeLessThan(free.height)
  })

  test('switched off, formulas are the app\'s', async ($, on) => {
    const app = world(on, { prefs: { hasMaths: false } })
    await begin($, app)
    expect((await drawn($, '$$x^2$$')).type).toBe('engine')
  })
})

describe('what it can draw', () => {
  const KNOWN: Record<string, [source: string, ...signs: string[]]> = {
    fraction: ['\\frac{a}{b}', 'a', 'b'], root: ['\\sqrt[3]{x}', '3', 'x'], 'power and foot': ['x_i^2', 'x', 'i', '2'], Greek: ['\\alpha + \\Omega', 'α', 'Ω'],
    sum: ['\\sum_{i=1}^{n} i', '∑', 'n'], product: ['\\prod_{k} k', '∏'], integral: ['\\int_0^1 x \\, dx', '∫', '0', '1'], matrix: ['\\begin{bmatrix} 1 & 2 \\\\ 3 & 4 \\end{bmatrix}', '1', '2', '3', '4'],
    brackets: ['\\left( \\frac{a}{b} \\right)', 'a', 'b'], aligned: ['\\begin{aligned} a &= b \\\\ &= c \\end{aligned}', 'a', 'b', 'c'], cases: ['\\begin{cases} 1 & x > 0 \\\\ 0 & x = 0 \\end{cases}', '1', '0'],
    accents: ['\\hat{x} + \\vec{v} + \\bar{y}', 'x', 'v', 'y'], functions: ['\\sin x + \\log y', 'sin', 'log'], arrows: ['a \\to b \\Rightarrow c', '→', '⇒'], 'set of numbers': ['x \\in \\mathbb{R}', '∈', 'ℝ'],
  }
  for (const [name, [source, ...signs]] of Object.entries(KNOWN))
    test(name, () => {
      const made = formula(source)!
      expect(made.source).not.toMatch(/NaN|undefined|Infinity/)
      expect([made.width > 5, made.height > 10]).toEqual([true, true])
      const text = written(source)
      for (const sign of signs) expect(text).toContain(sign)
      expect(text).not.toContain('\\')
    })

  test('an unknown command shows as typed, and the rest is drawn', () => {
    const text = written('x^2 + \\wibble{y} = 3')
    for (const piece of ['x', '\\wibble', 'y', '3']) expect(text).toContain(piece)
  })

  test('one cut off anywhere draws what there is', () => {
    const whole = '\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a} + \\begin{pmatrix} 1 & 2 \\\\ 3 \\end{pmatrix} \\left[ \\sum_{i}^{n} \\right]'
    for (let end = 1; end <= whole.length; end += 3) {
      const made = formula(whole.slice(0, end))
      if (made) expect(made.source).not.toMatch(/NaN|undefined/)
    }
    expect(written('\\frac{a}{b')).toBe('ab')
  })

  test('nested past all reason, it still comes back', () => {
    for (const source of ['{'.repeat(3000), '\\sqrt{'.repeat(800), '\\frac{'.repeat(800), 'x^{'.repeat(800), '\\left('.repeat(800)]) expect(() => formula(source)).not.toThrow()
  })
})

describe('in a sentence', () => {
  test('ordinary characters', () => {
    expect(plainInWords('The curve $x^2 + \\alpha$ and half, $\\frac{a}{b}$.')).toBe('The curve x² + α and half, a/b.')
    expect(plainMaths('\\frac{a+b}{2}')).toBe('(a + b)/2')
    expect(plainMaths('-x + 2 - y')).toBe('−x + 2 − y')
    expect(plainMaths('a = -b')).toBe('a = −b')
    expect(plainMaths("f'^2 + x_1^2")).toBe("f′² + x₁²")
  })
  test('money stays money', () => {
    for (const text of ['A ticket is $5 or $6.', 'From $1,200 to $3,400 a month', '$5-$10', 'US$5 and A$6', 'It costs $5, and $x is a variable.', 'Set $HOME and $PATH.']) expect(plainInWords(text)).toBe(text)
  })
  test('code is left alone', () => {
    for (const text of ['Run `echo $a + $b` now', '```sh\necho $x^2$\n```', '- step\n  ```\n  $a^2$\n  ```']) expect(plainInWords(text)).toBe(text)
  })
})

// Whatever was written is shown: labels, names, notes and signs, in charts, formulas, changes and output.
import { describe, expect, test } from 'claude-code/testing'

import { pictureOf } from '../hooks/charts'
import { changeIn } from '../hooks/diff'
import { diffLines, targetOf } from '../hooks/calls'
import { extraAt } from '../hooks/extras'
import { formulaOf } from '../hooks/maths/draw'
import { plainMaths, withPlainMaths } from '../hooks/maths/plain'
import { toned } from '../hooks/output'
import { partsOf } from '../hooks/reply'
import { paintOf, SKINS } from '../hooks/skins'

const PAINT = paintOf(SKINS[0]!, 'light')
const made = (source: string, room = 700) => pictureOf(source, PAINT, room)
const said = (source: string) => made(source)?.say ?? null
const seen = (source: string) => [...(made(source)?.source ?? '').matchAll(/<text[^>]*>([^<]*)</g)].map(found => found[1]!.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'))
const drawn = (source: string) => [...(formulaOf(source, PAINT, 900)?.source ?? '').matchAll(/<text[^>]*>([^<]*)</g)].map(found => found[1]!)
const wants = { charts: true, maths: true, alerts: true, tasks: true }

describe('charts that ask too much', () => {
  test('a long line that is no style and no range is turned down at once', () => {
    const began = Date.now()
    expect(made(`quadrantChart\n A: [0.1, 0.2] ${'color: #fff, '.repeat(40)}!`)).toBeNull()
    expect(made(`quadrantChart\nclassDef k ${'color: #fff, '.repeat(40)}!\nA: [0.1, 0.2]`)).toBeNull()
    expect(made(`xychart-beta\n x-axis ${'7'.repeat(5000)} -->\n line [1,2]`)).toBeNull()
    expect(Date.now() - began).toBeLessThan(1500)
  })
  test('the events of a dynamic chart are counted in the order of the lines', () => {
    const chart = (lines: string) => `C4Dynamic\nContainer(a, "Shop")\nContainer(b, "Till")\n${lines}`
    expect(said(chart('RelIndex(5, a, b, "First")\nRelIndex(2, b, a, "Second")'))).toMatch(/1\. [^.]*First[^]*2\. [^.]*Second/)
    expect(said(chart('RelIndex(3, a, b, "Third")\nRel(b, a, "Next")'))).toMatch(/1\. [^.]*Third[^]*2\. [^.]*Next/)
    // The docs don't settle which end this one points to.
    expect(made(chart('Rel_Back(a, b, "Asks")'))).toBeNull()
  })
})

describe('formulas', () => {
  test('what stands on an arrow is part of it', () => {
    expect(plainMaths('A \\xrightarrow{heat} B')).toBe('A –heat→ B')
    expect(plainMaths('A \\xleftarrow[300 K]{} B')).toBe('A ←300K– B')
    expect(plainMaths('A \\xRightarrow[n]{f} B')).toBe('A =f; n⇒ B')
    expect(plainMaths('A \\xrightarrow{} B')).toBe('A → B')
    expect(withPlainMaths('so $A \\xrightarrow{f} B$ holds')).toBe('so A –f→ B holds')
    expect(formulaOf('A \\xrightarrow{\\text{heat}} B', PAINT, 600)!.say).toContain('heat')
  })
  const found = (text: string) => partsOf(text, { tables: true, extras: wants })?.map(part => (part.kind === 'words' ? part.text : part.kind === 'maths' ? [part.source] : part.kind))
  test('words after a block of lines are words', () => {
    for (const name of ['align', 'align*', 'gather', 'equation', 'flalign', 'alignat'])
      expect(found(`\\begin{${name}}\na &= b \\\\\nc &= d\n\\end{${name}} and so on.\nMore`), name).toEqual([[`\\begin{${name}}\na &= b \\\\\nc &= d\n\\end{${name}}`], 'and so on.\nMore'])
    expect(found('\\begin{align} a &= b \\end{align}, where $a$ is it')).toEqual([['\\begin{align} a &= b \\end{align}'], 'where $a$ is it'])
    expect(found('\\begin{align} a &= b \\end{align}.')).toEqual([['\\begin{align} a &= b \\end{align}']])
  })
  test('a block ends at its own end', () => {
    const inner = '\\begin{align}\n\\begin{aligned} a &= b \\end{aligned}\n&= c\n\\end{align}'
    expect(found(`${inner}\nThen`)).toEqual([[inner], 'Then'])
    expect(found('\\begin{align}\na &= b\n\\end{aligned}')).toBeUndefined()
  })
  test('room given in a length is room', () => {
    for (const room of ['\\kern3pt', '\\kern 3pt', '\\mkern3mu', '\\mkern-3mu', '\\hskip 1em', '\\mskip 5mu', '\\hspace{3pt}', '\\kern.5em']) expect(drawn(`a${room} b`).join(''), room).toBe('ab')
    expect(plainMaths('a\\kern1em b')).toBe('a b')
  })
  test('what belongs under a name of one\'s own is under it', () => {
    const [name, below] = [...formulaOf('\\operatorname*{argmax}_x f', PAINT, 600)!.source.matchAll(/<text x="([\d.]+)" y="([\d.]+)"/g)].map(one => one.slice(1).map(Number))
    expect(below![1]!).toBeGreaterThan(name![1]! + 10)
    expect(below![0]!).toBeLessThan(name![0]! + 60)
    expect(drawn('\\operatorname{rank}_x f')).toEqual(['rank', 'x', 'f'])
  })
  test('every block of lines is known by its name', () => {
    for (const name of ['flalign', 'flalign*', 'align', 'alignat', 'gather', 'multline', 'eqnarray', 'split', 'gathered']) {
      const texts = drawn(`\\begin{${name}} a &= b \\\\ c &= d \\end{${name}}`)
      expect(texts.join(''), name).not.toMatch(/begin|\\/)
    }
  })
  test('signs that are used less', () => {
    for (const [name, sign] of Object.entries({ supsetneq: '⊋', uplus: '⊎', oslash: '⊘', triangleq: '≜' })) expect(plainMaths(`a \\${name} b`)).toBe(`a ${sign} b`)
    for (const space of ['medspace', 'negthinspace', 'negmedspace', 'thickspace']) expect(drawn(`a\\${space} b`).join('')).toBe('ab')
  })
  test('letters of other alphabets, small ones too', () => {
    const all = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
    for (const name of ['mathcal', 'mathbb', 'mathfrak']) {
      const letters = [...drawn(`\\${name}{${all}}`).join('')]
      expect(letters).toHaveLength(52)
      expect(new Set([...letters, ...all]).size).toBe(104)
      expect(letters.join('').normalize('NFKC')).toBe(all)
    }
    expect(drawn('\\mathfrak{g}')).toEqual(['𝔤'])
    expect([plainMaths('\\mathfrak{g}'), plainMaths('\\mathbb{k}'), plainMaths('\\mathcal{H}')]).toEqual(['𝔤', '𝕜', 'ℋ'])
  })
  test('a letter that hangs below the line, or a stroke that does, is not cut off', () => {
    const below = (source: string) => { const { source: svg, height } = formulaOf(source, PAINT, 900)!; const [, y] = /<text x="[\d.]+" y="([\d.]+)"/.exec(svg)!; return height - Number(y) }
    for (const name of ['\\mathfrak{g}', '\\mathcal{y}', '\\not\\subseteq']) expect(below(name), name).toBeGreaterThan(below('x') + 2)
  })
  test('a crossed sign is one sign where there is one', () => {
    for (const [given, sign] of Object.entries({ '=': '≠', '\\in': '∉', '<': '≮', '\\geq': '≱', '\\exists': '∄', '\\Rightarrow': '⇏', '\\perp': '⊥\u0338' })) expect(drawn(`a \\not${given} b`), given).toContain(sign)
  })
  test('a root covers all that is in it and stays in its picture', () => {
    for (const inside of ['x', 'b^2 - 4ac', '\\frac{a}{b}']) for (const degree of ['', '[3]', '[n+1]']) {
      const { source, width, height } = formulaOf(`\\sqrt${degree}{${inside}}`, PAINT, 900)!
      const [, across, end] = /H([\d.]+)v([\d.]+)" fill="none"/.exec(source)!.map(Number)
      const letters = [...source.matchAll(/<text x="([\d.]+)" y="([\d.]+)"/g)].map(found => [Number(found[1]), Number(found[2])] as const)
      expect(end).toBeGreaterThan(0)
      expect(across!).toBeLessThan(width)
      for (const [x, y] of letters) expect(x < across! && x >= 0 && y > 0 && y < height).toBe(true)
    }
  })
  test('a one with a double line', () => {
    expect(drawn('\\mathbb{1}')).toEqual(['𝟙'])
    expect(plainMaths('\\mathbb{1}_A')).toBe('𝟙_A')
    expect(plainMaths('\\mathbb{R}^{12}')).toBe('ℝ¹²')
  })
})

describe('charts', () => {
  test('a step keeps its name when only its shape is given later', () => {
    expect(seen('flowchart LR\nA[Order] --> B\nA@{ shape: diam }')).toContain('Order')
    expect(seen('flowchart LR\nA@{ shape: diam }\nA[Order] --> B')).toContain('Order')
    expect(made('flowchart LR\nA[Order] --> B\nA@{ shape: diam }')!.source).not.toBe(made('flowchart LR\nA[Order] --> B')!.source)
    expect(seen('flowchart LR\nA{Paid?} --> B\nA@{ label: "Is it paid?" }')).toContain('Is it paid?')
  })
  test('notes given by name', () => {
    const chart = 'C4Container\nPerson(p, "Buyer", $descr="Pays by card")\nContainer(w, "Shop", $techn="Next.js", $descr="Sells, and packs")\nRel(p, w, "Uses", $techn="HTTPS")\nRel(w, p, $label="Tells", $techn="Mail")'
    for (const words of ['Pays by card', 'Next.js', 'Sells, and packs', 'Uses', 'HTTPS', 'Tells', 'Mail']) expect(said(chart), words).toContain(words)
  })
  test('a value with no line of its own leaves a radar as code', () => {
    expect(made('radar-beta\naxis a, b, c\ncurve x{1, 2, 3, 4}')).toBeNull()
    expect(made('radar-beta\naxis a, b, c\ncurve x{a: 1, b: 2, c: 3, d: 4}')).toBeNull()
    expect(made('radar-beta\naxis a, b, c\ncurve x{a: 1, b: 2, c: 3, a: 4}')).toBeNull()
    expect(made('radar-beta\naxis a, b, c\ncurve x{1, 2, 3}')).not.toBeNull()
  })
  test('a title with signs in it is a title', () => {
    for (const title of ['Orders -- 2026', 'From cart --> paid', 'Q1 == good', '(draft) Sales', '[draft] Sales'])
      expect(made(`flowchart LR\ntitle ${title}\na --> b`)?.title, title).toBe(title)
    for (const step of ['title --> b', 'title[Head] --> b', 'title(Head) --> b', 'title:::big --> b', 'title & a --> b', 'title -- yes --> b', 'title(Head)\ntitle --> b'])
      expect(made(`flowchart LR\n${step}`)?.title, step).toBeUndefined()
  })
  test('a new line is one, and a folder is one', () => {
    const label = (text: string) => seen(`flowchart LR\na["${text}"] --> b`).slice(0, -1).join('|')
    for (const [text, shown] of [['Option C:\\nnew pricing', 'Option C:|new pricing'], ['Plan D:\\nship it', 'Plan D:|ship it'], ['Step C:\\nthen go', 'Step C:|then go'], ['E:\\new', 'E:\\new'], ['C:\\new\\table', 'C:\\new\\table'], ['Logs in C:\\logs\\n2 files', 'Logs in C:\\logs|2 files'], ['C:\\logs\\nightly', 'C:\\logs\\nightly'], ['Option A:\\nyes', 'Option A:|yes']] as const)
      expect(label(text), text).toBe(shown)
  })
  test('signs written as names', () => {
    expect(seen('flowchart LR\na[x &lt; y &amp; z] --> b').join(' ')).toContain('x < y & z')
  })
})

describe('output and changes', () => {
  const tones = (line: string) => toned(line).filter(piece => piece.tone !== 'plain' && piece.tone !== 'number').map(piece => [piece.text, piece.tone])
  test('a word with a no before it says the opposite', () => {
    expect(tones('not ok 3 - adds up')).toEqual([['not ok', 'error']])
    expect(tones('ok 3 - adds up')).toEqual([['ok', 'good']])
    for (const line of ['no errors found', 'No failures', '0 errors', '0 failed', 'without errors', 'no warnings', 'zero problems']) expect(tones(line), line).toEqual([])
    expect(tones('did not pass')).toEqual([['not pass', 'error']])
    expect(tones('1 error, 10 warnings')).toEqual([['error', 'error'], ['warnings', 'warning']])
  })
  test('a slash alone makes no path', () => {
    for (const line of ['yes and/or no', 'open 24/7', 'on 12/30/2026', 'w/o it']) expect(tones(line), line).toEqual([])
    for (const path of ['src/app.ts', './run', '/usr/bin', '~/notes', 'a/b/c', 'src/app.ts:3:1', 'package.json']) expect(tones(`in ${path} now`), path).toEqual([[path, 'path']])
  })
  test('a change with the line ends of Windows reads like any other', () => {
    const change = '--- a/x.ts\n+++ b/x.ts\n@@ -7,2 +7,2 @@ total\n a\n-b\n+c'
    const windows = changeIn(change.replace(/\n/g, '\r\n'))!
    expect(windows).toEqual(changeIn(change)!)
    expect(diffLines(windows.hunks).map(line => line.now)).toEqual([undefined, 7, undefined, 8])
  })
  test('none of something bad is not marked, some of it is', () => {
    const tones = (line: string) => toned(line).filter(piece => piece.tone === 'error').map(piece => piece.text)
    for (const line of ['failed: 0, passed: 10', 'Tests run: 12, Failures: 0, Errors: 0.', 'errors=0, warnings=0', 'errors: 0']) expect(tones(line), line).toEqual([])
    for (const line of ['failed: 3, passed: 10', 'errors: 0.5', 'errors: 10']) expect(tones(line).length, line).toBe(1)
  })
  test('a command is told by what it runs, not by a remark above it', () => {
    const told = (command: string) => targetOf('Bash', { command }, '/shop').text
    expect(told('cd /shop && # all of them\nnpm test')).toBe('npm test')
    expect(told('# Run the tests\n\nnpm test')).toBe('npm test')
    expect(told('# Only a remark')).toBe('# Only a remark')
    expect(told('npm test # all of them')).toBe('npm test # all of them')
  })
})

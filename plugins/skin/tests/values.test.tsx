// What a chart or formula says must be what was written: every digit, date, name and sign.
import { describe, expect, test } from 'claude-code/testing'

import { pictureOf } from '../hooks/charts'
import { plainMaths, withPlainMaths } from '../hooks/maths/plain'
import { formulaOf } from '../hooks/maths/draw'
import { paintOf, SKINS } from '../hooks/skins'

const PAINT = paintOf(SKINS[0]!, 'light')
const made = (source: string, room = 700) => pictureOf(source, PAINT, room)
const said = (source: string) => made(source)?.say ?? null
const seen = (source: string, room = 700) => [...(made(source, room)?.source ?? '').matchAll(/<text[^>]*>([^<]*)</g)].map(found => found[1]!.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'))

/** Points along the lines between boxes, a hair apart, and the boxes that hold nothing but a name. */
const along = (source: string) => [...source.matchAll(/<path d="(M[^"]*)" fill="none"[^>]*stroke-width="(?:1\.[5-9]|[2-9])/g)].flatMap(([, d]) => {
  const spots = [...d!.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map(spot => [Number(spot[1]), Number(spot[2])] as const)
  return spots.slice(1).flatMap((to, at) => Array.from({ length: 41 }, (_, step) => spots[at]!.map((from, axis) => from + ((to[axis]! - from) * step) / 40)))
})
const tiles = (source: string) => {
  const all = [...source.matchAll(/<rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*stroke=/g)].map(rect => rect.slice(1).map(Number) as [number, number, number, number])
  return all.filter(one => !all.some(other => other !== one && other[0] >= one[0] && other[1] >= one[1] && other[0] + other[2] <= one[0] + one[2] && other[1] + other[3] <= one[1] + one[3]))
}
const crossed = (source: string) => tiles(source).filter(([x, y, wide, high]) => along(source).some(([left, top]) => left! > x + 2 && left! < x + wide - 2 && top! > y + 2 && top! < y + high - 2))

describe('numbers', () => {
  test('a pie keeps every digit, and no share is rounded up to all or down to nothing', () => {
    expect(said('pie\n"A": 12.99\n"B": 0.0012\n"C": 99.95')).toBe('Total 112.9412. A 12.99, 12%; B 0.0012, <1%; C 99.95, 88%.')
    expect(said('pie\n"A": 99.95\n"B": 0.05')).toContain('A 99.95, >99%; B 0.05, <1%')
    expect(said('pie\n"A": 0.1\n"B": 0.2')).toContain('Total 0.3.')
  })
  test('equal parts of a pie have equal shares', () => {
    expect(said('pie\n"A": 1\n"B": 1\n"C": 1')).toBe('Total 3. A 1, 33%; B 1, 33%; C 1, 33%.')
    expect(said('pie\n"A": 2\n"B": 1')).toContain('A 2, 67%; B 1, 33%')
  })
  test('the marks of an axis all differ and are where they say', () => {
    expect(seen('xychart-beta\nline [1000000, 1003000, 1010000]').slice(0, 6)).toEqual(['1M', '1.0025M', '1.005M', '1.0075M', '1.01M', '1,000,000'])
    expect(seen('xychart-beta\nline [100000, 102500, 105000]').slice(0, 6)).toEqual(['100k', '102k', '104k', '106k', '100,000', '105,000'])
  })
  test('bars tell their values in full, and close ones apart', () => {
    expect(said('xychart-beta\nx-axis [a, b]\nbar [1234567, 1234999]')).toContain('a 1,234,567, b 1,234,999')
    const labels = seen('xychart-beta\nx-axis [a, b]\nbar [1234567, 1239999]')
    for (const label of ['1,234,567', '1,239,999']) expect(labels).toContain(label)
  })
  test('both titles of the axes are drawn and said, standing or lying', () => {
    for (const way of ['', ' horizontal']) {
      const source = `xychart-beta${way}\nx-axis "Month" [jan, feb]\ny-axis "Revenue" 0 --> 50\nbar [12.99, 40]`
      expect(seen(source)).toContain('Month')
      expect(seen(source)).toContain('Revenue')
      expect(said(source)).toStartWith(way === '' ? 'Up the side: Revenue. Along: Month. ' : 'Up the side: Month. Along: Revenue. ')
    }
  })
  test('years on an axis are not set apart by thousands', () => {
    expect(seen('xychart-beta\nx-axis 2018 --> 2024\nline [1, 2, 3, 4, 5, 6, 7]')).toContain('2018')
  })
  test('a gap in a row of values leaves the chart as code, since the rest would shift', () => {
    expect(made('xychart-beta\nbar [1,,3,4]')).toBeNull()
    expect(made('xychart-beta\nbar [1, 3, 4,]')).not.toBeNull()
  })
  test('a treemap tells of parts too small to draw', () => {
    const source = 'treemap-beta\n"All"\n  "A": 100000\n  "B": 1\n  "C": 90000\n  "D": 80000\n  "E": 70000'
    expect(seen(source).join(' ')).toContain('B 1 in All')
    expect(said(source)).toContain('B 1')
  })
  test('a sankey keeps its names beside long values', () => {
    const texts = seen('sankey-beta\nRevenue,Costs,15900000\nRevenue,Profit,4100000\nCosts,Salaries,10000000\nCosts,Rent,5900000')
    for (const name of ['Revenue', 'Costs', 'Profit', 'Salaries', 'Rent', '15.9M', '4.1M']) expect(texts).toContain(name)
  })
  test('a band that passes a column goes round what stands there', () => {
    const { source } = made('sankey-beta\nA,B,10\nB,C,10\nA,C,10')!
    const bars = [...source.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="[\d.]+" height="([\d.]+)"/g)].map(found => found.slice(1).map(Number))
    const [x, y, high] = [...bars].sort((one, other) => one[0]! - other[0]!)[1]!
    const long = [...source.matchAll(/<path d="(M[^"]*L[^"]*L[^"]*)"/g)].map(found => found[1]!).find(d => d.split('L').length >= 3)!
    // Where the long band stands level in the middle column.
    const level = [...long.matchAll(/(-?[\d.]+) (-?[\d.]+)(?=[CLv]|$)/g)].map(found => found.slice(1).map(Number)).filter(point => Math.abs(point[0]! - x!) < 20).map(point => point[1]!)
    expect(level.length).toBeGreaterThan(0)
    expect(Math.max(...level) <= y! + 0.2 || Math.min(...level) >= y! + high! - 0.2).toBe(true)
  })
})

describe('dates', () => {
  test('a milestone with one date is on that date', () => {
    expect(said('gantt\nBuild :a, 2024-01-01, 10d\nLaunch :milestone, 2024-02-20')).toContain('Launch, milestone, at 20 Feb 2024')
    expect(said('gantt\nLaunch :milestone, 2024-02-20\nAfter :1d')).toContain('Launch, milestone, at 20 Feb 2024. After, 20 Feb 2024')
  })
  test('the last day counts when the chart says so', () => {
    expect(said('gantt\ninclusiveEndDates\nBuild :a, 2024-01-01, 2024-01-05')).toContain('5 days')
    expect(said('gantt\nBuild :a, 2024-01-01, 2024-01-05')).toContain('4 days')
  })
  test('free days are read in the format of the chart', () => {
    const source = (day: string) => `gantt\nexcludes ${day}\ndateFormat DD/MM/YYYY\nBuild :a, 24/12/2024, 2d\nNext :after a, 1d`
    expect(said(source('25/12/2024'))).toContain('Next, 27 Dec 2024')
    expect(said(source('30/12/2024'))).toContain('Next, 26 Dec 2024')
  })
  test('a day that does not exist leaves the chart as code', () => {
    expect(made('gantt\nBuild :a, 2024-02-30, 2d')).toBeNull()
  })
})

describe('names', () => {
  test('details of a card over several lines belong to it, and a card further in is a card', () => {
    expect(said('kanban\n  Todo\n    a[Write]@{\n      assigned: "Sam"\n      priority: "High"\n    }\n      b[Deeper]\n  Done\n    c[Ship]')).toBe('Board with 2 columns. Todo, 2 cards: Write (priority High, assigned to Sam); Deeper. Done, 1 card: Ship.')
  })
  test('one title at the top and one in the chart', () => {
    const both = made('---\ntitle: One\n---\nxychart-beta\ntitle "Two"\nbar [1, 2]')!
    expect(both.title).toBe('Two')
    expect(made('---\ntitle: One\n---\npie title Two\n"A": 1\n"B": 2')!.count).toBe('2 slices')
  })
  test('the name of an arrow is no step', () => {
    expect(said('flowchart LR\nA e1@--> B\ne1@{ animate: true }')).toBe('A leads to B')
  })
  test('a step may be called End', () => {
    expect(said('flowchart TD\nStart --> End\nEnd --> Next')).toBe('Start leads to End. End leads to Next')
    expect(made('flowchart TD\nsubgraph one\nA --> B\nend')).toBeNull()
  })
  test('letters written as codes are read, and signs that compare are kept', () => {
    expect(said('flowchart TD\nA["don&#39;t &mdash; go"] --> B["x<y and y>z"]')).toBe("don't — go leads to x<y and y>z")
  })
  test('text with no spaces breaks into lines', () => {
    const texts = seen('flowchart TD\nA["这是一个非常长的标签需要换行因为它太长了不能放在一行里面"] --> B')
    expect(texts.length).toBeGreaterThan(2)
    expect(texts.join('')).toBe('这是一个非常长的标签需要换行因为它太长了不能放在一行里面B')
  })
  test('the first branch has the name the chart gives it', () => {
    expect(said('---\nconfig:\n  gitGraph:\n    mainBranchName: trunk\n---\ngitGraph\ncommit')).toBe('Commit 1 on trunk')
  })
  test('styling is left out in quadrants and blocks too', () => {
    expect(made('quadrantChart\nclassDef z color: #fff\nA:::z: [0.3, 0.4]')).not.toBeNull()
    expect(said('block-beta\ncolumns 2\na["Web"]:::z b')).toBe('Block diagram. Web; b.')
  })
})

describe('room', () => {
  /** How far a text reaches to the left, right and up, by its own anchor. */
  const reach = (source: string, room = 700) => {
    const picture = made(source, room)!
    return { picture, texts: [...picture.source.matchAll(/<text x="(-?[\d.]+)" y="(-?[\d.]+)"([^>]*)>([^<]*)</g)].map(([, x, y, more, text]) => ({ x: Number(x), y: Number(y), isMiddle: more!.includes('middle'), text: text! })) }
  }
  test('a name in two lines at the top of a radar is inside the picture', () => {
    const { texts } = reach('radar-beta\naxis a["Customer satisfaction"], b["Speed"], c["Price"]\ncurve x["X"]{1, 2, 3}')
    expect(Math.min(...texts.map(text => text.y))).toBeGreaterThanOrEqual(9)
  })
  test('what the arrows of blocks say is whole and inside the picture', () => {
    const { texts } = reach('block-beta\ncolumns 2\na["Web"] b["Api"]\nc["Db"]:2\na-- "authenticates" -->b\na-- "reads" -->c')
    expect(texts.map(text => text.text)).toContain('authenticates')
    expect(Math.min(...texts.map(text => text.y))).toBeGreaterThanOrEqual(9)
  })
  test('an arrow of an architecture chart never goes behind a tile', () => {
    const { source } = made('architecture-beta\nservice a(server)[A]\nservice b(server)[B]\nservice c(server)[C]\na:R --> L:b\nb:R --> L:c\na:R --> L:c')!
    expect(tiles(source)).toHaveLength(3)
    expect(along(source).length).toBeGreaterThan(100)
    expect(crossed(source)).toEqual([])
  })
  test('a step that leads to itself has room for all it says', () => {
    const { picture, texts } = reach('flowchart LR\nA[Poll] -->|not ready, wait 5 minutes| A\nA --> B')
    const height = Number(/viewBox="0 0 \d+ (\d+)"/.exec(picture.source)![1])
    for (const text of texts) {
      expect(text.y).toBeGreaterThanOrEqual(8)
      expect(text.y).toBeLessThanOrEqual(height)
    }
  })
  test('a tangle and a book are left as code at once', () => {
    const all = (letter: string) => Array.from({ length: 19 }, (_, at) => `${letter}${at}`).join(' & ')
    expect(made(`flowchart TD\n${all('a')} --> ${all('b')}`)).toBeNull()
    expect(made(`flowchart TD\nA["${'x'.repeat(20_000)}"] --> B`)).toBeNull()
  })
})

describe('maths in a sentence', () => {
  const pairs: [string, string][] = [
    ['\\sqrt{2\\pi}', '√(2π)'], ['\\sqrt{2}\\pi', '√2 π'], ['\\frac{x}{y}^2', '(x/y)²'], ['\\frac{1}{2a}', '1/(2a)'], ['2 \\pi* r', '2π ∗ r'],
  ]
  for (const [source, plain] of pairs) test(`${source} reads ${plain}`, () => expect(plainMaths(source)).toBe(plain))
  test('a bar over several letters is not lost', () => {
    expect(plainMaths('\\overline{A \\cup B}')).toBe('(A ∪ B)\u0304')
    expect(plainMaths('\\bar{x}')).toBe('x\u0304')
  })
  for (const text of ['Cheap $, mid $$, dear $$$', 'Price range: $$–$$$ (mid)', 'Quote with "$" or "$".', 'The $/€ vs €/$ rate', 'It costs $20 to 30$ a day', '"$@" or "$*"', '$5 or $6', '$HOME and $PATH', '$5-$10', '($4.2B)', '$(date)'])
    test(`stays as typed: ${text}`, () => expect(withPlainMaths(text)).toBe(text))
  test('real maths is still read', () => {
    expect(withPlainMaths('so $x^2 + \\alpha$, $n$, $f(x, y)$, $a = b$ and $x_1, x_2$')).toBe('so x² + α, n, f(x, y), a = b and x₁, x₂')
    expect(withPlainMaths('use $$E=mc^2$$ here')).toBe('use E = mc² here')
  })
})

describe('formulas', () => {
  test('a line between two columns is drawn, and what stands between columns is not a letter', () => {
    const lined = formulaOf('\\begin{array}{cc|c} 1&2&3 \\end{array}', PAINT, 600)!
    const plain = formulaOf('\\begin{array}{@{}ll@{}} 1&2 \\end{array}', PAINT, 600)!
    expect(lined.source).toContain('stroke-width="1"')
    expect(plain.source).not.toContain('@')
  })
  test('a percent sign after a number hides nothing', () => {
    expect(plainMaths('50% x')).toContain('x')
  })
})

describe('nothing is said that was not written', () => {
  test('shares of a pie are each rounded alone', () => {
    const shares = (values: number[]) => [...(said(`pie\n${values.map((value, at) => `"P${at}" : ${value}`).join('\n')}`) ?? '').matchAll(/[<>]?\d+%/g)].map(found => found[0])
    expect(shares([40, 40, 10])).toEqual(['44%', '44%', '11%'])
    expect(shares([1, 1, 1, 3])).toEqual(['17%', '17%', '17%', '50%'])
    expect(shares([45.5, 45.5, 9])).toEqual(['46%', '46%', '9%'])
  })
  test('a step may be called click, style, class or title', () => {
    expect(said('flowchart LR\nstart([Open app]) --> click[Click Buy]\nclick --> pay[Pay]')).toContain('Click Buy leads to Pay')
    expect(said('flowchart LR\nstyle[Style guide] --> css[CSS]')).toContain('Style guide leads to CSS')
    expect(said('flowchart LR\nclass --> school')).toContain('class leads to school')
    expect(made('flowchart LR\ntitle --> body[Body]')?.title).toBeUndefined()
    expect(said('flowchart LR\ntitle --> body[Body]')).toContain('title leads to Body')
    for (const step of ['title:::big --> body', 'title[Big] --> body']) expect(made(`flowchart LR\n${step}\nbody --> foot`), step).toMatchObject({ count: '3 steps' })
    expect(made('flowchart LR\ntitle Two steps\na --> b')?.title).toBe('Two steps')
    // Lines about looks still are.
    expect(seen('flowchart LR\na[One] --> b[Two]\nclassDef x fill:#fff\nclass a x\nstyle b fill:#000\nclick a "https://e.x"')).toEqual(['One', 'Two'])
  })
  test('a thousands comma in a sankey chart is not cut off', () => {
    expect(said('sankey-beta\nVisits,Signups,1,200\nVisits,Bounced,8,800')).toBeNull()
    expect(said('sankey-beta\nVisits,Signups,1200\nVisits,Bounced,8800')).toContain('1,200')
  })
  test('a line between blocks is no block, and none runs through a box or a label', () => {
    expect(seen('block-beta\ncolumns 2\na["Client"] --- b["Server"]')).not.toContain('---')
    const { source } = made('block-beta\ncolumns 3\na["A"] b["B"] c["C"]\na --> c')!
    expect(tiles(source)).toHaveLength(3)
    expect(along(source).length).toBeGreaterThan(20)
    expect(crossed(source)).toEqual([])
  })
  test('a group in an architecture chart keeps its name clear of the arrows', () => {
    const chart = (name: string) => `architecture-beta\n group a(cloud)[Edge]\n group b(cloud)[${name}]\n service x(internet)[Gateway] in a\n service y(server)[API] in b\n x:B --> T:y`
    for (const name of ['API', 'Production', 'Private subnet', 'Kubernetes cluster']) for (const room of [340, 700]) expect(seen(chart(name), room), name).toContain(name)
    // No line comes through a name, nor through that of a group around the group.
    const inner = 'architecture-beta\n group a(cloud)[Edge]\n group b(cloud)[Production]\n group c(cloud)[Private subnet] in b\n service x(internet)[Gateway] in a\n service y(server)[API] in c\n x:B --> T:y'
    for (const source of [chart('Production'), inner].map(one => made(one)!.source)) {
      const names = [...source.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>(Edge|Production|Private subnet)</g)].map(name => [Number(name[1]), Number(name[2]), name[3]!.length * 5] as const)
      expect(names.length).toBeGreaterThan(1)
      expect(names.filter(([x, y, wide]) => along(source).some(([left, top]) => left! > x && left! < x + wide && top! > y - 9 && top! < y + 2))).toEqual([])
      expect(names.filter(([x, y], at) => names.some((other, place) => place !== at && Math.abs(other[1] - y) < 12 && Math.abs(other[0] - x) < 40))).toEqual([])
    }
  })
  test('a treemap has every number, and only thousands are parted by commas', () => {
    const all = seen('treemap-beta\n"Marketing": 1120\n"Rent": 239\n"Salaries": 18\n"Cloud": 6167').join(' ')
    for (const one of ['Marketing', '1,120', 'Rent', '239', 'Salaries', '18', 'Cloud', '6,167']) expect(all, one).toContain(one)
    expect(said('treemap-beta\n"A": 1,25\n"B": 3')).toBeNull()
    expect(said('treemap-beta\n"A": 1,250\n"B": 300')).toContain('1,250')
    expect(said('treemap-beta\n"Budget": 100\n  "A": 40\n  "B": 50')).toBeNull()
  })
  test('no two names look the same', () => {
    const long = (end: string) => `Average revenue per daily active player in the ${end}`
    for (const room of [360, 700]) {
      const names = seen(`pie\n"${long('north')}" : 4\n"${long('south')}" : 5`, room).filter(text => text.includes('…'))
      expect(new Set(names).size).toBe(names.length)
    }
  })
  test('days that do not exist, and months of any length', () => {
    expect(said('gantt\ndateFormat YYYY-MM-DD HH:mm\nBuild :a, 2024-02-30, 2d')).toBeNull()
    expect(said('gantt\ndateFormat DD/MM/YYYY\nBuild :a, 2024-13-45, 2d')).toBeNull()
    expect(said('gantt\ndateFormat YYYY-MM-DD\nBuild :a, 2024-01-31, 1M')).toContain('29')
  })
  test('a narrow range of numbers beside a chart', () => {
    expect(seen('xychart-beta\nx-axis "Rate" 0.001 --> 0.005\nline [1, 2, 3, 4, 5]')).toEqual(expect.arrayContaining(['0.001', '0.002', '0.003', '0.004', '0.005']))
  })
  test('marks in names', () => {
    expect(seen('flowchart LR\na["a ** 2 + b ** 2"] --> b["C:\\new\\table"]')).toEqual(['a ** 2 + b ** 2', 'C:\\new\\table'])
    expect(seen('flowchart LR\na["Option A:\\nKeep it"] --> b["Team B:\\nleave"]')).toEqual(['Option A:', 'Keep it', 'Team B:', 'leave'])
    for (const path of ['Open C:\\notes', '(C:\\notes)', 'C:\\logs\\n2024', 'C:\\Program Files\\nodejs']) expect(seen(`flowchart LR\na["${path}"] --> b`)[0], path).toBe(path)
    expect(seen('flowchart LR\na["Plan B:\\nask\\nwait"] --> b')).toEqual(['Plan B:', 'ask', 'wait', 'b'])
    expect(seen('flowchart LR\na["One\\nTwo"] --> b["**Bold** end"]')).toEqual(['One', 'Two', 'Bold end'])
  })
})

describe('maths in a sentence', () => {
  test('is left as typed where it is none', () => {
    for (const text of ['Dear \\[Customer Name\\], hello', '\\(this is optional\\)', '\\[1\\]', 'https://${HOST}/${PATH}', '${FOO}:${BAR}', '^[a-z]+$|^[0-9]+$', 'Use /^[a-z]+$/ or /^[0-9]+$/ here', '^[a-z]+$, ^[0-9]+$', 'matches ^[a-z]+$. The other is ^x$', '$\\ce{H2O}$', '<code>$x$</code>', '`a $x$ b`'])
      expect(withPlainMaths(text), text).toBe(text)
  })
  test('is changed between marks for bold and beside signs', () => {
    expect(withPlainMaths('- **$n$**: count, *$x^2$*, a+$x$, **$\\alpha$**')).toBe('- **n**: count, *x²*, a+x, **α**')
  })
  test('keeps its signs', () => {
    expect(withPlainMaths('If $n % 2 = 0$ then even')).toMatch(/^If n ?% ?2 = 0 then even$/)
    expect(withPlainMaths('$> 5$ means high')).toMatch(/^\\> ?5 means high$/)
    expect(plainMaths('1/\\frac{a}{b}')).toMatch(/^1 ?\/ ?\(a\/b\)$/)
    expect(plainMaths('\\sqrt[q]{x}')).toBe('x^(1/q)')
    expect(plainMaths('\\sqrt[3]{x}')).toBe('∛x')
    expect(plainMaths('\\cancel{x}')).toBe('x\u0336')
    expect(withPlainMaths('so \\(a = b\\)')).toBe('so a = b')
  })
})

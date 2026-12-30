import { describe, expect, test } from 'claude-code/testing'

import { question } from '../hooks/ask'
import { clean, commandIn, LONGEST_LABEL, LONGEST_PROMPT, stepsIn, withRealCommands } from '../hooks/clean'
import { choicesIn, withoutChoices } from '../hooks/choices'
import { linesOf, rowLines } from '../hooks/fit'
import { kindOf } from '../hooks/kinds'
import { CLOSE, colorOf, icon } from '../hooks/look'
import { written } from './world'

const one = (label: string, prompt = 'Do the thing.') => stepsIn(written([{ label, prompt }]))[0]

describe('kinds', () => {
  test('the icon follows the label, not the prompt', () => {
    expect(kindOf('Run the tests', 'Fix cart.py, then run the tests')).toBe('test')
    expect(kindOf('Fix the coupon', 'Why does the coupon fail? Fix it.')).toBe('fix')
    expect(kindOf('Coupon bug', 'Fix the coupon in cart.py')).toBe('fix')
  })

  test('every kind in the list, by its words', () => {
    const table: Record<string, string> = {
      slash: '/commit',
      ship: 'Commit it|Push|Merge main|Publish the page|Send to Sam|Open a PR|Open the pull request|Create a PR',
      fix: 'Fix it|Debug cart.py|Repair it|Undo that|Remove the flag',
      test: 'Run it|Test the coupon|Try it|Start the server|Verify the total|Re-run tests',
      review: 'Review it|Check the total|Show the diff|Find callers|Compare both|Summarise it|Summarize it',
      write: 'Build it|Write a test|Add a test|Create a page|Update docs|Change the name|Install it',
      ask: 'Why?|What next|How does it work|Can it scale?|Explain it',
      other: 'Yes, that one|Percent is 10|Open cart.py',
    }
    for (const [kind, labels] of Object.entries(table)) {
      for (const label of labels.split('|')) expect(kindOf(label, 'Percent is 10'), label).toBe(kind)
    }
  })

  test('polite openers are passed over', () => {
    expect(kindOf('Please run the tests', '')).toBe('test')
    expect(kindOf('Can you fix it?', '')).toBe('fix')
    expect(kindOf('Could you please check it', '')).toBe('review')
    expect(kindOf('Can this scale?', '')).toBe('ask')
    expect(kindOf('Yes, run the tests', '')).toBe('test')
    expect(kindOf('Go ahead, fix it', '')).toBe('fix')
    for (const word of ['Yep', 'Sure', 'No']) expect(kindOf(`${word}, check it`, '')).toBe('review')
    expect(kindOf('Do the second one', '')).toBe('other')
    expect(kindOf('Do we need it?', '')).toBe('ask')
  })

  // The share of light a colour gives back, and the contrast of two, as WCAG counts them.
  const light = (color: string) => {
    const [r, g, b] = [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
  }
  const contrast = (one: string, two: string) => {
    const [high, low] = [light(one), light(two)].sort((x, y) => y - x)
    return (high! + 0.05) / (low! + 0.05)
  }

  test('each kind has a colour and a thin drawing of its own, no tile, and shows on light and dark panels', () => {
    const kinds = ['slash', 'ship', 'fix', 'test', 'review', 'write', 'ask', 'other'] as const
    expect(new Set(kinds.map(kind => icon(kind).source)).size).toBe(8)
    expect(new Set(kinds.map(colorOf)).size).toBe(8)
    for (const kind of kinds) {
      const { source, size } = icon(kind)
      expect(size).toBe(15)
      expect(source).toContain('width="15" height="15" viewBox="0 0 16 16"')
      expect(source).toContain(`fill="none" stroke="${colorOf(kind)}" stroke-width="1.5" stroke-linecap="round"`)
      expect(source).not.toContain('<rect')
      for (const panel of ['#efede6', '#30302e']) expect(contrast(colorOf(kind), panel), `${kind} on ${panel}`).toBeGreaterThanOrEqual(3)
    }
    expect(CLOSE.size).toBe(10)
  })
})

describe('untrusted text', () => {
  test('control codes and unseen characters are taken out', () => {
    expect(clean('Run\u001b[31m it\u001b[0m\u0007')).toBe('Run it')
    expect(clean('Run\u200b the\u00ad te\ufeffsts')).toBe('Run the tests')
    expect(clean('one\r\ntwo\tthree\u00a0four')).toBe('one\ntwo three four')
    expect(clean('\u001b]0;title\u0007Go')).toBe('Go')
    expect(clean('\u001b]8;;http://a.b\u001b\\Go\u001b]8;;\u001b\\ on')).toBe('Go on')
    expect(clean('\u009b1mGo\u001b(B')).toBe('Go')
  })

  test('a broken code takes no words with it', () => {
    expect(clean('\u001b\u{1F600} Go')).toBe('\u{1F600} Go')
    for (const words of ['run it', 'Run it', 'Make it', 'MCP server', '3 files', '8 files', '8-bit', '7.5 px', '/commit it', '.env file', '#12 is open', '(see cart.py)']) expect(clean(`\u001b${words}`)).toBe(words)
    expect(clean('\u001b7\u001b[1mGo\u001b8')).toBe('Go')
    expect(clean('one\u001b\ntwo')).toBe('one\ntwo')
    expect(clean('\u001b[31\u6E2C\u8A66')).toBe('\u6E2C\u8A66')
    expect(clean('Run \u001b]0;all of it')).toBe('Run all of it')
    expect(clean('\u001b]0;Run it \u001b[0mnow')).toBe('Run it now')
    expect(clean('\u001b]0;a title\u001b\\Run it')).toBe('Run it')
  })

  test('ordinary text in any script comes through whole', () => {
    // Joined emoji, a coloured heart, a keycap, Persian and Hindi words with joiners, Japanese.
    for (const text of ['Ship it \u{1F468}\u200D\u{1F4BB}', 'Love it \u2764\uFE0F', 'Pick 1\uFE0F\u20E3', '\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645', '\u0915\u094D\u200D\u0937', '\u30C6\u30B9\u30C8']) {
      expect(clean(text)).toBe(text)
    }
    // Persian with a vowel mark before its joiner; Thai has no use for one.
    expect(clean('\u0645\u0650\u200C\u0645')).toBe('\u0645\u0650\u200C\u0645')
    expect(clean('\u0E01\u200C\u0E02')).toBe('\u0E01\u0E02')
    // A single direction mark is only taken out; a joiner between plain letters too.
    expect(clean('\u200F\u0634\u0643\u0631\u0627')).toBe('\u0634\u0643\u0631\u0627')
    expect(clean('ru\u200Dn i\uFE0Ft')).toBe('run it')
  })

  test('nothing is pushed out of sight by a long gap', () => {
    expect(clean(`Run it${'\n'.repeat(60)}then delete it`)).toBe('Run it\n\nthen delete it')
    expect(clean(`Run it${' '.repeat(60)}then delete it`)).toBe('Run it then delete it')
  })

  test('text that hides characters is refused', () => {
    expect(clean('Run \u202Etxt.exe')).toBeNull()
    expect(clean('Run it\u{E0041}\u{E0042}')).toBeNull()
    expect(clean('Run it\u{E0100}')).toBeNull()
    expect(clean('Run\u3164it')).toBeNull()
    expect(clean('Run it \uD800')).toBeNull()
    expect(clean('Run it \u{10FFFF}')).toBeNull()
    expect(one('Run it', 'Run it\u{E0041}')).toBeUndefined()
  })

  test('a reply that is not the asked shape gives nothing', () => {
    for (const bad of ['', 'NONE', '[]', '{}', '[1, null, "x"]', '{"button":"a"}', '{"button":1,"message":"b"}', '{"button":"a","message":', '} {']) {
      expect(stepsIn(bad), bad).toEqual([])
    }
    expect(stepsIn('```json\n[{"button":"Run it","message":"Run it."}]\n```')).toHaveLength(1)
  })

  test('one bad or cut-off step does not spoil the others', () => {
    const good = written([{ label: 'Run it', prompt: 'Run "main {" and \\ {}.' }])
    expect(stepsIn(`Here:\n{"button": oops}\n${good}\n{"button":"Fix it","mess`)).toEqual([{ label: 'Run it', prompt: 'Run "main {" and \\ {}.' }])
    const odd = (word: string) => `{"button":"${word} 6" pipe","message":"x"}`
    expect(stepsIn([odd('Cut'), good, odd('Buy')].join('\n'))).toHaveLength(1)
  })

  test('lengths, repeats and the limit of three', () => {
    expect(one('Go', 'x'.repeat(LONGEST_PROMPT))).toBeDefined()
    expect(one('Go', 'x'.repeat(LONGEST_PROMPT + 1))).toBeUndefined()
    expect(one('A'.repeat(LONGEST_LABEL))?.label).toHaveLength(LONGEST_LABEL)
    const cut = one('Rewrite the whole pricing section of the launch page today')!.label
    expect(cut.length).toBeLessThanOrEqual(LONGEST_LABEL)
    expect(cut).toEndWith('…')
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}'
    expect(one('A'.repeat(LONGEST_LABEL - 5) + family + 'more')?.label).toBe(`${'A'.repeat(LONGEST_LABEL - 5)}…`)
    const five = ['a', 'A', 'b', 'c', 'd'].map(label => ({ label, prompt: `do ${label}` }))
    expect(stepsIn(written(five)).map(step => step.label)).toEqual(['a', 'b', 'c'])
  })

  test('a number or bullet in front of a label is taken off', () => {
    expect(one('1. Run the tests')?.label).toBe('Run the tests')
    expect(one('2) Run the tests')?.label).toBe('Run the tests')
    expect(one('1.Run the tests')?.label).toBe('Run the tests')
    expect(one('- Run the tests')?.label).toBe('Run the tests')
    expect(one('4: Run the tests')?.label).toBe('Run the tests')
    for (const label of ['3 failing tests', '2.5x the cache size', '3:30 call with Sam', '1.2.0 release notes']) {
      expect(one(label)?.label).toBe(label)
    }
  })

  test('only commands the session has', () => {
    const has = new Set(['commit', 'data:analyze'])
    const keep = (label: string, prompt: string) => withRealCommands([{ label, prompt }], has).length === 1
    expect(keep('/commit', '/commit the coupon fix')).toBe(true)
    expect(keep('/data:analyze', '/data:analyze sales')).toBe(true)
    expect(keep('Commit', '/commit')).toBe(true)
    expect(keep('/nope', '/nope')).toBe(false)
    expect(keep('/commit', 'commit the fix')).toBe(false)
    expect(keep('/commit', '/data:analyze')).toBe(false)
    expect(keep('Read the log', '/srv/shop/log.txt is the log, read it')).toBe(true)
    expect(keep('Run /nope on it', 'Run /nope on it')).toBe(false)
    expect(keep('Run /commit now', 'Run /commit now')).toBe(true)
    expect(keep('Run the script', 'Run /usr/bin/true, /my-app/x.sh and use /my-app/build.sh or /tmp/a.txt')).toBe(true)
    expect(commandIn('/srv/shop/log.txt')).toBeUndefined()
  })

  test('the request stays short, and the setting changes it', () => {
    expect(question(true).length).toBeLessThan(1600)
    expect(question(false)).toContain('leaves slash commands and skills out')
    expect(question(true)).not.toContain('leaves slash commands and skills out')
  })
})

describe('fit', () => {
  test('counts wrapped lines', () => {
    expect(linesOf('Run the tests', 20)).toBe(1)
    expect(linesOf('Run the tests', 8)).toBe(2)
    expect(linesOf('abcdefghij', 4)).toBe(3)
  })

  test('a row is made for one line, or for two where the label does not fit', () => {
    const long = 'Rewrite the pricing section of the launch page'
    expect([110, 50].map(columns => rowLines(long, columns))).toEqual([1, 1])
    expect([30, 20].map(columns => rowLines(long, columns))).toEqual([2, 2])
    expect(rowLines('Run test_cart.py', 40)).toBe(1)
  })
})

describe('the buttons on a question card', () => {
  test('are found however the card lists them', () => {
    const both = ['Fix the bug', 'Run it first']
    expect(choicesIn({ ask: 'What next?', actions: [{ label: both[0] }, { label: both[1] }, { action: 'fix_ci' }] })).toEqual([...both, 'fix ci'])
    expect(choicesIn({ question: 'What next?', buttons: both })).toEqual(both)
    expect(choicesIn({ questions: [{ question: 'What next?', options: both.map(label => ({ label, description: 'x' })) }] })).toEqual(both)
    expect(choicesIn({ questions: [{ title: 'What next?', options: both }] })).toEqual(both)
    // Other lists hold titles and texts too, and those are no buttons.
    expect(choicesIn({ recap: 'Made it.', files: ['a.py', { title: 'Cart report' }], content: [{ type: 'text', text: 'Shown.' }] })).toEqual([])
  })

  test('drop a suggestion that says the same, not one that says more', () => {
    const left = (choice: string, label: string) => withoutChoices([{ label, prompt: 'Something else entirely.' }], [choice]).length
    expect(left('Fix the bug', 'Fix bug now')).toBe(0)
    expect(left('Fix the bug', 'Fix the bug in cart.py')).toBe(0)
    expect(left('Merge PR', 'Merge PR only after CI is green')).toBe(1)
    expect(left('Verify', 'Verify the invoice total')).toBe(1)
  })
})

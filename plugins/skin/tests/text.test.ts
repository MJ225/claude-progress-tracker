import { describe, expect, test } from 'claude-code/testing'

import { changeOf, diffLines, failedTests, foundIn, groupTitle, kindOf, nameOf, newCode, outcomeOf, printed, targetOf, textOf, tookWords } from '../hooks/calls'
import { foldMiddle, toned, within } from '../hooks/output'
import { asPrefs, DEFAULTS } from '../hooks/prefs'
import { addedIn, changeIn } from '../hooks/diff'
import { partsOf, spansOf } from '../hooks/reply'
import { columnsOf, isGoodZero, tableText } from '../hooks/table'
import { clockWords, FIVE_HOURS, leftWords, levelOf, nextUsage, noteOf, runsOutAt, WEEK } from '../hooks/usage'

const MIN = 60_000
const HOUR = 60 * MIN

describe('tool calls in words', () => {
  test('seven kinds, and the calls the app keeps', () => {
    expect(['Read', 'Edit', 'Bash', 'Grep', 'WebFetch', 'mcp__slack__post', 'Skill'].map(kindOf)).toEqual(['read', 'change', 'run', 'find', 'web', 'service', 'rest'])
    for (const tool of ['Agent', 'Task', 'TodoWrite', 'TaskCreate', 'ExitPlanMode', 'AskUserQuestion', 'mcp__progress-tracker__steps', 'mcp__visualize__show_widget'])
      expect(kindOf(tool)).toBeNull()
  })

  test('names and targets', () => {
    expect(nameOf('mcp__claude_ai_Gmail__search_threads')).toEqual({ name: 'search threads', from: 'Gmail' })
    expect(nameOf('mcp__00000000-1111-4222-8333-444444444444__get_draft')).toEqual({ name: 'get draft' })
    expect(targetOf('Read', { file_path: '/a/b/shop/cart.py' })).toEqual({ text: 'shop/cart.py', isFile: true })
    expect(targetOf('Bash', { command: 'pytest -q\nls' }).text).toBe('pytest -q')
    expect(targetOf('Bash', { command: 'pytest -q', description: ' Run all\n the tests ' })).toEqual({ text: 'Run all the tests', isFile: false })
    for (const description of ['', ' \n ', undefined, 7]) expect(targetOf('Bash', { command: 'pytest -q', description }).text).toBe('pytest -q')
    for (const step of ['cd /shop && ', 'cd "/shop" && ', "cd '/shop' &&\n", '  cd  /shop&&', 'cd /shop && \\\n  '])
      expect(targetOf('Bash', { command: `${step}pytest -q 2>&1` }, '/shop').text, step).toBe('pytest -q 2>&1')
    expect(targetOf('Bash', { command: 'cd "/my shop/a\\b" && ls' }, '/my shop/a\\b').text).toBe('ls')
    expect(targetOf('Bash', { command: 'cd /my\\ shop && ls' }, '/my shop').text).toBe('ls')
    // Another folder or another way to write it, a step the rest does not wait for, one that counts for a part only, and what would leave a scrap.
    for (const command of [
      'cd /shop/src && ls', 'cd /shop/ && ls', 'cd /private/shop && ls', 'cd .. && ls', 'cd "/shop"/src && ls', 'cd /shop', 'cd /shop &&', 'cd /shop || ls', 'cd /shop; ls', 'cd /shop;; ls', 'cd /shop && && ls',
      'ls && cd /shop && ls', 'cd /shop && npm start &', 'cd /shop && npm start & rm -rf dist', 'cd\n/shop && ls', 'cd /shop\nls',
    ])
      expect(targetOf('Bash', { command }, '/shop').text, command).toBe(command.split('\n')[0])
    expect(targetOf('Bash', { command: 'cd "/a$b" && ls' }, '/a$b').text).toBe('cd "/a$b" && ls')
    // Where the chat was is not known.
    expect(targetOf('Bash', { command: 'cd /shop && ls' }).text).toBe('cd /shop && ls')
    const began = Date.now()
    for (const path of ['/'.repeat(20_000), 'a '.repeat(10_000), '\\ '.repeat(10_000)]) targetOf('Bash', { command: `cd /${path} && ls` }, '/shop')
    expect(Date.now() - began).toBeLessThan(100)
    expect(targetOf('WebFetch', { url: 'https://www.example.com/a/' }).text).toBe('example.com/a')
    expect(targetOf('Grep', { pattern: 'coupon', path: '/a' }).text).toBe('coupon')
  })

  test('failed tests are counted from the closing line', () => {
    expect(failedTests('=== 3 failed, 12 passed in 0.52s ===')).toBe(3)
    expect(failedTests('3 failed, 12 passed in 0.52s')).toBe(3)
    expect(failedTests('Tests:       2 failed, 5 passed, 7 total')).toBe(2)
    expect(failedTests(' Tests  1 failed | 4 passed (5)')).toBe(1)
    expect(failedTests('  4 failing')).toBe(4)
    expect(failedTests('test result: FAILED. 3 passed; 2 failed; 0 ignored')).toBe(2)
    expect(failedTests('FAILED (failures=1, errors=2)')).toBe(3)
    expect(failedTests('# fail 2')).toBe(2)
    expect(failedTests('12 passed in 0.52s')).toBe(0)
    expect(failedTests('the log says 3 failed logins')).toBe(0)
  })

  test('how a call ended', () => {
    const call = { tool: 'Bash', input: { command: 'pytest' }, isRunning: false, isErrored: false, isInterrupted: false }
    expect(outcomeOf({ ...call, output: { stdout: 'fine', stderr: '' } })).toEqual({ state: 'ok', words: '✓' })
    expect(outcomeOf({ ...call, isErrored: true, output: 'Exit code 1\n== 3 failed in 0.1s ==' })).toEqual({ state: 'failed', words: '✕ 3 failed' })
    expect(outcomeOf({ ...call, isErrored: true, output: 'Exit code 127\nno such command' }).words).toBe('✕ exit 127')
    expect(outcomeOf({ ...call, isInterrupted: true })).toEqual({ state: 'stopped', words: 'stopped' })
    expect(outcomeOf({ ...call, isRunning: true }).state).toBe('running')
    // A test run whose failure was hidden by a pipe still says so.
    expect(outcomeOf({ ...call, input: { command: 'pytest | tail' }, output: { stdout: '3 failed in 0.1s', stderr: '' } }).words).toBe('✕ 3 failed')
    expect(outcomeOf({ ...call, input: { command: 'cat log' }, output: { stdout: '3 failed in 0.1s', stderr: '' } }).words).toBe('✓')
  })

  test('results as text', () => {
    expect(textOf({ stdout: 'a', stderr: 'b' })).toBe('a\nb')
    expect(textOf([{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }])).toBe('a\nb')
    expect(textOf([{ type: 'image' }])).toBeUndefined()
    expect(textOf({ type: 'text', file: { content: 'x' } })).toBe('x')
    expect(textOf({ type: 'image', file: { base64: 'x' } })).toBeUndefined()
    expect(printed('\u001b[31mred\u001b[0m\r\n10%\r100%')).toBe('red\n100%')
    expect(foundIn({ filenames: ['a', 'b'] })?.lines).toEqual(['a', 'b'])
  })

  test('a change: counts, both line numbers and the new code', () => {
    const output = { filePath: '/a/cart.py', structuredPatch: [{ oldStart: 4, oldLines: 3, newStart: 4, newLines: 4, lines: [' def f():', '-  return 1', '+  x = 2', '+  return x', ' ', '\\ No newline at end of file'] }] }
    const change = changeOf('Edit', output)!
    expect([change.added, change.removed, change.isNew]).toEqual([2, 1, false])
    expect(diffLines(change.hunks).map(line => [line.mark, line.old, line.now])).toEqual([[' ', 4, 4], ['-', 5, undefined], ['+', undefined, 5], ['+', undefined, 6], [' ', 6, 7]])
    expect(newCode(change.hunks)).toBe('  x = 2\n  return x')
    expect(changeOf('Write', { type: 'create', filePath: '/a/n.py', content: 'a\nb\n', structuredPatch: [] })).toMatchObject({ isNew: true, added: 2, removed: 0 })
    expect(changeOf('Edit', 'error text')).toBeNull()
  })

  test('group title and time', () => {
    expect(groupTitle(['read', 'find', 'read'])).toBe('2 reads, 1 search')
    expect([40, 400, 12_300, 200_000, 3_720_000].map(tookWords)).toEqual(['0.1s', '0.4s', '12s', '3m 20s', '1h 2m'])
  })
})

describe('command output', () => {
  const tones = (line: string) => toned(line).filter(piece => piece.tone !== 'plain').map(piece => [piece.text, piece.tone])
  test('telling words take a colour', () => {
    expect(tones('FAILED tests/test_cart.py::test_a - error')).toEqual([['FAILED', 'error'], ['tests/test_cart.py', 'path'], ['error', 'error']])
    expect(tones('12 passed, 1 warning in 0.5s')).toEqual([['12', 'number'], ['passed', 'good'], ['1', 'number'], ['warning', 'warning'], ['0.5s', 'number']])
    expect(tones('0 failed')).toEqual([])
    expect(tones('in price.test.ts:12')).toEqual([['price.test.ts:12', 'path']])
    expect(toned('a b').map(piece => piece.text).join('')).toBe('a b')
  })
  test('long output folds in the middle and nothing is lost', () => {
    const lines = Array.from({ length: 60 }, (_, at) => `line ${at}`)
    const { head, hidden, tail } = foldMiddle(lines)
    expect(head.length + hidden + tail.length).toBe(60)
    expect(tail.at(-1)).toBe('line 59')
    expect(foldMiddle(lines.slice(0, 30)).hidden).toBe(0)
    expect(within(Array.from({ length: 900 }, () => 'x'))).toMatchObject({ left: 500 })
  })
})

const TABLE = '| Suite | Passed | Failed |\n| --- | --- | --- |\n| cart | 12 | 0 |\n| pay | 9 | 3 |'

describe('replies', () => {
  test('cut into words, tables and code, in order', () => {
    const parts = partsOf(`Before\n\n${TABLE}\n\nBetween\n\n\`\`\`python\nx = 1\n\`\`\`\nAfter`, { tables: true })!
    expect(parts.map(part => part.kind)).toEqual(['words', 'table', 'words', 'code', 'words'])
    expect(parts[3]).toMatchObject({ language: 'python', source: 'x = 1' })
  })
  test('shell blocks, open blocks, maths and plain replies stay the app\'s', () => {
    for (const text of ['```bash\nls\n```', '```python\nx = 1', 'Just words', '$$\na | b\n$$', '```\n```', `[a]\n${TABLE}\n\n[a]: http://x.y`])
      expect(partsOf(text, { tables: true })).toBeNull()
    expect(partsOf(TABLE, { tables: false })).toBeNull()
    // A table written inside a code block is code.
    expect(partsOf(`\`\`\`text\n${TABLE}\n\`\`\``, { tables: true })!.map(part => part.kind)).toEqual(['code'])
  })
  test('marks inside a cell', () => {
    expect(spansOf('**a** `b|c` [d](http://e.f) _g_ h_i_j')).toEqual([
      { text: 'a', isBold: true }, { text: ' ' }, { text: 'b|c', isCode: true }, { text: ' ' }, { text: 'd', href: 'http://e.f' }, { text: ' ' }, { text: 'g', isItalic: true }, { text: ' h_i_j' },
    ])
  })
  test('new code of a diff block', () => {
    expect(addedIn('--- a\n+++ b\n@@\n-x\n+y\n z')).toBe('y')
    // Not every line with three of them names a file.
    expect(addedIn('@@\n+++count\n++++ more\n+y')).toBe('++count\n+++ more\ny')
    const files = '--- a/x.sql\n+++ b/x.sql\n@@ -1,2 +1,2 @@\n z\n--- old note\n+++ new note\n--- a/y.sql\n+++ b/y.sql\n@@ -1 +1 @@\n-p\n+q'
    expect(addedIn(files)).toBe('++ new note\nq')
    expect(changeIn(files)).toMatchObject({ path: '2 files', added: 2, removed: 2 })
    // With no numbers to go by, or wrong ones, a pair further down is part of the change.
    for (const place of ['@@', '@@ -1,9 +1,9 @@', '@@ -1 +1 @@'])
      expect(addedIn(`--- a/x.sql\n+++ b/x.sql\n${place}\n-a\n+b\n--- old\n+++ new\n z`), place).toBe('b\n++ new')
    expect(changeIn('--- a/x.sql\n+++ b/x.sql\n@@\n-a\n--- old\n+++ new')).toMatchObject({ path: 'x.sql', added: 1, removed: 2 })
  })
})

describe('tables', () => {
  const table = (text: string) => partsOf(text, { tables: true })![0] as never
  test('number columns line up on the right, and a nought under Failed is good', () => {
    const columns = columnsOf(table(TABLE))
    expect(columns.map(column => column.align)).toEqual(['left', 'right', 'right'])
    expect(columns.map(column => isGoodZero(column, '0'))).toEqual([false, false, true])
    expect(Math.round(columns.reduce((sum, column) => sum + column.width, 0) * 10)).toBe(1000)
  })
  test('nine columns still add up to the full width, no more', () => {
    const nine = `|${'a |'.repeat(9)}\n|${'--- |'.repeat(9)}\n|${'some longer words here |'.repeat(9)}`
    const total = columnsOf(table(nine)).reduce((sum, column) => sum + column.width, 0)
    expect(total).toBeLessThanOrEqual(100.01)
  })
  test('as plain text', () => {
    expect(tableText(table(TABLE))).toBe('Suite  Passed  Failed\ncart       12       0\npay         9       3')
  })
})

describe('usage', () => {
  const now = Date.UTC(2026, 11, 30, 10, 0)
  test('time left, levels and clocks', () => {
    expect([2 * HOUR + 43 * MIN, 5 * MIN, 50 * HOUR].map(leftWords)).toEqual(['2h 43m', '5m', '2d 2h'])
    expect([74, 75, 89, 90].map(levelOf)).toEqual(['calm', 'high', 'high', 'full'])
    const at = new Date(2026, 11, 30, 15, 40).getTime()
    expect([clockWords(at, true), clockWords(at, false)]).toEqual(['3:40 PM', '15:40'])
  })
  test('running out early is worked out only once there is a pace to go by', () => {
    const at = (percent: number, passed: number, length = FIVE_HOURS) => runsOutAt({ percent, before: 0, resetsAt: now + length - passed }, length, now)
    expect(at(60, 2 * HOUR)).toBe(now + 80 * MIN)
    expect(at(30, 2 * HOUR)).toBeUndefined()
    expect(at(7, 25 * MIN)).toBeUndefined()
    expect(at(30, 24 * MIN)).toBeUndefined()
    expect(at(9, 25 * MIN)).toBeDefined()
    expect(at(100, 2 * HOUR)).toBeUndefined()
  })
  test('notes: reset, a clock time to 5 minutes, or a weekday', () => {
    const note = (percent: number, passed: number, length: number) => noteOf({ percent, before: 0, resetsAt: now + length - passed }, length, now, true)
    expect(note(10, 2 * HOUR + 17 * MIN, FIVE_HOURS)).toEqual({ text: '↻ 2h 43m', isEarly: false })
    expect(note(61, 2 * HOUR, FIVE_HOURS)!.text).toMatch(/^gone by \d{1,2}:\d[05] [AP]M$/)
    expect(note(60, 3 * 24 * HOUR, WEEK)!.text).toMatch(/^gone by \w+day$/)
  })
  test('a bar slides once, when its number changed', () => {
    const reading = (percent: number) => ({ context: { percent }, rateLimits: [] }) as never
    const one = nextUsage({}, reading(20))
    const two = nextUsage(one, reading(35))
    expect(two.memory).toEqual({ percent: 35, before: 20 })
    // The same number again leaves the picture as it was, so it does not play again.
    expect(nextUsage(two, reading(35)).memory).toEqual(two.memory)
  })
})

test('stored choices: odd ones go back to how they start', () => {
  expect(asPrefs(undefined)).toEqual(DEFAULTS)
  expect(asPrefs({ skin: 'gone', hasMono: false, tables: 'x', tint: { role: 'read', color: 'red' } })).toEqual({ ...DEFAULTS, hasMono: false })
  expect(asPrefs({ skin: 'tokyo-bright', tint: { role: 'read', color: '#ff0000' } })).toMatchObject({ skin: 'tokyo-bright', tint: { role: 'read' } })
})

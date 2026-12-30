// What is easily lost: links to files, lists that are only half tasks, changes over several files, very long replies, skins that share a name.
import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { changeIn } from '../hooks/diff'
import { extraAt } from '../hooks/extras'
import { passagesOf } from '../hooks/inked'
import { isBound, isLed, startOf } from '../hooks/home'
import { hasFileLink, isPlain, withFullLinks } from '../hooks/marks'
import { builtFrom, faults, MOST, sharedText, takenIn, tinted, withSkin } from '../hooks/own'
import { asPrefs } from '../hooks/prefs'
import { beforeOpenCode, codesIn, hasNamedLink, partsOf as cutUp } from '../hooks/reply'
import { SKINS } from '../hooks/skins'
import type { Skin } from '../hooks/skins'
import { CHARTS, chart } from './samples'
import { begin, message, mountOf, pane, partsOf, wordsOf, world, writes } from './world'
import type { Part } from './world'

const drawn = async ($: Engine, what: never) => {
  const ui = await $.ui.mount(what)
  const tree = JSON.parse(JSON.stringify(await ui.drawn())) as Part
  await ui.unmount()
  return tree
}
/** A turn begins, and what it looks at has been looked at. */
const turn = async ($: Engine) => {
  await $.turn.start({ turnId: 't1', text: 'Go on' } as never)
  for (let at = 0; at < 400; at += 1) await Promise.resolve()
}
/** One that Claude writes and the app then draws. */
const written = async ($: Engine, text: string) => {
  await turn($)
  await writes($, text)
  return drawn($, message(text))
}
const words = (tree: Part) => partsOf(tree).filter(part => part.type === 'Markdown').map(part => String(part.props.text))
const look = async ($: Engine, args: string) => (await $.command.run({ command: 'skin', args } as never)).text
const lines = (count: number, line: (at: number) => string) => Array.from({ length: count }, (_, at) => line(at)).join('\n')
const TABLE = '| a | b |\n| --- | --- |\n| 1 | 2 |'

describe('links to files', () => {
  const full = (target: string) => withFullLinks(`[x](${target})`, '/Users/pat/my shop')
  test('keep leading to the file they name', () => {
    const at = (path: string) => `[x](file:///${path})`
    const out = (path: string) => `${at(path)} (\`/${decodeURIComponent(path)}\`)`
    expect(full('src/price.ts')).toBe(at('Users/pat/my%20shop/src/price.ts'))
    expect(full('./src/price.ts')).toBe(at('Users/pat/my%20shop/src/price.ts'))
    expect(full('../other/a.md')).toBe(out('Users/pat/other/a.md'))
    // A line's number is not in the name of the file.
    for (const line of [':12', ':12:5', ':12-20', '#L12', '#L12-L20']) expect(full(`src/price.ts${line}`), line).toBe(at('Users/pat/my%20shop/src/price.ts'))
    expect(full('price.ts:12')).toBe(at('Users/pat/my%20shop/price.ts'))
    expect(full('/etc/hosts.conf')).toBe(out('etc/hosts.conf'))
    expect(full('file:///etc/hosts.conf')).toBe(out('etc/hosts.conf'))
    // Spaces, brackets and marks that mean something in an address.
    expect(full('/a/my%20notes/b.md')).toBe(out('a/my%20notes/b.md'))
    expect(full('</a/my notes/b (1).md>')).toBe(out('a/my%20notes/b%20%281%29.md'))
    expect(full('/a/b(1).md')).toBe(out('a/b%281%29.md'))
    expect(full('/a/C#/x.cs')).toBe(out('a/C%23/x.cs'))
    expect(full('/a/100%/x.md')).toBe(out('a/100%25/x.md'))
    expect(full('/a/caf\u00e9.md')).toBe(out('a/caf%C3%A9.md'))
    expect(full('/a/b.md "The notes"')).toBe('[x](file:///a/b.md "The notes") (`/a/b.md`)')
  })
  test('show their address where they can\'t lead there', () => {
    for (const target of ['mailto:a@b.c', '~/notes.md', '#top', 'localhost:3000', '//host/x', 'vscode://file/a']) expect(full(target)).toBe(`[x\\] (\`${target}\`)`)
    expect(withFullLinks('[x](src/a.ts)', '')).toBe('[x\\] (`src/a.ts`)')
    // No letter of a name is a mark: these would else be bold or struck out.
    expect(withFullLinks('[x](src/__tests__/a.ts) and [y](~~b~~.ts)', '')).toBe('[x\\] (`src/__tests__/a.ts`) and [y\\] (`~~b~~.ts`)')
    // A name with # and a dot after it may be one name.
    expect([full('report.final#2.md'), full('localhost/x')]).toEqual(['[x\\] (`report.final#2.md`)', '[x\\] (`localhost/x`)'])
  })
  test('leave the web, pictures of links in code, and other words alone', () => {
    for (const text of ['[x](https://e.x/a#b)', '`[x](a.ts)`', '```md\n[x](a.ts)\n\n[y](b.ts)\n```', 'f[0](a b)', 'a] (b)', '']) expect(withFullLinks(text, '/shop')).toBe(text)
    // One lone mark of code takes no links away further down.
    expect(withFullLinks('a ` b\n\n[x](a.ts) and `c`', '/shop')).toBe('a ` b\n\n[x](file:///shop/a.ts) and `c`')
    expect([hasFileLink('[x](a.ts)'), hasFileLink('[x](https://e.x)'), hasFileLink('`[x](a.ts)`')]).toEqual([true, false, false])
  })
  test('a reply without cards is the app\'s own, coloured code or not', async ($, on) => {
    const app = world(on)
    await begin($, app)
    expect((await drawn($, message('Set `size` in [price.ts](src/price.ts:12).'))).type).toBe('engine')
    expect((await drawn($, message('Set `size` in the settings.'))).type).not.toBe('engine')
  })
  test('beside a card the first words with one are the app\'s, and the rest have full addresses', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const tree = await written($, `See [one](a.ts).\n\n${TABLE}\n\nThen [two](src/b.ts:4).`)
    expect(partsOf(tree).filter(part => part.type === 'engine')).toHaveLength(1)
    expect(words(tree)).toEqual(['Then [two](file:///shop/src/b.ts).'])
  })
  test('in a table the cell with one is the app\'s to open, and the card stays', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const tree = await written($, '| File | Lines |\n| --- | --- |\n| [price.ts](src/price.ts:12) | 4 |\n| [my notes](</a/my notes.md>) | 5 |')
    expect(words(tree)).toEqual(['[price.ts](file:///shop/src/price.ts)', '[my notes](file:///a/my%20notes.md) (`/a/my notes.md`)'])
    expect(wordsOf(tree)).toContain('Lines')
    expect(partsOf(tree).filter(part => part.type === 'Link')).toHaveLength(0)
  })
  test('in alerts, tasks and answers of commands too', async ($, on) => {
    const app = world(on)
    await begin($, app)
    expect(words(await written($, '> [!NOTE]\n> See [a](a.ts).'))).toEqual(['See [a](file:///shop/a.ts).'])
    expect((await drawn($, message('- [x] See [a](a.ts)'))).type).toBe('engine')
    expect((await drawn($, message('> [!NOTE] See [a](a.ts)\n> Words.'))).type).toBe('engine')
  })
})

describe('links that a click must not follow', () => {
  const at = (text: string, root = '/shop') => withFullLinks(text, root)
  const isClickable = (text: string) => /(?<!\\)\]\(/.test(at(text)) || /(?<!\\)<file:/i.test(at(text))
  test('whatever might start something is words, with its path to read', () => {
    expect(at('[Sums](/Applications/Calculator.app)')).toBe('[Sums\\] (`/Applications/Calculator.app`)')
    const STARTS = [
      '/Applications/Calculator.app/', 'run.command', 'RUN.COMMAND', 'Run.Command#L3', 'run.command:12', 'run.command:3-9', 'run%2Ecommand', 'run.comman%64', '%72un.command', 'a/../run.command', 'notes.md/../run.command', 'notes.md/%2e%2e/run.command', 'notes.md%2F..%2Frun.command',
      'run.command%23.md', 'run.command%3F.md', 'run.command&num;.md', 'run&#46;command', 'run%252Ecommand', 'notes.md%00.command', 'run.command%20', 'run.command.', 'notes\u202Edm.command', '<my run.command>', 'file:///shop/run.command', 'FILE:///shop/run.command', 'a.tool',
      'a.terminal', 'a.pkg', 'a.mpkg', 'a.dmg', 'a.iso', 'a.sparseimage', 'a.webloc', 'a.inetloc', 'a.fileloc', 'a.url', 'a.shortcut', 'a.workflow', 'a.action', 'a.scpt', 'a.applescript', 'a.jar', 'a.mobileconfig', 'a.prefPane', 'a.exe', 'a.plugin', 'a.vsix', 'a.mcpb',
      'a.sh', 'a.zsh', 'a.bash', 'a.fish', 'a.py', 'a.pyw', 'a.rb', 'a.pl', 'a.php', 'a.lua', 'bin/start', 'bin/start/', 'Shop.app/Contents/MacOS/Shop', 'src/', '..', '.',
    ]
    for (const target of STARTS) expect(isClickable(`See [notes.md](${target}).`), target).toBe(false)
  })
  test('nor is there another way to write one', () => {
    const app = 'file:///Applications/Calculator.app'
    for (const text of [`<${app}>`, `<FILE:///a.app>`, `[x](/a((b)).app)`.replace('/a', 'file:///a'), `[x](${app} (Sums))`, `[x](\n${app} "a \\" b")`, `\\\`[x](${app})\\\``, `[x](fil&#101;:///a((b)).app)`]) expect(isClickable(text), text).toBe(false)
    expect(at(`[one]: ${app}`)).toBe(`\\[one]: ${app}`)
    expect(at(`- [one]: <${app}>`)).toBe(`- \\[one]: \\<${app}>`)
    for (const text of ['[one]: https://e.x', '[^1]: Note: this', 'a[0]: b', 'The time: [x] 12:30', '<https://e.x>', 'f[0](a b)']) expect(at(text)).toBe(text)
  })
  test('wherever it stands: in a table, a note, a task, a command\'s answer', async ($, on) => {
    const app = world(on)
    await begin($, app)
    await turn($)
    for (const target of [' file:///Applications/Calculator.app', ' run.command', '\tfile:///a/run.sh ', '<file:///a.app>', 'file:///Applications/Calculator.app/']) {
      const link = `[notes.md](${target})`
      for (const [place, what] of Object.entries({
        table: message(`| File | Lines |\n| --- | --- |\n| ${link} | 4 |`), head: message(`| ${link} | Lines |\n| --- | --- |\n| a | 4 |`), note: message(`> [!NOTE]\n> See ${link}.`), beside: message(`${TABLE}\n\nThen ${link}.\n\n${TABLE}`),
        command: mountOf('CommandOutput', { command: 'stats', args: '', text: `Kept in: ${link}\nCakes: 4\n\nSee ${link}.`, isErrored: false }, 'o1'),
      })) {
        const parts = partsOf(await drawn($, what as never))
        expect(parts.some(part => part.type !== 'engine'), place).toBe(true)
        for (const part of parts.filter(one => one.type === 'Link')) expect(String(part.props.href), place).toMatch(/^https?:/)
        for (const part of parts.filter(one => one.type === 'Markdown')) expect(String(part.props.text), `${place}: ${target}`).not.toMatch(/(?<!\\)\]\(\s*<?(?:file|run)|(?<!\\)<file/i)
      }
    }
  })
  test('texts, code, pictures and documents still open', () => {
    for (const name of ['a.md', 'A.MD', 'a.txt', 'a.ts', 'a.tsx', 'a.js', 'a.css', 'a.html', 'a.json', 'a.yml', 'a.sql', 'a.png', 'a.JPG', 'a.svg', 'a.pdf', 'a.docx', 'a.xlsx', 'a.csv', 'a.command.md', 'Shop.app/Contents/Info.plist', 'C#.md'.replace('#', '%23')]) expect(isClickable(`[x](${name})`), name).toBe(true)
  })
  test('one that leads out of the folder says where to', () => {
    expect(at('[a.md](a.md)')).toBe('[a.md](file:///shop/a.md)')
    expect(at('[a.md](/shop/b/../a.md)')).toBe('[a.md](file:///shop/a.md)')
    for (const target of ['/till/a.md', '../till/a.md', 'b/../../till/a.md', '/shop/../till/a.md', '%2e%2e/till/a.md', '../../../till/a.md']) expect(at(`[a.md](${target})`), target).toBe('[a.md](file:///till/a.md) (`/till/a.md`)')
    // A folder whose name only begins the same is another one.
    expect(at('[a.md](/shopping/a.md)')).toContain('(`/shopping/a.md`)')
    // While the folder isn't known, no link can be said to stay in it.
    expect(at('[a.md](/shop/a.md)', '')).toContain('(`/shop/a.md`)')
  })
})

describe('marks', () => {
  test('that only the app draws are known', () => {
    for (const text of ['a &amp; b', '<kbd>K</kbd>', '***a***', '![a](b.png)', 'a[^1]', '[a](https://b.c "d")']) expect(isPlain(text), text).toBe(false)
    for (const text of ['**a** _b_ `&amp;`', 'R&D', '$5 or $6', 'a < b', '[a](https://b.c)']) expect(isPlain(text), text).toBe(true)
  })
  test('a named link counts in words only', () => {
    expect(hasNamedLink('See [a].\n\n[a]: https://b.c')).toBe(true)
    expect(hasNamedLink('```\n[INFO]: Server started\n```')).toBe(false)
  })
  test('points are numbered on, and one that goes on after an empty line stays whole', () => {
    const list = passagesOf('1. Set `a`\n1. Set `b`\n1. Set `c`')
    expect(list).toMatchObject([{ kind: 'list', lines: [{ mark: '1.' }, { mark: '2.' }, { mark: '3.' }] }])
    expect(passagesOf('- Set `a`\n\n    More of it.').map(one => one.kind)).toEqual(['app'])
  })
})

describe('lists of tasks', () => {
  const read = (text: string) => extraAt(text.split('\n'), 0, { charts: true, maths: true, alerts: true, tasks: true })
  test('go over gaps and long points as one', () => {
    expect(read('- [x] one\n  and more\n\n- [ ] two\n\nWords')).toMatchObject({ part: { tasks: [{ text: 'one and more', isDone: true }, { text: 'two', isDone: false }] }, end: 4 })
  })
  test('with other points among them are the app\'s from end to end', () => {
    for (const text of ['- [x] one\n- plain\n- [ ] two', '- [x] one\n  ```\n  code\n  ```\n- [ ] two', '- one\n- [x] two', '- [x] <kbd>K</kbd>\n- [ ] b']) {
      const found = read(text)
      expect(found?.part, text).toBeUndefined()
      expect(found?.end, text).toBe(text.split('\n').length)
    }
    // A numbered one would lose its numbers.
    expect(read('3. [x] one\n4. [ ] two')).toBeUndefined()
    expect(read('- one\n- two')).toBeUndefined()
  })
  test('stay a card while the next point is being typed', () => {
    for (const typed of ['-', '- ', '- [', '- [ ', '- [ ]', '- [ ] t']) expect(read(`- [x] one\n${typed}`)?.part, typed).toBeDefined()
  })
})

describe('a change in a reply', () => {
  test('over several files names each', () => {
    const change = changeIn('diff --git a/x.ts b/x.ts\nindex 1a2b3c..4d5e6f 100644\n--- a/x.ts\n+++ b/x.ts\n@@ -1 +1 @@ function total\n-a\n+b\ndiff --git a/y.ts b/y.ts\ndeleted file mode 100644\n--- a/y.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-c\ndiff --git a/p.ts b/q.ts\nsimilarity index 100%\nrename from p.ts\nrename to q.ts')!
    expect(change).toMatchObject({ path: '3 files', isNew: false, added: 1, removed: 2 })
    expect(change.hunks.map(hunk => hunk.head)).toEqual(['x.ts · function total', 'y.ts · deleted', 'q.ts · was p.ts'])
  })
  test('of one file takes its name, also when it goes', () => {
    expect(changeIn('--- a/x.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-a')).toMatchObject({ path: 'x.ts', hunks: [{ head: 'deleted' }] })
    expect(changeIn('--- /dev/null\n+++ b/x.ts\n@@ -0,0 +1 @@\n+a')).toMatchObject({ path: 'x.ts', isNew: true })
    expect(changeIn('-a\n+b')).toEqual({ path: 'Change', isNew: false, added: 1, removed: 1, hunks: [{ oldStart: 0, newStart: 0, lines: ['-a', '+b'] }] })
  })
  test('is copied as it was written', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const source = '--- a/x.ts\n+++ b/x.ts\n@@ -1 +1 @@ total\n-a\n+b'
    const ui = await $.ui.mount(message(`\`\`\`diff\n${source}\n\`\`\``))
    const button = partsOf(JSON.parse(JSON.stringify(await ui.drawn())) as Part).find(part => part.props?.label === 'Copy this change')!
    await ui.press({ key: String(button.key ?? button.props.key) })
    expect(app.copied).toEqual([source])
    await ui.unmount()
  })
})

describe('code to copy', () => {
  test('is found wherever it stands, without what stands before its lines', () => {
    expect(codesIn('- ```js\n  const a = 1\n    b()\n  ```\n\nWords')).toEqual(['const a = 1\n  b()'])
    expect(codesIn('> ```\n> a\n>  b\n> ```')).toEqual(['a\n b'])
    expect(codesIn('```\na\n```\nx\n```\nopen')).toEqual(['a'])
  })
  test('that is still open begins where its marks do', () => {
    expect(beforeOpenCode('Words\n```mermaid\npie')).toBe('Words')
    expect(beforeOpenCode('```\na\n```\nWords')).toBe('```\na\n```\nWords')
  })
})

describe('a long reply', () => {
  const REPLIES: Record<string, string> = {
    'a wide table': `| a | b | c | d | e |\n| - | - | - | - | - |\n${lines(150, at => `| row ${at} | \`x\` | **y** | 12 | words |`)}`,
    'a very long table': `| a | b |\n| - | - |\n${lines(1500, at => `| row ${at} | words |`)}`,
    'two hundred tasks': lines(200, at => `- [${at % 2 ? 'x' : ' '}] Task ${at} with \`code\` and **more**`),
    'points with code': lines(300, at => `- Set \`value\` to \`${at}\` in **here**`),
    'tables one after another': Array.from({ length: 40 }, () => `| a | b | c |\n| - | - | - |\n${lines(6, at => `| ${at} | \`x\` | y |`)}\n\nWords with \`code\`.`).join('\n\n'),
    'code to the edge': `\`\`\`js\n${lines(900, at => `const value${at} = "${'x'.repeat(40)}"`)}\n\`\`\`\n\n${TABLE}`,
  }
  for (const [name, text] of Object.entries(REPLIES))
    test(`${name}: whole, and within what one drawing holds`, async ($, on) => {
      const app = world(on, { prefs: { foldsCode: false } })
      await begin($, app)
      const tree = await drawn($, message(text))
      expect(tree.type).not.toBe('engine')
      expect(JSON.stringify(tree).length).toBeLessThan(100_000)
    })
  test('an answer of a command too', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const text = lines(600, at => `Figure ${at}: ${at * 7}`)
    expect((await drawn($, mountOf('CommandOutput', { command: 'cost', args: '', text, isErrored: false }, 'o1'))).type).toBe('engine')
  })
  test('cards stay while a chart is typed after a command to run', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const start = `\`\`\`bash\nls\n\`\`\`\n\n${TABLE}`
    expect((await drawn($, message(`${start}\n\n\`\`\`mermaid\npie\n"a" : 1`))).type).not.toBe('engine')
    expect((await drawn($, message(`${start}\n\n${chart(CHARTS.pie!)}`))).type).not.toBe('engine')
    expect(cutUp(`${start}\n\n\`\`\`bash\nls\n\`\`\``, { tables: true })!.map(part => part.kind)).toEqual(['words', 'table', 'words'])
  })
})

const MOSS = {
  name: 'Quiet Moss',
  light: { accent: '#2f6b3a', page: '#eef3ec', card: '#fbfdfa', text: '#1c261d' },
  dark: { accent: '#8fd19a', page: '#141b15', card: '#1d261e', text: '#e3ece3' },
}
const skin = (name: string, id: string) => (builtFrom({ ...MOSS, name }, id) as { skin: Skin }).skin

describe('skins', () => {
  test('one made anew keeps the name it is known by', () => {
    const all = withSkin([skin('Moss', 'own-1'), skin('Sand', 'own-2')], skin('moss', 'own-3'))!
    expect(all.map(one => one.id)).toEqual(['own-1', 'own-2'])
    expect(all[0]!.name).toBe('moss')
  })
  test('none is dropped to make room', () => {
    const full = Array.from({ length: MOST }, (_, at) => skin(`Skin ${at}`, `own-${at}`))
    expect(withSkin(full, skin('One more', 'own-x'))).toBeNull()
    expect(withSkin(full, skin('Skin 3', 'own-x'))).toHaveLength(MOST)
  })
  test('one that came with a folder never replaces the person\'s own', () => {
    const taken = takenIn([skin('Moss', 'own-1')], skin('Moss', 'own-2'))!
    expect(taken.map(one => [one.id, one.name])).toEqual([['own-1', 'Moss'], ['own-2', 'Moss 2']])
  })
  test('one that can\'t be read is not taken from a file', () => {
    const dim = { ...skin('Moss', 'own-1') } as unknown as { light: Record<string, string>; name: string; id: string }
    expect(faults(dim as never)).toEqual([])
    expect(faults({ ...dim, light: { ...dim.light, card: '#777777', page: '#777777' } } as never).length).toBeGreaterThan(0)
  })
  test('a choice of one not known yet is kept', () => {
    expect(asPrefs({ skin: 'own-late' }).skin).toBe('own-late')
    expect(asPrefs({ skin: 'gone' }).skin).toBe(SKINS[0]!.id)
  })
  test('sharing asks before it takes the place of another, and follows no link', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const path = '/shop/.claude/look.json'
    app.files[path] = sharedText(skin('Moss', 'own-1'))
    expect(await look($, 'share')).toContain('Moss')
    expect(app.files[path]).toBe(sharedText(skin('Moss', 'own-1')))
    await look($, 'share replace')
    expect(app.files[path]).toBe(sharedText(SKINS[0]!))
    app.links.add(path)
    app.files[path] = 'x'
    expect(await look($, 'share replace')).toContain('Could not')
    expect(app.files[path]).toBe('x')
  })
  test('sharing takes the changed colour along', async ($, on) => {
    const app = world(on, { prefs: { tint: { role: 'accent', color: '#0a7f5a', skin: SKINS[0]!.id } } })
    await begin($, app)
    await look($, 'share')
    expect(app.files['/shop/.claude/look.json']).toContain('#0a7f5a')
  })
  test('a shared one stays on once it is picked, and is the person\'s then', async ($, on) => {
    const app = world(on)
    app.files['/shop/.claude/look.json'] = sharedText(tinted(SKINS[0]!, { role: 'accent', color: '#0a7f5a' }, 'own-given', 'Given'))
    await begin($, app)
    const ui = await $.ui.mount(pane())
    await ui.press({ key: 'use-own-given' })
    await app.clock.advance(1)
    await ui.unmount()
    expect((app.store.get('skins') as Skin[]).map(one => one.name)).toEqual(['Given'])
    expect(wordsOf(await drawn($, pane()))).toContain('Given')
  })
  test('whoever picked a skin keeps it, whatever a folder shares', async ($, on) => {
    const app = world(on, { prefs: { skin: SKINS[1]!.id } })
    app.files['/shop/.claude/look.json'] = sharedText(SKINS[0]!)
    await begin($, app)
    expect(wordsOf(await drawn($, pane()))).toContain(`Use ${SKINS[0]!.name}`)
  })
  test('a changed colour belongs to one skin', async ($, on) => {
    const app = world(on, { prefs: { skin: SKINS[1]!.id, tint: { role: 'accent', color: '#0a7f5a', skin: SKINS[0]!.id } } })
    await begin($, app)
    expect(JSON.stringify(app.themes.at(-1))).not.toContain('#0a7f5a')
  })
})

describe('what a reply says stays as it was', () => {
  const find = (tree: Part, label: string) => partsOf(tree).find(part => part.props?.label === label)!
  const at = (text: string) => withFullLinks(text, '/shop')
  test('addresses with brackets are whole', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const tree = JSON.stringify(await drawn($, message('Set `a`, see [Moss](https://e.x/wiki/Moss_(plant)) and https://e.x/a_(b).')))
    expect(tree).toContain('https://e.x/wiki/Moss_(plant)"')
    expect(tree).toContain('https://e.x/a_(b)"')
  })
  test('links in code are no links, closed or not', () => {
    for (const text of ['~~~js\nhandlers[name](event)\n~~~', '```js\nhandlers[name](event)', 'Words\n\n    handlers[name](event)\n\nWords', '- one\n\n      f[a](b)', '## Run it\n    f[a](b)', '1. a\n## Next\n\n    f[a](b)', '1. Do\n   - or\n\n   Then:\n\n       f[a](b)', '```md\na\n    ```\n    [x](a.ts)\n    ```\n[y](b.ts)\n```']) expect(at(text), text).toBe(text)
    expect(at('- one\n\n  [x](a.ts)')).toBe('- one\n\n  [x](file:///shop/a.ts)')
    for (const list of ['-\tfirst\n\n\t', '1. a\n  1. b\n    1. c\n\n      ', '1. a\n   ```js\n   x\n    ```\n2. ', '1. a\n   - b\n\n     more\n   - ']) expect(at(`${list}[x](a.ts)`), list).toBe(`${list}[x](file:///shop/a.ts)`)
    expect(at('- one\n    - [x](a.ts)')).toBe('- one\n    - [x](file:///shop/a.ts)')
  })
  test('a link leads where it says, or shows where it would', () => {
    expect(at('[x](img/icon@2x.png)')).toBe('[x](file:///shop/img/icon@2x.png)')
    expect(at('[x](icon@2x.png)')).toBe('[x](file:///shop/icon@2x.png)')
    expect(at('[x](logo@dark.png)')).toBe('[x](file:///shop/logo@dark.png)')
    for (const target of ['127.0.0.1:3000', 'www.e.x', 'example.com', 'example.com/a', 'notes#top', 'pat@example.com', 'docs.example.dev/guide', 'example.io/x', 'docs.example.dev', 'shop.example.app', 'example.dev:3000']) expect(at(`[x](${target})`), target).toBe(`[x\\] (\`${target}\`)`)
  })
  const LINKED = `See [one](a.ts).\n\n${TABLE}\n\nThen [two](b.ts) and [three](/till/c.ts).`
  const led = (root: string) => [`Then [two](file://${root}/b.ts) and [three](file:///till/c.ts) (\`/till/c.ts\`).`]
  const LOST = ['Then [two\\] (`b.ts`) and [three](file:///till/c.ts) (`/till/c.ts`).']
  test('a link opens while the chat stays in one folder', async ($, on) => {
    const app = world(on)
    await begin($, app)
    // Nothing is known yet: the address is there to read.
    expect(words(await drawn($, message(LINKED)))).toEqual(LOST)
    await turn($)
    // From the first turn on it is, so a reply's words don't change once it is written.
    expect(words(await drawn($, message(LINKED)))).toEqual(led('/shop'))
    await writes($, LINKED)
    await turn($)
    expect(words(await drawn($, message(LINKED)))).toEqual(led('/shop'))
    // Kept with the chat itself, once.
    expect(app.kept).toEqual(['home'])
  })
  test('after a move no reply can be told from another, so all show the path', async ($, on) => {
    const app = world(on)
    await begin($, app)
    await turn($)
    await writes($, LINKED)
    app.root = '/other'
    expect(words(await drawn($, message(LINKED)))).toEqual(LOST)
    // Back again with a reply written over there.
    await writes($, LINKED)
    app.root = '/shop'
    expect(words(await drawn($, message(LINKED)))).toEqual(LOST)
    await turn($)
    expect(words(await drawn($, message(LINKED)))).toEqual(LOST)
    expect(app.kept).toEqual(['home', 'home'])
  })
  test('a move with no such link in between does no harm', async ($, on) => {
    const app = world(on)
    await begin($, app)
    await turn($)
    app.root = '/other'
    for (const text of ['See [c](/till/c.ts).', 'See [d](https://b.c).', 'No link', '`[a](a.ts)`']) await writes($, text)
    app.root = '/shop'
    expect(words(await drawn($, message(LINKED)))).toEqual(led('/shop'))
  })
  test('a helper in a folder of its own counts as a second folder', async ($, on) => {
    const app = world(on)
    await begin($, app)
    await turn($)
    await writes($, LINKED, { agentId: 'helper' })
    expect(words(await drawn($, message(LINKED)))).toEqual(led('/shop'))
    app.cwd = '/copy'
    await writes($, LINKED, { agentId: 'helper' })
    expect(words(await drawn($, message(LINKED)))).toEqual(LOST)
  })
  test('a chat with such links from before is never certain', async ($, on) => {
    const app = world(on)
    app.messages = [{ role: 'user', text: 'Hi' }, { role: 'assistant', text: LINKED }]
    await begin($, app)
    await turn($)
    expect(words(await drawn($, message(LINKED)))).toEqual(LOST)
  })
  test('nor is one whose beginning can\'t be seen any more', async ($, on) => {
    const app = world(on)
    app.messages = [{ role: 'user', text: 'A summary of all that was said before' }, { role: 'user', text: 'Go on' }]
    await $.classic.SessionStart({ source: 'resume' } as never)
    await begin($, app)
    await turn($)
    expect(app.kept).toEqual(['home'])
    expect(words(await drawn($, message(LINKED)))).toEqual(LOST)
  })
  test('a new chat is, whatever stands beside its first message', async ($, on) => {
    const app = world(on)
    app.messages = [{ role: 'user', text: 'A note from the app' }, { role: 'user', text: 'Go on' }]
    await $.classic.SessionStart({ source: 'startup' } as never)
    await begin($, app)
    await turn($)
    expect(words(await drawn($, message(LINKED)))).toEqual(led('/shop'))
  })
  for (const [name, who] of [['a helper', { agentId: 'helper' }], ['the chat itself', {}]] as const) test(`a link that ${name} wrote before the folder was noted leaves it unknown`, async ($, on) => {
    const app = world(on, { prefs: { isOn: false } })
    await $.classic.SessionStart({ source: 'startup' } as never)
    await begin($, app)
    // The chat moves away and back again.
    app.root = app.cwd = '/other'
    await writes($, LINKED, who)
    expect(app.kept).toEqual([])
    app.root = app.cwd = '/shop'
    await app.store.set('prefs', { isOn: true, startsHidden: false })
    await app.clock.advance(30_000)
    await turn($)
    expect(app.kept).toEqual(['home'])
    expect(words(await drawn($, message(LINKED)))).toEqual(LOST)
  })
  test('the same first message twice is no new chat', async ($, on) => {
    const app = world(on)
    app.messages = [{ role: 'user', text: 'Go on' }, { role: 'user', text: 'Go on' }]
    await begin($, app)
    await turn($)
    expect(words(await drawn($, message(LINKED)))).toEqual(LOST)
  })
  test('nothing is kept in a terminal, nor while the mod is off', async ($, on) => {
    const app = world(on, { prefs: { isOn: false } })
    await turn($)
    await writes($, LINKED)
    await begin($, app)
    await turn($)
    await writes($, LINKED)
    expect(app.kept).toEqual([])
  })
  test('only the folder the chat is in now is ever led to', () => {
    expect([startOf('/shop', '/shop'), startOf('/etc', '/shop'), startOf('', '/shop'), startOf(null, '/shop'), startOf('', '')]).toEqual(['/shop', '', '', '', ''])
    expect(['[a](a.ts)', '[a](a.ts:3)', '[a](../a.ts)', '[a](/a.ts)', '[a](https://b.c)', '[a](mailto:a@b.c)', '[a](run.sh)'].map(text => [isBound(text), isLed(text)])).toEqual([[true, true], [true, true], [true, true], [false, true], [false, false], [false, false], [false, false]])
  })
  test('code under a list line is code, wherever it stands', () => {
    const inside = '```md\n[x](a.ts)\n\n$E=mc^2$ [y](b.ts)\n```'
    for (const above of ['1. Put this in the file:', '- a', '- a\n  - b', '- a\n\n  more words']) {
      expect(withFullLinks(`${above}\n${inside}\n2. Then [z](c.ts)`, '/shop'), above).toBe(`${above}\n${inside}\n2. Then [z](file:///shop/c.ts)`)
      expect(withFullLinks(`${above}\n${inside.replace(/^/gm, '> ')}\n\n[z](c.ts)`, '/shop'), above).toBe(`${above}\n${inside.replace(/^/gm, '> ')}\n\n[z](file:///shop/c.ts)`)
    }
    expect(withFullLinks(`- a\n  - b\n  ${inside.replace(/\n/g, '\n  ')}\n- [z](c.ts)`, '/shop')).toBe(`- a\n  - b\n  ${inside.replace(/\n/g, '\n  ')}\n- [z](file:///shop/c.ts)`)
  })
  test('mail is no file, whatever its country', () => {
    for (const mail of ['pat@example.rs', 'user@host.sh', 'bob@corp.md', 'me@mail.py']) expect(withFullLinks(`[x](${mail})`, '/shop')).toBe(`[x\\] (\`${mail}\`)`)
  })
  test('a cell with such a link keeps its lines, its side and its first letters', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const tree = await (turn($).then(() => drawn($, message('| File | Size |\n| --- | ---: |\n| [a](a.ts)<br>[b](b.ts) | 1. [c](c.ts) |\n| `x<br>y` [d](d.ts) | >5 [e](e.ts) |'))))
    expect(words(tree)).toEqual(['[a](file:///shop/a.ts)  \n[b](file:///shop/b.ts)', '1\\. [c](file:///shop/c.ts)', '`x<br>y` [d](file:///shop/d.ts)', '\\>5 [e](file:///shop/e.ts)'])
    const cells = partsOf(tree).filter(part => part.type === 'Box' && (part.children ?? []).some(child => (child as Part).type === 'Markdown'))
    expect(cells.map(part => part.props.justifyContent)).toEqual(['flex-start', 'flex-end', 'flex-start', 'flex-end'])
  })
  test('copying a table, a list or code gives what Claude wrote', async ($, on) => {
    const app = world(on)
    await begin($, app)
    const cards: Record<string, string> = { 'Copy this table': '| a | b |\n| --- | --- |\n| $x^2 + \\alpha$ | 2 |', 'Copy this list': '- [x] Show $x^2 + \\alpha$\n- [ ] More' }
    for (const [label, source] of Object.entries(cards)) {
      const ui = await $.ui.mount(message(source))
      const tree = JSON.parse(JSON.stringify(await ui.drawn())) as Part
      const button = find(tree, label)
      expect(JSON.stringify(tree)).toContain('x² + α')
      await ui.press({ key: String(button.key ?? button.props.key) })
      expect(app.copied.at(-1)).toBe(source)
      await ui.unmount()
    }
  })
  test('words in brackets on a line of their own are no formula', () => {
    const read = (text: string) => extraAt([text], 0, { charts: true, maths: true, alerts: true, tasks: true })
    expect(read('\\[Your Name\\]')).toBeUndefined()
    expect(read('\\[a = b\\]')?.part).toMatchObject({ kind: 'maths' })
  })
  test('a lone dash after a gap is no task yet', () => {
    const read = (text: string) => extraAt(text.split('\n'), 0, { charts: true, maths: true, alerts: true, tasks: true })
    expect(read('- [x] one\n\n-')).toMatchObject({ part: { tasks: [{ text: 'one' }] } })
  })
})

describe('files of a change', () => {
  test('are each there once', () => {
    const renamed = changeIn('diff --git a/p.ts b/q.ts\nsimilarity index 90%\nrename from p.ts\nrename to q.ts\n--- a/p.ts\n+++ b/q.ts\n@@ -1 +1 @@\n-a\n+b')!
    expect(renamed).toMatchObject({ path: 'q.ts', added: 1, removed: 1 })
    expect(renamed.hunks).toHaveLength(1)
  })
  test('are named also where no line of them is shown', () => {
    const change = changeIn('diff --git a/x.sh b/x.sh\nold mode 100644\nnew mode 100755\ndiff --git a/empty.txt b/empty.txt\nnew file mode 100644\nindex 000..e69\ndiff --git a/y.ts b/y.ts\n--- a/y.ts\n+++ b/y.ts\n@@ -1 +1 @@\n-a\n+b')!
    expect(change.path).toBe('3 files')
    expect(change.hunks.map(hunk => hunk.head)).toEqual([expect.stringContaining('x.sh'), expect.stringContaining('empty.txt'), 'y.ts'])
  })
  test('stay apart where the counts are too high', () => {
    const change = changeIn('--- a/x.ts\n+++ b/x.ts\n@@ -1,9 +1,9 @@\n-a\n+b\n--- a/y.ts\n+++ b/y.ts\n@@ -1 +1 @@\n-c\n+d')!
    expect(change).toMatchObject({ path: '2 files', added: 2, removed: 2 })
  })
  test('one whose names are missing keeps its lines', () => {
    const change = changeIn('diff --git a/x b/x\n@@ -1 +1 @@\n-a\n+b\n--- a/y\n+++ b/y\n@@ -1 +1 @@\n-c\n+d')!
    expect(change.hunks.map(hunk => hunk.head)).toEqual(['x', 'y'])
  })
  test('sent as a mail is one, and only its own lines count', () => {
    const mail = 'From 1a2b3c Mon Sep 17 00:00:00 2001\nSubject: [PATCH] Fix it\n\n---\n x.ts | 2 +-\n 1 file changed\n\ndiff --git a/x.ts b/x.ts\n--- a/x.ts\n+++ b/x.ts\n@@ -1 +1 @@\n-a\n+b\n-- \n2.39.0'
    expect(changeIn(mail)).toMatchObject({ path: 'x.ts', added: 1, removed: 1 })
    expect(changeIn(`${mail}\n\n${mail.replaceAll('x.ts', 'y.ts')}`)).toMatchObject({ path: '2 files', added: 2, removed: 2 })
  })
  test('the first may have no place given', () => {
    expect(changeIn('--- a/y.ts\n+++ b/y.ts\n-old\n+new\ndiff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b')).toMatchObject({ path: '2 files', added: 2, removed: 2 })
  })
  test('words before the first are none', () => {
    expect(changeIn('commit 1a2b3c\nAuthor: Pat\n\n    Fix it\n\ndiff --git a/x.ts b/x.ts\n--- a/x.ts\n+++ b/x.ts\n@@ -1 +1 @@\n-a\n+b')!.path).toBe('x.ts')
  })
})

describe('keeping skins', () => {
  test('a shared one with a changed colour does not take the name of the person\'s own', async ($, on) => {
    const app = world(on, { prefs: { tint: { role: 'accent', color: '#0a7f5a', skin: 'own-shared' } } })
    app.store.set('skins', [skin('Moss', 'own-1')])
    app.files['/shop/.claude/look.json'] = sharedText(skin('Moss', 'own-shared'))
    await begin($, app)
    const ui = await $.ui.mount(pane())
    await ui.press({ key: 'group-colour' })
    await ui.input({ key: 'keep', text: 'Moss' })
    expect(app.toasts.at(-1)).toBe('That name is taken. Try another.')
    expect(app.store.get('skins')).toEqual([skin('Moss', 'own-1')])
    await ui.unmount()
  })
  test('a skin called "new dawn" is put on, not made', async ($, on) => {
    const app = world(on)
    app.store.set('skins', [skin('New Dawn', 'own-1')])
    await begin($, app)
    expect(await look($, 'new dawn')).toContain('New Dawn')
  })
  test('names in any letters are found', async ($, on) => {
    const app = world(on)
    app.store.set('skins', [skin('सुबह', 'own-1'), skin('夜', 'own-2')])
    await begin($, app)
    expect(await look($, '夜')).toContain('夜')
  })
})

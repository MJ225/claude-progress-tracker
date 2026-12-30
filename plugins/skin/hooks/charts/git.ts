// Git graphs, read from the top down: a line for each branch on the left, and what each commit is called on the right,
// where no line can cross it.
import type { Hex } from '../color'
import { box, cut, dot, inkFor, n, outline, part, path, plural, wash, wide, words } from './pen'
import type { Drawn, Pen } from './pen'
import { plain } from './source'
import type { Script } from './source'

type Commit = { id: string; branch: string; parents: Commit[]; tag: string; kind: 'commit' | 'merge' | 'pick'; type: string; isNamed: boolean }

const NAME = '("[^"]*"|\'[^\']*\'|[^\\s:]+)'

export function drawGit(pen: Pen, { head, lines, settings }: Script): Drawn {
  const branches: string[] = []
  const heads = new Map<string, Commit | undefined>()
  const commits: Commit[] = []
  let now = /mainBranchName['"]?\s*:\s*['"]?([\w./-]+)/.exec(settings)?.[1] ?? 'main'
  const begin = (name: string) => {
    branches.push(name)
    heads.set(name, commits.length > 0 ? heads.get(now) : undefined)
    now = name
  }
  begin(now)
  const rest = head.replace(/^\s*(LR|TB|BT)?\s*:?/, '')
  const set = (line: string, name: string) => plain(new RegExp(`\\b${name}:\\s*${NAME}`).exec(line)?.[1] ?? '')
  const add = (line: string, kind: Commit['kind'], parents: (Commit | undefined)[], fallback: string) => {
    const id = set(line, 'id')
    commits.push({ id: id || set(line, 'msg') || fallback, branch: now, parents: parents.filter(one => one !== undefined), tag: set(line, 'tag'), kind, type: set(line, 'type').toUpperCase(), isNamed: id !== '' })
    heads.set(now, commits.at(-1))
  }
  for (const line of [rest, ...lines].map(one => one.trim()).filter(one => one !== '')) {
    const [, word, first] = new RegExp(`^(commit|branch|checkout|switch|merge|cherry-pick)\\b\\s*${NAME}?`).exec(line) ?? []
    const name = plain(first ?? '')
    if (word === 'commit') add(line, 'commit', [heads.get(now)], /^commit\s+"/.test(line) ? name : `Commit ${commits.length + 1}`)
    else if (word === 'branch' && name !== '' && !heads.has(name)) begin(name)
    else if ((word === 'checkout' || word === 'switch') && heads.has(name)) now = name
    else if (word === 'merge' && heads.get(name) && name !== now) add(line, 'merge', [heads.get(now), heads.get(name)], `Merge ${name}`)
    else if (word === 'cherry-pick') {
      const picked = commits.find(commit => commit.id === set(line, 'id'))
      if (!picked) return null
      add(line.replace(/\bid:\s*("[^"]*"|\S+)/, ''), 'pick', [heads.get(now)], `Copy of ${picked.id}`)
    } else return null
  }
  const used = branches.filter(name => commits.some(commit => commit.branch === name))
  if (commits.length === 0 || commits.length > 48 || used.length > 7) return null
  const { paint } = pen
  const [lane, step] = [22, 30]
  const x = (name: string) => 12 + used.indexOf(name) * lane
  const color = (name: string): Hex => pen.color(used.indexOf(name))
  const y = (commit: Commit) => commits.indexOf(commit) * step + 14
  const left = used.length * lane + 14
  const links = commits.flatMap((commit, at) => commit.parents.map((from, place) => {
    const [x1, y1, x2, y2] = [x(from.branch), y(from), x(commit.branch), y(commit)]
    // A new branch leaves its parent's line at once; one that comes back runs down its own first.
    const isBack = place === 1
    const line = x1 === x2 ? `M${x1} ${n(y1)}V${n(y2)}`
      : isBack ? `M${x1} ${n(y1)}V${n(y2 - step)}C${x1} ${n(y2 - step / 3)} ${x2} ${n(y2 - (step * 2) / 3)} ${x2} ${n(y2)}`
      : `M${x1} ${n(y1)}C${x1} ${n(y1 + (step * 2) / 3)} ${x2} ${n(y1 + step / 3)} ${x2} ${n(y1 + step)}V${n(y2)}`
    return part(at, commits.length, path(line, outline(color(isBack ? from.branch : commit.branch), 2.5)), 'trace')
  }))
  let right = left
  const seen = new Set<string>()
  const rows = commits.map((commit, at) => {
    const own = color(commit.branch)
    const mark = commit.kind === 'merge' ? dot(x(commit.branch), y(commit), 6, `fill="${paint.card}" stroke="${own}" stroke-width="3"`)
      : commit.type === 'HIGHLIGHT' ? box(x(commit.branch) - 6.5, y(commit) - 6.5, 13, 13, 3, `fill="${own}" stroke="${paint.card}" stroke-width="1.5"`)
      : dot(x(commit.branch), y(commit), 6, `fill="${own}" stroke="${paint.card}" stroke-width="1.5"`)
        + (commit.type === 'REVERSE' ? path(`M${x(commit.branch) - 2.5} ${n(y(commit) - 2.5)}l5 5m0 -5l-5 5`, outline(paint.card, 1.6)) : '')
    let from = left
    const label = (text: string, isSolid: boolean) => {
      const short = cut(text, 130, 11, true)
      const ground = isSolid ? wash(paint, own, 0.18) : paint.card
      const size = wide(short, 11, true) + 14
      const drawn = box(from, y(commit) - 9, size, 18, isSolid ? 9 : 4, `fill="${ground}" stroke="${own}" stroke-width="1"`) + words(from + 7, y(commit), short, { size: 11, bold: true, color: inkFor(own, ground) })
      from += size + 8
      return drawn
    }
    // A branch is named at its first commit.
    const branch = seen.has(commit.branch) ? '' : label(commit.branch, true)
    seen.add(commit.branch)
    const tag = commit.tag === '' ? '' : label(commit.tag, false)
    const name = cut(commit.id, Math.max(40, pen.room - from - 4))
    const text = words(from, y(commit), name, { color: commit.isNamed || commit.kind === 'merge' ? paint.text : paint.quiet })
    right = Math.max(right, from + wide(name))
    return part(at, commits.length, mark + branch + tag + text)
  })
  if (right > pen.room + 1) return null
  return {
    body: links.join('') + rows.join(''), width: right + 2, height: commits.length * step, count: plural(commits.length, 'commit'),
    say: commits.map(commit => `${commit.id} on ${commit.branch}${commit.tag === '' ? '' : `, tagged ${commit.tag}`}`).join('. '),
  }
}

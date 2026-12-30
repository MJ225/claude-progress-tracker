// The app and the Mac, faked: what the mod asks of them is answered here and written down.
import { mock } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, RenderComponent } from 'claude-code'

const RAN = { stderr: '', isStdoutTruncated: false, isStderrTruncated: false }
export const NOON = Date.UTC(2026, 11, 30, 12, 0)
const at = (minutes: number) => new Date(NOON + minutes * 60_000).toISOString()

/** Memory 62%, the 5-hour limit 41% with 2 h 43 m left, the week 30%. */
export const USAGE = {
  context: { percent: 62, windowTokens: 200_000, usedTokens: 124_000 },
  rateLimits: [
    { kind: 'five_hour', percentUsed: 41, resetsAt: at(163) },
    { kind: 'seven_day', percentUsed: 30, resetsAt: at(3 * 1440) },
  ],
}

/** The strip starts open here, so that tests can look at it; `startsHidden: undefined` gives what a person gets. */
export function world(on: On, given: Record<string, unknown> = {}) {
  const stored: Record<string, unknown> = { ...given, prefs: { startsHidden: false, ...(given.prefs as object | undefined) } }
  const clock = mock.clock(on, { now: NOON })
  const noted = new Map<string, unknown>(Object.entries(stored))
  let write: (...all: unknown[]) => unknown = () => undefined
  const seen = {
    /** The chat's own folder. */
    root: '/shop',
    /** The one a helper works in. */
    cwd: '/shop',
    clock,
    store: {
      get: (key: string) => noted.get(key),
      /** A write from another chat. */
      set: (key: string, value: unknown) => {
        noted.set(key, value)
        return write({}, { key, value }, () => undefined)
      },
    },
    /** The app's own setting, the Mac's, and what else the Mac says. */
    app: 'light' as string,
    mac: 'light' as string,
    still: false,
    day: false,
    ran: [] as string[][],
    themes: [] as Record<string, unknown>[],
    cleared: 0,
    refusesStyle: false,
    refusesBackdrop: false,
    copied: [] as string[],
    toasts: [] as string[],
    /** Values kept with the chat itself. */
    kept: [] as string[],
    /** The calls something was noted for. */
    notedFor: [] as string[],
    commands: [] as string[],
    opened: [] as string[],
    compacted: 0,
    messages: [] as unknown[],
    files: {} as Record<string, string>,
    /** Paths that are links to somewhere else. */
    links: new Set<string>(),
    tools: [] as string[],
    asked: [] as string[],
    usage: USAGE as unknown,
    /** What a tool gives back, and how long it takes. */
    result: { result: {} } as unknown,
    tookMs: 0,
    surfaces: ['desktop'] as string[],
  }
  // The kit's own store, with each write also noted for the tests to read.
  type Hook = (...all: unknown[]) => unknown
  const register = on as unknown as (event: string, hook: Hook) => void
  const listen = (event: string, hook: Hook) => {
    if (event !== 'store.set') return register(event, hook)
    write = hook
    register(event, async (...all) => {
      const done = await hook(...all)
      const { key, value } = all[1] as { key: string; value: unknown }
      if ((done as { value?: { isSet?: boolean } } | undefined)?.value?.isSet !== false) noted.set(key, value)
      return done
    })
  }
  mock.store(listen as never, stored)
  on('session.cwd', () => ({ value: seen.cwd }) as never)
  on('session.root', () => ({ value: seen.root }) as never)
  on('session.messages', () => ({ value: seen.messages }) as never)
  on('fs.read', (_, e) => {
    const text = seen.files[(e as unknown as { path: string }).path]
    if (text === undefined) throw new Error('no such file')
    return { value: text } as never
  })
  on('fs.write', (_, e) => {
    const { path, text, ifVersion } = e as unknown as { path: string; text: string; ifVersion?: number }
    if (seen.links.has(path)) throw new Error('a link')
    const isSet = ifVersion === undefined || ifVersion === (seen.files[path]?.length ?? 0)
    if (isSet) seen.files[path] = text
    return { value: ifVersion === undefined ? undefined : { isSet, version: seen.files[path]!.length } } as never
  })
  // A file's version is its length here.
  on('fs.stat', (_, e) => ({ value: { version: seen.files[(e as unknown as { path: string }).path]?.length } }) as never)
  on('tool.register', (_, e) => {
    seen.tools.push(e.name)
    return { value: { tool: `mcp__skin__${e.name}` } } as never
  })
  on('prompt.submit', (_, e) => {
    seen.asked.push(e.text)
    return { text: e.text }
  })
  on('env.get', () => ({ value: '/home/tester' }) as never)
  on('process.run', (_, e) => {
    const argv = [...(e as unknown as { argv: string[] }).argv]
    seen.ran.push(argv)
    const line = argv.join(' ')
    const stdout = argv[0] === '/usr/bin/grep'
      ? seen.app === '' ? '' : `"userThemeMode": "${seen.app}"\n`
      : line.endsWith('AppleInterfaceStyle') ? (seen.mac === 'dark' ? 'Dark\n' : '')
      : line.endsWith('reduceMotion') ? (seen.still ? '1\n' : '0\n')
      : line.endsWith('AppleICUForce24HourTime') ? (seen.day ? '1\n' : '')
      : line.endsWith('AppleICUForce12HourTime') ? (seen.day ? '' : '1\n') : ''
    return { value: { ...RAN, stdout, exitCode: stdout === '' ? 1 : 0 } } as never
  })
  on('theme.set', (_, e) => {
    if (seen.refusesStyle && 'style' in e) throw new Error('style: not known here')
    if (seen.refusesBackdrop && 'backdrop' in e) throw new Error('backdrop: not known here')
    seen.themes.push(e as never)
    return { value: { isDrawn: true, requestId: 'theme' } } as never
  })
  on('theme.clear', () => {
    seen.cleared += 1
    return { value: { isDrawn: true, requestId: 'theme' } } as never
  })
  on('command.register', (_, e) => {
    seen.commands.push(e.name)
    return { value: { command: e.name } } as never
  })
  on('session.surfaces', () => ({ value: seen.surfaces }) as never)
  on('session.usage', () => ({ value: seen.usage }) as never)
  on('session.compact', () => {
    seen.compacted += 1
    return { skip: 'only a test' } as never
  })
  on('session.measure', (_, e) => ({ changed: e.changed }) as never)
  on('ui.copy', (_, e) => {
    seen.copied.push(e.text)
    return { value: { isCopied: true } } as never
  })
  on('ui.toast', (_, e) => {
    seen.toasts.push(String((e as { text?: string }).text))
    return { value: undefined } as never
  })
  on('ui.open', (_, e) => {
    seen.opened.push(e.id)
    return { value: { isPlaced: true } } as never
  })
  on('ui.log', () => ({ value: undefined }) as never)
  on('tool.run', async () => {
    if (seen.tookMs > 0) await clock.sleep(seen.tookMs)
    return seen.result as never
  })
  on('state.set', (_, e, next) => {
    const { ref, lasts } = e as unknown as { ref?: { key?: string }; key?: string; lasts?: string }
    const { key: name, id } = { ...(e as object), ...ref } as { key?: string; id?: string }
    if (name === 'ran') seen.notedFor.push(String(id))
    if (lasts !== undefined) seen.kept.push(String(ref?.key ?? (e as unknown as { key?: string }).key))
    return next(e)
  })
  on('classic.SessionStart', () => ({}) as never)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.attach', (_, e) => ({ clientId: e.clientId }))
  on('turn.complete', (_, e) => ({ text: e.answer }) as never)
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  return seen
}

/** Opens a chat in the desktop app and lets the late work finish. */
export async function begin($: Engine, app: ReturnType<typeof world>) {
  await $.session.start({ cwd: '/', surface: null, isInteractive: false })
  await app.clock.advance(1)
}

export const mountOf = (component: RenderComponent, props: Record<string, unknown>, requestId = 'one') =>
  ({ plugin: 'skin', component, surface: 'desktop', requestId, props }) as never

export const call = (tool: string, input: unknown, output: unknown, over: Record<string, unknown> = {}) => ({
  tool_use_id: 'c1', tool, input, output, isRunning: false, isErrored: false, isInterrupted: false, ...over,
})
export const row = (tool: string, input: unknown, output: unknown, over: Record<string, unknown> = {}) =>
  mountOf('ToolUse', call(tool, input, output, over), String(over.tool_use_id ?? 'c1'))
/** Claude writes a reply, as the app files it. */
export const writes = ($: Engine, text: string, more: Record<string, unknown> = {}) =>
  $.session.append({ message: { type: 'assistant', role: 'assistant', content: [{ type: 'text', text }] }, door: 'response', origin: { kind: 'model', model: 'any' }, uuid: `row-${text.length}`, ...more } as never)

export const message = (text: string, requestId = 'm1') => mountOf('AssistantMessage', { text, isFirstOfReply: true }, requestId)
export const band = (over: Record<string, unknown> = {}) =>
  mountOf('AbovePrompt', { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 110, scroll: { offset: 0, bodyRows: 20 }, view: {}, ...over })
export const beside = (over: Record<string, unknown> = {}) =>
  mountOf('BesidePrompt', { maxColumns: 20, floatRows: 10, floatColumns: 100, isWorking: false, view: {}, ...over })
export const pane = (over: Record<string, unknown> = {}) =>
  mountOf('Pane', { title: 'Skin', isFocused: false, bodyColumns: 56, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, ...over }, 'look')

export type Part = { type: string; key?: string; props: Record<string, unknown>; children?: unknown[] }
export function partsOf(tree: unknown): Part[] {
  if (typeof tree !== 'object' || tree === null) return []
  if (Array.isArray(tree)) return tree.flatMap(partsOf)
  const part = tree as Part
  part.props ??= {}
  return [part, ...partsOf(part.children ?? [])]
}
export function wordsOf(tree: unknown): string {
  if (typeof tree === 'string') return tree
  if (Array.isArray(tree)) return tree.map(wordsOf).join(' ')
  if (typeof tree !== 'object' || tree === null) return ''
  return wordsOf((tree as Part).children ?? []).replace(/ {2,}/g, ' ')
}

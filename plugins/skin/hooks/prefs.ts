// All that can be set: its first value, what counts as valid, and its words in the panel.
import type { Prefs, Room, Tint } from '../types'
import { isHex } from './color'
import { isOwnId, SKINS } from './skins'

export const DEFAULTS: Prefs = {
  isOn: true, skin: SKINS[0]!.id, hasColors: true, hasMono: true, hasStrip: true, startsHidden: true, hasTimeLeft: true, hasCompact: true,
  tables: 'card', hasCopy: true, foldsCode: true, foldsCalls: true, opensGroups: false, isCalm: false, tint: null,
  hasCharts: true, hasChartNote: true, hasMaths: true, hasAlerts: true, hasCommands: true, code: 'skin', hasLetters: false,
}
export const FIRST_ROOM: Room = { mode: 'light', isStill: false, isTwelveHour: true }

export const ROLES: readonly { role: Tint['role']; name: string }[] = [
  { role: 'accent', name: 'Accent' }, { role: 'run', name: 'Commands' }, { role: 'read', name: 'Reads' }, { role: 'change', name: 'Edits' },
  { role: 'find', name: 'Searches' }, { role: 'web', name: 'Web' }, { role: 'service', name: 'Connectors' }, { role: 'rest', name: 'The rest' },
]
export const roleName = (role: Tint['role']) => ROLES.find(one => one.role === role)!.name.toLowerCase()

/** The settings with more than two choices, and the word on the button for each. */
export const CHOICES: { [K in 'tables' | 'code']: Record<Prefs[K], string> } = {
  tables: { card: 'Card', select: 'Text', plain: 'Off' },
  code: { skin: 'Skin', red: 'Red', app: 'Off' },
}

/** The choice a click moves on to: the one after this, and after the last the first. */
export function choiceAfter<T extends string>(words: Record<T, string>, now: T): T {
  const all = Object.keys(words) as T[]
  return all[all.indexOf(now) + 1] ?? all[0]!
}
const isChoice = <T extends string>(words: Record<T, string>, one: unknown): one is T => typeof one === 'string' && Object.hasOwn(words, one)

/** Other names that a stored choice may go by. */
const SAME_AS: Record<string, string> = { text: 'select', off: 'plain', edit: 'change', search: 'find', connector: 'service', other: 'rest' }
const nowCalled = (name: unknown) => (typeof name === 'string' && Object.hasOwn(SAME_AS, name) ? SAME_AS[name] : name)

/** What was stored, with anything missing or odd put back to how it starts. */
export function asPrefs(stored: unknown): Prefs {
  const from = (typeof stored === 'object' && stored !== null ? stored : {}) as Partial<Record<keyof Prefs, unknown>>
  const prefs = { ...DEFAULTS }
  for (const key of Object.keys(DEFAULTS) as (keyof Prefs)[])
    if (typeof DEFAULTS[key] === 'boolean' && typeof from[key] === 'boolean') Object.assign(prefs, { [key]: from[key] })
  // One of the person's own may have been made in another chat a moment ago, so a name not known here stays.
  if (SKINS.some(skin => skin.id === from.skin) || isOwnId(from.skin)) prefs.skin = from.skin as string
  const tables = nowCalled(from.tables)
  if (isChoice(CHOICES.tables, tables)) prefs.tables = tables
  if (isChoice(CHOICES.code, from.code)) prefs.code = from.code
  const tint = from.tint as Partial<Tint & { skin: string }> | null | undefined
  const role = ROLES.find(one => one.role === nowCalled(tint?.role))?.role
  if (tint && role && isHex(tint.color)) prefs.tint = { role, color: tint.color, skin: typeof tint.skin === 'string' ? tint.skin : prefs.skin }
  return prefs
}

export function asRoom(stored: unknown): Room {
  const from = (typeof stored === 'object' && stored !== null ? stored : {}) as Partial<Record<keyof Room, unknown>>
  return {
    mode: from.mode === 'dark' ? 'dark' : 'light',
    isStill: from.isStill === true,
    isTwelveHour: from.isTwelveHour !== false,
  }
}

type Switch = { [K in keyof Prefs]: Prefs[K] extends boolean ? K : never }[keyof Prefs]
export type Setting = { key: Exclude<Switch, 'isOn'>; name: string; about: string } | { key: 'tables' | 'code' | 'here'; name: string; about: string }
export type Group = { id: string; name: string; settings: readonly Setting[] }

export const GROUPS: readonly Group[] = [
  {
    id: 'app', name: 'Window', settings: [
      { key: 'hasColors', name: 'Skin the whole window', about: 'Off, only the cards and the usage strip have the skin. One for light or dark alone still sets that.' },
      { key: 'hasMono', name: 'Even-width letters', about: 'Chats and tool rows set like code. A skin with letters of its own keeps those.' },
      { key: 'isCalm', name: 'Keep still', about: 'No movement, and even a failed tool call waits for you to open it.' },
      { key: 'here', name: 'Only in this folder', about: 'The skin you pick is for this folder. Your other chats keep the usual one.' },
    ],
  },
  {
    id: 'usage', name: 'Usage', settings: [
      { key: 'hasStrip', name: 'Show usage', about: 'Memory, 5 hours and week. Off, the icon goes as well.' },
      { key: 'startsHidden', name: 'Begin folded away', about: 'New chats have just the icon, until you click it.' },
      { key: 'hasTimeLeft', name: 'Reset times', about: 'How long until a limit starts over, or when you may hit it first.' },
      { key: 'hasCompact', name: 'Compact in one click', about: 'Has Claude sum up the chat so far, which makes room for more.' },
    ],
  },
  {
    id: 'replies', name: 'Replies', settings: [
      { key: 'tables', name: 'Tables', about: 'With Text you can drag over the words. Off leaves them to the app.' },
      { key: 'hasCopy', name: 'Copy icons', about: 'Take a whole table, code block or change with one click.' },
      { key: 'foldsCode', name: 'Shorten long code', about: 'You see the top of it, and the rest when you ask.' },
    ],
  },
  {
    id: 'tools', name: 'Tools', settings: [
      { key: 'foldsCalls', name: 'Bundle look-ups', about: 'Reads and searches that follow each other become one card.' },
      { key: 'opensGroups', name: 'Unfold bundles', about: 'You see each call in them without a click.' },
    ],
  },
  {
    id: 'pictures', name: 'Charts', settings: [
      { key: 'hasCharts', name: 'Draw charts', about: 'Off leaves them to the app.' },
      { key: 'hasChartNote', name: 'Let Claude know', about: 'Off, Claude draws a chart only if you ask for one.' },
      { key: 'hasMaths', name: 'Set formulas', about: 'Fractions, roots and Greek letters as in a textbook.' },
    ],
  },
  {
    id: 'extras', name: 'Extras', settings: [
      { key: 'hasAlerts', name: 'Boxes for notes and to-dos', about: 'A warning stands out, and a list shows how far along it is.' },
      { key: 'hasCommands', name: 'Tidy command answers', about: 'Lines up what /cost, /context and others print.' },
      { key: 'code', name: 'Code among words', about: 'The colour of `names` like this one. Off leaves them to the app.' },
      { key: 'hasLetters', name: 'Letters, not symbols', about: 'Tools and alerts are marked with a letter each.' },
    ],
  },
  { id: 'colour', name: 'Recolour', settings: [] },
]

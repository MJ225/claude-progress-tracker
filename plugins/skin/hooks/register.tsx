import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Here, OwnSkin, Panel, Prefs, Ran, Room, Usage } from '../types'
import { changeOf, isFields, kindOf, pathOf, textOf } from './calls'
import { lookOf, show } from './draw'
import type { Acts, Look } from './draw'
import { commandCard, piecesOf } from './commands'
import { isBound, isLed, startOf } from './home'
import { busy } from './icons'
import type { Busy } from './icons'
import { CHART_NOTE, isTold } from './note'
import { open, opened } from './open'
import { asSkins, builtFrom, cleanName, isTaken, MOST, sharedIn, sharedText, SKIN_TOOL, takenIn, tinted, withSkin } from './own'
import { fateFrom, fateOf, nextTurn, noteFate } from './fate'
import { panelPage, typedColor } from './panel'
import type { PanelActs } from './panel'
import { asPrefs, asRoom, DEFAULTS, FIRST_ROOM, GROUPS } from './prefs'
import { answers, cutOf, drawnParts, MOST_DRAWN } from './replies'
import { codesIn, endsInCode } from './reply'
import { callCard, groupCard, isGroupOpen, isOurs } from './rows'
import type { Call } from './rows'
import { SAMPLE_IDS, samplePage } from './sample'
import { allSkins, appTheme, findSkin, keepOwn, SKINS, skinOf } from './skins'
import type { Skin } from './skins'
import { hasReading, highestColor, strip } from './strip'
import { freshAt, nextUsage } from './usage'

const PANEL = 'look'
const SAMPLE = 'look-sample'
/** In a folder, the file that says which skin those who open it start with. */
const SHARED = '.claude/look.json'
const MINUTE = 60_000
const LOOK_AGAIN_MS = 30_000
// A drawing may hold 100,000 letters, its own marks among them.
const LONGEST_REPLY = 60_000
const LONGEST_CHANGE = 100_000
/** Letters of changes kept at a time. Older ones are shown from what their input asked for. */
const CHANGES_KEPT = 2_000_000

const prefsNow = atom({ plugin: 'skin', key: 'prefs' } as const, DEFAULTS, { shape: 'prefs-3' })
const roomNow = atom({ plugin: 'skin', key: 'room' } as const, FIRST_ROOM, { shape: 'room-1' })
const usageNow = atom({ plugin: 'skin', key: 'usage' } as const, {}, { shape: 'usage-1' })
const minuteNow = atom({ plugin: 'skin', key: 'now' } as const, 0)
const panelNow = atom({ plugin: 'skin', key: 'panel' } as const, { group: GROUPS[0]!.id, page: 0, role: 'accent' } as Panel, { shape: 'panel-2' })

const ownNow = atom({ plugin: 'skin', key: 'own' } as const, [] as OwnSkin[], { shape: 'own-1' })
const hereNow = atom({ plugin: 'skin', key: 'here' } as const, { root: '', skin: null } as Here, { shape: 'here-1' })

/** Whether the usage strip was opened or hidden in this chat. */
const stripNow = atom({ plugin: 'skin', key: 'strip' } as const, null)

/** The folder this chat has been in all along. */
const homeNow = atom({ plugin: 'skin', key: 'home' } as const, null)

/** Whether Claude is at work on an answer. */
const answeringNow = atom({ plugin: 'skin', key: 'answering' } as const, false)

let hasBegun = false
/** Whether the mod has been there since this chat began, and no link to a file was written before the chat's folder was noted. Undefined while nobody has said. */
let sawStart: boolean | undefined
let looks = 0
/** The theme last given to the app, so that the same one is not given twice. */
let painted: string | undefined
/** Who drew each call's row. The app's own result block goes only where our card, which holds the result, stands. */
const drawnBy = new Map<string, 'card' | 'app'>()
/** Who each result was told had drawn its row. */
const toldOf = new Map<string, 'card' | 'app' | undefined>()
/** The calls whose change is kept, oldest first. */
const kept: { id: string; size: number; ran: Ran }[] = []
/** Whether the small icon has a place above the message box. */
let hasPlace = false
/** The app has drawn the row above the message box while the strip was hidden. */
let isHiddenHere = false

async function runs($: EngineInterface, argv: string[]): Promise<string> {
  try {
    return (await $.process.run(argv)).stdout.trim()
  } catch {
    return ''
  }
}

/** Light or dark as the app is set, not as the Mac is. No call says so, so the app's own setting is read: that one line and no other. */
async function modeOf($: EngineInterface): Promise<Room['mode']> {
  const home = await $.env.get('HOME')
  const line = await runs($, ['/usr/bin/grep', '-oE', '"userThemeMode"[[:space:]]*:[[:space:]]*"[a-z]+"', `${home}/Library/Application Support/Claude/config.json`])
  const own = /"([a-z]+)"$/.exec(line)?.[1]
  if (own === 'light' || own === 'dark') return own
  return (await runs($, ['/usr/bin/defaults', 'read', '-g', 'AppleInterfaceStyle'])) === 'Dark' ? 'dark' : 'light'
}

async function habitsOf($: EngineInterface): Promise<Pick<Room, 'isStill' | 'isTwelveHour'>> {
  const [still, day, half] = await Promise.all([
    runs($, ['/usr/bin/defaults', 'read', 'com.apple.universalaccess', 'reduceMotion']),
    runs($, ['/usr/bin/defaults', 'read', '-g', 'AppleICUForce24HourTime']),
    runs($, ['/usr/bin/defaults', 'read', '-g', 'AppleICUForce12HourTime']),
  ])
  const isUsual = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 !== false
  return { isStill: still === '1', isTwelveHour: day === '1' ? false : half === '1' ? true : isUsual }
}

const isSame = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other)

/** The choices as they count here: a folder may have a skin of its own. */
async function prefsHere($: EngineInterface): Promise<Prefs> {
  const [prefs, here] = [await read($, prefsNow), await read($, hereNow)]
  // Read so that a new skin, or one taken away, draws again.
  await read($, ownNow)
  const { id } = skinOf(here.skin ?? prefs.skin)
  return { ...prefs, skin: id, tint: prefs.tint?.skin === id ? prefs.tint : null }
}

/** The skin that a file in the chat's folder gives, as last read. */
let shared: { root: string; text: string; skin?: Skin } = { root: '', text: '' }

/** Reads that file. A slow disk may take no longer than `patience`: then what was known before still counts. */
async function readShared($: EngineInterface, root: string, patience: number): Promise<Skin | undefined> {
  if (shared.root !== root) shared = { root, text: '' }
  const reading = $.fs.read(`${root}/${SHARED}`).catch(() => '').then(text => {
    if (shared.root === root && shared.text !== text) shared = { root, text, skin: sharedIn(text) }
  })
  await Promise.race([reading, new Promise<void>(resolve => void $.clock.after(patience, resolve))])
  return shared.root === root ? shared.skin : undefined
}

/** Takes over the skins the person keeps, and the one that a file in this folder gives. */
async function readSkins($: EngineInterface, patience = 5000) {
  const [stored, folders, prefs, root] = await Promise.all([$.store.get('skins'), $.store.get('folders'), $.store.get('prefs'), $.session.root()])
  const own = asSkins(stored)
  const chosen = isFields(folders) ? folders[root] : undefined
  // Whoever picked a skin, here or as the usual one, keeps it. The file is for those who have the one the mod starts with.
  const isOpenToFile = chosen === undefined && asPrefs(prefs).skin === DEFAULTS.skin
  const given = isOpenToFile ? await readShared($, root, patience) : undefined
  const all = given && !SKINS.includes(given) && !own.some(skin => skin.id === given.id) ? [...own, given] : own
  keepOwn(all)
  if (!isSame(all, await read($, ownNow))) await update($, ownNow, () => all)
  // A folder whose skin is gone has the usual one again.
  const skin = allSkins().find(one => one.id === chosen)?.id ?? given?.id ?? null
  if (!isSame({ root, skin }, await read($, hereNow))) await update($, hereNow, () => ({ root, skin }))
}

/** Changes the skins the person keeps, here and in the chats to come. Gives the reason where that fails. */
async function keepSkins($: EngineInterface, next: (skins: Skin[]) => Skin[] | null): Promise<string | undefined> {
  for (let tries = 0; tries < 8; tries += 1) {
    const held = await $.store.get('skins', { isVersioned: true })
    const skins = next(asSkins(held.value))
    if (skins === null) return `There are ${MOST} skins of your own already. Remove one in /skin first.`
    if (!(await $.store.set('skins', skins, { ifVersion: held.version })).isSet) continue
    await readSkins($)
    return undefined
  }
  return 'Another chat was saving just then, so this was not kept. Try once more.'
}

/** Changes which folders have a skin of their own; null for the usual one, whatever a file in the folder says. */
async function setFolders($: EngineInterface, next: (folders: Record<string, unknown>) => Record<string, unknown>) {
  for (let tries = 0; tries < 4; tries += 1) {
    const held = await $.store.get('folders', { isVersioned: true })
    if ((await $.store.set('folders', next(isFields(held.value) ? held.value : {}), { ifVersion: held.version })).isSet) break
  }
  await readSkins($)
}
const setFolder = async ($: EngineInterface, skin: string | null) => {
  const { root } = await read($, hereNow)
  await setFolders($, folders => ({ ...folders, [root]: skin }))
}

const newId = async ($: EngineInterface) => `own-${(await $.clock.now()).toString(36)}`

/** Keeps the skin in use, with its one changed colour, under a name of its own, and goes over to it. */
async function keepTinted($: EngineInterface, typed: string) {
  const prefs = await prefsHere($)
  const [name, now] = [cleanName(typed), skinOf(prefs.skin)]
  if (prefs.tint === null) return
  // Under its own name, a skin of the person's takes the new colour for good.
  const isKept = asSkins(await $.store.get('skins')).some(one => one.id === now.id)
  const isSameSkin = isKept && now.name.toLowerCase() === name.toLowerCase()
  if (name === '' || (!isSameSkin && isTaken(allSkins(), name))) {
    $.ui.toast(name === '' ? 'Type a name for it first.' : 'That name is taken. Try another.')
    return
  }
  const kept = await keepAs($, tinted(now, prefs.tint, await newId($), name))
  if ('wrong' in kept) return void $.ui.toast(kept.wrong)
  await change($, { skin: kept.id, tint: null })
  $.ui.toast(`${name} is kept, and on.`)
}

/** Keeps a skin, and gives the id it goes by. */
async function keepAs($: EngineInterface, skin: Skin): Promise<{ id: string } | { wrong: string }> {
  const wrong = await keepSkins($, skins => withSkin(skins, skin))
  return wrong === undefined ? { id: allSkins().find(one => one.name.toLowerCase() === skin.name.toLowerCase())?.id ?? skin.id } : { wrong }
}

async function dropSkin($: EngineInterface, id: string) {
  const { name } = skinOf(id)
  // Where a file in this folder gives the same skin, the folder says no to it, or it would be back at once.
  const own = shared.skin?.id === id ? { [shared.root]: null } : {}
  await setFolders($, folders => Object.fromEntries(Object.entries({ ...own, ...folders }).map(([root, skin]) => [root, skin === id ? null : skin])))
  if ((await read($, prefsNow)).skin === id) await choose($, { skin: DEFAULTS.skin })
  const wrong = await keepSkins($, skins => skins.filter(skin => skin.id !== id))
  await paint($)
  $.ui.toast(wrong ?? `${name} is gone.`)
}

/** Writes the skin in use into the folder, for others who have this mod. */
async function share($: EngineInterface, mayReplace: boolean): Promise<string> {
  const { root } = await read($, hereNow)
  const prefs = await prefsHere($)
  const now = skinOf(prefs.skin)
  const skin = prefs.tint ? tinted(now, prefs.tint, await newId($), SKINS.includes(now) ? `${now.name} recoloured` : now.name) : now
  const [path, text] = [`${root}/${SHARED}`, sharedText(skin)]
  if (sharedIn(text) === undefined) return `${skin.name} has a colour that is hard to read, so it is not shared.`
  try {
    const old = await $.fs.read(path).catch(() => undefined)
    if (old !== undefined && old !== text && !mayReplace) return `This folder shares ${sharedIn(old)?.name ?? 'something else'} already. /skin share replace puts ${skin.name} in its place.`
    // With a version the app refuses to write through a link, which may lead anywhere.
    const version = old === undefined ? 0 : (await $.fs.stat(path)).version
    if (version === undefined || !(await $.fs.write(path, text, { ifVersion: version })).isSet) throw new Error('not written')
    return `${skin.name} is now this folder's skin for those who open it with this mod and have not picked one. It is in ${SHARED}; delete that file to undo it.`
  } catch {
    return `Could not write ${SHARED} in this folder.`
  }
}

/** The last reply Claude gave, or the last block of code in the last answer. */
async function lastSaid($: EngineInterface, isCode: boolean): Promise<string> {
  const messages = (await $.session.messages()).filter(message => message.text.trim() !== '')
  for (let at = messages.length - 1; at >= 0; at -= 1) {
    const message = messages[at]!
    if (message.role !== 'assistant') {
      if (isCode && messages.slice(at).some(one => one.role === 'assistant')) return ''
      continue
    }
    if (!isCode) return message.text
    const code = codesIn(message.text).at(-1)
    if (code !== undefined) return code
  }
  return ''
}

/** Gives the app its colours and font, or its own look back. */
async function paint($: EngineInterface) {
  const prefs = await prefsHere($)
  const theme = prefs.isOn ? appTheme(prefs) : null
  const key = JSON.stringify(theme)
  if (key === painted) return
  // Another mod's theme is never cleared: only one that was set here.
  const isOurTheme = painted !== undefined && painted !== 'null'
  painted = key
  try {
    if (theme === null) {
      if (isOurTheme) await $.theme.clear()
      return
    }
    const { style, ...plain } = theme
    const { backdrop, overrideColorScheme, ...colors } = plain
    // An app that doesn't know one of these refuses all of them, so each try leaves out more.
    const tries = [theme, plain, colors].filter((one, at, all) => Object.keys(one).length > 0 && (at === 0 || Object.keys(one).length < Object.keys(all[at - 1]!).length))
    for (const [at, one] of tries.entries()) {
      const isTaken = await $.theme.set(one).then(() => true, error => {
        if (at === tries.length - 1) throw error
        return false
      })
      if (isTaken) break
    }
  } catch (error) {
    $.ui.log(`the app kept its own look: ${String(error)}`, { to: 'debug' })
  }
}

/** Changes a choice. While this folder has a skin of its own, that is the one a new pick replaces. */
async function change($: EngineInterface, { skin, ...rest }: Partial<Prefs>) {
  // One that came with the folder is the person's own from the moment they pick it.
  const given = skin !== undefined && skin === shared.skin?.id && !SKINS.includes(shared.skin) ? shared.skin : undefined
  const wrong = given && (await keepSkins($, skins => takenIn(skins, given)))
  if (wrong !== undefined) return void $.ui.toast(wrong)
  const isForFolder = skin !== undefined && (await read($, hereNow)).skin !== null
  if (isForFolder) await setFolder($, skin)
  await choose($, skin === undefined || isForFolder ? rest : { ...rest, skin })
}

/** Keeps a choice for this chat and those to come. Only that choice: another open chat may have changed others. */
async function choose($: EngineInterface, part: Partial<Prefs>) {
  const now = await read($, prefsNow)
  // What went unread while the mod was off.
  if (part.isOn === true && !now.isOn) await readRoom($)
  let next = { ...now, ...part }
  try {
    for (let tries = 0; tries < 4; tries += 1) {
      const held = await $.store.get('prefs', { isVersioned: true })
      next = asPrefs({ ...(isFields(held.value) ? asPrefs(held.value) : now), ...part })
      if ((await $.store.set('prefs', next, { ifVersion: held.version })).isSet) break
    }
  } catch (error) {
    $.ui.log(`the choice was not kept: ${String(error)}`, { to: 'debug' })
  }
  await take($, next)
  await paint($)
}

/** Takes over choices. How a chat starts is for the next one, so this one keeps its strip as it is. */
async function take($: EngineInterface, next: Prefs) {
  const old = await read($, prefsNow)
  if (next.startsHidden !== old.startsHidden && (await read($, stripNow)) === null) await turnStrip($, !old.startsHidden)
  await update($, prefsNow, () => next)
}

/** Whether the usage strip is open in this chat. */
async function isStripOpen($: EngineInterface) {
  return (await read($, stripNow)) ?? !(await read($, prefsNow)).startsHidden
}

/** Opens or hides it for this chat only. It is kept with the chat, so it is the same after leaving and coming back. */
async function turnStrip($: EngineInterface, isOpen: boolean) {
  await update($, stripNow, () => isOpen, { lasts: 'transcript' })
}

/** The app's light or dark, this Mac's habits and the time. */
async function readRoom($: EngineInterface) {
  const old = await read($, roomNow)
  // Motion and clock settings change rarely, so they are read far less often.
  const room = { ...old, mode: await modeOf($), ...(looks % 20 === 0 ? await habitsOf($) : {}) }
  looks += 1
  if (!isSame(room, old)) {
    await update($, roomNow, () => room)
    await $.store.set('room', room).catch(missed($))
  }
  const now = Math.floor((await $.clock.now()) / MINUTE) * MINUTE
  if (now !== (await read($, minuteNow))) await update($, minuteNow, () => now)
}

/** What can't be read or kept now is left as it is, until the next look. */
const missed = ($: EngineInterface) => (error: unknown) => void $.ui.log(String(error), { to: 'debug' })

/** What may have changed since the last look: the app's light or dark, the clock, and choices made in another chat. */
async function lookAgain($: EngineInterface) {
  await readSkins($).catch(missed($))
  const stored = await $.store.get('prefs').catch(missed($))
  if (stored !== undefined && !isSame(asPrefs(stored), await read($, prefsNow))) await take($, asPrefs(stored))
  if ((await read($, prefsNow)).isOn) await readRoom($)
  await paint($)
}

/** Starts once, when the desktop app is there to draw. */
async function begin($: EngineInterface) {
  if (hasBegun) return
  hasBegun = true
  // Read first, so that the first drawing has the right skin in the right mode. What can't be read is as it starts.
  const [prefs, room] = await Promise.all([$.store.get('prefs').catch(missed($)), $.store.get('room').catch(missed($)), readSkins($, 250).catch(missed($))])
  if (prefs !== undefined) await update($, prefsNow, () => asPrefs(prefs))
  if (room !== undefined) await update($, roomNow, () => asRoom(room))
  $.clock.after(0, () => void settle($))
  $.clock.every(LOOK_AGAIN_MS, () => void lookAgain($).then(() => tellOnce($)).catch(error => $.ui.log(String(error), { to: 'debug' })))
}

/** All that opening a chat need not wait for. */
async function settle($: EngineInterface) {
  try {
    await paint($)
    await $.command.register({
      name: 'skin',
      description: 'Change how Claude looks: pick a skin, switch parts on or off',
      argumentHint: '[skin | new … | sample | share | strip | on | off]',
      immediate: true,
    })
    await $.command.register({ name: 'copy-reply', description: "Copies Claude's last reply", immediate: true })
    await $.command.register({ name: 'copy-code', description: 'Copies the last block of code Claude wrote', immediate: true })
    await $.tool.register(SKIN_TOOL)
    await lookAgain($)
    const reading = await $.session.usage()
    await update($, usageNow, old => nextUsage(old, reading))
  } catch (error) {
    $.ui.log(String(error), { to: 'debug' })
  }
}

/** How long a call ran and what became of its file. */
async function ranOf($: EngineInterface, id: string) {
  return read($, atom({ plugin: 'skin', key: 'ran', id } as const, null))
}

async function note($: EngineInterface, id: string, ran: Ran) {
  await update($, atom({ plugin: 'skin', key: 'ran', id } as const, null), () => ran)
}

/** Notes who drew a row. A result drawn before that, or told otherwise, is drawn again; a drawing may not write, so a moment later. */
function drewRow($: EngineInterface, id: string, by: 'card' | 'app') {
  drawnBy.set(id, by)
  if (!toldOf.has(id) || toldOf.get(id) === by) return
  $.clock.after(0, async () => {
    if (toldOf.get(id) !== drawnBy.get(id)) await update($, atom({ plugin: 'skin', key: 'swaps', id } as const, 0), count => count + 1)
  })
}

async function whoDrew($: EngineInterface, id: string) {
  // Read so that a change of hands draws the result again.
  await read($, atom({ plugin: 'skin', key: 'swaps', id } as const, 0))
  toldOf.set(id, drawnBy.get(id))
  return drawnBy.get(id)
}

const partsOfCall = (id: string) => [id, `${id}-in:more`, `${id}-out:more`]

const acts = ($: EngineInterface): Acts => ({
  copy: (text, said) => async press => {
    const { isCopied } = await $.ui.copy({ text, surface: press.surface })
    $.ui.toast(isCopied ? said : 'That did not copy.')
  },
  turn: (id, isOpen) => () => open($, id, isOpen),
})

const panelActs = ($: EngineInterface): PanelActs => ({
  set: part => () => change($, part),
  go: part => async () => void (await update($, panelNow, old => ({ ...old, ...part }))),
  tint: (role, text) => {
    const color = typedColor(text)
    if (color === undefined) $.ui.toast('Type a colour as # and six letters or numbers, such as #3943eb.')
    else void prefsHere($).then(({ skin }) => change($, { tint: { role, color, skin } }))
  },
  keep: name => void keepTinted($, name),
  drop: id => () => dropSkin($, id),
  here: isHere => async () => {
    await setFolder($, isHere ? (await prefsHere($)).skin : null)
    await paint($)
  },
})

async function compact($: EngineInterface) {
  try {
    await $.session.compact()
  } catch {
    $.ui.toast('The chat was not compacted. Try again in a moment.')
  }
}

async function hideStrip($: EngineInterface) {
  await turnStrip($, false)
  isHiddenHere = true
  await tellOnce($)
}

/** Where the app has no room for the icon, says how to open the strip: once, not in every chat. */
async function tellOnce($: EngineInterface) {
  if (hasPlace || !isHiddenHere) return
  const { isOn, hasStrip } = await read($, prefsNow)
  if (!isOn || !hasStrip || (await isStripOpen($)) || (await $.store.get('told')) === true) return
  await $.store.set('told', true)
  $.ui.toast('Usage is folded away. /skin strip shows it.')
}

/** The look to draw with, or null while the mod is off. */
/** As a turn begins, the folder is looked at. A chat that only a terminal shows is left alone. */
async function startsAt($: EngineInterface, prompt: string) {
  if (sawStart === undefined && (await read($, homeNow)) === null) {
    const rows = await $.session.messages({ last: 2 })
    // Nothing but this first message.
    sawStart = Array.isArray(rows) && rows.length < 2 && rows.every(row => row.role === 'user' && row.text !== '' && row.text.trim() === prompt.trim())
  }
  await noteHome($, await $.session.root(), hasBegun && (await read($, prefsNow)).isOn)
}

/** Keeps with the chat which folder it is in, or that there was a second one. Only where it `mayBegin` is a chat's first folder noted. */
async function noteHome($: EngineInterface, folder: string, mayBegin: boolean) {
  const home = await read($, homeNow)
  if (home === '' || home === folder) return
  // A link written before any folder was noted: from then on nobody can say where all of them start.
  if (home === null && !mayBegin) sawStart = false
  else await update($, homeNow, () => (home === null && sawStart === true ? folder : ''), { lasts: 'transcript' })
}

async function lookNow($: EngineInterface): Promise<Look | null> {
  const prefs = await prefsHere($)
  return prefs.isOn ? lookOf(prefs, await read($, roomNow)) : null
}

const DOING: Record<string, { what: Busy; words: string; role: 'accent' | 'run' | 'change' | 'read' }> = {
  thinking: { what: 'thinking', words: 'Claude is thinking', role: 'accent' },
  'tool-use': { what: 'running', words: 'A tool is at work', role: 'run' },
  'tool-input': { what: 'writing', words: 'Writing', role: 'change' },
  responding: { what: 'writing', words: 'Writing', role: 'change' },
  requesting: { what: 'waiting', words: 'No answer yet', role: 'read' },
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    if (e.surface === 'desktop' || (await $.session.surfaces()).includes('desktop')) await begin($)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.attach', async ($, e, next) => {
    if (e.surface === 'desktop') await begin($)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.measure', async ($, e, next) => {
    await update($, usageNow, old => nextUsage(old, e))
    return next(e)
  }).catch(($, e, next) => next(e))

  on('classic.SessionStart', ($, e, next) => {
    sawStart = e.source === 'startup' || e.source === 'clear'
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.start', ($, e, next) => {
    if (e.agentId === undefined) {
      nextTurn()
      void startsAt($, e.text).catch(error => $.ui.log(String(error), { to: 'debug' }))
      answers(true)
      void update($, answeringNow, () => true)
    }
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      answers(false)
      await update($, answeringNow, () => false)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  // A reply with such a link may come from a second folder: a helper's own, or one the chat moved to and left again.
  on('session.append', { door: 'response' }, async ($, e, next) => {
    if (e.message.type === 'assistant' && e.message.content.some(one => one.type === 'text' && typeof one.text === 'string' && isBound(one.text))) await noteHome($, e.agentId === undefined ? await $.session.root() : await $.session.cwd(), false)
    return next(e)
  }).catch(($, e, next) => next(e))

  // Only these. A hook here would keep the app from moving a slow web call to the background, and
  // could cost a skill its text.
  on('tool.run', { tool: /^(Read|Edit|MultiEdit|Write|NotebookEdit|Bash|Grep|Glob|LS|ToolSearch|LSP|PowerShell|ReadMcpResourceTool|mcp__(?!ccd_)(?!.*(?:widget|visuali[sz]e|progress-tracker|chart|artifact|render|mcp-registry)).+)$/i }, async ($, e, next) => {
    if (kindOf(e.tool) === null) return next(e)
    // Noted before the command starts, as the chat may move to another folder later. A helper may be at work in a
    // folder of its own, so nothing is noted of its commands.
    const home = kindOf(e.tool) === 'run' && e.agentId === undefined ? await $.session.root().catch(() => undefined) : undefined
    const start: Ran = home === undefined ? {} : { home }
    if (home !== undefined) await note($, e.tool_use_id, start)
    const began = await $.clock.now()
    const done = await next(e)
    const isDone = done.deny === undefined
    const change = isDone ? changeOf(e.tool, done.result) : null
    if (change) noteFate(change.path, fateFrom(change))
    const seen: Ran = { ...start, ms: (await $.clock.now()) - began }
    // The tool's own fields stand beside the call's.
    const fate = fateOf(pathOf(e as unknown as Record<string, unknown>))
    if (fate) seen.fate = fate
    if (isDone && textOf(done.result) === undefined) seen.hasMore = true
    const size = change ? JSON.stringify(change).length : Infinity
    await note($, e.tool_use_id, change && size < LONGEST_CHANGE ? { ...seen, change } : seen)
    if (size < LONGEST_CHANGE) kept.push({ id: e.tool_use_id, size, ran: seen })
    while (kept.reduce((sum, one) => sum + one.size, 0) > CHANGES_KEPT) {
      const oldest = kept.shift()!
      await note($, oldest.id, oldest.ran)
    }
    return done
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'skin' }, async ($, e) => {
    const asked = e.args.trim().toLowerCase()
    const say = (text: string) => ({ text, isTextDisplayOnly: true as const })
    if (asked === '') {
      await $.ui.open({ id: PANEL, title: 'Skin' })
      return say('You can change the look in the panel beside the chat.')
    }
    if (asked === 'off' || asked === 'on') {
      await change($, { isOn: asked === 'on' })
      return say(asked === 'on' ? `${skinOf((await prefsHere($)).skin).name} is on.` : "Claude looks as it came. /skin on brings the skin back.")
    }
    if (asked === 'strip') {
      const { isOn, hasStrip } = await read($, prefsNow)
      if (!isOn) return say('There is no strip without the skin. /skin on switches it on.')
      const isOpen = !(hasStrip && (await isStripOpen($)))
      if (!hasStrip) await change($, { hasStrip: true })
      await turnStrip($, isOpen)
      return say(isOpen ? 'Usage is showing in this chat.' : 'Usage is folded away in this chat. /skin strip shows it again.')
    }
    if (asked === 'sample') {
      await $.ui.open({ id: SAMPLE, title: 'Every element' })
      return say('Every element is open beside the chat, in the skin you have on.')
    }
    if (asked === 'share' || asked === 'share replace') return say(await share($, asked !== 'share'))
    const isSkin = allSkins().some(one => one.name.toLowerCase() === asked)
    if (/^new( |$)/.test(asked) && !isSkin) {
      const wish = e.args.trim().slice(3).trim()
      if (wish === '') return say('Say what it should be like, such as: /skin new a calm forest at dusk')
      // Sent once this command has ended, since Claude can't start before that.
      const text = `Make me a skin for this app with the ${SKIN_TOOL.name} tool. What I would like: ${wish}`
      $.clock.after(0, () => $.prompt.submit({ text, wait: false }).then(() => undefined, () => $.ui.toast('That did not reach Claude. Try /skin new again.')))
      return say('Asking Claude for it. It goes on by itself when it is ready.')
    }
    const skin = findSkin(asked)
    if (!skin) return say(`There is no skin called "${e.args.trim()}". There is ${allSkins().map(one => one.name).join(', ').replace(/, ([^,]*)$/, ' and $1')}.`)
    await change($, { skin: skin.id, isOn: true })
    return say(`${skin.name} is on.`)
  })

  for (const command of ['copy-reply', 'copy-code'] as const)
    on('command.run', { command }, async $ => {
      const text = await lastSaid($, command === 'copy-code')
      const isCopied = text !== '' && (await $.ui.copy({ text, surface: 'desktop' })).isCopied
      const what = command === 'copy-code' ? 'The code' : 'The reply'
      return { text: isCopied ? `${what} is copied.` : text === '' ? `There is no ${command === 'copy-code' ? 'code in the last answer' : 'reply yet'}.` : 'That did not copy.', isTextDisplayOnly: true as const }
    })

  on('tool.run', { tool: 'mcp__skin__make_skin' }, async ($, e) => {
    const built = builtFrom(e as unknown as Record<string, unknown>, await newId($))
    if ('wrong' in built) return { deny: built.wrong }
    const { skin } = built
    const made = await keepAs($, skin)
    if ('wrong' in made) return { deny: made.wrong }
    const { id } = made
    const { tint } = await read($, prefsNow)
    await change($, { skin: id, isOn: true, ...(tint?.skin === id ? { tint: null } : {}) })
    return { result: { isOn: true, kept: skin.name, light: skin.light, dark: skin.dark, note: 'It is on now and listed under /skin. Call again with the same name to change it.' } }
  })

  // A session that draws nowhere, or only in a terminal, is not told: there it would be of no use.
  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    return isTold(e.surfaces, await read($, prefsNow)) ? { ...composed, sections: [...composed.sections, CHART_NOTE] } : composed
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'CommandOutput' }, async ($, e, next) => {
    const theirs = await next(e)
    if (e.surface !== 'desktop' || theirs.type !== 'engine' || e.props.isErrored || e.props.text.length > LONGEST_REPLY) return theirs
    const look = await lookNow($)
    const pieces = look?.prefs.hasCommands ? piecesOf(e.props.text) : null
    if (!look || !pieces) return theirs
    const card = commandCard($.ui.resolve(e), look, acts($), e.requestId, e.props.command, pieces, e.viewport?.columns)
    return JSON.stringify(card).length > MOST_DRAWN ? theirs : card
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    if (e.surface !== 'desktop') return next(e)
    const look = await lookNow($)
    const id = e.props.tool_use_id
    if (look === null || kindOf(e.props.tool) === null) return next(e)
    const ran = await ranOf($, id)
    if (!isOurs(e.props, ran)) {
      drewRow($, id, 'app')
      return next(e)
    }
    const theirs = await next(e)
    // Another mod drew this row: it stays as that mod made it.
    if (theirs.type !== 'engine') {
      drewRow($, id, 'app')
      return theirs
    }
    const card = callCard($.ui.resolve(e), look, acts($), await opened($, partsOfCall(id)), { ...e.props, id }, ran)
    drewRow($, id, 'card')
    return card
  }).catch(($, e, next) => {
    drewRow($, e.props.tool_use_id, 'app')
    return next(e)
  })

  // The card holds the result already, so the app's own block of it is not drawn a second time.
  on('ui.render', { component: 'ToolResult' }, async ($, e, next) => {
    if (e.surface !== 'desktop' || (await lookNow($)) === null || (await whoDrew($, e.props.tool_use_id)) !== 'card') return next(e)
    const { Box } = $.ui.resolve(e)
    return <Box display="none" />
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
    if (e.surface !== 'desktop' || e.props.isExpanded) return next(e)
    const look = await lookNow($)
    if (look === null || e.props.calls.length === 0) return next(e)
    const calls: Call[] = e.props.calls.map((call, at) => ({ ...call, id: call.tool_use_id ?? `${e.requestId}-${at}` }))
    const ran = new Map(await Promise.all(calls.map(async call => [call.id, await ranOf($, call.id)] as const)))
    // The app leaves out the result of a failed call, and of old ones in a long group.
    const lacks = (call: Call) => !call.isRunning && !call.isInterrupted && call.output === undefined
    if (calls.some(call => !isOurs(lacks(call) ? { ...call, output: '' } : call, ran.get(call.id) ?? null))) return next(e)
    const unfolded = { ...e, props: { ...e.props, isExpanded: true } }
    // Of a very long group the app gives only the last calls, which would be miscounted.
    const first = e.props.calls[0]!.tool_use_id
    const isCut = first !== undefined && e.requestId.startsWith('group:') && e.requestId !== `group:${first}`
    if (!look.prefs.foldsCalls || e.props.isCallsOnly === false || isCut) return next(unfolded)
    const theirs = await next(e)
    if (theirs.type !== 'engine') return theirs
    // Named after its first call, since more may join while it is on screen.
    const id = `${calls[0]!.id}-group`
    const isOpen = await opened($, [id])
    const isShown = isGroupOpen(look, isOpen, id, calls)
    // Rows drawn by the app one by one do have their results.
    const rows = isShown && calls.some(lacks) ? await next(unfolded) : undefined
    const inside = isShown && !rows ? await opened($, calls.flatMap(call => partsOfCall(call.id))) : isOpen
    return groupCard($.ui.resolve(e), look, acts($), (one, atFirst) => (one === id ? isOpen(one, atFirst) : inside(one, atFirst)), id, calls, one => ran.get(one) ?? null, rows)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.surface !== 'desktop' || e.props.text.length > LONGEST_REPLY) return next(e)
    const look = await lookNow($)
    if (!look) return next(e)
    // Only such a text is drawn once more when the answer ends.
    const isWhole = endsInCode(e.props.text) && !(await read($, answeringNow))
    const { text, parts } = cutOf(e.props.text, look, isWhole)
    const whole = text === e.props.text ? e : { ...e, props: { ...e.props, text } }
    if (!parts) return next(whole)
    const theirs = await next(whole)
    if (theirs.type !== 'engine') return theirs
    // Where the folder isn't certain, the address stands beside the link's words.
    const root = isLed(e.props.text) ? startOf(await read($, homeNow), await $.session.root()) : ''
    const app = (part: string, isFirst: boolean) => next({ ...e, props: { ...e.props, text: part, isFirstOfReply: e.props.isFirstOfReply && isFirst } })
    return (await drawnParts($, $.ui.resolve(e), { ...look, root }, acts($), e.requestId, parts, e.viewport?.columns, () => read($, answeringNow), app)) ?? theirs
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'Spinner' }, async ($, e, next) => {
    const theirs = await next(e)
    if (e.surface !== 'desktop' || theirs.type !== 'engine') return theirs
    const look = await lookNow($)
    const doing = DOING[e.props.mode]
    if (look === null || doing === undefined) return theirs
    const kit = $.ui.resolve(e)
    const { Box } = kit
    return <Box alignItems="center" gap={1}>{show(kit, busy(doing.what, look.paint[doing.role], look.isStill), doing.words)}{theirs}</Box>
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'AskUserQuestion' }, async ($, e, next) => {
    const theirs = await next(e)
    if (e.surface !== 'desktop' || theirs.type !== 'engine' || (await lookNow($)) === null) return theirs
    const topics: string[] = []
    for (const question of e.props.questions) if (isFields(question) && typeof question.header === 'string' && question.header.trim() !== '') topics.push(question.header.trim())
    if (topics.length === 0) return theirs
    const { Box, Text } = $.ui.resolve(e)
    // Which question of several is showing is not known here, so then all their topics are as quiet.
    const topic = (words: string) => (topics.length > 1
      ? <Text color="inactive" size="footnote">{words}</Text>
      : <Text color="text" size="footnote" weight="bold">{words}</Text>)
    return (
      <Box flexDirection="column" gap={0.5}>
        <Box flexWrap="wrap" gap={0.8}>{topics.flatMap((words, at) => (at === 0 ? [topic(words)] : [topic('/'), topic(words)]))}</Box>
        {theirs}
      </Box>
    )
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.surface !== 'desktop' || e.props.hasSurvey || e.props.view.agentId !== undefined) return next(e)
    const look = await lookNow($)
    // With nothing drawn, the app leaves no empty bar behind.
    if (look === null || !look.prefs.hasStrip) return next(e)
    const now = await read($, minuteNow)
    // The time is not known until the first look at the clock.
    if (now === 0) return next(e)
    const usage: Usage = freshAt(await read($, usageNow), now)
    if (!hasReading(usage)) return next(e)
    if (!(await isStripOpen($))) {
      isHiddenHere = true
      return next(e)
    }
    const { isTwelveHour } = await read($, roomNow)
    return strip($.ui.resolve(e), look, { usage, now, isTwelveHour, isWorking: e.props.isWorking }, { compact: () => compact($), hide: () => hideStrip($) })
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    if (e.surface !== 'desktop') return next(e)
    hasPlace = e.props.floatRows >= 2 && e.props.floatColumns >= 6
    const look = await lookNow($)
    if (look === null || !look.prefs.hasStrip || (await isStripOpen($)) || !hasPlace || e.props.view.agentId !== undefined) return next(e)
    const usage = freshAt(await read($, usageNow), await read($, minuteNow))
    if (!hasReading(usage)) return next(e)
    const { Box, Client } = $.ui.resolve(e)
    return (
      <Box position="absolute" anchor="above" right={0}>
        <Client key="strip-back" module="./float.tsx" props={{ color: highestColor(look, usage), ground: look.paint.card }} />
      </Box>
    )
  }).catch(($, e, next) => next(e))

  on('ui.message', { element: 'strip-back' }, async ($, e, next) => {
    await turnStrip($, true)
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANEL }, async ($, e, next) => {
    if (e.surface !== 'desktop') return next(e)
    const [prefs, room, panel] = [await prefsHere($), await read($, roomNow), await read($, panelNow)]
    const kit = $.ui.resolve(e)
    if (e.props.placement === 'widget') return <kit.Text>{prefs.isOn ? skinOf(prefs.skin).name : 'Off'}</kit.Text>
    return panelPage(kit, lookOf(prefs, room), room, panel, (await read($, hereNow)).skin !== null, panelActs($))
  })

  on('ui.render', { component: 'Pane', requestId: SAMPLE }, async ($, e, next) => {
    if (e.surface !== 'desktop') return next(e)
    const look = lookOf(await prefsHere($), await read($, roomNow))
    const none = () => undefined
    return samplePage($.ui.resolve(e), look, acts($), await opened($, SAMPLE_IDS), await read($, minuteNow), e.props.bodyColumns, { compact: none, hide: none })
  }).catch(($, e, next) => next(e))
}

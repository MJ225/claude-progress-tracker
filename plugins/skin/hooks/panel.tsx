// What `/skin` opens: a card for each skin, tabs, and the settings of the tab that is picked.
import type { RenderElement } from 'claude-code'

import type { Panel, Prefs, Room, Tint } from '../types'
import { isHex, readable } from './color'
import { iconButton, pill, show } from './draw'
import type { Kit, Look, OnPress } from './draw'
import { dots, tick } from './icons'
import { cross } from './glyphs'
import { choiceAfter, CHOICES, GROUPS, roleName, ROLES } from './prefs'
import type { Setting } from './prefs'
import { allSkins, designOf, paintOf, skinOf, SKINS } from './skins'
import type { Skin } from './skins'

export const PER_PAGE = 8
/** Every group of settings gets this many rows, so that opening another never changes the page's length. */
export const GROUP_ROWS = 16

export type PanelActs = {
  set: (change: Partial<Prefs>) => OnPress
  go: (change: Partial<Panel>) => OnPress
  tint: (role: Tint['role'], color: string) => void
  /** Keeps the skin in use, with its changed colour, under a name of its own. */
  keep: (name: string) => void
  drop: (id: string) => OnPress
  /** A skin for this folder only, or the usual one again. */
  here: (isHere: boolean) => OnPress
}

/** What a setting's button says, whether it is filled, and what a click on it changes. */
function faceOf(prefs: Prefs, key: Setting['key'], isHere: boolean): { words: string; isOn: boolean; change: Partial<Prefs> } {
  if (key === 'tables' || key === 'code') {
    const all: Record<string, string> = CHOICES[key]
    const words = all[prefs[key]]!
    return { words, isOn: words !== 'Off', change: { [key]: choiceAfter(all, prefs[key]) } }
  }
  const isOn = key === 'here' ? isHere : prefs[key]
  return { words: isOn ? 'On' : 'Off', isOn, change: { [key]: !isOn } }
}

function skinCard(kit: Kit, look: Look, room: Room, skin: Skin, acts: PanelActs): RenderElement {
  const { Box, Text } = kit
  const own = paintOf(skin, room.mode)
  const isUsed = skinOf(look.prefs.skin).id === skin.id
  const design = designOf(skin)
  // Its button stands on the page of the skin in use, which may be dark where this one is light.
  const { page, design: used } = look.paint
  const button = isUsed ? own : { ...own, accent: readable(own.accent, [page, ...(used?.page ?? []).map(stop => stop.color)], 4.5) }
  // The one in use stands in a band of its accent; the other in a band just as wide that can't be seen.
  return (
    <Box key={`skin-${skin.id}`} flexDirection="column" gap={0.5} width="50%" flexShrink={1} minWidth={0} padding={0.45}>
      <Box flexDirection="column" padding={0.35} borderStyle="round" borderColor={isUsed ? own.accent : own.border} backgroundColor={isUsed ? own.accent : own.card}>
        <Box flexDirection="column" gap={1} padding={0.9} borderStyle="round" borderColor={isUsed ? own.accent : own.card} backgroundColor={own.card}>
          <Box width="100%" alignItems="center" justifyContent="space-between" height={1}>
            <Text color={own.text} weight="bold" wrap="truncate-end">{skin.name}</Text>
            {isUsed ? show(kit, tick(own.accent), 'In use') : null}
          </Box>
          <Box width="100%" alignItems="center" justifyContent="space-between" gap={0.5}>
            <Box flexShrink={0}>{show(kit, dots(design ? design.series : [own.accent, own.tile.read, own.tile.change, own.tile.run, own.tile.find, own.tile.service]))}</Box>
            <Text color={own.quiet} size="footnote" wrap="truncate-end">{design ? (design.mode === 'light' ? 'Light' : 'Dark') : 'Light, dark'}</Text>
          </Box>
        </Box>
      </Box>
      <Box width="100%" alignItems="center" gap={0.4}>
        <Box flexGrow={1} flexShrink={1} minWidth={0}>
          {pill(kit, { paint: button }, { key: `use-${skin.id}`, label: isUsed ? `${skin.name} is in use` : `Use ${skin.name}`, words: isUsed ? 'In use' : `Use ${skin.name}`, width: '100%', isFilled: isUsed, onPress: acts.set({ skin: skin.id }) })}
        </Box>
        {SKINS.includes(skin) ? null : iconButton(kit, `drop-${skin.id}`, `Remove ${skin.name}`, cross(look.paint.quiet), acts.drop(skin.id))}
      </Box>
    </Box>
  )
}

function settingRow(kit: Kit, look: Look, setting: Setting, isHere: boolean, acts: PanelActs): RenderElement {
  const { Box, Text } = kit
  const { paint, prefs } = look
  const face = faceOf(prefs, setting.key, isHere)
  const press = setting.key === 'here' ? acts.here(!isHere) : acts.set(face.change)
  return (
    <Box key={`set-${setting.key}`} width="100%" alignItems="center" gap={1.5} height={3.6}>
      <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
        <Text color={paint.text} weight="semibold">{setting.name}</Text>
        <Text color={paint.quiet} size="footnote" maxLines={2}>{setting.about}</Text>
      </Box>
      {pill(kit, look, { key: `turn-${setting.key}`, label: `${setting.name}: ${face.words}`, words: face.words, width: 8, isFilled: face.isOn, onPress: press })}
    </Box>
  )
}

function colourGroup(kit: Kit, look: Look, panel: Panel, acts: PanelActs): RenderElement[] {
  const { Box, Input, Text } = kit
  const { paint, prefs } = look
  const color = panel.role === 'accent' ? paint.accent : paint.tile[panel.role]
  const row = (roles: typeof ROLES) => (
    <Box width="100%" gap={0.5}>
      {roles.map(({ role, name }) => (
        <Box width="25%" flexShrink={1} minWidth={0}>
          {pill(kit, look, { key: `role-${role}`, label: `Change the colour for: ${name}`, words: name, width: '100%', isFilled: panel.role === role, onPress: acts.go({ role }) })}
        </Box>
      ))}
    </Box>
  )
  return [
    <Text color={paint.quiet} size="footnote">Give one thing another colour: pick it, then type a colour like #3943eb.</Text>,
    row(ROLES.slice(0, 4)),
    row(ROLES.slice(4)),
    <Box width="100%" alignItems="center" gap={1} height={2.4}>
      <Box flexShrink={0} width={3} height={1.2} padding={0} borderStyle="round" borderColor={paint.border} backgroundColor={color} />
      <Box flexGrow={1} flexShrink={1} minWidth={0}>
        <Input key="tint" label="Colour" placeholder="#rrggbb" value={color} submitLabel="use" onSubmit={value => acts.tint(panel.role, value.trim())} />
      </Box>
    </Box>,
    ...(prefs.tint ? [
      <Box width="100%" height={2.4}>
        <Box flexGrow={1} flexShrink={1} minWidth={0}>
          <Input key="keep" label="Keep it as a skin of your own" placeholder="Its name" submitLabel="keep" onSubmit={value => acts.keep(value)} />
        </Box>
      </Box>,
      pill(kit, look, { key: 'tint-reset', label: `Give ${roleName(prefs.tint.role)} its old colour back`, words: `Undo ${roleName(prefs.tint.role)}`, width: 20, isFilled: false, onPress: acts.set({ tint: null }) }),
    ] : []),
  ]
}

/** What was typed, as a colour, or undefined. */
export const typedColor = (text: string) => {
  const full = text.startsWith('#') ? text : `#${text}`
  return isHex(full) ? (full.toLowerCase() as `#${string}`) : undefined
}

export function panelPage(kit: Kit, look: Look, room: Room, panel: Panel, isHere: boolean, acts: PanelActs): RenderElement {
  const { Box, Text } = kit
  const { paint, prefs } = look
  if (!prefs.isOn) {
    return (
      <Box flexDirection="column" gap={1.5}>
        <Text>Claude looks as it came. All that you picked is still here.</Text>
        {pill(kit, look, { key: 'master', label: 'Switch the skin on', words: 'Switch on', width: 12, isFilled: true, onPress: acts.set({ isOn: true }) })}
      </Box>
    )
  }
  const pages = Math.ceil(allSkins().length / PER_PAGE)
  const page = Math.min(panel.page, pages - 1)
  const skins = allSkins().slice(page * PER_PAGE, (page + 1) * PER_PAGE)
  const group = GROUPS.find(one => one.id === panel.group) ?? GROUPS[0]!
  return (
    <Box key="panel" flexDirection="column" width="100%" gap={1.5}>
      <Box width="100%" alignItems="center" justifyContent="space-between">
        <Text color={paint.text} weight="bold" size="heading">Skins</Text>
        {pill(kit, look, { key: 'master', label: 'Switch the skin off', words: 'Switch off', width: 12, isFilled: false, onPress: acts.set({ isOn: false }) })}
      </Box>
      {pages > 1 ? (
        <Box key="pages" width="100%" alignItems="center" justifyContent="space-between">
          {pill(kit, look, { key: 'back', label: 'Back to the skins before', words: 'Back', width: 9, isFilled: false, onPress: acts.go({ page: Math.max(0, page - 1) }) })}
          <Text color={paint.quiet} size="footnote">{`${page + 1} of ${pages}`}</Text>
          {pill(kit, look, { key: 'next', label: 'On to the next skins', words: 'Next', width: 9, isFilled: false, onPress: acts.go({ page: Math.min(pages - 1, page + 1) }) })}
        </Box>
      ) : null}
      <Box key="skins" width="100%" flexWrap="wrap">{skins.map(skin => skinCard(kit, look, room, skin, acts))}</Box>
      <Box key="groups" width="100%" flexWrap="wrap">
        {GROUPS.map(({ id, name }) => (
          <Box width="25%" flexShrink={1} minWidth={0} padding={0.25}>
            {pill(kit, look, { key: `group-${id}`, label: `Settings: ${name}`, words: name, width: '100%', isFilled: id === group.id, onPress: acts.go({ group: id }) })}
          </Box>
        ))}
      </Box>
      <Box key="settings" flexDirection="column" width="100%" gap={0.5} height={GROUP_ROWS} overflow="hidden">
        {group.id === 'colour' ? colourGroup(kit, look, panel, acts) : group.settings.map(setting => settingRow(kit, look, setting, isHere, acts))}
      </Box>
    </Box>
  )
}

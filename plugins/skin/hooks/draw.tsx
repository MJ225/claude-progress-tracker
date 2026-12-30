// The small pieces every drawing shares. Nothing here reads or writes: it turns values into elements.
import type { ButtonProps, Elements, RenderElement } from 'claude-code'

import type { Mode, Prefs } from '../types'
import { sheets } from './icons'
import type { Picture } from './icons'
import { designOf, modeOf, paintOf, skinOf } from './skins'
import type { Paint } from './skins'

export type Kit = Elements['desktop']
export type OnPress = ButtonProps['onPress']

export type Look = {
  paint: Paint
  mode: Mode
  prefs: Prefs
  /** Nothing moves. */
  isStill: boolean
  /** Letters of one width in rows and cards. */
  isMono: boolean
  /** The folder from which links to files are read. Empty where it isn't known: then only those with a full address can be opened. */
  root: string
  /** Letters one card may draw, where several share a drawing. */
  room?: number
}

export const lookOf = (prefs: Prefs, room: { mode: Mode; isStill: boolean }, root = ''): Look => ({
  paint: paintOf(skinOf(prefs.skin), room.mode, prefs.tint),
  mode: modeOf(skinOf(prefs.skin), room.mode),
  prefs,
  isStill: room.isStill || prefs.isCalm,
  // A skin with type of its own keeps it.
  isMono: prefs.hasMono && !designOf(skinOf(prefs.skin)),
  root,
})

/** What the buttons in a drawing do. The hooks module fills these in. */
export type Acts = {
  copy: (text: string, said: string) => OnPress
  /** Opens or closes the row, group or fold under `id`. */
  turn: (id: string, isOpen: boolean) => OnPress
}

/** Which rows, groups and folds are open: `id`, and how it starts. */
export type IsOpen = (id: string, atFirst: boolean) => boolean

export const show = (kit: Kit, picture: Picture, alt = ''): RenderElement => {
  const { Svg } = kit
  // Without a stated size the app loses its place in the chat when a picture is redrawn.
  return <Svg source={picture.source} alt={alt} width={picture.width} height={picture.height} />
}

type Snug = { key: string; label: string; onPress: OnPress; width: number | string; height: number; children: RenderElement }

/**
 * A button of exactly `width` by `height` cells, its middle in the middle. A plain Button
 * takes the size of the Box it holds, and the app shades all of that under the pointer.
 */
export function snug(kit: Kit, { key, label, onPress, width, height, children }: Snug): RenderElement {
  const { Box, Button } = kit
  return (
    <Box flexShrink={0} width={width} height={height} flexDirection="column">
      <Button key={key} plain label={label} onPress={onPress}>
        <Box width="100%" height={height} alignItems="center" justifyContent="center">{children}</Box>
      </Button>
    </Box>
  )
}

export const iconButton = (kit: Kit, key: string, label: string, picture: Picture, onPress: OnPress) =>
  snug(kit, { key, label, onPress, width: 3, height: 1.3, children: show(kit, picture) })

export type Copy = { mark: 'none' | 'lines' | 'plus'; label: string; text: string; said: string }

/** The copy icons under a block, at its right. A row of its own, so that it can never cover what it copies. */
export function copyRow(kit: Kit, look: Look, acts: Acts, id: string, copies: readonly Copy[]): RenderElement | null {
  const { Box } = kit
  const useful = copies.filter(copy => copy.text !== '')
  if (!look.prefs.hasCopy || useful.length === 0) return null
  return (
    <Box width="100%" justifyContent="flex-end" gap={0.5}>
      {useful.map(copy => iconButton(kit, `${id}-copy-${copy.mark}`, copy.label, sheets(copy.mark, look.paint.quiet), acts.copy(copy.text, copy.said)))}
    </Box>
  )
}

/** A few words that open or close a fold. */
export function moreLine(kit: Kit, look: Look, key: string, words: string, onPress: OnPress): RenderElement {
  const { Text } = kit
  return snug(kit, {
    key, label: words, onPress, width: '100%', height: 1.4,
    children: <Text color={look.paint.accent} weight="semibold" size="footnote" mono={look.isMono}>{words}</Text>,
  })
}

type Pill = { key: string; label: string; words: string; width: number | string; isFilled: boolean; onPress: OnPress }

/** A small rounded button of a fixed size, filled with the accent or only outlined. */
export function pill(kit: Kit, { paint }: Pick<Look, 'paint'>, { key, label, words, width, isFilled, onPress }: Pill): RenderElement {
  const { Box, Text } = kit
  return (
    <Box flexShrink={0} width={width} overflow="hidden" padding={0} borderStyle="round" borderColor={paint.accent} {...(isFilled ? { backgroundColor: paint.accent } : {})}>
      {snug(kit, {
        key, label, onPress, width: '100%', height: 1.3,
        children: <Text color={isFilled ? paint.onAccent : paint.accent} weight="semibold" size="footnote" wrap="truncate-end">{words}</Text>,
      })}
    </Box>
  )
}

// Usage, on one line above the message box.
import type { RenderElement } from 'claude-code'

import type { Meter, Usage } from '../types'
import { iconButton, pill, show } from './draw'
import type { Kit, Look, OnPress } from './draw'
import { bar, chevron } from './icons'
import { FIVE_HOURS, highest, levelOf, noteOf, WEEK } from './usage'
import type { Level, Note } from './usage'

const COMPACT = 10
/** One height for the row, whatever stands in it. */
const HIGH = 1.5

type Reading = { usage: Usage; now: number; isTwelveHour: boolean; isWorking: boolean }

export const hasReading = (usage: Usage) => usage.memory !== undefined || usage.fiveHour !== undefined || usage.week !== undefined

export const levelColor = ({ paint }: Pick<Look, 'paint'>, level: Level) => ({ calm: paint.accent, high: paint.warning, full: paint.error })[level]

/** The colour of the icon that brings the strip back: amber or red once a meter is. */
export const highestColor = (look: Pick<Look, 'paint'>, usage: Usage) => {
  const level = highest(usage)
  // Where meters have a colour each, only the week turns amber.
  return look.paint.design && level === 'high' && levelOf(usage.week?.percent ?? 0) !== 'high' ? look.paint.accent : levelColor(look, level)
}

/** A meter's bar, its number and its note, in a skin that gives each meter a colour. */
function ownColors({ paint }: Look, place: 0 | 1 | 2, level: Level) {
  const { design } = paint
  if (!design) return undefined
  const isWarning = level === 'high' && place === 2
  return level === 'full' ? { bar: paint.error, words: paint.error } : isWarning ? { bar: design.amber, words: paint.warning } : { bar: design.meters[place], words: paint.text }
}

function meter(kit: Kit, look: Look, place: 0 | 1 | 2, name: string, fullName: string, reading: Meter, note: Note | undefined): RenderElement {
  const { Box, Text } = kit
  const { paint, isStill } = look
  const level = levelOf(reading.percent)
  const own = ownColors(look, place, level)
  return (
    <Box key={name} flexShrink={0} alignItems="center" gap={0.5} height={1}>
      <Text color={paint.text} weight="bold" size="footnote">{name}</Text>
      {show(kit, bar(reading.percent, reading.before, own?.bar ?? levelColor(look, level), paint.track, isStill), `${fullName}, ${reading.percent} percent used`)}
      <Text color={own?.words ?? (level === 'calm' ? paint.text : levelColor(look, level))} weight="bold" size="footnote" tabular>{`${reading.percent}%`}</Text>
      {note ? <Text color={!note.isEarly ? paint.quiet : own && place !== 2 ? paint.text : paint.warning} size="footnote" tabular>{note.text}</Text> : null}
    </Box>
  )
}

export function strip(kit: Kit, look: Look, { usage, now, isTwelveHour, isWorking }: Reading, acts: { compact: OnPress; hide: OnPress }): RenderElement {
  const { Box } = kit
  const { paint, prefs } = look
  const note = (reading: Meter, length: number) => (prefs.hasTimeLeft ? noteOf(reading, length, now, isTwelveHour) : undefined)
  // Once memory is not calm any more, the button is what to press.
  const isFull = levelOf(usage.memory?.percent ?? 0) !== 'calm'
  return (
    <Box key="strip" width="100%" alignItems="center" gap={1} paddingX={1.1} paddingY={0.5} padding={0} borderStyle="round" borderColor={paint.accent} backgroundColor={paint.card}>
      <Box flexGrow={1} flexShrink={1} minWidth={0} flexWrap="wrap" alignItems="center" gap={1}>
        {usage.memory ? meter(kit, look, 0, 'Memory', 'Chat memory', usage.memory, undefined) : null}
        {usage.fiveHour ? meter(kit, look, 1, '5-hour', '5-hour limit', usage.fiveHour, note(usage.fiveHour, FIVE_HOURS)) : null}
        {usage.week ? meter(kit, look, 2, 'Week', 'Weekly limit', usage.week, note(usage.week, WEEK)) : null}
      </Box>
      {prefs.hasCompact ? (
        // Its place is kept while Claude works, so that nothing beside it moves.
        <Box key="compact-place" flexShrink={0} width={COMPACT} height={HIGH}>
          {isWorking ? null : pill(kit, look, { key: 'compact', label: 'Sum up this chat to make room for more', words: 'Compact', width: '100%', isFilled: isFull, onPress: acts.compact })}
        </Box>
      ) : null}
      {iconButton(kit, 'hide', 'Fold usage away', chevron(false, paint.quiet), acts.hide)}
    </Box>
  )
}

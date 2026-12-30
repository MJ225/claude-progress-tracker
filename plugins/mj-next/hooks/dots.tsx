import type { ClientSurface } from 'claude-code'

const STEP_MS = 320

/** Three dots that light in turn; they rest when the person asked for less motion. */
export default function Dots(_: unknown, surface: ClientSurface<number>) {
  const { Box, Text } = surface.elements
  if (surface.state === undefined) {
    let lit = 0
    surface.setState(lit)
    surface.every(STEP_MS, () => {
      if (surface.isMotionReduced || !surface.isWindowFocused) return
      lit = (lit + 1) % 3
      surface.setState(lit)
    })
  }
  const lit = surface.isMotionReduced ? -1 : (surface.state ?? 0)
  return (
    <Box gap={0}>
      {[0, 1, 2].map(dot => (
        <Text color={dot === lit ? 'text' : 'inactive'}>•</Text>
      ))}
    </Box>
  )
}

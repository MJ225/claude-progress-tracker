import type { ClientSurface } from 'claude-code'

/** The small mark that brings the usage strip back: three thin bars and an open arrow, in a rounded outline. */
export default function Float({ color, ground }: { color: string; ground: string }, surface: ClientSurface<boolean>) {
  const { Box, Text } = surface.elements
  if (surface.state === undefined) {
    surface.setState(true)
    // Nothing that can be drawn here is a button, so the click is read from the pointer.
    surface.onPointer(event => {
      if (event.type === 'down' && event.button === 'left') surface.post({ wants: 'strip' })
    })
  }
  return (
    <Box alignItems="center" gap={0.75} padding={0} paddingX={0.75} borderStyle="round" borderColor={color} backgroundColor={ground}>
      <Box alignItems="flex-end" gap={0.25} height={0.6}>
        {[0.25, 0.6, 0.4].map(height => (
          <Box width={0.3} height={height} backgroundColor={color} />
        ))}
      </Box>
      <Text color={color}>⌃</Text>
    </Box>
  )
}

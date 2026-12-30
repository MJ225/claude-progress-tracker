// Colour sums: how well one colour reads on another, and the smallest change that makes it readable.

export type Hex = `#${string}`

const channels = (hex: string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16))
const toHex = (parts: readonly number[]): Hex =>
  `#${parts.map(part => Math.max(0, Math.min(255, Math.round(part))).toString(16).padStart(2, '0')).join('')}`

export const isHex = (value: unknown): value is Hex => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)

/** `amount` of `over` laid on `under`, from 0 (all `under`) to 1 (all `over`). */
export function mix(under: string, over: string, amount: number): Hex {
  const top = channels(over)
  return toHex(channels(under).map((part, at) => part + (top[at]! - part) * amount))
}

function luminance(hex: string) {
  const [r, g, b] = channels(hex).map(part => {
    const share = part / 255
    return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

/** The contrast ratio of two colours, from 1 to 21. */
export function contrast(one: string, other: string) {
  const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b)
  return (light! + 0.05) / (dark! + 0.05)
}

/** Black or white, whichever reads better on `ground`. */
export const inkOn = (ground: string): Hex => (contrast('#000000', ground) >= contrast('#ffffff', ground) ? '#000000' : '#ffffff')

/** `color`, moved toward black or white only as far as it takes to reach `ratio` on every ground. */
export function readable(color: Hex, grounds: readonly string[], ratio: number): Hex {
  const passes = (candidate: string) => grounds.every(ground => contrast(candidate, ground) >= ratio)
  if (passes(color)) return color
  const toward = inkOn(grounds[0] ?? '#ffffff')
  for (let step = 1; step <= 100; step += 1) {
    const candidate = mix(color, toward, step / 100)
    if (passes(candidate)) return candidate
  }
  return toward
}

/** `color` as a turn of the wheel from 0 to 6, how vivid it is and how light, the last two from 0 to 1. */
function wheel(color: Hex) {
  const parts = channels(color).map(part => part / 255)
  const [r, g, b] = parts as [number, number, number]
  const [least, most] = [Math.min(...parts), Math.max(...parts)]
  const range = most - least
  const light = (most + least) / 2
  if (range === 0) return { turn: 0, vivid: 0, light }
  const turn = most === r ? (g - b) / range + 6 : most === g ? (b - r) / range + 2 : (r - g) / range + 4
  // All but white and all but black count as the greys they look like, not as the pure hue behind them.
  return { turn: turn % 6, vivid: (range / (1 - Math.abs(2 * light - 1))) * Math.min(1, range / 0.15), light }
}

/** The colour at `turn` whose strongest and weakest channels are `range` apart, `light` halfway between them. */
function fromWheel(turn: number, range: number, light: number): Hex {
  const part = (peak: number) => {
    const away = Math.abs(((turn - peak + 9) % 6) - 3)
    return light + (range / 2) * Math.max(-1, Math.min(1, 3 - 2 * away))
  }
  return toHex([part(0), part(2), part(4)].map(share => share * 255))
}

/**
 * `color` at one of the app's strengths: 0 is white, 900 all but black. Lightness falls evenly with the number, so two
 * colours of one strength look equally light. The hue stays. A pale one is fainter too, or a pale green would glow.
 */
export function shade(color: Hex, strength: number): Hex {
  const wanted = (1 - (0.93 * strength) / 1000) ** 3
  const { turn, vivid } = wheel(color)
  // Amber keeps more of itself when pale: a faint one turns to skin.
  const most = Math.min(1, (strength / 550) * (turn > 0.3 && turn < 1.2 ? 1.9 : 1))
  const at = (light: number) => fromWheel(turn, vivid * Math.min(most, 1 - Math.abs(2 * light - 1)), light)
  let [dark, light] = [0, 1]
  for (let step = 0; step < 14; step += 1) {
    const middle = (dark + light) / 2
    if (luminance(at(middle)) < wanted) dark = middle
    else light = middle
  }
  return at(light)
}

/** Where a colour lies between dark and light, red and green, yellow and blue: the three ways in which eyes tell colours apart. */
function placeOf(hex: string) {
  const [r, g, b] = channels(hex).map(part => part / 2.55) as [number, number, number]
  return [(3 * r + 6 * g + b) / 10, (r - g) / 2, (r + g) / 4 - b / 2]
}

/** How far apart two colours look: 0 for the same, 100 for black and white. */
export function apart(one: string, other: string) {
  const far = placeOf(other)
  return Math.hypot(...placeOf(one).map((part, at) => part - far[at]!))
}

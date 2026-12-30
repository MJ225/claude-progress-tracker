// More small pictures: the symbols of alerts, task boxes, colour dots and spaced capitals.
import type { Alert } from './extras'
import type { Picture } from './icons'
import { safe, wide } from './charts/pen'

const picture = (width: number, height: number, body: string, view = `0 0 ${width} ${height}`): Picture => ({
  source: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${view}">${body}</svg>`, width, height,
})
const line = (color: string, width = 1.6) => `fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"`

const FACE = `font-family="system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif"`

/** A word in small capitals set wide apart. */
export function capitals(word: string, color: string): Picture {
  const text = word.toUpperCase()
  const width = Math.ceil(wide(text, 10.5, true) + text.length * 1.1 + 2)
  return picture(width, 14, `<text x="0" y="10.8" ${FACE} font-size="10.5" font-weight="600" letter-spacing="1.1" fill="${color}">${safe(text)}</text>`)
}

/** One letter in the middle of a square, for those who like letters better than symbols. */
export const letter = (sign: string, size: number, color: string) =>
  `<text x="${size / 2}" y="${size * 0.72}" text-anchor="middle" ${FACE} font-size="${size * 0.62}" font-weight="700" fill="${color}">${safe(sign)}</text>`

const ALERTS: Record<Alert, { letter: string; draw: (color: string) => string }> = {
  // A page corner with a dot and a stroke: something to know.
  note: { letter: 'N', draw: color => `<circle cx="8" cy="8" r="6.2" ${line(color)}/><path d="M8 7.4v3.4" ${line(color, 1.8)}/><circle cx="8" cy="4.9" r="1" fill="${color}"/>` },
  // A bulb and its foot.
  tip: { letter: 'T', draw: color => `<path d="M5.9 10.4c-1.4-.9-2.1-2.2-2.1-3.7a4.2 4.2 0 0 1 8.4 0c0 1.5-.7 2.8-2.1 3.7v1.2H5.9zM6.5 14h3" ${line(color)}/>` },
  // A flag on its pole.
  important: { letter: 'I', draw: color => `<path d="M3.8 14V2.4M3.8 3h8.4l-2 3 2 3H3.8" ${line(color)}/>` },
  // A road sign.
  warning: { letter: 'W', draw: color => `<path d="M8 2.2l6.2 11H1.8z" ${line(color)}/><path d="M8 6.4v3" ${line(color, 1.8)}/><circle cx="8" cy="11.4" r=".95" fill="${color}"/>` },
  // A stop sign with a bar.
  caution: { letter: 'C', draw: color => `<path d="M5.4 1.8h5.2l3.6 3.6v5.2l-3.6 3.6H5.4l-3.6-3.6V5.4z" ${line(color)}/><path d="M5.2 8h5.6" ${line(color, 1.9)}/>` },
}
export const alertSign = (tone: Alert, color: string, hasLetters: boolean): Picture =>
  hasLetters ? picture(16, 16, `<rect x=".8" y=".8" width="14.4" height="14.4" rx="4" ${line(color, 1.3)}/>${letter(ALERTS[tone].letter, 16, color)}`) : picture(16, 16, ALERTS[tone].draw(color))

/** Two strokes that cross: take this away. */
export const cross = (color: string): Picture => picture(14, 14, `<path d="M3.8 3.8l6.4 6.4M10.2 3.8l-6.4 6.4" ${line(color)}/>`)

/** A box, empty or ticked. */
export const taskBox = (isDone: boolean, color: string, ink: string, border: string, hasLetters: boolean): Picture => {
  const inside = !isDone ? '' : hasLetters ? letter('x', 16, ink) : `<path d="M4.6 8.4l2.3 2.3 4.5-5.3" ${line(ink, 1.9)}/>`
  return picture(16, 16, `<rect x="1.2" y="1.2" width="13.6" height="13.6" rx="4" fill="${isDone ? color : 'none'}" stroke="${isDone ? color : border}" stroke-width="1.4"/>${inside}`)
}

/** Each colour as a dot with a fine ring, so that white shows on white. */
export const colourDots = (colors: readonly string[], ring: string): Picture =>
  picture(colors.length * 15 - 2, 13, colors.map((color, at) => `<circle cx="${at * 15 + 6.5}" cy="6.5" r="5.7" fill="${color}" stroke="${ring}" stroke-width="1"/>`).join(''))

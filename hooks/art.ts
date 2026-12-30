import type { Helper, Job, StepState } from '../types'
import { inOrder, inView, isLive, percent } from './progress'

/** One color a helper, worn by its character and its bar. */
export const TONES = ['#4DABF7', '#F783AC', '#F2B84B', '#4CC9A0', '#A78BFA', '#FF9466'] as const
export const toneOf = (helper: Helper): string => TONES[helper.tone % TONES.length] ?? TONES[0]

const GREEN = '#2F9E6E'
const AMBER = '#E08A00'
const RED = '#E5484D'
const GREY = '#8A8894'

const n = (value: number) => String(Math.round(value * 100) / 100)

const svg = (w: number, h: number, body: string, extra = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"${extra}>${body}</svg>`

/** Where a motion has got to, as the app starts a picture over at each redraw. */
const since = (now: number, seconds: number) => `animation-delay:-${n((now / 1000) % seconds)}s`

const PULSE = '@keyframes pu{0%,100%{opacity:.25}50%{opacity:1}}.pu{opacity:.8;animation:pu 2s ease-in-out infinite}@media(prefers-reduced-motion:reduce){.pu{animation:none}}'

const BODY = [
  '....BBBBBB....',
  '..BBBBBBBBBB..',
  '..BBBBBBBBBB..',
  '..BBEEBBEEBB..',
  '.BBBEEBBEEBBB.',
  '.BBBBBBBBBBBB.',
  '..BBBBBBBBBB..',
  '..BBBBBBBBBB..',
  '..BB.BBBB.BB..',
]
// four rows over the body: H the hat's color, S its shade
const HATS: readonly { rows: string[]; H: string; S: string }[] = [
  { rows: ['..............', '....HHHHHH....', '...HHHHHHHH...', '...SSSSSSSSSS.'], H: '#F2B84B', S: '#C98A1B' },
  { rows: ['...HHHHHHHH...', '..HHHHHHHHHH..', '..HHHHHHHHHH..', '....SSSSSS....'], H: '#D5DBEA', S: '#8E99B8' },
  { rows: ['..............', '.....HSSH.....', '....HHSSHH....', '..HHHHHHHHHH..'], H: '#4DABF7', S: '#2577BD' },
  { rows: ['......HH......', '......SS......', '......SS......', '.....SSSS.....'], H: '#E5484D', S: '#8A8894' },
  { rows: ['..............', '...H..HH..H...', '...HHHHHHHH...', '...SHSSSSHS...'], H: '#F2B84B', S: '#C98A1B' },
  { rows: ['...HH...HH....', '....HHHHH.....', '......SS......', '......SS......'], H: '#4CC9A0', S: '#2F8F6F' },
]

/** Rows of cells as rectangles, one for each run of a color. */
const pixels = (rows: string[], top: number, colors: Record<string, string>) =>
  rows.map((row, y) => [...row.matchAll(/(.)\1*/g)].map(run => {
    const color = colors[run[1] ?? '']
    return color ? `<rect x="${run.index}" y="${y + top}" width="${run[0].length}" height="1" fill="${color}"/>` : ''
  }).join('')).join('')

const HOP = '@keyframes hop{0%,50%,100%{transform:translateY(0)}25%{transform:translateY(-1px)}}.hop{animation:hop .9s ease-in-out infinite}@media(prefers-reduced-motion:reduce){.hop{animation:none}}'

/** One character, 14 cells wide and 13 high. */
function figure(tone: number, status: Helper['status'], now: number): string {
  const color = TONES[tone % TONES.length] ?? TONES[0]
  // another hat each time the colors come round, so no two of 36 match
  const hat = HATS[(tone + Math.floor(tone / TONES.length)) % HATS.length] ?? HATS[0]!
  const isPlain = status !== 'waiting' && status !== 'failed'
  const face =
    status === 'waiting'
      ? '<path d="M4 8.5h2M8 8.5h2" stroke="#1B1A22" stroke-width="1"/>'
      : status === 'failed'
        ? '<path d="M4 7l2 2M6 7l-2 2M8 7l2 2M10 7l-2 2" stroke="#1B1A22" stroke-width=".6"/>'
        : ''
  // each hops in its own time
  const hop = status === 'running' ? ` class="hop" style="${since(now + tone * 210, 0.9)}"` : ''
  return `<g${hop}><g shape-rendering="crispEdges">${pixels(BODY, 4, { B: color, E: isPlain ? '#1B1A22' : color })}${pixels(hat.rows, 0, { H: hat.H, S: hat.S })}</g>${face}</g>`
}

export const CHARACTER = 42

/** A helper's own little character: its color, its hat and how it is doing. */
export function character(helper: Helper, now: number): string {
  const isDim = helper.status === 'stopped' || helper.status === 'ended' || helper.status === 'failed'
  return svg(CHARACTER, CHARACTER, `<style>${HOP}</style><g transform="translate(0 3) scale(3)"${isDim ? ' opacity=".55"' : ''}>${figure(helper.tone, helper.status, now)}</g>`)
}

/** Between two colors, "#rrggbb" each. */
const blend = (from: string, to: string, share: number) =>
  `#${[1, 3, 5].map(at => {
    const [a, b] = [parseInt(from.slice(at, at + 2), 16), parseInt(to.slice(at, at + 2), 16)]
    return Math.round(a + (b - a) * share).toString(16).padStart(2, '0')
  }).join('')}`

// Repeatable pseudo-random number in [0, 1) for a whole-number seed.
// Integer mixing (murmur3-style finaliser) after adding a fixed offset.
const scatter = (seed: number): number => {
  let h = (seed + 0x9e3779b9) | 0
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

export const SCENE = 168

/**
 * The job as a hike: a numbered stop for each step up to a flag on the summit,
 * the helpers at work gathered at the one running, and a sun that rises with
 * the share done. The same colors as the list: green done, amber running.
 */
export function hike(job: Job, helpers: Helper[], width: number, now: number): string {
  const w = Math.max(180, width)
  const h = SCENE
  const share = percent(job) / 100
  const { from, to } = inView(job, Math.min(8, Math.floor(w / 36)))
  const steps = job.steps.slice(from, to)
  const [left, right] = [26, w - 46]
  const place = (at: number) => ({ x: left + (right - left) * at, y: 138 - 62 * at + Math.sin(at * Math.PI * 3) * 6 })
  const spots = steps.map((step, i) => ({ step, number: from + i + 1, ...place(steps.length === 1 ? 0.5 : i / (steps.length - 1)) }))
  const top = place(1)
  const summit = { x: w - 18, y: top.y - 15 }

  const line = Array.from({ length: 41 }, (_, i) => place(i / 40))
  const trail = (points: { x: number; y: number }[]) => points.map((point, i) => `${i === 0 ? 'M' : 'L'}${n(point.x)} ${n(point.y)}`).join('')
  const running = spots.find(spot => spot.step.state === 'running')
  const last = [...spots].reverse().find(spot => spot.step.state !== 'pending')
  const here = running ?? (job.isFinished ? { ...summit, y: summit.y } : last)
  const walked = here ? line.filter(point => point.x <= here.x) : []
  const ground = `${trail(line)}L${n(summit.x)} ${n(summit.y)}L${w} ${n(summit.y + 6)}V${h}H0V${n(line[0]!.y + 4)}Z`

  const stars = Array.from({ length: Math.round(w / 9) }, (_, i) => `<circle cx="${n(scatter(i) * w)}" cy="${n(scatter(i + 99) * 84)}" r="${n(0.5 + scatter(i + 7) * 0.7)}" fill="#fff" opacity="${n((0.3 + scatter(i + 31) * 0.6) * (1 - share))}"/>`).join('')
  const sun = { x: w * 0.6, y: 128 - 92 * share }
  const hills = (seed: number, base: number, rise: number, fill: string) => {
    const points = Array.from({ length: 9 }, (_, i) => `${n((w * i) / 8)} ${n(base - rise * scatter(seed + i))}`)
    return `<path d="M0 ${h}L${points.join('L')}L${w} ${h}Z" fill="${fill}"/>`
  }

  const stops = spots.map(({ step, number, x, y }) => {
    const label = (fill: string) => `<text y="3.6" text-anchor="middle" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif" font-size="10" font-weight="700" fill="${fill}">${number}</text>`
    const mark = {
      done: `<circle r="9" fill="${GREEN}" stroke="#fff" stroke-width="1.5"/><path d="M-3.8 .3l2.6 2.8l4.8-5.6" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
      running: `<circle r="16" fill="#FFC14D"${job.pausedAt === null ? ` class="pu" style="${since(now, 2)}"` : ' opacity=".35"'}/><circle r="10.5" fill="#FFC14D" stroke="#fff" stroke-width="1.8"/>${label('#3A2600')}`,
      pending: `<circle r="8.5" fill="#2B2D4F" stroke="#C9CBE4" stroke-width="1.3" stroke-dasharray="2.6 2"/>${label('#E4E5F4')}`,
      failed: `<circle r="9" fill="${RED}" stroke="#fff" stroke-width="1.5"/><path d="M-3-3L3 3M3-3L-3 3" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`,
      skipped: `<circle r="8.5" fill="#6D6C80" stroke="#C9CBE4" stroke-width="1.3"/><path d="M-3.5 0h7" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`,
    }[step.state]
    return `<g transform="translate(${n(x)} ${n(y)})">${mark}</g>`
  }).join('')

  // the crew: helpers at work, else one for Claude itself
  const live = inOrder(helpers).filter(isLive)
  const crew = live.length > 0 ? live.slice(0, 5).map(one => ({ tone: one.tone, status: one.status })) : [{ tone: 5, status: job.isFinished ? ('done' as const) : job.pausedAt === null ? ('running' as const) : ('waiting' as const) }]
  const size = 1.9
  const wide = 14 * size
  const apart = Math.min(wide + 1, 26)
  const span = apart * (crew.length - 1) + wide
  const at = here ?? spots[0] ?? summit
  const start = Math.max(4, Math.min(w - span - (job.isFinished ? 30 : 4) - (live.length > crew.length ? 24 : 0), at.x - span / 2))
  const feet = at.y - (job.isFinished ? 0 : 13)
  const people = crew.map((one, i) => `<g transform="translate(${n(start + i * apart)} ${n(feet - 13 * size)}) scale(${size})">${figure(one.tone, one.status, now)}</g>`).join('')
  const more = live.length > crew.length ? `<text x="${n(start + span + 3)}" y="${n(feet - 6)}" font-family="-apple-system,sans-serif" font-size="11" font-weight="700" fill="#fff">+${live.length - crew.length}</text>` : ''

  const unseen = job.total - to
  const ahead = unseen > 0 ? `<text x="${n(summit.x - 3)}" y="${n(summit.y + 20)}" text-anchor="middle" font-family="-apple-system,sans-serif" font-size="11" font-weight="700" fill="#fff">+${unseen}</text>` : ''
  const flag = job.isFinished && job.done === job.total ? '#FFC14D' : '#C9CBE4'
  const party = job.isFinished && job.done === job.total
    ? Array.from({ length: 26 }, (_, i) => `<rect x="${n(scatter(i + 3) * w)}" y="${n(6 + scatter(i + 60) * 74)}" width="4" height="4" rx="1" fill="${TONES[i % TONES.length]}" transform="rotate(${Math.round(scatter(i + 9) * 90)} ${n(scatter(i + 3) * w)} ${n(6 + scatter(i + 60) * 74)})"/>`).join('')
    : ''

  return svg(w, h,
    `<style>${PULSE}${HOP}</style><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${blend('#11153A', '#4E9BDB', share)}"/><stop offset=".75" stop-color="${blend('#45306F', '#FFD3A1', share)}"/></linearGradient>` +
    `<radialGradient id="sun"><stop offset=".35" stop-color="#FFE9A8"/><stop offset=".4" stop-color="#FFD76A" stop-opacity=".55"/><stop offset="1" stop-color="#FFD76A" stop-opacity="0"/></radialGradient><clipPath id="frame"><rect width="${w}" height="${h}" rx="12"/></clipPath></defs>` +
    `<g clip-path="url(#frame)"><rect width="${w}" height="${h}" fill="url(#sky)"/>${stars}<circle cx="${n(sun.x)}" cy="${n(sun.y)}" r="46" fill="url(#sun)"/>` +
    // seeds picked for the shape of the two ridges
    hills(18316258, 112, 44, blend('#2C2A5E', '#7FA3C9', share)) + hills(18956465, 132, 34, blend('#25244F', '#5C86A8', share)) + party +
    `<path d="${ground}" fill="${blend('#1B1D42', '#2F5A57', share)}"/>` +
    `<path d="${trail(line)}L${n(summit.x)} ${n(summit.y)}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2" stroke-dasharray="1 6" stroke-linecap="round"/>` +
    (walked.length > 1 ? `<path d="${trail(walked)}${job.isFinished ? `L${n(summit.x)} ${n(summit.y)}` : ''}" fill="none" stroke="#7EE2B8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>` : '') +
    `<path d="M${n(summit.x)} ${n(summit.y)}v-26" stroke="#fff" stroke-width="2" stroke-linecap="round"/><path d="M${n(summit.x - 1)} ${n(summit.y - 26)}l-15 5l15 6z" fill="${flag}"/>` +
    `${stops}${people}${more}${ahead}</g>`,
  )
}

/** The hike, for a person who hears it. */
export const hikeAlt = (job: Job) => `${percent(job)}% of the way: ${job.done} of ${job.total} steps${job.step ? `, now at ${job.step}` : ''}`

export const ICON = 20

/** A tick done, a live dot running, a clock ahead, a cross failed, a dash skipped. */
export function icon(state: StepState, now: number, isStill = false): string {
  const line = 'fill="none" stroke-linecap="round" stroke-linejoin="round"'
  return svg(ICON, ICON, {
    done: `<circle cx="10" cy="10" r="8" fill="${GREEN}"/><path d="M6.4 10.3l2.5 2.6l4.8-5.6" ${line} stroke="#fff" stroke-width="2"/>`,
    running: `<style>${PULSE}</style><circle cx="10" cy="10" r="8.5" fill="${AMBER}" opacity=".25"/><circle cx="10" cy="10" r="5" fill="${AMBER}"${isStill ? '' : ` class="pu" style="${since(now, 2)}"`}/>`,
    pending: `<circle cx="10" cy="10" r="7.2" ${line} stroke="${GREY}" stroke-width="1.6"/><path d="M10 6.2V10l2.6 1.7" ${line} stroke="${GREY}" stroke-width="1.6"/>`,
    failed: `<circle cx="10" cy="10" r="8" fill="${RED}"/><path d="M7.2 7.2l5.6 5.6M12.8 7.2l-5.6 5.6" ${line} stroke="#fff" stroke-width="2"/>`,
    skipped: `<circle cx="10" cy="10" r="7.2" ${line} stroke="${GREY}" stroke-width="1.6"/><path d="M7 10h6" ${line} stroke="${GREY}" stroke-width="1.8"/>`,
  }[state])
}

/** The color of a step's length in the bar: one flat color each, on a light and a dark background. */
export const FILL: Record<StepState, string> = { done: GREEN, running: AMBER, failed: RED, skipped: GREY, pending: 'promptBorder' }

// A colour and an icon for each kind. The icons are line drawings made for this mod, on a 16 by 16
// grid. A mod is not told whether the app is light or dark, so every colour stands out from both
// panels, by 3 to 1 or more.

import type { Kind } from './kinds'

export type Picture = { source: string; size: number }

const LOOK: Record<Kind, { color: string; mark: string }> = {
  // A leaning stroke, as typed.
  slash: { color: '#dd6232', mark: '<path d="M10.2 2.6 5.8 13.4"/>' },
  // An arrow leaving an open tray.
  ship: { color: '#8a5ef1', mark: '<path d="M8 10.8V2.4M4.6 5.6 8 2.4l3.4 3.2M3 11.2v2.2h10v-2.2"/>' },
  // A warning sign with soft corners.
  fix: { color: '#e8483c', mark: '<path d="M7.1 3.2a1 1 0 0 1 1.8 0l4.7 8.7a1 1 0 0 1-.9 1.5H3.3a1 1 0 0 1-.9-1.5zM8 6.4v2.9M8 11.3v.05"/>' },
  // A play mark.
  test: { color: '#15955a', mark: '<path d="M4.6 3.5a.7.7 0 0 1 1-.6l7.2 4.5a.7.7 0 0 1 0 1.2l-7.2 4.5a.7.7 0 0 1-1-.6z"/>' },
  // A magnifier.
  review: { color: '#088cac', mark: '<path d="M11.4 6.9a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0zM13.6 13.6l-3.4-3.5"/>' },
  // A pencil lying on a slant, with the band that holds its rubber.
  write: { color: '#3b7cf6', mark: '<path d="M2.6 13.4 3.4 10 10.9 2.5l2.6 2.6L6 12.6zM9 4.4 11.6 7"/>' },
  // A question mark.
  ask: { color: '#cb6d06', mark: '<path d="M5 6c0-1.9 1.3-3.2 3-3.2s3 1.2 3 2.8c0 2.2-3 2.2-3 4.6M8 13.1v.05"/>' },
  // An arrow to the right.
  other: { color: '#767a94', mark: '<path d="M2.6 8h10.8M9 3.8 13.4 8 9 12.2"/>' },
}

const picture = (size: number, view: number, color: string, width: number, body: string, more = ''): Picture => ({
  source:
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${view} ${view}">` +
    `<g fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${more}>${body}</g></svg>`,
  size,
})

export const colorOf = (kind: Kind): string => LOOK[kind].color

export const icon = (kind: Kind): Picture => picture(15, 16, LOOK[kind].color, 1.5, LOOK[kind].mark)

export const CLOSE = picture(10, 10, '#808080', 1.2, '<path d="M1.2 1.2l7.6 7.6M8.8 1.2 1.2 8.8"/>', ' opacity="0.7"')

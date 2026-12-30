// How many lines a label takes. The app reports the section's width in character
// cells and measures no text for a mod, so this counts characters.

// Cells the icon and the gap after it take.
const ICON = 4
// Letters are mostly narrower than a cell.
const LETTERS_PER_CELL = 1.25

function widthOf(text: string): number {
  let cells = 0
  for (const char of text) cells += (char.codePointAt(0) ?? 0) >= 0x1100 ? 2 : 1
  return cells
}

/** Lines `text` takes when wrapped at spaces to `columns` cells. */
export function linesOf(text: string, columns: number): number {
  let lines = 1
  let used = 0
  for (const word of text.split(' ')) {
    let width = widthOf(word)
    if (used > 0 && used + 1 + width <= columns) {
      used += 1 + width
      continue
    }
    if (used > 0) lines += 1
    while (width > columns) {
      lines += 1
      width -= columns
    }
    used = width
  }
  return lines
}

/** The lines a row is made tall enough for: one, or two where the label does not fit. */
export const rowLines = (label: string, bodyColumns: number): 1 | 2 =>
  linesOf(label, Math.max(1, Math.floor((bodyColumns - ICON) * LETTERS_PER_CELL))) > 1 ? 2 : 1

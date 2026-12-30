// The app's own card at the end of a reply asks a question and shows its answers as
// buttons. Suggestions beside it should add to those buttons, not repeat them.

import { clean } from './clean'
import type { Step } from '../types'

const LISTS = /^(actions|options|choices|buttons|replies|answers)$/i
const MOST = 8

/** The buttons a closing card shows, read from what its tool was given or gave back. */
export function choicesIn(value: unknown, depth = 0): string[] {
  if (depth > 5 || typeof value !== 'object' || value === null) return []
  const found = Object.entries(value).flatMap(([key, inner]) => {
    // Only what stands in a list of buttons is one: a file or a heading has a title too.
    if (!LISTS.test(key) || !Array.isArray(inner)) return choicesIn(inner, depth + 1)
    return inner.flatMap((item: unknown) => {
      const button = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>
      // The app's own buttons come as a name such as `fix_ci`.
      const name = typeof button.action === 'string' ? button.action.replace(/_/g, ' ') : undefined
      const label = typeof item === 'string' ? item : (button.label ?? button.title ?? button.text ?? name)
      const shown = typeof label === 'string' ? clean(label)?.replace(/\s+/g, ' ').slice(0, 80) : undefined
      return shown ? [shown] : []
    })
  })
  return [...new Set(found)].slice(0, MOST)
}

const FILLER = new Set(['a', 'an', 'the', 'it', 'its', 'this', 'that', 'please', 'now', 'yes'])
const wordsOf = (text: string) => {
  const all = text.toLowerCase().match(/[\p{L}\p{N}\p{M}_]+/gu) ?? []
  const telling = all.filter(word => !FILLER.has(word))
  return telling.length > 0 ? telling : all
}

/** Whether a suggestion only says again what one of the buttons says. */
function repeats(step: Step, choice: string): boolean {
  const wanted = wordsOf(choice)
  if (wanted.length === 0) return false
  return [step.label, step.prompt].some(text => {
    const words = wordsOf(text)
    if (words.join(' ') === wanted.join(' ')) return true
    // "Fix the bug" and "Fix the bug in cart.py" are one suggestion. A single word is too little
    // to go by, and with many more words after it the suggestion says something of its own.
    return wanted.length > 1 && words.length <= wanted.length + 3 && wanted.every((word, at) => words[at] === word)
  })
}

export const withoutChoices = (steps: readonly Step[], choices: readonly string[]): Step[] =>
  steps.filter(step => !choices.some(choice => repeats(step, choice)))

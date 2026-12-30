// The files this turn has written, and which of them were not there before.
import type { Change, Fate } from '../types'

const files = new Map<string, Fate>()

/** With a new turn all of that is history. */
export const nextTurn = () => files.clear()

export const fateOf = (path: string | undefined) => (path === undefined ? undefined : files.get(path))

/** A file made in this turn stays a new one, however often it is changed after. */
export const noteFate = (path: string, fate: Fate) => files.set(path, fateOf(path) === 'new' ? 'new' : fate)

export const fateFrom = ({ isNew }: Change): Fate => (isNew ? 'new' : 'changed')

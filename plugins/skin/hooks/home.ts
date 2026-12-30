// The folder a chat is in. A link such as `src/price.ts` starts there, so it can be opened only while that is certain.
import { withFullLinks } from './marks'

/** A folder that no chat is in, so that no full address leads into it. */
const NOWHERE = '/\u0000'

/** Whether a link in the text leads to another place in another folder. */
export const isBound = (text: string) => withFullLinks(text, '') !== withFullLinks(text, NOWHERE)

/** Whether there is a link to a file that opens, for which it matters if it is in the chat's folder. */
export const isLed = (text: string) => withFullLinks(text, NOWHERE).includes('](file:///')

/** What is kept with a chat: the one folder it has been in, empty once there was a second one, null while nothing is known. */
export type Home = string | null

/** Where links start from, seen from the folder the chat is in now. Empty where that isn't certain. */
export const startOf = (home: Home, now: string) => (home === now ? now : '')

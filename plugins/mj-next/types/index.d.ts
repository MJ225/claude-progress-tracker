/** One thing the person may want to ask next. */
export type Step = { label: string; prompt: string }

/** What the row shows: the dots while Claude is asked, then the rows. */
export type Offer =
  | { phase: 'thinking' }
  | { phase: 'ready'; steps: Step[] }

declare module 'claude-code' {
  interface PluginState {
    'mj-next': {
      /** The row's content; null draws nothing. */
      offer: Shaped<Offer | null>
      /** Ids of the helpers at work now. */
      helpers: string[]
    }
  }
}

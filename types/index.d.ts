export type StepState = 'done' | 'running' | 'pending' | 'failed' | 'skipped'

export type Job = {
  id: string
  title: string
  done: number
  total: number
  step: string
  steps: { title: string; state: StepState }[]
  /** No step is running or still to come, whether or not one failed. */
  isFinished: boolean
  /** This mod's own tool, or the checklist of a project thread. */
  source: 'steps' | 'thread' | 'request'
  startedAt: number
  endedAt: number | null
  /** Since when nobody has been at it, though it is not finished. */
  pausedAt: number | null
  /** How long it stood still before that, left out of its time. */
  idleMs: number
  /** What helpers already there had used as it began, by their id. */
  base: Record<string, { usd: number; tokens: number }>
  /** What it cost, Claude's own work and its helpers', and the session's total when last looked at. Absent where the engine tells no cost, and on a job an earlier version kept. */
  cost?: { at: number; usd: number }
  /** How steps have gone, those that ran together as one: those ended and the time worked, when first listed and when one last ended. Absent on a job an earlier version kept. */
  pace?: { firstEnded: number; firstMs: number; ended: number; endedMs: number }
}

export type HelperStatus = 'running' | 'waiting' | 'done' | 'failed' | 'stopped' | 'ended'

export type Helper = {
  id: string
  /** Which of the colors it wears, the order it was first seen in. */
  tone: number
  task: string
  type: string
  activity: string
  /** Such as "Opus 5.5"; empty while not known. */
  model: string
  effort: string
  /** Read and written over all its requests, the cached ones too. */
  tokens: number
  /** Its own parts, where it keeps them; null where it does not. */
  parts: { done: number; total: number; step: string } | null
  status: HelperStatus
  /** When its latest run began. */
  startedAt: number
  /** Time at work before `workingSince`; null when it ended before this mod saw it. */
  workedMs: number | null
  /** Null while it waits or once it has ended. */
  workingSince: number | null
  /** Null while it is still at work. */
  endedAt: number | null
  /** Null until the engine has priced a request of it. */
  usd: number | null
  isRoughPrice: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'progress-tracker': {
      job: Shaped<Job | null>
      /** A job left unfinished when something else was asked, until it is picked up again or steps for another job come. */
      held: Shaped<Job | null>
      /** What Claude last said to the person, or that they stopped it: what a reply is told from. */
      said: string
      /** Whether the panel is on screen, for the button above the prompt. */
      isPanelShown: boolean
      /** Closed with the cross: nothing of it shows until the command is run. */
      isClosed: boolean
      /** The job the bar put itself away for, or that the person asked to keep on screen; the id is empty with no job. */
      resting: { id: string; is: 'away' | 'kept' } | null
      helpers: Shaped<Helper[]>
      now: number
      hasAutoOpened: boolean
      /** How long a step took in each of the last jobs, in any chat. */
      stepTimes: number[]
      /** The job the panel last opened itself for. */
      openedFor: string
      /** Null until the person folds or unfolds them: a long list starts folded. */
      isEndedFolded: boolean | null
    }
  }
}

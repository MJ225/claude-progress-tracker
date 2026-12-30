export type Mode = 'light' | 'dark'

/** One colour the person changed: which one, and to what. */
export type Tint = {
  role: 'run' | 'read' | 'change' | 'find' | 'web' | 'service' | 'rest' | 'accent'
  color: string
}

/** Every choice in the settings panel. */
export type Prefs = {
  /** False turns the whole mod off, with the other choices kept. */
  isOn: boolean
  skin: string
  hasColors: boolean
  hasMono: boolean
  hasStrip: boolean
  /** A new chat starts with the usage strip hidden behind its icon. */
  startsHidden: boolean
  hasTimeLeft: boolean
  hasCompact: boolean
  /** Our card, one whose words can be selected, or the app's own table. */
  tables: 'card' | 'select' | 'plain'
  hasCopy: boolean
  foldsCode: boolean
  foldsCalls: boolean
  opensGroups: boolean
  isCalm: boolean
  /** Charts and maths drawn as pictures. */
  hasCharts: boolean
  /** Claude is told which charts it can draw. */
  hasChartNote: boolean
  hasMaths: boolean
  /** Alert boxes and lists of tasks. */
  hasAlerts: boolean
  /** What the app's own commands answer, as cards. */
  hasCommands: boolean
  /** The colour of code inside a sentence. */
  code: 'skin' | 'red' | 'app'
  /** Letters where there would be symbols. */
  hasLetters: boolean
  /** The one changed colour, and the skin it was changed in: no other skin has it. */
  tint: (Tint & { skin: string }) | null
}

/** What this computer and the app say about how things should look. */
export type Room = {
  mode: Mode
  /** The computer asks for less motion. */
  isStill: boolean
  isTwelveHour: boolean
}

/** One limit: how full it is, how full it was before, and when it empties. */
export type Meter = { percent: number; before: number; resetsAt?: number }
export type Usage = { memory?: Meter; fiveHour?: Meter; week?: Meter }

/** `head`: what is said above the place, such as the file it is in. */
export type Hunk = { oldStart: number; newStart: number; lines: string[]; head?: string }
/** `isRough`: the counts are not known. */
export type Change = { path: string; isNew: boolean; added: number; removed: number; hunks: Hunk[]; isRough?: true }

/** Whether a written file is one that was not there before. */
export type Fate = 'new' | 'changed'

/** What was seen of a call while it ran. The desktop app gives a drawing only a result's text. */
export type Ran = {
  /** In milliseconds, once it has ended. */
  ms?: number
  /** For a command, the folder the chat was in as it began. */
  home?: string
  /** How its file stood by then. */
  fate?: Fate
  /** What an edit changed. */
  change?: Change
  /** The result holds more than text, such as a picture. */
  hasMore?: true
}

export type Panel = { group: string; page: number; role: Tint['role'] }

/** A skin of the person's own: every colour by its role, for light and for dark. */
export type OwnSkin = { id: string; name: string; light: Record<string, string>; dark: Record<string, string>; hasBrightTiles?: true; head?: Record<Mode, string>; base?: string }

/** The folder this chat is in, and the skin only it has: chosen here, or shared by a file in it. Null: the usual one. */
export type Here = { root: string; skin: string | null }

declare module 'claude-code' {
  interface PluginState {
    'skin': {
      prefs: Shaped<Prefs>
      room: Shaped<Room>
      usage: Shaped<Usage>
      /** The time the strip counts from, in milliseconds. */
      now: number
      panel: Shaped<Panel>
      own: Shaped<OwnSkin[]>
      here: Shaped<Here>
      /** The one folder the chat has been in; empty once there was a second one, null while nothing is known. */
      home: string | null
      /** Whether the usage strip was opened or hidden in this chat; null until then. */
      strip: boolean | null
      /** Rows, groups and folded blocks the person opened or closed, by id. */
      open: StateFamily<boolean | null>
      /** What was noted while a call ran, by its id. */
      ran: StateFamily<Ran | null>
      /** Whether a chart, by its reply and place, has come in once already. */
      risen: StateFamily<boolean>
      /** Whether Claude is at work on an answer. */
      answering: boolean
      /** Counts, for each call, how often its row passed from our card to another drawing or back. */
      swaps: StateFamily<number>
    }
  }
}

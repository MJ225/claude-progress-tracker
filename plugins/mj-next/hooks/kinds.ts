// Which kind of step a suggestion is. The kind picks the colour and the icon.

export type Kind = 'slash' | 'ship' | 'fix' | 'test' | 'review' | 'write' | 'ask' | 'other'

const WORDS: Record<Exclude<Kind, 'slash' | 'other'>, string> = {
  ship: 'commit push merge publish send deploy release ship submit share post',
  fix: 'fix debug repair undo remove resolve revert delete restore solve',
  test: 'run test try start verify rerun retest retry launch validate',
  review: 'review check show find compare summarise summarize list read inspect look audit search',
  write:
    'build write add create update change install make draft edit rename implement generate refactor rewrite set replace move document',
  ask: 'why what how can explain when where who which is are does do should could would will',
}

const KIND_OF = new Map<string, Kind>()
for (const [kind, words] of Object.entries(WORDS)) {
  for (const word of words.split(' ')) KIND_OF.set(word, kind as Kind)
}

// Words that open a request politely and say nothing about what it is. "Can
// you run it" is a run; "Can it scale" is still a question.
const OPENER =
  /^(?:please|kindly|ok(?:ay)?|now|then|next|also|just|and|let['’]?s|let us|go ahead(?: and)?|yes|yep|sure|no|(?:can|could|would|will) (?:you|we)|i(?:['’]d| would) like (?:you )?to|i want (?:you )?to|help me(?: to)?)(?=[\s,:]|$)[\s,:]*/i

const PULL_REQUEST = /^(?:open|create|make|raise|draft)\s+(?:an?\s+|the\s+)?(?:draft\s+)?(?:pr|pull request|merge request)\b/i

function kindOfText(text: string): Kind {
  let rest = text.trim()
  if (/^\/[a-z0-9]/i.test(rest)) return 'slash'
  for (let cut = rest.replace(OPENER, ''); cut !== rest; cut = rest.replace(OPENER, '')) rest = cut
  if (PULL_REQUEST.test(rest)) return 'ship'
  const word = /^[a-z]+(?:-[a-z]+)?/i.exec(rest)?.[0].toLowerCase() ?? ''
  // "Do we need it?" asks; "Do the second one" does not.
  if (word === 'do' && !rest.includes('?')) return 'other'
  return KIND_OF.get(word) ?? KIND_OF.get(word.replace('-', '')) ?? KIND_OF.get(word.split('-')[0] ?? '') ?? 'other'
}

/** The label decides, since it is what the person sees; the prompt only settles a tie. */
export function kindOf(label: string, prompt: string): Kind {
  const seen = kindOfText(label)
  return seen === 'other' ? kindOfText(prompt) : seen
}

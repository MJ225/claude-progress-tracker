// What Claude is told when a reply is done: write the person's next message for them, a few ways.

/** Under a question card some drafts will still say what its buttons say, and are thrown out. These many leave enough. */
export const WITH_SPARES = 5

const quoted = (choices: readonly string[]) => choices.map(choice => JSON.stringify(choice)).join(', ')

/** `isJob`: Claude has just done something for them, so there is always a next message to draft. */
export function question(withCommands: boolean, choices: readonly string[] = [], isJob = false): string {
  const rules = [
    'Nobody who missed this chat could have written it, because it calls things what this chat calls them.',
    'It takes the work further from where it stands now. Asking again for what is finished, or a bare thank-you, does not.',
    'It sounds like them speaking to you, in the language and tone they use here.',
    choices.length > 0
      ? `They already have buttons that say ${quoted(choices)}, so it asks for something none of those do, however worded.`
      : 'Where your reply ended on a question to them, the first draft is their likeliest answer.',
    withCommands
      ? 'It uses a slash command or skill only where this chat lists that one as available and it is clearly the right tool. Button and message then both begin with its /name.'
      : 'It leaves slash commands and skills out.',
  ]
  return `[Automatic request from an add-on in the app. The person did not write it. A program picks up your answer, so give it at once, with no tools and no thinking first.]

The person has just read your last reply. Draft ${choices.length > 0 ? WITH_SPARES : 3} messages they might type to you next, likeliest first. Each becomes a button that puts the message in their box, to change or send as they like.

What every draft needs:
${rules.map((rule, at) => `${at + 1}. ${rule}`).join('\n')}
${isJob
    ? 'You have just finished something for them, so a next step exists, however small the job and however short your reply. Go by what they asked for and what you made or changed, not by your closing words: it can be looked at, tried out, used, added to or changed. Write at least two drafts.'
    : 'A few that fit are better than all of them with a filler. If none fits, answer NONE.'}

Write one line of JSON per draft and no other words:
{"button": "...", "message": "..."}
The message is one or two short sentences that make sense without the button. The button sums it up in about 22 characters. It begins with a verb or a question word${withCommands ? ', or with the /name' : ''}.`
}

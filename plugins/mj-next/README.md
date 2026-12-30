# Next Action for Claude Code

Version 0.2.6, made by MJ.

**Suggests the next steps to ask your AI.**

Not sure what to say to Claude next? Under the heading "Next action", right above the message box, this mod lists a few messages that would move your chat along. Click one and it is typed out for you, ready to change or send. Sending is always up to you.

![The Next Action list: three suggestions, each with a coloured icon, above a message box that shows the first one in grey](../../images/next-action.png)

*Illustration, drawn with the mod's own icons. The suggestions are examples.*

Made for the Code tab of the Claude desktop app. It also draws a plain list in a terminal.

## Install

In a terminal:

```bash
claude plugin marketplace add MJ225/my-claude-mods
claude plugin install mj-next@mj-mods
```

Then start a new chat. Its automated tests pass on Claude Code 2.1.358.

Use only one mod of this kind at a time. Two would each ask Claude after every reply, and you would pay for both.

Mods run with your own permissions, like any program you install. Read the code first if you don't know where it came from.

## Update

```bash
claude plugin marketplace update mj-mods
claude plugin update mj-next@mj-mods
```

## Use

There is nothing to set up.

**When you see it.** Once Claude has answered and any helpers it sent out are done too. There are three suggestions at most. A finished job always counts, even if all Claude says at the end is "Done.": it is a job if Claude used a tool (the app's closing question card is none) or was at it for a minute or more. No list comes after a brief answer to a plain question, after a longer one that leaves nothing to follow up, after a reply you stopped, or when asking Claude for ideas fails or takes more than half a minute.

**When it goes.** As soon as you send a message, click a suggestion or close the list with ✕. Switch to another chat and back, and the list is still there.

**Without the mouse.** While your message box is empty, Tab or the right arrow puts the first suggestion in it. You can read it there beforehand, in grey. Claude Code has a grey hint of its own in that spot, and ✕ brings it back. Where there was no such hint, the grey words go once you type or send, because a mod has no way to clear them sooner.

**Your own words are safe.** A suggestion you click goes below anything you had already typed.

**With a question card.** When Claude ends on the app's card with answer buttons, the list offers other things than those buttons.

**In a terminal.** Keys 4, 5 and 6 pick a suggestion and 9 closes the list. The lower numbers are left free for other mods.

## Cost

Usually one short extra request per finished reply. Some failed requests are tried again, and after a finished job Claude is asked once more if its first answer can't be used. Each request reuses the chat's cached context, so most of its cost is re-reading the chat at the cached price, and it grows with the length of the chat. It counts towards your plan. The debug log has the token counts of each request that was answered. If the chat was closed when the reply came and you open it an hour later, there is no list, because the cheap price has run out by then.

The mod sends nothing anywhere else.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| Words that earn a list | 15 | For plain answers: one with fewer words gets no list. Finished jobs get theirs regardless. At 0, short answers count too. |
| Include commands and skills | on | A suggestion may start with a slash command, if your chat has that command. |
| Preview the top suggestion | on | Writes it faintly in the empty message box. |

## Known limits

- In the Mac app you can't move through the list with the arrow keys. Click a suggestion instead.
- After you press ✕, the faint text can stay in the message box until you type or send something.

## Licence

[MIT](LICENSE), © 2026 MJ

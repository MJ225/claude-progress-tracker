# Progress tracker for Claude Code

Version 0.15.1, made by MJ.

See how far Claude has got. A one-line progress bar sits above the message box, and a side panel lists every step and every helper Claude sends off: what each is working on, how long it has been running and roughly what it has cost.

Made for the Code tab of the Claude desktop app. It also draws in a terminal.

## Install

You need Claude Code 2.1.287 or later. In a terminal:

```bash
claude plugin marketplace add MJ225/claude-progress-tracker
claude plugin install progress-tracker@mj-progress-tracker
```

Then start a new chat.

Mods run with your own permissions, like any program you install. Read the code first if you don't know where it came from.

## Update

```bash
claude plugin marketplace update mj-progress-tracker
claude plugin update progress-tracker@mj-progress-tracker
```

## Use

There is nothing to set up. Ask Claude for a job of three steps or more, and the bar and the panel come up by themselves. They also come up for three helpers or more. Smaller work shows nothing.

| Command | What it does |
| --- | --- |
| `/progress-tracker` | Shows the bar and opens the panel, also for small work or a finished job |
| `/progress-tracker off` | Closes both for this chat, like the small ✕ on the bar |

**The bar**
- The step at work is on the left, then one block for each step, the % and the time left.
- In the desktop app, "Show panel" and the ✕ appear when you point at the bar.
- Ten seconds after a job is finished the bar goes by itself. The panel stays until your next message, or until you close it.

**The panel**
- A hike with a numbered stop for each step: green once done, amber while running. The helpers at work gather there, and the sun rises with the share done.
- Below it: the cost, tokens and time, every step as done, running or planned, then every helper with its own little character.
- The bar is fixed at the foot and the rest scrolls. In the desktop app it catches up after each scroll.

**Paused jobs**
- A paused job stays when you answer Claude, or say something like "yes".
- Ask for something else and it steps aside. Say "continue" and it comes back with its time and helpers.

**Time left** is a guess: the average time of the steps that ended, times the steps to come. Steps that run together count as one. Until one step has ended, it goes by your last ten jobs.

## What it costs

- It makes no model calls of its own and sends nothing anywhere.
- It adds a short note to Claude's instructions on when to list steps, and Claude sends step updates along with its other work. In a small test of version 0.15.0, that added about 1.5 seconds to a 3-step job.
- The cost it shows is what the session cost since the job began: Claude's own work, its helpers, and any small calls other mods make meanwhile. Tokens are the helpers' only. Costs are estimates at API prices, not a bill.

## Known limits

- If Claude has just asked something and you ask about something unrelated, the old job can stay on screen.
- Helpers started by a workflow are not listed.

## Licence

[MIT](LICENSE), © 2026 MJ

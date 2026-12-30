# My Claude mods

Mods for Claude Code, made by MJ. Each one lives in its own folder and has its own version, so you can install just the ones you want.

| Mod | What it does |
| --- | --- |
| [Progress tracker](plugins/progress-tracker) | A progress bar above the message box and a side panel: steps, helpers, time left and cost |
| [Next Action](plugins/mj-next) | Suggests the next steps to ask your AI: a short list above the message box, ready to click, edit and send |

**Progress tracker**

The bar, above the message box:

![The progress bar: the step at work, three green blocks and an amber one, 75%, under a minute left](images/progress-tracker-bar.png)

The side panel:

<img src="images/progress-tracker-panel.png" width="480" alt="The side panel: a hike picture with a stop for each step, the cost, tokens and time, four steps and one helper at work">

**Next Action**

Suggests the next steps to ask your AI. When Claude finishes, up to three appear above the message box:

![The Next Action list: three suggestions, each with a coloured icon, above a message box that shows the first one in grey](images/next-action.png)

*Illustration, drawn with the mod's own icons. The suggestions are examples.*

- **Click one** and the full message is typed out for you. Change it if you like, then send it yourself.
- **Press Tab** in an empty message box to use the first suggestion.
- **Close it** with ✕ if you don't need it.

The suggestions come from your chat, so they change with every reply. Each list usually takes one short extra request to Claude, which counts towards your plan. [How it works, what it costs and its settings](plugins/mj-next)

## Install

You need Claude Code 2.1.287 or later. In a terminal, add this repo once:

```bash
claude plugin marketplace add MJ225/my-claude-mods
```

Then install the mod you want, or both.

Progress tracker:

```bash
claude plugin install progress-tracker@mj-mods
```

Next Action:

```bash
claude plugin install mj-next@mj-mods
```

Start a new chat to see it.

Mods run with your own permissions, like any program you install. Read the code first if you don't know where it came from.

## If you installed Progress tracker from its old address

This repo used to be `claude-progress-tracker`. To move over, run these, then the install steps above:

```bash
claude plugin uninstall progress-tracker@mj-progress-tracker
claude plugin marketplace remove mj-progress-tracker
```

## What changed

**Next Action**
- **0.2.6:** first public version.

**Progress tracker**
- **0.15.2:** the picture at the top now fills the width of the panel. The mod moved into this repo.
- **0.15.1:** first public version.

## Licence

[MIT](LICENSE), © 2026 MJ

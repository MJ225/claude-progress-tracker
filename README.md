# My Claude mods

Mods for Claude Code, made by MJ. Each one lives in its own folder and has its own version, so you can install just the ones you want.

| Mod | What it does |
| --- | --- |
| [Progress tracker](plugins/progress-tracker) | A progress bar above the message box and a side panel: steps, helpers, time left and cost |
| [Next Action](plugins/mj-next) | Suggests the next steps to ask your AI: a short list above the message box, ready to click, edit and send |
| [Skin](plugins/skin) | Seven skins for the Claude desktop app on a Mac, tidy cards for what Claude does and writes, and charts and formulas drawn as pictures |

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

**Skin**

Dresses the Code tab of the Claude desktop app in one of seven skins. Daybreak and Tokyo Bright each come in light and dark. The other five are made for one of the two and have shapes and letters of their own: Sea Chart, Greenhouse and Kingfisher are light, High Tide and Lanternfish are dark.

![The same made-up chat in Sea Chart, Greenhouse, Kingfisher, High Tide and Lanternfish: tool calls, tables, charts, a list, notes and the usage line](images/skin-five-skins.png)

*The cards, tables and charts are the mod's own drawings. The message bubble, the page colour and the fonts are imitated, so this isn't a screenshot. The content is made up.*

When Claude writes a chart, you see the drawing:

![Charts in the first two skins: a pie and a journey in Daybreak, light, and bars with a line and a pie in Tokyo Bright, dark](images/skin-charts.png)

*The charts are drawn by the mod's own code and set on a plain page. This isn't a screenshot, and the content is made up.*

- **Type `/skin`** to pick a skin and change the settings.
- **Make your own** with `/skin new a calm forest at dusk`. It counts towards your plan, like any message.
- **See your usage** in a line above the message box: this chat's memory, your 5-hour limit and your week.

It is made for the desktop app on a Mac and hasn't been tried anywhere else. Terminals look as before. [Everything it does and its limits](plugins/skin)

## Install

You need Claude Code 2.1.287 or later, and 2.1.329 or later for Skin. In a terminal, add this repo once:

```bash
claude plugin marketplace add MJ225/my-claude-mods
```

Then install the ones you want.

Progress tracker:

```bash
claude plugin install progress-tracker@mj-mods
```

Next Action:

```bash
claude plugin install mj-next@mj-mods
```

Skin:

```bash
claude plugin install skin@mj-mods
```

Start a new chat to see it. For Skin, restart Claude first.

Mods run with your own permissions, like any program you install. Read the code first if you don't know where it came from.

## If you installed Progress tracker from its old address

This repo used to be `claude-progress-tracker`. To move over, run these, then the install steps above:

```bash
claude plugin uninstall progress-tracker@mj-progress-tracker
claude plugin marketplace remove mj-progress-tracker
```

## What changed

**Skin**
- **0.4.3:** a number in a table is green or red only where the name of its column makes clear which way is good. More lists get coloured dots. Skin needs Claude Code 2.1.329 or later.
- **0.4.0:** five more skins: Sea Chart, High Tide, Greenhouse, Kingfisher and Lanternfish. Daybreak and Tokyo Bright are as they were.
- **0.3.7:** the command is now `/skin` instead of `/look`. The top row of a table is a deep, calm blue, and pies of very large numbers are drawn.
- **0.3.5:** renamed from MJ Look to Skin. If you installed it under the old name, run `claude plugin marketplace update mj-mods`, then the install step above. Settings you changed in it may start afresh.
- **0.3.4:** first public version.

**Next Action**
- **0.2.6:** first public version.

**Progress tracker**
- **0.15.2:** the picture at the top now fills the width of the panel. The mod moved into this repo.
- **0.15.1:** first public version.

## Licence

[MIT](LICENSE), © 2026 MJ

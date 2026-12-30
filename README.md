# My Claude mods

Mods for Claude Code, made by MJ. Each one lives in its own folder and has its own version, so you can install just the ones you want.

| Mod | What it does |
| --- | --- |
| [Progress tracker](plugins/progress-tracker) | A progress bar above the message box and a side panel: steps, helpers, time left and cost |

## Install

You need Claude Code 2.1.287 or later. In a terminal, add this repo once:

```bash
claude plugin marketplace add MJ225/my-claude-mods
```

Then install the mod you want:

```bash
claude plugin install progress-tracker@mj-mods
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

**Progress tracker**
- **0.15.2:** the picture at the top now fills the width of the panel. The mod moved into this repo.
- **0.15.1:** first public version.

## Licence

[MIT](LICENSE), © 2026 MJ

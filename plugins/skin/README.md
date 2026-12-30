# Skin

Dresses the Code tab of the Claude desktop app. There are seven skins, and you can make your own.

Made for the Claude desktop app on a Mac. It hasn't been tried anywhere else.

## The skins

- **Daybreak** and **Tokyo Bright** come in a light and a dark version. The app's own light or dark setting picks which you see.
- **Sea Chart**, light: navy and sea blue. What Claude does hangs on a line like stops on a route, and numbers in a table stand on a tint that deepens as they grow.
- **High Tide**, dark: deep blue that darkens down the page, with pale blue messages.
- **Greenhouse**, light: letters like in a book, leaf shapes, and tables with lines only.
- **Kingfisher**, light: blue and orange, with square colour blocks and a coloured edge on each card.
- **Lanternfish**, dark: deep sea green with warm orange messages.

The last five are for light or dark alone and stay that way whatever the app is set to. Greenhouse is set in the Mac's book letters. The other four use its plain letters, each skin at its own size. All five have five colours for charts, solid tiles for figures, coloured dots in plain lists, and small bars or tints for the amounts in a table. A number is green or red only where the name of its column says which way is good, such as revenue or errors. A list keeps the app's look if it is numbered, has boxes to tick, or names files you can click. Where a table stands next to a chart about the same things, a dot by each name has its colour in the chart.

## Install

You need Claude Code 2.1.329 or later. This version was tested on 2.1.358 only. On an older one the five skins for light or dark alone may fall back to their colours, without their letters, message shapes or shaded pages.

In a terminal, run these two, one after the other:

```bash
claude plugin marketplace add MJ225/my-claude-mods
```

```bash
claude plugin install skin@mj-mods
```

Then restart Claude and start a new chat.

## Try it

Type `/skin`. A panel opens beside the chat with all skins and every setting. Most of them show at once. Faster still:

- `/skin sea chart`, or any other name, puts that skin on.
- `/skin off` gives you the app as it came, and `/skin on` returns to your skin and settings.
- `/skin strip` shows or folds away your usage.
- `/skin sample` opens a page with one of everything, for checking a skin.
- `/copy-reply` and `/copy-code` take Claude's last reply, or the last code in its last answer.

## What it does

**The window.** Page, sidebar, chat and code are in the skin's colours, and chats are set in even-width letters in Daybreak and Tokyo Bright. The other five have letters of their choice.

**What Claude does.** Each file read, edit, command or search is a slim card that you open with its arrow. A command's card says in words what it does, and has the command itself inside. Look-ups that follow each other are bundled in one. A card that went wrong opens by itself.

**What Claude writes.** Tables and code become cards, with icons under them. One copies it as Claude wrote it. For a table there is one that copies it as plain text, and for a change one that copies only the new lines. Links to files open as usual while a chat stays in one folder. After a move to another one, and in a chat that began before this mod was on, the path is shown instead, since nobody could say where the link starts. A line number in a link is left out: the file opens at its top. Only texts, code, pictures, documents, sound and film open with a click. For anything else, such as an app, an installer, a script, a folder or a file without an ending, you get the path to read.

**What you have used.** A line above the message box tells how full this chat's memory, your 5-hour limit and your week are, and has a button to compact. New chats keep it folded into a small icon. That icon is amber once one of the three reaches 75%, and red at 90%. In the five skins for light or dark alone, only the week turns amber. A chat remembers if you unfolded it. For new chats that begin with it unfolded, switch off "Begin folded away" in the Usage tab of `/skin`.

## Charts and formulas

When Claude writes a chart in Mermaid, a common way to describe charts in text, you see the drawing. These kinds work:

- how something goes: flowchart, journey, git history
- when it happens: Gantt, timeline
- how much of it: bars and lines, pie, radar, flow of amounts, treemap
- what there is to think about and do: mind map, quadrants, board
- what it is made of: architecture, C4, blocks, packet

The icon under it copies what Claude wrote.

You see that text itself, as a code card, when the chart is of another kind, too crowded, or makes no sense.

Formulas in LaTeX, the usual way to type maths, are set as in a textbook. Inside a sentence they turn into ordinary characters, so `$x^2$` reads x².

So that Claude thinks of charts, it is told in a few lines, once per chat, which ones work. To stop that and keep the charts, switch off "Let Claude know" in the Charts tab.

## A skin of your own

- `/skin new a calm forest at dusk` has Claude make one. It goes on when it is ready, and is kept. This is an ordinary message to Claude, so it counts towards your plan.
- The Recolour tab changes one colour of the skin you have on. The change belongs to that skin: another skin you pick doesn't get it. Give it a name there to keep it as a new skin. There is room for 40.
- "Only in this folder", in the Window tab, gives a folder a skin that differs from your usual one.
- `/skin share` writes your skin to `.claude/look.json` in the chat's folder. A changed colour goes with it. Whoever opens that folder with this mod gets yours, if they still have the first skin, Daybreak, and chose none for that folder. A file that is already there stays, unless you type `/skin share replace`.

## Fair warning

- Only the desktop app is dressed. Terminals look as before.
- Some things keep the app's look: shell commands in a reply, agents, plans, Claude's own to-do list, questions, permission prompts, and anything the mod can't show in full. A reply with two such parts, for instance two blocks of shell commands, keeps the app's look throughout. So do tables of more than 200 rows and very long replies.
- The app doesn't tell a mod whether it is light or dark, or which clock you use, so this one looks. About twice a minute it reads one line, `userThemeMode`, of the desktop app's settings file, and nothing else in there. It asks macOS about dark mode, reduced motion and the 12 or 24 hour clock.
- It asks Claude for something only when you press Compact or use `/skin new`. Besides the lines about charts, Claude also gets a tool for making skins, which takes a little room in each chat.
- It reads the messages of the chat you are in, to copy the last reply, to tell a new chart from an old one, and to work out whether links to files can open. Nothing is sent anywhere.
- It writes one file in your project, and only when you use `/skin share`. Settings and your own skins are in Claude Code's own storage.

## What changed

- **0.4.3** A number in a table is green or red only where every word in the name of its column makes clear which way is good, and the name of its row doesn't cast doubt on it. Coloured dots also come in lists right under a line of text, lists with room between the points, and lists with web links. Bold words no longer show their asterisks while a list is being typed. The oldest version of Claude Code this needs is put right.
- **0.4.0** Five more skins: Sea Chart, High Tide, Greenhouse, Kingfisher and Lanternfish. The panel shows all seven at once and says which are light and which are dark. Daybreak and Tokyo Bright are as they were.
- **0.3.7** The command is `/skin`. The top row of a table is a deep, calm blue instead of a bright one. A pie of very large numbers is drawn.
- **0.3.5** Renamed from MJ Look to Skin. Settings you changed under the old name may start afresh.
- **0.3.4** The first public version. Pies are whole discs with the total under the list, and a journey shows each score as blocks. The figures a command prints are tiles. A link to anything that could start a program is plain text, and one that leads out of the chat's folder shows its path. Gothic, script and double-struck small letters are drawn.
- **0.3.3** How to install it, and this list.
- **0.3.2** A command's card says in words what it does. The command itself is inside.
- **0.3.1** Charts and formulas are drawn. Notes and checklists in a reply get boxes, and you can make a skin of your own. Links to files work beside cards and in tables.
- **0.2** Daybreak and Tokyo Bright, cards for what Claude does and writes, and the usage line, folded away at first.

By MJ, under the MIT licence.

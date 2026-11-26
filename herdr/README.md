# QA Harness layout for the Herdr app

The harness workspace inside the Herdr desktop app, branded "QA Harness · by The Virginia".
The content comes from `catalog.json`, the global config and the harness CLI (`node bin/qa.js ... --json`):
the mod duplicates no data or rules, it shows what they answer.

![QA Harness layout](layouts/QA-Harness.png)

## What it shows

- **Top bar:** The Virginia mark with the "QA Harness" wordmark, role selector, resource links (if any),
  working agents, approval inbox (with a counter when something waits), Sync, buttons to hide the menu and
  the card, and window buttons.
  - **Role selector:** shows the active role. When dropped down it lists the personas (each primary role
    with its team of subagents below). Choosing a primary role opens or shows its terminal; a subagent
    shows its card. The pencil on each row opens that persona's editor.
  - **Resources and calendar:** they come from the global config, `links.resources` and `links.calendar`
    (read with `resources --json`). Both are empty by default, and then the bar shows no buttons. With
    links, the `Daily` group stays visible in wide windows, the calendar views get their own menu and the
    Resources menu groups the rest. Everything opens in the user's browser, with `resources open <id>`.
  - **Sync:** asks for the plan first and shows it; it runs only after the user confirms.
    Each CLI answer has its tone: no remote and no changes are notices, not errors.
- **Side menu:**
  - Skill search, always on top: filters while typing, ignoring accents and case, by name, summary, ask
    phrase and persona. "Use" types the phrase in the active role's terminal without sending it (it pastes
    from the clipboard); "Copy" leaves it in the clipboard.
  - Areas with their personas, skills of the selected persona, reports and memory (entries per scope and
    the latest ones of the project). A click on a report or an entry opens it with `less`.
  - Each report's state comes from `status --json`, not from the file's `Status:` line: draft,
    approved, or modified after approval (alert: it has to be approved again).
  - Shortcuts to the orchestration map, the quality dashboard and the guardrails.
- **Card (right)**, with three tabs:
  - Definition: purpose, when to use it, inputs, outputs, permissions and skills.
  - Edit: color (The Virginia palette or hexadecimal), display name and logo (initials or an icon), with Reset.
  - Team (primary roles): the team's subagents, presets to invoke and custom presets.
    Invoke types the prompt in the role's terminal if an agent is already there; otherwise it opens one with the prompt.
- **Center:** the terminals, or a view: orchestration map, approval inbox, quality dashboard, guardrails
  (toggle per rule, add and remove custom guardrails) or sync.
  - **Approval inbox:** what waits for the user's decision (drafts and reports modified after approval)
    and the approved ones, with who and when. Each report has Read, Approve and Unapprove. Approve and
    unapprove ask for a confirmation with the ticket and the title, warn if the report was not opened from
    here in the session, run `approve` or `unapprove` of the CLI and show its answer. At the bottom, the
    latest audit log records.
- **Terminals:** each header carries the color, badge and name of its persona.
  A new terminal shows a short brand animation (click to skip) and the CLI welcome before the agent.

CLI messages are shown in a fixed strip below each panel, so the controls do not move when the answer appears.

## Personas and terminals

- A **primary** persona has its tab in the `QA Harness` space, with a terminal at the harness root that
  runs `node bin/qa.js welcome --role <id>` and then `<launcher> --agent <id>`.
  The tab is named as the persona in the catalog, even if its display name changes.
- A **subagent** opens no terminal: it shows its card. A primary role invokes it.

## Installation

```sh
herdr/install.sh ~/.config/herdr-app        # or HERDR_APP_HOME=<home> herdr/install.sh
herdr-app do layout.switch '{"name":"QA-Harness"}'
herdr-app do qa-harness.open                # opens the QA Harness space with the first primary persona
```

`install.sh` requires the destination, copies real files, writes the root of this harness into the layout
and adds to `keys.json` the `KEYS.json` shortcuts that are missing (only in this layout's section).
Run it again after moving the harness or updating `herdr/`. On Windows, `herdr\install.ps1` does the same.

| Variable | Effect |
|---|---|
| `QA_HARNESS_LAUNCHER` | Program each primary persona starts with (defaults to `claude`). Empty: shell without an agent |
| `QA_HARNESS_ANIMATION=0` | No brand animation when a terminal opens |
| `QA_HARNESS_TITLE` | System window title |

The CLI the mod calls inherits the app environment: `QA_HARNESS_HOME` decides where the user's choices are
stored (colors, names, teams and custom presets) and which global config (links) is read.

## What only a user click does

Approve, unapprove, sync, changing guardrails, editing personas or teams and invoking presets fire only
from a click in the interface. None of them exists as a mod command, so an agent cannot run it with
`herdr-app do` from a terminal of the layout. An approval's confirmation lives in the view's memory: it
cannot be built from outside.

## Shortcuts and mod commands

`ctrl-shift-s` focuses the skill search. Mod commands only navigate (`herdr-app do qa-harness.<command>`, also for `keys.json`):

| Command | What it does |
|---|---|
| `open`, `open-<id>` | Opens the space with the first primary persona, or that persona's terminal |
| `card-<id>` | Shows that persona's card |
| `card-definition`, `card-edit`, `card-team` | Switches the card tab |
| `selector` | Drops down the role selector |
| `search` | Focuses the skill search |
| `map`, `guardrails`, `inbox`, `dashboard`, `terminals` | Shows that view in the center, or goes back to the terminals |

## Brand

- Colors from `brand/tokens.json` (The Virginia): the dark surfaces of `color.dark`, accent brand blue,
  solid violet, cyan for working, green for done and amber for blocked. The terminal ANSI colors are tuned
  for that dark background; the error tone stays outside the palette because it has its own meaning.
- The Virginia mark in `mods/qa-harness/brand/` (`logo-mark-128.png`, `logo-mark.png`).
- Manrope typeface, included in `mods/qa-harness/fonts/` with its license (SIL OFL 1.1).

## Files

```
install.sh, install.ps1     installers
KEYS.json                   layout shortcuts
layouts/QA-Harness.json     layout tree (the __ROOT__, __LAUNCHER__... marks are replaced at install time)
layouts/QA-Harness.png      preview
themes/QA-Harness.json      terminal and panel theme
mods/qa-harness/            main.js and one view per file: topbar, sidebar, card, view, panel,
                            selector, menu and opening; kit.js (brand, catalog, CLI and actions),
                            brand/, icons/, fonts/
```

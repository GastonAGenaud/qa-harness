# Windows shortcuts

`bin/install.sh` (from WSL) or `install.cmd` (Windows) create the shortcuts on the Desktop Windows reports
(with OneDrive, `OneDrive\Desktop`), with the path and distribution of this installation, without editing `DISTRO` or `HARNESS` by hand:

| Shortcut | What it opens |
|---|---|
| `QA Harness.cmd` | The Herdr app with the QA Harness layout. |
| `QA Harness (terminal).cmd` | The terminal layout, as an alternative. |

The files in this folder are the manual versions of those shortcuts.

| File | What it does |
|---|---|
| `open-terminal.cmd` | Opens the terminal layout (tmux) in Windows Terminal. |
| `open-herdr.cmd` | Opens the Herdr app with the QA Harness layout. Needs WSLg. |
| `close.cmd` | Closes both. |
| `install.cmd` | Windows without WSL: requirements, configuration, Desktop shortcut and doctor. |
| `open-native.cmd` | Windows without WSL: opens the layout in Windows Terminal from the harness folder. |

## Windows without WSL

The harness works on Windows with Node.js 18 or later, Git and Claude Code for Windows. The hook, the console and the
tests are the same. Instead of tmux, the terminal layout uses Windows Terminal (`open-native.cmd`).

## Herdr app for Windows

The native Herdr app does not need WSL. It installs with the official script, without administrator rights:
`powershell -c "irm https://releases.herdr.dev/app/install.ps1 | iex"`. It leaves the app in `%LOCALAPPDATA%\Programs\herdr-app`
and herdr-core in `%LOCALAPPDATA%\Programs\herdr-core`.

Then `install.cmd` (or `node bin\qa.js install`) loads the layout, the mod and the theme with `herdr\install.ps1` into a dedicated home,
`%LOCALAPPDATA%\qa-harness\herdr-app`, which starts straight in the QA Harness layout. The Desktop shortcut opens the app with
`HERDR_APP_HOME` pointing there: your everyday Herdr stays in its own home and does not change. The role terminals open
PowerShell in the harness folder and start `claude --agent <role>`.

Steps, verification and rollback: `knowledge/runbooks/install-harness-windows-herdr.md`.

It does not interfere with everyday use of Claude Code: the roles, the skills and the hook live inside the harness folder
and only apply when Claude Code is opened there. Your own global configuration stays in `%USERPROFILE%\.config\qa-harness`.

In the WSL files, `DISTRO` is the WSL distribution and `HARNESS` or `LAUNCHER` the location inside it.
On WSL, `open-herdr.cmd` runs a launcher script of your own (`LAUNCHER`, by default `~/bin/qa-harness-herdr.sh`) that starts the Linux Herdr app on the QA Harness layout. Set `QA_HARNESS_HERDR_LAUNCHER` to that script and `node bin/qa.js install` will create the Desktop shortcut for it.
If the WSL Herdr window (`open-herdr.cmd`) looks transparent or does not open, close everything and run `wsl --shutdown` from Windows.

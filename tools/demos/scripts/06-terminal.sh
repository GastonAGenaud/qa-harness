#!/usr/bin/env bash
# Opens the terminal layout on a separate tmux server, walks through both windows and detaches.
export QA_HARNESS_HOME=.qa-harness-home QA_HARNESS_TMUX_SOCKET=qa-harness-demo
export SHELL="$(cd "$(dirname "$0")" && pwd)/demo-shell.sh"
tmx() { tmux -L "$QA_HARNESS_TMUX_SOCKET" "$@"; }
( sleep 8; tmx select-window -t qa:roles; sleep 7; tmx select-window -t qa:work; sleep 4; tmx detach-client ) &
bin/terminal.sh open --no-claude >/dev/null
bin/terminal.sh close >/dev/null

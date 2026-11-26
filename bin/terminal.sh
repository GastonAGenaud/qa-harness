#!/usr/bin/env bash
# Terminal layout of the harness on its own tmux server: it does not touch other tmux sessions.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SOCKET="${QA_HARNESS_TMUX_SOCKET:-qa-harness}"
SESSION="${QA_HARNESS_SESSION:-qa}"
tm() { tmux -L "$SOCKET" -f "$ROOT/bin/tmux.conf" "$@"; }

usage() {
  cat <<TXT
Usage: bin/terminal.sh [open|close|status] [--no-claude] [--no-attach]

  open           creates the layout (or attaches if it already exists)
  close          closes the layout and its tmux server
  status         shows whether it is open
  --no-claude    leaves the commands typed in each pane, without running them
  --no-attach    creates the layout in the background
TXT
}

action="open"; start_claude=1; attach=1
for arg in "$@"; do
  case "$arg" in
    open|close|status) action="$arg" ;;
    --no-claude) start_claude=0 ;;
    --no-attach) attach=0 ;;
    *) usage; exit 1 ;;
  esac
done

command -v tmux >/dev/null || { echo "tmux is missing." >&2; exit 1; }

if [ "$action" = "close" ]; then
  tm kill-server 2>/dev/null && echo "Layout closed." || echo "It was not open."
  exit 0
fi
if [ "$action" = "status" ]; then
  tm has-session -t "$SESSION" 2>/dev/null && tm list-panes -s -t "$SESSION" -F "#{window_name} · #{pane_title}" || echo "Closed."
  exit 0
fi

pane() { # pane <target> <title> <command> <run 0|1> [persona]
  tm select-pane -t "$1" -T "$2"
  if [ -n "${5:-}" ]; then
    # Each role pane carries its persona's color and opens with the brand animation.
    tm set -p -t "$1" @qa_color "$(node "$ROOT/bin/qa.js" color "$5")"
    tm send-keys -t "$1" "clear; node bin/qa.js welcome --role $5" Enter
  else
    tm send-keys -t "$1" "clear" Enter
  fi
  if [ "$4" = 1 ]; then tm send-keys -t "$1" "$3" Enter; else tm send-keys -t "$1" "$3"; fi
}

if ! tm has-session -t "$SESSION" 2>/dev/null; then
  tm new-session -d -s "$SESSION" -n work -c "$ROOT" -x 220 -y 50
  tm set -g @qa_root "$ROOT"
  # Window 1: orchestrator on the left, reports and repos on the right.
  tm split-window -h -t "$SESSION:work" -c "$ROOT" -p 38
  tm split-window -v -t "$SESSION:work.2" -c "$ROOT/repos" -p 45
  pane "$SESSION:work.1" "Orchestrator" "claude --agent orchestrator" "$start_claude" orchestrator
  pane "$SESSION:work.2" "Reports" "node bin/qa.js status --follow" 1
  pane "$SESSION:work.3" "Project repos" "ls" 1
  # Window 2: one pane per primary role. Started on demand so unused sessions are not opened.
  tm new-window -t "$SESSION" -n roles -c "$ROOT"
  tm split-window -h -t "$SESSION:roles" -c "$ROOT"
  tm split-window -v -t "$SESSION:roles.1" -c "$ROOT"
  tm split-window -v -t "$SESSION:roles.3" -c "$ROOT"
  pane "$SESSION:roles.1" "QA Lead" "claude --agent qa-lead" 0 qa-lead
  pane "$SESSION:roles.2" "Project manager" "claude --agent project-manager" 0 project-manager
  pane "$SESSION:roles.3" "Admin" "claude --agent admin" 0 admin
  pane "$SESSION:roles.4" "Architect" "claude --agent architect" 0 architect
  tm select-window -t "$SESSION:work"
  tm select-pane -t "$SESSION:work.1"
fi

if [ "$attach" = 1 ]; then
  # Inside another tmux it opens nested: it is another server and shares nothing with the current one.
  TMUX='' tm attach -t "$SESSION"
else
  echo "Layout created. Attach with: bin/terminal.sh"
fi

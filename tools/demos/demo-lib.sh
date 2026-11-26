# demo-lib.sh — helpers for demo scripts recorded with rec.sh.
#
#   source demo-lib.sh
#   type_text "# a comment"     types the text after the prompt, does not run it
#   run "ls --color"            types it and really runs it (in this shell)
#   pause 1.5                   waits N seconds
#
# Settings (environment variables, before or after the source):
#   DEMO_PROMPT        prompt shown                     (default: "$ " in cyan)
#   DEMO_TYPING        seconds per character            (default: 0.045)
#   DEMO_PAUSE_ENTER   wait before Enter                (default: 0.35)
#   DEMO_PAUSE_AFTER   wait after each command          (default: 0.6)
#   DEMO_STRIP         text removed from the output of run, e.g. "$PWD/" (default: none)
# run does not stop the script if the command fails: the exit code is left in DEMO_RC.

: "${DEMO_PROMPT:=$'\e[1;36m$\e[0m '}"
: "${DEMO_TYPING:=0.045}"
: "${DEMO_PAUSE_ENTER:=0.35}"
: "${DEMO_PAUSE_AFTER:=0.6}"
DEMO_RC=0

pause() {
  sleep "${1:-1}"
}

type_text() {
  local text=$1 i
  printf '%s' "$DEMO_PROMPT"
  for ((i = 0; i < ${#text}; i++)); do
    printf '%s' "${text:i:1}"
    sleep "$DEMO_TYPING"
  done
  sleep "$DEMO_PAUSE_ENTER"
  printf '\n'
}

run() {
  local rc=0
  type_text "$1"
  if [[ -n ${DEMO_STRIP:-} ]]; then
    eval "$1" 2>&1 | sed -u "s|${DEMO_STRIP}||g"
    rc=${PIPESTATUS[0]}
  else
    eval "$1" || rc=$?
  fi
  DEMO_RC=$rc
  sleep "$DEMO_PAUSE_AFTER"
}

clear_screen() {
  printf '\033[2J\033[H'
}

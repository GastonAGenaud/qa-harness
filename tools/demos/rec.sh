#!/usr/bin/env bash
# rec.sh — records a command in a fixed-size pseudo-terminal and writes an
# asciinema v2 .cast (header + [t, "o", data] events).
#
# Usage: rec.sh output.cast COLS ROWS -- command [args...]
#
# - Exits with the recorded command's exit code.
# - If stdin is a terminal, keys are forwarded to the command (interactive
#   session). If it is a pipe, it is forwarded as is: useful to drive a TUI
#   with scripted keys, e.g. (sleep 2; printf q) | rec.sh ...
# - If stdout is a terminal, the output is shown live while recording.
set -euo pipefail

usage() {
  echo "Usage: $(basename "$0") output.cast COLS ROWS -- command [args...]" >&2
  exit 2
}

[[ $# -ge 5 && $4 == "--" ]] || usage
[[ $2 =~ ^[1-9][0-9]*$ && $3 =~ ^[1-9][0-9]*$ ]] || usage

output=$1 cols=$2 rows=$3
shift 4

recorder=$(cat <<'PY'
import codecs, fcntl, json, os, pty, select, struct, sys, termios, time, tty

output, cols, rows, cmd = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4:]
env = dict(os.environ, TERM="xterm-256color", COLUMNS=str(cols), LINES=str(rows))

pid, master = pty.fork()
if pid == 0:
    try:
        fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
        os.execvpe(cmd[0], cmd, env)
    except Exception as e:
        os.write(2, f"rec.sh: could not run {cmd[0]}: {e}\r\n".encode())
    os._exit(127)

fcntl.ioctl(master, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
stdin_tty = sys.stdin.isatty()
mirror = sys.stdout.isatty()
read_stdin = True
previous_tty = None
if stdin_tty:
    previous_tty = termios.tcgetattr(0)
    tty.setraw(0)

decode = codecs.getincrementaldecoder("utf-8")("replace").decode
start = time.monotonic()
try:
    with open(output, "w", encoding="utf-8") as f:
        header = {"version": 2, "width": cols, "height": rows,
                  "timestamp": int(time.time()),
                  "env": {"SHELL": env.get("SHELL", "/bin/bash"), "TERM": env["TERM"]}}
        f.write(json.dumps(header) + "\n")
        while True:
            ready, _, _ = select.select([master, 0] if read_stdin else [master], [], [])
            if master in ready:
                try:
                    data = os.read(master, 65536)
                except OSError:  # EIO: the child closed the terminal
                    data = b""
                if not data:
                    break
                if mirror:
                    os.write(1, data)
                text = decode(data)
                if text:
                    f.write(json.dumps([round(time.monotonic() - start, 6), "o", text]) + "\n")
                    f.flush()
            if 0 in ready:
                try:
                    keys = os.read(0, 1024)
                except OSError:
                    keys = b""
                if keys:
                    os.write(master, keys)
                else:
                    read_stdin = False
finally:
    if previous_tty is not None:
        termios.tcsetattr(0, termios.TCSADRAIN, previous_tty)

_, status = os.waitpid(pid, 0)
sys.exit(os.waitstatus_to_exitcode(status) if os.WIFEXITED(status) else 128 + os.WTERMSIG(status))
PY
)

exec python3 -c "$recorder" "$output" "$cols" "$rows" "$@"

@echo off
rem Opens the QA Harness terminal layout (tmux inside WSL, on its own server).
rem Adjust DISTRO and HARNESS if the harness is somewhere else.
setlocal
set "DISTRO=Ubuntu-24.04"
set "HARNESS=~/src/qa-harness"
where wt.exe >nul 2>nul && (start "" wt.exe --title "QA Harness" wsl.exe -d %DISTRO% -- bash -lic "cd %HARNESS% && bin/terminal.sh") || (start "QA Harness" wsl.exe -d %DISTRO% -- bash -lic "cd %HARNESS% && bin/terminal.sh")

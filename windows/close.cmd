@echo off
rem Closes the harness Herdr app and the terminal layout.
setlocal
set "DISTRO=Ubuntu"
wsl.exe -d %DISTRO% -- bash -lc "~/bin/qa-harness-herdr.sh close; cd ~/src/qa-harness && bin/terminal.sh close"
timeout /t 3 >nul

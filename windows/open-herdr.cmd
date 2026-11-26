@echo off
rem Opens the Herdr app with the QA Harness layout (WSL + WSLg). The minimized window keeps the WSL session alive while the app is open.
rem Adjust DISTRO and LAUNCHER to where Herdr is installed.
setlocal
set "DISTRO=Ubuntu"
set "LAUNCHER=~/bin/qa-harness-herdr.sh"
set "STATUS=herdr-app status"
wsl.exe -d %DISTRO% -- bash -lc "%LAUNCHER%"
if errorlevel 1 (
  echo.
  echo Could not open it. If the message mentions Wayland or wl_seat, close everything and run: wsl --shutdown
  pause
  exit /b 1
)
start "QA Harness - Herdr (do not close)" /min wsl.exe -d %DISTRO% -- bash -lc "while %STATUS% >/dev/null 2>&1; do sleep 5; done"

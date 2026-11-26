@echo off
rem QA Harness layout in Windows Terminal, without WSL. Needs Node.js, Git and Claude Code for Windows.
setlocal
set "HARNESS=%~dp0.."
if exist "%HARNESS%\.qa-harness-home" set "QA_HARNESS_HOME=%HARNESS%\.qa-harness-home"
where wt.exe >nul 2>nul || (echo Windows Terminal is missing. Open a console in the harness folder and run: claude --agent orchestrator & pause & exit /b 1)
set "ROLE=node bin\qa.js welcome --role"
wt.exe -w new --title "QA Harness" -d "%HARNESS%" cmd /k "%ROLE% orchestrator && echo. && echo   claude --agent orchestrator" ; split-pane -V -s 0.38 --title "Reports" -d "%HARNESS%" cmd /k "node bin\qa.js status && echo. && node bin\qa.js context" ; new-tab --title "QA Lead" -d "%HARNESS%" cmd /k "%ROLE% qa-lead && echo   claude --agent qa-lead" ; split-pane -V --title "Project manager" -d "%HARNESS%" cmd /k "%ROLE% project-manager && echo   claude --agent project-manager" ; split-pane -H --title "Architect" -d "%HARNESS%" cmd /k "%ROLE% architect && echo   claude --agent architect" ; focus-tab -t 0

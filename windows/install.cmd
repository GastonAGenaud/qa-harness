@echo off
rem Installs the harness on Windows without WSL: requirements, configuration, Desktop shortcut and doctor. It can be repeated.
setlocal
cd /d "%~dp0.."
where node >nul 2>nul || (echo Node.js 18 or later is missing: https://nodejs.org & pause & exit /b 1)
node bin\qa.js install %*
pause

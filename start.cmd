@echo off
rem Start KomaDot with the bundled Node.js
cd /d "%~dp0"
".tools\node\node.exe" start.mjs
pause

@echo off
rem Create the KomaDot zip in the releases folder (see pack.ps1)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0pack.ps1"
pause

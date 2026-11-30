@echo off
cd /d "%~dp0"
py -3 backup_windows.py --install
if errorlevel 1 pause

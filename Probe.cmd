@echo off
setlocal
python -B "%~dp0run.py" --desktop
if errorlevel 1 pause

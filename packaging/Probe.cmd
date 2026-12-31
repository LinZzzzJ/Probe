@echo off
setlocal EnableExtensions DisableDelayedExpansion
title Probe - local workbench
pushd "%~dp0" || goto :badpath
if not exist "runtime\python.exe" goto :missing
if not exist "run.py" goto :missing
if not exist "dist\index.html" goto :missing
echo Starting Probe. Keep this window open. Press Ctrl+C here to stop.
"runtime\python.exe" -I -B "run.py" --desktop
if errorlevel 1 goto :failed
popd
exit /b 0

:missing
echo Probe files are missing. Extract the entire ZIP first.
goto :failed

:failed
echo See START-HERE.txt for help.
popd
pause
exit /b 1

:badpath
echo Cannot open the Probe folder. Extract the entire ZIP to a local drive.
pause
exit /b 1

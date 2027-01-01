@echo off
setlocal EnableExtensions DisableDelayedExpansion
title Probe
set "PSModulePath=%SystemRoot%\System32\WindowsPowerShell\v1.0\Modules"
pushd "%~dp0" || exit /b 1
set "CHECK="
if /i "%~1"=="--check" set "CHECK=1"
if not exist "Probe.lnk" if not defined CHECK call CreateShortcut.cmd
if not exist "dist\index.html" goto portable
set "PYTHONHOME="
set "PYTHONPATH="
set "PY=python.exe"
if exist ".venv\Scripts\python.exe" set "PY=%CD%\.venv\Scripts\python.exe"
if exist ".conda\python.exe" (
  set "PY=%CD%\.conda\python.exe"
  set "PATH=%CD%\.conda;%CD%\.conda\Library\bin;%CD%\.conda\Scripts;%PATH%"
)
"%PY%" -B -c "import sys; assert sys.version_info >= (3,11); import run, server.bench" >nul 2>&1
if errorlevel 1 goto portable
echo Probe source ready: "%PY%"
if defined CHECK goto done
"%PY%" -B run.py --desktop
if errorlevel 1 goto failed
goto done

:portable
set "BUNDLE=.local\1.0.0-ga\Probe"
if exist "%BUNDLE%\runtime\python.exe" goto ready
echo Preparing Probe 1.0.0 portable in .local (17 MB, first launch only)...
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command ^
 "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue';" ^
 "$name='Probe-1.0.0-windows-x64.zip'; $zip=Join-Path $PWD.Path $name;" ^
 "$folder=[IO.Directory]::CreateDirectory((Join-Path $PWD.Path '.local')).FullName;" ^
 "$temp=Join-Path $folder ([guid]::NewGuid().ToString('N'));" ^
 "if (!(Test-Path -LiteralPath $zip)) { $zip=$temp+'.zip'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -UseBasicParsing -Uri ('https://github.com/LinZzzzJ/Probe/releases/download/v1.0.0-ga/'+$name) -OutFile $zip };" ^
 "if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne '7ea55daf677b16b539cd72bff1b6a0a3d11654ccd8f9fa00420495fb7cf16bbc') { throw 'Incorrect Probe archive checksum' };" ^
 "Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory($zip,$temp);" ^
 "[IO.Directory]::Move($temp,(Join-Path $folder '1.0.0-ga')); if ($zip -eq ($temp+'.zip')) { Remove-Item -LiteralPath $zip }"
if errorlevel 1 goto failed
:ready
"%BUNDLE%\runtime\python.exe" -I -B -c "import run, server.bench; assert run.VERSION=='1.0.0' and (run.STATIC/'index.html').is_file()"
if errorlevel 1 goto failed
echo Probe portable ready.
if defined CHECK goto done
call "%BUNDLE%\Probe.cmd"
if errorlevel 1 goto failed
:done
popd
exit /b 0
:failed
echo Download Probe-1.0.0-windows-x64.zip into the project folder and retry.
echo https://github.com/LinZzzzJ/Probe/releases/tag/v1.0.0-ga
popd
if not defined CHECK pause
exit /b 1

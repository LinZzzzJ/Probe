@echo off
setlocal EnableExtensions DisableDelayedExpansion
rem The path stays in the environment so punctuation is never PowerShell code.
set "PROBE_SHORTCUT_ROOT=%~dp0"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -Command ^
  "$ErrorActionPreference = 'Stop';" ^
  "$root = $env:PROBE_SHORTCUT_ROOT;" ^
  "$target = [IO.Path]::Combine($root, 'Probe.exe');" ^
  "if (-not [IO.File]::Exists($target)) { $target = [IO.Path]::Combine($root, 'Probe.cmd') }" ^
  "$icon = [IO.Path]::Combine($root, 'public', 'probe.ico');" ^
  "$path = [IO.Path]::Combine($root, 'Probe.lnk');" ^
  "foreach ($item in $target, $icon) { if (-not [IO.File]::Exists($item)) { throw ('Missing file: ' + $item) } }" ^
  "$shell = New-Object -ComObject WScript.Shell;" ^
  "$link = $shell.CreateShortcut($path);" ^
  "$link.TargetPath = $target;" ^
  "$link.Arguments = '';" ^
  "$link.WorkingDirectory = $root;" ^
  "$link.IconLocation = $icon + ',0';" ^
  "$link.WindowStyle = if ($target.EndsWith('.exe')) { 1 } else { 7 };" ^
  "$link.Description = 'Probe - PCB debug workbench';" ^
  "$link.Save();" ^
  "$saved = $shell.CreateShortcut($path);" ^
  "if ($saved.TargetPath -ne $target -or $saved.WindowStyle -ne $link.WindowStyle -or -not $saved.IconLocation.StartsWith($icon + ',')) { throw 'Could not verify Probe.lnk' }" ^
  "Write-Output ('Created: ' + $path)"
if errorlevel 1 exit /b 1
exit /b 0

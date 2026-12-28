; Older Studio updaters could exit leaving their own bundled runtime behind.
; Only target processes whose executable path matches this installation.
!macro NSIS_HOOK_PREINSTALL
  Push $0
  System::Call 'Kernel32::SetEnvironmentVariable(t "DRONE_INSTALL_TARGET", t "$INSTDIR")'
  nsExec::ExecToLog `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "try { $$ErrorActionPreference='Stop'; foreach ($$item in @('node\node.exe','drone-studio-resources\fc\adb.exe','drone-studio-resources\language\bin\clangd.exe')) { $$exe=Join-Path $$env:DRONE_INSTALL_TARGET $$item; Get-Process -Name ([IO.Path]::GetFileNameWithoutExtension($$exe)) -ErrorAction SilentlyContinue | Where-Object { $$_.Path -eq $$exe } | ForEach-Object { $$_.Kill(); if (-not $$_.WaitForExit(10000)) { exit 1 } } } } catch { exit 1 }; exit 0"`
  Pop $0
  StrCmp $0 "0" studio_done
  MessageBox MB_OK|MB_ICONSTOP "Please quit Drone Studio from the tray and retry. Could not release $INSTDIR\node\node.exe or Studio tools." /SD IDOK
  Abort
  studio_done:
  Pop $0
!macroend

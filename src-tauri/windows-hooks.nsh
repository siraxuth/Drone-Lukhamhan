; Older Studio updaters could exit leaving their own bundled runtime behind.
; Only target processes whose executable path matches this installation.
!macro NSIS_HOOK_PREINSTALL
  Push $0
  Push $1
  ; NSIS is x86. A redirected 32-bit PowerShell reports an empty Path for
  ; 64-bit Node processes. Use the native shell and fail closed on WOW64.
  StrCpy $1 "$WINDIR\Sysnative\WindowsPowerShell\v1.0\powershell.exe"
  IfFileExists "$1" +2 0
  StrCpy $1 "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe"
  System::Call 'Kernel32::SetEnvironmentVariable(t "DRONE_INSTALL_TARGET", t "$INSTDIR")'
  nsExec::ExecToLog `"$1" -NoProfile -NonInteractive -Command "try { $$ErrorActionPreference='Stop'; if (-not [Environment]::Is64BitProcess -or !$$env:DRONE_INSTALL_TARGET) { exit 1 }; foreach ($$item in @('node\node.exe','drone-studio-resources\fc\adb.exe','drone-studio-resources\language\bin\clangd.exe')) { $$exe=Join-Path $$env:DRONE_INSTALL_TARGET $$item; Get-Process -Name ([IO.Path]::GetFileNameWithoutExtension($$exe)) -ErrorAction SilentlyContinue | Where-Object { $$_.Path -eq $$exe } | ForEach-Object { $$_.Kill(); if (-not $$_.WaitForExit(10000)) { exit 1 } } } } catch { exit 1 }; exit 0"`
  Pop $0
  StrCmp $0 "0" studio_done
  MessageBox MB_OK|MB_ICONSTOP "Please quit Drone Studio from the tray and retry. Could not release $INSTDIR\node\node.exe or Studio tools." /SD IDOK
  SetErrorLevel 1
  Abort
  studio_done:
  Pop $1
  Pop $0
!macroend

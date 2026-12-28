param([Parameter(Mandatory=$true)][string]$Installer, [string]$ExpectedVersion = "", [string]$PreviousInstaller = "")
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:RUNNER_TEMP 'Drone Studio Install Test'
$logs = Join-Path $env:RUNNER_TEMP 'drone-studio-windows-logs'
New-Item -ItemType Directory -Force $root, $logs | Out-Null
function Install-StudioPackage([string]$Path) {
  $installation = Start-Process -FilePath (Resolve-Path $Path) -ArgumentList @('/S', "/D=$root") -PassThru
  if (-not $installation.WaitForExit(180000)) { $installation.Kill(); throw 'Windows installer timed out' }
  if ($installation.ExitCode -ne 0) { throw "Windows installer failed: $($installation.ExitCode)" }
}

if ($PreviousInstaller) {
  Install-StudioPackage $PreviousInstaller
  $locked = $null
  $unrelated = $null
  try {
    $loop = @('-e', '"setInterval(()=>{},1000)"')
    $locked = Start-Process -FilePath (Join-Path $root 'node/node.exe') -ArgumentList $loop -PassThru
    $unrelated = Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList $loop -PassThru
    Start-Sleep -Seconds 1
    if ($locked.HasExited -or $unrelated.HasExited) { throw 'Cannot reproduce a locked runtime' }
    Install-StudioPackage $Installer
    if (-not $locked.WaitForExit(10000)) { throw 'Old Studio runtime survived the upgrade' }
    if ($unrelated.HasExited) { throw 'Installer affected an unrelated process' }
  } finally {
    foreach ($process in @($locked, $unrelated)) {
      if ($process -and -not $process.HasExited) { $process.Kill() }
    }
  }
} else {
  Install-StudioPackage $Installer
}
$app = Join-Path $root 'lukhamhan-drone-studio.exe'
$classes = [Microsoft.Win32.Registry]::ClassesRoot
foreach ($suffix in @('.drnx', '.droneproj')) {
  $class = $classes.OpenSubKey($suffix).GetValue('')
  if ($class -ne 'Lukhamhan.DroneStudio.Project') { throw "Missing Studio association for $suffix" }
  $command = $classes.OpenSubKey("$class\shell\open\command").GetValue('')
  if ($command -ne ('"{0}" "%1"' -f $app)) { throw "Invalid project open command: $command" }
  $icon = $classes.OpenSubKey("$class\DefaultIcon").GetValue('')
  if ($icon -ne ('"{0}",0' -f $app)) { throw "Invalid project icon: $icon" }
}
Write-Host 'Both project extensions point to the installed Studio app and its icon.'
$node = Join-Path $root 'node/node.exe'
$fc = Join-Path $root 'drone-studio-resources/fc'
foreach ($asset in @('adb.exe','AdbWinApi.dll','AdbWinUsbApi.dll')) {
  if ((Get-FileHash (Join-Path $fc $asset)).Hash -ne (Get-FileHash (Join-Path $fc "$asset.repair")).Hash) { throw "ADB repair copy mismatch: $asset" }
  if (!(Test-Path (Join-Path $fc $asset))) { throw "Missing Windows FC component: $asset" }
}
$adbVersion = & (Join-Path $fc 'adb.exe') version
if ($LASTEXITCODE -ne 0 -or ($adbVersion -join ' ') -notmatch '37\.0\.3') { throw 'Bundled ADB did not start' }
$entry = Join-Path $root 'webapp/server.js'
foreach ($file in @($app,$node,$entry)) { if (-not (Test-Path $file)) { throw "Installed resource missing: $file" } }
$runtime = & $node -p 'JSON.stringify({node:process.versions.node,bun:process.versions.bun})'
Write-Host "Installed runtime: $runtime"
if ($LASTEXITCODE -ne 0 -or ($runtime | ConvertFrom-Json).bun) { throw 'Installed runtime is not Node.js' }
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback,0)
$listener.Start(); $port = $listener.LocalEndpoint.Port; $listener.Stop()
$origin = "http://127.0.0.1:$port"
$env:DRONE_STUDIO_LOCAL = '1'
$env:DRONE_STUDIO_TICKET = [guid]::NewGuid().ToString('N')
$env:DRONE_STUDIO_LOCAL_KEY = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
$env:BETTER_AUTH_SECRET = $env:DRONE_STUDIO_LOCAL_KEY
$env:BETTER_AUTH_URL = $origin
$env:NEXT_PUBLIC_SITE_URL = $origin
$env:DRONE_STUDIO_RESOURCES = Join-Path $root 'drone-studio-resources'
$env:DRONE_STUDIO_USER_DATA = Join-Path $logs 'data'
$env:NODE_ENV = 'production'
$env:HOSTNAME = '127.0.0.1'
$env:PORT = "$port"
Remove-Item Env:NODE_OPTIONS,Env:NODE_PATH -ErrorAction SilentlyContinue
$server = $null; $desktop = $null
try {
  $server = Start-Process -FilePath $node -ArgumentList @("`"$entry`"") -WorkingDirectory (Join-Path $root 'webapp') -PassThru -RedirectStandardOutput (Join-Path $logs 'server.stdout.log') -RedirectStandardError (Join-Path $logs 'server.stderr.log')
  $ready = $false
  for ($i=0; $i -lt 120; $i++) {
    if ($server.HasExited) { throw "Installed local server exited: $($server.ExitCode)" }
    try {
      $response = Invoke-WebRequest "$origin/login" -TimeoutSec 2
      if ($response.StatusCode -eq 200) { $ready=$true; break }
    } catch { Start-Sleep -Milliseconds 250 }
  }
  if (-not $ready) { throw 'Installed server did not become ready' }
  $session = Invoke-WebRequest "$origin/api/studio/local-session?ticket=$env:DRONE_STUDIO_TICKET" -SessionVariable studioSession
  $studio = Invoke-WebRequest "$origin/studio" -WebSession $studioSession
  if ($studio.StatusCode -ne 200 -or -not $studio.Content.Contains('data-studio-shell')) { throw 'Installed Studio failed to render' }
  foreach ($path in @('/simulator', '/docs', '/docs/code/first-flight')) {
    $page = Invoke-WebRequest "$origin$path" -WebSession $studioSession
    if ($page.StatusCode -ne 200) { throw "Installed page failed: $path" }
  }
  $body = @{sourceKind='cpp';config=@{};source='void setup(){drone.beginDefault();drone.ledColor(PORT5,0,255,0);drone.servoRelease(PORT1,1520);} void loop(){drone.poll();}'} | ConvertTo-Json -Compress
  $compiled = Invoke-RestMethod "$origin/api/studio/firmware" -Method Post -ContentType 'application/json' -Body $body -WebSession $studioSession -TimeoutSec 90
  if (-not $compiled.hex.StartsWith(':')) { throw 'Installed Windows Arduino compiler did not return HEX' }
  if (($compiled.logs -join "`n") -match 'Downloading|Error initializing instance|read-only file system') { throw 'Installed compiler tried downloading or failed to initialize offline tools' }
  Write-Host 'Installed Windows server and bundled Arduino compile passed.'
  Stop-Process -Id $server.Id -Force; $server=$null
  $desktop = Start-Process -FilePath $app -PassThru -WorkingDirectory $env:RUNNER_TEMP -RedirectStandardOutput (Join-Path $logs 'app.stdout.log') -RedirectStandardError (Join-Path $logs 'app.stderr.log')
  $appData = Join-Path $env:APPDATA 'org.lukhamhan.drone-studio.rust'
  $nativeReady = $false
  for ($i=0; $i -lt 120; $i++) {
    if ($desktop.HasExited) { throw "Installed desktop exited during startup: $($desktop.ExitCode)" }
    $state = $null
    try { $state = Get-Content (Join-Path $appData 'startup.json') -Raw -ErrorAction Stop | ConvertFrom-Json } catch { }
    if ($state.status -eq 'error') { throw $state.message }
    if ($ExpectedVersion -and $state.status -eq 'ready' -and $state.version -ne $ExpectedVersion) { throw "Installed app version $($state.version) differs from $ExpectedVersion" }
    $children = Get-CimInstance Win32_Process -Filter "ParentProcessId=$($desktop.Id)"
    $nodeIds = @($children | Where-Object { $_.Name -eq 'node.exe' } | ForEach-Object { $_.ProcessId })
    if ($nodeIds.Count -gt 0) {
      $ports = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.OwningProcess -in $nodeIds -and $_.LocalAddress -eq '127.0.0.1' }
      foreach ($connection in $ports) {
        try {
          $page = Invoke-WebRequest "http://127.0.0.1:$($connection.LocalPort)/login" -TimeoutSec 2
          if ($page.StatusCode -eq 200 -and $state.status -eq 'ready') { $nativeReady=$true; break }
        } catch { }
      }
    }
    if ($nativeReady) { break }
    Start-Sleep -Milliseconds 500
  }
  if (-not $nativeReady) { throw 'Desktop has no ready local Node server' }
  Write-Host 'Installed Windows desktop created its main window and stayed running with its own local server.'
} catch {
  Get-ChildItem $logs -Filter '*.log' | ForEach-Object { Write-Host "--- $($_.Name)"; Get-Content $_.FullName -Tail 60 }
  $appData = Join-Path $env:APPDATA 'org.lukhamhan.drone-studio.rust'
  Get-ChildItem $appData -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -match 'startup|local-server' } | ForEach-Object { Copy-Item $_.FullName $logs -Force; Get-Content $_.FullName -Tail 60 }
  throw
} finally {
  if ($server -and -not $server.HasExited) { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue }
  if ($desktop -and -not $desktop.HasExited) { & taskkill /PID $desktop.Id /T /F | Out-Null }
}

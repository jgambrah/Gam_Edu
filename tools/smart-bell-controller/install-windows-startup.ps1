<#
.SYNOPSIS
  Installs and starts the GAM EDU Smart School Bell Local Controller in hidden background mode
  with automatic startup after Windows sign-in (Scheduled Task with automatic non-admin
  Startup Folder fallback) and a Desktop shortcut for local operator controls.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\install-windows-startup.ps1 -ConfigPath "C:\SmartBell\pairing-config.json" -ServerUrl "https://gam-it-service.app"
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$ConfigPath,
  [string]$ServerUrl = "https://gam-it-service.app",
  [switch]$NoLaunch
)

$ErrorActionPreference = "Stop"

# 1. Verify Node.js >= 18
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Write-Error "Node.js is not installed. Please install Node.js LTS (v18+) from https://nodejs.org and re-run setup.bat."
}
$nodeVerRaw = (& $nodeCmd.Source -v).Trim()
$nodeMajor = 0
if ($nodeVerRaw -match '^v(\d+)') { $nodeMajor = [int]$Matches[1] }
if ($nodeMajor -lt 18) {
  Write-Error "Node.js $nodeVerRaw is too old. Please install Node.js 18 LTS or newer from https://nodejs.org."
}

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$controllerScript = Join-Path $scriptDir "controller.mjs"
$hiddenLauncher = Join-Path $scriptDir "launch-controller-hidden.vbs"
$menuScript = Join-Path $scriptDir "controller-menu.bat"

if (-not (Test-Path $controllerScript)) { Write-Error "controller.mjs not found at $controllerScript" }
if (-not (Test-Path $hiddenLauncher)) { Write-Error "launch-controller-hidden.vbs not found at $hiddenLauncher" }
if (-not (Test-Path $ConfigPath)) { Write-Error "Pairing config file not found at $ConfigPath" }

# Validate pairing-config.json preserves valid pairing on reinstall/upgrade
$resolvedConfig = (Resolve-Path $ConfigPath).Path
try {
  $parsed = Get-Content -Path $resolvedConfig -Raw | ConvertFrom-Json
  if (-not $parsed.schoolId -or -not $parsed.token) {
    throw "Missing schoolId or token"
  }
} catch {
  Write-Error "pairing-config.json is invalid or incomplete. Download a fresh pairing-config.json from GAM EDU -> Smart School Bell -> Controller & Pairing."
}

# 2. Gracefully stop any existing instance before upgrade/reinstall (preserving pairing & cache)
try {
  Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:47821/shutdown" -TimeoutSec 2 -ErrorAction SilentlyContinue | Out-Null
  Start-Sleep -Milliseconds 400
} catch {}

$wscriptPath = Join-Path $env:WINDIR "System32\wscript.exe"
$vbsArgs = "`"$hiddenLauncher`" `"$resolvedConfig`" `"$ServerUrl`""
$taskName = "GAM_EDU_SmartSchoolBell_Controller"
$startupDir = [Environment]::GetFolderPath("Startup")
$startupShortcut = Join-Path $startupDir "GAM EDU Smart School Bell.lnk"
$desktopDir = [Environment]::GetFolderPath("Desktop")
$desktopShortcut = Join-Path $desktopDir "GAM EDU Smart Bell Controls.lnk"

$startupMethod = "startup_folder"
try {
  $action = New-ScheduledTaskAction -Execute $wscriptPath -Argument $vbsArgs -WorkingDirectory $scriptDir
  $trigger = New-ScheduledTaskTrigger -AtLogOn
  $settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -ExecutionTimeLimit ([TimeSpan]::Zero)
  Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Force -ErrorAction Stop | Out-Null
  $startupMethod = "scheduled_task"
  if (Test-Path $startupShortcut) { Remove-Item $startupShortcut -Force -ErrorAction SilentlyContinue }
  Write-Host "[OK] Registered Windows Scheduled Task: $taskName (starts automatically after Windows sign-in)" -ForegroundColor Green
} catch {
  # Non-administrator fallback: per-user Startup Folder shortcut (requires zero elevation)
  $ws = New-Object -ComObject WScript.Shell
  $lnk = $ws.CreateShortcut($startupShortcut)
  $lnk.TargetPath = $wscriptPath
  $lnk.Arguments = $vbsArgs
  $lnk.WorkingDirectory = $scriptDir
  $lnk.Description = "GAM EDU Smart School Bell Local Controller (Background)"
  $lnk.Save()
  Write-Host "[OK] Registered per-user Windows Startup Folder shortcut (no administrator privileges required)." -ForegroundColor Green
}

# 3. Create Desktop shortcut for local operator menu (works offline)
if ((Test-Path $menuScript) -and (Test-Path $desktopDir)) {
  try {
    $ws2 = New-Object -ComObject WScript.Shell
    $dlnk = $ws2.CreateShortcut($desktopShortcut)
    $dlnk.TargetPath = $menuScript
    $dlnk.WorkingDirectory = $scriptDir
    $dlnk.Description = "GAM EDU Smart School Bell — Status, Test, Stop, Pause/Resume & Troubleshooting"
    $dlnk.Save()
    Write-Host "[OK] Created Desktop shortcut: GAM EDU Smart Bell Controls" -ForegroundColor Green
  } catch {
    Write-Host "[INFO] Could not create Desktop shortcut automatically; you can run controller-menu.bat directly." -ForegroundColor Yellow
  }
}

Write-Host ""
Write-Host "Startup Note: The controller starts automatically AFTER Windows sign-in." -ForegroundColor Cyan
Write-Host "If your school PC restarts unattended before anyone signs in, configure Windows auto-sign-in or ask IT to set the Scheduled Task to run before sign-in." -ForegroundColor Cyan

# 4. Launch hidden background controller now and verify localhost health
if (-not $NoLaunch) {
  Start-Process -FilePath $wscriptPath -ArgumentList $vbsArgs -WorkingDirectory $scriptDir
  $ready = $false
  for ($i = 0; $i -lt 15; $i++) {
    Start-Sleep -Milliseconds 500
    try {
      $st = Invoke-RestMethod -Uri "http://127.0.0.1:47821/" -TimeoutSec 2 -ErrorAction Stop
      if ($st.ok -eq $true) {
        $ready = $true
        Write-Host "[OK] Controller running in background (v$($st.appVersion), PID $($st.pid), School: $($st.schoolId))" -ForegroundColor Green
        break
      }
    } catch {}
  }
  if (-not $ready) {
    Write-Host "[WARNING] Background controller launched, but status endpoint did not respond within 7.5s. Open 'GAM EDU Smart Bell Controls' on the Desktop to check status." -ForegroundColor Yellow
  }
}

Write-Host "STARTUP_METHOD=$startupMethod"

<#
.SYNOPSIS
  Cleanly stops the GAM EDU Smart School Bell Controller and removes all startup entries
  (both Scheduled Task and per-user Startup Folder), Desktop shortcut, and optional local cache.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\uninstall-windows-startup.ps1
  powershell -ExecutionPolicy Bypass -File .\uninstall-windows-startup.ps1 -RemoveLocalCache
#>
param(
  [switch]$RemoveLocalCache
)

$ErrorActionPreference = "SilentlyContinue"
$taskName = "GAM_EDU_SmartSchoolBell_Controller"
$startupShortcut = Join-Path ([Environment]::GetFolderPath("Startup")) "GAM EDU Smart School Bell.lnk"
$desktopShortcut = Join-Path ([Environment]::GetFolderPath("Desktop")) "GAM EDU Smart Bell Controls.lnk"

Write-Host "Stopping GAM EDU Smart School Bell Controller..."
try {
  Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:47821/stop" -TimeoutSec 2 | Out-Null
} catch {}
try {
  Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:47821/shutdown" -TimeoutSec 2 | Out-Null
  Start-Sleep -Milliseconds 400
} catch {}

Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue

if (Test-Path $startupShortcut) {
  Remove-Item -Path $startupShortcut -Force -ErrorAction SilentlyContinue
  Write-Host "[OK] Removed Startup Folder shortcut."
}
if (Test-Path $desktopShortcut) {
  Remove-Item -Path $desktopShortcut -Force -ErrorAction SilentlyContinue
  Write-Host "[OK] Removed Desktop shortcut."
}

# Stop any remaining controller.mjs node process
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object { $_.CommandLine -like "*controller.mjs*" } | ForEach-Object {
  Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}

if ($RemoveLocalCache) {
  $cacheDir = Join-Path $env:LOCALAPPDATA "GAM-EDU-SmartBell"
  if (Test-Path $cacheDir) {
    Remove-Item -Path $cacheDir -Recurse -Force
    Write-Host "[OK] Removed local cache folder: $cacheDir"
  }
}

Write-Host "GAM EDU Smart School Bell Controller uninstalled cleanly." -ForegroundColor Green

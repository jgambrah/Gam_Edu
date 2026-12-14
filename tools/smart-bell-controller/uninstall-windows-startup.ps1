<#
.SYNOPSIS
  Stops and removes the GAM EDU Smart School Bell Windows Startup task and optional local cache.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\uninstall-windows-startup.ps1
#>
param(
  [switch]$RemoveLocalCache
)

$ErrorActionPreference = "SilentlyContinue"
$taskName = "GAM_EDU_SmartSchoolBell_Controller"

Write-Host "Stopping GAM EDU Smart School Bell Controller..."
try {
  Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:47821/stop" -TimeoutSec 2 | Out-Null
} catch {}

Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue

# Stop any remaining controller.mjs node process
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object { $_.CommandLine -like "*controller.mjs*" } | ForEach-Object {
  Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}

if ($RemoveLocalCache) {
  $cacheDir = Join-Path $env:LOCALAPPDATA "GAM-EDU-SmartBell"
  if (Test-Path $cacheDir) {
    Remove-Item -Path $cacheDir -Recurse -Force
    Write-Host "Removed local cache folder: $cacheDir"
  }
}

Write-Host "GAM EDU Smart School Bell Controller uninstalled cleanly." -ForegroundColor Green

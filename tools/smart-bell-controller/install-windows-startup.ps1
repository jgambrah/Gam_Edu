<#
.SYNOPSIS
  Registers the GAM EDU Smart School Bell Local Controller to start automatically on Windows logon.
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\install-windows-startup.ps1 -ConfigPath "C:\SmartBell\pairing-config.json" -ServerUrl "https://gam-it-service.app"
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$ConfigPath,
  [string]$ServerUrl = "https://gam-it-service.app"
)

$ErrorActionPreference = "Stop"

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Write-Error "Node.js is not installed. Please install Node.js LTS from https://nodejs.org and re-run this script."
}

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$controllerScript = Join-Path $scriptDir "controller.mjs"
if (-not (Test-Path $controllerScript)) {
  Write-Error "controller.mjs not found at $controllerScript"
}
if (-not (Test-Path $ConfigPath)) {
  Write-Error "Pairing config file not found at $ConfigPath"
}

$resolvedConfig = (Resolve-Path $ConfigPath).Path
$taskName = "GAM_EDU_SmartSchoolBell_Controller"

$action = New-ScheduledTaskAction `
  -Execute $nodeCmd.Source `
  -Argument "`"$controllerScript`" --config `"$resolvedConfig`" --server `"$ServerUrl`"" `
  -WorkingDirectory $scriptDir

$trigger = New-ScheduledTaskTrigger -AtLogOn
$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -RestartCount 3 `
  -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit ([TimeSpan]::Zero)

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null

Write-Host "Registered Windows startup task: $taskName" -ForegroundColor Green
Write-Host "The GAM EDU Smart School Bell Controller will start automatically whenever this PC starts."
Write-Host "To start it immediately, run: Start-ScheduledTask -TaskName '$taskName'"

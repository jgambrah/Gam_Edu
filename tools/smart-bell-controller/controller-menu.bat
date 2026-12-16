@echo off
title GAM EDU Smart School Bell v1.1.0 - Local Operator Controls
:menu
cls
echo ============================================================
echo   GAM EDU SMART SCHOOL BELL - LOCAL OPERATOR CONTROLS
echo   (Works even when the school internet is offline)
echo ============================================================
echo.
echo   1. Check Controller Status
echo   2. STOP Sound Immediately (Emergency Local Stop)
echo   3. Pause Automatic Bells (Locally)
echo   4. Resume Automatic Bells (Locally)
echo   5. Run 2-Second Speaker Test Chime
echo   6. Restart Controller (Silent Background)
echo   7. Quick Troubleshooting ^& Power/Sleep Checklist
echo   8. Exit
echo.
set /p choice=Enter choice (1-8): 

if "%choice%"=="1" (
  powershell -NoProfile -Command "try { (Invoke-RestMethod 'http://127.0.0.1:47821/') | Format-List } catch { Write-Host 'Controller is NOT running. Choose option 6 to restart it.' -ForegroundColor Red }"
  pause
  goto menu
)
if "%choice%"=="2" (
  powershell -NoProfile -Command "try { Invoke-RestMethod -Method Post 'http://127.0.0.1:47821/stop' | Out-Null; Write-Host 'Stop Sound sent.' -ForegroundColor Green } catch { Write-Host 'Controller not reachable.' -ForegroundColor Red }"
  pause
  goto menu
)
if "%choice%"=="3" (
  powershell -NoProfile -Command "try { Invoke-RestMethod -Method Post 'http://127.0.0.1:47821/pause' | Out-Null; Write-Host 'Automatic bells PAUSED locally.' -ForegroundColor Yellow } catch { Write-Host 'Controller not reachable.' -ForegroundColor Red }"
  pause
  goto menu
)
if "%choice%"=="4" (
  powershell -NoProfile -Command "try { Invoke-RestMethod -Method Post 'http://127.0.0.1:47821/resume' | Out-Null; Write-Host 'Automatic bells RESUMED.' -ForegroundColor Green } catch { Write-Host 'Controller not reachable.' -ForegroundColor Red }"
  pause
  goto menu
)
if "%choice%"=="5" (
  node "%~dp0controller.mjs" --accelerated-test
  pause
  goto menu
)
if "%choice%"=="6" (
  powershell -ExecutionPolicy Bypass -File "%~dp0install-windows-startup.ps1" -ConfigPath "%~dp0pairing-config.json"
  pause
  goto menu
)
if "%choice%"=="7" (
  echo.
  echo --- QUICK TROUBLESHOOTING CHECKLIST ---
  echo 1. Speaker cable: 3.5mm audio cable from PC headphone jack to PA AUX/Line-In.
  echo 2. Windows Sleep: Settings -^> System -^> Power ^& battery -^> Sleep = NEVER when plugged in.
  echo 3. Windows Volume: Keep PC volume at 75-85%% and not muted; adjust loudness on PA amp.
  echo 4. Power Backup: Keep school PC and PA amplifier plugged into a UPS/inverter.
  echo 5. Local Cache Folder: %LOCALAPPDATA%\GAM-EDU-SmartBell
  echo 6. Uninstall cleanly: powershell -ExecutionPolicy Bypass -File "%~dp0uninstall-windows-startup.ps1"
  echo.
  pause
  goto menu
)
if "%choice%"=="8" exit /b 0
goto menu

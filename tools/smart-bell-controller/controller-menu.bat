@echo off
title GAM EDU Smart School Bell - Local Operator Controls
:menu
cls
echo ============================================================
echo   GAM EDU SMART SCHOOL BELL - LOCAL OPERATOR CONTROLS
echo   (Works even when the school internet is offline)
echo ============================================================
echo.
echo   1. Check Controller Status
echo   2. STOP Sound Immediately
echo   3. Pause Automatic Bells (Locally)
echo   4. Resume Automatic Bells (Locally)
echo   5. Run 2-Second Speaker Test Chime
echo   6. Exit
echo.
set /p choice=Enter choice (1-6): 

if "%choice%"=="1" (
  powershell -NoProfile -Command "try { (Invoke-RestMethod 'http://127.0.0.1:47821/') | Format-List } catch { Write-Host 'Controller is NOT running.' -ForegroundColor Red }"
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
if "%choice%"=="6" exit /b 0
goto menu

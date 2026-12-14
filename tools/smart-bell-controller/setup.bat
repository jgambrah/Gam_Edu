@echo off
title GAM EDU Smart School Bell - Guided Windows Setup
echo ============================================================
echo   GAM EDU SMART SCHOOL BELL - GUIDED WINDOWS INSTALLATION
echo ============================================================
echo.
echo NOTE: Routine school bells only. Not a fire/emergency alarm.
echo.

REM 1. Check Node.js prerequisite
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERROR] Node.js is not installed on this computer.
  echo Please install Node.js LTS from https://nodejs.org, then double-click setup.bat again.
  pause
  exit /b 1
)
for /f "tokens=*" %%v in ('node -v') do set NODE_VER=%%v
echo [OK] Node.js detected: %NODE_VER%
echo.

REM 2. Check pairing-config.json in this folder
if not exist "%~dp0pairing-config.json" (
  echo [ACTION REQUIRED] pairing-config.json not found in this folder!
  echo.
  echo 1. Sign in to GAM EDU as Director or Administrator.
  echo 2. Go to System ^& Administration -^> Smart School Bell -^> Controller ^& Pairing.
  echo 3. Click "Generate Secure Pairing Bundle" and download pairing-config.json.
  echo 4. Copy pairing-config.json into this folder: %~dp0
  echo 5. Double-click setup.bat again.
  echo.
  pause
  exit /b 1
)
echo [OK] Found pairing-config.json
echo.

REM 3. Run real speaker sound test
echo [STEP 1/2] Running a 2-second test chime through your speakers...
node "%~dp0controller.mjs" --accelerated-test
if %errorlevel% neq 0 (
  echo [ERROR] Sound test failed. Check speakers/volume and try again.
  pause
  exit /b 1
)
echo.

REM 4. Register Windows automatic startup
echo [STEP 2/2] Registering automatic startup when Windows starts...
powershell -ExecutionPolicy Bypass -File "%~dp0install-windows-startup.ps1" -ConfigPath "%~dp0pairing-config.json"
if %errorlevel% neq 0 (
  echo [WARNING] Could not register auto-start task automatically. You may run as Administrator or start manually.
) else (
  echo Starting Smart School Bell Controller now...
  powershell -ExecutionPolicy Bypass -Command "Start-ScheduledTask -TaskName 'GAM_EDU_SmartSchoolBell_Controller'"
)
echo.
echo ============================================================
echo   SETUP COMPLETE!
echo   Return to GAM EDU -^> Smart School Bell and confirm the
echo   controller shows ONLINE, then switch Automatic Bells ON.
echo ============================================================
pause

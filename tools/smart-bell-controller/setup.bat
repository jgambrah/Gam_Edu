@echo off
setlocal
title GAM EDU Smart School Bell v1.1.0 - Guided Windows Setup
echo ============================================================
echo   GAM EDU SMART SCHOOL BELL (v1.1.0) - GUIDED WINDOWS SETUP
echo ============================================================
echo.
echo SAFETY NOTICE: Routine school bells only. Not a fire/emergency alarm.
echo.

REM 1. Check Node.js prerequisite and minimum version (v18+)
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ACTION REQUIRED] Node.js is not installed on this computer.
  echo.
  echo 1. Open https://nodejs.org and download the LTS version.
  echo 2. Run the installer with default options.
  echo 3. Double-click setup.bat again.
  echo.
  pause
  exit /b 1
)
for /f "tokens=*" %%v in ('node -v') do set NODE_VER=%%v
node -e "const m = parseInt(process.versions.node.split('.')[0], 10); if (!Number.isFinite(m) || m < 18) process.exit(1);"
if %errorlevel% neq 0 (
  echo [ACTION REQUIRED] Detected Node.js %NODE_VER%, but Node.js 18 LTS or newer is required.
  echo Please install Node.js LTS from https://nodejs.org, then double-click setup.bat again.
  echo.
  pause
  exit /b 1
)
echo [OK] Node.js detected: %NODE_VER%
echo.

REM 2. Check pairing-config.json in this folder (preserved on reinstall/upgrade)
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

REM 4. Register hidden automatic startup (Scheduled Task or non-admin Startup Folder) + Desktop shortcut
echo [STEP 2/2] Configuring silent background startup and Desktop controls...
powershell -ExecutionPolicy Bypass -File "%~dp0install-windows-startup.ps1" -ConfigPath "%~dp0pairing-config.json"
if %errorlevel% neq 0 (
  echo [ERROR] Installation could not complete. Review the message above and try again.
  pause
  exit /b 1
)
echo.
echo ============================================================
echo   SETUP COMPLETE!
echo   - The controller is now running silently in the background.
echo   - Use the Desktop shortcut "GAM EDU Smart Bell Controls"
echo     for status, Stop Sound, Pause/Resume, or troubleshooting.
echo   - Return to GAM EDU -^> Smart School Bell, confirm ONLINE,
echo     and switch Automatic Bells ON.
echo ============================================================
pause

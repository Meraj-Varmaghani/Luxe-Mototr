@echo off
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js was not found. Install it from https://nodejs.org then try again.
  pause
  exit /b 1
)

rem If the server is already running, just open the site.
powershell -NoProfile -Command "try { $r = Invoke-WebRequest 'http://localhost:3000' -UseBasicParsing -TimeoutSec 6; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if %errorlevel%==0 (
  start "" http://localhost:3000
  exit /b 0
)

echo Starting the Luxe Motors dev server...
start "Luxe Motors - dev server (keep this window open)" cmd /k npm run dev
timeout /t 8 /nobreak >nul
start "" http://localhost:3000

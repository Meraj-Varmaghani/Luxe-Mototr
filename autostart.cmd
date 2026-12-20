@echo off
cd /d E:\luxe-motors
echo [%date% %time%] autostart called >> autostart.log

powershell -NoProfile -Command "try { $r = Invoke-WebRequest 'http://localhost:3000' -UseBasicParsing -TimeoutSec 6; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if %errorlevel%==0 (
  echo [%date% %time%] server already up - nothing to do >> autostart.log
  exit /b 0
)

echo [%date% %time%] starting dev server >> autostart.log
call npm run dev >> autostart.log 2>&1
echo [%date% %time%] dev server exited with code %errorlevel% >> autostart.log

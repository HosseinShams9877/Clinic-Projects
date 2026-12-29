@echo off
cd /d "%~dp0"
echo Starting Clinic demo at http://127.0.0.1:8000/panels.html
where py >nul 2>nul
if %errorlevel% equ 0 (
  start "" /min cmd /c "py -3 -m http.server 8000 --bind 127.0.0.1"
  timeout /t 2 /nobreak >nul
  start "" "http://127.0.0.1:8000/panels.html"
  exit /b
)
where python >nul 2>nul
if %errorlevel% equ 0 (
  start "" /min cmd /c "python -m http.server 8000 --bind 127.0.0.1"
  timeout /t 2 /nobreak >nul
  start "" "http://127.0.0.1:8000/panels.html"
  exit /b
)
echo Python 3 is required. Install Python or run a local static web server.
pause

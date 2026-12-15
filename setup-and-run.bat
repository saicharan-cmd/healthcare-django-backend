@echo off
rem Full setup + run for the Healthcare Backend (Windows).
rem Double-click this file: it installs everything, creates the
rem PostgreSQL user/database, runs migrations, then starts the server.
setlocal
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1" -RunServer
set "EXIT_CODE=%ERRORLEVEL%"
echo.
if not "%EXIT_CODE%"=="0" (
    echo Setup/run failed with exit code %EXIT_CODE%. Check the error above.
)
pause
exit /b %EXIT_CODE%

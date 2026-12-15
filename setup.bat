@echo off
rem One-time local setup for the Healthcare Backend (Windows).
rem Double-click this file, or run: setup.bat [-RunServer]
setlocal
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1" %*
set "EXIT_CODE=%ERRORLEVEL%"
echo.
if not "%EXIT_CODE%"=="0" (
    echo Setup failed with exit code %EXIT_CODE%. Check the error above.
) else (
    echo Setup finished successfully.
)
pause
exit /b %EXIT_CODE%

@echo off
rem Start the Healthcare Backend after setup has been done once.
rem Double-click this file, then open http://127.0.0.1:8000/
setlocal
cd /d "%~dp0"
if not exist "venv\Scripts\python.exe" (
    echo Virtual environment not found. Run setup-and-run.bat first.
    pause
    exit /b 1
)
"venv\Scripts\python.exe" manage.py migrate
if errorlevel 1 (
    echo Migrations failed. Check the error above, or run setup-and-run.bat.
    pause
    exit /b 1
)
echo.
echo Starting server at http://127.0.0.1:8000/  (Ctrl+C to stop)
"venv\Scripts\python.exe" manage.py runserver
pause

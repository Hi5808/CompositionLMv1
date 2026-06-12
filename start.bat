@echo off
setlocal enabledelayedexpansion
title CompositionLM

echo.
echo  ================================================
echo    CompositionLM  ^|  Local AI Notebook
echo  ================================================
echo.

:: ── Check Python ──────────────────────────────────────────────────────────────
python --version >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python not found. Install Python 3.10+ from https://www.python.org/
    pause & exit /b 1
)
python -c "import sys; exit(0 if sys.version_info >= (3,10) else 1)" >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python 3.10 or higher is required.
    python --version
    pause & exit /b 1
)
echo [OK] Python

:: ── Check Node.js ─────────────────────────────────────────────────────────────
node --version >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js not found. Install Node.js 18+ from https://nodejs.org/
    pause & exit /b 1
)
echo [OK] Node.js

:: ── Create .env if missing ────────────────────────────────────────────────────
if not exist ".env" (
    echo [INFO] Creating .env from .env.example ...
    copy ".env.example" ".env" >nul
    echo [OK] .env created ^(edit it to customise ports / models^)
) else (
    echo [OK] .env
)

:: ── Python venv ───────────────────────────────────────────────────────────────
if not exist "venv\Scripts\activate.bat" (
    echo.
    echo [SETUP] Creating Python virtual environment...
    python -m venv venv
    if errorlevel 1 ( echo [ERROR] venv creation failed & pause & exit /b 1 )
    echo [OK] Virtual environment created
    :: Force install on fresh venv
    if exist ".deps_installed" del ".deps_installed"
)
call venv\Scripts\activate.bat

:: ── Python dependencies ───────────────────────────────────────────────────────
if not exist ".deps_installed" (
    echo.
    echo [SETUP] Installing Python packages ^(first run only^)...
    pip install -q -r requirements.txt
    if errorlevel 1 ( echo [ERROR] pip install failed & pause & exit /b 1 )
    echo installed > .deps_installed
    echo [OK] Python packages installed
) else (
    echo [OK] Python packages
)

:: ── Node dependencies ─────────────────────────────────────────────────────────
if not exist "frontend\node_modules" (
    echo.
    echo [SETUP] Installing frontend packages ^(first run only^)...
    cd frontend
    call npm install
    if errorlevel 1 ( echo [ERROR] npm install failed & cd .. & pause & exit /b 1 )
    cd ..
    echo [OK] Frontend packages installed
) else (
    echo [OK] Frontend packages
)

:: ── Launch ────────────────────────────────────────────────────────────────────
echo.
echo  ── Starting servers ───────────────────────────
echo    Backend  ^>  http://127.0.0.1:8000
echo    Frontend ^>  http://localhost:3000
echo  ───────────────────────────────────────────────
echo.
echo  Make sure LM Studio is open and its server
echo  is running on port 1234 before chatting.
echo.

start "CompositionLM — Backend" cmd /k ^
  "cd /d %~dp0 && call venv\Scripts\activate.bat && set HF_HUB_OFFLINE=1 && set TRANSFORMERS_OFFLINE=1 && uvicorn backend.main:app --host 127.0.0.1 --port 8000"

:: Give the backend a moment to bind its port
timeout /t 4 /nobreak >nul

start "CompositionLM — Frontend" cmd /k ^
  "cd /d %~dp0\frontend && npm run dev"

timeout /t 3 /nobreak >nul
start http://localhost:3000

echo  Both servers are running in their own windows.
echo  Close those windows (or press Ctrl+C in them) to stop.
echo.
pause >nul

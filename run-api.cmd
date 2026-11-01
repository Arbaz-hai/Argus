@echo off
cd /d "%~dp0api"
.venv\Scripts\python -m uvicorn app.main:app --host 0.0.0.0 --port 8000

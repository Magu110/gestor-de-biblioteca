@echo off
rem lanzador para Windows sin accesos directos: abre el servidor sin consola (pythonw) y la ventana del navegador
cd /d "%~dp0"
where pythonw >nul 2>nul
if errorlevel 1 (start "" python app\servidor.py %*) else (start "" pythonw app\servidor.py %*)

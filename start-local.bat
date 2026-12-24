@echo off
cd /d "%~dp0"
if not exist node_modules call npm install --omit=dev
set HOST=127.0.0.1
set PORT=3000
node server.js
pause

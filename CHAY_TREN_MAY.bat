@echo off
cd /d "%~dp0"
title VAECO SAG ATVSLD - chay tren may (localhost)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Port 5500

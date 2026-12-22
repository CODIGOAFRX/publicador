@echo off
title Publicador
cd /d "%~dp0"
node src\servidor.js --abrir
if errorlevel 1 pause

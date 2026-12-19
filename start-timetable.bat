@echo off
cd /d "%~dp0"
start "" "http://localhost:3105"
npm.cmd run dev:autotimetable

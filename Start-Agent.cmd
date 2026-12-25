@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22.13 or newer, then run this launcher again.
  pause
  exit /b 1
)
if exist "dist\portable\web.mjs" (
  node "dist\portable\web.mjs" --open --port 0
) else (
  if not exist "apps\web\dist\main.js" (
    echo Build the source first with pnpm install and pnpm build.
    pause
    exit /b 1
  )
  node "apps\web\dist\main.js" --open --port 0
)
if errorlevel 1 pause

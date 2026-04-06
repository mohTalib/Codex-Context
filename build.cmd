@echo off
echo.
echo ===================================
echo  ProjectBrain AI - Windows Build
echo ===================================
echo.

node --version >nul 2>&1
if errorlevel 1 (
    echo ERROR: Node.js not found. Install from https://nodejs.org
    pause & exit /b 1
)

echo Installing dependencies...
call npm install
if errorlevel 1 ( echo npm install failed & pause & exit /b 1 )

echo.
echo Building with esbuild...
call npm run build
if errorlevel 1 ( echo Build failed & pause & exit /b 1 )

echo.
echo Verifying output...
if not exist "out\extension.js" (
    echo ERROR: out\extension.js not created
    pause & exit /b 1
)
echo OK  out\extension.js created

echo.
echo Packaging extension...
where vsce >nul 2>&1
if errorlevel 1 ( 
    echo Installing vsce...
    call npm install -g @vscode/vsce 
)

call vsce package --no-dependencies
if errorlevel 1 (
    echo Retrying with publisher fix...
    powershell -Command "(Get-Content package.json) -replace '\"your-publisher-id\"','\"localdev\"' | Set-Content package.json" 2>nul
    call vsce package --no-dependencies
)

for %%f in (*.vsix) do set VSIX=%%f
if "%VSIX%"=="" ( echo Packaging failed & pause & exit /b 1 )

echo.
echo ===================================
echo  SUCCESS: %VSIX%
echo ===================================
echo.
echo To install in Cursor:
echo   Ctrl+Shift+P
echo   Type: Extensions: Install from VSIX
echo   Select: %CD%\%VSIX%
echo.
pause

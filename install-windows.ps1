# ProjectBrain AI - Windows Install Script
# Run in PowerShell: .\install-windows.ps1

Write-Host ""
Write-Host "==================================" -ForegroundColor Cyan
Write-Host "  ProjectBrain AI - Windows Setup" -ForegroundColor Cyan  
Write-Host "==================================" -ForegroundColor Cyan
Write-Host ""

# Check Node version
$nodeVer = node -e "console.log(process.versions.node.split('.')[0])" 2>$null
if (-not $nodeVer) {
    Write-Host "ERROR: Node.js not found. Install from https://nodejs.org (v22+)" -ForegroundColor Red
    exit 1
}
if ([int]$nodeVer -lt 22) {
    Write-Host "ERROR: Node.js v22+ required (you have v$nodeVer). Download from nodejs.org" -ForegroundColor Red
    exit 1
}
Write-Host "OK  Node.js v$(node --version)" -ForegroundColor Green

# Install dependencies (only @anthropic-ai/sdk now - no native modules!)
Write-Host ""
Write-Host "Installing dependencies..." -ForegroundColor Yellow
npm install
if ($LASTEXITCODE -ne 0) { Write-Host "npm install failed" -ForegroundColor Red; exit 1 }
Write-Host "OK  Dependencies installed" -ForegroundColor Green

# Build TypeScript
Write-Host ""
Write-Host "Building TypeScript..." -ForegroundColor Yellow
npm run build
if ($LASTEXITCODE -ne 0) { Write-Host "Build failed - check errors above" -ForegroundColor Red; exit 1 }
Write-Host "OK  Build complete" -ForegroundColor Green

# Install vsce if needed
Write-Host ""
Write-Host "Checking vsce packager..." -ForegroundColor Yellow
$vsceExists = Get-Command vsce -ErrorAction SilentlyContinue
if (-not $vsceExists) {
    npm install -g @vscode/vsce
}
Write-Host "OK  vsce available" -ForegroundColor Green

# Package
Write-Host ""
Write-Host "Packaging extension..." -ForegroundColor Yellow
vsce package --no-dependencies
if ($LASTEXITCODE -ne 0) {
    # Try with publisher override
    (Get-Content package.json) -replace '"publisher": "your-publisher-id"', '"publisher": "localdev"' |
      Set-Content package.json
    vsce package --no-dependencies
}

$vsix = Get-ChildItem *.vsix | Select-Object -First 1
if (-not $vsix) { Write-Host "Packaging failed" -ForegroundColor Red; exit 1 }
Write-Host "OK  Built: $($vsix.Name)" -ForegroundColor Green

# Install into Cursor / VS Code
Write-Host ""
Write-Host "Installing extension..." -ForegroundColor Yellow

# Try Cursor first
$cursorPaths = @(
    "$env:LOCALAPPDATA\Programs\cursor\resources\app\bin\cursor",
    "$env:LOCALAPPDATA\cursor\resources\app\bin\cursor"
)
$installed = $false

foreach ($cp in $cursorPaths) {
    if (Test-Path "$cp.cmd") {
        & "$cp.cmd" --install-extension $vsix.FullName
        Write-Host "OK  Installed into Cursor" -ForegroundColor Green
        $installed = $true
        break
    }
}

if (-not $installed) {
    # Try VS Code
    $codePath = Get-Command code -ErrorAction SilentlyContinue
    if ($codePath) {
        code --install-extension $vsix.FullName
        Write-Host "OK  Installed into VS Code" -ForegroundColor Green
        $installed = $true
    }
}

if (-not $installed) {
    Write-Host ""
    Write-Host "MANUAL INSTALL:" -ForegroundColor Yellow
    Write-Host "  1. Open Cursor"
    Write-Host "  2. Ctrl+Shift+X (Extensions)"
    Write-Host "  3. Click '...' menu -> 'Install from VSIX'"
    Write-Host "  4. Select: $($vsix.FullName)"
}

Write-Host ""
Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "  NEXT STEPS:" -ForegroundColor Cyan
Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "  1. Open Cursor / VS Code"
Write-Host "  2. Ctrl+,  to open Settings"
Write-Host "  3. Search: ProjectBrain"
Write-Host "  4. Paste your Anthropic API key (sk-ant-...)"
Write-Host "     -> console.anthropic.com/settings/keys"
Write-Host ""
Write-Host "  5. Open your project folder"
Write-Host "  6. Ctrl+Shift+P -> 'ProjectBrain: Analyze Project'"
Write-Host "==========================================" -ForegroundColor Cyan

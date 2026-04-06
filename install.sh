#!/usr/bin/env bash
set -e

echo ""
echo "🧠 ProjectBrain AI — Install Script"
echo "======================================"
echo ""

# Check Node
if ! command -v node &>/dev/null; then
  echo "❌ Node.js not found. Install from https://nodejs.org (v18+)"
  exit 1
fi

NODE_VER=$(node -e "console.log(process.versions.node.split('.')[0])")
if [ "$NODE_VER" -lt 18 ]; then
  echo "❌ Node.js v18+ required (found v$NODE_VER)"
  exit 1
fi
echo "✅ Node.js v$(node --version)"

# Check VS Code CLI
if ! command -v code &>/dev/null; then
  echo "⚠️  'code' CLI not found — you'll need to install the VSIX manually."
  echo "   In VS Code: Cmd+Shift+P → 'Extensions: Install from VSIX'"
fi

# Install deps
echo ""
echo "📦 Installing dependencies..."
npm install

# Build
echo ""
echo "🔨 Building TypeScript..."
npm run build

# Package
echo ""
echo "📦 Packaging extension..."
if ! command -v vsce &>/dev/null; then
  echo "Installing @vscode/vsce..."
  npm install -g @vscode/vsce
fi

vsce package --no-dependencies 2>/dev/null || vsce package

VSIX=$(ls *.vsix 2>/dev/null | head -1)
if [ -z "$VSIX" ]; then
  echo "❌ Packaging failed — check errors above"
  exit 1
fi

echo ""
echo "✅ Built: $VSIX"

# Install
if command -v code &>/dev/null; then
  echo ""
  echo "🔌 Installing into VS Code..."
  code --install-extension "$VSIX"
  echo ""
  echo "✅ Installed! Reload VS Code (Cmd+Shift+P → 'Reload Window')"
else
  echo ""
  echo "📋 To install manually:"
  echo "   1. Open VS Code"
  echo "   2. Cmd+Shift+P → 'Extensions: Install from VSIX'"
  echo "   3. Select: $(pwd)/$VSIX"
fi

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "Next steps:"
echo "  1. Open VS Code Settings (Cmd+,)"
echo "  2. Search 'ProjectBrain'"
echo "  3. Paste your Anthropic API key (sk-ant-...)"
echo "     → console.anthropic.com/settings/keys"
echo ""
echo "  4. Open your project folder"
echo "  5. Cmd+Shift+P → 'ProjectBrain: Analyze Project'"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

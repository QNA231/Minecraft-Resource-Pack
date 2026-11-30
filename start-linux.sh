#!/usr/bin/env bash
# ==============================================================================
# Minecraft Resource Pack Studio - Fedora / Linux Launcher
# ==============================================================================

set -e

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" >/dev/null 2>&1 && pwd)"
cd "$DIR"

echo "------------------------------------------------------------"
echo "  🚀 Starting Minecraft Resource Pack Studio (Fedora Linux)"
echo "------------------------------------------------------------"

# Check Node.js
if ! command -v node >/dev/null 2>&1; then
    echo "❌ Node.js is not installed!"
    echo "👉 On Fedora, install it with: sudo dnf install -y nodejs"
    exit 1
fi

# Check node_modules
if [ ! -d "node_modules" ]; then
    echo "📦 Dependencies not found, running 'npm install'..."
    npm install
fi

# Check production build
if [ ! -f "dist/index.html" ]; then
    echo "🔨 Building frontend application (Vite)..."
    npm run build
fi

# Detect Electron sandboxing requirements on Linux
ELECTRON_FLAGS=""
if [ -n "$WSL_DISTRO_NAME" ] || [ "$(id -u)" -eq 0 ]; then
    ELECTRON_FLAGS="--no-sandbox"
fi

echo "🎮 Launching Application..."
npx electron . $ELECTRON_FLAGS "$@"

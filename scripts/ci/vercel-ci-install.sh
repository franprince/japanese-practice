#!/bin/sh
# Install step for Vercel CI (see `ci.bootstrapping` in vercel.json).
#
# The Vercel CI image ships Node.js but not Bun, and only files inside the
# repository directory reach the tasks. This installs the Bun version pinned in
# package.json under .vercel-ci-tools/, installs dependencies with it, and
# exposes it as node_modules/.bin/bun so `bun run <script>` resolves in tasks.
set -eu

BUN_VERSION=$(node -p "require('./package.json').packageManager.split('@')[1]")
TOOLS_DIR="$PWD/.vercel-ci-tools"

npm install --prefix "$TOOLS_DIR" --no-save --no-audit --no-fund "bun@$BUN_VERSION"

PATH="$TOOLS_DIR/node_modules/.bin:$PATH"
export PATH

bun --version
bun install --frozen-lockfile

ln -sf "../../.vercel-ci-tools/node_modules/bun/bin/bun.exe" node_modules/.bin/bun
ln -sf "../../.vercel-ci-tools/node_modules/bun/bin/bunx.exe" node_modules/.bin/bunx

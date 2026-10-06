#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

# Restore the merged lockfile exactly, including build and test dependencies.
npm ci --include=dev --no-audit --no-fund
npm test
npm run build

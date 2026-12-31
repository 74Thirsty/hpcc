#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
repo_dir=$(cd -- "$script_dir/.." && pwd)
cd "$repo_dir"

# HPCC is a source-distributed TypeScript application; a successful build
# means the complete canonical tree typechecks without emitting artifacts.
npm run typecheck

#!/usr/bin/env bash
set -euo pipefail

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
repo_dir=$(cd -- "$script_dir/.." && pwd)
cd "$repo_dir"

printf '%s\n' 'HPCC diagnostics'
printf 'commit: '
git rev-parse HEAD
printf 'branch: '
git branch --show-current
printf 'typecheck: '
if npm run typecheck >/dev/null 2>&1; then printf '%s\n' 'PASS'; else printf '%s\n' 'FAIL'; exit 1; fi
if [ -f state/hpcc-operational.json ]; then
  node -e "const fs=require('node:fs'); const p=JSON.parse(fs.readFileSync('state/hpcc-operational.json','utf8')); const s=p.records?.[0]?.payload?.lastHealth; console.log('health:', s?.status ?? 'UNKNOWN'); console.log('strategies:', s?.strategyCatalog?.total ?? 0);"
else
  printf '%s\n' 'health: NO_STATE_FILE'
fi

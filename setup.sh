#!/usr/bin/env bash
set -euo pipefail

if ! command -v node >/dev/null 2>&1; then
  printf '%s\n' 'Node.js 18 or newer is required. Install Node.js, then rerun this command.' >&2
  exit 1
fi

tmp_file=$(mktemp)
trap 'rm -f "$tmp_file"' EXIT
curl --fail --silent --show-error --location \
  'https://raw.githubusercontent.com/ALHarih/alharih-llm-guide/main/setup.mjs' \
  --output "$tmp_file"
node "$tmp_file"

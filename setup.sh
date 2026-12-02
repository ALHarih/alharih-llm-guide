#!/usr/bin/env bash
set -euo pipefail

BASE_URL="https://alharih.com/api/llm/v1"
CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/alharih"
ENV_FILE="$CONFIG_DIR/llm.env"

printf '%s' 'ALHarih inference API key (input hidden): '
if [[ ! -r /dev/tty ]]; then
  printf '%s\n' 'Run this command from an interactive terminal so the key can be entered securely.' >&2
  exit 1
fi
IFS= read -r -s API_KEY </dev/tty
printf '\n'
if [[ -z "$API_KEY" ]]; then
  printf '%s\n' 'No key entered; nothing changed.' >&2
  exit 1
fi

if ! command -v curl >/dev/null 2>&1; then
  printf '%s\n' 'curl is required.' >&2
  exit 1
fi

if ! curl --fail --silent --show-error --max-time 20 \
  -H "Authorization: Bearer $API_KEY" \
  "$BASE_URL/models" >/dev/null; then
  printf '%s\n' 'The key could not access the ALHarih models endpoint. Nothing changed.' >&2
  unset API_KEY
  exit 1
fi

umask 077
mkdir -p "$CONFIG_DIR"
TMP_FILE=$(mktemp "$CONFIG_DIR/llm.env.XXXXXX")
{
  printf 'export ALHARIH_API_KEY=%q\n' "$API_KEY"
  printf 'export OPENAI_API_KEY=%q\n' "$API_KEY"
  printf 'export OPENAI_BASE_URL=%q\n' "$BASE_URL"
  printf 'export ALHARIH_MODEL=%q\n' 'claude-haiku-4-5-20251001'
} > "$TMP_FILE"
chmod 600 "$TMP_FILE"
mv -f "$TMP_FILE" "$ENV_FILE"

# Make variables available to future interactive Bash and Zsh terminals.
for profile in "$HOME/.bashrc" "$HOME/.zshrc"; do
  [[ -e "$profile" ]] || touch "$profile"
  if ! grep -Fq 'alharih/llm.env' "$profile"; then
    printf '\n# ALHarih LLM API environment\n[ -r "%s" ] && source "%s"\n' "$ENV_FILE" "$ENV_FILE" >> "$profile"
  fi
done

export ALHARIH_API_KEY="$API_KEY" OPENAI_API_KEY="$API_KEY" OPENAI_BASE_URL="$BASE_URL" ALHARIH_MODEL='claude-haiku-4-5-20251001'
unset API_KEY
printf 'Validated ALHarih API access. Credentials saved with owner-only permissions at %s\n' "$ENV_FILE"
printf '%s\n' 'Open a new terminal to load the shared environment in future sessions.'
printf '%s\n' 'This prepares credentials only; use a client profile below for each app. It does not reconfigure unsupported protocols.'

#!/usr/bin/env bash
# Build the Hisseki contract and deploy it to Stellar testnet.
# Constructor arguments are passed after `--` and run exactly once.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

NETWORK="${NETWORK:-testnet}"
SOURCE="${STELLAR_ACCOUNT:-${SOURCE_ACCOUNT:-}}"
ADMIN="${ADMIN:-}"
TTL="${CHALLENGE_TTL_SECS:-1800}"

if [[ -z "$SOURCE" ]]; then
  echo "Set STELLAR_ACCOUNT (or SOURCE_ACCOUNT) to the deployer identity or secret." >&2
  exit 1
fi
if [[ -z "$ADMIN" ]]; then
  echo "Set ADMIN to the protocol admin address (G... account or C... smart account)." >&2
  exit 1
fi

if ! command -v stellar >/dev/null 2>&1; then
  echo "stellar CLI is not on PATH. Install stellar-cli 30 or newer." >&2
  exit 1
fi

stellar contract build

WASM="target/wasm32v1-none/release/hisseki.wasm"
if [[ ! -f "$WASM" ]]; then
  echo "Expected Wasm at $WASM" >&2
  exit 1
fi

stellar contract deploy \
  --wasm "$WASM" \
  --source-account "$SOURCE" \
  --network "$NETWORK" \
  -- \
  --admin "$ADMIN" \
  --challenge_ttl_secs "$TTL"

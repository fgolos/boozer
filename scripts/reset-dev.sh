#!/usr/bin/env bash
set -euo pipefail

# ──────────────────────────────────────────────
# Reset DEV database with a copy of PROD data
#
# Usage:
#   bash scripts/reset-dev.sh
#
# Requires env vars (or set them in .env.local + .env.prod):
#   PROD: PROD_SUPABASE_URL, PROD_SERVICE_ROLE_KEY
#   DEV:  DEV_SUPABASE_URL,  DEV_SERVICE_ROLE_KEY
# ──────────────────────────────────────────────

# Load env files if present
[ -f .env.prod ]  && { set -a; source .env.prod;  set +a; }
[ -f .env.local ] && { set -a; source .env.local; set +a; }

: "${PROD_SUPABASE_URL:?Set PROD_SUPABASE_URL}"
: "${PROD_SERVICE_ROLE_KEY:?Set PROD_SERVICE_ROLE_KEY}"
: "${DEV_SUPABASE_URL:?Set DEV_SUPABASE_URL}"
: "${DEV_SERVICE_ROLE_KEY:?Set DEV_SERVICE_ROLE_KEY}"

TABLES=("purchases" "items" "stores" "wishlist_entries" "profiles")

# ── 1. Clear DEV (FK order: purchases first) ──
echo "🗑️  Clearing DEV at $DEV_SUPABASE_URL ..."
for table in "${TABLES[@]}"; do
  echo -n "  $table: "
  curl -sf -X DELETE \
    "$DEV_SUPABASE_URL/rest/v1/$table?id=not.is.null" \
    -H "apikey: $DEV_SERVICE_ROLE_KEY" \
    -H "Authorization: Bearer $DEV_SERVICE_ROLE_KEY" \
    -H "Prefer: return=minimal" \
    && echo "✅" \
    || echo "❌ failed"
done

# ── 2. Copy from PROD to DEV (reverse order: stores first) ──
echo "📦 Copying PROD → DEV ..."
for (( i=${#TABLES[@]}-1; i>=0; i-- )); do
  table="${TABLES[$i]}"
  echo -n "  $table: "

  # Fetch to temp file
  tmpfile=$(mktemp)
  curl -sf \
    "$PROD_SUPABASE_URL/rest/v1/$table?select=*&limit=10000" \
    -H "apikey: $PROD_SERVICE_ROLE_KEY" \
    -H "Authorization: Bearer $PROD_SERVICE_ROLE_KEY" \
    -o "$tmpfile"

  # Skip empty tables
  if [ ! -s "$tmpfile" ] || [ "$(cat "$tmpfile")" = "[]" ]; then
    echo "empty, skipping"
    rm -f "$tmpfile"
    continue
  fi

  # Insert into DEV, reading body from file
  curl -sf -X POST \
    "$DEV_SUPABASE_URL/rest/v1/$table" \
    -H "apikey: $DEV_SERVICE_ROLE_KEY" \
    -H "Authorization: Bearer $DEV_SERVICE_ROLE_KEY" \
    -H "Content-Type: application/json" \
    -H "Prefer: return=minimal" \
    --data-binary @"$tmpfile" \
    && echo "✅" \
    || echo "❌ failed"

  rm -f "$tmpfile"
done

echo "✅ DEV database reset complete."
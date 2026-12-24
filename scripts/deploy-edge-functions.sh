#!/usr/bin/env bash
set -euo pipefail

if [ ! -f ".env" ]; then
  echo "File .env belum ditemukan. Buat .env dan isi VITE_SUPABASE_URL terlebih dahulu."
  exit 1
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

if [ -z "${VITE_SUPABASE_URL:-}" ]; then
  echo "VITE_SUPABASE_URL belum diisi di .env."
  exit 1
fi

PROJECT_REF="$(echo "$VITE_SUPABASE_URL" | sed -E 's#https?://([^.]+)\..*#\1#')"
if [ -z "$PROJECT_REF" ]; then
  echo "Gagal membaca project ref dari VITE_SUPABASE_URL."
  exit 1
fi

SUPABASE_CMD="supabase"
if ! command -v supabase >/dev/null 2>&1; then
  SUPABASE_CMD="npx supabase"
fi

echo "Men-deploy Edge Functions ke project ref: $PROJECT_REF ..."

if ! $SUPABASE_CMD functions deploy ai-generate --project-ref "$PROJECT_REF" --no-verify-jwt; then
  echo ""
  echo "Deploy ai-generate gagal (kemungkinan akun CLI Supabase berbeda atau belum login)."
  echo "Jalankan terlebih dahulu: npx supabase login"
  echo "Pastikan Anda login dengan akun Supabase pemilik project '$PROJECT_REF', lalu ulangi: pnpm run supabase:deploy"
  exit 1
fi

$SUPABASE_CMD functions deploy ai-carousel-proxy --project-ref "$PROJECT_REF" --no-verify-jwt || true
$SUPABASE_CMD functions deploy sync-project --project-ref "$PROJECT_REF" || true
$SUPABASE_CMD functions deploy upload-asset --project-ref "$PROJECT_REF" || true

echo "Selesai! Silakan klik 'Check Status' di Settings -> AI & Sync."

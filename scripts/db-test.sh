#!/usr/bin/env bash
# Migration'ları ve yetki testlerini geçici bir PostgreSQL 16 kümesinde çalıştırır.
# Gereksinim: PostgreSQL 16 sunucu araçları (initdb, pg_ctl) PATH'te veya /usr/lib/postgresql/16/bin altında.
set -euo pipefail
cd "$(dirname "$0")/.."
BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
DIR="$(mktemp -d)"
PORT="${PG_TEST_PORT:-5547}"
cleanup() { "$BIN/pg_ctl" -D "$DIR" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap cleanup EXIT
if [ "$(id -u)" = "0" ]; then
  chown -R postgres "$DIR"; RUN=(runuser -u postgres --)
else
  RUN=()
fi
"${RUN[@]}" "$BIN/initdb" -D "$DIR" -U postgres -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
"${RUN[@]}" "$BIN/pg_ctl" -D "$DIR" -o "-p $PORT -k $DIR -c listen_addresses=''" -w start >/dev/null
PSQL=(psql -v ON_ERROR_STOP=1 -q -h "$DIR" -p "$PORT" -U postgres -d postgres)
"${PSQL[@]}" -f supabase/test-support/auth_stub.sql
for f in supabase/migrations/*.sql; do "${PSQL[@]}" -f "$f"; done
for f in supabase/tests/*.sql; do
  echo "▶ $f"
  out="$("${PSQL[@]}" -f "$f" 2>&1 >/dev/null)" || { echo "$out" | grep -v "NOTICE:  ok -"; exit 1; }
  echo "  $(echo "$out" | grep -c "NOTICE:  ok -") denetim geçti"
done
echo "✔ Bütün veri tabanı testleri geçti."

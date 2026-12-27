#!/usr/bin/env bash
# Runs the push migration and its tests on a throwaway local Postgres.
#   bash sql/push/run-local.sh            -> tests before AND after the migration
# Never touches Supabase. Needs Postgres server binaries (initdb, pg_ctl).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1)}"
WORK="$(mktemp -d)"
PORT="${PORT:-54329}"
RUNAS=()
cleanup() { "${RUNAS[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT
RUNAS=()
if [ "$(id -u)" = "0" ]; then
  id pgtest >/dev/null 2>&1 || useradd -M pgtest
  chown -R pgtest "$WORK"; RUNAS=(runuser -u pgtest --)
fi
"${RUNAS[@]}" "$PGBIN/initdb" -D "$WORK/data" -U postgres -A trust >/dev/null
"${RUNAS[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK" -l "$WORK/log" start -w >/dev/null
PSQL=(psql -h "$WORK" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -f "$HERE/local-harness.sql" >/dev/null
results() { psql -h "$WORK" -p "$PORT" -U postgres -d postgres -q -f "$HERE/2026-12-20-push.test.sql" 2>&1 | grep -o 'RESULTS.*' | sed 's/ | /\n  /g'; }
echo "== before migration"; results
"${PSQL[@]}" -f "$HERE/2026-12-20-push.sql" >/dev/null
"${PSQL[@]}" -f "$HERE/2026-12-27-push-keys.sql" >/dev/null
echo "== after migration"; OUT="$(results)"; echo "$OUT"
echo "$OUT" | grep -q 'fail=0 ' || { echo "SQL CHECKS FAILED"; exit 1; }

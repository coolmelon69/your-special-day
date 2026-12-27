#!/usr/bin/env bash
# Runs the per-couple shop tests on a throwaway local Postgres, before and
# after the migration. Never touches Supabase.
#   bash sql/per-couple-shop/run-local.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}"
WORK="$(mktemp -d)"
PORT="${PORT:-54331}"
cleanup() { "${RUNAS[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" stop -m immediate >/dev/null 2>&1 || true; }
RUNAS=(env)
if [ "$(id -u)" = "0" ]; then
  id pgtest >/dev/null 2>&1 || useradd -M pgtest
  chown -R pgtest "$WORK"; RUNAS=(runuser -u pgtest --)
fi
trap cleanup EXIT
"${RUNAS[@]}" "$PGBIN/initdb" -D "$WORK/data" -U postgres -A trust >/dev/null
"${RUNAS[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK" -l "$WORK/log" start -w >/dev/null
run() { psql -h "$WORK" -p "$PORT" -U postgres -d postgres -q -X "$@"; }
results() { run -At -F ' ' -f "$HERE/per-couple-shop.test.sql" 2>&1 | grep -E '^(pass|FAIL|psql|[0-9]+ [0-9]+$)'; }
run -v ON_ERROR_STOP=1 -f "$HERE/local-harness.sql"
echo "== before the change"; results
MIGRATION="$HERE/2026-12-27-per-couple-shop.sql"
[ -f "$MIGRATION" ] || { echo "no migration yet"; exit 1; }
run -v ON_ERROR_STOP=1 -1 -f "$MIGRATION"
echo "== after the change (pass, fail)"; OUT="$(results)"; echo "$OUT"
echo "$OUT" | tail -1 | grep -q ' 0$' && ! echo "$OUT" | grep -q '^psql'

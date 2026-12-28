#!/usr/bin/env bash
# Runs the per-couple coin tests on a throwaway local Postgres, before and
# after the migration. Never touches Supabase.
#   bash sql/per-couple-coins/run-local.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SHOP="$HERE/../per-couple-shop"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}"
WORK="$(mktemp -d)"
PORT="${PORT:-54332}"
RUNAS=(env)
cleanup() { "${RUNAS[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" stop -m immediate >/dev/null 2>&1 || true; }
if [ "$(id -u)" = "0" ]; then
  id pgtest >/dev/null 2>&1 || useradd -M pgtest
  chown -R pgtest "$WORK"; RUNAS=(runuser -u pgtest --)
fi
trap cleanup EXIT
"${RUNAS[@]}" "$PGBIN/initdb" -D "$WORK/data" -U postgres -A trust >/dev/null
"${RUNAS[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK" -l "$WORK/log" start -w >/dev/null
run() { psql -h "$WORK" -p "$PORT" -U postgres -d postgres -q -X "$@"; }
results() { run -At -F ' ' -f "$HERE/per-couple-coins.test.sql" 2>&1 | grep -E '^(pass|FAIL|psql|[0-9]+ [0-9]+$)'; }
run -v ON_ERROR_STOP=1 -f "$SHOP/local-harness.sql"
run -v ON_ERROR_STOP=1 -1 -f "$SHOP/2026-12-27-per-couple-shop.sql"
run -v ON_ERROR_STOP=1 -f "$HERE/local-harness.sql"
echo "== before the change"; results
MIGRATION="$HERE/2026-12-28-per-couple-coins.sql"
[ -f "$MIGRATION" ] || { echo "no migration yet"; exit 1; }
run -v ON_ERROR_STOP=1 -1 -f "$MIGRATION"
echo "== after the change (pass, fail)"; OUT="$(results)"; echo "$OUT"
# The check that runs on the real database after go-live. The one line about
# account deletion can only pass there: that function isn't in this harness.
echo "== the after-go-live check, tried here"; run -At -c "create function delete_account_data() returns void language sql as 'select null::void'"
run -At -f "$HERE/live-check.sql"
echo "$OUT" | tail -1 | grep -q ' 0$' && ! echo "$OUT" | grep -q '^psql'

#!/usr/bin/env bash
# Runs the stop order tests, and the drop tests again, on a throwaway local Postgres, before and
# after the migration. Never touches Supabase.
#   bash sql/stop-order/run-local.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DROPS="$HERE/../server-drops"
SHOP="$HERE/../per-couple-shop"
COINS="$HERE/../per-couple-coins"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}"
WORK="$(mktemp -d)"
PORT="${PORT:-54339}"
RUNAS=(env)
cleanup() { "${RUNAS[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" stop -m immediate >/dev/null 2>&1 || true; }
if [ "$(id -u)" = "0" ]; then
  id pgtest >/dev/null 2>&1 || useradd -M pgtest
  chown -R pgtest "$WORK"; RUNAS=(runuser -u pgtest --)
fi
trap cleanup EXIT
"${RUNAS[@]}" "$PGBIN/initdb" -D "$WORK/data" -U postgres -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
"${RUNAS[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK" -l "$WORK/log" start -w >/dev/null
run() { psql -h "$WORK" -p "$PORT" -U postgres -d postgres -q -X "$@"; }
results() { run -At -F ' ' -f "$1" 2>&1 | grep -E '^(pass|FAIL|psql|[0-9]+ [0-9]+$)'; }
run -v ON_ERROR_STOP=1 -f "$SHOP/local-harness.sql"
run -v ON_ERROR_STOP=1 -1 -f "$SHOP/2026-12-27-per-couple-shop.sql"
run -v ON_ERROR_STOP=1 -f "$COINS/local-harness.sql"
run -v ON_ERROR_STOP=1 -1 -f "$COINS/2026-12-28-per-couple-coins.sql"
run -v ON_ERROR_STOP=1 -f "$DROPS/local-harness.sql"
run -v ON_ERROR_STOP=1 -1 -f "$DROPS/2026-12-28-server-drops.sql"
echo "== before the change (pass, fail)"; results "$HERE/stop-order.test.sql" || true
MIGRATION="$HERE/2026-12-28-stop-order.sql"
[ -f "$MIGRATION" ] || { echo "no migration yet"; exit 1; }
run -v ON_ERROR_STOP=1 -1 -f "$MIGRATION"
echo "== after the change (pass, fail)"; OUT="$(results "$HERE/stop-order.test.sql")"; echo "$OUT"
echo "== the drop tests, with the change in"; DROPPED="$(results "$DROPS/server-drops.test.sql")"; echo "$DROPPED" | grep -v '^pass' || true
echo "== the drop change's own live check"; run -At -f "$DROPS/live-check.sql"
for r in "$OUT" "$DROPPED"; do echo "$r" | tail -1 | grep -q ' 0$' && ! echo "$r" | grep -q '^psql'; done

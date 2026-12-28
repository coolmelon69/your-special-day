#!/usr/bin/env bash
# Runs the stamp and coupon tests on a throwaway local Postgres, before and
# after the change. Never touches Supabase.
#   bash sql/server-stamps/run-local.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SQL="$HERE/.."
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}"
WORK="$(mktemp -d)"
PORT="${PORT:-54335}"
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
results() { run -At -F ' ' -f "$HERE/$1" 2>&1 | grep -E '^(pass|FAIL|psql|[0-9]+ [0-9]+$)'; }
for f in per-couple-shop/local-harness per-couple-shop/2026-12-27-per-couple-shop per-couple-coins/local-harness \
         per-couple-coins/2026-12-28-per-couple-coins server-drops/local-harness server-drops/2026-12-28-server-drops \
         server-stamps/local-harness 2026-12-19-coupon-redeem; do
  run -v ON_ERROR_STOP=1 -1 -f "$SQL/$f.sql"
done
echo "== before the change (last line: pass, fail)"; results server-stamps.test.sql || true
FIRST="$HERE/2026-12-28-1-server-stamps.sql"
SECOND="$HERE/2026-12-28-2-close-direct-writes.sql"
[ -f "$FIRST" ] && [ -f "$SECOND" ] || { echo "no migration yet"; exit 1; }
run -v ON_ERROR_STOP=1 -1 -f "$FIRST"
echo "== between the two steps: the site that is live today still works"; MID="$(results between-steps.test.sql)"; echo "$MID"
run -v ON_ERROR_STOP=1 -1 -f "$SECOND"
echo "== after the change (last line: pass, fail)"; OUT="$(results server-stamps.test.sql)"; echo "$OUT"
echo "== the after-go-live check, tried here"; run -At -f "$HERE/live-check.sql"
for o in "$MID" "$OUT"; do echo "$o" | tail -1 | grep -q ' 0$' && ! echo "$o" | grep -q '^psql'; done

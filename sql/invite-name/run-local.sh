#!/usr/bin/env bash
# Runs the invite-name tests on a throwaway local Postgres, before and after the
# change. Never touches Supabase.
#   bash sql/invite-name/run-local.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SQL="$HERE/.."
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}"
WORK="$(mktemp -d)"
PORT="${PORT:-54338}"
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
results() { run -At -F ' ' -f "$HERE/invite-name.test.sql" 2>&1 | grep -E '^(pass|FAIL|psql|[0-9]+ [0-9]+$)' | grep -v NOTICE; }
for f in per-couple-shop/local-harness per-couple-shop/2026-12-27-per-couple-shop per-couple-coins/local-harness \
         per-couple-coins/2026-12-28-per-couple-coins server-drops/local-harness server-drops/2026-12-28-server-drops \
         server-stamps/local-harness 2026-12-19-coupon-redeem server-stamps/2026-12-28-1-server-stamps \
         server-stamps/2026-12-28-2-close-direct-writes plan-before-linking/local-harness 2026-12-19-date-plans \
         plan-before-linking/live-pairing plan-before-linking/2026-12-28-plan-before-linking; do
  run -v ON_ERROR_STOP=1 -1 -f "$SQL/$f.sql" 2>&1 | grep -v NOTICE || true
done
echo "== before the change (last line: pass, fail)"; results || true
CHANGE="$HERE/2027-01-02-invite-name.sql"
if [ ! -f "$CHANGE" ]; then echo "no migration yet"; exit 1; fi
run -v ON_ERROR_STOP=1 -1 -f "$CHANGE" 2>&1 | grep -v NOTICE || true
# Running it a second time is harmless.
run -v ON_ERROR_STOP=1 -1 -f "$CHANGE" 2>&1 | grep -v NOTICE || true
echo "== after the change (last line: pass, fail)"; OUT="$(results)"; echo "$OUT"
echo "$OUT" | tail -1 | grep -q ' 0$' && ! echo "$OUT" | grep -q '^psql'

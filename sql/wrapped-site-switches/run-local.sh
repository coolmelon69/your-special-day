#!/usr/bin/env bash
# Runs the Wrapped site-switch tests on a throwaway local Postgres.
# Never touches Supabase.
#   bash sql/wrapped-site-switches/run-local.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}"
WORK="$(mktemp -d)"
PORT="${PORT:-54347}"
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
results() { run -At -F ' ' -f "$HERE/wrapped-site-switches.test.sql" 2>&1 | grep -E '^(pass|FAIL|psql|[0-9]+ [0-9]+$)'; }
run -v ON_ERROR_STOP=1 -f "$HERE/../per-couple-shop/local-harness.sql"
run -v ON_ERROR_STOP=1 -f "$HERE/../per-couple-settings/local-harness.sql"
run -v ON_ERROR_STOP=1 -1 -f "$HERE/../per-couple-settings/2026-12-28-1-per-couple-settings.sql"
run -v ON_ERROR_STOP=1 -1 -f "$HERE/../per-couple-settings/2026-12-28-2-site-owner-lock-only.sql"
run -v ON_ERROR_STOP=1 -1 -f "$HERE/../crystal-ball-switch/2026-12-28-crystal-ball-switch.sql"
echo "== before the change (last line: pass, fail)"; results
CHANGE="$HERE/2026-12-29-wrapped-site-switches.sql"
run -v ON_ERROR_STOP=1 -1 -f "$CHANGE"
run -v ON_ERROR_STOP=1 -1 -f "$CHANGE"
echo "== after the change (last line: pass, fail)"; OUT="$(results)"; echo "$OUT"
echo "$OUT" | tail -1 | grep -q ' 0$' && ! echo "$OUT" | grep -qE 'psql:|ERROR|FAIL'

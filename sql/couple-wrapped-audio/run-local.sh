#!/usr/bin/env bash
# Runs the couple Wrapped audio migration and its tests on a throwaway local
# Postgres. Never touches Supabase.
#   bash sql/couple-wrapped-audio/run-local.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1)}"
WORK="$(mktemp -d)"; PORT="${PORT:-54341}"
cleanup() { "${RUNAS[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$WORK"; }
RUNAS=(env)
if [ "$(id -u)" = "0" ]; then
  id pgtest >/dev/null 2>&1 || useradd -M pgtest
  chown -R pgtest "$WORK"; RUNAS=(runuser -u pgtest --)
fi
trap cleanup EXIT
cd "$WORK"
"${RUNAS[@]}" "$PGBIN/initdb" -D "$WORK/data" -U postgres -A trust >/dev/null
"${RUNAS[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK" -l "$WORK/log" start -w >/dev/null
PSQL=(psql -h "$WORK" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -t -A)
"${PSQL[@]}" -f "$HERE/local-harness.sql"
echo "== before the migration"; "${PSQL[@]}" -f "$HERE/2026-12-28-couple-wrapped-audio.test.sql" | grep RESULTS || true
"${PSQL[@]}" -f "$HERE/2026-12-28-couple-wrapped-audio.sql"
"${PSQL[@]}" -f "$HERE/2026-12-28-couple-wrapped-audio.sql"
echo "== after the migration"; OUT="$("${PSQL[@]}" -f "$HERE/2026-12-28-couple-wrapped-audio.test.sql" | grep -v '^$')"; echo "$OUT"
echo "$OUT" | grep -q 'fail=0' || { echo "SQL CHECKS FAILED"; exit 1; }
echo "== before the flat-path follow-up"; "${PSQL[@]}" -f "$HERE/2026-12-28-couple-wrapped-audio-flat-path.test.sql" | grep RESULTS || true
"${PSQL[@]}" -f "$HERE/2026-12-28-couple-wrapped-audio-flat-path.sql"
"${PSQL[@]}" -f "$HERE/2026-12-28-couple-wrapped-audio-flat-path.sql"
echo "== after the flat-path follow-up"; OUT="$("${PSQL[@]}" -f "$HERE/2026-12-28-couple-wrapped-audio-flat-path.test.sql" | grep -v '^$')"; echo "$OUT"
echo "$OUT" | grep -q 'fail=0' || { echo "SQL CHECKS FAILED"; exit 1; }

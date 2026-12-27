#!/usr/bin/env bash
# Runs the account deletion SQL and its tests on a throwaway local Postgres.
#   bash sql/2026-12-27-account-deletion.run-local.sh
# Never touches Supabase. Needs the Postgres server programs (initdb, pg_ctl).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
NAME=2026-12-27-account-deletion
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1)}"
WORK="$(mktemp -d)"
PORT="${PORT:-54331}"
RUNAS=()
if [ "$(id -u)" = "0" ]; then
  id pgtest >/dev/null 2>&1 || useradd -M pgtest
  chown -R pgtest "$WORK"; RUNAS=(runuser -u pgtest --)
fi
trap '"${RUNAS[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" stop -m immediate >/dev/null 2>&1 || true' EXIT
"${RUNAS[@]}" "$PGBIN/initdb" -D "$WORK/data" -U postgres -A trust >/dev/null
"${RUNAS[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK" -l "$WORK/log" start -w >/dev/null
PSQL=(psql -h "$WORK" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -f "$HERE/$NAME.harness.sql" >/dev/null
[ -f "$HERE/$NAME.sql" ] && "${PSQL[@]}" -f "$HERE/$NAME.sql" >/dev/null || echo "(no $NAME.sql yet: testing without it)"
OUT="$("${PSQL[@]}" -f "$HERE/$NAME.test.sql" 2>&1)"; echo "$OUT"
echo "$OUT" | grep -q ' fail=0$'

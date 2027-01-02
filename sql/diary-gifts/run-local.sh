#!/usr/bin/env bash
# Runs the diary gift tests on a throwaway local Postgres, before and after the
# change. Never touches Supabase.
#   bash sql/diary-gifts/run-local.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SQL="$HERE/.."
CHANGE="$HERE/2027-01-02-diary-gifts.sql"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}"
WORK="$(mktemp -d)"
PORT="${PORT:-54341}"
RUNAS=(env)
if [ "$(id -u)" = "0" ]; then
  id pgtest >/dev/null 2>&1 || useradd -M pgtest
  chown -R pgtest "$WORK"; RUNAS=(runuser -u pgtest --)
fi
trap '"${RUNAS[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" stop -m immediate >/dev/null 2>&1 || true' EXIT
"${RUNAS[@]}" "$PGBIN/initdb" -D "$WORK/data" -U postgres -A trust >/dev/null
"${RUNAS[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK" -l "$WORK/log" start -w >/dev/null
run() { psql -h "$WORK" -p "$PORT" -U postgres -d "$1" -q -X "${@:2}"; }
build() { # a fresh database, as it is live today
  run postgres -c "create database $1" ; run "$1" -v ON_ERROR_STOP=1 -f "$SQL/2026-12-27-account-deletion.harness.sql" >/dev/null 2>"$WORK/err" || {
    # The roles are shared by every database, so the second one skips them.
    grep -v '^create role' "$SQL/2026-12-27-account-deletion.harness.sql" >"$WORK/h.sql"
    run postgres -c "drop database $1" ; run postgres -c "create database $1"; run "$1" -v ON_ERROR_STOP=1 -f - <"$WORK/h.sql" >/dev/null; }
  run "$1" -v ON_ERROR_STOP=1 -f "$SQL/2026-12-27-account-deletion.sql" >/dev/null 2>&1
  run "$1" -v ON_ERROR_STOP=1 -f "$HERE/local-harness.sql" >/dev/null
  run "$1" -v ON_ERROR_STOP=1 -1 -f "$SQL/diary-on-linking/2026-12-30-diary-on-linking.sql" >/dev/null
}
results() { run "$1" -At -F ' ' -f "$HERE/diary-gifts.test.sql" 2>&1 | grep -E '^(pass|FAIL|psql|[0-9]+ [0-9]+$)'; }
build before
echo "== before the change (last line: pass, fail)"; results before || true
[ -f "$CHANGE" ] || { echo "no migration yet"; exit 1; }
build after
run after -v ON_ERROR_STOP=1 -1 -f "$CHANGE"
echo "== after the change (last line: pass, fail)"; OUT="$(results after)"; echo "$OUT"
# The same send twice at the same moment, and two different ones with coins for one.
build races; run races -v ON_ERROR_STOP=1 -1 -f "$CHANGE"
run races -c "update profiles set coins = 10, page_paid_on = '2100-01-01'"
A=aaaaaaaa-0000-4000-8000-aaaaaaaaaaaa
send() { run races -At -c "begin; select set_config('request.jwt.claims', '{\"sub\":\"$A\"}', true); set local role authenticated; select send_gift_page('77777777-0000-4000-8000-00000000000$1', current_date, null, 'x', null, null, 'rose', 8) ->> 'status'; select pg_sleep(0.7); commit" 2>&1 | grep -E '^(sent|short|ERROR)' || true; }
check() { if [ "$2" = "$3" ]; then echo "pass $1"; else echo "FAIL $1 -> got $2, want $3"; fi; }
send 1 >"$WORK/x" & send 1 >"$WORK/y" & wait
RACE="$(check 'the same send twice at once pays once' "$(cat "$WORK/x" "$WORK/y" | sort | xargs) $(run races -At -c "select coins || ' ' || (select count(*) from diary_gifts) from profiles where user_id = '$A'")" 'sent sent 2 1')"
run races -c "update profiles set coins = 10 where user_id = '$A'"
send 2 >"$WORK/x" & send 3 >"$WORK/y" & wait
RACE="$RACE
$(check 'two sends at once with coins for one: one goes' "$(cat "$WORK/x" "$WORK/y" | sort | xargs) $(run races -At -c "select coins || ' ' || (select count(*) from diary_gifts) from profiles where user_id = '$A'")" 'sent short 2 2')"
echo "$RACE"
echo "$OUT" | tail -1 | grep -q ' 0$' && ! echo "$OUT" | grep -q '^psql' && ! echo "$RACE" | grep -q FAIL

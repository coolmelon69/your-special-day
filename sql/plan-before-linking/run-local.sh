#!/usr/bin/env bash
# Runs the plan-before-linking tests on a throwaway local Postgres, before and
# after the change. Never touches Supabase.
#   bash sql/plan-before-linking/run-local.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SQL="$HERE/.."
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}"
WORK="$(mktemp -d)"
PORT="${PORT:-54336}"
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
results() { run -At -F ' ' -f "$HERE/plan-before-linking.test.sql" 2>&1 | grep -E '^(pass|FAIL|psql|[0-9]+ [0-9]+$)' | grep -v NOTICE; }
# Two people type in each other's codes at the same moment.
both_at_once() {
  run -c "delete from couples where partner_id is null; insert into couples (owner_id, invite_code, code_expires_at) values
    ('cccccccc-0000-0000-0000-000000000000', 'CODECC', now() + interval '1 day'), ('dddddddd-0000-0000-0000-000000000000', 'CODEDD', now() + interval '1 day')"
  as() { run -At -c "begin; select set_config('request.jwt.claims', '{\"sub\":\"$1\"}', true); set local role authenticated; select redeem_invite('$2'); select pg_sleep(1); commit" 2>&1 | grep -v -E 'NOTICE|^\{|^$' || true; }
  as cccccccc-0000-0000-0000-000000000000 CODEDD >"$WORK/c" & as dddddddd-0000-0000-0000-000000000000 CODECC >"$WORK/d" & wait
  local linked; linked="$(cat "$WORK/c" "$WORK/d" | grep -c '^linked$' || true)"
  local pairs; pairs="$(run -At -c "select count(*) from couples where partner_id is not null and invite_code like 'CODE%'")"
  local same; same="$(run -At -c "select count(distinct couple_id) || ' ' || count(couple_id) from profiles where user_id::text ~ '^(cccc|dddd)'")"
  if [ "$linked $pairs $same" = "1 1 1 2" ]; then echo "pass typing in each other's codes at once makes one couple"
  else echo "FAIL typing in each other's codes at once makes one couple -> linked $linked, couples $pairs, in $same"; fi
}
for f in per-couple-shop/local-harness per-couple-shop/2026-12-27-per-couple-shop per-couple-coins/local-harness \
         per-couple-coins/2026-12-28-per-couple-coins server-drops/local-harness server-drops/2026-12-28-server-drops \
         server-stamps/local-harness 2026-12-19-coupon-redeem server-stamps/2026-12-28-1-server-stamps \
         server-stamps/2026-12-28-2-close-direct-writes plan-before-linking/local-harness 2026-12-19-date-plans \
         plan-before-linking/live-pairing; do
  run -v ON_ERROR_STOP=1 -1 -f "$SQL/$f.sql" 2>&1 | grep -v NOTICE || true
done
# couple_wrapped_copy's own rules, from the file that made it.
sed -n '/^alter table public.couple_wrapped_copy enable/,/^commit;/p' "$SQL/2026-12-19-per-couple-wrapped-text.sql" | sed '/^commit;/d;/touch_updated_at/d' >"$WORK/wrapped.sql"
run -v ON_ERROR_STOP=1 -1 -f - <"$WORK/wrapped.sql" 2>&1 | grep -v NOTICE || true
echo "== before the change (last line: pass, fail)"; results || true
CHANGE="$HERE/2026-12-28-plan-before-linking.sql"
if [ ! -f "$CHANGE" ]; then both_at_once; echo "no migration yet"; exit 1; fi
run -v ON_ERROR_STOP=1 -1 -f "$CHANGE" 2>&1 | grep -v NOTICE || true
echo "== after the change (last line: pass, fail)"; OUT="$(results)"; echo "$OUT"
if [ -f "$HERE/live-check.sql" ]; then echo "== the after-go-live check, tried here"; run -At -f "$HERE/live-check.sql" 2>&1 | grep -v NOTICE; fi
PAIR="$(both_at_once)"; echo "$PAIR"
echo "$OUT" | tail -1 | grep -q ' 0$' && ! echo "$OUT" | grep -q '^psql' && ! echo "$PAIR" | grep -q FAIL

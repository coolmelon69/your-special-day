#!/usr/bin/env bash
# Runs the per-couple settings tests on a throwaway local Postgres, before and
# after the change. Never touches Supabase.
#   bash sql/per-couple-settings/run-local.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}"
WORK="$(mktemp -d)"
PORT="${PORT:-54333}"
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
results() { run -At -F ' ' -f "$HERE/per-couple-settings.test.sql" 2>&1 | grep -E '^(pass|FAIL|psql|[0-9]+ [0-9]+$)'; }
run -v ON_ERROR_STOP=1 -f "$HERE/../per-couple-shop/local-harness.sql"
run -v ON_ERROR_STOP=1 -f "$HERE/local-harness.sql"
echo "== before the change (last line: pass, fail)"; results
FIRST="$HERE/2026-12-28-1-per-couple-settings.sql"
SECOND="$HERE/2026-12-28-2-site-owner-lock-only.sql"
[ -f "$FIRST" ] && [ -f "$SECOND" ] || { echo "no migration yet"; exit 1; }
run -v ON_ERROR_STOP=1 -1 -f "$FIRST"
# Between the two, the site that is live now still has to work.
echo "== step 1 alone: today's site can still save its settings"
run -At -c "begin; set local request.jwt.claims = '{\"sub\":\"aaaaaaaa-0000-0000-0000-000000000000\",\"app_metadata\":{\"site_role\":\"owner\"}}'; set local role authenticated; update global_admin_settings set disabled_default_coupons = '{1}', trainer_card_enabled = false, site_lock_enabled = true returning 'pass'; rollback;"
run -v ON_ERROR_STOP=1 -1 -f "$SECOND"
echo "== after the change (last line: pass, fail)"; OUT="$(results)"; echo "$OUT"
echo "== the after-go-live check, tried here"
run -At -c "create function delete_account_data() returns void language sql as 'select null::void -- update couple_settings set owner_id = v_partner'"
run -At -f "$HERE/live-check.sql"
echo "$OUT" | tail -1 | grep -q ' 0$' && ! echo "$OUT" | grep -q '^psql'

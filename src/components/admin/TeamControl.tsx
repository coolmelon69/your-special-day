import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import PokeSprite from "@/components/PokeSprite";
import { Loading, SettingRow } from "@/components/admin/kit/Parts";
import { plainBtn, sheetCls } from "@/components/admin/kit/styles";
import { loadCoupleTeams, setTeam, type CoupleTeam } from "@/utils/couples";
import { TEAMS, teamFor } from "@/utils/trainerCard";
import { cn } from "@/lib/utils";

/**
 * The only place a team can be changed after onboarding.
 *
 * Teams are picked once, on the last step of the wizard, and then left alone —
 * a card whose colour can be swapped from the card itself stops feeling like an
 * allegiance. This panel is the deliberate exception: the pair owner can fix a
 * mis-tap, on their own card or their partner's.
 *
 * A solo account sees one row. `couple_teams()` narrows to the caller when they
 * own no pair, so there is no separate solo path to keep in step here.
 */
const TeamControl = () => {
  // Three states, not two: undefined is still loading, null is a load that
  // failed. Collapsing the failure into an empty array is what made a missing
  // RPC read as "no trainer card yet" — the one message guaranteed to be wrong,
  // since a trainer looking at this panel always has a card.
  const [rows, setRows] = useState<CoupleTeam[] | null | undefined>(undefined);
  const [savingFor, setSavingFor] = useState<string | null>(null);

  const load = useCallback(() => {
    setRows(undefined);
    return loadCoupleTeams().then(setRows);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handlePick = async (target: CoupleTeam, teamId: string) => {
    if (target.teamId === teamId || savingFor) return;
    const previous = target.teamId;

    setSavingFor(target.userId);
    // Optimistic: the chips are the only feedback, so waiting on the round-trip
    // reads as a dead tap. Reverted below if the write is refused.
    setRows((current) =>
      (current ?? []).map((row) => (row.userId === target.userId ? { ...row, teamId } : row))
    );

    const ok = await setTeam(teamId, target.userId);
    if (!ok) {
      setRows((current) =>
        (current ?? []).map((row) => (row.userId === target.userId ? { ...row, teamId: previous } : row))
      );
      toast.error(
        target.isSelf
          ? "Couldn't change your team. Check your connection and try again."
          : "Couldn't change your partner's team. Only the trainer who created the invite can do that."
      );
    }
    setSavingFor(null);
  };

  if (rows === undefined) return <div className={sheetCls}><Loading>Loading teams…</Loading></div>;
  if (rows === null) {
    return (
      <div className={sheetCls}>
        <SettingRow title="Couldn't load teams" note="The database is missing the team functions. Run sql/2026-08-09-set-team.sql, then try again.">
          <button type="button" onClick={load} className={cn(plainBtn, "shrink-0")}>
            <RefreshCw aria-hidden />
            Try again
          </button>
        </SettingRow>
      </div>
    );
  }
  if (rows.length === 0) {
    return (
      <div className={cn(sheetCls, "p-4 text-[15px] text-muted-foreground")}>
        No trainer card yet. Finish the setup and the team will show up here.
      </div>
    );
  }

  return (
    <div className={sheetCls}>
      {rows.map((row) => {
        const current = teamFor(row.teamId);
        return (
          <div key={row.userId} className="p-4">
            <p className="flex items-center gap-2 font-medium text-foreground">
              {row.displayName}
              {row.isSelf && <span className="text-sm font-normal text-muted-foreground">You</span>}
              {savingFor === row.userId && <Loader2 className="ml-auto h-4 w-4 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden />}
            </p>
            <div className="mt-2.5 grid grid-cols-3 gap-2" role="group" aria-label={`Team for ${row.displayName}`}>
              {TEAMS.map((t) => {
                const active = t.id === current.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handlePick(row, t.id)}
                    disabled={savingFor !== null}
                    aria-pressed={active}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-[11px] border p-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60",
                      active ? "border-transparent" : "border-border text-muted-foreground hover:border-foreground/40",
                    )}
                    style={active ? { background: t.tint, color: t.ink, boxShadow: `inset 0 0 0 1.5px ${t.accent}` } : undefined}
                  >
                    <PokeSprite dex={t.dex} fallback="✨" className="h-9 w-9" />
                    <span className="flex items-center gap-1">
                      {active && <Check className="h-3.5 w-3.5" aria-hidden />}
                      {t.name.replace("Team ", "")}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default TeamControl;

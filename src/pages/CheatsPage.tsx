import { useCallback, useEffect, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Coins, User, Users } from "lucide-react";
import { Eyebrow, DisplayHeading } from "@/components/editorial";
import { useAdventure } from "@/contexts/AdventureContext";
import { isPairOwner } from "@/utils/couples";
import {
  CHEAT_MAX_PER_GRANT,
  CHEAT_NOTE_MAX,
  CHEAT_PRESETS,
  OWNER_ONLY_MESSAGE,
  addCheatCoins,
  cheatTargetsFor,
  loadCheatBalances,
  loadRecentCheatGrants,
  validateCheatAmount,
  type CheatBalance,
  type CheatGrant,
  type CheatTarget,
} from "@/utils/coinCheat";

/**
 * /cheats — the setter's coin top-up. No admin password: `grant_coins` and
 * `couple_coin_balances` refuse anyone who isn't the pair owner, so the page
 * only has to show the partner a plain "no".
 */
const CheatsPage = () => {
  const { refreshProfile } = useAdventure();
  const [status, setStatus] = useState<"loading" | "denied" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const [balances, setBalances] = useState<CheatBalance[]>([]);
  const [grants, setGrants] = useState<CheatGrant[]>([]);
  const [target, setTarget] = useState<CheatTarget>("me");
  const [amountText, setAmountText] = useState("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const me = balances.find((b) => b.isSelf);
  const partner = balances.find((b) => !b.isSelf);
  const targets = cheatTargetsFor({ isOwner: status === "ready", hasPartner: !!partner });

  const reload = useCallback(async () => {
    const result = await loadCheatBalances();
    if ("message" in result) {
      setLoadError(result.message);
      setStatus(result.message === OWNER_ONLY_MESSAGE ? "denied" : "error");
      return;
    }
    setBalances(result.data);
    setStatus("ready");
    setGrants(await loadRecentCheatGrants(10));
  }, []);

  useEffect(() => {
    let cancelled = false;
    isPairOwner()
      .then((owner) => {
        if (cancelled) return;
        if (!owner) setStatus("denied");
        else void reload();
      })
      .catch(() => !cancelled && setStatus("denied"));
    return () => {
      cancelled = true;
    };
  }, [reload]);

  useEffect(() => {
    if (!partner && target === "partner") setTarget("me");
  }, [partner, target]);

  const ask = () => {
    setMessage(null);
    const check = validateCheatAmount(amountText);
    if ("message" in check) {
      setMessage({ tone: "error", text: check.message });
      return;
    }
    setPending(check.amount);
  };

  const confirm = async () => {
    if (pending === null) return;
    setBusy(true);
    const who = target === "partner" ? partner?.userId ?? null : null;
    const result = await addCheatCoins(pending, who, note);
    setBusy(false);
    setPending(null);
    if ("message" in result) {
      setMessage({ tone: "error", text: result.message });
      return;
    }
    const name = target === "partner" ? partner?.displayName ?? "your partner" : "you";
    setMessage({ tone: "ok", text: `Added ${pending} coins for ${name}.` });
    setAmountText("");
    setNote("");
    await reload();
    await refreshProfile();
  };

  const nameFor = (userId: string) =>
    balances.find((b) => b.userId === userId)?.isSelf ? "You" : balances.find((b) => b.userId === userId)?.displayName ?? "Partner";

  const toggleClass = (active: boolean) =>
    `inline-flex items-center gap-2 px-3 py-2 text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
      active ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted"
    }`;

  return (
    <div className="container max-w-xl px-6 pb-16 pt-28 md:pt-32">
      <Helmet>
        <title>Cheats · Your Special Day</title>
      </Helmet>
      <Eyebrow>Setter only</Eyebrow>
      <DisplayHeading className="mt-3">Cheats</DisplayHeading>

      {status === "loading" && <p className="mt-8 text-sm text-muted-foreground">Loading…</p>}

      {status === "denied" && <p className="mt-8 text-base text-foreground">{OWNER_ONLY_MESSAGE}</p>}

      {status === "error" && <p className="mt-8 text-base text-destructive">{loadError}</p>}

      {status === "ready" && (
        <div className="mt-8 space-y-6">
          <div className="grid grid-cols-2 gap-3">
            {[me, partner].filter(Boolean).map((b) => (
              <div key={b!.userId} className="rounded-xl border border-border p-4">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">{b!.isSelf ? "You" : b!.displayName}</p>
                <p className="mt-1 inline-flex items-center gap-2 font-serif text-3xl font-bold text-foreground">
                  <Coins className="h-5 w-5 text-rose" aria-hidden />
                  <span>{b!.coins}</span>
                </p>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <div className="inline-flex overflow-hidden rounded-[10px] border border-border" role="group" aria-label="Add coins to">
              <button type="button" className={toggleClass(target === "me")} onClick={() => setTarget("me")}>
                <User className="h-4 w-4" aria-hidden />
                Me
              </button>
              <button
                type="button"
                className={`${toggleClass(target === "partner")} border-l border-border`}
                onClick={() => setTarget("partner")}
                disabled={!targets.includes("partner")}
              >
                <Users className="h-4 w-4" aria-hidden />
                Partner
              </button>
            </div>
            {!partner && <p className="text-xs text-muted-foreground">Link your partner first to top them up.</p>}
          </div>

          <div className="flex flex-wrap gap-2">
            {CHEAT_PRESETS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => {
                  setAmountText(String(n));
                  setPending(null);
                  setMessage(null);
                }}
                className={`tap-44 rounded-[10px] border px-4 py-2 text-sm font-medium transition-colors ${
                  amountText === String(n) ? "border-primary bg-primary/10 text-primary" : "border-border text-foreground hover:bg-muted"
                }`}
              >
                +{n}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            <label className="block text-sm font-medium text-foreground">
              Coin amount
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={CHEAT_MAX_PER_GRANT}
                value={amountText}
                onChange={(e) => {
                  setAmountText(e.target.value);
                  setPending(null);
                }}
                placeholder={`1 to ${CHEAT_MAX_PER_GRANT}`}
                className="mt-1 block w-full rounded-[10px] border border-border bg-background px-3 py-2 text-base"
              />
            </label>
            <label className="block text-sm font-medium text-foreground">
              Note (optional)
              <input
                type="text"
                maxLength={CHEAT_NOTE_MAX}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="mt-1 block w-full rounded-[10px] border border-border bg-background px-3 py-2 text-base"
              />
            </label>
          </div>

          {pending === null ? (
            <button
              type="button"
              onClick={ask}
              disabled={busy}
              className="tap-44 inline-flex items-center gap-2 rounded-[10px] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              <Coins className="h-4 w-4" aria-hidden />
              Add coins
            </button>
          ) : (
            <div className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
              <p className="text-sm text-foreground">
                Add {pending} coins to {target === "partner" ? partner?.displayName ?? "your partner" : "your own balance"}?
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={confirm}
                  disabled={busy}
                  className="tap-44 rounded-[10px] bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
                >
                  {busy ? "Adding…" : `Yes, add ${pending}`}
                </button>
                <button
                  type="button"
                  onClick={() => setPending(null)}
                  disabled={busy}
                  className="tap-44 rounded-[10px] border border-border px-4 py-2 text-sm font-medium text-foreground"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {message && (
            <p role="status" className={`text-sm ${message.tone === "error" ? "text-destructive" : "text-foreground"}`}>
              {message.text}
            </p>
          )}

          {grants.length > 0 && (
            <div className="space-y-2 border-t border-border pt-6">
              <p className="text-sm font-medium text-foreground">Recent top-ups</p>
              <ul className="space-y-1">
                {grants.map((g) => (
                  <li key={g.id} className="text-sm text-muted-foreground">
                    +{g.amount} to {nameFor(g.targetId)}
                    {g.note ? ` · ${g.note}` : ""}
                    {" · "}
                    {new Date(g.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default CheatsPage;

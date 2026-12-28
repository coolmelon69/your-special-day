import { useEffect, useState } from "react";
import { Coins } from "lucide-react";
import { toast } from "sonner";
import PartnerLink from "@/components/admin/PartnerLink";
import TeamControl from "@/components/admin/TeamControl";
import { useAdminTools } from "@/components/admin/kit/AdminProvider";
import { ChoiceRow, GroupLabel, SectionHead, SettingRow } from "@/components/admin/kit/Parts";
import { numCls, plainBtn, primaryBtn, sheetCls } from "@/components/admin/kit/styles";
import { useAdventure } from "@/contexts/AdventureContext";
import { cn } from "@/lib/utils";
import { activeCheckpointKey, getActivePlanId } from "@/utils/activePlan";
import { grantCoins as grantCoinsToTarget, loadCouple } from "@/utils/couples";
import { clearPhotosHere } from "@/utils/offlineSync";
import { deviceStore } from "@/utils/guestProgress";
import { forgetLastStops } from "@/utils/lastStops";
import { resetAllStamps, resetCoupons } from "@/utils/supabaseSync";

const ACHIEVEMENT_STORAGE_KEY = "coupon-achievements";
const STORAGE_KEY = "birthday-adventure-progress";
const MAX_GRANT = 500;

/** Admin, Partner and coins: the link, the teams, a coin gift, and starting over. */
const PartnerSettings = () => {
  const { itineraryState, refreshPhotos, profile, user } = useAdventure();
  const { ask } = useAdminTools();
  const [coinAmount, setCoinAmount] = useState("50");
  const [granting, setGranting] = useState(false);
  const [grantTarget, setGrantTarget] = useState<"me" | "partner">("me");
  const [hasPartner, setHasPartner] = useState(false);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadCouple().then((couple) => {
      if (!cancelled) setHasPartner(Boolean(couple?.partnerId));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleGrantCoins = async () => {
    const amount = Number(coinAmount);
    if (!Number.isInteger(amount) || amount < 1 || amount > MAX_GRANT) {
      toast.error(`Pick a whole number of coins, from 1 to ${MAX_GRANT}.`);
      return;
    }
    const who = grantTarget === "me" ? "yourself" : "your partner";
    if (!(await ask({ title: `Give ${amount} coins to ${who}?`, body: "You can't take them back from here.", yes: "Give coins" }))) return;

    setGranting(true);
    try {
      const granted = await grantCoinsToTarget(amount, grantTarget);
      if (granted.ok === false) toast.error(granted.message);
      else toast.success(`Gave ${amount} coins to ${who}`);
    } catch (error) {
      console.error("Error granting coins:", error);
      toast.error("Couldn't give the coins. Please try again.");
    } finally {
      setGranting(false);
    }
  };

  const handleResetAllProgress = async () => {
    const yes = await ask({
      title: "Reset all progress?",
      body: "This clears stamps and used coupons for both of you, and the photos saved on this device. It can't be undone.",
      yes: "Reset",
      danger: true,
      typeToConfirm: "RESET",
    });
    if (!yes) return;
    setResetting(true);
    try {
      // The couple's stamps, in the database. The first stop is up next again.
      const first = itineraryState[0];
      const stampsReset = await resetAllStamps(getActivePlanId(), first && activeCheckpointKey(first));
      const couponsReset = await resetCoupons(null, true);
      if (!stampsReset || !couponsReset) throw new Error("The database didn't take the reset");

      // This phone's copies
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(ACHIEVEMENT_STORAGE_KEY);

      // Clear photos
      try {
        await clearPhotosHere(user?.id ?? null);
        await refreshPhotos();
      } catch (error) {
        console.error("Error clearing photos:", error);
        // Non-blocking
      }

      forgetLastStops(deviceStore());
      // Reload the page to refresh all state
      window.location.reload();
    } catch (error) {
      console.error("Error resetting progress:", error);
      toast.error("Couldn't reset everything. Please try again.");
      setResetting(false);
    }
  };

  return (
    <div>
      <SectionHead title="Partner and coins" />

      <GroupLabel>Partner</GroupLabel>
      <PartnerLink />

      <GroupLabel>Teams</GroupLabel>
      <TeamControl />

      <GroupLabel note={`Up to ${MAX_GRANT} at a time`}>Give coins</GroupLabel>
      <div className={cn(sheetCls, "divide-y-0 p-4")}>
        <ChoiceRow<"me" | "partner">
          label="Who gets the coins"
          value={grantTarget}
          options={[
            { id: "me", label: "You" },
            { id: "partner", label: "Your partner", disabled: !hasPartner },
          ]}
          onPick={setGrantTarget}
        />
        {!hasPartner && <p className="mt-2 text-sm text-muted-foreground">Link your partner first to give them coins.</p>}
        <form
          className="mt-3 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void handleGrantCoins();
          }}
        >
          <input
            type="number"
            min={1}
            max={MAX_GRANT}
            inputMode="numeric"
            className={cn(numCls, "w-24")}
            value={coinAmount}
            onChange={(e) => setCoinAmount(e.target.value)}
            aria-label="How many coins"
          />
          <button type="submit" className={cn(primaryBtn, "flex-1 sm:flex-none")} disabled={granting || !profile}>
            <Coins aria-hidden />
            {granting ? "Giving…" : "Give coins"}
          </button>
        </form>
        {!profile && <p className="mt-2 text-sm text-muted-foreground">Sign in with a trainer profile to give coins.</p>}
      </div>

      <GroupLabel>Start over</GroupLabel>
      <div className={sheetCls}>
        <SettingRow title="Reset all progress" note="Clears stamps and used coupons for both of you, and the photos saved on this device.">
          <button
            type="button"
            className={cn(plainBtn, "shrink-0 text-destructive hover:border-destructive/50")}
            disabled={resetting}
            onClick={() => void handleResetAllProgress()}
          >
            {resetting ? "Resetting…" : "Reset"}
          </button>
        </SettingRow>
      </div>
    </div>
  );
};

export default PartnerSettings;

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAdminTools, useUnsaved } from "@/components/admin/kit/AdminProvider";
import { BigSwitch, SectionHead, SettingRow } from "@/components/admin/kit/Parts";
import { inputCls, labelCls, primaryBtn, quietBtn, sheetCls } from "@/components/admin/kit/styles";
import { useAdventure } from "@/contexts/AdventureContext";
import { cn } from "@/lib/utils";
import { updateAdminSettings } from "@/utils/adminStorage";
import { supabase } from "@/utils/supabaseClient";

const MIN_PASSWORD = 4;

/**
 * Admin, Site settings: the switches that change the site for everyone.
 * Rendered only for the site owner; the database refuses anyone else anyway.
 */
const SiteSettings = () => {
  const { trainerCardEnabled, setTrainerCardEnabled, siteLockEnabled, setSiteLockEnabled } = useAdventure();
  const { ask } = useAdminTools();
  const [busy, setBusy] = useState<"card" | "lock" | null>(null);
  const [password, setPassword] = useState("");
  const [passwordSet, setPasswordSet] = useState<boolean | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);
  useUnsaved("lock-password", password !== "");

  useEffect(() => {
    let cancelled = false;
    supabase?.rpc("site_lock_is_set").then(({ data }) => {
      if (!cancelled) setPasswordSet(data === true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /** Flip now, put it back if the save is refused. */
  const flip = async (which: "card" | "lock", next: boolean) => {
    const show = which === "card" ? setTrainerCardEnabled : setSiteLockEnabled;
    setBusy(which);
    show(next);
    try {
      await updateAdminSettings(which === "card" ? { trainerCardEnabled: next } : { siteLockEnabled: next });
    } catch (error) {
      console.error("Error saving a site setting:", error);
      show(!next);
      toast.error("Couldn't save that setting. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  const handleSetPassword = async () => {
    if (!supabase || password.trim().length < MIN_PASSWORD) return;
    setSavingPassword(true);
    const { error } = await supabase.rpc("set_site_lock_password", { p_password: password });
    setSavingPassword(false);
    if (error) {
      toast.error("Couldn't save the lock password. Please try again.");
      return;
    }
    setPassword("");
    setPasswordSet(true);
    toast.success("Password saved");
  };

  const handleClearPassword = async () => {
    if (!supabase) return;
    if (!(await ask({ title: "Remove the lock password?", body: "The lock lets everyone in until you set a new one.", yes: "Remove", danger: true }))) return;
    setSavingPassword(true);
    const { error } = await supabase.rpc("clear_site_lock_password");
    setSavingPassword(false);
    if (error) {
      toast.error("Couldn't remove the lock password. Please try again.");
      return;
    }
    setPasswordSet(false);
    toast("Password removed");
  };

  return (
    <div>
      <SectionHead title="Site settings" sub="These change the site for everyone." />
      <div className={cn(sheetCls, "mt-5")}>
        <SettingRow title="Trainer card" note="New people set one up when they first log in, and get the Profile page." htmlFor="trainer-card">
          <BigSwitch id="trainer-card" checked={trainerCardEnabled} disabled={busy === "card"} onCheckedChange={(next) => void flip("card", next)} />
        </SettingRow>
        <SettingRow title="Site lock" note="Visitors need a password to see the site. The cafe pages stay public either way." htmlFor="site-lock">
          <BigSwitch id="site-lock" checked={siteLockEnabled} disabled={busy === "lock"} onCheckedChange={(next) => void flip("lock", next)} />
        </SettingRow>
        {siteLockEnabled && (
          <form
            className="px-4 py-3.5"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSetPassword();
            }}
          >
            <label htmlFor="lock-password" className={labelCls}>
              {passwordSet ? "Change the lock password" : "Set a lock password"}
            </label>
            {passwordSet === false && <p className="mb-2 text-sm text-muted-foreground">No password yet, so the lock lets everyone in.</p>}
            <div className="flex gap-2">
              <input
                id="lock-password"
                type="text"
                autoComplete="off"
                className={inputCls}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={`At least ${MIN_PASSWORD} characters`}
              />
              <button type="submit" className={primaryBtn} disabled={savingPassword || password.trim().length < MIN_PASSWORD}>
                Save
              </button>
            </div>
            {passwordSet && (
              <button type="button" className={cn(quietBtn, "-ml-2 mt-1 px-2")} disabled={savingPassword} onClick={() => void handleClearPassword()}>
                Remove the password
              </button>
            )}
          </form>
        )}
      </div>
    </div>
  );
};

export default SiteSettings;

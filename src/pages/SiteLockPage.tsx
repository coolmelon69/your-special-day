import { useEffect, useState } from "react";
import { Helmet } from "react-helmet-async";
import { ArrowLeft, Loader2, LogIn } from "lucide-react";
import { toast } from "sonner";
import AuthModal from "@/components/AuthModal";
import { AdminProvider, useAdminTools, useUnsaved } from "@/components/admin/kit/AdminProvider";
import { BigSwitch, SectionHead, SettingRow } from "@/components/admin/kit/Parts";
import { inputCls, labelCls, plainBtn, primaryBtn, quietBtn, sheetCls } from "@/components/admin/kit/styles";
import { cn } from "@/lib/utils";
import { getCurrentUser, onAuthStateChange } from "@/utils/auth";
import { isSiteOwner } from "@/utils/couples";
import { supabase } from "@/utils/supabaseClient";
import { loadGlobalAdminSettings, saveCrystalBall, saveSiteLock, saveWrappedCustomAudio, saveWrappedEnabled } from "@/utils/supabaseSync";

const MIN_PASSWORD = 4;

/** Shows or hides the crystal ball for everyone. */
const CrystalBallSwitch = ({ startsOn }: { startsOn: boolean }) => {
  const [on, setOn] = useState(startsOn);
  const [switching, setSwitching] = useState(false);

  /** Flip now, put it back if the save is refused. */
  const handleSwitch = async (next: boolean) => {
    setSwitching(true);
    setOn(next);
    if (!(await saveCrystalBall(next))) {
      setOn(!next);
      toast.error("Couldn't change the crystal ball. Please try again.");
    }
    setSwitching(false);
  };

  return (
    <div className={cn(sheetCls, "mt-5")}>
      <SettingRow title="Crystal ball" note="The fortune teller on the home page. Turn it off to hide it from everyone." htmlFor="crystal-ball">
        <BigSwitch id="crystal-ball" checked={on} disabled={switching} onCheckedChange={(next) => void handleSwitch(next)} />
      </SettingRow>
    </div>
  );
};

const WrappedSwitches = ({ wrappedStartsOn, customStartsOn }: { wrappedStartsOn: boolean; customStartsOn: boolean }) => {
  const [wrappedOn, setWrappedOn] = useState(wrappedStartsOn);
  const [customOn, setCustomOn] = useState(customStartsOn);
  const [switching, setSwitching] = useState<"wrapped" | "custom" | null>(null);

  const flipWrapped = async (next: boolean) => {
    setSwitching("wrapped");
    setWrappedOn(next);
    if (!(await saveWrappedEnabled(next))) {
      setWrappedOn(!next);
      toast.error("Couldn't change Wrapped. Please try again.");
    }
    setSwitching(null);
  };

  const flipCustom = async (next: boolean) => {
    setSwitching("custom");
    setCustomOn(next);
    if (!(await saveWrappedCustomAudio(next))) {
      setCustomOn(!next);
      toast.error("Couldn't change custom songs. Please try again.");
    }
    setSwitching(null);
  };

  return (
    <div className={cn(sheetCls, "mt-5")}>
      <SettingRow title="Wrapped" note="The recap couples play at the end of the day. Turn it off to hide it from everyone." htmlFor="wrapped-on">
        <BigSwitch id="wrapped-on" checked={wrappedOn} disabled={switching !== null} onCheckedChange={(next) => void flipWrapped(next)} />
      </SettingRow>
      <SettingRow
        title="Your own song"
        note={wrappedOn ? "Couples can upload a song for Wrapped. Turn it off to keep the built-in songs only." : "Turn Wrapped on first."}
        htmlFor="wrapped-custom-audio"
      >
        <BigSwitch
          id="wrapped-custom-audio"
          checked={customOn}
          disabled={!wrappedOn || switching !== null}
          onCheckedChange={(next) => void flipCustom(next)}
        />
      </SettingRow>
    </div>
  );
};

/** The site owner's switches, and the lock's password. Rendered only for a site owner; the database refuses anyone else anyway. */
const SiteSwitches = () => {
  const { ask } = useAdminTools();
  /** Null while loading, or when it couldn't be read: better no switch than a wrong one. */
  const [lockOn, setLockOn] = useState<boolean | null>(null);
  const [crystalBallOn, setCrystalBallOn] = useState(true);
  const [wrappedOn, setWrappedOn] = useState(true);
  const [customAudioOn, setCustomAudioOn] = useState(true);
  const [failed, setFailed] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordSet, setPasswordSet] = useState<boolean | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);
  useUnsaved("lock-password", password !== "");

  useEffect(() => {
    let cancelled = false;
    loadGlobalAdminSettings().then((site) => {
      if (cancelled) return;
      setCrystalBallOn(site?.crystalBallEnabled ?? true);
      setWrappedOn(site?.wrappedEnabled ?? true);
      setCustomAudioOn(site?.wrappedCustomAudioEnabled ?? true);
      setLockOn(site?.siteLockEnabled ?? null);
      setFailed(!site);
    });
    supabase?.rpc("site_lock_is_set").then(({ data, error }) => {
      if (!cancelled && !error) setPasswordSet(data === true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /** Flip now, put it back if the save is refused. */
  const handleSwitch = async (next: boolean) => {
    setSwitching(true);
    setLockOn(next);
    if (!(await saveSiteLock(next))) {
      setLockOn(!next);
      toast.error("Couldn't change the lock. Please try again.");
    }
    setSwitching(false);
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

  if (failed) {
    return (
      <div role="alert" className="mt-5">
        <p className="text-muted-foreground">The switches couldn't be read, so they aren't shown. Check the connection and try again.</p>
        <button type="button" className={cn(plainBtn, "mt-4")} onClick={() => window.location.reload()}>
          Try again
        </button>
      </div>
    );
  }
  if (lockOn === null) return <Checking>Checking the lock…</Checking>;

  return (
    <>
      <div className={cn(sheetCls, "mt-5")}>
        <SettingRow title="Site lock" note="Visitors need a password to see the site. The cafe pages stay public either way." htmlFor="site-lock">
          <BigSwitch id="site-lock" checked={lockOn} disabled={switching} onCheckedChange={(next) => void handleSwitch(next)} />
        </SettingRow>
        {/* Shown with the lock off too, so the password can be ready before the lock goes on. */}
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
          {passwordSet === false && (
            <p className="mb-2 text-sm text-muted-foreground">
              {lockOn ? "No password yet, so the lock lets everyone in." : "No password yet. Set one before you turn the lock on."}
            </p>
          )}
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
      </div>
      <CrystalBallSwitch startsOn={crystalBallOn} />
      <WrappedSwitches wrappedStartsOn={wrappedOn} customStartsOn={customAudioOn} />
    </>
  );
};

const Checking = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-5 flex items-center gap-2 text-muted-foreground">
    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
    {children}
  </p>
);

type View = "loading" | "signed-out" | "not-owner" | "owner";

/**
 * The site lock and the crystal ball's switch, for site owners. It has nothing to do with couples, so it
 * needs neither a couple nor the couple's admin panel. It sits outside the
 * site gate (see siteAccess.ts), so turning the lock on doesn't swap this page
 * for the password screen, and an owner can always get here to turn it off.
 */
const SiteLockPage = () => {
  const [view, setView] = useState<View>("loading");
  const [email, setEmail] = useState("");
  const [isAuthOpen, setIsAuthOpen] = useState(false);

  useEffect(() => {
    let latest = 0;
    const show = async (user: { email?: string } | null) => {
      const run = ++latest;
      const next: View = !user ? "signed-out" : (await isSiteOwner()) ? "owner" : "not-owner";
      if (run !== latest) return;
      setEmail(user?.email ?? "");
      setView(next);
    };
    getCurrentUser().then(show);
    // Not inside the callback itself: asking for the session there can hang.
    const unsubscribe = onAuthStateChange((user) => void setTimeout(() => void show(user), 0));
    return () => {
      latest = -1;
      unsubscribe();
    };
  }, []);

  return (
    <AdminProvider>
      <Helmet>
        <title>Site lock - Your Special Day</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <main className="min-h-screen bg-background">
        <div className="mx-auto max-w-[688px] px-4 py-6 md:px-6">
          {/* A full page load, so the site starts from the lock as it is now. */}
          <a href="/" className="inline-flex min-h-[44px] items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Back to the site
          </a>
          <SectionHead title="Site lock" sub="This changes the site for everyone." />

          {view === "loading" && <Checking>Checking who's signed in…</Checking>}
          {view === "signed-out" && (
            <>
              <p className="mt-5 text-muted-foreground">Sign in as a site owner to continue.</p>
              <button type="button" className={cn(primaryBtn, "mt-4")} onClick={() => setIsAuthOpen(true)}>
                <LogIn aria-hidden />
                Sign in
              </button>
            </>
          )}
          {view === "not-owner" && (
            <p className="mt-5 text-muted-foreground">
              You're signed in as <strong className="break-all text-foreground">{email}</strong>, and only a site owner can change the lock.
            </p>
          )}
          {view === "owner" && <SiteSwitches />}
        </div>
      </main>
      <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} />
    </AdminProvider>
  );
};

export default SiteLockPage;

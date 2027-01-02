import { useEffect, useState } from "react";
import { Helmet } from "react-helmet-async";
import { motion } from "framer-motion";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { Lock, LogIn } from "lucide-react";
import {
  grantAdminSession,
  isAuthenticated,
  currentPathname,
  ADMIN_LOGIN_PATH,
} from "@/utils/adminAuth";
import { runsTheDate } from "@/utils/adminAccess";
import AccountCheckFailed from "@/components/admin/AccountCheckFailed";
import { useAdventure } from "@/contexts/AdventureContext";
import { DisplayHeading } from "@/components/editorial";
import { setupButton, setupLink } from "@/components/setup/parts";
import { usePartnerName } from "@/hooks/usePartnerName";
import { cn } from "@/lib/utils";
import AuthModal from "@/components/AuthModal";
import { isSiteOwner } from "@/utils/couples";

/** For the partner who joined: whose day it is to change, and what's theirs to do. */
const PartnersDay = ({ siteOwner }: { siteOwner: boolean }) => {
  const name = usePartnerName();
  const who = name ?? "your partner";
  return (
    <>
      <Helmet>
        <title>Customise - Your Special Day</title>
      </Helmet>
      <main className="setup flex min-h-screen flex-col items-center bg-background px-6 pb-16 pt-32 text-center md:pt-40">
        {name !== undefined && (
          <div className="flex w-full max-w-sm flex-col items-center">
            <span aria-hidden className="grid h-16 w-16 place-items-center rounded-2xl bg-primary-light text-primary">
              <Lock className="h-6 w-6" />
            </span>
            <DisplayHeading className="mt-5 text-balance text-[38px] font-semibold leading-[1.02] md:text-5xl lg:text-5xl">
              Only <em>{who}</em> can customise this day<span className="dot-accent">.</span>
            </DisplayHeading>
            <p className="mt-3 leading-relaxed text-quiet">
              {name ?? "Your partner"} set up your shared day, so stops, coupons and the Home page wording are theirs to change. You can still
              check in, add photos and write in the Diary.
            </p>
            <Link to="/" className={cn(setupButton.primary, "mt-6")}>
              Back to Home
            </Link>
            <Link to="/stamps" className={cn(setupLink, "mt-3")}>
              See your shared day
            </Link>
            {siteOwner && (
              <Link to="/site-lock" className={setupLink}>
                Open the site lock
              </Link>
            )}
          </div>
        )}
      </main>
    </>
  );
};

// The admin panel is for whoever runs the date: the account that set the couple
// up, or anyone with no partner yet. There is no admin password. A partner who
// joined someone else's couple is turned away here, and the server-side RLS on
// every admin table enforces the same.
const AdminLoginPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, adminAccount } = useAdventure();
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const mayOpen = runsTheDate(adminAccount);
  const signedIn = Boolean(user);
  /** Signed in, checked, and the date is their partner's to run. */
  const turnedAway = signedIn && adminAccount.checked && !adminAccount.failed && !mayOpen;

  // A site owner who joined their partner's couple has nothing to run in here.
  // The one thing that is theirs, the site lock, has its own page.
  const [siteOwner, setSiteOwner] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setSiteOwner(false);
    if (user) void isSiteOwner().then((yes) => !cancelled && setSiteOwner(yes));
    return () => {
      cancelled = true;
    };
  }, [user]);

  const goToAdmin = () => {
    const from = (location.state as { from?: Location })?.from;
    // With its section, so a link like /admin#plans opens the date plans.
    navigate(from ? `${from.pathname}${from.hash}` : "/admin", { replace: true });
  };

  // Signed in and running the date: use the live admin session or start one, and
  // go. No password step. A session on its own is not enough (adminAccess.ts),
  // or this page and /admin would send its holder back and forth.
  //
  // Reads the real address bar, not location.pathname, because AnimatePresence
  // mode="wait" pins the router location to /admin/login through this page's
  // exit animation; checking the router location would re-fire every render until the browser throws
  // "SecurityError: Attempt to use history.replaceState() more than 100 times".
  useEffect(() => {
    if (currentPathname() !== ADMIN_LOGIN_PATH) return;
    if (!mayOpen) return;
    if (isAuthenticated() || grantAdminSession()) goToAdmin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mayOpen, navigate, location]);

  if (turnedAway) return <PartnersDay siteOwner={siteOwner} />;

  return (
    <>
      <Helmet>
        <title>Customise - Your Special Day</title>
      </Helmet>
      <main className="min-h-screen flex items-center justify-center bg-background px-4 pt-16 md:pt-20">
        <motion.div
          className="w-full max-w-md mx-auto"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <div className="bg-card border border-border rounded-2xl p-7 shadow-romantic">
            {/* Header */}
            <div className="mb-6">
              <div className="w-10 h-10 grid place-items-center rounded-xl border border-border text-primary mb-4">
                <Lock className="w-5 h-5" />
              </div>
              <h1 className="font-serif text-2xl md:text-3xl font-bold text-foreground mb-1.5">
                Customise your day
              </h1>
              <p className="text-sm text-muted-foreground">
                {signedIn
                  ? "This is where a date gets set up."
                  : "Sign in to set up your date. You don't need a partner linked yet."}
              </p>
            </div>

            {!signedIn && (
              <motion.button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="w-full px-6 py-3 text-sm font-medium rounded-[10px] bg-primary text-primary-foreground transition-all hover:brightness-95 flex items-center justify-center gap-2"
                whileTap={{ scale: 0.97 }}
              >
                <LogIn className="w-4 h-4" />
                Sign in
              </motion.button>
            )}

            {signedIn && adminAccount.failed && <AccountCheckFailed />}

            {signedIn && !adminAccount.failed && (
              <p className="text-sm text-muted-foreground">
                {mayOpen ? "Opening the Customise page…" : "Checking your account…"}
              </p>
            )}
          </div>
        </motion.div>
      </main>

      <AuthModal isOpen={authModalOpen} onClose={() => setAuthModalOpen(false)} />
    </>
  );
};

export default AdminLoginPage;

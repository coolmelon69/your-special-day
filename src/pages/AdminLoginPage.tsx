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
import { useAdventure } from "@/contexts/AdventureContext";
import AuthModal from "@/components/AuthModal";
import { isSiteOwner } from "@/utils/couples";

// The admin panel is owner-only. There is no admin password: whoever is signed
// in as the account that owns this couple gets in; everyone else is turned
// away here, and the server-side RLS on every admin table enforces the same.
const AdminLoginPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, couple } = useAdventure();
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const isOwner = Boolean(user && couple && couple.ownerId === user.id);
  const signedIn = Boolean(user);

  // A site owner without a couple has nothing to run in here. The one thing
  // that is theirs, the site lock, has its own page.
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
    navigate(from?.pathname || "/admin", { replace: true });
  };

  // Already have a live admin session: leave. Reads the real address bar, not
  // location.pathname, because AnimatePresence mode="wait" pins the router
  // location to /admin/login through this page's exit animation; checking the
  // router location would re-fire every render until the browser throws
  // "SecurityError: Attempt to use history.replaceState() more than 100 times".
  useEffect(() => {
    if (currentPathname() !== ADMIN_LOGIN_PATH) return;
    if (isAuthenticated()) goToAdmin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate, location]);

  // Signed in as the couple owner: start the session and go. No password step.
  useEffect(() => {
    if (currentPathname() !== ADMIN_LOGIN_PATH) return;
    if (isAuthenticated()) return;
    if (isOwner && grantAdminSession()) goToAdmin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOwner, navigate, location]);

  return (
    <>
      <Helmet>
        <title>Admin Login - Your Special Day</title>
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
                Admin panel
              </h1>
              <p className="text-sm text-muted-foreground">
                {signedIn
                  ? "This panel is for the account that owns this couple."
                  : "Sign in as the owner to continue."}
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

            {signedIn && !isOwner && (
              <div className="p-3 rounded-lg bg-muted/40 border border-border">
                <p className="text-sm text-muted-foreground">
                  You're signed in, but only the owner of this couple can open the
                  admin panel.
                </p>
              </div>
            )}

            {signedIn && !isOwner && siteOwner && (
              <Link
                to="/site-lock"
                className="mt-4 w-full px-6 py-3 text-sm font-medium rounded-[10px] bg-primary text-primary-foreground transition-all hover:brightness-95 flex items-center justify-center gap-2"
              >
                <Lock className="w-4 h-4" />
                Open the site lock
              </Link>
            )}

            {signedIn && isOwner && (
              <p className="text-sm text-muted-foreground">Opening the admin panel…</p>
            )}
          </div>
        </motion.div>
      </main>

      <AuthModal isOpen={authModalOpen} onClose={() => setAuthModalOpen(false)} />
    </>
  );
};

export default AdminLoginPage;

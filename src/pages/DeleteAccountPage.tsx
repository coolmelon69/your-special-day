import { useEffect, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import { ArrowLeft, Loader2 } from "lucide-react";
import AuthModal from "@/components/AuthModal";
import { DisplayHeading, Eyebrow } from "@/components/editorial";
import { getCurrentUser, onAuthStateChange } from "@/utils/auth";
import { loadCouple } from "@/utils/couples";
import { browserDeps, deleteMyAccount, DELETE_MESSAGES, isConfirmed, type DeleteFailure } from "@/utils/accountDeletion";

type Account = { id: string; email: string };
type View = "loading" | "signed-out" | "form" | "deleted";

const FIELD =
  "w-full rounded-[10px] border border-border bg-card px-4 py-3 text-base text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 disabled:opacity-60";
const LABEL = "mb-1.5 block text-sm font-medium text-foreground";

/** Deleting your own account: what goes, what stays, password, DELETE. */
const DeleteAccountPage = () => {
  const [view, setView] = useState<View>("loading");
  const [account, setAccount] = useState<Account | null>(null);
  const [hasPartner, setHasPartner] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [failure, setFailure] = useState<DeleteFailure | null>(null);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  /** Deleting signs in and out along the way; the page shouldn't jump about. */
  const isBusyRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const show = (user: { id: string; email?: string } | null) => {
      if (cancelled || isBusyRef.current) return;
      // The goodbye stays on screen.
      setView((v) => (v === "deleted" ? v : user?.email ? "form" : "signed-out"));
      setAccount(user?.email ? { id: user.id, email: user.email } : null);
    };
    getCurrentUser().then(show);
    const unsubscribe = onAuthStateChange(show);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const accountId = account?.id;
  useEffect(() => {
    if (!accountId) return;
    let cancelled = false;
    loadCouple().then((couple) => {
      if (!cancelled) setHasPartner(!!couple?.partnerId);
    });
    return () => {
      cancelled = true;
    };
  }, [accountId]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!account || isDeleting) return;
    isBusyRef.current = true;
    setIsDeleting(true);
    setFailure(null);
    try {
      const result = await deleteMyAccount(await browserDeps(), {
        userId: account.id,
        email: account.email,
        password,
        confirm,
      });
      if (result.ok === false) setFailure(result.reason);
      else setView("deleted");
    } catch (error) {
      console.error("Error deleting account:", error);
      setFailure("not_finished");
    } finally {
      isBusyRef.current = false;
      setPassword("");
      setIsDeleting(false);
    }
  };

  return (
    <>
      <Helmet>
        <title>Delete account - Your Special Day</title>
      </Helmet>

      <main className="min-h-screen bg-background">
        <div className="container mx-auto max-w-xl px-6 py-10 md:py-16">
          {/* A full page load, so nothing from the old account is left in memory. */}
          <a
            href="/"
            className="inline-flex min-h-[44px] items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Back to the site
          </a>

          <header className="mt-8">
            <Eyebrow>Your account</Eyebrow>
            <DisplayHeading className="mt-4">
              {view === "deleted" ? (
                <>
                  Your account is <em>gone</em><span className="dot-accent">.</span>
                </>
              ) : (
                <>
                  Delete your <em>account</em><span className="dot-accent">.</span>
                </>
              )}
            </DisplayHeading>
          </header>

          <div className="mt-6" aria-live="polite">
            {view === "loading" && (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                Checking who's signed in…
              </p>
            )}

            {view === "signed-out" && (
              <>
                <p className="text-muted-foreground">Log in first, so we know which account is yours.</p>
                <button
                  type="button"
                  onClick={() => setIsAuthOpen(true)}
                  className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-[10px] bg-primary px-5 py-3 font-medium text-primary-foreground transition-all hover:brightness-95"
                >
                  Log in
                </button>
              </>
            )}

            {view === "deleted" && (
              <p className="text-muted-foreground">
                Your photos, diary and trainer card are deleted, and this browser has forgotten you. Thanks for being
                here.
              </p>
            )}

            {view === "form" && account && (
              <>
                <p className="text-muted-foreground">
                  You're signed in as <strong className="break-all text-foreground">{account.email}</strong>. This can't
                  be undone.
                </p>

                <ul className="mt-6 space-y-4 text-muted-foreground">
                  <li className="border-l border-rose pl-4">
                    <strong className="text-foreground">What goes:</strong> your sign-in, trainer card, coins, photos,
                    diary entries and reactions.
                  </li>
                  {hasPartner ? (
                    <li className="border-l border-border pl-4">
                      <strong className="text-foreground">What your partner keeps:</strong> everything they added, and
                      the date plans, stops, stamps, coupons, cafés and Wrapped you share, without your photos.
                      Diary cards you made from a photo stay too, picture included. The two accounts are unlinked.
                    </li>
                  ) : (
                    <li className="border-l border-rose pl-4">
                      <strong className="text-foreground">Also:</strong> your stamps, stops, coupons, date plans,
                      cafés and diary cards.
                    </li>
                  )}
                </ul>

                <form onSubmit={handleSubmit} className="mt-8 space-y-5">
                  <div>
                    <label htmlFor="delete-password" className={LABEL}>
                      Your password
                    </label>
                    <input
                      id="delete-password"
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setFailure(null);
                      }}
                      disabled={isDeleting}
                      className={FIELD}
                    />
                  </div>
                  <div>
                    <label htmlFor="delete-confirm" className={LABEL}>
                      Type DELETE to confirm
                    </label>
                    <input
                      id="delete-confirm"
                      type="text"
                      autoComplete="off"
                      autoCapitalize="characters"
                      value={confirm}
                      onChange={(e) => {
                        setConfirm(e.target.value);
                        setFailure(null);
                      }}
                      disabled={isDeleting}
                      className={FIELD}
                    />
                  </div>

                  {failure && (
                    <p
                      role="alert"
                      className="rounded-[10px] border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
                    >
                      {DELETE_MESSAGES[failure]}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={isDeleting || !password || !isConfirmed(confirm)}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] bg-destructive px-5 py-3 font-medium text-destructive-foreground transition-all hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isDeleting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                    {isDeleting ? "Deleting…" : "Delete my account"}
                  </button>
                </form>
              </>
            )}
          </div>

          <p className="mt-10 text-sm text-muted-foreground">
            The details are in the{" "}
            <Link to="/privacy" className="text-primary underline underline-offset-4">
              privacy policy
            </Link>
            .
          </p>
        </div>
      </main>

      <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} />
    </>
  );
};

export default DeleteAccountPage;

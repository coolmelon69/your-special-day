import { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { X, Mail, Lock, UserPlus, LogIn, KeyRound, Eye, EyeOff } from "lucide-react";
import { signUp, signIn, resetPassword, resendConfirmation, type SignUpResult, type SignInResult } from "@/utils/auth";
import { signUpStep } from "@/utils/signUpStep";
import { useDialogLayer } from "@/hooks/useDialogLayer";

export type AuthTab = "login" | "register" | "forgot-password";

/** Supabase turns away a second email within the minute. */
const RESEND_COOLDOWN = 60;

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  initialTab?: AuthTab;
  /** A line above the form, e.g. that their email is now confirmed. */
  notice?: string;
}

const AuthModal = ({ isOpen, onClose, onSuccess, initialTab = "login", notice }: AuthModalProps) => {
  const [activeTab, setActiveTab] = useState<AuthTab>(initialTab);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  /** Registered, and now waiting for them to confirm by email: no form to fill in. */
  const awaitingEmail = activeTab === "register" && successMessage !== null;
  const panelRef = useDialogLayer(isOpen, onClose);
  const id = useId();
  const [showPassword, setShowPassword] = useState(false);
  /** Where the confirmation went, for "Resend email". */
  const [sentTo, setSentTo] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [resent, setResent] = useState(false);

  useEffect(() => {
    if (isOpen) setActiveTab(initialTab);
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const handleResend = async () => {
    setError(null);
    setResent(false);
    setCooldown(RESEND_COOLDOWN);
    const { error: failed } = await resendConfirmation(sentTo);
    if (failed) setError("We couldn't resend it just now. Please try again in a little while.");
    else setResent(true);
  };

  const handleTabChange = (tab: AuthTab) => {
    setActiveTab(tab);
    setError(null);
    setSuccessMessage(null);
    setEmail("");
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    // Validation
    if (!email.trim()) {
      setError("Please enter your email address");
      return;
    }

    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      setError("Please enter a valid email address");
      return;
    }

    setIsLoading(true);

    try {
      const result = await resetPassword(email.trim());
      
      if (result.error) {
        setError(result.error.message || "Failed to send reset email. Please try again.");
      } else {
        // Success - show success message
        setSuccessMessage("Password reset email sent! Check your inbox for instructions.");
        setEmail("");
      }
    } catch (err: unknown) {
      console.error("Error sending reset email:", err);
      setError("Failed to send reset email. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Validation
    if (!email.trim() || !password.trim()) {
      setError("Please fill in all fields");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    setIsLoading(true);

    try {
      const result: SignUpResult = await signUp(email.trim(), password);
      const next = signUpStep(result, email.trim());

      if (next.kind === "error") {
        setError(next.message);
      } else if (next.kind === "check-email") {
        // Not signed in yet: stay open and say what to do next.
        setSentTo(email.trim());
        setCooldown(RESEND_COOLDOWN);
        setResent(false);
        setEmail("");
        setPassword("");
        setConfirmPassword("");
        setSuccessMessage(next.message);
      } else {
        // Signed in - close modal and trigger callback
        setEmail("");
        setPassword("");
        setConfirmPassword("");
        setError(null);
        onSuccess?.();
        setTimeout(() => {
          onClose();
        }, 500);
      }
    } catch (err: unknown) {
      console.error("Error registering:", err);
      setError("We couldn't create your account. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Validation
    if (!email.trim() || !password.trim()) {
      setError("Please fill in all fields");
      return;
    }

    setIsLoading(true);

    try {
      const result: SignInResult = await signIn(email.trim(), password);
      
      if (result.error) {
        setError(result.error.message || "Invalid email or password");
      } else if (result.user) {
        // Success - close modal and trigger callback
        setEmail("");
        setPassword("");
        setError(null);
        onSuccess?.();
        setTimeout(() => {
          onClose();
        }, 500);
      }
    } catch (err: unknown) {
      console.error("Error logging in:", err);
      setError("We couldn't log you in. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  // Render modal using portal to escape fixed parent
  if (!isOpen) return null;

  // Shared editorial field styles
  const labelClass = "text-xs font-medium text-muted-foreground mb-1.5 block";
  const inputClass =
    "w-full pl-10 pr-4 py-3 text-sm rounded-[10px] border border-border bg-card text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition";
  const inputIconClass = "absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground";
  const submitClass =
    "w-full py-3 px-4 text-sm font-medium rounded-[10px] bg-primary text-primary-foreground transition-all hover:brightness-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2";
  const linkClass =
    "w-full text-center text-xs text-primary hover:underline transition-colors";

  const modalContent = (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 z-[100] flex items-center justify-center p-4"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        {/* Backdrop - Dimmed background */}
        <motion.div
          className="absolute inset-0 bg-black/70 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        />

        {/* Modal - Centered using flex container */}
        <motion.div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-title"
          tabIndex={-1}
          className="relative w-full max-w-md max-h-[90vh] overflow-y-auto overscroll-contain bg-card border border-border rounded-2xl p-6 md:p-7 z-10 mx-auto shadow-romantic outline-none"
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.8, opacity: 0 }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Close button */}
          <button
            onClick={onClose}
            aria-label="Close"
            className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full border border-border text-muted-foreground hover:text-foreground hover:border-foreground transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Header */}
          <div className="mb-6">
            <div className="w-10 h-10 grid place-items-center rounded-xl border border-border text-primary mb-4">
              {activeTab === "login" ? (
                <LogIn className="w-5 h-5" />
              ) : activeTab === "register" ? (
                <UserPlus className="w-5 h-5" />
              ) : (
                <KeyRound className="w-5 h-5" />
              )}
            </div>
            <h2 id="auth-title" className="font-serif text-2xl md:text-3xl font-bold text-foreground mb-1.5">
              {activeTab === "login" ? "Welcome back" : activeTab === "register" ? (awaitingEmail ? "One more step" : "Create account") : "Reset password"}
            </h2>
            <p className="text-sm text-muted-foreground">
              {activeTab === "forgot-password"
                ? "Enter your email to receive a password reset link."
                : awaitingEmail
                ? "Your email needs confirming first."
                : "An account keeps your day saved and lets you share it with your partner. You can start on your own and link them later."}
            </p>
          </div>

          {/* Tabs - Only show when not in forgot password mode */}
          {activeTab !== "forgot-password" && (
            <div className="flex gap-1 mb-5 rounded-[10px] border border-border bg-muted/40 p-1">
              <button
                onClick={() => handleTabChange("login")}
                className={`flex-1 py-2 px-4 text-sm font-medium rounded-md transition-all ${
                  activeTab === "login"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Log in
              </button>
              <button
                onClick={() => handleTabChange("register")}
                className={`flex-1 py-2 px-4 text-sm font-medium rounded-md transition-all ${
                  activeTab === "register"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Sign up
              </button>
            </div>
          )}

          {notice && !successMessage && (
            <p role="status" className="mb-4 rounded-lg border border-primary/30 bg-primary/5 p-3 text-center text-sm text-foreground">
              {notice}
            </p>
          )}

          {/* Success message */}
          {successMessage && (
            <motion.div
              role="status"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-4 p-3 rounded-lg bg-green-500/10 border border-green-500/30"
            >
              <p className="text-sm text-green-600 text-center">{successMessage}</p>
            </motion.div>
          )}

          {/* Error message */}
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-4 p-3 rounded-lg bg-destructive/10 border border-destructive/30"
            >
              <p className="text-sm text-destructive text-center">{error}</p>
            </motion.div>
          )}

          {/* Login Form */}
          {activeTab === "login" && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor={`${id}-0`} className={labelClass}>Email</label>
                <div className="relative">
                  <Mail className={inputIconClass} />
                  <input
                    autoComplete="email"
                    id={`${id}-0`}
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setError(null);
                    }}
                    className={inputClass}
                    required
                  />
                </div>
              </div>

              <div>
                <label htmlFor={`${id}-1`} className={labelClass}>Password</label>
                <div className="relative">
                  <Lock className={inputIconClass} />
                  <input
                    autoComplete="current-password"
                    id={`${id}-1`}
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setError(null);
                    }}
                    className={`${inputClass} pr-12`}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute right-0 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button type="submit" disabled={isLoading} className={submitClass}>
                <LogIn className="w-4 h-4" />
                {isLoading ? "Logging in…" : "Log in"}
              </button>

              {/* Forgot Password Link */}
              <button
                type="button"
                onClick={() => handleTabChange("forgot-password")}
                className={linkClass}
              >
                Forgot password?
              </button>
            </form>
          )}

          {/* Register Form */}
          {awaitingEmail && (
            <div className="mb-3">
              <button
                type="button"
                onClick={() => void handleResend()}
                disabled={cooldown > 0}
                className="w-full rounded-[10px] border border-border px-4 py-3 text-sm font-medium text-foreground transition-colors hover:border-foreground disabled:cursor-not-allowed disabled:opacity-60"
              >
                {cooldown > 0 ? `Resend email in ${cooldown}s` : "Resend email"}
              </button>
              {resent && (
                <p role="status" className="mt-2 text-center text-xs text-muted-foreground">
                  Asked again. Check your inbox and spam.
                </p>
              )}
            </div>
          )}
          {awaitingEmail && (
            <button type="button" onClick={() => handleTabChange("login")} className={submitClass}>
              <LogIn className="w-4 h-4" />
              Go to log in
            </button>
          )}
          {activeTab === "register" && !awaitingEmail && (
            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <label htmlFor={`${id}-2`} className={labelClass}>Email</label>
                <div className="relative">
                  <Mail className={inputIconClass} />
                  <input
                    autoComplete="email"
                    id={`${id}-2`}
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setError(null);
                    }}
                    className={inputClass}
                    required
                  />
                </div>
              </div>

              <div>
                <label htmlFor={`${id}-3`} className={labelClass}>Password</label>
                <div className="relative">
                  <Lock className={inputIconClass} />
                  <input
                    autoComplete="new-password"
                    id={`${id}-3`}
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setError(null);
                    }}
                    className={`${inputClass} pr-12`}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute right-0 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">At least 6 characters</p>
              </div>

              <div>
                <label htmlFor={`${id}-4`} className={labelClass}>Confirm Password</label>
                <div className="relative">
                  <Lock className={inputIconClass} />
                  <input
                    autoComplete="new-password"
                    id={`${id}-4`}
                    type={showPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      setError(null);
                    }}
                    className={`${inputClass} pr-12`}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute right-0 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button type="submit" disabled={isLoading} className={submitClass}>
                <UserPlus className="w-4 h-4" />
                {isLoading ? "Creating your account…" : "Create account"}
              </button>

              <p className="text-center text-xs text-muted-foreground">
                What's saved and who sees it is in the{" "}
                <a
                  href="/privacy"
                  target="_blank"
                  rel="noopener"
                  className="text-primary underline underline-offset-4"
                >
                  privacy policy
                </a>
                .
              </p>
            </form>
          )}

          {/* Forgot Password Form */}
          {activeTab === "forgot-password" && (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div>
                <label htmlFor={`${id}-5`} className={labelClass}>Email</label>
                <div className="relative">
                  <Mail className={inputIconClass} />
                  <input
                    autoComplete="email"
                    id={`${id}-5`}
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setError(null);
                      setSuccessMessage(null);
                    }}
                    className={inputClass}
                    required
                  />
                </div>
              </div>

              <button type="submit" disabled={isLoading} className={submitClass}>
                <KeyRound className="w-4 h-4" />
                {isLoading ? "Sending…" : "Send Reset Link"}
              </button>

              {/* Back to Login Link */}
              <button
                type="button"
                onClick={() => handleTabChange("login")}
                className={linkClass}
              >
                Back to log in
              </button>
            </form>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );

  // Use portal to render at document body level
  return createPortal(modalContent, document.body);
};

export default AuthModal;




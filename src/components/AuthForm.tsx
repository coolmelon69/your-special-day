import { useId } from "react";
import { motion } from "framer-motion";
import { Mail, Lock, UserPlus, LogIn, KeyRound, Eye, EyeOff, type LucideIcon } from "lucide-react";
import type { AuthFormState } from "@/hooks/useAuthForm";
import { cn } from "@/lib/utils";

/** In the pop-up, or as part of a page. */
type Variant = "modal" | "inline";

const STYLES = {
  modal: {
    label: "text-xs font-medium text-muted-foreground mb-1.5 block",
    input:
      "w-full pl-10 pr-4 py-3 text-sm rounded-[10px] border border-border bg-card text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition",
    hint: "mt-1.5 text-xs text-muted-foreground",
    submit:
      "w-full py-3 px-4 text-sm font-medium rounded-[10px] bg-primary text-primary-foreground transition-all hover:brightness-95 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2",
    link: "w-full text-center text-xs text-primary hover:underline transition-colors",
    small: "text-center text-xs text-muted-foreground",
  },
  inline: {
    label: "mb-2 block text-sm font-medium text-foreground",
    input:
      "h-[50px] w-full rounded-[14px] border border-input bg-card px-4 text-base text-foreground placeholder:text-quiet focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/40 transition",
    hint: "mt-2 text-sm text-quiet",
    submit:
      "flex min-h-[50px] w-full items-center justify-center rounded-full bg-primary px-6 font-medium text-primary-foreground shadow-romantic transition-gentle hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60",
    link: "inline-flex min-h-11 items-center rounded px-1 text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    small: "text-center text-sm text-quiet",
  },
} as const;

interface AuthFormProps {
  form: AuthFormState;
  variant: Variant;
  /** A line above the form, e.g. that their email is now confirmed. */
  notice?: string;
}

const AuthForm = ({ form, variant, notice }: AuthFormProps) => {
  const { tab, changeTab, isLoading, error, successMessage, awaitingEmail, cooldown, resent, showPassword } = form;
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const style = STYLES[variant];
  const inline = variant === "inline";
  const icon = (Mark: LucideIcon) => !inline && <Mark className="w-4 h-4" aria-hidden />;
  const fieldIcon = "absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground";

  const emailField = (
    <div>
      <label htmlFor={`${id}-email`} className={style.label}>Email</label>
      <div className="relative">
        {!inline && <Mail className={fieldIcon} aria-hidden />}
        <input
          autoComplete="email"
          id={`${id}-email`}
          type="email"
          value={form.email}
          onChange={(e) => form.typeEmail(e.target.value)}
          className={style.input}
          placeholder={inline ? "you@example.com" : undefined}
          aria-describedby={error ? errorId : undefined}
          required
        />
      </div>
    </div>
  );

  const passwordField = (
    <div>
      <label htmlFor={`${id}-password`} className={style.label}>Password</label>
      <div className="relative">
        {!inline && <Lock className={fieldIcon} aria-hidden />}
        <input
          autoComplete={tab === "register" ? "new-password" : "current-password"}
          id={`${id}-password`}
          type={showPassword ? "text" : "password"}
          value={form.password}
          onChange={(e) => form.typePassword(e.target.value)}
          className={cn(style.input, "pr-12")}
          aria-describedby={[error && errorId, tab === "register" && hintId].filter(Boolean).join(" ") || undefined}
          required
        />
        <button
          type="button"
          onClick={form.toggleShowPassword}
          aria-label={showPassword ? "Hide password" : "Show password"}
          aria-pressed={showPassword}
          className="absolute right-0 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-[14px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {showPassword ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
        </button>
      </div>
      {tab === "register" && <p id={hintId} className={style.hint}>At least 6 characters</p>}
    </div>
  );

  return (
    <>
      {notice && !successMessage && (
        <p role="status" className="mb-4 rounded-lg border border-primary/30 bg-primary/5 p-3 text-center text-sm text-foreground">
          {notice}
        </p>
      )}

      {successMessage && (
        <motion.div
          role="status"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-4 p-3 rounded-lg bg-green-500/10 border border-green-500/30"
        >
          <p className="text-sm text-green-800 text-center">{successMessage}</p>
        </motion.div>
      )}

      {error && (
        <motion.div
          id={errorId}
          role="alert"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-4 p-3 rounded-lg bg-destructive/10 border border-destructive/30"
        >
          <p className="text-sm text-destructive text-center">{error}</p>
        </motion.div>
      )}

      {tab === "login" && (
        <form onSubmit={form.handleLogin} className="space-y-4">
          {emailField}
          {passwordField}
          <button type="submit" disabled={isLoading} className={style.submit}>
            {icon(LogIn)}
            {isLoading ? "Logging in…" : "Log in"}
          </button>
          <div className="text-center">
            <button type="button" onClick={() => changeTab("forgot-password")} className={style.link}>
              Forgot password?
            </button>
          </div>
        </form>
      )}

      {awaitingEmail && (
        <div className="mb-3">
          <button
            type="button"
            onClick={() => void form.handleResend()}
            disabled={cooldown > 0}
            className="min-h-11 w-full rounded-[10px] border border-border px-4 py-3 text-sm font-medium text-foreground transition-colors hover:border-foreground disabled:cursor-not-allowed disabled:opacity-60"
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
        <button type="button" onClick={() => changeTab("login")} className={style.submit}>
          {icon(LogIn)}
          Go to log in
        </button>
      )}

      {tab === "register" && !awaitingEmail && (
        <form onSubmit={form.handleRegister} className="space-y-4">
          {emailField}
          {passwordField}
          <div className="space-y-2">
            {inline && <p className={style.small}>Start alone, invite your partner later</p>}
            <button type="submit" disabled={isLoading} className={style.submit}>
              {icon(UserPlus)}
              {isLoading ? "Creating your account…" : "Create account"}
            </button>
          </div>
          <p className={style.small}>
            What's saved and who sees it is in the{" "}
            <a href="/privacy" target="_blank" rel="noopener" className="text-primary underline underline-offset-4">
              privacy policy
            </a>
            .
          </p>
        </form>
      )}

      {tab === "forgot-password" && (
        <form onSubmit={form.handleForgotPassword} className="space-y-4">
          {emailField}
          <button type="submit" disabled={isLoading} className={style.submit}>
            {icon(KeyRound)}
            {isLoading ? "Sending…" : "Send Reset Link"}
          </button>
          <div className="text-center">
            <button type="button" onClick={() => changeTab("login")} className={style.link}>
              Back to log in
            </button>
          </div>
        </form>
      )}

      {/* The pop-up has tabs for this. */}
      {inline && !awaitingEmail && tab !== "forgot-password" && (
        <p className={cn(style.small, "mt-2")}>
          {tab === "register" ? "Already have an account?" : "New here?"}{" "}
          <button type="button" onClick={() => changeTab(tab === "register" ? "login" : "register")} className={style.link}>
            {tab === "register" ? "Log in" : "Sign up"}
          </button>
        </p>
      )}
    </>
  );
};

export default AuthForm;

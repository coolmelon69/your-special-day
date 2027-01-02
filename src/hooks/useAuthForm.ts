import { useEffect, useState } from "react";
import { signUp, signIn, resetPassword, resendConfirmation, type SignUpResult, type SignInResult } from "@/utils/auth";
import { authEmailError, signUpStep } from "@/utils/signUpStep";

export type AuthTab = "login" | "register" | "forgot-password";

/** Supabase turns away a second email within the minute. */
const RESEND_COOLDOWN = 60;

/** What the sign-up and login form knows and does, wherever it's shown. See AuthForm. */
export const useAuthForm = (initialTab: AuthTab, onSignedIn?: () => void) => {
  const [tab, setTab] = useState<AuthTab>(initialTab);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  /** Registered, and now waiting for them to confirm by email: no form to fill in. */
  const awaitingEmail = tab === "register" && successMessage !== null;
  /** Where the confirmation went, for "Resend email". */
  const [sentTo, setSentTo] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [resent, setResent] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const changeTab = (next: AuthTab) => {
    setTab(next);
    setError(null);
    setSuccessMessage(null);
    setEmail("");
    setPassword("");
    setShowPassword(false);
  };

  const typeEmail = (value: string) => {
    setEmail(value);
    setError(null);
    if (tab === "forgot-password") setSuccessMessage(null);
  };

  const typePassword = (value: string) => {
    setPassword(value);
    setError(null);
  };

  const handleResend = async () => {
    setError(null);
    setResent(false);
    setCooldown(RESEND_COOLDOWN);
    const { error: failed } = await resendConfirmation(sentTo);
    if (failed) setError("We couldn't resend it just now. Please try again in a little while.");
    else setResent(true);
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (!email.trim()) {
      setError("Please enter your email address");
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      setError("Please enter a valid email address");
      return;
    }

    setIsLoading(true);

    try {
      const result = await resetPassword(email.trim());

      if (result.error) {
        setError(authEmailError(result.error, "Failed to send reset email. Please try again."));
      } else {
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

    if (!email.trim() || !password.trim()) {
      setError("Please fill in all fields");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters");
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
        setSuccessMessage(next.message);
      } else {
        setEmail("");
        setPassword("");
        onSignedIn?.();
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
        setEmail("");
        setPassword("");
        onSignedIn?.();
      }
    } catch (err: unknown) {
      console.error("Error logging in:", err);
      setError("We couldn't log you in. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return {
    tab,
    setTab,
    changeTab,
    email,
    typeEmail,
    password,
    typePassword,
    showPassword,
    toggleShowPassword: () => setShowPassword(!showPassword),
    isLoading,
    error,
    successMessage,
    awaitingEmail,
    cooldown,
    resent,
    handleResend,
    handleForgotPassword,
    handleRegister,
    handleLogin,
  };
};

export type AuthFormState = ReturnType<typeof useAuthForm>;

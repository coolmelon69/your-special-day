// Authentication utilities using Supabase Auth

import { authStorageKey, supabase, isSupabaseAvailable } from "./supabaseClient";
import { savedAccount } from "./authUser";
import { pendingInvite } from "./arrival";
import { deviceStore } from "./guestProgress";
import type { User, Session, AuthError } from "@supabase/supabase-js";

export interface SignUpResult {
  user: User | null;
  /** Null when the email still has to be confirmed. */
  session: Session | null;
  error: AuthError | null;
}

export interface SignInResult {
  user: User | null;
  session: Session | null;
  error: AuthError | null;
}

/** Where the confirmation link lands: this site, which then says it worked (arrival.ts). */
const confirmRedirect = () => {
  const invite = pendingInvite();
  return `${window.location.origin}/?confirmed=1${invite ? `&invite=${invite}` : ""}`;
};

/** Send the confirmation email again. */
export const resendConfirmation = async (email: string): Promise<{ error: AuthError | null }> => {
  if (!isSupabaseAvailable() || !supabase) {
    return { error: { message: "Supabase is not available", status: 500 } as AuthError };
  }
  try {
    const { error } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: confirmRedirect() } });
    return { error };
  } catch (error) {
    console.error("Error resending the confirmation email:", error);
    return { error: error as AuthError };
  }
};

/**
 * Sign up a new user with email and password
 */
export const signUp = async (
  email: string,
  password: string
): Promise<SignUpResult> => {
  if (!isSupabaseAvailable() || !supabase) {
    return {
      user: null,
      session: null,
      error: { message: "Supabase is not available", status: 500 } as AuthError,
    };
  }

  try {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: confirmRedirect(),
      },
    });

    return {
      user: data.user,
      session: data.session,
      error,
    };
  } catch (error) {
    console.error("Error signing up:", error);
    return {
      user: null,
      session: null,
      error: error as AuthError,
    };
  }
};

/**
 * Sign in an existing user with email and password
 */
export const signIn = async (
  email: string,
  password: string
): Promise<SignInResult> => {
  if (!isSupabaseAvailable() || !supabase) {
    return {
      user: null,
      session: null,
      error: { message: "Supabase is not available", status: 500 } as AuthError,
    };
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    return {
      user: data.user,
      session: data.session,
      error,
    };
  } catch (error) {
    console.error("Error signing in:", error);
    return {
      user: null,
      session: null,
      error: error as AuthError,
    };
  }
};

/**
 * Sign out the current user
 */
export const signOut = async (): Promise<{ error: AuthError | null }> => {
  if (!isSupabaseAvailable() || !supabase) {
    return {
      error: { message: "Supabase is not available", status: 500 } as AuthError,
    };
  }

  try {
    const { error } = await supabase.auth.signOut();
    return { error };
  } catch (error) {
    console.error("Error signing out:", error);
    return { error: error as AuthError };
  }
};

/**
 * Get the current authenticated user, from the saved session. Every read and
 * write asks this first, so it must not be a trip to the server each time (that
 * held up the sign-in lock and made pages slow). The database checks the token
 * on every request anyway; checkCurrentUser below asks the server outright.
 */
export const getCurrentUser = async (): Promise<User | null> => {
  if (!isSupabaseAvailable() || !supabase) {
    return null;
  }

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return session?.user ?? null;
  } catch (error) {
    console.error("Error getting current user:", error);
    return null;
  }
};

/** Who this browser has saved as signed in, before anyone has been asked. */
export const accountOnDevice = (): User | null =>
  isSupabaseAvailable() ? savedAccount<User>(deviceStore(), authStorageKey) : null;

/**
 * Who is signed in, telling "nobody" apart from "couldn't ask". With no signal
 * the server can't be asked, and that must not sign anyone out.
 */
export const checkCurrentUser = async (): Promise<{ known: true; user: User | null } | { known: false }> => {
  if (!isSupabaseAvailable() || !supabase) return { known: true, user: null };
  try {
    const { data, error } = await supabase.auth.getUser();
    if (data.user) return { known: true, user: data.user };
    const status = error?.status;
    const refused = error?.name === "AuthSessionMissingError" || (!!status && status >= 400 && status < 500 && status !== 408 && status !== 429);
    return !error || refused ? { known: true, user: null } : { known: false };
  } catch (error) {
    console.error("Error checking who is signed in:", error);
    return { known: false };
  }
};

/**
 * Get the current session
 */
export const getCurrentSession = async (): Promise<Session | null> => {
  if (!isSupabaseAvailable() || !supabase) {
    return null;
  }

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return session;
  } catch (error) {
    console.error("Error getting current session:", error);
    return null;
  }
};

/**
 * Reset password for a user (sends password reset email)
 */
export const resetPassword = async (
  email: string
): Promise<{ error: AuthError | null }> => {
  if (!isSupabaseAvailable() || !supabase) {
    return {
      error: { message: "Supabase is not available", status: 500 } as AuthError,
    };
  }

  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });

    return { error };
  } catch (error) {
    console.error("Error resetting password:", error);
    return { error: error as AuthError };
  }
};

/**
 * Update password for a user (used after password reset)
 */
export const updatePassword = async (
  newPassword: string
): Promise<{ error: AuthError | null }> => {
  if (!isSupabaseAvailable() || !supabase) {
    return {
      error: { message: "Supabase is not available", status: 500 } as AuthError,
    };
  }

  try {
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });

    return { error };
  } catch (error) {
    console.error("Error updating password:", error);
    return { error: error as AuthError };
  }
};

/**
 * Listen to authentication state changes
 * Returns an unsubscribe function
 */
export const onAuthStateChange = (
  callback: (user: User | null) => void
): (() => void) => {
  if (!isSupabaseAvailable() || !supabase) {
    return () => {};
  }

  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((event, session) => {
    callback(session?.user ?? null);
  });

  return () => {
    subscription.unsubscribe();
  };
};




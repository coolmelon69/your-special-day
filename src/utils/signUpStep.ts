/**
 * What happens after someone presses Register, in words they can act on.
 *
 * The account needs its email confirmed before it can be used, so Supabase
 * answers with a user and no session. It gives the same answer for an address
 * that already has an account, and sends that one nothing. The message has to
 * be true for both and look the same for both, or it would tell a stranger
 * who has an account here.
 *
 * The link confirms the email but doesn't sign them in on this page
 * (detectSessionInUrl is off), so they're told to come back and log in.
 *
 * Import-free, so signUpStep.check.ts can run it under plain node.
 */

interface SignUpAnswer {
  user: unknown;
  session: unknown;
  error: { message?: string; code?: string; status?: number } | null;
}

export type SignUpStep = { kind: "signed-in" } | { kind: "check-email" | "error"; message: string };

const FAILED = "We couldn't create your account. Please try again.";

/** Sign-up and password-reset emails share Supabase's send limits. */
export const authEmailError = (
  { message = "", code }: { message?: string; code?: string },
  fallback: string,
): string => {
  // Asked twice within the minute. Supabase uses the same code for this one.
  const wait = /after (\d+) seconds?/i.exec(message);
  if (wait) return `Please wait ${wait[1]} seconds, then try again.`;
  // The project has sent all the emails it may for now.
  if (code === "over_email_send_rate_limit" || /email rate limit/i.test(message)) {
    return "We can't send any more emails right now. Please try again in about an hour.";
  }
  return message || fallback;
};

export const signUpStep = ({ user, session, error }: SignUpAnswer, email: string): SignUpStep => {
  if (error) return { kind: "error", message: authEmailError(error, FAILED) };
  if (!user) return { kind: "error", message: FAILED };
  if (session) return { kind: "signed-in" };
  return {
    kind: "check-email",
    message: `Check your email. If ${email} is new here, we've sent it a link. Tap the link to confirm your email. It opens Your Special Day, where you log in. If you can't find it, look in spam.`,
  };
};

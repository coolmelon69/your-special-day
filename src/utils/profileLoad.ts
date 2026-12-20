/**
 * Telling "this account has no profile yet" apart from "the profile read
 * failed". Both used to come back as null, so a network blip sent a set-up
 * trainer to first-time setup, and finishing setup saved a blank card over
 * their photo and styles.
 *
 * Client-free, so syncSafety.check.ts can run it under plain node.
 */

export type ProfileRead<P> = { ok: true; profile: P | null } | { ok: false };

/** What to show for a profile read: setup only when the row is really missing. */
export const profileGate = <P>(read: ProfileRead<P>): "onboarding" | "error" | "ready" => {
  if (!read.ok) return "error";
  return read.profile ? "ready" : "onboarding";
};

/** A refresh that failed keeps the profile already on screen. */
export const nextProfile = <P>(current: P | null, read: ProfileRead<P>): P | null =>
  read.ok ? read.profile : current;

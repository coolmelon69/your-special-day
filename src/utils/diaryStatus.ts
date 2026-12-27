/**
 * Which of its five faces the diary page shows. "empty" is a claim about
 * someone's diary, so it needs a read that finished, worked, and was theirs.
 *
 * No React, so diaryFirstLoad.check.ts can run it under plain node.
 */
export type DiaryStatus = "loading" | "signed-out" | "error" | "empty" | "entries";

export const diaryStatus = (read: {
  /** Has Supabase said who, if anyone, is signed in? */
  known: boolean;
  signedIn: boolean;
  count: number;
  /** No answer yet. */
  pending: boolean;
  /** Waiting for a connection before trying (again). */
  paused: boolean;
  /** Out of retries. */
  failed: boolean;
}): DiaryStatus => {
  if (!read.known) return "loading";
  if (!read.signedIn) return "signed-out";
  if (read.count > 0) return "entries";
  if (read.failed || (read.pending && read.paused)) return "error";
  return read.pending ? "loading" : "empty";
};

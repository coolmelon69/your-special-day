/**
 * Deleting your own account, from the browser's side.
 *
 * The password is asked for again, the delete-account function does the
 * deleting, and only then is this device cleared. The server decides whose
 * account goes from the sign-in, never from anything sent here.
 *
 * Supabase is handed in (or loaded late) so accountDeletion.check.ts can run
 * this under plain node.
 */

export type DeleteFailure = "confirm_missing" | "wrong_password" | "sign_in_again" | "not_finished";
export type DeleteOutcome = { ok: true } | { ok: false; reason: DeleteFailure };

export const DELETE_MESSAGES: Record<DeleteFailure, string> = {
  confirm_missing: "Type DELETE in the box to confirm.",
  wrong_password: "That password isn't right, so nothing was deleted.",
  sign_in_again: "That took a while. Type your password again and press delete.",
  not_finished:
    "We couldn't finish deleting your account, so it's still here. Some of your photos may already be gone. Please try again.",
};

/** The photo and settings databases the app keeps on this device. */
export const DEVICE_DATABASES = ["adventure-photos-db", "admin-data-db"] as const;

export interface AccountDeletionDeps {
  /** Signs in with the password and returns that account's id, or null. */
  signInAgain: (email: string, password: string) => Promise<string | null>;
  callServer: () => Promise<{ ok: true } | { ok: false; error: string }>;
  clearDevice: () => Promise<void>;
}

export interface DeleteRequest {
  userId: string;
  email: string;
  password: string;
  confirm: string;
}

export const isConfirmed = (typed: string): boolean => typed.trim().toUpperCase() === "DELETE";

export const deleteMyAccount = async (deps: AccountDeletionDeps, request: DeleteRequest): Promise<DeleteOutcome> => {
  if (!isConfirmed(request.confirm)) return { ok: false, reason: "confirm_missing" };

  const signedInAs = await deps.signInAgain(request.email, request.password);
  if (signedInAs !== request.userId) return { ok: false, reason: "wrong_password" };

  const answer = await deps.callServer();
  if (answer.ok === false) {
    return { ok: false, reason: answer.error === "sign_in_again" ? "sign_in_again" : "not_finished" };
  }

  // The account is gone whatever happens next, so say so.
  await deps.clearDevice().catch((error) => console.warn("Could not clear this device:", error));
  return { ok: true };
};

/** Forget everything the site saved in this browser, the sign-in included. `keep`: databases already emptied. */
export const clearThisDevice = async (
  local: Pick<Storage, "clear">,
  databases: Pick<IDBFactory, "deleteDatabase">,
  keep: string[] = [],
): Promise<void> => {
  local.clear();
  await Promise.all(
    DEVICE_DATABASES.filter((name) => !keep.includes(name)).map(
      (name) =>
        new Promise<void>((resolve) => {
          const request = databases.deleteDatabase(name);
          // Blocked means another tab has it open; it goes when that tab closes.
          request.onsuccess = request.onerror = request.onblocked = () => resolve();
        }),
    ),
  );
};

/** The real thing, wired to Supabase and this browser. */
export const browserDeps = async (): Promise<AccountDeletionDeps> => {
  const { supabase } = await import("./supabaseClient.ts");
  return {
    signInAgain: async (email, password) => {
      if (!supabase) return null;
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      return error ? null : (data.user?.id ?? null);
    },
    callServer: async () => {
      if (!supabase) return { ok: false, error: "not_finished" };
      const { data, error } = await supabase.functions.invoke("delete-account", { body: { confirm: "DELETE" } });
      if (!error && data?.status === "deleted") return { ok: true };
      // On a refusal the reason is in the response itself.
      const body = await (error as { context?: Response } | null)?.context?.json?.().catch(() => null);
      return { ok: false, error: typeof body?.error === "string" ? body.error : "not_finished" };
    },
    clearDevice: async () => {
      // Someone else who uses this phone may have photos that are only here: waiting
      // to be sent, or not developed yet. Then everything but those is emptied, and
      // the database itself stays.
      const { keepOnlyOthersWaiting } = await import("./photoStorage.ts");
      const { keepOnlyOthersRolls } = await import("./adminStorage.ts");
      const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
      const me = data.session?.user.id;
      const [photos, settings] = DEVICE_DATABASES;
      const keep: string[] = [];
      if (me && (await keepOnlyOthersWaiting(me).catch(() => false))) keep.push(photos);
      if (me && (await keepOnlyOthersRolls(me).catch(() => false))) keep.push(settings);
      await supabase?.auth.signOut({ scope: "local" }).catch(() => undefined);
      await clearThisDevice(window.localStorage, window.indexedDB, keep);
    },
  };
};

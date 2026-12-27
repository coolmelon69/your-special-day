/**
 * The rules for deleting an account. Pure: Supabase is handed in as
 * DeleteDeps, so handler.check.ts runs this file under plain node and index.ts
 * runs the same file inside Deno.
 *
 * Order matters. The photo files go first, while the account still exists, so
 * that if anything fails the person can sign in and try again. The database
 * half is one transaction (sql/2026-12-27-account-deletion.sql).
 */

/**
 * What happens to shared things the leaver added while linked. "handover": the
 * partner keeps them, without the leaver's photos. "remove": they go too.
 * If you change this, change the wording in src/utils/privacyPolicy.ts and
 * src/pages/DeleteAccountPage.tsx as well; privacyPolicy.check.ts will remind you.
 */
export type SharedMemoriesRule = "handover" | "remove";
export const SHARED_MEMORIES_RULE: SharedMemoriesRule = "handover";

/** The password has to have been typed this recently. */
export const RECENT_SIGN_IN_SECONDS = 10 * 60;

const PAGE = 1000;
const REMOVE_BATCH = 500;

export interface DeleteDeps {
  /** The account Supabase says this token belongs to, or null. */
  getUserId: (token: string) => Promise<string | null>;
  /** One level of the photo bucket. Throws if it can't be read. */
  listFolder: (path: string, offset: number, limit: number) => Promise<Array<{ name: string; isFolder: boolean }>>;
  removeFiles: (paths: string[]) => Promise<void>;
  /** The database half. Throws if nothing was deleted. */
  deleteData: (userId: string, rule: SharedMemoriesRule) => Promise<void>;
}

export interface DeleteResult {
  status: number;
  body: { status: "deleted" } | { error: "sign_in_required" | "sign_in_again" | "confirm_missing" | "not_finished" };
}

/** When the person last proved who they are, in seconds. A token refresh doesn't count. */
const lastSignIn = (token: string): number => {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    const times = (Array.isArray(payload.amr) ? payload.amr : [])
      .filter((m: { method?: unknown }) => m?.method !== "token_refresh")
      .map((m: { timestamp?: unknown }) => m?.timestamp)
      .filter((t: unknown): t is number => typeof t === "number");
    return times.length ? Math.max(...times) : 0;
  } catch {
    return 0;
  }
};

const allFiles = async (deps: DeleteDeps, folder: string): Promise<string[]> => {
  const files: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await deps.listFolder(folder, offset, PAGE);
    for (const { name, isFolder } of page) {
      if (isFolder) files.push(...(await allFiles(deps, `${folder}/${name}`)));
      else files.push(`${folder}/${name}`);
    }
    if (page.length < PAGE) return files;
  }
};

const removeAllFiles = async (deps: DeleteDeps, userId: string): Promise<void> => {
  const files = await allFiles(deps, userId);
  for (let i = 0; i < files.length; i += REMOVE_BATCH) {
    await deps.removeFiles(files.slice(i, i + REMOVE_BATCH));
  }
};

export const handleDeleteAccount = async (
  deps: DeleteDeps,
  { token, body, now }: { token: string; body: unknown; now: number },
): Promise<DeleteResult> => {
  // Only ever the caller. An id sent in the request is never read.
  const userId = token ? await deps.getUserId(token).catch(() => null) : null;
  if (!userId) return { status: 401, body: { error: "sign_in_required" } };
  if (now - lastSignIn(token) > RECENT_SIGN_IN_SECONDS) return { status: 403, body: { error: "sign_in_again" } };
  if ((body as { confirm?: unknown } | null)?.confirm !== "DELETE") {
    return { status: 400, body: { error: "confirm_missing" } };
  }

  try {
    await removeAllFiles(deps, userId);
    if ((await allFiles(deps, userId)).length > 0) throw new Error("some files are still there");
    await deps.deleteData(userId, SHARED_MEMORIES_RULE);
  } catch (err) {
    console.error("delete-account did not finish:", err);
    return { status: 500, body: { error: "not_finished" } };
  }

  // Another phone may have been uploading while this ran.
  await removeAllFiles(deps, userId).catch((err) => console.error("delete-account: last sweep failed:", err));
  return { status: 200, body: { status: "deleted" } };
};

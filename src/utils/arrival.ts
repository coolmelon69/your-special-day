/**
 * What the address said when the page opened: a link from one of our emails, or
 * a partner's invite link. Read once, before anything else touches the address.
 *
 * Import-free, so it can run under plain node.
 */

/** What an email link came to say. */
export type EmailLink = "confirmed" | "failed" | null;

const INVITE_KEY = "pending-invite";

const cleanInvite = (code: string) => code.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 6);

export const readEmailLink = (search: string, hash: string): EmailLink => {
  const query = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.replace(/^#/, ""));
  if (fragment.has("error_description") || fragment.has("error_code")) return "failed";
  if (query.has("confirmed") || fragment.get("type") === "signup") return "confirmed";
  return null;
};

/** The invite code from a link, kept until it's used so it survives the confirmation email. */
export const pendingInvite = (): string => {
  try {
    return cleanInvite(localStorage.getItem(INVITE_KEY) ?? "");
  } catch {
    return "";
  }
};

export const forgetInvite = (): void => {
  try {
    localStorage.removeItem(INVITE_KEY);
  } catch {
    // Nothing was kept.
  }
};

export const inviteLink = (origin: string, code: string): string => `${origin}/?invite=${cleanInvite(code)}`;

let emailLink: EmailLink = null;
let invited = false;

/** Called once from main.tsx. */
export const captureArrival = (): void => {
  const { pathname, search, hash } = window.location;
  // A reset link that lands on the front page still has to reach the reset form.
  if (pathname !== "/reset-password" && new URLSearchParams(hash.slice(1)).get("type") === "recovery") {
    window.history.replaceState(null, "", `/reset-password${hash}`);
    return;
  }
  if (pathname === "/reset-password") return;

  const code = cleanInvite(new URLSearchParams(search).get("invite") ?? "");
  if (code) {
    invited = true;
    try {
      localStorage.setItem(INVITE_KEY, code);
    } catch {
      // Private window: they can still type the code.
    }
  }
  emailLink = readEmailLink(search, hash);
  // Don't leave tokens or one-off words in the address bar.
  if (code || emailLink) window.history.replaceState(null, "", pathname);
};

/** Handed out once, so moving between pages doesn't say it again. */
export const takeArrival = () => {
  const taken = { emailLink, invited };
  emailLink = null;
  invited = false;
  return taken;
};

/**
 * Who is signed in on this tab, kept up to date.
 *
 * "Not known yet" and "nobody" are different answers. Treating them as one is
 * how a diary read before sign-in was kept as an empty diary.
 *
 * Client-free, so diaryFirstLoad.check.ts can run it under plain node. The
 * React side is hooks/useSignedInUser.ts.
 */
export type SignedIn = { known: boolean; id: string | null };

/** `listen` is called once, by the first reader, and stays for the tab's life. */
export const createSignedInStore = (
  listen: (onUser: (user: { id: string } | null) => void) => void,
) => {
  let current: SignedIn = { known: false, id: null };
  let listening = false;
  const readers = new Set<() => void>();

  return {
    get: (): SignedIn => current,
    subscribe: (reader: () => void): (() => void) => {
      readers.add(reader);
      if (!listening) {
        listening = true;
        listen((user) => {
          const id = user?.id ?? null;
          // Supabase reports the same account again on every token renewal.
          if (current.known && current.id === id) return;
          current = { known: true, id };
          readers.forEach((r) => r());
        });
      }
      return () => {
        readers.delete(reader);
      };
    },
  };
};

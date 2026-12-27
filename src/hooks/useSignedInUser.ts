import { useEffect, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { onAuthStateChange } from "@/utils/auth";
import { createSignedInStore, type SignedIn } from "@/utils/signedInUser";
import { isSupabaseAvailable } from "@/utils/supabaseClient";

const store = createSignedInStore((onUser) => {
  if (isSupabaseAvailable()) onAuthStateChange(onUser);
  else onUser(null);
});

export const useSignedInUser = (): SignedIn => useSyncExternalStore(store.subscribe, store.get);

/**
 * The signed-in account, for queries keyed `[root, <user id>, ...]`.
 *
 * The id in the key is what makes a sign-in read afresh and keeps one account's
 * answers from ever being shown to the next. Other accounts' answers are also
 * dropped, including any still on their way.
 */
export const useAccountQueries = (root: string): SignedIn => {
  const queryClient = useQueryClient();
  const account = useSignedInUser();

  useEffect(() => {
    if (!account.known) return;
    queryClient.removeQueries({
      queryKey: [root],
      predicate: (query) => query.queryKey[1] !== account.id,
    });
  }, [queryClient, root, account]);

  return account;
};

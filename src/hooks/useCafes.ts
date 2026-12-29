import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/utils/supabaseClient";
import { uniqueSlug } from "@/utils/cafeRanking";
import { applyScope, scopeColumns, type Scope } from "@/utils/coupleScope";
import { currentScope } from "@/utils/supabaseSync";
import type { CafeCategory, CafePlace, NewCafePlace } from "@/types/cafes";
import { useAdventure } from "@/contexts/AdventureContext";
import { useSignedInUser } from "@/hooks/useSignedInUser";
import { CAFE_PATIENCE_MS, cafeView, type CafeView } from "@/utils/cafeGuide";

/** Signed-in user id for query keys, so one account never sees another's cached cafes. */
const useCafeOwner = (): string | null => useAdventure().user?.id ?? null;

/** Fail after one more try, and right away with no signal, rather than wait unseen. */
const READ_OPTIONS = { retry: 1, networkMode: "always" } as const;

export const cafeKeys = {
  all: ["cafes"] as const,
  categories: ["cafes", "categories"] as const,
  places: ["cafes", "places"] as const,
};

/** Every data call goes through this so a missing env var fails loudly and once. */
const db = () => {
  if (!supabase) {
    throw new Error("Supabase is not configured — check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY");
  }
  return supabase;
};

/**
 * Cafés are part of the shared journey (sql/2026-08-09-cafes-couple-scope.sql),
 * so every read and write here carries the same predicate as stamps and photos:
 * couple-wide once linked, own rows while solo.
 *
 * Throwing when there's no scope is deliberate. Returning an empty list instead
 * would render a signed-out visitor an empty café page that looks like their
 * lists were wiped — the exact failure the couples spec calls out.
 *
 * ponytail: scope is resolved inside each queryFn rather than folded into the
 * query key. Linking happens on the onboarding/trainer-card screens with the
 * café pages unmounted, so the next visit refetches on mount anyway. Put the
 * couple id in the key if a link ever becomes possible while a café list is
 * on screen.
 */
const cafeScope = async (): Promise<Scope> => {
  const scope = await currentScope();
  if (!scope) {
    throw new Error("Sign in first. The café lists are tied to your account.");
  }
  return scope;
};

export const useCafeCategories = () => {
  const owner = useCafeOwner();
  return useQuery({
    ...READ_OPTIONS,
    queryKey: [...cafeKeys.categories, owner],
    enabled: !!owner,
    queryFn: async (): Promise<CafeCategory[]> => {
      const scope = await cafeScope();
      const { data, error } = await applyScope(
        db().from("cafe_categories").select("*"),
        scope
      )
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
};

/**
 * Every place in one query. The dataset is a couple's food list, not a
 * warehouse — fetching it whole keeps the index card stats free and avoids a
 * query per category.
 */
export const useAllCafePlaces = () => {
  const owner = useCafeOwner();
  return useQuery({
    ...READ_OPTIONS,
    queryKey: [...cafeKeys.places, owner],
    enabled: !!owner,
    queryFn: async (): Promise<CafePlace[]> => {
      const scope = await cafeScope();
      const { data, error } = await applyScope(db().from("cafe_places").select("*"), scope);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
};

export interface CafeLists {
  view: CafeView;
  categories: CafeCategory[];
  places: CafePlace[];
  retry: () => void;
}

/** Both lists for a café page, and what the page can show right now. */
export const useCafeLists = (): CafeLists => {
  const queryClient = useQueryClient();
  const { known } = useSignedInUser();
  const owner = useCafeOwner();
  const { data: categories, isError: categoriesFailed, refetch: readCategories } = useCafeCategories();
  const { data: places, isError: placesFailed, refetch: readPlaces } = useAllCafePlaces();
  const [tookTooLong, setTookTooLong] = useState(false);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    setTookTooLong(false);
    const timer = setTimeout(() => setTookTooLong(true), CAFE_PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [owner, tries]);

  const retry = useCallback(async () => {
    setTries((n) => n + 1);
    // A read that never came back is still going, and would be waited for again.
    await queryClient.cancelQueries({ queryKey: cafeKeys.all });
    void readCategories();
    void readPlaces();
  }, [queryClient, readCategories, readPlaces]);

  return {
    view: cafeView({
      known,
      signedIn: !!owner,
      loaded: !!categories && !!places,
      failed: categoriesFailed || placesFailed,
      tookTooLong,
    }),
    categories: categories ?? [],
    places: places ?? [],
    retry,
  };
};

/**
 * Writes need a session — the RLS policies match on couple_id or auth.uid().
 * Signed out, Postgres answers with its own wording, which means nothing to
 * anyone standing in a chip shop. Translate it once, here.
 */
const writeError = (message: string): Error =>
  /row-level security/i.test(message)
    ? new Error("Sign in first. Only signed-in accounts can change the lists.")
    : new Error(message);

export const useCreateCategory = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, icon }: { name: string; icon: string }): Promise<CafeCategory> => {
      const scope = await cafeScope();

      // Scoped, so the suffix is derived from this couple's slugs only — which
      // is what the per-scope unique index on (couple_id, slug) enforces. An
      // unscoped read here would invent "coffee-2" to dodge another couple's
      // invisible row.
      const { data: existing, error: readError } = await applyScope(
        db().from("cafe_categories").select("slug"),
        scope
      );
      if (readError) throw new Error(readError.message);

      const slug = uniqueSlug(
        name,
        (existing ?? []).map((row) => row.slug as string)
      );

      const { data, error } = await db()
        .from("cafe_categories")
        .insert({ name: name.trim(), slug, icon, ...scopeColumns(scope) })
        .select()
        .single();
      if (error) throw writeError(error.message);
      return data as CafeCategory;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: cafeKeys.categories }),
  });
};

export const useDeleteCategory = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (categoryId: string): Promise<void> => {
      const { error } = await db().from("cafe_categories").delete().eq("id", categoryId);
      if (error) throw writeError(error.message);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: cafeKeys.all }),
  });
};

/**
 * Insert or update one place. Optimistic: the row lands in the cache before the
 * network answers, so changing a rating never feels like a round trip.
 */
export const useSavePlace = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (place: NewCafePlace): Promise<CafePlace> => {
      const { id, ...fields } = place;
      const payload = { ...fields, name: fields.name.trim() };

      if (id) {
        const { data, error } = await db()
          .from("cafe_places")
          .update(payload)
          .eq("id", id)
          .select()
          .single();
        if (error) throw writeError(error.message);
        return data as CafePlace;
      }

      const { data, error } = await db()
        .from("cafe_places")
        .insert({ ...payload, ...scopeColumns(await cafeScope()) })
        .select()
        .single();
      if (error) throw writeError(error.message);
      return data as CafePlace;
    },
    onMutate: async (place) => {
      await queryClient.cancelQueries({ queryKey: cafeKeys.places });
      // Places are cached per signed-in user, so patch every cached list.
      const previous = queryClient.getQueriesData<CafePlace[]>({ queryKey: cafeKeys.places });
      if (place.id) {
        queryClient.setQueriesData<CafePlace[]>({ queryKey: cafeKeys.places }, (rows) =>
          rows?.map((row) =>
            // `id` is re-pinned from the row so the spread cannot widen it to
            // `string | undefined` — NewCafePlace declares it optional.
            row.id === place.id ? ({ ...row, ...place, id: row.id } as CafePlace) : row
          )
        );
      }
      return { previous };
    },
    onError: (_error, _place, context) => {
      context?.previous.forEach(([key, rows]) => queryClient.setQueryData(key, rows));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: cafeKeys.places }),
  });
};

export const useDeletePlace = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (place: CafePlace): Promise<void> => {
      const { error } = await db().from("cafe_places").delete().eq("id", place.id);
      if (error) throw writeError(error.message);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: cafeKeys.places }),
  });
};

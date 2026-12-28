import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef, ReactNode } from "react";
import { initialItinerary, type ItineraryItem, type Photo } from "@/components/TimelineSection";
import * as photoStorage from "@/utils/photoStorage";
import { getAllCustomStamps, getAllCustomCoupons, getAdminSettings, saveCustomStampsToIndexedDB, saveCustomCouponsToIndexedDB } from "@/utils/adminStorage";
import type { CustomStamp, CustomCoupon } from "@/types/admin";
import { saveStampPhoto, loadStampsProgressResult, loadCustomStampsResult, loadCustomCouponsResult, loadCheckpointPhotosResult, subscribeToStampsProgress, deleteCheckpointPhoto } from "@/utils/supabaseSync";
import { getCurrentUser, onAuthStateChange } from "@/utils/auth";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { deletePhotoFromStorage } from "@/utils/photoUpload";
import { loadProfileResult, createProfile, saveProfile, buySku, buyItem, redeemItem, type BuyItemResult, type Profile } from "@/utils/profile";
import { loadCoupleResult, type Couple } from "@/utils/couples";
import type { AdminAccount } from "@/utils/adminAccess";
import { rollDrop, type Drop } from "@/utils/pokeItems";
import { ITEM_LATER_NOTE, NO_ITEM_NOTE } from "@/utils/dropOffers";
import {
  photoReason,
  loadCoinRewards,
  rareChanceFrom,
  dropCoinsFrom,
} from "@/utils/coinRewards";
import { DEFAULT_TRAINER_CONFIG, type TrainerCardConfig } from "@/utils/trainerCard";
import { resolveCoupleSettings } from "@/utils/coupleSettings";
import { loadCoupleSettings } from "@/utils/supabaseSync";
import { loadClaimedGifts, giftToCoupon } from "@/utils/mysteryGifts";
import TrainerOnboarding from "@/components/TrainerOnboarding";
import LinkPartner from "@/components/LinkPartner";
import { buildJourney, pickActivePlan, withLegacyPlan, baseKeyForPlan, LEGACY_PLAN_ID, type DatePlan } from "@/utils/datePlans";
import { loadDatePlans } from "@/utils/datePlansSync";
import { getActivePlanId, setActivePlanId, activeCheckpointKey } from "@/utils/activePlan";
import { getSignedPhotoUrl, storagePathFromValue } from "@/utils/signedPhoto";
import { supabase as supabaseClient } from "@/utils/supabaseClient";
import { changedStops, markSynced, mergeRemoteProgress } from "@/utils/progressSync";
import { mergeCloudPhotos, photosToRetry } from "@/utils/photoMerge";
import type { PhotosState } from "@/utils/galleryView";
import { markUpNext } from "@/utils/upNext";
import { nextProfile, profileGate, type ProfileRead } from "@/utils/profileLoad";
import { nextAuthUser } from "@/utils/authUser";
import { syncCheckpointPhoto } from "@/utils/supabaseSync";
import { deviceStore, loadGuestProgress, saveGuestProgress, shouldSaveGuestProgress } from "@/utils/guestProgress";
import { applyPendingStamps, keepUnsyncedPhotos, pendingPhotoIds } from "@/utils/offlineQueue";
import {
  loadQueue,
  queueOp,
  dropQueuedStamps,
  flushOfflineQueue,
  subscribeOfflineQueue,
  currentStatus,
  awardCoinsOrQueue,
  claimDropOrQueue,
  refreshDropOffers,
  opId,
  placeOf,
  type OfflineStatus,
} from "@/utils/offlineSync";

// localStorage key for saving progress
const STORAGE_KEY = "birthday-adventure-progress";

// Each date plan keeps its own local copy; the original plan keeps the old key.
const itineraryStorageKey = (): string => {
  const planId = getActivePlanId();
  return planId === LEGACY_PLAN_ID ? STORAGE_KEY : `${STORAGE_KEY}:${planId}`;
};

/** Listener the provider registers so it can show which plan is live. */
let onLivePlanResolved: ((plan: DatePlan) => void) | null = null;

/**
 * The one place the journey is assembled: pick the live date plan, point the
 * checkpoint keys at it, and build its stops in its order. Every load path
 * (first load, realtime reload, cloud reload, reset) goes through here.
 */
const resolveLiveJourney = async (customStamps: CustomStamp[]): Promise<ItineraryItem[]> => {
  let settings: { stampOrder?: string[]; disabledDefaultStamps?: string[] } = {};
  try {
    settings = await getAdminSettings();
  } catch (settingsError) {
    console.warn("Could not load admin settings, using defaults:", settingsError);
  }
  const { plans: saved, liveId } = await loadDatePlans();
  const plans = withLegacyPlan(saved, settings);
  const plan = pickActivePlan(plans, liveId) ?? plans[0];
  setActivePlanId(plan.id);
  onLivePlanResolved?.(plan);
  return buildJourney({ defaults: initialItinerary, customStamps, plan }) as ItineraryItem[];
};

/** Only the live plan's photos; other plans keep theirs for when they're live again. */
const photosForLivePlan = (all: Photo[]): Photo[] =>
  all.filter((photo) => baseKeyForPlan({ id: getActivePlanId() }, photo.checkpointId) !== null);

const saveItineraryToStorage = (itinerary: ItineraryItem[]): void => {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return;
    }
    
    localStorage.setItem(itineraryStorageKey(), JSON.stringify(itinerary));
  } catch (error) {
    console.error("Error saving itinerary to localStorage:", error);
    // Handle quota exceeded error gracefully
    if (error instanceof DOMException && error.name === "QuotaExceededError") {
      console.warn("localStorage quota exceeded, progress not saved");
    }
  }
};

/** What the reveal shows: an item, or a line saying why there is none. */
export type ClaimedDrop = { drop: Drop | null; note: string | null };

interface AdventureContextType {
  itineraryState: ItineraryItem[];
  setItineraryState: React.Dispatch<React.SetStateAction<ItineraryItem[]>>;
  photos: Photo[];
  addPhoto: (checkpointId: string, photoData: Omit<Photo, "id" | "timestamp">) => Promise<void>;
  upsertPhoto: (photo: Photo) => Promise<void>;
  getPhotosByCheckpoint: (checkpointId: string) => Promise<Photo[]>;
  getAllPhotos: () => Promise<Photo[]>;
  deletePhoto: (photoId: string) => Promise<void>;
  refreshPhotos: () => Promise<void>;
  coupons: Array<{ id: number | string; title: string; description: string; emoji: string; color: string; requiredStamps: number; category?: string; priceCoins?: number }>;
  refreshCoupons: () => Promise<void>;
  reloadStampsFromCloud: () => Promise<void>;
  /** Resolves false when the photos couldn't be read. */
  reloadPhotosFromCloud: () => Promise<boolean>;
  /** How this account's photos are coming along. "ready" when signed out. */
  photosState: PhotosState;
  /** The date plan the journey is showing; null until the first load picks it. */
  livePlan: DatePlan | null;
  user: SupabaseUser | null;
  profile: Profile | null;
  /** The signed-in trainer's couple row, null while solo. Loaded alongside the
   *  profile so `LinkPartner` and other consumers can react to link state. */
  couple: Couple | null;
  /** Who is signed in and whose date they see, for deciding who may open the admin page. */
  adminAccount: AdminAccount;
  /** Read the couple again after `adminAccount.failed`. */
  retryAccount: () => void;
  /** There is a partner. An invite nobody has used yet doesn't count. */
  isLinked: boolean;
  /** Re-read the couple row after linking. Every shared read resolves its own
   *  scope from `profiles.couple_id`, so the data follows on the next fetch —
   *  this is what tells the UI to stop offering the link form. */
  refreshCouple: () => Promise<void>;
  /** Patch the signed-in trainer's profile (team, photo, …). Resolves false if the write failed. */
  updateProfile: (patch: Partial<Omit<Profile, "userId" | "createdAt" | "items" | "coins" | "purchases">>) => Promise<boolean>;
  /** Roll and bank a checkpoint's item + coins. Idempotent per `source`. */
  claimDrop: (source: string, title: string, index: number, isFinale: boolean) => Promise<ClaimedDrop>;
  /** Buy a shop cosmetic. False means unaffordable or already owned — nothing charged. */
  purchase: (sku: string) => Promise<boolean>;
  /** Buy a Poké item off the shop shelf. False = short on coins, or already in the bag. */
  purchaseItem: (slug: string, qty?: number) => Promise<BuyItemResult>;
  /** Cash in a bag item's real-life coupon. Keyed by `OwnedItem.source`. */
  redeemBagItem: (source: string) => Promise<boolean>;
  /** Claim a non-drop coin payout (a level tier, a checkpoint photo). Resolves
   *  what was actually paid — 0 when it was already settled, which is the
   *  common case. Safe to call speculatively; see `src/utils/coinRewards.ts`. */
  claimReward: (reason: string) => Promise<number>;
  /** Re-read the balance and bag after something outside this context changed
   *  them — a mystery gift paying its coins, for one. No-op when signed out. */
  refreshProfile: () => Promise<void>;
  /** Weak signal mode: what's saved on this phone and still waiting to sync. */
  offlineStatus: OfflineStatus;
  /** Try to send what's waiting now. Resolves how many items are still waiting. */
  flushOffline: () => Promise<number>;
  /** Queue a photo whose upload failed, so it uploads once the signal comes back. */
  queuePhotoUpload: (photo: Photo, stampKey: string) => void;
  /** Admin escape hatch: grant coins to the signed-in trainer's balance. False means nothing changed. */
  /** The couple's switch: trainer card onboarding + /trainer-card page. */
  trainerCardEnabled: boolean;
  setTrainerCardEnabled: (enabled: boolean) => void;
  /** The site lock: require the site-wide password lockscreen. */
  siteLockEnabled: boolean;
  /** The same toggle, but `null` until it has loaded — for the site gate. */
  siteLockSetting: boolean | null;
  /** The couple's XP weights + rank ladder. */
  trainerConfig: TrainerCardConfig;
  /** False until the couple's own ranks are in: before that they read as the standard ones. */
  trainerConfigReady: boolean;
  setTrainerConfig: (config: TrainerCardConfig) => void;
}

const AdventureContext = createContext<AdventureContextType | undefined>(undefined);

type CouponType = {
  id: number | string;
  title: string;
  description: string;
  emoji: string;
  color: string;
  requiredStamps: number;
  category?: string;
  priceCoins?: number;
};

export const AdventureProvider = ({ children }: { children: ReactNode }) => {
  // Always start with the fresh initial itinerary. An account's stamps come from
  // Supabase; a signed-out person's come from this phone (guestProgress.ts) once
  // we know nobody is signed in.
  const [itineraryState, setItineraryState] = useState<ItineraryItem[]>(initialItinerary);
  
  // Photos state
  const [photos, setPhotos] = useState<Photo[]>([]);

  // Whose photos the cloud has answered for, and whether it could read them.
  const [photosRead, setPhotosRead] = useState<{ userId: string; ok: boolean } | null>(null);

  // Which saved date plan is live. Set by resolveLiveJourney on every load.
  const [livePlan, setLivePlan] = useState<DatePlan | null>(null);
  useEffect(() => {
    onLivePlanResolved = setLivePlan;
    return () => {
      onLivePlanResolved = null;
    };
  }, []);
  
  // Coupons state - initialize with defaults
  const [coupons, setCoupons] = useState<CouponType[]>(() => [
    {
      id: 1,
      title: "Free Zoo Negara Entry",
      description: "A fun day exploring the zoo together!",
      emoji: "🦁",
      color: "from-pink-400 to-rose-500",
      requiredStamps: 1,
      category: "adventure",
    },
    {
      id: 2,
      title: "Dinner Choice",
      description: "Pick any restaurant, my treat!",
      emoji: "🍽️",
      color: "from-amber-400 to-orange-500",
      requiredStamps: 2,
      category: "romantic",
    },
    {
      id: 3,
      title: "Movie Pick",
      description: "You choose the movie, no complaints!",
      emoji: "🎬",
      color: "from-purple-400 to-indigo-500",
      requiredStamps: 3,
      category: "romantic",
    },
  ]);

  // User auth state
  const [user, setUser] = useState<SupabaseUser | null>(null);
  /** False until we've heard whether anyone is signed in: `user` is null before that too. */
  const [authChecked, setAuthChecked] = useState(false);
  /** The list on screen is this phone's signed-out one, so it may be saved as that. */
  const [guestStopsShown, setGuestStopsShown] = useState(false);
  // Who is signed in right now, for a load that finishes after they've left.
  const signedInAsRef = useRef<string | null>(null);
  signedInAsRef.current = user?.id ?? null;
  const stillSignedInAs = useCallback((userId: string) => signedInAsRef.current === userId, []);

  // Trainer profile state (drives first-login onboarding gate)
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileChecked, setProfileChecked] = useState(false);
  const [isSubmittingProfile, setIsSubmittingProfile] = useState(false);
  /** The last profile read failed (not "no profile"): show a retry, never setup. */
  const [profileLoadFailed, setProfileLoadFailed] = useState(false);
  /** Bumped by the retry button to read the profile again. */
  const [profileRetry, setProfileRetry] = useState(0);
  /** Setup couldn't save: shown on the setup screen so it isn't a silent dead end. */
  const [onboardingError, setOnboardingError] = useState<string | null>(null);
  /** Shown once, straight after the profile row is created — the earliest
   *  point `redeem_invite` can succeed. Not persisted: skipping it is meant to
   *  be free, and the trainer card page carries the same form afterwards. */
  const [showPartnerPrompt, setShowPartnerPrompt] = useState(false);

  // Couple state — null while solo. Read-only here; linking itself happens in
  // LinkPartner via `redeemInvite`, this just reflects the result.
  const [couple, setCouple] = useState<Couple | null>(null);
  /** Whose couple `couple` is. Until it's the signed-in account, null means "not read yet". */
  const [coupleCheckedFor, setCoupleCheckedFor] = useState<string | null>(null);
  /** Whose couple couldn't be read, after a few tries. */
  const [coupleFailedFor, setCoupleFailedFor] = useState<string | null>(null);
  const [coupleRetry, setCoupleRetry] = useState(0);

  // The couple's own switch for the trainer card. Starts null (unknown) so the
  // onboarding gate never flashes before the setting has loaded.
  const [trainerCardEnabled, setTrainerCardEnabled] = useState<boolean | null>(null);

  // Global admin switch for the site-wide password lockscreen. Starts null
  // (unknown) and defaults to true (locked) below so a slow load never
  // exposes the site before the setting is confirmed off.
  const [siteLockEnabled, setSiteLockEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    getAdminSettings()
      .then((settings) => setSiteLockEnabled(settings.siteLockEnabled ?? true))
      .catch(() => setSiteLockEnabled(true));
  }, []);

  // The couple's own levelling config (XP weights + rank ladder), or the
  // standard one while they haven't changed it.
  const [trainerConfig, setTrainerConfig] = useState<TrainerCardConfig>(DEFAULT_TRAINER_CONFIG);
  const [trainerConfigReady, setTrainerConfigReady] = useState(false);

  // Both belong to whoever is signed in, so another person signing in here
  // starts over. Linking a partner reloads the page.
  useEffect(() => {
    let cancelled = false;
    setTrainerCardEnabled(null);
    setTrainerConfig(DEFAULT_TRAINER_CONFIG);
    setTrainerConfigReady(false);
    loadCoupleSettings().then(async (couple) => {
      // Couldn't be read: this device's last copy of the switch will do.
      const settings = couple.ok
        ? resolveCoupleSettings(couple.row, null)
        : { trainerConfig: DEFAULT_TRAINER_CONFIG, trainerCardEnabled: (await getAdminSettings()).trainerCardEnabled ?? true };
      if (cancelled) return;
      setTrainerConfig(settings.trainerConfig);
      setTrainerConfigReady(couple.ok);
      setTrainerCardEnabled(settings.trainerCardEnabled);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  // Track if initial load from Supabase has completed to prevent infinite loops
  const hasLoadedFromSupabase = useRef(false);
  // Track the initial state to detect if changes are from user actions vs initial load
  // ("initial" is historical: this is the baseline, the list as last written
  // to or read from the cloud. Stops that differ from it are waiting to sync.)
  const initialItineraryStateRef = useRef<ItineraryItem[]>(initialItinerary);

  /**
   * Take in a fresh progress list from the cloud without dropping this
   * phone's unsynced check-ins (see progressSync.ts).
   */
  const applyRemoteProgress = useCallback((remote: ItineraryItem[]) => {
    const baseline = initialItineraryStateRef.current;
    initialItineraryStateRef.current = [...remote];
    setItineraryState((local) => {
      const merged = mergeRemoteProgress(remote, local, baseline, activeCheckpointKey);
      const defaultPortion = merged.slice(0, initialItinerary.length);
      if (defaultPortion.length === initialItinerary.length) {
        saveItineraryToStorage(defaultPortion);
      }
      return merged;
    });
  }, []);

  // Initialize user auth state and listen for changes
  useEffect(() => {
    // Get initial user. Same account, same object (see authUser.ts).
    getCurrentUser().then((initialUser) => {
      setUser((previousUser) => nextAuthUser(previousUser, initialUser));
      setAuthChecked(true);
    });

    // Subscribe to auth changes
    const unsubscribe = onAuthStateChange((authUser) => {
      setUser((previousUser) => {
        const previousUserId = previousUser?.id ?? null;
        const nextUserId = authUser?.id ?? null;
        const userChanged = previousUserId !== nextUserId;

        // The hourly token refresh reports the same account as a new object.
        // Keeping the old object stops every [user] effect from reloading
        // (and dropping check-ins that haven't synced yet).
        if (!userChanged) return nextAuthUser(previousUser, authUser);

        // A different account (or sign-in / sign-out): load afresh.
        hasLoadedFromSupabase.current = false;

        // Safety reset: ensure no per-user data bleeds across accounts
        if (userChanged) {
          // Clear per-user caches (fire-and-forget)
          saveCustomStampsToIndexedDB([]).catch((err) =>
            console.warn("Failed to clear custom stamps cache on user change:", err)
          );
          saveCustomCouponsToIndexedDB([]).catch((err) =>
            console.warn("Failed to clear custom coupons cache on user change:", err)
          );
          photoStorage.clearAllPhotos().catch((err) =>
            console.warn("Failed to clear photos cache on user change:", err)
          );

          // Reset in-memory state immediately (prevents old user UI flash)
          setPhotos([]);
          setCoupons([]);
          setGuestStopsShown(false);
          setItineraryState(initialItinerary);
          initialItineraryStateRef.current = [...initialItinerary];
        }
        
        // If user logged out, reset to defaults (fresh initial itinerary)
        if (previousUser && !authUser) {
          console.log("User logged out - resetting to defaults");
          setItineraryState(initialItinerary);
          // Coupons will be refreshed automatically via the useEffect that depends on user
        }
        
        return authUser;
      });
      setAuthChecked(true);
    });

    return () => {
      unsubscribe();
    };
  }, []);

  // Nobody signed in: put this phone's signed-out stamps back on the journey.
  useEffect(() => {
    if (!authChecked) return;
    if (user) {
      setGuestStopsShown(false);
      return;
    }
    setItineraryState(loadGuestProgress(deviceStore(), initialItinerary));
    setGuestStopsShown(true);
  }, [authChecked, user]);

  // Load trainer profile whenever the signed-in user changes.
  // Presence of a `profiles` row (not localStorage) gates first-login onboarding,
  // so this works correctly across devices/browsers for the same account.
  useEffect(() => {
    if (!user) {
      setProfile(null);
      setProfileChecked(false);
      return;
    }

    let cancelled = false;
    setProfileChecked(false);
    setProfileLoadFailed(false);
    // A failed read is retried a few times before the retry message shows. It
    // is never taken as "no profile": that used to send a set-up trainer to
    // first-time setup, which then saved a blank card over theirs.
    const readProfile = async () => {
      let read: ProfileRead<Profile> = { ok: false };
      for (let attempt = 0; attempt < 3 && !cancelled; attempt++) {
        if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
        read = await loadProfileResult(user.id);
        if (read.ok) break;
      }
      if (cancelled) return;
      if (read.ok) {
        setProfile(read.profile);
        setProfileChecked(true);
      } else {
        setProfileLoadFailed(true);
      }
    };
    readProfile();

    return () => {
      cancelled = true;
    };
  }, [user, profileRetry]);

  // Whose date this is. "Couldn't read it" is never taken as "no partner": that
  // would open the admin page to a partner with a weak signal.
  useEffect(() => {
    if (!user) {
      setCouple(null);
      setCoupleCheckedFor(null);
      setCoupleFailedFor(null);
      return;
    }
    let cancelled = false;
    setCoupleFailedFor(null);
    const readCouple = async () => {
      for (let attempt = 0; attempt < 3 && !cancelled; attempt++) {
        if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
        const read = await loadCoupleResult(user.id);
        if (cancelled) return;
        if (read.ok === true) {
          setCouple(read.couple);
          setCoupleCheckedFor(user.id);
          return;
        }
      }
      if (!cancelled) setCoupleFailedFor(user.id);
    };
    readCouple();
    return () => {
      cancelled = true;
    };
  }, [user, coupleRetry, profileRetry]);

  // With no partner yet, look again whenever they come back to the page: they
  // may have joined someone on their phone, or their partner may have used the
  // code. A failed look changes nothing, so nothing half typed is lost.
  const coupleKnown = coupleCheckedFor !== null && coupleCheckedFor === user?.id;
  const coupleFailed = coupleFailedFor !== null && coupleFailedFor === user?.id && !coupleKnown;
  const waitingForPartner = (coupleKnown || coupleFailed) && !couple?.partnerId;
  useEffect(() => {
    if (!waitingForPartner || !user) return;
    let cancelled = false;
    let looking = false;
    const lookAgain = async () => {
      if (looking || document.visibilityState === "hidden") return;
      looking = true;
      const read = await loadCoupleResult(user.id);
      looking = false;
      if (cancelled || read.ok === false) return;
      setCouple(read.couple);
      setCoupleCheckedFor(user.id);
      // They joined someone else's date: everything on this page was their own.
      if (coupleKnown && read.couple?.partnerId === user.id) window.location.reload();
    };
    window.addEventListener("focus", lookAgain);
    document.addEventListener("visibilitychange", lookAgain);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", lookAgain);
      document.removeEventListener("visibilitychange", lookAgain);
    };
  }, [waitingForPartner, coupleKnown, user]);

  /** Re-read the profile; a failed read keeps the one on screen (profileLoad.ts). */
  const refetchProfile = useCallback(async (userId: string) => {
    const read = await loadProfileResult(userId);
    setProfile((current) => nextProfile(current, read));
  }, []);

  // Shared-table reads and writes resolve their own scope inside
  // src/utils/supabaseSync.ts via `currentScope()` — couple-wide once linked,
  // solo otherwise. This context deliberately doesn't pass an id down for them;
  // see src/utils/coupleScope.ts for the single predicate both the client and
  // the RLS policies follow.

  // Load custom stamps, merge with defaults, then sync from Supabase
  // Only run once when user becomes available, not on every user change
  useEffect(() => {
    // Skip if already loaded or no user
    if (hasLoadedFromSupabase.current || !user) {
      console.log("Load effect skipped - hasLoaded:", hasLoadedFromSupabase.current, "user:", !!user);
      return;
    }

    console.log("Load effect running - loading from Supabase");

    const loadCustomStamps = async () => {
      try {
        
        // Load custom stamps ONLY if user is authenticated
        // When logged out, show only default stamps
        let customStamps: any[] = [];
        if (user) {
          try {
            if (!hasLoadedFromSupabase.current) {
              // Load from Supabase and sync to IndexedDB (even if empty to clear stale cache)
              const stampsResult = await loadCustomStampsResult();
              if (stampsResult.ok) {
                await saveCustomStampsToIndexedDB(stampsResult.data);
                customStamps = stampsResult.data;
              } else {
                // Supabase error/unavailable -> fallback to IndexedDB
                customStamps = await getAllCustomStamps();
              }
            } else {
              // Load from IndexedDB
              customStamps = await getAllCustomStamps();
            }
          } catch (customError) {
            console.warn("Could not load custom stamps:", customError);
            // Try to load from IndexedDB as fallback
            try {
              customStamps = await getAllCustomStamps();
            } catch (fallbackError) {
              console.warn("Could not load custom stamps from IndexedDB:", fallbackError);
            }
          }
        } else {
          // User not logged in - don't load custom stamps
          console.log("User not logged in - showing default stamps only");
        }

        /* An admin has pulled these. Dropped before anything downstream sees
           them, so a hidden stamp is absent from the order, the map and the
           check-in, not merely greyed out. Deleting stays a separate, harsher
           button in the panel. */
        customStamps = customStamps.filter((stamp) => !stamp.hidden);
        // Build the live date plan's journey: its stops, its order, its exclusions.
        const mergedItinerary = await resolveLiveJourney(customStamps);

        // Load from Supabase and merge (Supabase takes precedence - last-write-wins)
        // Only load if user is authenticated
        if (user) {
          // User is authenticated - load from Supabase
          if (!hasLoadedFromSupabase.current) {
            try {
              console.log("Loading stamps progress from Supabase for user:", user.email);
              // Weak signal: when progress can't be read, show the plan with
              // whatever is still waiting on this phone rather than nothing.
              const loaded = await loadStampsProgressResult(mergedItinerary);
              if (!stillSignedInAs(user.id)) return;
              const supabaseItinerary = applyPendingStamps<ItineraryItem>(
                loaded.ok ? loaded.data : mergedItinerary,
                loadQueue(user.id),
                activeCheckpointKey
              );
              console.log("Loaded stamps from Supabase, applying state. Found", supabaseItinerary.length, "stamps");
              
              // Set flag BEFORE setting state to prevent other effects from interfering
              hasLoadedFromSupabase.current = true;
              
              // Update the initial state ref to the loaded state BEFORE setting state
              // This ensures sync effect knows this is the baseline
              initialItineraryStateRef.current = [...supabaseItinerary];
              
              // Use functional update to ensure we're setting the correct state
              setItineraryState(() => {
                console.log("Setting state from Supabase load");
                return supabaseItinerary;
              });
            } catch (error) {
              console.error("Error loading from Supabase, using local data:", error);
              if (!stillSignedInAs(user.id)) return;
              // Only set flag on error too, so we don't retry endlessly
              hasLoadedFromSupabase.current = true;
              initialItineraryStateRef.current = [...mergedItinerary];
              setItineraryState(mergedItinerary);
            }
          } else {
            // Already loaded from Supabase - DO NOT update state
            // This prevents overwriting user changes
            console.log("Already loaded from Supabase - skipping to preserve user changes");
          }
        } else {
          // No user yet - don't set state (keep initial state)
          // When user becomes available, we'll load from Supabase
          console.log("No user yet, keeping initial state");
        }
      } catch (error) {
        console.error("Error loading custom stamps:", error);
        if (!stillSignedInAs(user.id)) return;
        // On error, try to load settings and use fresh defaults (respecting disabled stamps)
        try {
          const settings = await getAdminSettings();
          const disabledTitles = settings.disabledDefaultStamps || [];
          const fallbackItinerary = initialItinerary.filter(
            (stamp) => !disabledTitles.includes(stamp.title)
          );
          setItineraryState(fallbackItinerary.length > 0 ? fallbackItinerary : []);
        } catch (fallbackError) {
          console.error("Error in fallback, using empty array:", fallbackError);
          // Last resort - empty array (respects admin decision to hide all)
          setItineraryState([]);
        }
      }
    };

    loadCustomStamps();
  }, [user, stillSignedInAs]); // Only run when user changes from null to a user (initial load)

  // Debounce timer for Supabase sync
  const syncTimerRef = useRef<NodeJS.Timeout | null>(null);
  
  // Realtime subscription cleanup ref
  const unsubscribeStampsRef = useRef<(() => void) | null>(null);

  // Subscribe to realtime stamps progress changes
  useEffect(() => {
    if (!user) {
      // Unsubscribe if user logs out
      if (unsubscribeStampsRef.current) {
        unsubscribeStampsRef.current();
        unsubscribeStampsRef.current = null;
      }
      return;
    }

    // Subscribe to realtime changes
    console.log("Setting up realtime subscription for stamps progress");
    // Scope the realtime filter the same way the read/write paths in
    // supabaseSync.ts do: couple-wide once linked (a partner's write may
    // carry their own user_id, not ours), user-scoped while solo.
    const unsubscribe = subscribeToStampsProgress({ coupleId: couple?.id ?? null, userId: user.id }, async () => {
      console.log("Realtime stamps update received, reloading...");
      
      try {
        // Reload stamps similar to how we do in the initial load
        // Load custom stamps
        let customStamps: any[] = [];
        try {
          const stampsResult = await loadCustomStampsResult();
          if (stampsResult.ok) {
            await saveCustomStampsToIndexedDB(stampsResult.data);
            customStamps = stampsResult.data;
          } else {
            customStamps = await getAllCustomStamps();
          }
        } catch (customError) {
          console.warn("Could not load custom stamps:", customError);
          try {
            customStamps = await getAllCustomStamps();
          } catch (fallbackError) {
            console.warn("Could not load custom stamps from IndexedDB:", fallbackError);
          }
        }

        /* An admin has pulled these. Dropped before anything downstream sees
           them, so a hidden stamp is absent from the order, the map and the
           check-in, not merely greyed out. Deleting stays a separate, harsher
           button in the panel. */
        customStamps = customStamps.filter((stamp) => !stamp.hidden);
        // Same plan-aware journey as the initial load (this path used to drop the admin order).
        const mergedItinerary = await resolveLiveJourney(customStamps);

        // Load progress from Supabase. A failed read (weak signal) keeps what's on
        // screen; stamps waiting on this phone stay shown, and check-ins this phone
        // hasn't written yet are kept (they're written on the next sync).
        const loaded = await loadStampsProgressResult(mergedItinerary);
        if (!loaded.ok) return;
        if (!stillSignedInAs(user.id)) return;
        applyRemoteProgress(
          applyPendingStamps<ItineraryItem>(loaded.data, loadQueue(user.id), activeCheckpointKey)
        );
      } catch (error) {
        console.error("Error reloading stamps from realtime update:", error);
      }
    });

    unsubscribeStampsRef.current = unsubscribe;

    // Cleanup on unmount or user change
    return () => {
      if (unsubscribeStampsRef.current) {
        unsubscribeStampsRef.current();
        unsubscribeStampsRef.current = null;
      }
    };
    // `couple?.id` is included so linking re-establishes the subscription on
    // the couple-scoped filter instead of staying pinned to the pre-link
    // user-scoped one until a hard refresh.
  }, [user, couple?.id, applyRemoteProgress, stillSignedInAs]);

  // Save to localStorage and sync to Supabase whenever itineraryState changes.
  //
  // Only the stops that changed since the last sync (or cloud load) are
  // written. Writing the whole list let a phone with a stale list un-check
  // stops the partner had checked in the meantime.
  useEffect(() => {
    // Only save the default stamps portion (first N items matching initialItinerary length)
    const defaultPortion = itineraryState.slice(0, initialItinerary.length);
    if (defaultPortion.length === initialItinerary.length) {
      // Always save to localStorage (immediate, always succeeds)
      saveItineraryToStorage(defaultPortion);
    }

    if (shouldSaveGuestProgress({ signedIn: !!user, guestStopsShown })) saveGuestProgress(deviceStore(), itineraryState);

    // Only sync once signed in and the first cloud load has set the baseline,
    // so the starting list is never written over the cloud's.
    if (!user || !hasLoadedFromSupabase.current) {
      return;
    }

    if (changedStops(initialItineraryStateRef.current, itineraryState, activeCheckpointKey).length === 0) {
      return;
    }

    // Debounce Supabase sync (500ms delay to avoid too many requests)
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
    }

    syncTimerRef.current = setTimeout(async () => {
      // Work out the changes when the timer fires: a cloud reload may have
      // moved the baseline during the wait.
      const stateToSync = [...itineraryState];
      const baseline = initialItineraryStateRef.current;
      const changes = changedStops(baseline, stateToSync, activeCheckpointKey);
      if (changes.length === 0) return;

      /* Weak signal mode: a newly collected stop is saved on this phone first
         and sent on its own (with the next stop it makes active), so it is
         never lost offline. A new photo on a stop is saved by itself. Resets
         are the admin page's, and it writes those. */
      const before = new Map(baseline.map((item) => [activeCheckpointKey(item), item] as const));
      const queued: ItineraryItem[] = [];
      const queuedNextKeys = new Set<string>();
      const uncollected: string[] = [];
      for (const item of changes) {
        const key = activeCheckpointKey(item);
        const was = before.get(key);
        if (item.isPast && !was?.isPast) {
          const index = stateToSync.findIndex((stop) => activeCheckpointKey(stop) === key);
          const next = index >= 0 ? stateToSync[index + 1] : undefined;
          const nextKey = next && next.isActive && !next.isPast ? activeCheckpointKey(next) : undefined;
          if (nextKey) queuedNextKeys.add(nextKey);
          queueOp(user.id, {
            id: opId("stamp", key),
            kind: "stamp",
            stampKey: key,
            checkedAt: item.checkedAt || new Date().toISOString(),
            ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
            ...(nextKey ? { nextKey } : {}),
            place: placeOf(key),
            at: Date.now(),
            attempts: 0,
          });
          queued.push(item);
        } else if (!item.isPast && was?.isPast) {
          uncollected.push(key);
        }
      }
      // The next stop made active by a queued stamp goes with that stamp.
      for (const item of changes) {
        if (!item.isPast && queuedNextKeys.has(activeCheckpointKey(item))) queued.push(item);
      }
      const queuedKeys = new Set(queued.map(activeCheckpointKey));
      const direct = changes.filter((item) => !queuedKeys.has(activeCheckpointKey(item)));

      // A reset stop must not come back from the queue.
      if (uncollected.length > 0) dropQueuedStamps(user.id, uncollected);
      // Queued stops are now the queue's job, so they join the baseline.
      if (queued.length > 0) {
        initialItineraryStateRef.current = markSynced(initialItineraryStateRef.current, queued, activeCheckpointKey);
      }

      try {
        // A photo that didn't save stays out of the baseline and is tried again
        // on the next change.
        const saved: ItineraryItem[] = [];
        for (const item of direct) {
          const newPhoto = item.imageUrl && item.imageUrl !== before.get(activeCheckpointKey(item))?.imageUrl;
          if (!newPhoto || (await saveStampPhoto(item))) saved.push(item);
        }
        initialItineraryStateRef.current = markSynced(initialItineraryStateRef.current, saved, activeCheckpointKey);
        if (queued.length > 0) await flushOfflineQueue(user.id);
      } catch (error) {
        console.error("Error syncing stamps to Supabase:", error);
        // Non-blocking: direct changes stay pending; queued ones stay in the queue.
      }
    }, 500);

    // Cleanup timer on unmount
    return () => {
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
      }
    };
  }, [itineraryState, user, guestStopsShown]);

  // Refresh photos from IndexedDB - memoized to prevent infinite loops
  const refreshPhotos = useCallback(async () => {
    try {
      const allPhotos = await photoStorage.getAllPhotos();
      setPhotos(photosForLivePlan(allPhotos));
    } catch (error) {
      console.error("Error refreshing photos:", error);
    }
  }, []);

  // Load photos on mount, and again whenever a different date plan goes live
  useEffect(() => {
    refreshPhotos();
  }, [refreshPhotos, livePlan?.id]);

  /**
   * Claim a non-drop coin payout — a level tier reached, a checkpoint
   * photographed. See src/utils/coinRewards.ts.
   *
   * Safe to call speculatively: the database refuses a reason it has already
   * settled, so a caller can re-offer the same one on every render pass. Only
   * a real payout costs a profile refetch.
   */
  const claimReward = useCallback(
    async (reason: string): Promise<number> => {
      if (!user) return 0;
      // No signal: the reward is queued and banked once the connection is back.
      const paid = await awardCoinsOrQueue(user.id, reason);
      if (paid === null) return 0;
      if (paid > 0) await refetchProfile(user.id);
      return paid;
    },
    [user, refetchProfile]
  );

  const refreshProfile = useCallback(async (): Promise<void> => {
    if (!user) return;
    await refetchProfile(user.id);
  }, [user, refetchProfile]);

  // Add a photo - memoized to prevent infinite loops
  const addPhoto = useCallback(async (checkpointId: string, photoData: Omit<Photo, "id" | "timestamp">) => {
    try {
      const photo: Photo = {
        ...photoData,
        id: `photo-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        timestamp: Date.now(),
      };
      await photoStorage.addPhoto(photo);
      await refreshPhotos();
      // After the photo is safely stored, never before: the bounty is a bonus
      // on top of the photo, and a reward that failed must not lose the shot.
      // Fire-and-forget for the same reason — `claimReward` swallows its own
      // errors, and awaiting it would make the camera wait on a round trip
      // that changes nothing it renders.
      void claimReward(photoReason(checkpointId));
    } catch (error) {
      console.error("Error adding photo:", error);
      throw error;
    }
  }, [refreshPhotos, claimReward]);

  // Upsert a photo (used for cloud merges and for keeping stable IDs across devices)
  const upsertPhoto = useCallback(async (photo: Photo) => {
    try {
      await photoStorage.upsertPhoto(photo);
      await refreshPhotos();
    } catch (error) {
      console.error("Error upserting photo:", error);
      throw error;
    }
  }, [refreshPhotos]);

  // Get photos by checkpoint - memoized to prevent infinite loops
  const getPhotosByCheckpoint = useCallback(async (checkpointId: string): Promise<Photo[]> => {
    try {
      return await photoStorage.getPhotosByCheckpoint(checkpointId);
    } catch (error) {
      console.error("Error getting photos by checkpoint:", error);
      return [];
    }
  }, []);

  // Get all photos - memoized to prevent infinite loops
  const getAllPhotos = useCallback(async (): Promise<Photo[]> => {
    try {
      return photosForLivePlan(await photoStorage.getAllPhotos());
    } catch (error) {
      console.error("Error getting all photos:", error);
      return [];
    }
  }, []);

  // Delete a photo - memoized to prevent infinite loops
  const deletePhoto = useCallback(async (photoId: string) => {
    try {
      // Best-effort: delete cloud metadata + storage object (if logged in)
      const existing = await photoStorage.getPhoto(photoId);
      if (user) {
        try {
          await deleteCheckpointPhoto(photoId);
        } catch (err) {
          console.warn("Failed to delete checkpoint photo from Supabase:", err);
        }
        if (existing?.storageUrl) {
          try {
            await deletePhotoFromStorage(existing.storageUrl);
          } catch (err) {
            console.warn("Failed to delete photo from Storage:", err);
          }
        }
      }

      await photoStorage.deletePhoto(photoId);
      await refreshPhotos();
    } catch (error) {
      console.error("Error deleting photo:", error);
      throw error;
    }
  }, [refreshPhotos, user]);

  // Load photos from Supabase and merge into IndexedDB (cross-device sync)
  const reloadPhotosFromCloud = useCallback(async (): Promise<boolean> => {
    if (!user) return false;
    try {
      const photosResult = await loadCheckpointPhotosResult();
      if (photosResult.ok) {
        // The cloud wins for the photos it has, but a photo it has never seen
        // (its upload or its row failed) stays on this phone instead of being
        // wiped with the cache. See photoMerge.ts.
        const local = await photoStorage.getAllPhotos();
        const merged = mergeCloudPhotos(local, photosResult.data);
        // Write first, then remove only what the cloud says is gone, so a
        // failed write can't leave the store empty.
        await photoStorage.upsertPhotos(merged);
        const keep = new Set(merged.map((photo) => photo.id));
        for (const photo of local) {
          if (!keep.has(photo.id)) await photoStorage.deletePhoto(photo.id);
        }

        // Uploaded photos whose cloud row failed: write the row again.
        for (const photo of photosToRetry(merged)) {
          if (await syncCheckpointPhoto(photo)) {
            await photoStorage.upsertPhoto({ ...photo, cloudSynced: true });
          }
        }
      }
      await refreshPhotos();
      if (photosResult.ok && stillSignedInAs(user.id)) setPhotosRead({ userId: user.id, ok: true });
      return photosResult.ok;
    } catch (error) {
      console.error("Error reloading photos from cloud:", error);
      return false;
    }
  }, [user, refreshPhotos, stillSignedInAs]);

  // Pull latest photos whenever a user logs in. A failed read is tried again a
  // few times: it used to leave the gallery empty until the page was reloaded.
  useEffect(() => {
    if (!user) {
      setPhotosRead(null);
      return;
    }
    let cancelled = false;
    const readPhotos = async () => {
      let ok = false;
      for (let attempt = 0; attempt < 3 && !ok && !cancelled; attempt++) {
        if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
        if (!cancelled) ok = await reloadPhotosFromCloud();
      }
      if (!cancelled && !ok) setPhotosRead({ userId: user.id, ok });
    };
    void readPhotos();
    return () => {
      cancelled = true;
    };
  }, [user, reloadPhotosFromCloud]);

  const photosState: PhotosState =
    !user ? "ready" : photosRead?.userId !== user.id ? "loading" : photosRead.ok ? "ready" : "failed";

  // Refresh coupons - memoized to prevent infinite loops
  // Only load custom coupons if user is authenticated
  const refreshCoupons = useCallback(async () => {
    try {
      let disabledIds: number[] = [];
      let couponOrder: string[] = [];
      try {
        const settings = await getAdminSettings();
        disabledIds = settings.disabledDefaultCoupons || [];
        couponOrder = settings.couponOrder ?? [];
      } catch (settingsError) {
        console.warn("Could not load admin settings for coupons, using defaults:", settingsError);
      }

      const defaultCoupons: CouponType[] = [
        {
          id: 1,
          title: "Free Zoo Negara Entry",
          description: "A fun day exploring the zoo together!",
          emoji: "🦁",
          color: "from-pink-400 to-rose-500",
          requiredStamps: 1,
          category: "adventure",
        },
        {
          id: 2,
          title: "Dinner Choice",
          description: "Pick any restaurant, my treat!",
          emoji: "🍽️",
          color: "from-amber-400 to-orange-500",
          requiredStamps: 2,
          category: "romantic",
        },
        {
          id: 3,
          title: "Movie Pick",
          description: "You choose the movie, no complaints!",
          emoji: "🎬",
          color: "from-purple-400 to-indigo-500",
          requiredStamps: 3,
          category: "romantic",
        },
      ].filter((coupon) => !disabledIds.includes(coupon.id as number));

      let customCoupons: any[] = [];
      if (user) {
        console.log("Loading custom coupons for user:", user.email);
        try {
          const couponsResult = await loadCustomCouponsResult();
          if (couponsResult.ok) {
            await saveCustomCouponsToIndexedDB(couponsResult.data);
            customCoupons = couponsResult.data;
            console.log("Using Supabase coupons:", customCoupons.length);
          } else {
            customCoupons = await getAllCustomCoupons();
            console.log("Supabase unavailable, using IndexedDB coupons:", customCoupons.length);
          }
        } catch (customError) {
          console.warn("Could not load custom coupons from Supabase:", customError);
          try {
            customCoupons = await getAllCustomCoupons();
            console.log("Fallback to IndexedDB coupons:", customCoupons.length);
          } catch (fallbackError) {
            console.warn("Could not load custom coupons from IndexedDB:", fallbackError);
          }
        }
      } else {
        console.log("User not logged in - showing default coupons only");
      }

      /* Same as the stamps above: a hidden coupon leaves the book entirely,
         including one she already unlocked. The row and its place in
         `couponOrder` survive, so showing it again restores it whole. */
      customCoupons = customCoupons.filter((coupon) => !coupon.hidden);

      const convertedCustomCoupons: CouponType[] = customCoupons.map((coupon) => ({
        id: coupon.id,
        title: coupon.title,
        description: coupon.description,
        emoji: coupon.emoji,
        color: coupon.color,
        requiredStamps: coupon.requiredStamps,
        category: coupon.category,
        priceCoins: coupon.priceCoins,
      }));

      let mergedCoupons: CouponType[];
      if (couponOrder.length > 0) {
        const defaultById = new Map(defaultCoupons.map((c) => [String(c.id), c]));
        const customById = new Map(convertedCustomCoupons.map((c) => [c.id as string, c]));
        const seen = new Set<string>();
        mergedCoupons = [];
        for (const key of couponOrder) {
          if (key.startsWith("default:")) {
            const idStr = key.slice(8);
            const c = defaultById.get(idStr);
            if (c) {
              mergedCoupons.push(c);
              seen.add(key);
            }
          } else if (key.startsWith("custom:")) {
            const id = key.slice(7);
            const c = customById.get(id);
            if (c) {
              mergedCoupons.push(c);
              seen.add(key);
            }
          }
        }
        for (const c of defaultCoupons) {
          if (!seen.has(`default:${c.id}`)) mergedCoupons.push(c);
        }
        for (let i = 0; i < convertedCustomCoupons.length; i++) {
          const id = customCoupons[i]?.id;
          if (id != null && !seen.has(`custom:${id}`)) mergedCoupons.push(convertedCustomCoupons[i]);
        }
      } else {
        mergedCoupons = [...defaultCoupons, ...convertedCustomCoupons];
      }

      /* Mystery gifts sit at the end of the book, after the catalogue: they
         were given, not earned, so they carry no stamp requirement and no
         price. `couponOrder` never mentions them — the admin panel orders the
         catalogue, and a gift only exists once it has been claimed. */
      if (user) {
        try {
          const claimedGifts = await loadClaimedGifts();
          mergedCoupons = [...mergedCoupons, ...claimedGifts.map(giftToCoupon)];
        } catch (giftError) {
          console.warn("Could not load claimed mystery gifts:", giftError);
        }
      }

      setCoupons(mergedCoupons);
    } catch (error) {
      console.error("Error refreshing coupons:", error);
      // Fallback to defaults only
      setCoupons([
        {
          id: 1,
          title: "Free Zoo Negara Entry",
          description: "A fun day exploring the zoo together!",
          emoji: "🦁",
          color: "from-pink-400 to-rose-500",
          requiredStamps: 1,
          category: "adventure",
        },
        {
          id: 2,
          title: "Dinner Choice",
          description: "Pick any restaurant, my treat!",
          emoji: "🍽️",
          color: "from-amber-400 to-orange-500",
          requiredStamps: 2,
          category: "romantic",
        },
        {
          id: 3,
          title: "Movie Pick",
          description: "You choose the movie, no complaints!",
          emoji: "🎬",
          color: "from-purple-400 to-indigo-500",
          requiredStamps: 3,
          category: "romantic",
        },
      ]);
    }
  }, [user]);

  // Load coupons on mount and when user changes
  // Use a ref to prevent multiple simultaneous calls
  const couponsLoadingRef = useRef(false);
  useEffect(() => {
    if (couponsLoadingRef.current) {
      return; // Already loading, skip
    }
    couponsLoadingRef.current = true;
    refreshCoupons().finally(() => {
      couponsLoadingRef.current = false;
    });
  }, [user]); // Only depend on user, not refreshCoupons to avoid multiple calls

  // Reload stamps from cloud (useful when user logs in)
  const reloadStampsFromCloud = useCallback(async () => {
    if (!user) {
      console.warn("User must be authenticated to reload from cloud");
      return;
    }

    try {
      // Load custom stamps from Supabase (overwrite local when user logs in)
      let customStamps: any[] = [];
      try {
        const stampsResult = await loadCustomStampsResult();
        if (stampsResult.ok) {
          await saveCustomStampsToIndexedDB(stampsResult.data);
          customStamps = stampsResult.data;
        } else {
          customStamps = await getAllCustomStamps();
        }
      } catch (customError) {
        console.warn("Could not load custom stamps from Supabase:", customError);
        try {
          customStamps = await getAllCustomStamps();
        } catch (fallbackError) {
          console.warn("Could not load custom stamps from IndexedDB:", fallbackError);
        }
      }

      /* An admin has pulled these. Dropped before anything downstream sees
         them, so a hidden stamp is absent from the order, the map and the
         check-in, not merely greyed out. Deleting stays a separate, harsher
         button in the panel. */
      customStamps = customStamps.filter((stamp) => !stamp.hidden);
      // Build the live date plan's journey (shared with every other load path).
      const mergedItinerary = await resolveLiveJourney(customStamps);

      // Load progress from Supabase. A failed read (weak signal) keeps what's on
      // screen; stamps waiting on this phone stay shown, and check-ins this phone
      // hasn't written yet are kept (they're written on the next sync).
      const loaded = await loadStampsProgressResult(mergedItinerary);
      if (!loaded.ok) return;
      if (!stillSignedInAs(user.id)) return;
      applyRemoteProgress(
        applyPendingStamps<ItineraryItem>(loaded.data, loadQueue(user.id), activeCheckpointKey)
      );
    } catch (error) {
      console.error("Error reloading stamps from cloud:", error);
    }
  }, [user, applyRemoteProgress, stillSignedInAs]);

  // Submit handler for first-login trainer onboarding
  const handleOnboardingSubmit = useCallback(async (data: { displayName: string; birthday: string; trainerName: string; avatarId: string; teamId: string }) => {
    if (!user) return;
    setIsSubmittingProfile(true);
    try {
      const newProfile: Profile = {
        userId: user.id,
        ...data,
        photoUrl: null,
        createdAt: null,
        coupleId: null,
        items: [],
        coins: 0,
        purchases: [],
        cardMaterial: null,
        cardFrame: null,
        cardTitle: null,
      };
      setOnboardingError(null);
      // Insert only: an existing card is never saved over (see createProfile).
      const created = await createProfile(newProfile);
      if (created === "error") {
        console.error("Failed to save trainer profile");
        setOnboardingError("We couldn't save your trainer card. Check your connection and try again.");
        return;
      }
      // Re-read so the row's server-side `created_at` (the card's joined date) is present.
      const read = await loadProfileResult(user.id);
      if (created === "exists") {
        // Setup was shown for an account that already has a card: keep theirs.
        if (read.ok && read.profile) setProfile(read.profile);
        else setOnboardingError("You already have a trainer card, but it didn't load. Try again in a moment.");
        return;
      }
      setProfile(read.ok && read.profile ? read.profile : newProfile);
      // Offer the link step only now. `redeem_invite` returns 'no_profile'
      // until the row above exists, because couple_id is stamped onto it —
      // so asking for a code any earlier would reject every valid code.
      setShowPartnerPrompt(true);
    } finally {
      setIsSubmittingProfile(false);
    }
  }, [user]);

  // Patch an existing profile — the trainer card edits team and portrait this way.
  const updateProfile = useCallback(
    async (patch: Partial<Omit<Profile, "userId" | "createdAt" | "items" | "coins" | "purchases">>): Promise<boolean> => {
      if (!user || !profile) return false;
      // A new trainer photo arrives as an object path. Persist the path (never a
      // signed, expiring URL), then show a freshly signed one in memory so the
      // card updates at once without waiting for a reload.
      if (patch.photoUrl !== undefined && patch.photoUrl !== null) {
        const path = storagePathFromValue(patch.photoUrl) ?? patch.photoUrl;
        const success = await saveProfile({ ...profile, ...patch, photoUrl: path });
        if (success) {
          const signed = await getSignedPhotoUrl(supabaseClient, path);
          setProfile({ ...profile, ...patch, photoUrl: signed ?? patch.photoUrl });
        } else {
          console.error("Failed to update trainer profile");
        }
        return success;
      }
      const next: Profile = { ...profile, ...patch };
      const success = await saveProfile(next);
      if (success) setProfile(next);
      else console.error("Failed to update trainer profile");
      return success;
    },
    [user, profile]
  );

  /**
   * The admin's drop tuning — rare odds and the two payouts — from
   * `coin_rewards` (sql/2026-08-30-drop-tuning.sql).
   *
   * The promise itself is cached, not the result, so six checkpoints in one
   * journey share one request and two checkpoints opened at once don't race.
   * A tuning change made while she is mid-journey lands on her next page load;
   * the odds are the only thing that would be stale, since `claim_drop` reads
   * both itself and pays the new ones either way.
   */
  const rewardsRef = useRef<Promise<Record<string, number> | null> | null>(null);
  // Each couple has its own amounts, so signing in as someone else or linking a
  // partner reads them again.
  useEffect(() => {
    rewardsRef.current = null;
  }, [user?.id, couple?.id]);
  const dropTuning = useCallback(async () => {
    rewardsRef.current ??= loadCoinRewards();
    const amounts = await rewardsRef.current;
    return { rareChance: rareChanceFrom(amounts), coins: dropCoinsFrom(amounts) };
  }, []);

  /**
   * Collect a checkpoint's drop and hand it back for the reveal.
   *
   * The server picks the item and banks it (sql/server-drops/); this only says
   * which stop. An item already in the bag is returned as it is, so re-opening
   * a reveal shows the same thing she got the first time.
   *
   * On a weak signal it shows the item the server gave this phone ahead of
   * time, and the queue banks it later.
   *
   * Signed out there is nowhere to bank it, so the drop is rolled here and
   * shown. The reveal is the point; the bookkeeping is what needs an account.
   */
  const claimDrop = useCallback(
    async (source: string, title: string, index: number, isFinale: boolean): Promise<ClaimedDrop> => {
      const tuning = await dropTuning();
      if (!user) return { drop: rollDrop(title, index, isFinale, Math.random, tuning), note: null };

      const shown = (slug: string, rarity: Drop["rarity"]): ClaimedDrop => ({
        drop: { slug, rarity, coins: tuning.coins[rarity] },
        note: null,
      });
      const existing = profile?.items.find((item) => item.source === source);
      if (existing) return shown(existing.slug, existing.rarity);
      // Collected on a weak signal and still waiting: show the same thing again.
      const queued = loadQueue(user.id).ops.find((op) => op.kind === "drop" && op.source === source);
      if (queued && queued.kind === "drop") {
        return queued.slug ? shown(queued.slug, queued.rarity as Drop["rarity"]) : { drop: null, note: ITEM_LATER_NOTE };
      }

      const outcome = await claimDropOrQueue(user.id, source);
      if (outcome.status === "refused") return { drop: null, note: NO_ITEM_NOTE };
      if (outcome.status === "waiting") {
        return outcome.offer ? shown(outcome.offer.slug, outcome.offer.rarity) : { drop: null, note: ITEM_LATER_NOTE };
      }
      await refetchProfile(user.id);
      return { drop: outcome.drop, note: null };
    },
    [user, profile, dropTuning, refetchProfile]
  );

  // Ask ahead what each stop holds, whenever the journey changes, so a stop
  // collected with no signal still has its item to show.
  const journeyKeys = itineraryState === initialItinerary ? "" : itineraryState.map(activeCheckpointKey).join("\n");
  useEffect(() => {
    if (user && journeyKeys) void refreshDropOffers(user.id);
  }, [user, journeyKeys]);

  const purchase = useCallback(
    async (sku: string): Promise<boolean> => {
      if (!user) return false;
      const bought = await buySku(sku);
      if (bought) await refetchProfile(user.id);
      return bought;
    },
    [user, refetchProfile]
  );

  const purchaseItem = useCallback(
    async (slug: string, qty = 1): Promise<BuyItemResult> => {
      if (!user) return "error";
      const result = await buyItem(slug, qty);
      if (result === "ok") await refetchProfile(user.id);
      return result;
    },
    [user, refetchProfile]
  );

  const redeemBagItem = useCallback(
    async (source: string): Promise<boolean> => {
      if (!user) return false;
      const redeemed = await redeemItem(source);
      if (redeemed) await refetchProfile(user.id);
      return redeemed;
    },
    [user, refetchProfile]
  );

  // Called after a successful link.
  //
  // ponytail: full reload rather than a targeted refetch. Linking does not
  // change one value — it changes the scope of EVERY shared read at once
  // (stamps, checkpoint photos, coupons, achievements, custom stamps and
  // coupons, wrapped slides, admin settings), and the rows behind them were
  // just rewritten server-side by `adopt_owner_journey`. Refreshing only the
  // couple and the profile is what shipped first, and it left the UI showing
  // the pre-link solo data until the next hard refresh — indistinguishable
  // from the link having wiped everything. Re-running each loader by hand
  // here would be re-implementing the mount sequence and would drift from it
  // the first time a loader is added.
  //
  // Upgrade path if the reload ever feels heavy: extract the mount effect's
  // body into a `loadEverything()` and call that instead.
  const refreshCouple = useCallback(async (): Promise<void> => {
    window.location.reload();
  }, []);

  // Granting coins lives in src/utils/couples.ts now, called straight from the
  // admin panel: it needs a target (me / partner) that this context has no say
  // in, and the RPC gates on `is_pair_owner()` server-side. A second wrapper
  // here would only be a second thing to keep in step.

  // ---- Weak signal mode: send what's waiting whenever the signal may be back.
  const [offlineStatus, setOfflineStatus] = useState<OfflineStatus>({ label: "all-synced", pending: 0 });

  const flushOffline = useCallback(async (): Promise<number> => {
    if (!user) return 0;
    const { synced, pending } = await flushOfflineQueue(user.id);
    if (synced > 0) {
      // Drops and coins may have landed; photos may have new Storage URLs.
      await refetchProfile(user.id);
      await refreshPhotos();
    }
    return pending;
  }, [user, refreshPhotos, refetchProfile]);

  const queuePhotoUpload = useCallback(
    (photo: Photo, stampKey: string) => {
      if (!user) return;
      queueOp(user.id, {
        id: `photo:${photo.id}`,
        kind: "photo",
        photoId: photo.id,
        checkpointId: photo.checkpointId,
        stampKey,
        at: Date.now(),
        attempts: 0,
      });
    },
    [user]
  );

  useEffect(() => {
    if (!user) {
      setOfflineStatus({ label: "all-synced", pending: 0 });
      return;
    }
    const refresh = () => setOfflineStatus(currentStatus(user.id));
    refresh();
    const unsubscribe = subscribeOfflineQueue(refresh);
    const onOnline = () => {
      void flushOffline();
      void refreshDropOffers(user.id);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void flushOffline();
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    // Also try every 30s while anything is waiting (navigator.onLine can't
    // tell a weak signal from a good one). Retries back off inside the queue.
    const timer = window.setInterval(() => {
      if (loadQueue(user.id).ops.length > 0) void flushOffline();
    }, 30000);
    void flushOffline();
    return () => {
      unsubscribe();
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [user, flushOffline]);


  const needsOnboarding =
    trainerCardEnabled === true &&
    !!user &&
    profileChecked &&
    profileGate({ ok: true, profile }) === "onboarding";
  // The profile couldn't be read: offer a retry instead of first-time setup.
  const profileUnavailable = trainerCardEnabled === true && !!user && profileLoadFailed && !profile;

  const shownItinerary = useMemo(() => markUpNext(itineraryState), [itineraryState]);

  return (
    <AdventureContext.Provider
      value={{
        itineraryState: shownItinerary,
        setItineraryState,
        photos,
        addPhoto,
        upsertPhoto,
        getPhotosByCheckpoint,
        getAllPhotos,
        deletePhoto,
        refreshPhotos,
        coupons,
        refreshCoupons,
        reloadStampsFromCloud,
        livePlan,
        reloadPhotosFromCloud,
        photosState,
        user,
        profile,
        couple,
        adminAccount: {
          checked: authChecked && (!user || coupleCheckedFor === user.id),
          failed: coupleFailed,
          userId: user?.id ?? null,
          coupleOwnerId: couple?.ownerId ?? null,
        },
        retryAccount: () => setCoupleRetry((n) => n + 1),
        isLinked: Boolean(couple?.partnerId),
        updateProfile,
        claimDrop,
        purchase,
        purchaseItem,
        redeemBagItem,
        claimReward,
        refreshProfile,
        refreshCouple,
        offlineStatus,
        flushOffline,
        queuePhotoUpload,
        trainerCardEnabled: trainerCardEnabled ?? true,
        setTrainerCardEnabled,
        siteLockEnabled: siteLockEnabled ?? true,
        siteLockSetting: siteLockEnabled,
        trainerConfig,
        trainerConfigReady,
        setTrainerConfig,
      }}
    >
      {profileUnavailable ? (
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
          <p className="max-w-sm text-base">
            We couldn't load your trainer card. Check your connection and try again.
          </p>
          <button
            type="button"
            className="min-h-11 rounded-full bg-primary px-6 py-2 text-primary-foreground"
            onClick={() => setProfileRetry((n) => n + 1)}
          >
            Try again
          </button>
        </div>
      ) : needsOnboarding ? (
        <TrainerOnboarding
          onSubmit={handleOnboardingSubmit}
          isSubmitting={isSubmittingProfile}
          userId={user?.id}
          error={onboardingError}
        />
      ) : showPartnerPrompt && !couple ? (
        // One step past onboarding, never a gate: the profile row already
        // exists by now, so skipping here costs nothing — the same form lives
        // in the trainer card page for whenever a code actually arrives.
        <LinkPartner
          variant="onboarding"
          onLinked={async () => {
            await refreshCouple();
            setShowPartnerPrompt(false);
          }}
          onSkip={() => setShowPartnerPrompt(false)}
        />
      ) : (
        children
      )}
    </AdventureContext.Provider>
  );
};

export const useAdventure = () => {
  const context = useContext(AdventureContext);
  if (context === undefined) {
    throw new Error("useAdventure must be used within an AdventureProvider");
  }
  return context;
};


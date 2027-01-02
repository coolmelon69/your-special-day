import { SAMPLE_COUPONS, SAMPLE_STOPS } from "@/utils/sampleDay";
import { useNavigate } from "react-router-dom";
import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef, ReactNode } from "react";
import { initialItinerary, type ItineraryItem, type Photo } from "@/components/TimelineSection";
import * as photoStorage from "@/utils/photoStorage";
import { getAllCustomCoupons, getAdminSettings, readAdminSettings, saveCustomStampsToIndexedDB, saveCustomCouponsToIndexedDB } from "@/utils/adminStorage";
import { saveStampPhoto, loadStampsProgressResult, loadCustomStampsResult, loadCustomCouponsResult, loadCheckpointPhotosResult, subscribeToStampsProgress, deleteCheckpointPhoto } from "@/utils/supabaseSync";
import { accountOnDevice, checkCurrentUser, onAuthStateChange } from "@/utils/auth";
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
import { keepsZooCoupon, rememberedZoo, rememberZoo, starterCoupons, type StarterCoupon } from "@/utils/starterCoupons";
import { loadCoupleSettings, saveCoupleSettings } from "@/utils/supabaseSync";
import { pendingInvite } from "@/utils/arrival";
import { loadClaimedGifts, giftToCoupon } from "@/utils/mysteryGifts";
import TrainerOnboarding from "@/components/TrainerOnboarding";
import PartnerSetup from "@/components/PartnerSetup";
import { buildJourney, pickActivePlan, planProgressKey, withLegacyPlan, baseKeyForPlan, type DatePlan } from "@/utils/datePlans";
import { forgetDatePlans, loadDatePlansResult } from "@/utils/datePlansSync";
import { forgetLastStops, readLastStops, saveLastStops, stopsStatusOf, type StopsStatus } from "@/utils/lastStops";
import { getActivePlanId, setActivePlanId, activeCheckpointKey } from "@/utils/activePlan";
import { getSignedPhotoUrl, storagePathFromValue } from "@/utils/signedPhoto";
import { supabase as supabaseClient } from "@/utils/supabaseClient";
import { changedStops, markSynced, mergeRemoteProgress } from "@/utils/progressSync";
import { mergeCloudPhotos, notInCloudYet } from "@/utils/photoMerge";
import type { PhotosState } from "@/utils/galleryView";
import { markUpNext } from "@/utils/upNext";
import { nextProfile, profileGate, type ProfileRead } from "@/utils/profileLoad";
import { nextAuthUser } from "@/utils/authUser";
import { deviceStore, loadGuestProgress, saveGuestProgress, shouldSaveGuestProgress } from "@/utils/guestProgress";
import { applyPendingStamps, keepUnsyncedPhotos, pendingPhotoIds } from "@/utils/offlineQueue";
import {
  loadQueue,
  queueOp,
  dropQueuedPhoto,
  queuedPhotoOwners,
  dropQueuedStamps,
  flushOfflineQueue,
  flushWaitingPhotos,
  sentSoFar,
  subscribeOfflineQueue,
  currentStatus,
  awardCoinsOrQueue,
  claimDropOrQueue,
  refreshDropOffers,
  opId,
  placeOf,
  type OfflineStatus,
} from "@/utils/offlineSync";

/** Accounts this phone has seen a trainer card for. */
const cardKey = (userId: string) => `has-trainer-card:${userId}`;
const hasSeenCard = (userId: string) => {
  try {
    return localStorage.getItem(cardKey(userId)) === "1";
  } catch {
    return false;
  }
};
const rememberCard = (userId: string) => {
  try {
    localStorage.setItem(cardKey(userId), "1");
  } catch {
    // No storage: the next visit waits for the read again.
  }
};

type LiveStops = { plan: DatePlan; stops: ItineraryItem[] };

/**
 * Read the live date plan with its stops and their stamps. Every load goes
 * through here (first load, realtime, coming back to the stamps page, reset).
 *
 * Null when any part couldn't be read: a list put together from guesses is how
 * stops a couple has hidden came back on a weak signal.
 */
const readLiveStops = async (): Promise<LiveStops | null> => {
  const [custom, admin, saved] = await Promise.all([loadCustomStampsResult(), readAdminSettings(), loadDatePlansResult()]);
  if (!custom.ok || !admin.ok || !saved.ok) return null;
  // The admin's list opens on this copy. A browser with no database does without.
  await saveCustomStampsToIndexedDB(custom.data).catch(() => undefined);

  const plans = withLegacyPlan(saved.data.plans, admin.settings);
  const plan = pickActivePlan(plans, saved.data.liveId) ?? plans[0];
  /* An admin has pulled the hidden ones. Dropped before anything downstream
     sees them, so a hidden stamp is absent from the order, the map and the
     check-in, not merely greyed out. Deleting stays a separate, harsher
     button in the panel. */
  const customStamps = custom.data.filter((stamp) => !stamp.hidden);
  const journey = buildJourney({ defaults: initialItinerary, customStamps, plan }) as ItineraryItem[];
  const loaded = await loadStampsProgressResult(journey, (stop) => planProgressKey(plan, stop));
  return loaded.ok ? { plan, stops: loaded.data } : null;
};

/** How long a page says "loading" before it says the stops aren't coming. */
const STOPS_PATIENCE_MS = 15000;
const NO_STOPS: ItineraryItem[] = [];
/** How long the coupons wait to hear about the couple. */
const COUPLE_PATIENCE_MS = 4000;

/** Only the live plan's photos; other plans keep theirs for when they're live again. */
const photosForLivePlan = (all: Photo[]): Photo[] =>
  all.filter((photo) => baseKeyForPlan({ id: getActivePlanId() }, photo.checkpointId) !== null);

/** What the reveal shows: an item, or a line saying why there is none. */
export type ClaimedDrop = { drop: Drop | null; note: string | null };

interface AdventureContextType {
  /** The stops, empty until `stopsStatus` is "ready": never a stand-in list. */
  itineraryState: ItineraryItem[];
  /** "failed" means they couldn't be read and this phone has no last copy. */
  stopsStatus: StopsStatus;
  retryStops: () => void;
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
  /** The coupons that come with this book, hidden ones too. Null until known. */
  builtInCoupons: StarterCoupon[] | null;
  /** Whether `coupons` is the whole book of whoever is looking. Until it's "ready" it can be empty or an old copy. */
  couponsStatus: StopsStatus;
  reloadStampsFromCloud: () => Promise<void>;
  /** Resolves false when the photos couldn't be read. */
  reloadPhotosFromCloud: () => Promise<boolean>;
  /** How this account's photos are coming along. "ready" when signed out. */
  photosState: PhotosState;
  /** The date plan the journey is showing; null until the first load picks it. */
  livePlan: DatePlan | null;
  user: SupabaseUser | null;
  profile: Profile | null;
  /** The profile couldn't be read, which isn't the same as having none. */
  profileFailed: boolean;
  retryProfile: () => void;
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
  keepPhoto: (photo: Photo, stampKey: string) => Promise<{ sent: Promise<string | undefined> }>;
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
  const navigate = useNavigate();
  // A reload opens on whoever this phone has saved as signed in, with the last
  // stops it showed them. The sign-in check and the fresh plan follow.
  const [opening] = useState(() => {
    const account = accountOnDevice();
    const last = account ? readLastStops<ItineraryItem, DatePlan>(deviceStore(), account.id) : null;
    if (!account || !last) return { account, last: null };
    setActivePlanId(last.plan.id);
    return { account, last: { plan: last.plan, stops: applyPendingStamps(last.stops, loadQueue(account.id), activeCheckpointKey) } };
  });

  // The raw list. Pages get it only once it belongs to whoever is looking
  // (`stopsStatus`): an account's stamps come from Supabase, a signed-out
  // person's from this phone (guestProgress.ts).
  const [itineraryState, setItineraryState] = useState<ItineraryItem[]>(opening.last?.stops ?? initialItinerary);
  const itineraryRef = useRef(itineraryState);
  itineraryRef.current = itineraryState;
  /** The account `itineraryState` was read for. The ref is the same, for code between renders. */
  const [stopsFor, setStopsFor] = useState<string | null>(opening.last ? opening.account.id : null);
  const stopsForRef = useRef(stopsFor);
  const [stopsFailedFor, setStopsFailedFor] = useState<string | null>(null);
  const [stopsRetry, setStopsRetry] = useState(0);
  
  // Photos state
  const [photos, setPhotos] = useState<Photo[]>([]);

  // Whose photos the cloud has answered for, and whether it could read them.
  const [photosRead, setPhotosRead] = useState<{ userId: string; ok: boolean } | null>(null);

  // Which saved date plan is live. Set with its stops, by showLiveStops.
  const [livePlan, setLivePlan] = useState<DatePlan | null>(opening.last?.plan ?? null);
  const livePlanRef = useRef(livePlan);
  
  // Coupons state - the samples for a visitor, or empty until an account's own are read
  const [coupons, setCoupons] = useState<CouponType[]>(() => opening.account ? [] : SAMPLE_COUPONS);

  const [builtInCoupons, setBuiltInCoupons] = useState<StarterCoupon[] | null>(null);
  /** The account `coupons` was read for, whole. */
  const [couponsFor, setCouponsFor] = useState<string | null>(null);
  const couponsForRef = useRef(couponsFor);
  const [couponsFailedFor, setCouponsFailedFor] = useState<string | null>(null);
  const couponsRun = useRef(0);

  // User auth state
  const [user, setUser] = useState<SupabaseUser | null>(opening.account);
  /** False until we've heard whether anyone is signed in. Before that `user` is only what this phone remembers. */
  const [authChecked, setAuthChecked] = useState(false);
  /** The server couldn't be asked who this is. */
  const [authUnknown, setAuthUnknown] = useState(false);
  /** Ready to read an account's own things: checked, or as far as it goes with no signal. Once it is checked after all, they're read again. */
  const accountSettled = authChecked || authUnknown;
  /** The list on screen is this phone's signed-out one, so it may be saved as that. */
  const [guestStopsShown, setGuestStopsShown] = useState(false);
  // Who is signed in right now, for a load that finishes after they've left.
  const signedInAsRef = useRef<string | null>(null);
  signedInAsRef.current = user?.id ?? null;
  const stillSignedInAs = useCallback((userId: string) => signedInAsRef.current === userId, []);

  // Trainer profile state (drives first-login onboarding gate)
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileChecked, setProfileChecked] = useState(false);
  const profileCheckedFor = useRef<string | null>(null);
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

  /** Goes up when the signal is back and the couple's settings never made it. */
  const [signalBack, setSignalBack] = useState(0);
  useEffect(() => {
    if (!user || trainerConfigReady) return;
    const again = () => setSignalBack((n) => n + 1);
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [user, trainerConfigReady]);

  // Both belong to whoever is signed in, so another person signing in here
  // starts over. Linking a partner reloads the page.
  useEffect(() => {
    setTrainerCardEnabled(null);
    setTrainerConfig(DEFAULT_TRAINER_CONFIG);
    setTrainerConfigReady(false);
  }, [user?.id]);

  // Reading them again for the same person keeps what's on screen meanwhile: a
  // setup form half filled in must not be swapped out under them.
  useEffect(() => {
    let cancelled = false;
    if (!accountSettled) return;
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
  }, [user?.id, accountSettled, authChecked, signalBack]);

  // Track the initial state to detect if changes are from user actions vs initial load
  // ("initial" is historical: this is the baseline, the list as last written
  // to or read from the cloud. Stops that differ from it are waiting to sync.)
  const initialItineraryStateRef = useRef<ItineraryItem[]>(itineraryState);

  /**
   * Take in a fresh progress list from the cloud without dropping this
   * phone's unsynced check-ins (see progressSync.ts).
   */
  const applyRemoteProgress = useCallback((remote: ItineraryItem[]) => {
    const baseline = initialItineraryStateRef.current;
    initialItineraryStateRef.current = [...remote];
    setItineraryState((local) => mergeRemoteProgress(remote, local, baseline, activeCheckpointKey));
  }, []);

  // Debounce timer for Supabase sync
  const syncTimerRef = useRef<NodeJS.Timeout | null>(null);

  /** Keep a copy of the stops for the next page load: what the cloud or the queue has, nothing unsaved. */
  const keepLastStops = useCallback((userId: string) => {
    if (stopsForRef.current !== userId || !livePlanRef.current) return;
    saveLastStops(deviceStore(), userId, { plan: livePlanRef.current, stops: initialItineraryStateRef.current });
  }, []);

  /**
   * Put stops collected since the last sync in the offline queue, which keeps
   * them on this phone until they're sent. Returns what else changed.
   */
  const queueNewStamps = useCallback((userId: string, stops: ItineraryItem[]) => {
    const baseline = initialItineraryStateRef.current;
    const changes = changedStops(baseline, stops, activeCheckpointKey);
    const before = new Map(baseline.map((item) => [activeCheckpointKey(item), item] as const));
    const queued: ItineraryItem[] = [];
    const queuedNextKeys = new Set<string>();
    const uncollected: string[] = [];
    for (const item of changes) {
      const key = activeCheckpointKey(item);
      const was = before.get(key);
      if (item.isPast && !was?.isPast) {
        const index = stops.findIndex((stop) => activeCheckpointKey(stop) === key);
        const next = index >= 0 ? stops[index + 1] : undefined;
        const nextKey = next && next.isActive && !next.isPast ? activeCheckpointKey(next) : undefined;
        if (nextKey) queuedNextKeys.add(nextKey);
        queueOp(userId, {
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

    // A reset stop must not come back from the queue.
    if (uncollected.length > 0) dropQueuedStamps(userId, uncollected);
    // Queued stops are now the queue's job, so they join the baseline.
    if (queued.length > 0) {
      initialItineraryStateRef.current = markSynced(baseline, queued, activeCheckpointKey);
      keepLastStops(userId);
    }
    return { queued, before, direct: changes.filter((item) => !queuedKeys.has(activeCheckpointKey(item))) };
  }, [keepLastStops]);

  /** Someone signed in, out, or as someone else. The same account again changes nothing. */
  const changeUser = useCallback((next: SupabaseUser | null) => {
    const previousId = signedInAsRef.current;
    const nextId = next?.id ?? null;
    if (!next) forgetLastStops(deviceStore()); // also one left by a sign-out this page didn't see
    if (previousId !== nextId) {
      // A check-in from the last half second isn't queued yet. The queue is
      // kept under their id, so it goes when they're next signed in here.
      if (previousId && stopsForRef.current === previousId) queueNewStamps(previousId, itineraryRef.current);
      signedInAsRef.current = nextId;
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);

      // Safety reset: ensure no per-user data bleeds across accounts
      forgetLastStops(deviceStore());
      forgetDatePlans();
      // Clear per-user caches (fire-and-forget)
      saveCustomStampsToIndexedDB([]).catch((err) =>
        console.warn("Failed to clear custom stamps cache on user change:", err)
      );
      saveCustomCouponsToIndexedDB([]).catch((err) =>
        console.warn("Failed to clear custom coupons cache on user change:", err)
      );
      // Photos that haven't been sent yet stay for the account they belong to.
      photoStorage.forgetOthersPhotos(nextId, queuedPhotoOwners()).catch((err) =>
        console.warn("Failed to clear photos cache on user change:", err)
      );

      // Reset in-memory state immediately (prevents old user UI flash)
      stopsForRef.current = null;
      setStopsFor(null);
      setStopsFailedFor(null);
      setActivePlanId(null);
      livePlanRef.current = null;
      setLivePlan(null);
      setPhotos([]);
      couponsRun.current++; // a read still on its way is the last person's
      setCoupons([]);
      couponsForRef.current = null;
      setCouponsFor(null);
      setGuestStopsShown(false);
      setItineraryState(initialItinerary);
      initialItineraryStateRef.current = [...initialItinerary];
    }
    // The hourly token refresh reports the same account as a new object.
    // Keeping the old object stops every [user] effect from reloading
    // (and dropping check-ins that haven't synced yet).
    setUser((previousUser) => nextAuthUser(previousUser, next));
    setAuthChecked(true);
  }, [queueNewStamps]);

  // Listen for who is signed in
  useEffect(
    () =>
      onAuthStateChange((authUser) => {
        // Nobody, yet the sign-in is still saved here: it ran out and couldn't
        // be renewed, which is no signal and not a sign-out.
        if (!authUser && accountOnDevice()) setAuthUnknown(true);
        else changeUser(authUser);
      }),
    [changeUser]
  );

  // Ask the server too: it knows about a sign-in that was cancelled.
  useEffect(() => {
    let cancelled = false;
    setAuthUnknown(false);
    checkCurrentUser().then((seen) => {
      if (cancelled) return;
      if (seen.known) changeUser(seen.user);
      else setAuthUnknown(true);
    });
    return () => {
      cancelled = true;
    };
  }, [changeUser, coupleRetry]);

  // Nobody signed in: put this phone's signed-out stamps back on the journey.
  useEffect(() => {
    if (!authChecked) return;
    if (user) {
      setGuestStopsShown(false);
      return;
    }
    setItineraryState(loadGuestProgress(deviceStore(), SAMPLE_STOPS));
    setGuestStopsShown(true);
  }, [authChecked, user]);

  // Load trainer profile whenever the signed-in user changes.
  // Presence of a `profiles` row (not localStorage) gates first-login onboarding,
  // so this works correctly across devices/browsers for the same account.
  useEffect(() => {
    if (!user || !authChecked) {
      profileCheckedFor.current = null;
      setProfile(null);
      setProfileChecked(false);
      return;
    }

    let cancelled = false;
    // Another account starts over; reading the same one again keeps what's on screen.
    if (profileCheckedFor.current !== user.id) setProfileChecked(false);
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
        profileCheckedFor.current = user.id;
        if (read.profile) rememberCard(user.id);
      } else {
        setProfileLoadFailed(true);
      }
    };
    readProfile();

    return () => {
      cancelled = true;
    };
  }, [user, authChecked, profileRetry]);

  // Whose date this is. "Couldn't read it" is never taken as "no partner": that
  // would open the admin page to a partner with a weak signal.
  useEffect(() => {
    if (!user || !authChecked) {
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
  }, [user, authChecked, coupleRetry, profileRetry]);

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
      if (coupleKnown && read.couple?.partnerId === user.id) {
        forgetLastStops(deviceStore());
        window.location.reload();
      }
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

  /** Put a freshly read plan on screen, over the last copy or an earlier read. */
  const showLiveStops = useCallback((userId: string, { plan, stops }: LiveStops) => {
    // A sync waiting to run was worked out against the old list. The new list
    // sets it off again if anything is still unsaved.
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    const shown = stopsForRef.current === userId;
    const samePlan = getActivePlanId() === plan.id;
    // Check-ins made on the plan that was up belong to that plan.
    if (shown && !samePlan) queueNewStamps(userId, itineraryRef.current);

    setActivePlanId(plan.id);
    livePlanRef.current = plan;
    setLivePlan(plan);
    const fresh = applyPendingStamps<ItineraryItem>(stops, loadQueue(userId), activeCheckpointKey);
    if (shown && samePlan) {
      applyRemoteProgress(fresh);
    } else {
      initialItineraryStateRef.current = [...fresh];
      setItineraryState(fresh);
    }
    stopsForRef.current = userId;
    setStopsFor(userId);
    setStopsFailedFor(null);
    keepLastStops(userId);
  }, [applyRemoteProgress, keepLastStops, queueNewStamps]);

  const readRun = useRef(0);
  const shownRun = useRef(0);
  /**
   * Read the plan and show it. A failed read (weak signal) keeps what's on
   * screen, and an older read never lands over a newer one. Resolves whether
   * the stops on screen are now fresh.
   */
  const refreshStops = useCallback(async (userId: string): Promise<boolean> => {
    const run = ++readRun.current;
    let live: LiveStops | null;
    let sentBefore: number;
    let reads = 0;
    // A stamp sent while the list was on its way isn't on that list: read again.
    do {
      sentBefore = sentSoFar();
      live = await readLiveStops().catch((error) => {
        console.error("Error loading the stops:", error);
        return null;
      });
    } while (live && sentBefore !== sentSoFar() && ++reads < 3);
    if (!live || !stillSignedInAs(userId)) return false;
    if (run > shownRun.current) {
      shownRun.current = run;
      showLiveStops(userId, live);
    }
    return true;
  }, [showLiveStops, stillSignedInAs]);

  const tryStopsAgain = useRef<() => void>(() => undefined);
  // The first load for this account: a few tries, then again whenever the
  // signal or the person comes back.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    let trying = false;
    let done = false;
    setStopsFailedFor(null);
    const load = async () => {
      if (trying || done) return;
      trying = true;
      for (let attempt = 0; attempt < 3 && !cancelled && !done; attempt++) {
        if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
        if (!cancelled) done = await refreshStops(user.id);
      }
      trying = false;
      if (!cancelled && !done) setStopsFailedFor(user.id);
    };
    tryStopsAgain.current = () => void load();
    const patience = setTimeout(() => {
      if (!done) setStopsFailedFor(user.id);
    }, STOPS_PATIENCE_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    void load();
    window.addEventListener("online", load);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearTimeout(patience);
      window.removeEventListener("online", load);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [user, stopsRetry, refreshStops]);

  // A sign-in that had run out was renewed: what failed before can work now.
  useEffect(() => {
    if (authChecked) tryStopsAgain.current();
  }, [authChecked]);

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
    const unsubscribe = subscribeToStampsProgress({ coupleId: couple?.id ?? null, userId: user.id }, () => {
      console.log("Realtime stamps update received, reloading...");
      void refreshStops(user.id);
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
  }, [user, couple?.id, refreshStops]);

  // Sync to Supabase whenever itineraryState changes (signed out: save on this phone).
  //
  // Only the stops that changed since the last sync (or cloud load) are
  // written. Writing the whole list let a phone with a stale list un-check
  // stops the partner had checked in the meantime.
  useEffect(() => {
    if (shouldSaveGuestProgress({ signedIn: !!user, guestStopsShown })) saveGuestProgress(deviceStore(), itineraryState);

    // Only sync a list that is this account's, so the starting list is never
    // written over the cloud's.
    if (!user || stopsFor !== user.id) {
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
      /* Weak signal mode: a newly collected stop is saved on this phone first
         and sent on its own (with the next stop it makes active), so it is
         never lost offline. A new photo on a stop is saved by itself. Resets
         are the admin page's, and it writes those.
         Worked out when the timer fires: a cloud reload may have moved the
         baseline during the wait. */
      const { queued, before, direct } = queueNewStamps(user.id, itineraryState);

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
  }, [itineraryState, user, stopsFor, guestStopsShown, queueNewStamps]);

  // Refresh photos from IndexedDB - memoized to prevent infinite loops
  const refreshPhotos = useCallback(async () => {
    try {
      const viewer = signedInAsRef.current;
      const allPhotos = await photoStorage.getAllPhotos(viewer);
      if (signedInAsRef.current === viewer) setPhotos(photosForLivePlan(allPhotos));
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
        ownerId: user?.id,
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
  }, [refreshPhotos, claimReward, user]);

  // Upsert a photo (used for cloud merges and for keeping stable IDs across devices)
  const upsertPhoto = useCallback(async (photo: Photo) => {
    try {
      await photoStorage.upsertPhoto({ ...photo, ownerId: user?.id });
      await refreshPhotos();
    } catch (error) {
      console.error("Error upserting photo:", error);
      throw error;
    }
  }, [refreshPhotos, user]);

  // Get photos by checkpoint - memoized to prevent infinite loops
  const getPhotosByCheckpoint = useCallback(async (checkpointId: string): Promise<Photo[]> => {
    try {
      return await photoStorage.getPhotosByCheckpoint(checkpointId, signedInAsRef.current);
    } catch (error) {
      console.error("Error getting photos by checkpoint:", error);
      return [];
    }
  }, []);

  // Get all photos - memoized to prevent infinite loops
  const getAllPhotos = useCallback(async (): Promise<Photo[]> => {
    try {
      return photosForLivePlan(await photoStorage.getAllPhotos(signedInAsRef.current));
    } catch (error) {
      console.error("Error getting all photos:", error);
      return [];
    }
  }, []);

  /** Deleted here: a cloud list asked for before that must not bring them back. */
  const deletedPhotosRef = useRef(new Set<string>());

  // Delete a photo - memoized to prevent infinite loops
  const deletePhoto = useCallback(async (photoId: string) => {
    try {
      // Best-effort: delete cloud metadata + storage object (if logged in)
      const existing = await photoStorage.getPhoto(photoId);
      // From this phone first: if it was still waiting, or on its way, it must
      // not go up any more, or be missed.
      deletedPhotosRef.current.add(photoId);
      await photoStorage.deletePhoto(photoId);
      if (user) {
        dropQueuedPhoto(user.id, photoId);
        try {
          // Still in the cloud: let the next read show it again.
          if (!(await deleteCheckpointPhoto(photoId))) deletedPhotosRef.current.delete(photoId);
        } catch (err) {
          deletedPhotosRef.current.delete(photoId);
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
      const before = await photoStorage.getAllPhotos(user.id);
      const photosResult = await loadCheckpointPhotosResult();
      if (!stillSignedInAs(user.id)) return false;
      if (photosResult.ok) {
        // The cloud wins for the photos it has, but a photo it has never seen
        // (its upload or its row failed) stays on this phone instead of being
        // wiped with the cache. See photoMerge.ts.
        const local = await photoStorage.getAllPhotos(user.id);
        const cloud = photosResult.data.filter((photo) => !deletedPhotosRef.current.has(photo.id));
        const merged = mergeCloudPhotos(local, cloud);
        // Write first, then remove only what the cloud says is gone, so a
        // failed write can't leave the store empty.
        const inCloud = new Set(cloud.map((photo) => photo.id));
        await photoStorage.upsertPhotos(merged.filter((photo) => inCloud.has(photo.id)).map((photo) => ({ ...photo, ownerId: user.id })));
        const keep = new Set(merged.map((photo) => photo.id));
        // Only what was already sent before the list was asked for: a photo that
        // went up meanwhile is too new to be on it.
        const known = new Set(before.filter((photo) => !notInCloudYet(photo)).map((photo) => photo.id));
        for (const photo of local) {
          if (!keep.has(photo.id) && known.has(photo.id)) await photoStorage.deletePhoto(photo.id);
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
    if (!accountSettled) return;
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
  }, [user, accountSettled, authChecked, reloadPhotosFromCloud]);

  const photosState: PhotosState =
    !user ? "ready" : photosRead?.userId !== user.id ? "loading" : photosRead.ok ? "ready" : "failed";

  // Refresh coupons - memoized to prevent infinite loops
  // Only load custom coupons if user is authenticated
  const refreshCoupons = useCallback(async () => {
    // Only the newest read may fill the book: an older one can be someone else's.
    const run = ++couponsRun.current;
    setCouponsFailedFor(null);
    if (!user) {
      // Nobody signed in: the made-up ones, with nothing to read or to hide.
      couponsForRef.current = null;
      setCouponsFor(null);
      setBuiltInCoupons(null);
      setCoupons(SAMPLE_COUPONS);
      return;
    }
    try {
      let wholeBook = true;
      let disabledIds: number[] = [];
      let couponOrder: string[] = [];
      // Only the first coupon's words depend on it, so the book doesn't wait long.
      const coupleRead = Promise.race([
        loadCoupleResult(user.id),
        new Promise<{ ok: false }>((resolve) => setTimeout(() => resolve({ ok: false }), COUPLE_PATIENCE_MS)),
      ]);
      // Asked for together: one slow answer shouldn't hold back the next question.
      const settingsRead = readAdminSettings();
      const customRead = loadCustomCouponsResult();
      const giftsRead = loadClaimedGifts();
      try {
        const { settings, couponsOk } = await settingsRead;
        wholeBook = couponsOk;
        disabledIds = settings.disabledDefaultCoupons || [];
        couponOrder = settings.couponOrder ?? [];
      } catch (settingsError) {
        console.warn("Could not load admin settings for coupons, using defaults:", settingsError);
      }

      let customCoupons: any[] = [];
      let customCouponsRead = false;
      let oldestCouponAt: number | null = null;
      console.log("Loading custom coupons for user:", user.email);
      try {
        const couponsResult = await customRead;
        if (couponsResult.ok) {
          customCoupons = couponsResult.data;
          customCouponsRead = true;
          if (customCoupons.length > 0) oldestCouponAt = Math.min(...customCoupons.map((coupon) => coupon.createdAt));
          // Only this phone's copy: a private window keeps none, and the book is fine without.
          await saveCustomCouponsToIndexedDB(couponsResult.data).catch((err) =>
            console.warn("Failed to keep a copy of the custom coupons:", err)
          );
          console.log("Using Supabase coupons:", customCoupons.length);
        } else {
          wholeBook = false;
          customCoupons = await getAllCustomCoupons();
          console.log("Supabase unavailable, using IndexedDB coupons:", customCoupons.length);
        }
      } catch (customError) {
        console.warn("Could not load custom coupons from Supabase:", customError);
        wholeBook = false;
        try {
          customCoupons = await getAllCustomCoupons();
          console.log("Fallback to IndexedDB coupons:", customCoupons.length);
        } catch (fallbackError) {
          console.warn("Could not load custom coupons from IndexedDB:", fallbackError);
        }
      }

      // Books from before the swap keep their first coupon. If the couple can't
      // be read, go by what this phone last knew, then by the account's own age.
      const pair = await coupleRead;
      const known = pair.ok === true && customCouponsRead;
      const answer = keepsZooCoupon({ accountCreatedAt: user.created_at, couple: pair.ok === true ? pair.couple : null, oldestCouponAt });
      const keepsZoo = known ? answer : rememberedZoo(deviceStore(), user.id) ?? answer;
      if (known) rememberZoo(deviceStore(), user.id, keepsZoo);
      const builtIns = starterCoupons(keepsZoo);
      if (run === couponsRun.current) setBuiltInCoupons(builtIns);
      const defaultCoupons: CouponType[] = builtIns.filter((coupon) => !disabledIds.includes(coupon.id));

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
      try {
        const claimedGifts = await giftsRead;
        mergedCoupons = [...mergedCoupons, ...claimedGifts.map(giftToCoupon)];
      } catch (giftError) {
        console.warn("Could not load claimed mystery gifts:", giftError);
      }

      if (run !== couponsRun.current) return;
      if (!wholeBook) {
        setCouponsFailedFor(user.id);
        if (couponsForRef.current === user.id) return; // the book in hand is better
      } else {
        couponsForRef.current = user.id;
        setCouponsFor(user.id);
      }
      setCoupons(mergedCoupons);
    } catch (error) {
      console.error("Error refreshing coupons:", error);
      if (run !== couponsRun.current) return;
      setCouponsFailedFor(user.id);
    }
  }, [user]);

  // Load coupons once we know whose they are, and again when that changes
  useEffect(() => {
    if (accountSettled) void refreshCoupons();
  }, [refreshCoupons, accountSettled, authChecked, signalBack]);

  // Reload stamps from cloud (useful when user logs in)
  const reloadStampsFromCloud = useCallback(async () => {
    if (!user) {
      console.warn("User must be authenticated to reload from cloud");
      return;
    }

    await refreshStops(user.id);
  }, [user, refreshStops]);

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
      // A new day starts empty: the examples are hidden for this account, whatever
      // the site's own switch says. Not worth stopping setup for when it doesn't
      // save, since they can hide them on the Customise page too.
      if (await saveCoupleSettings({ disabledDefaultStamps: initialItinerary.map((stop) => stop.title) })) void refreshStops(user.id);
      setProfile(read.ok && read.profile ? read.profile : newProfile);
      // Offer the link step only now. `redeem_invite` returns 'no_profile'
      // until the row above exists, because couple_id is stamped onto it —
      // so asking for a code any earlier would reject every valid code.
      setShowPartnerPrompt(true);
    } finally {
      setIsSubmittingProfile(false);
    }
  }, [user, refreshStops]);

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
  const journeyKeys = user && stopsFor === user.id ? itineraryState.map(activeCheckpointKey).join("\n") : "";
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
    forgetLastStops(deviceStore()); // those were the pre-link ones
    window.location.reload();
  }, []);

  // Granting coins lives in src/utils/couples.ts now, called straight from the
  // admin panel: it needs a target (me / partner) that this context has no say
  // in, and the RPC gates on `is_pair_owner()` server-side. A second wrapper
  // here would only be a second thing to keep in step.

  // ---- Weak signal mode: send what's waiting whenever the signal may be back.
  const [offlineStatus, setOfflineStatus] = useState<OfflineStatus>({ label: "all-synced", pending: 0 });

  const sendPhotos = useCallback(async (): Promise<void> => {
    if (!user) return;
    const { synced } = await flushWaitingPhotos(user.id);
    if (synced > 0) await refreshPhotos(); // they have an address now
  }, [user, refreshPhotos]);

  /** Resolves how many stamps, drops and coins are still waiting. Photos go up beside them. */
  const flushOffline = useCallback(async (): Promise<number> => {
    if (!user) return 0;
    void sendPhotos();
    const { synced, pending } = await flushOfflineQueue(user.id);
    if (synced > 0) await refetchProfile(user.id); // drops and coins may have landed
    return pending;
  }, [user, sendPhotos, refetchProfile]);

  /**
   * Save a new photo on this phone first, then send it. Resolves once it is
   * safe here, and rejects if the phone couldn't keep it. `sent` follows with
   * its address if it went straight up; if not, it is sent when the signal is back.
   */
  const keepPhoto = useCallback(
    async (photo: Photo, stampKey: string): Promise<{ sent: Promise<string | undefined> }> => {
      await upsertPhoto(photo);
      if (!user) return { sent: Promise.resolve(undefined) };
      queueOp(user.id, {
        id: `photo:${photo.id}`,
        kind: "photo",
        photoId: photo.id,
        checkpointId: photo.checkpointId,
        stampKey,
        at: Date.now(),
        attempts: 0,
      });
      const send = async () => {
        await sendPhotos();
        const now = await photoStorage.getPhoto(photo.id);
        if (now?.cloudSynced) return stillSignedInAs(user.id) ? now.storageUrl : undefined;
        // It has to wait here, so ask the browser not to tidy it away when the phone runs low.
        if (now) await navigator.storage?.persist?.().catch(() => false);
        return undefined;
      };
      return { sent: send() };
    },
    [user, upsertPhoto, sendPhotos, stillSignedInAs]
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
  // A new account: hold the page until we know whether setup comes first. A
  // phone that has seen their card before opens straight away, signal or not.
  const awaitingSetupAnswer =
    !!user && authChecked && !profileChecked && !profileLoadFailed && trainerCardEnabled !== false && !hasSeenCard(user.id);
  const couponsStatus: StopsStatus =
    !user || couponsFor === user.id ? "ready" : couponsFailedFor === user.id ? "failed" : "loading";
  const stopsStatus = stopsStatusOf({ userId: user?.id ?? null, stopsFor, failedFor: stopsFailedFor, guestStopsShown });
  // The profile couldn't be read: offer a retry instead of first-time setup.
  // Not over the stops, though: with no signal those are what they came for.
  const profileUnavailable = trainerCardEnabled === true && !!user && profileLoadFailed && !profile && stopsStatus !== "ready";

  const retryProfile = useCallback(() => {
    setProfileRetry((n) => n + 1);
    setStopsRetry((n) => n + 1);
  }, []);

  // The signal is back: read the profile that wouldn't load.
  useEffect(() => {
    if (!profileLoadFailed) return;
    const again = () => setProfileRetry((n) => n + 1);
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [profileLoadFailed]);

  const shownItinerary = useMemo(() => markUpNext(itineraryState), [itineraryState]);

  return (
    <AdventureContext.Provider
      value={{
        itineraryState: stopsStatus === "ready" ? shownItinerary : NO_STOPS,
        stopsStatus,
        retryStops: () => setStopsRetry((n) => n + 1),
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
        builtInCoupons,
        couponsStatus,
        reloadStampsFromCloud,
        livePlan,
        reloadPhotosFromCloud,
        photosState,
        user,
        profile,
        profileFailed: !!user && profileLoadFailed && !profile,
        retryProfile,
        couple,
        adminAccount: {
          checked: authChecked && (!user || coupleCheckedFor === user.id),
          failed: coupleFailed || (authUnknown && !authChecked),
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
        keepPhoto,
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
            onClick={retryProfile}
          >
            Try again
          </button>
        </div>
      ) : awaitingSetupAnswer ? (
        <main className="min-h-screen bg-background" aria-busy="true" />
      ) : needsOnboarding ? (
        <TrainerOnboarding
          onSubmit={handleOnboardingSubmit}
          isSubmitting={isSubmittingProfile}
          userId={user?.id}
          error={onboardingError}
        />
      ) : showPartnerPrompt && !couple?.partnerId ? (
        // One step past onboarding, never a gate: the profile row already
        // exists by now, so skipping here costs nothing — /partner has the same
        // screens for later. An invite made here doesn't end it: they still have
        // to send it, and coming back from doing so reads the couple again.
        <main className="setup fixed inset-0 z-[100] overflow-y-auto bg-background">
          <div className="mx-auto flex min-h-full max-w-md flex-col px-6 pb-8 pt-14">
            <PartnerSetup
              view={pendingInvite() ? "link" : "choose"}
              onClose={() => {
                setShowPartnerPrompt(false);
                navigate("/");
              }}
            />
          </div>
        </main>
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


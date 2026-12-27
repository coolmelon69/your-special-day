/**
 * The diary's "Notify me" switch for this phone/browser.
 *
 * Turning it on asks permission (on the tap itself, which iPhone requires),
 * subscribes through the service worker, and saves the phone's push address
 * in push_subscriptions. Turning it off removes both.
 * The rules it leans on are in `@/utils/pushSupport` (checked by node).
 */
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/utils/supabaseClient";
import {
  pushSupport,
  readPublicKey,
  readPushEnvironment,
  subscriptionToRow,
  urlBase64ToUint8Array,
  type PushAvailability,
} from "@/utils/pushSupport";

export type PushState = PushAvailability | "on" | "off-config";

/** The sender makes and keeps the push keys; the app only ever gets the public half. */
const fetchPublicKey = async (): Promise<string | null> => {
  if (!supabase) return null;
  const { data, error } = await supabase.functions.invoke("notify-partner", {
    body: { kind: "vapid_public_key" },
  });
  return error ? null : readPublicKey(data);
};

const currentSubscription = async (): Promise<PushSubscription | null> => {
  if (!("serviceWorker" in navigator)) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager?.getSubscription()) ?? null;
};

export const usePushNotifications = () => {
  const [availability, setAvailability] = useState<PushAvailability>(() => pushSupport(readPushEnvironment()));
  const [isOn, setIsOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (availability !== "ready") return;
    currentSubscription()
      .then((sub) => {
        if (!cancelled) setIsOn(!!sub);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [availability]);

  const enable = useCallback(async () => {
    if (!supabase) return;
    setError(null);
    setBusy(true);
    try {
      // First thing in the tap: iPhone only shows the prompt from a direct tap.
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setAvailability(pushSupport(readPushEnvironment()));
        return;
      }
      const publicKey = await fetchPublicKey();
      if (!publicKey) throw new Error("The push key isn't available yet.");
      await navigator.serviceWorker.register("/sw.js");
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        }));
      const row = subscriptionToRow(sub.toJSON());
      if (!row) throw new Error("This browser gave an unusable push address.");
      const { error: saveError } = await supabase
        .from("push_subscriptions")
        .upsert(
          { ...row, user_agent: navigator.userAgent.slice(0, 300) },
          { onConflict: "user_id,endpoint" },
        );
      if (saveError) {
        await sub.unsubscribe().catch(() => {});
        throw saveError;
      }
      setIsOn(true);
    } catch (err) {
      console.error("Could not turn on diary notifications:", err);
      setError("Couldn't turn notifications on. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }, []);

  const disable = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      const sub = await currentSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe();
        await supabase?.from("push_subscriptions").delete().eq("endpoint", endpoint);
      }
      setIsOn(false);
    } catch (err) {
      console.error("Could not turn off diary notifications:", err);
      setError("Couldn't turn notifications off. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }, []);

  const state: PushState = !supabase ? "off-config" : isOn ? "on" : availability;
  return { state, busy, error, enable, disable };
};

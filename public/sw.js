/*
 * Service worker for Your Special Day.
 * Only two jobs: show diary push notifications, and open the diary on tap.
 * It deliberately has no "fetch" handler, so pages are never served from a
 * stale cache and every deploy shows up as soon as it's live.
 */
const FALLBACK = { title: "Your Special Day", body: "Something new in your diary", url: "/diary", tag: "diary-entry" };

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

const readPayload = (data) => {
  if (!data) return FALLBACK;
  try {
    const p = data.json();
    return {
      title: typeof p.title === "string" && p.title ? p.title : FALLBACK.title,
      body: typeof p.body === "string" ? p.body : FALLBACK.body,
      url: typeof p.url === "string" ? p.url : FALLBACK.url,
      tag: typeof p.tag === "string" ? p.tag : FALLBACK.tag,
    };
  } catch (e) {
    return FALLBACK;
  }
};

self.addEventListener("push", (event) => {
  // Every push must show a notification: iPhone revokes the subscription of a
  // web app that receives pushes without showing one.
  const p = readPayload(event.data);
  event.waitUntil(
    self.registration.showNotification(p.title, {
      body: p.body,
      tag: p.tag,
      renotify: true,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      data: { url: p.url },
    })
  );
});

/** Only ever a page on this site. */
const sameSiteUrl = (raw) => {
  try {
    const u = new URL(raw || "/", self.location.origin);
    return u.origin === self.location.origin ? u.href : new URL("/", self.location.origin).href;
  } catch (e) {
    return new URL("/", self.location.origin).href;
  }
};

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = sameSiteUrl(event.notification.data && event.notification.data.url);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => c.url && c.url.startsWith(self.location.origin));
      if (open) {
        return open.focus().then(() => (open.navigate ? open.navigate(target) : undefined));
      }
      return self.clients.openWindow(target);
    })
  );
});

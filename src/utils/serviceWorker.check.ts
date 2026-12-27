/**
 * Self-check for public/sw.js and the install files. No test framework:
 *   node src/utils/serviceWorker.check.ts
 *
 * Written BEFORE public/sw.js and public/manifest.webmanifest existed (his
 * rule: test first). The service worker runs inside a Node `vm` with a fake
 * `self`, so the real file is what gets checked.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const at = (p: string) => resolve(ROOT, p);

let failures = 0;
let total = 0;
const assert = (label: string, condition: boolean) => {
  total++;
  if (!condition) {
    failures++;
    console.error(`FAIL: ${label}`);
  }
};

type Listener = (event: any) => void;

const loadWorker = () => {
  const listeners: Record<string, Listener[]> = {};
  const shown: { title: string; options: any }[] = [];
  const opened: string[] = [];
  const focused: string[] = [];
  const clientsList: any[] = [];
  const self: any = {
    location: { origin: "https://special-day.example" },
    addEventListener: (type: string, fn: Listener) => {
      (listeners[type] ??= []).push(fn);
    },
    registration: {
      showNotification: async (title: string, options: any) => {
        shown.push({ title, options });
      },
    },
    clients: {
      matchAll: async () => clientsList,
      openWindow: async (url: string) => {
        opened.push(url);
      },
      claim: async () => {},
    },
    skipWaiting: async () => {},
  };
  const src = readFileSync(at("public/sw.js"), "utf8");
  vm.runInNewContext(src, { self, URL, JSON, console, Promise });
  const fire = async (type: string, event: any) => {
    const waits: Promise<unknown>[] = [];
    event.waitUntil = (p: Promise<unknown>) => waits.push(p);
    for (const fn of listeners[type] ?? []) fn(event);
    await Promise.all(waits);
  };
  return { listeners, shown, opened, focused, clientsList, fire, src };
};

const run = async () => {
  // ── files exist and are linked ─────────────────────────────────────────────
  assert("public/sw.js exists", existsSync(at("public/sw.js")));
  assert("public/manifest.webmanifest exists", existsSync(at("public/manifest.webmanifest")));
  if (!existsSync(at("public/sw.js")) || !existsSync(at("public/manifest.webmanifest"))) {
    console.log(`${total - failures}/${total} service worker checks passed`);
    process.exit(1);
  }

  const manifest = JSON.parse(readFileSync(at("public/manifest.webmanifest"), "utf8"));
  assert("manifest opens as its own app (needed for iPhone push)", manifest.display === "standalone");
  assert("manifest starts at the home page", manifest.start_url === "/");
  assert("manifest has a short name for the Home Screen", typeof manifest.short_name === "string" && manifest.short_name.length > 0);
  const sizes = (manifest.icons ?? []).map((i: any) => i.sizes);
  assert("manifest has a 192px icon", sizes.includes("192x192"));
  assert("manifest has a 512px icon", sizes.includes("512x512"));
  for (const icon of manifest.icons ?? []) {
    assert(`icon file ${icon.src} exists`, existsSync(at(`public${icon.src}`)));
  }

  const html = readFileSync(at("index.html"), "utf8");
  assert("index.html links the manifest", html.includes('rel="manifest"') && html.includes("/manifest.webmanifest"));
  assert("index.html has an apple-touch-icon for the Home Screen", html.includes('rel="apple-touch-icon"'));
  assert(
    "index.html marks the page as a Home Screen web app on iPhone",
    html.includes('name="apple-mobile-web-app-capable"') || html.includes('name="mobile-web-app-capable"'),
  );

  const vercel = JSON.parse(readFileSync(at("vercel.json"), "utf8"));
  const swHeaders = (vercel.headers ?? []).find((h: any) => h.source === "/sw.js");
  assert(
    "sw.js is never cached by the CDN, so fixes reach phones",
    !!swHeaders?.headers?.some((h: any) => h.key === "Cache-Control" && /no-cache|max-age=0/.test(h.value)),
  );

  // ── the worker itself ──────────────────────────────────────────────────────
  {
    const w = loadWorker();
    assert("handles push", (w.listeners.push ?? []).length === 1);
    assert("handles notification taps", (w.listeners.notificationclick ?? []).length === 1);
    assert("does not intercept page loads (no stale-cache bugs)", (w.listeners.fetch ?? []).length === 0);
  }
  {
    const w = loadWorker();
    const payload = { title: "New diary entry", body: "From Shafeeq", url: "/diary", tag: "diary-entry" };
    await w.fire("push", { data: { json: () => payload, text: () => JSON.stringify(payload) } });
    assert("shows one notification", w.shown.length === 1);
    assert("uses the sent title", w.shown[0]?.title === "New diary entry");
    assert("uses the sent body", w.shown[0]?.options?.body === "From Shafeeq");
    assert("keeps where to go on the notification", w.shown[0]?.options?.data?.url === "/diary");
    assert("stacks by tag", w.shown[0]?.options?.tag === "diary-entry");
  }
  {
    const w = loadWorker();
    await w.fire("push", { data: null });
    assert("an empty push still shows something (iPhone revokes silent pushes)", w.shown.length === 1);
  }
  {
    const w = loadWorker();
    await w.fire("push", { data: { json: () => { throw new Error("bad"); }, text: () => "garbled" } });
    assert("a garbled push still shows something", w.shown.length === 1);
  }
  {
    const w = loadWorker();
    let closed = false;
    await w.fire("notificationclick", { notification: { data: { url: "/diary" }, close: () => (closed = true) } });
    assert("tap closes the notification", closed);
    assert("tap with no open app opens the diary", w.opened.length === 1 && w.opened[0] === "https://special-day.example/diary");
  }
  {
    const w = loadWorker();
    const navigated: string[] = [];
    let didFocus = false;
    w.clientsList.push({
      url: "https://special-day.example/",
      focus: async () => {
        didFocus = true;
      },
      navigate: async (u: string) => {
        navigated.push(u);
      },
    });
    await w.fire("notificationclick", { notification: { data: { url: "/diary" }, close: () => {} } });
    assert("tap with the app open reuses that window", didFocus && w.opened.length === 0);
    assert("…and takes it to the diary", navigated[0] === "https://special-day.example/diary");
  }
  {
    const w = loadWorker();
    await w.fire("notificationclick", { notification: { data: { url: "https://evil.example/x" }, close: () => {} } });
    assert("a tap never leaves the app's own site", w.opened[0] === "https://special-day.example/");
  }

  console.log(`${total - failures}/${total} service worker checks passed`);
  if (failures > 0) process.exit(1);
};

run().catch((err) => {
  console.error("FAIL: serviceWorker.check threw", err);
  process.exit(1);
});

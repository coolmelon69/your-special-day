/**
 * Tests for how pop-ups treat the keyboard and the page behind. Written before
 * the change.
 *
 *   node src/utils/dialogLayer.check.ts
 *
 * The stamp and sign-in pop-ups ignored Escape, didn't say they were dialogs,
 * let Tab wander off behind them and let the page scroll. The first half runs
 * the shared helper on a small stand-in for a page; the second half checks that
 * each pop-up uses it.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// ─── a small page ───
type Handler = (e: Record<string, unknown>) => void;
class El {
  parent: El | null = null;
  children: El[] = [];
  role = "";
  button = false;
  shown = true;
  style = { overflow: "" };
  name: string;
  constructor(name: string) { this.name = name; }
  add(...kids: El[]): this { for (const k of kids) { k.parent = this; this.children.push(k); } return this; }
  get isConnected(): boolean { let e: El | null = this; while (e.parent) e = e.parent; return e === page.body; }
  contains(o: El | null): boolean { for (let e = o; e; e = e.parent) if (e === this) return true; return false; }
  closest(): El | null { for (let e: El | null = this; e; e = e.parent) if (["dialog", "alertdialog", "menu"].includes(e.role)) return e; return null; }
  querySelectorAll(): El[] { return this.children.flatMap((c) => [...(c.button ? [c] : []), ...c.querySelectorAll()]); }
  getClientRects(): unknown[] { return this.shown ? [1] : []; }
  remove(): void { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; if (!page.active.isConnected) page.active = page.body; }
  focus(): void { if (!this.isConnected || page.active === this) return; page.active = this; page.fire("focusin", { target: this }); }
}
const page = {
  body: null as unknown as El,
  active: null as unknown as El,
  handlers: new Map<string, Set<Handler>>(),
  fire(type: string, over: Record<string, unknown> = {}) {
    const event: Record<string, unknown> = { defaultPrevented: false, isComposing: false, shiftKey: false, preventDefault() { event.defaultPrevented = true; }, ...over };
    for (const h of [...(page.handlers.get(type) ?? [])]) h(event);
    return event;
  },
};
const listen = {
  addEventListener: (t: string, h: Handler) => { if (!page.handlers.has(t)) page.handlers.set(t, new Set()); page.handlers.get(t)!.add(h); },
  removeEventListener: (t: string, h: Handler) => { page.handlers.get(t)?.delete(h); },
};
const g = globalThis as unknown as Record<string, unknown>;
g.window = { ...listen };
g.document = { ...listen, get body() { return page.body; }, get activeElement() { return page.active; } };
const button = (name: string) => { const b = new El(name); b.button = true; return b; };
const dialog = (name: string, ...kids: El[]) => { const d = new El(name).add(...kids); d.role = "dialog"; return d; };
const key = (k: string, over = {}) => page.fire("keydown", { key: k, ...over });

const helper = await import("./dialogLayer.ts").catch(() => null);
let failed = 0;
let passed = 0;
const test = (label: string, fn: () => void) => {
  page.body = new El("body");
  page.active = page.body;
  page.handlers.clear();
  try {
    fn();
    passed++;
    console.log(`  ok    ${label}`);
  } catch (error) {
    failed++;
    console.log(`  FAIL  ${label}\n        ${(error as Error).message.split("\n")[0]}`);
  }
};
const open = (panel: El, close: () => void = () => {}) => helper!.openDialogLayer(panel as unknown as HTMLElement, close);

test("opening moves focus in and stops the page behind from scrolling", () => {
  const opener = button("stamp"), pop = dialog("pop", button("x"));
  page.body.style.overflow = "auto";
  page.body.add(opener, pop); opener.focus();
  const done = open(pop);
  assert.equal(page.active.name, "pop");
  assert.equal(page.body.style.overflow, "hidden");
  done();
  assert.equal(page.active.name, "stamp", "closing gives focus back");
  assert.equal(page.body.style.overflow, "auto", "and the page scrolls as before");
});
test("Escape closes it, once", () => {
  let closed = 0; const pop = dialog("pop", button("x")); page.body.add(pop);
  const done = open(pop, () => { closed++; });
  key("Escape"); assert.equal(closed, 1);
  done(); key("Escape"); assert.equal(closed, 1, "nothing is listening afterwards");
});
test("Escape while typing in another script only ends the typing", () => {
  let closed = 0; const pop = dialog("pop", button("x")); page.body.add(pop);
  const done = open(pop, () => { closed++; });
  key("Escape", { isComposing: true }); assert.equal(closed, 0); done();
});
test("Tab goes round inside", () => {
  const a = button("a"), b = button("b"), behind = button("behind"), pop = dialog("pop", a, b);
  page.body.add(behind, pop); const done = open(pop);
  key("Tab"); assert.equal(page.active.name, "a", "from the panel itself to the first");
  b.focus(); key("Tab"); assert.equal(page.active.name, "a");
  key("Tab", { shiftKey: true }); assert.equal(page.active.name, "b");
  done();
});
test("something not shown, like a hidden file field, doesn't break the round", () => {
  const a = button("a"), b = button("b"), file = button("file"); file.shown = false;
  const pop = dialog("pop", a, b, file); page.body.add(pop); const done = open(pop);
  b.focus(); key("Tab"); assert.equal(page.active.name, "a"); done();
});
test("focus that lands on the page behind is brought back", () => {
  const behind = button("behind"), pop = dialog("pop", button("a")); page.body.add(behind, pop);
  const done = open(pop); behind.focus(); assert.equal(page.active.name, "pop"); done();
});
test("only the pop-up on top answers", () => {
  const log: string[] = []; const under = dialog("under", button("photo")), top = dialog("top", button("snap"));
  page.body.add(under, top);
  const doneUnder = open(under, () => log.push("under")); under.children[0].focus();
  const doneTop = open(top, () => log.push("top"));
  key("Escape"); assert.deepEqual(log, ["top"]);
  doneTop();
  assert.equal(page.active.name, "photo", "focus goes back to the one under it");
  assert.equal(page.body.style.overflow, "hidden", "which still holds the page still");
  key("Escape"); assert.deepEqual(log, ["top", "under"]); doneUnder();
});
test("both closing at once leaves the page scrolling, whichever goes first", () => {
  for (const topFirst of [true, false]) {
    page.body = new El("body"); page.active = page.body;
    const opener = button("stamp"), under = dialog("under", button("check in")), top = dialog("top", button("continue"));
    page.body.add(opener, under, top); opener.focus();
    const doneUnder = open(under); under.children[0].focus();
    const doneTop = open(top);
    if (topFirst) { doneTop(); doneUnder(); } else { doneUnder(); doneTop(); }
    assert.equal(page.body.style.overflow, "", `top first: ${topFirst}`);
    assert.equal(page.active.name, "stamp", `top first: ${topFirst}`);
  }
});
test("a menu or a question opened over it keeps its own keyboard", () => {
  let closed = 0; const pop = dialog("pop", button("navigate")), item = button("maps"), menu = new El("menu").add(item); menu.role = "menu";
  page.body.add(pop, menu); const done = open(pop, () => { closed++; });
  item.focus(); assert.equal(page.active.name, "maps", "focus isn't dragged out of it");
  key("Tab"); assert.equal(page.active.name, "maps");
  key("Escape", { defaultPrevented: true }); assert.equal(closed, 0, "the menu used that Escape"); done();
});
test("closing doesn't take focus from somewhere they have since gone", () => {
  const opener = button("stamp"), pop = dialog("pop", button("x")), next = button("next"); page.body.add(opener, pop, next); opener.focus();
  const done = open(pop); page.active = next; done(); assert.equal(page.active.name, "next");
});
test("an opener that has gone is left alone", () => {
  const opener = button("stamp"), pop = dialog("pop", button("x")); page.body.add(opener, pop); opener.focus();
  const done = open(pop); opener.remove(); done(); assert.equal(page.body.style.overflow, "");
});

// ─── each pop-up ───
const read = (path: string): string => readFileSync(path, "utf8");
const POPUPS: [string, string, number][] = [
  ["stamp details", "src/pages/StampsPage.tsx", 1],
  ["sign in and register", "src/components/AuthModal.tsx", 1],
  ["add a photo", "src/components/PhotoCaptureModal.tsx", 1],
  ["edit a photo", "src/components/PhotoEditor.tsx", 1],
  ["what a stop gave", "src/components/PokeStopRevealModal.tsx", 1],
  ["memory book photo", "src/pages/MemoryBookPage.tsx", 1],
  ["camera roll photo, and choosing a checkpoint", "src/pages/CameraPage.tsx", 2],
  ["bag item", "src/components/BagTab.tsx", 1],
  ["cafe badge", "src/components/cafes/MedalDetailOverlay.tsx", 1],
];
for (const [name, file, count] of POPUPS) {
  test(`${name}: a named dialog that uses the helper`, () => {
    const code = read(file);
    assert.equal(code.match(/useDialogLayer\(/g)?.length ?? 0, count, "useDialogLayer");
    assert.equal(code.match(/role="dialog"/g)?.length ?? 0, count, 'role="dialog"');
    assert.equal(code.match(/aria-modal="true"/g)?.length ?? 0, count, "aria-modal");
    assert.ok((code.match(/aria-label(ledby)?=/g)?.length ?? 0) >= count, "a name");
    assert.ok((code.match(/tabIndex=\{-1\}/g)?.length ?? 0) >= count, "focusable");
    for (const old of [/key === "Escape"/, /body\.style\.overflow/]) assert.doesNotMatch(code, old, "its own copy is gone");
  });
}
test("Escape can't throw away an edited photo, or a prize still on its way", () => {
  assert.match(read("src/components/PhotoEditor.tsx"), /if \(!isSaving && !edited\) onClose\(\);/);
  assert.match(read("src/components/PokeStopRevealModal.tsx"), /useDialogLayer\(isOpen, \(\) => \{\s*if \(canContinue\) onContinue\(\);/);
});
test("Escape puts the stickers away before it closes the editor", () => {
  assert.match(read("src/components/PhotoEditor.tsx"), /if \(showStickerPicker\) setShowStickerPicker\(false\);\s*else if \(!isSaving && !edited\) onClose\(\);/);
});
test("the sign-in close button has a name", () => {
  assert.match(read("src/components/AuthModal.tsx"), /aria-label="Close"/);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);

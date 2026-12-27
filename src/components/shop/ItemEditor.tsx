import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, Minus, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DisplayHeading, Eyebrow } from "@/components/editorial";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import CoinPrice from "./CoinPrice";
import ItemPicture, { ItemArt } from "./ItemPicture";
import { DANGER, FOCUS, PLAIN, PRIMARY, ROSE_INK, SHEET } from "./styles";
import { CUSTOM_ICONS, CUSTOM_TINTS, ICON_LABEL, TINTS } from "@/utils/customItemArt";
import {
  MAX_ACTION,
  MAX_NAME,
  MAX_NUMBER,
  TIER_INFO,
  capital,
  changesOf,
  draftFor,
  emptyDraft,
  errorsOf,
  isCustomSlug,
  personName,
  priceHint,
  valuesOf,
  wholeNumber,
  type DraftField,
  type ItemDraft,
} from "@/utils/customItems";
import {
  createCustomItem,
  deleteCustomItem,
  saveItemShopRow,
  type ItemShopRow,
} from "@/utils/itemShopConfig";
import { ITEM_ACTIONS } from "@/utils/itemActions";
import { SHELF_ORDER, tierOf } from "@/utils/itemShop";
import { cn } from "@/lib/utils";

const INPUT = cn(
  "block w-full min-h-[48px] rounded-xl border border-[hsl(270_14%_58%)] bg-card px-3 py-2.5 text-base text-foreground placeholder:text-muted-foreground",
  "aria-[invalid=true]:border-2 aria-[invalid=true]:border-destructive",
  FOCUS,
);
const LABEL = "block font-sans text-[15px] font-semibold leading-snug text-foreground";
const HINT = "font-sans text-sm leading-snug text-muted-foreground";
const FACE = cn(
  "grid h-12 place-items-center rounded-xl border border-border bg-card text-center font-sans text-[15px] font-medium leading-tight",
  "peer-checked:border-2 peer-checked:border-primary peer-checked:bg-primary-light",
  "peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background",
);
const COVER = cn(
  "mt-2 min-h-[64px] w-full rounded-xl border-[1.5px] border-dashed border-[hsl(330_45%_62%)] px-3 py-2 font-sans text-[15px] font-semibold",
  ROSE_INK,
  FOCUS,
);

/** Top to bottom, so a failed save lands on the first one that needs fixing. */
const FIELDS: DraftField[] = ["name", "action", "price", "stock"];
const idOf = (field: DraftField) => `item-${field}`;

const FieldError = ({ field, text }: { field: DraftField; text?: string }) =>
  text ? (
    <p id={`${idOf(field)}-error`} className="mt-1.5 font-sans text-sm font-medium text-destructive">
      {text}
    </p>
  ) : null;

interface PickProps {
  group: string;
  value: string;
  label: string;
  checked: boolean;
  onPick: () => void;
  children: ReactNode;
}

/** A native radio behind a picture, so arrow keys and screen readers just work. */
const Pick = ({ group, value, label, checked, onPick, children }: PickProps) => (
  <label className="relative block cursor-pointer">
    <input
      type="radio"
      name={group}
      value={value}
      checked={checked}
      onChange={onPick}
      aria-label={label}
      className="peer absolute inset-0 z-10 m-0 h-full w-full cursor-pointer scroll-mt-64 opacity-0"
    />
    <span className={FACE} aria-hidden>
      {children}
    </span>
  </label>
);

interface StepperProps {
  field: "price" | "stock";
  what: string;
  min: number;
  value: string;
  error?: string;
  hintId: string;
  onChange: (value: string) => void;
}

const Stepper = ({ field, what, min, value, error, hintId, onChange }: StepperProps) => {
  const bump = (by: number) => {
    const now = wholeNumber(value, min);
    onChange(String(now === null ? min : Math.min(MAX_NUMBER, Math.max(min, now + by))));
  };
  const button = cn(
    "grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-[hsl(270_14%_58%)] bg-card text-foreground transition-colors hover:bg-accent",
    FOCUS,
  );
  return (
    <div className="mt-2 flex max-w-[240px] gap-2">
      <button type="button" aria-label={`One fewer, ${what}`} onClick={() => bump(-1)} className={button}>
        <Minus className="h-5 w-5" aria-hidden />
      </button>
      <input
        id={idOf(field)}
        inputMode="numeric"
        autoComplete="off"
        maxLength={4}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={!!error}
        aria-describedby={`${hintId} ${idOf(field)}-error`}
        className={cn(INPUT, "min-w-0 flex-1 text-center font-mono text-lg")}
      />
      <button type="button" aria-label={`One more, ${what}`} onClick={() => bump(1)} className={button}>
        <Plus className="h-5 w-5" aria-hidden />
      </button>
    </div>
  );
};

export interface ItemEditorProps {
  /** The item being changed, or null for a new one. */
  row: ItemShopRow | null;
  /** A standard item's name and sprite. */
  standard?: { name: string; spriteUrl: string | null };
  me: string;
  partner: string;
  /** Null while it isn't known. */
  myLevel: number | null;
  /** Copies in this person's own bag. The partner's bag can't be read. */
  held: number;
  backLabel: string;
  onLeave: () => void;
  onSaved: (row: ItemShopRow, fresh: boolean) => void;
  onDeleted: (row: ItemShopRow) => void;
}

const ItemEditor = ({
  row,
  standard,
  me,
  partner,
  myLevel,
  held,
  backLabel,
  onLeave,
  onSaved,
  onDeleted,
}: ItemEditorProps) => {
  const custom = !row || isCustomSlug(row.slug);
  const builtIn = row && !custom ? ITEM_ACTIONS[row.slug] : undefined;
  const [start] = useState<ItemDraft>(() =>
    row ? draftFor(row, row.action?.trim() || builtIn?.action || "") : emptyDraft(),
  );
  const [draft, setDraft] = useState(start);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<"leave" | "delete" | null>(null);

  /** A covered promise somebody else wrote stays covered here too, until tapped. */
  const startsCovered = !!row && (custom ? !!row.covered : !!builtIn?.spicy) && row.createdBy !== me;
  const [revealed, setRevealed] = useState(!startsCovered);

  const patch = (next: Partial<ItemDraft>) => setDraft((current) => ({ ...current, ...next }));
  const errors = tried ? errorsOf(draft, custom) : {};
  const dirty = JSON.stringify(draft) !== JSON.stringify(start);
  const price = wholeNumber(draft.price, 1);
  const tier = price === null ? null : tierOf(price);
  const name = custom ? draft.name.trim() || "Your item" : (standard?.name ?? "");
  const soldOut = draft.limited && wholeNumber(draft.stock, 0) === 0;
  const previewCovered = draft.covered || !revealed;

  // Closing the tab or reloading with something typed gets the browser's own question.
  useEffect(() => {
    if (!dirty) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);

  // The preview stops sticking while someone types, so the keyboard leaves room
  // for the field. It comes back a moment later, not under the finger that ended it.
  const [typing, setTyping] = useState(false);
  const typingTimer = useRef<number>();
  useEffect(() => () => window.clearTimeout(typingTimer.current), []);
  const isTextField = (target: EventTarget) =>
    target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && target.type === "text");

  const leave = () => (dirty ? setAsking("leave") : onLeave());

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setTried(true);
    const problems = errorsOf(draft, custom);
    const first = FIELDS.find((field) => problems[field]);
    if (first) {
      const input = document.getElementById(idOf(first));
      input?.focus({ preventScroll: true });
      input?.scrollIntoView({ block: "center" });
      return;
    }

    setBusy(true);
    try {
      if (!row) {
        const result = await createCustomItem(valuesOf(draft));
        if ("row" in result) onSaved(result.row, true);
        else if (result.failed === "full") {
          toast.error("Your shop is full. Delete an item you don't need, then try again.");
        } else if (result.failed === "forbidden") {
          toast.error("Link a partner first, then you can add items to your shop.");
        } else toast.error("That didn't save. Check your connection and try again.");
        return;
      }

      const changes = changesOf(start, draft, custom, builtIn?.action ?? null);
      const result = Object.keys(changes).length ? await saveItemShopRow(row.slug, changes) : "ok";
      if (result === "ok") onSaved({ ...row, ...changes }, false);
      else if (result === "forbidden") {
        toast.error(`That didn't save. ${name} may have been deleted from your shop.`);
      } else toast.error("That didn't save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!row || busy) return;
    setBusy(true);
    try {
      const result = await deleteCustomItem(row.slug);
      if (result === "error") {
        toast.error("That didn't delete. Check your connection and try again.");
        return;
      }
      // "forbidden" is no row to delete: the other one got there first.
      onDeleted(row);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={leave}
        className={cn(
          "-ml-1.5 mb-1.5 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg pl-0.5 pr-2 font-sans text-sm font-medium text-muted-foreground hover:text-foreground",
          FOCUS,
        )}
      >
        <ChevronLeft className="h-5 w-5" aria-hidden />
        {backLabel}
      </button>

      <div id="our-shop-title" tabIndex={-1} className="outline-none">
        <Eyebrow>Our shop</Eyebrow>
        <DisplayHeading className="mt-3 text-[42px] [overflow-wrap:anywhere] md:text-5xl lg:text-5xl">
          {custom ? (
            <>
              {row ? "Edit this" : "Create an"} <em>item</em>
            </>
          ) : (
            name
          )}
          <span className="dot-accent">.</span>
        </DisplayHeading>
      </div>

      {row?.createdBy && row.createdBy !== me && (
        <p className="mt-4 rounded-[14px] bg-primary-light px-3.5 py-3 font-sans text-sm leading-normal text-foreground">
          {capital(personName(row.createdBy, me, partner))} made this. You can change it too, and the list
          will show that you did.
        </p>
      )}

      <div
        role="group"
        aria-label="Preview"
        className={cn(
          "z-20 -mx-6 mt-4 flex items-center gap-3.5 border-y border-border bg-background px-6 py-3",
          typing ? "static" : "sticky top-16 md:top-20 [@media(max-height:500px)]:static",
        )}
      >
        <div className="flex w-[98px] shrink-0 flex-col rounded-xl border border-border bg-card p-2 text-center">
          <ItemPicture
            item={{ slug: row?.slug ?? "custom-", icon: draft.icon, tint: draft.tint }}
            spriteUrl={standard?.spriteUrl}
            box={60}
            art={46}
            className="mx-auto"
          />
          <span className="my-1.5 flex min-h-[32px] items-center justify-center font-sans text-xs font-semibold leading-snug">
            <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]">{name}</span>
          </span>
          <span className="flex flex-wrap justify-center gap-x-2 border-t border-border pt-1.5 font-mono text-xs text-muted-foreground">
            <CoinPrice price={price} />
            <span>{soldOut ? "Sold out" : "View"}</span>
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className={cn("font-mono text-xs font-medium uppercase tracking-[0.06em]", ROSE_INK)}>Preview</p>
          <p
            className={cn(
              "mt-1 line-clamp-3 [overflow-wrap:anywhere]",
              previewCovered || !draft.action.trim()
                ? "font-sans text-sm text-muted-foreground"
                : "font-serif text-lg font-semibold leading-tight text-foreground",
            )}
          >
            {previewCovered
              ? "Covered until it's tapped"
              : draft.action.trim() || "What the buyer gets shows here."}
          </p>
          <p className="mt-1.5 font-sans text-[13px] leading-snug text-muted-foreground">
            {tier ? TIER_INFO[tier].label : "No price yet"}
          </p>
        </div>
      </div>

      <form
        noValidate
        onSubmit={save}
        onFocus={(event) => {
          if (!isTextField(event.target)) return;
          window.clearTimeout(typingTimer.current);
          setTyping(true);
        }}
        onBlur={(event) => {
          if (!isTextField(event.target)) return;
          typingTimer.current = window.setTimeout(() => setTyping(false), 400);
        }}
      >
        {custom && (
          <div className="pt-6">
            <label className={LABEL} htmlFor={idOf("name")}>
              Name
            </label>
            <input
              id={idOf("name")}
              type="text"
              maxLength={MAX_NAME}
              autoComplete="off"
              value={draft.name}
              placeholder="Breakfast in bed"
              onChange={(event) => patch({ name: event.target.value })}
              aria-invalid={!!errors.name}
              aria-describedby={`${idOf("name")}-error`}
              className={cn(INPUT, "mt-2")}
            />
            <FieldError field="name" text={errors.name} />
          </div>
        )}

        <div className="pt-6">
          {revealed ? (
            <label className={LABEL} htmlFor={idOf("action")}>
              Redeem for
            </label>
          ) : (
            <span className={LABEL}>Redeem for</span>
          )}
          <p id="item-action-hint" className={cn(HINT, "mt-0.5")}>
            What the one who buys it gets from the other.
          </p>
          {revealed ? (
            <textarea
              id={idOf("action")}
              // Only here after a tap on the cover, which was a request to read it.
              autoFocus={startsCovered}
              rows={2}
              maxLength={MAX_ACTION}
              value={draft.action}
              placeholder="I bring you breakfast in bed"
              onChange={(event) => patch({ action: event.target.value })}
              aria-invalid={!!errors.action}
              aria-describedby={`item-action-hint ${idOf("action")}-error`}
              className={cn(INPUT, "mt-2 min-h-[84px] resize-y leading-snug")}
            />
          ) : (
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className={COVER}
              style={{
                background:
                  "repeating-linear-gradient(135deg, hsl(var(--rose-light)) 0 10px, hsl(330 60% 95%) 10px 20px)",
              }}
            >
              Covered. Tap to read or change it
            </button>
          )}
          <FieldError field="action" text={errors.action} />
        </div>

        <div className="pt-6">
          <label className={LABEL} htmlFor={idOf("price")}>
            Price in coins
          </label>
          <Stepper
            field="price"
            what="price in coins"
            min={1}
            value={draft.price}
            error={errors.price}
            hintId="item-price-hint"
            onChange={(value) => patch({ price: value })}
          />
          <FieldError field="price" text={errors.price} />
          <div className="mt-3 grid grid-cols-3 gap-1" aria-hidden>
            {SHELF_ORDER.map((shelf) => (
              <span
                key={shelf}
                className={cn(
                  "block border-t-[5px] pt-1.5 font-sans text-xs leading-snug",
                  shelf === tier ? "border-primary text-foreground" : "border-border text-muted-foreground",
                )}
              >
                <b className={cn("block", shelf === tier ? "font-semibold" : "font-medium")}>
                  {TIER_INFO[shelf].label}
                </b>
                {TIER_INFO[shelf].band}
              </span>
            ))}
          </div>
          <p id="item-price-hint" className={cn(HINT, "mt-2")}>
            {priceHint(price, myLevel)}
          </p>
        </div>

        {custom && (
          <>
            <fieldset className="min-w-0 pt-6">
              <legend className={cn(LABEL, "float-left w-full")}>Picture</legend>
              <div className="clear-both grid grid-cols-6 gap-1.5 pt-2.5">
                {CUSTOM_ICONS.map((icon) => (
                  <Pick
                    key={icon}
                    group="item-icon"
                    value={icon}
                    label={ICON_LABEL[icon]}
                    checked={draft.icon === icon}
                    onPick={() => patch({ icon })}
                  >
                    <ItemArt icon={icon} tint="lilac" size={32} />
                  </Pick>
                ))}
              </div>
            </fieldset>

            <fieldset className="min-w-0 pt-6">
              <legend className={cn(LABEL, "float-left w-full")}>Colour</legend>
              <div className="clear-both grid grid-cols-6 gap-1.5 pt-2.5">
                {CUSTOM_TINTS.map((tint) => (
                  <Pick
                    key={tint}
                    group="item-tint"
                    value={tint}
                    label={TINTS[tint].label}
                    checked={draft.tint === tint}
                    onPick={() => patch({ tint })}
                  >
                    <span
                      className="block h-7 w-7 rounded-full border border-[hsl(270_15%_45%_/_0.45)]"
                      style={{ background: TINTS[tint].fill }}
                    />
                  </Pick>
                ))}
              </div>
            </fieldset>
          </>
        )}

        <fieldset className="min-w-0 pt-6">
          <legend className={cn(LABEL, "float-left w-full")}>How many can be bought</legend>
          <div className="clear-both grid grid-cols-2 gap-2 pt-2">
            <Pick
              group="item-limit"
              value="none"
              label="No limit"
              checked={!draft.limited}
              onPick={() => patch({ limited: false })}
            >
              No limit
            </Pick>
            <Pick
              group="item-limit"
              value="some"
              label="Set a number"
              checked={draft.limited}
              onPick={() => patch({ limited: true })}
            >
              Set a number
            </Pick>
          </div>
          {draft.limited && (
            <div className="mt-3.5">
              <label className={LABEL} htmlFor={idOf("stock")}>
                Number in the shop
              </label>
              <p id="item-stock-hint" className={cn(HINT, "mt-0.5")}>
                0 shows it as sold out.
              </p>
              <Stepper
                field="stock"
                what="number in the shop"
                min={0}
                value={draft.stock}
                error={errors.stock}
                hintId="item-stock-hint"
                onChange={(value) => patch({ stock: value })}
              />
              <FieldError field="stock" text={errors.stock} />
            </div>
          )}
        </fieldset>

        {custom && (
          <label
            htmlFor="item-covered"
            className="mt-7 flex cursor-pointer items-center gap-3.5 rounded-2xl border border-border bg-card p-3.5"
          >
            <span className="min-w-0 flex-1">
              <span id="item-covered-label" className={LABEL}>
                Keep it covered until tapped
              </span>
              <span id="item-covered-hint" className={cn(HINT, "block")}>
                Hides what the buyer gets, in the shop and in the bag, in case someone looks over your shoulder.
              </span>
            </span>
            <Switch
              id="item-covered"
              checked={draft.covered}
              onCheckedChange={(covered) => patch({ covered })}
              aria-labelledby="item-covered-label"
              aria-describedby="item-covered-hint"
              className="data-[state=unchecked]:bg-[hsl(270_12%_58%)]"
            />
          </label>
        )}

        <div className="mt-7 grid gap-2.5">
          <button type="submit" disabled={busy} className={cn(PRIMARY, "w-full")}>
            {busy ? "Saving…" : row ? "Save changes" : "Put it in the shop"}
          </button>
          <button type="button" onClick={leave} disabled={busy} className={cn(PLAIN, "w-full")}>
            Cancel
          </button>
        </div>

        {row && (
          <p className={cn(HINT, "mt-3")}>
            {custom
              ? "Changes are for new copies. Any already bought stay as they were."
              : "Copies already in a bag change too."}
          </p>
        )}
      </form>

      {row && custom && (
        <div className="mt-8 border-t border-border pt-5">
          <button
            type="button"
            onClick={() => setAsking("delete")}
            className={cn(
              "-ml-1 inline-flex min-h-[44px] items-center gap-2 rounded-lg px-1.5 font-sans text-[15px] font-semibold text-destructive",
              FOCUS,
            )}
          >
            <Trash2 className="h-[18px] w-[18px]" aria-hidden />
            Delete this item
          </button>
        </div>
      )}

      <AlertDialog open={asking === "leave"} onOpenChange={(open) => !open && setAsking(null)}>
        <AlertDialogContent className={SHEET}>
          <AlertDialogTitle className="font-serif text-[27px] font-bold leading-tight">
            Leave without saving?
          </AlertDialogTitle>
          <AlertDialogDescription className="text-[15px]">
            {row ? "Your changes will be lost." : "This item will be lost."}
          </AlertDialogDescription>
          <div className="grid gap-2.5">
            <AlertDialogCancel className={cn(PRIMARY, "mt-0 hover:text-primary-foreground")}>
              Keep editing
            </AlertDialogCancel>
            <AlertDialogAction className={PLAIN} onClick={onLeave}>
              Leave
            </AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>

      {row && custom && (
        <AlertDialog open={asking === "delete"} onOpenChange={(open) => !open && !busy && setAsking(null)}>
          <AlertDialogContent className={SHEET}>
            <ItemPicture item={row} box={72} art={54} />
            <AlertDialogTitle className="font-serif text-[27px] font-bold leading-tight [overflow-wrap:anywhere]">
              Delete {row.name}?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-[15px]">
                <p>It leaves the shop for both of you and can't be brought back.</p>
                <p>
                  {held > 0 && `You have ${held} in your bag. `}
                  Anything already bought can still be used.
                </p>
              </div>
            </AlertDialogDescription>
            <div className="grid gap-2.5">
              <AlertDialogCancel disabled={busy} className={cn(PLAIN, "mt-0")}>
                Keep it
              </AlertDialogCancel>
              <AlertDialogAction
                className={DANGER}
                disabled={busy}
                onClick={(event) => {
                  // Stay open until the database has answered.
                  event.preventDefault();
                  void remove();
                }}
              >
                {busy ? "Deleting…" : "Delete item"}
              </AlertDialogAction>
            </div>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
};

export default ItemEditor;

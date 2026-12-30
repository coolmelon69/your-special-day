import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import QRCode from "react-qr-code";
import { Coins, Copy, Printer } from "lucide-react";
import { toast } from "sonner";
import ActionMenu from "@/components/admin/kit/ActionMenu";
import { useAdminTools } from "@/components/admin/kit/AdminProvider";
import EditPanel from "@/components/admin/kit/EditPanel";
import ItemList, { actionItems, type ListItem } from "@/components/admin/kit/ItemList";
import { Empty, Field, GroupLabel, ListTools, Loading, SectionHead } from "@/components/admin/kit/Parts";
import { inputCls, plainBtn, primaryBtn } from "@/components/admin/kit/styles";
import { rowActions, sameDraft, type RowActionId } from "@/utils/adminItems";
import { countLine } from "@/utils/adminSections";
import {
  createMysteryGift,
  deleteMysteryGift,
  formatGiftCode,
  generateGiftCode,
  giftQRValue,
  listMyMysteryGifts,
  type MysteryGift,
} from "@/utils/mysteryGifts";

/* One row here is one physical card. The code is generated in the browser so
   the QR can render before the insert comes back; the unique index in
   sql/2026-08-23-mystery-gifts.sql is what actually settles collisions. */

const COLOR_PRESETS = [
  { label: "Pink to Rose", value: "from-pink-400 to-rose-500" },
  { label: "Amber to Orange", value: "from-amber-400 to-orange-500" },
  { label: "Purple to Indigo", value: "from-purple-400 to-indigo-500" },
  { label: "Blue to Cyan", value: "from-blue-400 to-cyan-500" },
  { label: "Green to Emerald", value: "from-green-400 to-emerald-500" },
  { label: "Red to Pink", value: "from-red-400 to-pink-500" },
];

const emptyForm = {
  title: "",
  description: "",
  emoji: "🎁",
  color: COLOR_PRESETS[0].value,
  /** Kept as the raw string so the field can be emptied while typing. Parsed
   *  once on submit; anything unparseable is a coupon-only card. */
  coins: "",
  note: "",
};

/** `claim_mystery_gift` clamps to this too — the field just says so out loud
 *  rather than letting an admin type 5000 and quietly get 500. */
const MAX_GIFT_COINS = 500;

/** The panel shows the form for a new card, or one card from the list. */
type Panel = { mode: "new" } | { mode: "card"; id: string; justSealed?: boolean };

const openedOn = (gift: MysteryGift) =>
  gift.claimedAt
    ? `Opened ${new Date(gift.claimedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`
    : "Opened";

/** An envelope with the QR card standing out of it. A new gift folds open once. */
const GiftCard = ({ gift, justSealed }: { gift: MysteryGift; justSealed: boolean }) => {
  const still = useReducedMotion() || !justSealed;
  const ease = [0.16, 1, 0.3, 1] as const;
  return (
    <div className="relative mx-auto mt-28 aspect-[7/5] w-full max-w-[280px] [perspective:700px]">
      <div className="absolute inset-0 rounded-xl bg-[hsl(330_50%_80%)]" />
      <motion.div
        className="absolute inset-0 origin-top bg-[hsl(330_52%_74%)] [clip-path:polygon(0_0,100%_0,50%_58%)]"
        initial={still ? false : { rotateX: 0 }}
        animate={{ rotateX: 180 }}
        transition={{ duration: 0.5, ease }}
      />
      <div className="absolute inset-0 grid place-items-end justify-center rounded-xl bg-[hsl(330_60%_90%)] p-3 text-sm font-medium text-[hsl(330_55%_38%)] [clip-path:polygon(0_0,50%_52%,100%_0,100%_100%,0_100%)]">
        {gift.isClaimed ? openedOn(gift) : "Sealed"}
      </div>
      <motion.div
        className="absolute inset-x-[22%] bottom-[34%] rounded-lg bg-white p-2.5 shadow-romantic"
        initial={still ? false : { y: "62%", opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.5, ease, delay: still ? 0 : 0.2 }}
      >
        <QRCode value={giftQRValue(gift.code)} size={256} level="Q" className="block h-auto w-full" />
      </motion.div>
    </div>
  );
};

const MysteryGiftsManager = () => {
  const navigate = useNavigate();
  const { ask, leave } = useAdminTools();
  const [gifts, setGifts] = useState<MysteryGift[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [panel, setPanel] = useState<Panel | null>(null);
  const patch = (changes: Partial<typeof emptyForm>) => setForm((current) => ({ ...current, ...changes }));
  const close = () => setPanel(null);

  const refresh = useCallback(async () => {
    setGifts(await listMyMysteryGifts());
    setIsLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleCreate = async () => {
    if (isSaving) return;
    if (!form.title.trim() || !form.description.trim()) {
      toast.error("A gift needs a name and a promise.");
      return;
    }

    setIsSaving(true);
    const code = generateGiftCode();
    // Left off the payload entirely when it's zero, so a coupon-only card looks
    // exactly like every gift authored before coins existed.
    const coins = Math.min(MAX_GIFT_COINS, Math.max(0, Math.floor(Number(form.coins) || 0)));
    const id = await createMysteryGift(
      code,
      {
        title: form.title.trim(),
        description: form.description.trim(),
        emoji: form.emoji.trim() || "🎁",
        color: form.color,
        ...(coins > 0 ? { coins } : {}),
      },
      form.note.trim()
    );
    setIsSaving(false);

    if (!id) {
      toast.error("Couldn't make the gift. Nothing was saved, so check the connection and try again.");
      return;
    }

    setForm(emptyForm);
    await refresh();
    setPanel({ mode: "card", id, justSealed: true });
    toast.success("Sealed. Print the card, then hide it somewhere good.");
  };

  const handleDelete = async (gift: MysteryGift) => {
    if (gift.isClaimed) return;
    if (!(await ask({ title: `Delete ${gift.payload.title}?`, body: "The printed card stops working.", yes: "Delete", danger: true }))) return;

    const ok = await deleteMysteryGift(gift.id);
    if (ok) toast(`Deleted ${gift.payload.title}`);
    else toast.error("Couldn't delete it. It may have just been opened, so the list is refreshing.");
    close();
    await refresh();
  };

  const handleCopy = async (gift: MysteryGift) => {
    try {
      await navigator.clipboard.writeText(formatGiftCode(gift.code));
      toast.success("Code copied");
    } catch {
      toast.error("Couldn't copy the code. Read it off the card instead.");
    }
  };

  /* Printing is its own page: a card has to be laid on a sheet with a chosen
     design. window.print() from here printed blank pages. */
  const print = (gift: MysteryGift) => void leave(() => navigate(`/print/gifts?ids=${gift.id}`));

  const handleAction = (id: string, action: RowActionId) => {
    const gift = gifts.find((g) => g.id === id);
    if (!gift) return;
    if (action === "print") print(gift);
    else if (action === "copyCode") void handleCopy(gift);
    else if (action === "delete") void handleDelete(gift);
  };

  if (isLoading) return <Loading />;

  const sealed = gifts.filter((g) => !g.isClaimed);
  const opened = gifts.filter((g) => g.isClaimed);
  const shown = panel?.mode === "card" ? gifts.find((g) => g.id === panel.id) ?? null : null;
  const actionsFor = (gift: MysteryGift) => rowActions("gift", { index: 0, count: gifts.length, claimed: gift.isClaimed });

  const list = (label: string, group: MysteryGift[]) => (
    <ItemList
      label={label}
      items={group.map(
        (gift): ListItem => ({
          id: gift.id,
          title: gift.payload.title,
          picture: gift.payload.emoji,
          facts: gift.isClaimed ? [openedOn(gift), gift.note] : [gift.note || "No note"],
          actions: actionsFor(gift),
        }),
      )}
      selectedId={shown?.id}
      onOpen={(id) => id !== shown?.id && void leave(() => setPanel({ mode: "card", id }))}
      onAction={handleAction}
    />
  );

  return (
    <div>
      <SectionHead title="Mystery gifts" sub="Each one is a printed card. The first scan opens it, and after that the card is spent." />
      <ListTools
        count={countLine(gifts.length, 0, "gift")}
        addLabel="New gift"
        onAdd={() =>
          void leave(() => {
            setForm(emptyForm);
            setPanel({ mode: "new" });
          })
        }
      />

      {gifts.length === 0 && <Empty>No gifts yet. Make one, print the card, leave it where your partner will find it.</Empty>}
      {sealed.length > 0 && (
        <>
          <GroupLabel>Still sealed</GroupLabel>
          {list("Still sealed", sealed)}
        </>
      )}
      {opened.length > 0 && (
        <>
          <GroupLabel>Opened</GroupLabel>
          {list("Opened", opened)}
        </>
      )}

      <EditPanel
        open={panel !== null}
        title={shown?.payload.title ?? "New gift"}
        description={shown ? "The card to print, and its code" : "Fill in the gift, then seal it"}
        onClose={close}
        menu={
          shown && (
            <ActionMenu
              title={shown.payload.title}
              items={actionItems(actionsFor(shown).filter((a) => a.id !== "open"))}
              onPick={(action) => handleAction(shown.id, action as RowActionId)}
            />
          )
        }
        form={
          panel?.mode === "new"
            ? {
                unsaved: !sameDraft(form, emptyForm),
                saving: isSaving,
                isNew: true,
                saveLabel: "Seal it",
                onSave: () => void handleCreate(),
                onDiscard: () => setForm(emptyForm),
              }
            : undefined
        }
      >
        {shown ? (
          <div className="text-center">
            <GiftCard key={shown.id} gift={shown} justSealed={panel?.mode === "card" && Boolean(panel.justSealed)} />
            <p className="mt-4 font-mono text-lg font-medium tracking-[0.1em] text-foreground">{formatGiftCode(shown.code)}</p>
            <p className="text-sm text-muted-foreground">Scan it, or type it in</p>
            <p className="mt-3 text-foreground">
              {shown.payload.emoji} {shown.payload.description}
            </p>
            {shown.note && <p className="mt-1 text-sm text-muted-foreground">Your note: {shown.note}</p>}
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button type="button" className={primaryBtn} onClick={() => print(shown)}>
                <Printer aria-hidden />
                Print
              </button>
              <button type="button" className={plainBtn} onClick={() => void handleCopy(shown)}>
                <Copy aria-hidden />
                Copy code
              </button>
            </div>
            {shown.isClaimed && <p className="mt-6 text-sm text-muted-foreground">Already opened, so it's your partner's now and can't be deleted.</p>}
          </div>
        ) : (
          <>
            <Field label="What it is" htmlFor="gift-title">
              <input
                id="gift-title"
                className={inputCls}
                value={form.title}
                onChange={(e) => patch({ title: e.target.value })}
                placeholder="Breakfast in bed, once"
                maxLength={60}
                required
              />
            </Field>
            <Field label="The promise" htmlFor="gift-description">
              <textarea
                id="gift-description"
                className={inputCls}
                rows={3}
                value={form.description}
                onChange={(e) => patch({ description: e.target.value })}
                placeholder="Any morning you like. No warning needed."
                maxLength={160}
                required
              />
            </Field>
            <div className="grid grid-cols-[5.25rem_1fr] gap-3">
              <Field label="Emoji" htmlFor="gift-emoji">
                <input
                  id="gift-emoji"
                  className={`${inputCls} text-center text-2xl`}
                  value={form.emoji}
                  onChange={(e) => patch({ emoji: e.target.value })}
                  placeholder="🎁"
                  maxLength={2}
                  required
                />
              </Field>
              <Field
                label={
                  <span className="inline-flex items-center gap-1.5">
                    <Coins className="h-4 w-4 text-muted-foreground" aria-hidden />
                    Coins on top
                  </span>
                }
                htmlFor="gift-coins"
              >
                <input
                  id="gift-coins"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={MAX_GIFT_COINS}
                  className={inputCls}
                  value={form.coins}
                  onChange={(e) => patch({ coins: e.target.value })}
                  placeholder="None"
                />
              </Field>
            </div>
            <p className="!mt-2 text-sm text-muted-foreground">Coins are paid on the first scan, up to {MAX_GIFT_COINS}.</p>
            <Field label="Colour" htmlFor="gift-color" hint="Kept for the record. Cards print in rose.">
              <select id="gift-color" className={inputCls} value={form.color} onChange={(e) => patch({ color: e.target.value })}>
                {COLOR_PRESETS.map((preset) => (
                  <option key={preset.value} value={preset.value}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Private note" htmlFor="gift-note" hint="Only you see this.">
              <input
                id="gift-note"
                className={inputCls}
                value={form.note}
                onChange={(e) => patch({ note: e.target.value })}
                placeholder="the one in the blue envelope"
                maxLength={80}
              />
            </Field>
          </>
        )}
      </EditPanel>
    </div>
  );
};

export default MysteryGiftsManager;

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Helmet } from "react-helmet-async";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Check, ChevronLeft, Eye, EyeOff, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { DisplayHeading, Eyebrow } from "@/components/editorial";
import Footer from "@/components/Footer";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import CoinPrice from "@/components/shop/CoinPrice";
import ItemEditor from "@/components/shop/ItemEditor";
import ItemPicture from "@/components/shop/ItemPicture";
import { FOCUS, PRIMARY, ROSE_INK, SMALL } from "@/components/shop/styles";
import { useAdventure } from "@/contexts/AdventureContext";
import { useShopAccess } from "@/hooks/useShopAccess";
import { useTrainerStats } from "@/hooks/useTrainerStats";
import { getCurrentUser } from "@/utils/auth";
import { heldInBag } from "@/utils/bagItems";
import { authorLine, capital, customItemsIn, isCustomSlug, savedText, stockText } from "@/utils/customItems";
import { ITEM_SHOP_POOL } from "@/utils/itemShop";
import {
  loadItemShop,
  saveItemShopRow,
  type ItemShopConfig,
  type ItemShopRow,
} from "@/utils/itemShopConfig";
import { fetchItemDetails, type ItemDetails } from "@/utils/pokeItems";
import { cn } from "@/lib/utils";

const SHOP_TAB = "/trainer-card?tab=shop";

const BACK = cn(
  "-ml-1.5 mb-1.5 inline-flex min-h-[44px] items-center gap-1.5 rounded-lg pl-0.5 pr-2 font-sans text-sm font-medium text-muted-foreground hover:text-foreground",
  FOCUS,
);

/** The one-card states: signed out, no partner, couldn't load. */
const Message = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="mt-6 rounded-[26px] border border-dashed border-border bg-card px-6 py-8 text-center">
    <h2 className="font-serif text-2xl font-bold leading-tight text-foreground">{title}</h2>
    <div className="mt-2 font-sans text-[15px] leading-relaxed text-muted-foreground">{children}</div>
  </div>
);

/**
 * The couple's shop, from behind the counter. Either of them can add an item,
 * and change, price or hide anything. Row level security decides whose shop
 * every read and write reaches; nothing here names it.
 *
 * The open item is in the address (?item=), so the shop tab can link straight
 * to it and Back closes the form.
 */
const OurShopPage = () => {
  const { user, profile } = useAdventure();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const me = user?.id ?? null;
  const { access, retry } = useShopAccess(me);
  const { stats, ready: levelKnown } = useTrainerStats();
  const myLevel = levelKnown ? stats.levelNumber : null;

  /** `user` is also null while the session is still being read. */
  const [signedOut, setSignedOut] = useState(false);
  useEffect(() => {
    if (user) {
      setSignedOut(false);
      return;
    }
    let cancelled = false;
    getCurrentUser().then((current) => {
      if (!cancelled) setSignedOut(!current);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const [config, setConfig] = useState<ItemShopConfig | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [details, setDetails] = useState<Record<string, ItemDetails>>({});
  const [toggling, setToggling] = useState<string | null>(null);
  /** The item just saved, for the card that says so. */
  const [saved, setSaved] = useState<{ slug: string; fresh: boolean } | null>(null);
  /** Just deleted here, so the page doesn't act surprised that it's gone while
   *  the address catches up. */
  const [deleted, setDeleted] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const next = await loadItemShop();
    if (next) setConfig(next);
    return !!next;
  }, []);

  const canEdit = typeof access === "object" && access.canEdit;
  const partner = typeof access === "object" ? access.partner : "your partner";

  useEffect(() => {
    if (!canEdit) return;
    setLoadFailed(false);
    reload().then((ok) => setLoadFailed(!ok));
    Promise.all(
      ITEM_SHOP_POOL.map((item) => fetchItemDetails(item.slug).then((d) => [item.slug, d] as const)),
    ).then((entries) => setDetails(Object.fromEntries(entries)));
  }, [canEdit, me, reload]);

  const ours = useMemo(() => customItemsIn(config), [config]);
  const standard = useMemo<ItemShopRow[]>(
    () =>
      ITEM_SHOP_POOL.map(
        (item) => config?.[item.slug] ?? { ...item, stock: null, action: null, hidden: false },
      ).sort((a, b) => a.price - b.price),
    [config],
  );
  const nameOf = (row: ItemShopRow) =>
    row.name ?? (details[row.slug]?.name ?? row.slug).split("-").map(capital).join(" ");

  const openSlug = params.get("item");
  const fromShop = params.get("from") === "shop";
  const list = params.get("list") === "standard" ? "standard" : "custom";
  const editing = openSlug && openSlug !== "new"
    ? [...ours, ...standard].find((row) => row.slug === openSlug)
    : undefined;

  const showList = (next: "custom" | "standard") =>
    setParams(next === "standard" ? { list: next } : {}, { replace: true });
  const openForm = (slug: string) => {
    setSaved(null);
    setParams({ item: slug });
  };

  const status = signedOut
    ? "signed-out"
    : access === "error" || loadFailed
      ? "error"
      : access === "loading" || (canEdit && !config)
        ? "loading"
        : canEdit
          ? "ready"
          : "no-shop";

  // Opening or closing the form is a new screen: start at its top, on its heading.
  useEffect(() => {
    if (status === "loading") return;
    window.scrollTo(0, 0);
    document.getElementById("our-shop-title")?.focus({ preventScroll: true });
  }, [openSlug, status]);

  const toggleHidden = async (row: ItemShopRow) => {
    const hidden = !row.hidden;
    const set = (value: boolean) =>
      setConfig((current) => ({ ...current, [row.slug]: { ...(current?.[row.slug] ?? row), hidden: value } }));
    setToggling(row.slug);
    set(hidden);
    const result = await saveItemShopRow(row.slug, { hidden });
    setToggling(null);
    if (result === "ok") {
      toast(
        hidden
          ? `${nameOf(row)} is hidden. Copies in a bag can't be used until it's shown again.`
          : `${nameOf(row)} is back in the shop.`,
      );
      return;
    }
    set(!hidden);
    toast.error(
      result === "forbidden"
        ? `That didn't save. ${nameOf(row)} may have been deleted from your shop.`
        : "That didn't save. Check your connection and try again.",
    );
    if (result === "forbidden") void reload();
  };

  const rowOf = (row: ItemShopRow) => (
    <li
      key={row.slug}
      className={cn(
        "flex items-stretch overflow-hidden rounded-2xl border",
        row.hidden ? "border-dashed border-[hsl(270_15%_74%)]" : "border-border bg-card",
        saved?.slug === row.slug && "border-solid border-[hsl(330_55%_40%)]",
      )}
    >
      <button
        type="button"
        onClick={() => openForm(row.slug)}
        className={cn(
          "flex min-w-0 flex-1 items-center gap-3 rounded-2xl py-3 pl-3 pr-1 text-left",
          FOCUS,
          "focus-visible:ring-inset focus-visible:ring-offset-0",
        )}
      >
        <span className="sr-only">Edit </span>
        <ItemPicture item={row} spriteUrl={details[row.slug]?.spriteUrl} box={52} art={40} dim={row.hidden} />
        <span className="block min-w-0 flex-1">
          <span className="block font-sans text-[15px] font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">
            {nameOf(row)}
          </span>
          <span className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 font-mono text-xs text-muted-foreground">
            <CoinPrice price={row.price} className="text-foreground" />
            <span>{stockText(row.stock)}</span>
            {row.hidden && <span>Hidden</span>}
          </span>
          <span className="mt-0.5 block font-sans text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">
            {authorLine(row, me, partner)}
          </span>
        </span>
        <span className="grid w-10 shrink-0 place-items-center text-primary">
          <Pencil className="h-[18px] w-[18px]" aria-hidden />
        </span>
      </button>
      <button
        type="button"
        onClick={() => toggleHidden(row)}
        disabled={toggling === row.slug}
        aria-label={`${row.hidden ? "Show" : "Hide"} ${nameOf(row)}`}
        className={cn(
          "flex w-[52px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-r-2xl border-l border-border font-sans text-xs leading-tight disabled:opacity-60",
          row.hidden ? "text-muted-foreground" : "text-primary",
          FOCUS,
          "focus-visible:ring-inset focus-visible:ring-offset-0",
        )}
      >
        {row.hidden ? <EyeOff className="h-5 w-5" aria-hidden /> : <Eye className="h-5 w-5" aria-hidden />}
        {row.hidden ? "Show" : "Hide"}
      </button>
    </li>
  );

  const createButton = (label: string) => (
    <button type="button" onClick={() => openForm("new")} className={cn(PRIMARY, "w-full")}>
      <Plus className="h-5 w-5" aria-hidden />
      {label}
    </button>
  );

  const savedRow = saved ? [...ours, ...standard].find((row) => row.slug === saved.slug) : undefined;

  const listScreen = () => (
    <>
      <p className="mt-3 font-sans text-[15px] leading-relaxed text-muted-foreground">
        You and {partner} can both add, price, change or hide anything here. Only the two of you see it.
      </p>

      {savedRow && (
        <div className="mt-5 flex items-start gap-3 rounded-2xl border border-[hsl(330_50%_78%)] bg-card p-3.5">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[hsl(330_55%_40%)] text-white">
            <Check className="h-[18px] w-[18px]" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-sans text-[15px] font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">
              {saved?.fresh ? `${nameOf(savedRow)} is in the shop` : `Changes to ${nameOf(savedRow)} are saved`}
            </p>
            <p className="font-sans text-sm text-muted-foreground">{savedText(savedRow, myLevel, partner)}</p>
            {!savedRow.hidden && (
              <Link to={SHOP_TAB} className={cn(SMALL, "mt-2.5")}>
                See it in the shop
              </Link>
            )}
          </div>
        </div>
      )}

      {ours.length > 0 && <div className="mt-5">{createButton("Create an item")}</div>}

      <Tabs
        value={list}
        onValueChange={(next) => {
          setSaved(null);
          showList(next === "standard" ? "standard" : "custom");
        }}
        className="mt-7"
      >
        <TabsList
          aria-label="Which items"
          className="flex h-auto w-full rounded-full border border-border bg-card p-[3px]"
        >
          {([["custom", "Made by us", ours.length], ["standard", "Standard items", standard.length]] as const).map(
            ([id, label, count]) => (
              <TabsTrigger
                key={id}
                value={id}
                className="min-h-[44px] min-w-0 flex-1 gap-1.5 rounded-full px-1.5 font-sans text-sm text-muted-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-none"
              >
                {label}
                <span className="tabular-nums opacity-85">{count}</span>
              </TabsTrigger>
            ),
          )}
        </TabsList>

        <TabsContent value="custom" className="mt-4 rounded-2xl">
          {ours.length > 0 ? (
            <>
              <ul className="grid gap-2.5">{ours.map(rowOf)}</ul>
              <p className="mt-3.5 font-sans text-sm leading-snug text-muted-foreground">
                Hide an item and it leaves the shop for both of you. Copies already in a bag can't be used until
                it's shown again.
              </p>
            </>
          ) : (
            <div className="rounded-[26px] border-[1.5px] border-dashed border-[hsl(270_20%_76%)] bg-card px-5 py-7 text-center">
              <div className="mb-4 flex justify-center gap-2">
                {([["cup", "butter"], ["ticket", "lilac"], ["car", "sky"]] as const).map(([icon, tint]) => (
                  <ItemPicture key={icon} item={{ slug: "custom-", icon, tint }} box={60} art={44} />
                ))}
              </div>
              <h2 className="font-serif text-2xl font-bold leading-tight text-foreground">
                Nothing made by you two yet
              </h2>
              <p className="mx-auto mb-[18px] mt-2 max-w-[30ch] font-sans text-[15px] text-muted-foreground">
                Make something you can both buy with coins, like breakfast in bed or picking the film.
              </p>
              {createButton("Create your first item")}
            </div>
          )}
        </TabsContent>

        <TabsContent value="standard" className="mt-4 rounded-2xl">
          <ul className="grid gap-2.5">{standard.map(rowOf)}</ul>
          <p className="mt-3.5 font-sans text-sm leading-snug text-muted-foreground">
            These come with the app, so you can't change their names or pictures.
          </p>
        </TabsContent>
      </Tabs>
    </>
  );

  const formOpen = status === "ready" && !!me && (openSlug === "new" || !!editing);

  return (
    <>
      <Helmet>
        <title>Our shop - Your Special Day</title>
      </Helmet>

      {/* clip, not hidden: hidden would make this the scroll box and stop the
          form's preview from sticking. */}
      <main className="min-h-screen overflow-x-clip bg-background pb-24 pt-24 md:pt-28">
        <div className="mx-auto max-w-[468px] px-6">
          <p className="sr-only" role="status">
            {saved && (saved.fresh ? "Saved. It's in the shop." : "Changes saved.")}
          </p>

          {formOpen ? (
            <ItemEditor
              key={openSlug}
              row={editing ?? null}
              standard={
                editing && !isCustomSlug(editing.slug)
                  ? { name: nameOf(editing), spriteUrl: details[editing.slug]?.spriteUrl ?? null }
                  : undefined
              }
              me={me}
              partner={partner}
              myLevel={myLevel}
              held={editing ? heldInBag(profile?.items ?? [], editing.slug) : 0}
              backLabel={fromShop ? "Back to shop" : "Back to our shop"}
              onLeave={() =>
                fromShop
                  ? navigate(SHOP_TAB)
                  : showList(editing && !isCustomSlug(editing.slug) ? "standard" : "custom")
              }
              onSaved={(row, fresh) => {
                setConfig((current) => ({ ...current, [row.slug]: row }));
                setSaved({ slug: row.slug, fresh });
                showList(isCustomSlug(row.slug) ? "custom" : "standard");
                // Brings back who changed it, which the database decides.
                if (!fresh) void reload();
              }}
              onDeleted={(row) => {
                setDeleted(row.slug);
                setConfig((current) => {
                  const { [row.slug]: _gone, ...rest } = current ?? {};
                  return rest;
                });
                showList("custom");
                toast(`${nameOf(row)} is deleted.`);
                void reload();
              }}
            />
          ) : (
            <>
              <Link to={status === "signed-out" ? "/" : SHOP_TAB} className={BACK}>
                <ChevronLeft className="h-5 w-5" aria-hidden />
                {status === "signed-out" ? "Back to home" : "Back to shop"}
              </Link>
              <div id="our-shop-title" tabIndex={-1} className="outline-none">
                <Eyebrow className="[overflow-wrap:anywhere]">
                  {status === "ready" && profile?.displayName
                    ? `${profile.displayName} and ${partner}`
                    : "The two of you"}
                </Eyebrow>
                <DisplayHeading className="mt-3 text-[42px] md:text-5xl lg:text-5xl">
                  Our <em>shop</em>
                  <span className="dot-accent">.</span>
                </DisplayHeading>
              </div>

              {status === "signed-out" && (
                <Message title="Sign in first">
                  <p>Your shop belongs to your account. Sign in from the menu at the top, and it opens here.</p>
                </Message>
              )}

              {status === "no-shop" && (
                <Message title="Link a partner first">
                  <p>
                    This is where the two of you make your own items. It opens once you've invited your partner or
                    joined them with a code.
                  </p>
                  <Link to="/trainer-card" className={cn(PRIMARY, "mt-5 w-full")}>
                    Go to your trainer card
                  </Link>
                </Message>
              )}

              {status === "error" && (
                <Message title="Your shop didn't load">
                  <p>Nothing in it is lost. Check your connection and try again.</p>
                  <button
                    type="button"
                    className={cn(PRIMARY, "mt-5 w-full")}
                    onClick={() => {
                      if (access === "error") retry();
                      else reload().then((ok) => setLoadFailed(!ok));
                    }}
                  >
                    Try again
                  </button>
                </Message>
              )}

              {status === "loading" && (
                <p role="status" className={cn("mt-8 font-sans text-[15px]", ROSE_INK)}>
                  Opening your shop…
                </p>
              )}

              {status === "ready" && openSlug && openSlug !== "new" && openSlug !== deleted && (
                <p role="status" className="mt-5 rounded-2xl border border-border bg-card p-3.5 font-sans text-[15px]">
                  That item isn't in the shop any more.
                </p>
              )}

              {status === "ready" && listScreen()}
            </>
          )}
        </div>
      </main>

      <Footer />
    </>
  );
};

export default OurShopPage;

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Lock, LogOut, Pencil } from "lucide-react";
import { LiveMark, formatPlanDate } from "@/components/admin/DatePlansManager";
import { ADMIN_ICONS } from "@/components/admin/adminIcons";
import { GroupLabel, SectionHead } from "@/components/admin/kit/Parts";
import { plainBtn, quietBtn, sheetCls } from "@/components/admin/kit/styles";
import { sprites } from "@/components/TimelineSection";
import StopsNotReady from "@/components/StopsNotReady";
import { useAdventure } from "@/contexts/AdventureContext";
import { useShopOpen } from "@/hooks/useShopOpen";
import { cn } from "@/lib/utils";
import { adminGroups, countLine, type AdminSectionId } from "@/utils/adminSections";
import { useWrappedSite } from "@/hooks/useWrappedSite";
import { adminSectionsForWrapped } from "@/utils/wrappedSite";
import { getAdminSettings, getAllCustomCoupons, loadHiddenDefaults } from "@/utils/adminStorage";
import { starterCoupons } from "@/utils/starterCoupons";
import { loadCustomCouponsResult } from "@/utils/supabaseSync";
import { isSiteOwner, loadCouple } from "@/utils/couples";
import { withLegacyPlan, type DatePlan } from "@/utils/datePlans";
import { loadDatePlans } from "@/utils/datePlansSync";
import { listMyMysteryGifts } from "@/utils/mysteryGifts";

/** Counted by id, which is the same whichever first coupon a book has. */
const BUILT_IN_COUPONS = starterCoupons(true);

type Lines = Partial<Record<AdminSectionId, string>>;

/** What each section holds right now, in a few words. A line that can't load leaves the section's own hint showing. */
const loadLines = (add: (lines: Lines) => void) => {
  const quietly = (work: Promise<Lines>) => work.then(add).catch((error) => console.warn("Admin contents: a line didn't load", error));
  void quietly(
    Promise.all([getAllCustomCoupons(), getAdminSettings(), loadCustomCouponsResult(), loadHiddenDefaults()]).then(([kept, local, saved, ours]) => {
      // What's in the cloud wins over this device's copy, as in the section itself.
      const custom = saved.ok ? saved.data : kept;
      const off = (ours ?? local).disabledDefaultCoupons ?? [];
      const hidden = custom.filter((c) => c.hidden).length + BUILT_IN_COUPONS.filter((c) => off.includes(c.id)).length;
      return { coupons: countLine(custom.length + BUILT_IN_COUPONS.length, hidden, "coupon") };
    }),
  );
  void quietly(
    listMyMysteryGifts().then((gifts) => {
      const sealed = gifts.filter((g) => !g.isClaimed).length;
      return gifts.length === 0 ? {} : { gifts: `${sealed} still sealed, ${gifts.length - sealed} opened` };
    }),
  );
  void quietly(loadCouple().then((couple) => ({ partner: couple?.linkedAt ? "Linked, teams, coins, start over" : "Not linked yet" })));
};

/** The first page of the admin: the plan she sees now, and every section with one line about it. */
const AdminContents = ({ onOpen, onLogout }: { onOpen: (id: AdminSectionId) => void; onLogout: () => void }) => {
  const { itineraryState, stopsStatus, livePlan } = useAdventure();
  const shopOpen = useShopOpen();
  const { wrappedOn } = useWrappedSite();
  const [plan, setPlan] = useState<DatePlan | null>(livePlan);
  const [lines, setLines] = useState<Lines>({});
  /** Site owners also get a way to the site lock, which isn't part of the couple's panel. */
  const [siteOwner, setSiteOwner] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const add = (more: Lines) => {
      if (!cancelled) setLines((current) => ({ ...current, ...more }));
    };
    loadLines(add);
    void isSiteOwner().then((yes) => !cancelled && setSiteOwner(yes));
    Promise.all([loadDatePlans(), getAdminSettings()])
      .then(([state, settings]) => {
        const plans = withLegacyPlan(state.plans, settings);
        const live = plans.find((p) => p.id === state.liveId) ?? plans[0] ?? null;
        if (!cancelled) setPlan(live);
        const saved = plans.filter((p) => !p.archived).length;
        add({ plans: `${saved} plan${saved === 1 ? "" : "s"}, and the stops in each` });
      })
      .catch((error) => console.warn("Admin contents: the live plan didn't load", error));
    return () => {
      cancelled = true;
    };
  }, []);

  const lineFor = (id: AdminSectionId, hint: string) => (id === "shop" ? `${shopOpen ? "Open" : "Closed"}. ${hint}` : lines[id] ?? hint);
  const many = itineraryState.length > 6;

  return (
    <div>
      <SectionHead title="Customise" />

      <section aria-label="Live now" className="mt-5 rounded-2xl bg-accent p-4 md:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm">
              <LiveMark />
            </p>
            <p className="mt-0.5 break-words font-serif text-2xl font-bold leading-tight text-foreground">{plan?.name ?? "\u00a0"}</p>
            <p className="text-[15px] text-muted-foreground">{plan ? formatPlanDate(plan.date) : "\u00a0"}</p>
          </div>
          <button type="button" className={cn(plainBtn, "shrink-0")} onClick={() => onOpen("plans")}>
            <Pencil aria-hidden />
            Edit stops
          </button>
        </div>
        {stopsStatus !== "ready" && <StopsNotReady className="py-8" />}
        {itineraryState.length > 0 && (
          <ol aria-label="Stops in this plan" className={cn("mt-4 flex", many && "-mx-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:-mx-5 md:px-5")}>
            {itineraryState.map((stop, i) => {
              const Sprite = sprites[stop.sprite];
              return (
                <li key={`${stop.title}-${i}`} className={cn("relative flex flex-1 flex-col items-center gap-1.5", many && "min-w-[4.25rem]")}>
                  {i > 0 && <span aria-hidden className="absolute right-1/2 top-[22px] h-0.5 w-full bg-primary/20" />}
                  <span aria-hidden className="relative grid h-11 w-11 place-items-center rounded-full bg-card">
                    <span className="block h-7 w-7">{Sprite && <Sprite isActive={false} isPast={false} />}</span>
                  </span>
                  <span className="sr-only">{stop.title}, </span>
                  <span className="whitespace-nowrap font-mono text-xs text-muted-foreground">{stop.time.replace(/ ?[AP]M/i, "")}</span>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <div className="lg:columns-2 lg:gap-8">
        {adminGroups()
          .map((group) => ({ ...group, sections: adminSectionsForWrapped(group.sections, wrappedOn) }))
          .filter((group) => group.sections.length > 0)
          .map((group) => (
          <section key={group.id} className="break-inside-avoid">
            <GroupLabel>{group.label}</GroupLabel>
            <ul className={sheetCls}>
              {group.sections.map(({ id, label, hint }) => {
                const Icon = ADMIN_ICONS[id];
                return (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => onOpen(id)}
                      className="flex min-h-[66px] w-full items-center gap-3.5 px-4 py-2 text-left transition-colors hover:bg-muted/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                    >
                      <Icon className="h-5 w-5 shrink-0 text-primary" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium text-foreground">{label}</span>
                        <span className="block truncate text-sm text-muted-foreground">{lineFor(id, hint)}</span>
                      </span>
                      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground/60" aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      {siteOwner && (
        <Link to="/site-lock" className={cn(plainBtn, "mt-8 w-fit")}>
          <Lock aria-hidden />
          Site lock
        </Link>
      )}

      <button type="button" className={cn(quietBtn, "mt-6 px-2 lg:hidden")} onClick={onLogout}>
        <LogOut aria-hidden />
        Log out
      </button>
    </div>
  );
};

export default AdminContents;

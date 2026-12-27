import { Fragment, useEffect, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { motion } from "framer-motion";
import { ArrowLeft, ChevronsUpDown, LogOut } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import AdminContents from "@/components/admin/AdminContents";
import CouponsManager from "@/components/admin/CouponsManager";
import DatePlansManager from "@/components/admin/DatePlansManager";
import HomePageEditor from "@/components/admin/HomePageEditor";
import MysteryGiftsManager from "@/components/admin/MysteryGiftsManager";
import PartnerSettings from "@/components/admin/PartnerSettings";
import ProtectedRoute from "@/components/admin/ProtectedRoute";
import ShopManager from "@/components/admin/ShopManager";
import SiteSettings from "@/components/admin/SiteSettings";
import TrainerLevelsManager from "@/components/admin/TrainerLevelsManager";
import WrappedSlidesManager from "@/components/admin/WrappedSlidesManager";
import WrappedTemplateEditor from "@/components/admin/WrappedTemplateEditor";
import { ADMIN_ICONS } from "@/components/admin/adminIcons";
import PostcardsManager from "@/components/admin/postcards/PostcardsManager";
import ActionMenu, { type MenuItem } from "@/components/admin/kit/ActionMenu";
import { AdminProvider, useAdminTools } from "@/components/admin/kit/AdminProvider";
import { Loading, SectionHead, SectionTabs } from "@/components/admin/kit/Parts";
import { iconBtn } from "@/components/admin/kit/styles";
import { cn } from "@/lib/utils";
import { logout } from "@/utils/adminAuth";
import { ADMIN_SECTIONS, adminGroups, isOwnerOnlyHash, sectionFromHash, type AdminSectionId } from "@/utils/adminSections";
import { isSiteOwner } from "@/utils/couples";

type View = AdminSectionId | "contents";

const WrappedSection = () => (
  <>
    <SectionHead title="Wrapped" />
    <SectionTabs
      label="Wrapped"
      tabs={[
        { id: "words", label: "Slide words", body: <WrappedTemplateEditor /> },
        { id: "extra", label: "Extra slides", body: <WrappedSlidesManager /> },
      ]}
    />
  </>
);

const SECTIONS: Record<AdminSectionId, React.ComponentType> = {
  plans: DatePlansManager,
  coupons: CouponsManager,
  gifts: MysteryGiftsManager,
  shop: ShopManager,
  cards: PostcardsManager,
  wrapped: WrappedSection,
  home: HomePageEditor,
  partner: PartnerSettings,
  trainer: TrainerLevelsManager,
  site: SiteSettings,
};

const labelOf = (view: View) => (view === "contents" ? "Contents" : ADMIN_SECTIONS.find((s) => s.id === view)?.label ?? "");
const hashOf = (view: View) => (view === "contents" ? "" : `#${view}`);

const RailButton = ({ view, current, onOpen }: { view: View; current: boolean; onOpen: (view: View) => void }) => {
  const Icon = ADMIN_ICONS[view];
  return (
    <button
      type="button"
      onClick={() => onOpen(view)}
      aria-current={current ? "page" : undefined}
      className={cn(
        "relative flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        current ? "font-medium text-primary" : "text-foreground hover:bg-muted/50",
      )}
    >
      {current && <motion.span layoutId="admin-rail" className="absolute inset-0 rounded-xl bg-accent" transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }} />}
      <Icon className={cn("relative h-[18px] w-[18px] shrink-0", !current && "text-muted-foreground")} aria-hidden />
      <span className="relative">{labelOf(view)}</span>
    </button>
  );
};

/**
 * The admin page's shell. Each section has a link of its own (/admin#coupons),
 * so the back button, a bookmark and a reload all land where they should.
 */
const AdminShell = () => {
  const { leave, hasUnsaved, panelOpen } = useAdminTools();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const main = useRef<HTMLElement>(null);
  // Whole-site sections show only for the site owner. Null until checked, so
  // nothing flashes for anyone else.
  const [siteOwner, setSiteOwner] = useState<boolean | null>(null);
  const owner = siteOwner === true;
  const wanted: View = sectionFromHash(hash, owner);
  const [view, setView] = useState<View>(wanted);

  useEffect(() => {
    let cancelled = false;
    isSiteOwner().then((yes) => {
      if (!cancelled) setSiteOwner(yes);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // The link decides the section. When the browser's own back or forward
  // button moved it away from unsaved changes, put it back and ask first.
  useEffect(() => {
    if (wanted === view) return;
    if (hasUnsaved()) {
      navigate({ hash: hashOf(view) }, { replace: true });
      void leave(() => navigate({ hash: hashOf(wanted) }));
      return;
    }
    setView(wanted);
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [wanted, view, hasUnsaved, leave, navigate]);

  // Links out of the admin (the site's own menu) ask first too.
  useEffect(() => {
    const guard = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      const plain = event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey;
      if (!link || !plain || link.target === "_blank" || link.origin !== window.location.origin || !hasUnsaved()) return;
      event.preventDefault();
      event.stopPropagation();
      void leave(() => navigate(link.pathname + link.search + link.hash));
    };
    document.addEventListener("click", guard, true);
    return () => document.removeEventListener("click", guard, true);
  }, [hasUnsaved, leave, navigate]);

  const open = (next: View) => {
    if (next !== view) void leave(() => navigate({ hash: hashOf(next) }));
  };
  const handleLogout = () =>
    void leave(() => {
      logout();
      navigate("/admin/login", { replace: true });
    });

  const groups = adminGroups(owner);
  const Section = view === "contents" ? null : SECTIONS[view];
  const switcher: MenuItem[] = [
    { id: "contents", label: "Contents", icon: ADMIN_ICONS.contents },
    ...groups.flatMap((group) =>
      group.sections.map((s, i) => ({ id: s.id, label: s.label, icon: ADMIN_ICONS[s.id], current: s.id === view, rule: i === 0 })),
    ),
  ];

  return (
    <div className="min-h-screen bg-background pt-16 md:pt-20">
      <div className="mx-auto lg:grid lg:max-w-[1400px] lg:grid-cols-[252px_minmax(0,1fr)]">
        <nav aria-label="Admin sections" className="sticky top-20 hidden h-[calc(100dvh-5rem)] flex-col overflow-y-auto border-r border-border px-4 py-6 lg:flex">
          <RailButton view="contents" current={view === "contents"} onOpen={open} />
          {groups.map((group) => (
            <Fragment key={group.id}>
              <p className="px-3 pb-1 pt-5 text-sm text-muted-foreground">{group.label}</p>
              {group.sections.map((s) => (
                <RailButton key={s.id} view={s.id} current={view === s.id} onOpen={open} />
              ))}
            </Fragment>
          ))}
          <button
            type="button"
            onClick={handleLogout}
            className="mt-auto flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <LogOut className="h-[18px] w-[18px]" aria-hidden />
            Log out
          </button>
        </nav>

        <main
          ref={main}
          tabIndex={-1}
          className={cn("min-w-0 pb-28 outline-none transition-[padding] duration-300 motion-reduce:transition-none lg:pb-20", panelOpen && "xl:pr-[420px]")}
        >
          {view !== "contents" && (
            <div className="sticky top-16 z-40 flex h-14 items-center gap-1 border-b border-border bg-background/95 px-1.5 backdrop-blur-md md:top-20 lg:hidden">
              <button type="button" className={iconBtn} onClick={() => open("contents")} aria-label="Back to contents">
                <ArrowLeft aria-hidden />
              </button>
              <ActionMenu
                title="Go to"
                items={switcher}
                onPick={(id) => open(id as View)}
                align="start"
                trigger={
                  <button
                    type="button"
                    aria-label={`${labelOf(view)}. Switch section`}
                    className="flex min-h-11 items-center gap-1.5 rounded-xl px-2.5 text-[15px] font-medium text-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {labelOf(view)}
                    <ChevronsUpDown className="h-4 w-4 text-muted-foreground" aria-hidden />
                  </button>
                }
              />
            </div>
          )}
          <motion.div
            key={view}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className={cn("mx-auto px-4 md:px-6", view === "contents" ? "max-w-[960px]" : "max-w-[688px]")}
          >
            {Section ? (
              <Section />
            ) : siteOwner === null && isOwnerOnlyHash(hash) ? (
              <Loading />
            ) : (
              <AdminContents siteOwner={owner} onOpen={open} onLogout={handleLogout} />
            )}
          </motion.div>
        </main>
      </div>
    </div>
  );
};

const AdminPanelPage = () => (
  <ProtectedRoute>
    <Helmet>
      <title>Admin - Your Special Day</title>
    </Helmet>
    <AdminProvider>
      <AdminShell />
    </AdminProvider>
  </ProtectedRoute>
);

export default AdminPanelPage;

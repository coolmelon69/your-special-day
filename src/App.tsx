import { useEffect, useLayoutEffect } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { MotionConfig } from "framer-motion";
import ErrorBoundary from "@/components/ErrorBoundary";
import { lazyPage } from "@/components/lazyPage";
import { useSettlePage } from "@/hooks/useSettlePage";
import { isAlwaysOpenPath, isLandingRequest } from "@/utils/siteAccess";

// The app and the pages outside it are fetched apart, so the launch page's
// visitors don't download the app. The app's own pages stay in one file
// (SiteGate): the day is spent out of the house, and a page that is already
// on the phone opens with no signal.
const SiteGate = lazyPage(() => import("./SiteGate"));
const LandingPage = lazyPage(() => import("./pages/LandingPage"));
const PrivacyPage = lazyPage(() => import("./pages/PrivacyPage"));
const DeleteAccountPage = lazyPage(() => import("./pages/DeleteAccountPage"));
const SiteLockPage = lazyPage(() => import("./pages/SiteLockPage"));

const queryClient = new QueryClient();

// The privacy policy, account deletion and the site lock's own page sit outside
// the gate and outside AdventureProvider: a stranger has to be able to read the policy before
// signing up, someone who never finished their trainer card still has to be
// able to leave, and nothing should be syncing while an account is deleted.
// The lock's page must not be swapped for the password screen it turns on.
const SiteOrOpenPage = () => {
  const { pathname } = useLocation();
  const hostname = window.location.hostname;
  const inApp = !isAlwaysOpenPath(pathname, hostname);

  // The app links to these three, so they come along with it.
  useEffect(() => {
    if (!inApp) return;
    for (const page of [PrivacyPage, DeleteAccountPage, SiteLockPage]) page.preload().catch(() => undefined);
  }, [inApp]);

  // The app's own pages fade into each other, so SiteGate says when one has settled there.
  const settlePage = useSettlePage();
  const area = inApp ? "app" : pathname;
  useLayoutEffect(settlePage, [area]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isLandingRequest(pathname, hostname)) {
    return (
      <ErrorBoundary resetKeys={[pathname]}>
        <LandingPage />
      </ErrorBoundary>
    );
  }
  if (inApp) return <SiteGate />;
  return (
    <ErrorBoundary resetKeys={[pathname]}>
      <Routes>
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/delete-account" element={<DeleteAccountPage />} />
        <Route path="/site-lock" element={<SiteLockPage />} />
      </Routes>
    </ErrorBoundary>
  );
};

const App = () => (
  <ErrorBoundary>
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          {/* Honour the OS "reduce motion" setting for every framer-motion animation. */}
          <MotionConfig reducedMotion="user">
            <BrowserRouter
              future={{
                v7_startTransition: true,
                v7_relativeSplatPath: true,
              }}
            >
              <SiteOrOpenPage />
            </BrowserRouter>
          </MotionConfig>
        </TooltipProvider>
      </QueryClientProvider>
    </HelmetProvider>
  </ErrorBoundary>
);

export default App;

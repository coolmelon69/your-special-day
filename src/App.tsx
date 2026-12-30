import { useState } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { AdventureProvider, useAdventure } from "@/contexts/AdventureContext";
import NavigationBar from "@/components/NavigationBar";
import Arrival from "@/components/Arrival";
import ErrorBoundary from "@/components/ErrorBoundary";
import LocationNotice from "@/components/LocationNotice";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import HomePage from "./pages/HomePage";
import StampsPage from "./pages/StampsPage";
import CouponsPage from "./pages/CouponsPage";
import MemoryBookPage from "./pages/MemoryBookPage";
import DiaryPage from "./pages/DiaryPage";
import WrappedPage from "./pages/WrappedPage";
import AdminLoginPage from "./pages/AdminLoginPage";
import AdminPanelPage from "./pages/AdminPanelPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import ScanQRPage from "./pages/ScanQRPage";
import RedemptionSuccessPage from "./pages/RedemptionSuccessPage";
import MysteryGiftRevealPage from "./pages/MysteryGiftRevealPage";
import NotFound from "./pages/NotFound";
import CameraPage from "./pages/CameraPage";
import CafesPage from "./pages/CafesPage";
import CafeCategoryPage from "./pages/CafeCategoryPage";
import CafeAchievementsPage from "./pages/CafeAchievementsPage";
import LockscreenPage from "./pages/LockscreenPage";
import TrainerCardPage from "./pages/TrainerCardPage";
import OurShopPage from "./pages/OurShopPage";
import PrintGiftsPage from "./pages/PrintGiftsPage";
import PrivacyPage from "./pages/PrivacyPage";
import DeleteAccountPage from "./pages/DeleteAccountPage";
import SiteLockPage from "./pages/SiteLockPage";
import LandingPage from "./pages/LandingPage";
import { isSiteUnlocked } from "@/utils/adminAuth";
import { isAlwaysOpenPath, isLandingRequest, isSiteLockExempt, siteGateView } from "@/utils/siteAccess";
import { useDayReminders } from "@/hooks/useDayReminders";

// Day-of reminders run app-wide while the site is open (see useDayReminders).
const DayReminders = () => {
  useDayReminders();
  return null;
};


const queryClient = new QueryClient();

const pageVariants = {
  initial: { opacity: 0, scale: 0.96, y: 10 },
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.96, y: -10 },
};

const pageTransition = {
  duration: 0.5,
  ease: [0.22, 1, 0.36, 1] as const,
};

const PageWrapper = ({ children }: { children: React.ReactNode }) => (
  <motion.div
    initial="initial"
    animate="animate"
    exit="exit"
    variants={pageVariants}
    transition={pageTransition}
  >
    {children}
  </motion.div>
);

const AnimatedRoutes = () => {
  const location = useLocation();
  
  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname}>
        <Route path="/" element={<PageWrapper><HomePage /></PageWrapper>} />
        <Route path="/stamps" element={<PageWrapper><StampsPage /></PageWrapper>} />
        <Route path="/coupons" element={<PageWrapper><CouponsPage /></PageWrapper>} />
        <Route path="/memory-book" element={<PageWrapper><MemoryBookPage /></PageWrapper>} />
        <Route path="/diary" element={<PageWrapper><DiaryPage /></PageWrapper>} />
        <Route path="/wrapped" element={<PageWrapper><WrappedPage /></PageWrapper>} />
        <Route path="/reset-password" element={<PageWrapper><ResetPasswordPage /></PageWrapper>} />
        <Route path="/admin/login" element={<PageWrapper><AdminLoginPage /></PageWrapper>} />
        <Route path="/admin" element={<PageWrapper><AdminPanelPage /></PageWrapper>} />
        <Route path="/scan-qr" element={<PageWrapper><ScanQRPage /></PageWrapper>} />
        <Route path="/redemption-success" element={<PageWrapper><RedemptionSuccessPage /></PageWrapper>} />
        <Route path="/gift-reveal" element={<PageWrapper><MysteryGiftRevealPage /></PageWrapper>} />
        <Route path="/camera" element={<PageWrapper><CameraPage /></PageWrapper>} />
        <Route path="/cafes" element={<PageWrapper><CafesPage /></PageWrapper>} />
        <Route path="/cafes/achievements" element={<PageWrapper><CafeAchievementsPage /></PageWrapper>} />
        <Route path="/cafes/:slug" element={<PageWrapper><CafeCategoryPage /></PageWrapper>} />
        <Route path="/trainer-card" element={<PageWrapper><TrainerCardPage /></PageWrapper>} />
        <Route path="/our-shop" element={<PageWrapper><OurShopPage /></PageWrapper>} />
        <Route path="/print/gifts" element={<PageWrapper><PrintGiftsPage /></PageWrapper>} />
        {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
        <Route path="*" element={<PageWrapper><NotFound /></PageWrapper>} />
      </Routes>
    </AnimatePresence>
  );
};

// Reads the admin's site-lock toggle from context, so it must live inside
// AdventureProvider — see SiteGate below for why the provider wraps the
// lockscreen too.
const SiteContent = ({
  passwordLocked,
  onUnlock,
}: {
  passwordLocked: boolean;
  onUnlock: () => void;
}) => {
  const { siteLockSetting } = useAdventure();
  const location = useLocation();
  const hostname = window.location.hostname;
  const view = siteGateView(
    siteLockSetting,
    passwordLocked,
    isSiteLockExempt(location.pathname, hostname)
  );

  // The nav sits outside the page's boundary, so one page crashing leaves the
  // nav on screen and she can still get to every other page. The boundary
  // clears itself on navigation; "Try again" remounts the page.
  // While the lock toggle is still loading, a plain screen in the page's own
  // colour: no password box that flashes and vanishes when the lock is off,
  // and no site before we know the lock is off.
  if (view === "loading") {
    return <main className="min-h-screen bg-background" aria-busy="true" />;
  }

  return view === "lockscreen" ? (
    <LockscreenPage onUnlock={onUnlock} />
  ) : (
    <>
      <ErrorBoundary>
        <NavigationBar />
      </ErrorBoundary>
      <ErrorBoundary>
        <Arrival />
      </ErrorBoundary>
      <ErrorBoundary>
        <DayReminders />
        <LocationNotice />
      </ErrorBoundary>
      <ErrorBoundary resetKeys={[location.pathname]}>
        <AnimatedRoutes />
      </ErrorBoundary>
    </>
  );
};

const SiteGate = () => {
  const location = useLocation();
  const [unlocked, setUnlocked] = useState(isSiteUnlocked());
  const isPublicPath =
    location.pathname === "/cafes" || location.pathname.startsWith("/cafes/");
  const passwordLocked = !isPublicPath && !unlocked;

  // The provider wraps the lockscreen too, deliberately: it renders the
  // first-login trainer onboarding and the partner-code step *instead of* its
  // children, so a signed-in visitor who hasn't unlocked yet still gets to set
  // their name/team and redeem an invite code. The lockscreen is what they fall
  // through to afterwards — linking is not a way past the password.
  //
  // Kept as one tree rather than an early return so unlocking doesn't unmount
  // and remount the provider (which would re-run every Supabase loader).
  return (
    <AdventureProvider>
      <SiteContent passwordLocked={passwordLocked} onUnlock={() => setUnlocked(true)} />
    </AdventureProvider>
  );
};

// The privacy policy, account deletion and the site lock's own page sit outside
// the gate and outside AdventureProvider: a stranger has to be able to read the policy before
// signing up, someone who never finished their trainer card still has to be
// able to leave, and nothing should be syncing while an account is deleted.
// The lock's page must not be swapped for the password screen it turns on.
const SiteOrOpenPage = () => {
  const { pathname } = useLocation();
  const hostname = window.location.hostname;
  if (isLandingRequest(pathname, hostname)) {
    return (
      <ErrorBoundary resetKeys={[pathname]}>
        <LandingPage />
      </ErrorBoundary>
    );
  }
  if (!isAlwaysOpenPath(pathname, hostname)) return <SiteGate />;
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

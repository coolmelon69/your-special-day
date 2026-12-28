import { Navigate, useLocation } from "react-router-dom";
import {
  ADMIN_LOGIN_PATH,
  currentPathname,
  isAuthenticated,
  shouldRedirectToLogin,
} from "@/utils/adminAuth";
import { adminGate } from "@/utils/adminAccess";
import { useAdventure } from "@/contexts/AdventureContext";

interface ProtectedRouteProps {
  children: React.ReactNode;
}

const ProtectedRoute = ({ children }: ProtectedRouteProps) => {
  const location = useLocation();
  const { user, couple, accountChecked } = useAdventure();
  // The session note alone opens nothing: see adminAccess.ts.
  const gate = adminGate({
    session: isAuthenticated(),
    checked: accountChecked,
    userId: user?.id ?? null,
    coupleOwnerId: couple?.ownerId ?? null,
  });

  // An owner reloading the page: wait, rather than bounce through the sign-in.
  if (gate === "checking") {
    return <main className="min-h-screen bg-background" aria-busy="true" />;
  }

  const authenticated = gate === "open";

  if (shouldRedirectToLogin(currentPathname(), authenticated)) {
    return <Navigate to={ADMIN_LOGIN_PATH} state={{ from: location }} replace />;
  }

  // Unauthenticated but already on the login path: this route is mid-exit under
  // AnimatePresence. Render nothing rather than redirect again.
  if (!authenticated) {
    return null;
  }

  return <>{children}</>;
};

export default ProtectedRoute;

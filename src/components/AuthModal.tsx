import { useEffect } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { X, UserPlus, LogIn, KeyRound } from "lucide-react";
import AuthForm from "@/components/AuthForm";
import { useAuthForm, type AuthTab } from "@/hooks/useAuthForm";
import { useDialogLayer } from "@/hooks/useDialogLayer";

export type { AuthTab };

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  initialTab?: AuthTab;
  /** A line above the form, e.g. that their email is now confirmed. */
  notice?: string;
}

const AuthModal = ({ isOpen, onClose, onSuccess, initialTab = "login", notice }: AuthModalProps) => {
  const form = useAuthForm(initialTab, () => {
    onSuccess?.();
    setTimeout(onClose, 500);
  });
  const { tab: activeTab, setTab, changeTab, awaitingEmail } = form;
  const panelRef = useDialogLayer(isOpen, onClose);

  useEffect(() => {
    if (isOpen) setTab(initialTab);
  }, [isOpen, initialTab, setTab]);

  // Render modal using portal to escape fixed parent
  if (!isOpen) return null;

  const modalContent = (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 z-[100] flex items-center justify-center p-4"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        {/* Backdrop - Dimmed background */}
        <motion.div
          className="absolute inset-0 bg-black/70 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        />

        {/* Modal - Centered using flex container */}
        <motion.div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-title"
          tabIndex={-1}
          className="relative w-full max-w-md max-h-[90vh] overflow-y-auto overscroll-contain bg-card border border-border rounded-2xl p-6 md:p-7 z-10 mx-auto shadow-romantic outline-none"
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.8, opacity: 0 }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Close button */}
          <button
            onClick={onClose}
            aria-label="Close"
            className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full border border-border text-muted-foreground hover:text-foreground hover:border-foreground transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Header */}
          <div className="mb-6">
            <div className="w-10 h-10 grid place-items-center rounded-xl border border-border text-primary mb-4">
              {activeTab === "login" ? (
                <LogIn className="w-5 h-5" />
              ) : activeTab === "register" ? (
                <UserPlus className="w-5 h-5" />
              ) : (
                <KeyRound className="w-5 h-5" />
              )}
            </div>
            <h2 id="auth-title" className="font-serif text-2xl md:text-3xl font-bold text-foreground mb-1.5">
              {activeTab === "login" ? "Welcome back" : activeTab === "register" ? (awaitingEmail ? "One more step" : "Create account") : "Reset password"}
            </h2>
            <p className="text-sm text-muted-foreground">
              {activeTab === "forgot-password"
                ? "Enter your email to receive a password reset link."
                : awaitingEmail
                ? "Your email needs confirming first."
                : "An account keeps your day saved and lets you share it with your partner. You can start on your own and link them later."}
            </p>
          </div>

          {/* Tabs - Only show when not in forgot password mode */}
          {activeTab !== "forgot-password" && (
            <div className="flex gap-1 mb-5 rounded-[10px] border border-border bg-muted/40 p-1">
              <button
                onClick={() => changeTab("login")}
                className={`flex-1 py-2 px-4 text-sm font-medium rounded-md transition-all ${
                  activeTab === "login"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Log in
              </button>
              <button
                onClick={() => changeTab("register")}
                className={`flex-1 py-2 px-4 text-sm font-medium rounded-md transition-all ${
                  activeTab === "register"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Sign up
              </button>
            </div>
          )}

          <AuthForm form={form} variant="modal" notice={notice} />
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );

  // Use portal to render at document body level
  return createPortal(modalContent, document.body);
};

export default AuthModal;




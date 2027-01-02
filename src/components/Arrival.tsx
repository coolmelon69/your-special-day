import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import AuthModal, { type AuthTab } from "@/components/AuthModal";
import { useAdventure } from "@/contexts/AdventureContext";
import { takeArrival } from "@/utils/arrival";
import { accountOnDevice } from "@/utils/auth";

/** Greets whoever came from a confirmation email or a partner's invite link. */
const Arrival = () => {
  const { user, trainerCardEnabled } = useAdventure();
  const navigate = useNavigate();
  const [arrived] = useState(takeArrival);
  const [modal, setModal] = useState<{ tab: AuthTab; notice: string } | null>(null);

  useEffect(() => {
    const { emailLink, invited } = arrived;
    const signedIn = !!user || !!accountOnDevice();
    if (emailLink === "confirmed") {
      if (signedIn) toast.success("Your email is confirmed.");
      else setModal({ tab: "login", notice: "Your email is confirmed. Log in to carry on." });
    } else if (emailLink === "failed") {
      const notice = "That link has expired or was already used. Try logging in.";
      if (signedIn) toast.error(notice);
      else setModal({ tab: "login", notice });
    } else if (invited) {
      if (signedIn) navigate(trainerCardEnabled ? "/partner?do=link" : "/admin#partner");
      else setModal({ tab: "register", notice: "Your partner invited you. Sign up, and their code will be filled in for you." });
    }
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!modal) return null;
  return <AuthModal isOpen onClose={() => setModal(null)} initialTab={modal.tab} notice={modal.notice} />;
};

export default Arrival;

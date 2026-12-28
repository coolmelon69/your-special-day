import { RefreshCw } from "lucide-react";
import { useAdventure } from "@/contexts/AdventureContext";

/** The couple couldn't be read, so we can't tell yet whose date this is. */
const AccountCheckFailed = () => {
  const { retryAccount } = useAdventure();
  return (
    <div role="alert" className="text-center">
      <p className="text-sm text-muted-foreground">We couldn't check your account. Look at your connection, then try again.</p>
      <button
        type="button"
        onClick={retryAccount}
        className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] bg-primary px-6 py-3 text-sm font-medium text-primary-foreground transition-all hover:brightness-95"
      >
        <RefreshCw className="h-4 w-4" aria-hidden />
        Try again
      </button>
    </div>
  );
};

export default AccountCheckFailed;

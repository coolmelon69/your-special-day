import { useCallback, useEffect, useState, type ComponentType } from "react";
import PageNotLoaded from "@/components/PageNotLoaded";

const RELOADED_AT = "page-reloaded-at";

/** One reload by itself a minute, so a page that can't load never loops. */
const mayReload = (): boolean => {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT)) < 60_000) return false;
    sessionStorage.setItem(RELOADED_AT, String(Date.now()));
    return true;
  } catch {
    return false;
  }
};

/** Asked before a reload: with no signal it would swap the site for the browser's error page. */
const siteAnswers = async (): Promise<boolean> => {
  if (!navigator.onLine) return false;
  try {
    return (await fetch("/", { method: "HEAD", cache: "no-store" })).ok;
  } catch {
    return false;
  }
};

export type LazyPage = ComponentType & {
  /** Fetches the page's code ahead of time, so opening it needs no signal and shows no blank screen. */
  preload: () => Promise<void>;
};

/**
 * A page whose code is fetched when it's first needed.
 *
 * React.lazy would do for the fetching, but it blinks even when the code is
 * already here, and once a fetch fails it never tries again. A tab left open
 * from before a new version asks for files that are gone: a reload brings the
 * new version, at the address they were going to.
 */
export const lazyPage = (load: () => Promise<{ default: ComponentType }>): LazyPage => {
  let Loaded: ComponentType | null = null;
  const preload = async () => {
    Loaded ??= (await load()).default;
  };

  const Page = () => {
    const [status, setStatus] = useState<"loading" | "ready" | "failed">(Loaded ? "ready" : "loading");

    const open = useCallback(async (asked: boolean) => {
      setStatus("loading");
      try {
        await preload();
        setStatus("ready");
      } catch (error) {
        console.error("Page not loaded:", error);
        if ((await siteAnswers()) && (asked || mayReload())) window.location.reload();
        else setStatus("failed");
      }
    }, []);

    useEffect(() => {
      // The code may have arrived since this was first drawn, so the page is told either way.
      if (Loaded) setStatus("ready");
      else void open(false);
    }, [open]);

    if (status === "ready" && Loaded) return <Loaded />;
    if (status === "failed") return <PageNotLoaded onRetry={() => void open(true)} />;
    return <main className="min-h-screen bg-background" aria-busy="true" />;
  };

  return Object.assign(Page, { preload });
};

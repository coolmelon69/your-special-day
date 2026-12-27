import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { dangerBtn, inputCls, plainBtn, primaryBtn } from "./styles";

export interface AskOptions {
  title: string;
  body: string;
  /** The button that goes ahead, named after what it does. */
  yes: string;
  no?: string;
  danger?: boolean;
  /** A word to type before the button unlocks, for the one thing that can't be undone. */
  typeToConfirm?: string;
}

interface AdminTools {
  /** Ask in the page's own dialog. Resolves false on Cancel, Escape or a click away. */
  ask: (options: AskOptions) => Promise<boolean>;
  /** Run something that would leave the current form, asking first when it holds unsaved changes. */
  leave: (go: () => void) => Promise<void>;
  /** Whether any form has unsaved changes right now. */
  hasUnsaved: () => boolean;
  setUnsaved: (key: string, unsaved: boolean) => void;
  /** True while a side panel is open, so the page can make room for it on a wide screen. */
  panelOpen: boolean;
  setPanelOpen: (key: string, open: boolean) => void;
}

const AdminContext = createContext<AdminTools | null>(null);

export const useAdminTools = (): AdminTools => {
  const tools = useContext(AdminContext);
  if (!tools) throw new Error("useAdminTools needs AdminProvider around it");
  return tools;
};

/** Marks a form as having unsaved changes for as long as `unsaved` is true. */
export const useUnsaved = (key: string, unsaved: boolean) => {
  const { setUnsaved } = useAdminTools();
  useEffect(() => {
    setUnsaved(key, unsaved);
    return () => setUnsaved(key, false);
  }, [key, unsaved, setUnsaved]);
};

let bars = 0;
/** Keeps toasts clear of a Save bar at the bottom of the screen while one shows (see index.css). */
export const useBottomBar = (shown: boolean) => {
  useEffect(() => {
    if (!shown) return;
    bars += 1;
    document.body.dataset.bottomBar = "";
    return () => {
      bars -= 1;
      if (bars === 0) delete document.body.dataset.bottomBar;
    };
  }, [shown]);
};

/** The dialog and the unsaved-changes guard that every admin section shares. */
export const AdminProvider = ({ children }: { children: React.ReactNode }) => {
  const [question, setQuestion] = useState<AskOptions | null>(null);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [openPanels, setOpenPanels] = useState<string[]>([]);
  const panelOpen = openPanels.length > 0;
  const answer = useRef<((yes: boolean) => void) | null>(null);
  const unsaved = useRef(new Set<string>());

  const ask = useCallback((options: AskOptions) => {
    answer.current?.(false);
    setTyped("");
    setQuestion(options);
    setOpen(true);
    return new Promise<boolean>((resolve) => {
      answer.current = resolve;
    });
  }, []);

  const settle = useCallback((yes: boolean) => {
    setOpen(false);
    answer.current?.(yes);
    answer.current = null;
  }, []);

  const setUnsaved = useCallback((key: string, on: boolean) => {
    if (on) unsaved.current.add(key);
    else unsaved.current.delete(key);
  }, []);
  const setPanelOpen = useCallback((key: string, on: boolean) => {
    setOpenPanels((current) => (current.includes(key) === on ? current : on ? [...current, key] : current.filter((k) => k !== key)));
  }, []);
  const hasUnsaved = useCallback(() => unsaved.current.size > 0, []);

  const leave = useCallback(
    async (go: () => void) => {
      if (unsaved.current.size > 0) {
        const ok = await ask({
          title: "Leave without saving?",
          body: "Your changes to this one are lost.",
          yes: "Leave",
          no: "Keep editing",
        });
        if (!ok) return;
        unsaved.current.clear();
      }
      go();
    },
    [ask],
  );

  // Closing the tab or reloading with a half-written form.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (unsaved.current.size > 0) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const tools = useMemo(
    () => ({ ask, leave, hasUnsaved, setUnsaved, panelOpen, setPanelOpen }),
    [ask, leave, hasUnsaved, setUnsaved, panelOpen, setPanelOpen],
  );
  const locked = Boolean(question?.typeToConfirm) && typed.trim() !== question?.typeToConfirm;

  return (
    <AdminContext.Provider value={tools}>
      {children}
      <AlertDialog open={open} onOpenChange={(next) => !next && settle(false)}>
        <AlertDialogContent overlayClassName="z-[75] bg-foreground/40 motion-reduce:!animate-none" className="z-[80] w-[calc(100%-2rem)] max-w-md rounded-2xl motion-reduce:!animate-none sm:rounded-2xl">
          <AlertDialogHeader className="text-left">
            <AlertDialogTitle className="font-serif text-2xl font-bold leading-tight">{question?.title}</AlertDialogTitle>
            <AlertDialogDescription className="text-base text-muted-foreground">{question?.body}</AlertDialogDescription>
          </AlertDialogHeader>
          {question?.typeToConfirm && (
            <label className="block text-sm font-medium text-foreground">
              Type {question.typeToConfirm} to go ahead
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
                autoCapitalize="characters"
                className={`${inputCls} mt-1.5`}
              />
            </label>
          )}
          <AlertDialogFooter className="flex-row justify-end gap-2 space-x-0 sm:space-x-0">
            <button type="button" className={plainBtn} onClick={() => settle(false)}>
              {question?.no ?? "Cancel"}
            </button>
            <button
              type="button"
              className={question?.danger ? dangerBtn : primaryBtn}
              disabled={locked}
              onClick={() => settle(true)}
            >
              {question?.yes}
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminContext.Provider>
  );
};

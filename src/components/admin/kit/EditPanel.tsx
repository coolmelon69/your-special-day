import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAdminTools, useBottomBar, useUnsaved } from "./AdminProvider";
import { iconBtn, plainBtn, primaryBtn } from "./styles";

const WIDE = "(min-width: 1280px)";
const useIsWide = () =>
  useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(WIDE);
      query.addEventListener("change", notify);
      return () => query.removeEventListener("change", notify);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );

interface EditPanelProps {
  open: boolean;
  title: string;
  /** Said to screen readers when the panel opens. */
  description: string;
  onClose: () => void;
  /** The "..." menu of the thing being edited, if it has one. */
  menu?: React.ReactNode;
  /** Left out for a panel that only shows something, like a gift card. */
  form?: {
    unsaved: boolean;
    saving?: boolean;
    saveLabel?: string;
    /** A new thing shows its buttons from the start, with Cancel in place of Discard. */
    isNew?: boolean;
    /** Return nothing: the caller shows its own errors and closes on success. */
    onSave: (next: boolean) => void;
    onDiscard: () => void;
    /** Whether there is a next row for "Save, next" to go on to. */
    hasNext?: boolean;
  };
  children: React.ReactNode;
}

/**
 * Where everything is edited: a full sheet on a phone, a side sheet on a
 * tablet, and on a wide screen a column beside the list, which stays usable.
 */
const EditPanel = (props: EditPanelProps) => {
  const { open, onClose } = props;
  // While it slides away, keep showing what it held instead of an empty form.
  const last = useRef(props);
  if (open) last.current = props;
  const { title, description, menu, form, children } = last.current;

  const { leave, setPanelOpen } = useAdminTools();
  const wide = useIsWide();
  const showBar = Boolean(form && (form.unsaved || form.isNew));
  const key = useId();
  useBottomBar(open && showBar);
  useUnsaved(key, open && Boolean(form?.unsaved));

  useEffect(() => {
    setPanelOpen(key, open);
    return () => setPanelOpen(key, false);
  }, [key, open, setPanelOpen]);

  return (
    <DialogPrimitive.Root open={open} modal={!wide} onOpenChange={(next) => !next && void leave(onClose)}>
      <DialogPrimitive.Portal>
        {!wide && (
          <DialogPrimitive.Overlay className="fixed inset-0 z-[55] bg-foreground/40 data-[state=closed]:animate-out data-[state=open]:animate-in data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 motion-reduce:!animate-none" />
        )}
        <DialogPrimitive.Content
          // Beside the list, a click on the page is not a wish to close.
          onInteractOutside={(event) => wide && event.preventDefault()}
          className={cn(
            "fixed inset-0 z-[60] flex flex-col bg-card outline-none duration-300 ease-out data-[state=closed]:duration-200",
            "data-[state=closed]:animate-out data-[state=open]:animate-in data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 motion-reduce:!animate-none",
            "max-md:data-[state=closed]:slide-out-to-bottom-10 max-md:data-[state=open]:slide-in-from-bottom-10",
            "md:left-auto md:w-[440px] md:border-l md:border-border md:shadow-romantic md:data-[state=closed]:slide-out-to-right-12 md:data-[state=open]:slide-in-from-right-12",
            "xl:top-20 xl:z-40 xl:w-[420px] xl:shadow-none",
          )}
        >
          <header className="flex min-h-[60px] shrink-0 items-center gap-1 border-b border-border py-2 pl-5 pr-2">
            <DialogPrimitive.Title className="min-w-0 flex-1 truncate font-serif text-2xl font-bold text-foreground">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Description className="sr-only">{description}</DialogPrimitive.Description>
            {menu}
            <DialogPrimitive.Close className={iconBtn} aria-label="Close">
              <X aria-hidden />
            </DialogPrimitive.Close>
          </header>
          <form
            className="flex min-h-0 flex-1 flex-col"
            onSubmit={(event) => {
              event.preventDefault();
              form?.onSave(false);
            }}
          >
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">{children}</div>
            {form && showBar && (
              <div className="flex shrink-0 gap-2 border-t border-border bg-card px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 duration-200 animate-in fade-in-0 slide-in-from-bottom-3 motion-reduce:!animate-none">
                <button type="button" className={cn(plainBtn, "flex-1 px-2")} onClick={form.isNew ? () => void leave(onClose) : form.onDiscard}>
                  {form.isNew ? "Cancel" : "Discard"}
                </button>
                {form.hasNext && !form.isNew && (
                  <button type="button" className={cn(plainBtn, "flex-1 px-2")} disabled={form.saving} onClick={(e) => e.currentTarget.form?.reportValidity() && form.onSave(true)}>
                    Save, next
                  </button>
                )}
                <button type="submit" className={cn(primaryBtn, "flex-1 px-2")} disabled={form.saving}>
                  {form.saving ? "Saving…" : form.saveLabel ?? "Save"}
                </button>
              </div>
            )}
          </form>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
};

export default EditPanel;

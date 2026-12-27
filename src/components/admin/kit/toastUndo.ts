import { toast } from "sonner";

/** Says what just happened, with a thumb-sized Undo that stays long enough to use. */
export const toastUndo = (message: string, undo: () => void) =>
  toast(message, {
    duration: 7000,
    action: { label: "Undo", onClick: undo },
    classNames: { actionButton: "!h-11 !px-4 !text-sm" },
  });

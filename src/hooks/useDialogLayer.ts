import { useEffect, useRef } from "react";
import { openDialogLayer } from "@/utils/dialogLayer";

/**
 * Makes a pop-up behave as a dialog (see utils/dialogLayer.ts). Put the ref on
 * its panel, with role="dialog", aria-modal="true", a name and tabIndex={-1}.
 *
 * `onClose` is what Escape does. The latest one is always used, so passing a
 * new function on each render doesn't reopen anything.
 */
export const useDialogLayer = (isOpen: boolean, onClose: () => void) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen || !panelRef.current) return;
    return openDialogLayer(panelRef.current, () => onCloseRef.current());
  }, [isOpen]);

  return panelRef;
};

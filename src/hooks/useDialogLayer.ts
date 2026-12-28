import { useEffect, useRef, useState } from "react";
import { openDialogLayer } from "@/utils/dialogLayer";

/**
 * Makes a pop-up behave as a dialog (see utils/dialogLayer.ts). Put the ref on
 * its panel, with role="dialog", aria-modal="true", a name and tabIndex={-1}.
 *
 * The panel is state, not a plain ref: a page can draw its pop-up again while
 * it is open (Memory Book does when it reloads), and the new panel has to be
 * taken up. `onClose` is what Escape does; the latest one is always used.
 */
export const useDialogLayer = (isOpen: boolean, onClose: () => void) => {
  const [panel, setPanel] = useState<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen || !panel) return;
    return openDialogLayer(panel, () => onCloseRef.current());
  }, [isOpen, panel]);

  return setPanel;
};

/**
 * Save a photo, then close the editor, in that order.
 *
 * The photo editor used to call onSave() without waiting and close at once,
 * so a save that failed (storage full, IndexedDB error) left nothing behind
 * and said nothing. This waits for the save, closes only when it worked, and
 * hands a failure to onError so the editor can stay open and say so.
 *
 * Client-free, so photoSaveFlow.check.ts runs under node.
 */
export const savePhotoThenClose = async (steps: {
  save: () => Promise<void> | void;
  close: () => void;
  onError: (error: unknown) => void;
}): Promise<boolean> => {
  try {
    await steps.save();
  } catch (error) {
    steps.onError(error);
    return false;
  }
  steps.close();
  return true;
};

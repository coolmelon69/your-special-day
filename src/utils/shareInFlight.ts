/** Callers asking at the same moment share one read. Nothing is kept after it answers. */
const reads = new Map<string, Promise<unknown>>();

export const shareInFlight = <T>(key: string, read: () => Promise<T>): Promise<T> => {
  const running = reads.get(key) as Promise<T> | undefined;
  if (running) return running;
  const mine: Promise<T> = read().finally(() => {
    if (reads.get(key) === mine) reads.delete(key);
  });
  reads.set(key, mine);
  return mine;
};

/** After a save: a read asked for now mustn't join one that started before it. */
export const forgetSharedReads = () => reads.clear();

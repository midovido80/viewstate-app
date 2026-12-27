export function createSyncWorkGate(onResume: () => void) {
  let active = 0,
    paused = 0;
  const idle = new Set<() => void>();
  return {
    beginSync(): (() => void) | null {
      if (paused) return null;
      active++;
      let finished = false;
      return () => {
        if (finished) return;
        finished = true;
        active--;
        if (!active) {
          for (const resolve of idle) resolve();
          idle.clear();
        }
      };
    },
    async pauseSynchronization(): Promise<() => void> {
      paused++;
      if (active) await new Promise<void>((resolve) => idle.add(resolve));
      let resumed = false;
      return () => {
        if (resumed) return;
        resumed = true;
        paused--;
        if (!paused) onResume();
      };
    },
  };
}

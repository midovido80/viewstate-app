export interface BackupJobState<T> {
  busy: boolean;
  files: number;
  result: T | null;
  error: unknown;
  stage: string;
}
export function createManualBackupJob<T>(
  exporter: (
    profile: unknown,
    progress: (files: number, stage?: string) => void,
  ) => Promise<T>,
) {
  let state: BackupJobState<T> = {
    busy: false,
    files: 0,
    result: null,
    error: null,
    stage: "ready",
  };
  let flight: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const update = (next: BackupJobState<T>) => {
    state = next;
    for (const listener of listeners) listener();
  };
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start(profile: unknown): Promise<void> {
      if (flight) return flight;
      flight = Promise.resolve()
        .then(() =>
          exporter(profile, (files, stage) =>
            update({ ...state, files, stage: stage ?? state.stage }),
          ),
        )
        .then((result) => update({ ...state, busy: false, result }))
        .catch((error) => update({ ...state, busy: false, error }))
        .finally(() => {
          flight = null;
        });
      update({
        busy: true,
        files: 0,
        result: null,
        error: null,
        stage: "preparing",
      });
      return flight;
    },
  };
}

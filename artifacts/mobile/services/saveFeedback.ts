const listeners = new Set<() => void>();
/** Transient, payload-free feedback only; never writes data or triggers publication. */
export function notifyRequirementSaved() {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      /* Feedback never blocks a confirmed save. */
    }
  }
}
export function subscribeSaveFeedback(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

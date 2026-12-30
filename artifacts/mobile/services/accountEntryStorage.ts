interface EntryStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}
interface TabStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Entry preferences follow the same browser-tab boundary as Google sessions. */
export function createAccountEntryStorage(shared: EntryStorage, tab?: TabStorage, authKey?: string): EntryStorage {
  if (!tab) return shared;
  return {
    async getItem(key) {
      const saved = tab.getItem(key);
      if (saved !== null) return saved;
      // A pre-upgrade tab may still have its own session after another tab
      // changed the legacy shared entry preference. Bootstrap verifies it.
      const value = key === '@viewstate_entry_mode_v1' && authKey && tab.getItem(authKey)
        ? 'google' : await shared.getItem(key);
      if (value !== null) tab.setItem(key, value);
      return value;
    },
    async setItem(key, value) { tab.setItem(key, value); },
  };
}

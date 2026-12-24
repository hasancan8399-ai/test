export const STORAGE_KEY_V2 = 'morvia_state_v2';
export const LEGACY_KEY_V1 = 'morvia_state_v1';

/**
 * Seamlessly migrates a morvia_state_v1 payload into v2 without data loss.
 * @param {object} v1
 */
export function migrateV1ToV2(v1) {
  if (!v1 || typeof v1 !== 'object') return null;
  return {
    ...v1,
    version: 2,
    migratedFromV1At: new Date().toISOString(),
    tomorrowKeystone: null,
    comebackGrace: { active: false, daysAway: 0, detectedOn: '' },
    lastShutdownDate: '',
    archivedCount: 0,
    social: v1.social || null
  };
}

/**
 * Clean StorageAdapter interface (swappable for Capacitor Preferences / Cloud sync).
 */
export const storageAdapter = {
  key: STORAGE_KEY_V2,

  read() {
    try {
      const rawV2 = localStorage.getItem(STORAGE_KEY_V2);
      if (rawV2) return JSON.parse(rawV2);

      // Seamless v1 -> v2 upgrade path
      const rawV1 = localStorage.getItem(LEGACY_KEY_V1);
      if (rawV1) {
        const parsedV1 = JSON.parse(rawV1);
        const migrated = migrateV1ToV2(parsedV1);
        if (migrated) {
          this.write(migrated);
          return migrated;
        }
      }
      return null;
    } catch {
      return null;
    }
  },

  write(state) {
    try {
      localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  },

  clear() {
    try {
      localStorage.removeItem(STORAGE_KEY_V2);
      localStorage.removeItem(LEGACY_KEY_V1);
    } catch {}
  }
};

export function downloadBackup(state) {
  const payload = JSON.stringify({ ...state, exportedAt: new Date().toISOString() }, null, 2);
  const blob = new Blob([payload], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `morvia-backup-${new Date().toISOString().split('T')[0]}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

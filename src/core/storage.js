import { storageAdapter, downloadBackup, STORAGE_KEY_V2, LEGACY_KEY_V1, migrateV1ToV2 } from './adapters/storage-adapter.js';

export const STORAGE_KEY = STORAGE_KEY_V2;
export const storage = storageAdapter;
export { downloadBackup, LEGACY_KEY_V1, migrateV1ToV2 };

import { DEFAULT_SETTINGS } from '../constants/palettes';
import { GroupResult, HistoryEntry, NameItem, WheelSettings } from '../types';

const DB_NAME = 'lucky_name_wheel_db';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';

export interface PersistedState {
  items: NameItem[];
  eliminatedIds: string[];
  history: HistoryEntry[];
  groups: GroupResult[];
  settings: WheelSettings;
  roundCounter: number;
}

const DEFAULT_PERSISTED_STATE: PersistedState = {
  items: [],
  eliminatedIds: [],
  history: [],
  groups: [],
  settings: DEFAULT_SETTINGS,
  roundCounter: 0,
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB không khả dụng trên trình duyệt này.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Không thể mở IndexedDB.'));
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

async function idbClearAll(): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export async function loadPersistedState(): Promise<PersistedState> {
  try {
    const [items, eliminatedIds, history, groups, settings, roundCounter] = await Promise.all([
      idbGet<NameItem[]>('items'),
      idbGet<string[]>('eliminatedIds'),
      idbGet<HistoryEntry[]>('history'),
      idbGet<GroupResult[]>('groups'),
      idbGet<WheelSettings>('settings'),
      idbGet<number>('roundCounter'),
    ]);

    return {
      items: Array.isArray(items) ? items : [],
      eliminatedIds: Array.isArray(eliminatedIds) ? eliminatedIds : [],
      history: Array.isArray(history) ? history : [],
      groups: Array.isArray(groups) ? groups : [],
      settings: settings ? { ...DEFAULT_SETTINGS, ...settings } : DEFAULT_SETTINGS,
      roundCounter: typeof roundCounter === 'number' ? roundCounter : 0,
    };
  } catch {
    // Fallback to localStorage if IndexedDB fails in private mode
    try {
      const raw = localStorage.getItem('lucky_wheel_fallback');
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          ...DEFAULT_PERSISTED_STATE,
          ...parsed,
          settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
        };
      }
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_PERSISTED_STATE;
  }
}

export async function saveStateSlice<K extends keyof PersistedState>(
  key: K,
  value: PersistedState[K]
): Promise<void> {
  try {
    await idbSet(key, value);
  } catch {
    try {
      const existingRaw = localStorage.getItem('lucky_wheel_fallback');
      const existing = existingRaw ? JSON.parse(existingRaw) : {};
      existing[key] = value;
      localStorage.setItem('lucky_wheel_fallback', JSON.stringify(existing));
    } catch {
      // Quota exceeded or disabled
    }
  }
}

export async function clearAllPersistedData(): Promise<void> {
  try {
    await idbClearAll();
  } catch {
    // Ignore
  }
  try {
    localStorage.removeItem('lucky_wheel_fallback');
  } catch {
    // Ignore
  }
}

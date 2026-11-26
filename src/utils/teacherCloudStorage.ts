import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { DEFAULT_SETTINGS } from '../constants/palettes';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { HistoryEntry, NameItem, WheelSettings } from '../types';

const TEACHER_ID_STORAGE_KEY = 'vqgt_teacher_id';
const TEACHER_NAME_STORAGE_KEY = 'vqgt_teacher_display_name';
const CHUNK_SIZE = 500;

export const TEACHER_ID_REGEX = /^[a-zA-Z0-9_-]{6,64}$/;

export interface CloudTeacherBundle {
  exists: boolean;
  teacherId: string;
  displayName: string;
  items: NameItem[];
  eliminatedIds: string[];
  history: HistoryEntry[];
  settings: WheelSettings;
  roundCounter: number;
  listVersion: number;
}

export function isValidTeacherCode(code: string): boolean {
  return TEACHER_ID_REGEX.test(code.trim());
}

export function generateTeacherCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint8Array(10);
    crypto.getRandomValues(arr);
    for (let i = 0; i < arr.length; i++) {
      suffix += alphabet[arr[i] % alphabet.length];
    }
  } else {
    for (let i = 0; i < 10; i++) {
      suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }
  return `GV_${suffix}`;
}

export function getInitialTeacherIdentity(): {
  teacherId: string;
  displayName: string;
  fromUrl: boolean;
} {
  let urlTeacherId: string | null = null;
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('gv')?.trim() || '';
    if (isValidTeacherCode(raw)) {
      urlTeacherId = raw;
    }
  }

  let storedId = '';
  let storedName = '';
  try {
    storedId = localStorage.getItem(TEACHER_ID_STORAGE_KEY) || '';
    storedName = localStorage.getItem(TEACHER_NAME_STORAGE_KEY) || '';
  } catch {
    // Ignore storage restriction
  }

  if (urlTeacherId) {
    saveLocalTeacherIdentity(urlTeacherId, storedId === urlTeacherId ? storedName : 'Giáo viên');
    return {
      teacherId: urlTeacherId,
      displayName: storedId === urlTeacherId && storedName ? storedName : 'Giáo viên',
      fromUrl: true,
    };
  }

  if (isValidTeacherCode(storedId)) {
    return {
      teacherId: storedId,
      displayName: storedName || 'Giáo viên của tôi',
      fromUrl: false,
    };
  }

  const generated = generateTeacherCode();
  saveLocalTeacherIdentity(generated, 'Giáo viên của tôi');
  return {
    teacherId: generated,
    displayName: 'Giáo viên của tôi',
    fromUrl: false,
  };
}

export function saveLocalTeacherIdentity(teacherId: string, displayName: string): void {
  try {
    localStorage.setItem(TEACHER_ID_STORAGE_KEY, teacherId);
    localStorage.setItem(TEACHER_NAME_STORAGE_KEY, displayName);
  } catch {
    // Ignore
  }
}

export function sanitizeSettingsForFirestore(s: WheelSettings): WheelSettings {
  return {
    spinDurationSec: Math.min(15, Math.max(2, Math.round(Number(s.spinDurationSec) || 5))),
    spinSpeed: ['slow', 'normal', 'fast', 'turbo'].includes(s.spinSpeed)
      ? s.spinSpeed
      : 'normal',
    soundEnabled: Boolean(s.soundEnabled),
    spinMusicEnabled: Boolean(s.spinMusicEnabled ?? true),
    voiceEnabled: Boolean(s.voiceEnabled),
    voiceRegion: s.voiceRegion === 'northern' ? 'northern' : 'southern',
    voiceGender: s.voiceGender === 'male' ? 'male' : 'female',
    fireworksEnabled: Boolean(s.fireworksEnabled),
    paletteId: String(s.paletteId || 'edu-vibrant').slice(0, 40) || 'edu-vibrant',
    selectionMode: ['single', 'multi', 'groups'].includes(s.selectionMode)
      ? s.selectionMode
      : 'single',
    repeatRule: s.repeatRule === 'no-repeat' ? 'no-repeat' : 'repeat',
    multiCount: Math.min(500, Math.max(1, Math.round(Number(s.multiCount) || 3))),
    groupMode: s.groupMode === 'by-member-count' ? 'by-member-count' : 'by-group-count',
    groupValue: Math.min(500, Math.max(1, Math.round(Number(s.groupValue) || 4))),
  };
}

function sanitizeDisplayName(name: string): string {
  const cleaned = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  return cleaned.length > 0 ? cleaned : 'Giáo viên của tôi';
}

function sanitizeDocId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  return cleaned.length > 0 ? cleaned : `id_${Date.now()}`;
}

export async function loadTeacherProfileFromCloud(
  teacherId: string
): Promise<CloudTeacherBundle> {
  const profilePath = `teachers/${teacherId}`;
  let profileSnap;
  try {
    profileSnap = await getDoc(doc(db, 'teachers', teacherId));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, profilePath);
  }

  if (!profileSnap.exists()) {
    return {
      exists: false,
      teacherId,
      displayName: 'Giáo viên của tôi',
      items: [],
      eliminatedIds: [],
      history: [],
      settings: DEFAULT_SETTINGS,
      roundCounter: 0,
      listVersion: 0,
    };
  }

  const profileData = profileSnap.data() as {
    displayName?: string;
    totalItems?: number;
    chunkCount?: number;
    listVersion?: number;
    roundCounter?: number;
    settings?: Partial<WheelSettings>;
  };

  const listVersion = typeof profileData.listVersion === 'number' ? profileData.listVersion : 0;
  const displayName = sanitizeDisplayName(profileData.displayName || 'Giáo viên của tôi');
  saveLocalTeacherIdentity(teacherId, displayName);

  // Load chunks belonging to this teacher profile
  const chunksPath = `teachers/${teacherId}/chunks`;
  let chunkSnaps;
  try {
    chunkSnaps = await getDocs(
      query(collection(db, 'teachers', teacherId, 'chunks'), where('teacherId', '==', teacherId))
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, chunksPath);
  }

  const chunkDocs: Array<{
    chunkIndex: number;
    listVersion: number;
    items: Array<{ id: string; name: string; createdAt: number; eliminated?: boolean }>;
  }> = [];

  chunkSnaps.forEach((docSnap) => {
    const d = docSnap.data() as {
      chunkIndex?: number;
      listVersion?: number;
      items?: Array<{ id: string; name: string; createdAt: number; eliminated?: boolean }>;
    };
    if ((d.listVersion ?? 0) === listVersion && Array.isArray(d.items)) {
      chunkDocs.push({
        chunkIndex: typeof d.chunkIndex === 'number' ? d.chunkIndex : 0,
        listVersion: d.listVersion ?? 0,
        items: d.items,
      });
    }
  });

  chunkDocs.sort((a, b) => a.chunkIndex - b.chunkIndex);

  const items: NameItem[] = [];
  const eliminatedIds: string[] = [];

  for (const chunk of chunkDocs) {
    for (const rawItem of chunk.items) {
      if (!rawItem || typeof rawItem.name !== 'string') continue;
      const itemId = String(rawItem.id || '');
      if (!itemId) continue;
      items.push({
        id: itemId,
        name: rawItem.name,
        createdAt: typeof rawItem.createdAt === 'number' ? rawItem.createdAt : Date.now(),
      });
      if (rawItem.eliminated) {
        eliminatedIds.push(itemId);
      }
    }
  }

  // Load history entries belonging to this teacher profile
  const historyPath = `teachers/${teacherId}/history`;
  let historySnaps;
  try {
    historySnaps = await getDocs(
      query(collection(db, 'teachers', teacherId, 'history'), where('teacherId', '==', teacherId))
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, historyPath);
  }

  const history: HistoryEntry[] = [];
  historySnaps.forEach((docSnap) => {
    const d = docSnap.data() as {
      entryId?: string;
      roundNumber?: number;
      winners?: string[];
      modeLabel?: string;
      timestamp?: number;
    };
    if (Array.isArray(d.winners) && d.winners.length > 0) {
      history.push({
        id: d.entryId || docSnap.id,
        roundNumber: typeof d.roundNumber === 'number' ? d.roundNumber : 1,
        winners: d.winners,
        modeLabel: d.modeLabel || 'Chọn một người',
        timestamp: typeof d.timestamp === 'number' ? d.timestamp : Date.now(),
      });
    }
  });

  history.sort((a, b) => b.roundNumber - a.roundNumber || b.timestamp - a.timestamp);

  return {
    exists: true,
    teacherId,
    displayName,
    items,
    eliminatedIds,
    history,
    settings: sanitizeSettingsForFirestore({
      ...DEFAULT_SETTINGS,
      ...(profileData.settings || {}),
    }),
    roundCounter:
      typeof profileData.roundCounter === 'number' ? profileData.roundCounter : history.length,
    listVersion,
  };
}

export async function ensureTeacherProfileExists(
  teacherId: string,
  displayName: string,
  settings: WheelSettings,
  roundCounter = 0
): Promise<void> {
  const profilePath = `teachers/${teacherId}`;
  const ref = doc(db, 'teachers', teacherId);
  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        teacherId,
        displayName: sanitizeDisplayName(displayName),
        totalItems: 0,
        chunkCount: 0,
        listVersion: 0,
        roundCounter: Math.max(0, Math.round(roundCounter)),
        settings: sanitizeSettingsForFirestore(settings),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, profilePath);
  }
}

export async function syncTeacherStateToCloud(params: {
  teacherId: string;
  displayName: string;
  items: NameItem[];
  eliminatedIds: string[];
  settings: WheelSettings;
  roundCounter: number;
  nextListVersion: number;
}): Promise<void> {
  const {
    teacherId,
    displayName,
    items,
    eliminatedIds,
    settings,
    roundCounter,
    nextListVersion,
  } = params;

  const profilePath = `teachers/${teacherId}`;
  const profileRef = doc(db, 'teachers', teacherId);
  const safeDisplayName = sanitizeDisplayName(displayName);
  const safeSettings = sanitizeSettingsForFirestore(settings);
  const safeRoundCounter = Math.max(0, Math.round(roundCounter));
  const eliminatedSet = new Set(eliminatedIds);

  const boundedItems = items.slice(0, 100000);
  const chunkCount = Math.ceil(boundedItems.length / CHUNK_SIZE);

  try {
    const existingSnap = await getDoc(profileRef);
    const prevChunkCount = existingSnap.exists()
      ? Number((existingSnap.data() as { chunkCount?: number }).chunkCount || 0)
      : 0;

    if (!existingSnap.exists()) {
      await setDoc(profileRef, {
        teacherId,
        displayName: safeDisplayName,
        totalItems: boundedItems.length,
        chunkCount,
        listVersion: nextListVersion,
        roundCounter: safeRoundCounter,
        settings: safeSettings,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Write chunks in batches of up to 200 docs
    for (let startChunk = 0; startChunk < chunkCount; startChunk += 200) {
      const batch = writeBatch(db);
      const endChunk = Math.min(chunkCount, startChunk + 200);
      for (let c = startChunk; c < endChunk; c++) {
        const slice = boundedItems.slice(c * CHUNK_SIZE, (c + 1) * CHUNK_SIZE);
        const chunkRef = doc(db, 'teachers', teacherId, 'chunks', `chunk_${c}`);
        batch.set(chunkRef, {
          teacherId,
          chunkIndex: c,
          listVersion: nextListVersion,
          items: slice.map((it) => ({
            id: String(it.id).slice(0, 80),
            name: String(it.name).slice(0, 200),
            createdAt: typeof it.createdAt === 'number' ? it.createdAt : Date.now(),
            eliminated: eliminatedSet.has(it.id),
          })),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    // Delete any stale chunks if list shrank
    if (prevChunkCount > chunkCount) {
      const deleteBatch = writeBatch(db);
      for (let c = chunkCount; c < prevChunkCount; c++) {
        deleteBatch.delete(doc(db, 'teachers', teacherId, 'chunks', `chunk_${c}`));
      }
      await deleteBatch.commit();
    }

    // Update profile metadata atomically after chunks are written
    if (existingSnap.exists()) {
      await updateDoc(profileRef, {
        displayName: safeDisplayName,
        totalItems: boundedItems.length,
        chunkCount,
        listVersion: nextListVersion,
        roundCounter: safeRoundCounter,
        settings: safeSettings,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, profilePath);
  }
}

export async function saveHistoryEntryToCloud(
  teacherId: string,
  entry: HistoryEntry,
  displayName: string,
  settings: WheelSettings
): Promise<void> {
  const safeId = sanitizeDocId(entry.id);
  const path = `teachers/${teacherId}/history/${safeId}`;
  try {
    await ensureTeacherProfileExists(teacherId, displayName, settings, entry.roundNumber);
    await setDoc(doc(db, 'teachers', teacherId, 'history', safeId), {
      teacherId,
      entryId: safeId,
      roundNumber: Math.max(1, Math.round(entry.roundNumber)),
      winners: entry.winners.slice(0, 200).map((w) => String(w).slice(0, 200)),
      modeLabel: String(entry.modeLabel || 'Chọn một người').slice(0, 100),
      timestamp: typeof entry.timestamp === 'number' ? entry.timestamp : Date.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteHistoryEntryFromCloud(
  teacherId: string,
  entryId: string
): Promise<void> {
  const safeId = sanitizeDocId(entryId);
  const path = `teachers/${teacherId}/history/${safeId}`;
  try {
    await deleteDoc(doc(db, 'teachers', teacherId, 'history', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function clearAllHistoryFromCloud(teacherId: string): Promise<void> {
  const path = `teachers/${teacherId}/history`;
  try {
    const snaps = await getDocs(
      query(collection(db, 'teachers', teacherId, 'history'), where('teacherId', '==', teacherId))
    );
    const docs = snaps.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteTeacherProfileFromCloud(teacherId: string): Promise<void> {
  const profilePath = `teachers/${teacherId}`;
  try {
    const [chunkSnaps, historySnaps] = await Promise.all([
      getDocs(
        query(collection(db, 'teachers', teacherId, 'chunks'), where('teacherId', '==', teacherId))
      ),
      getDocs(
        query(collection(db, 'teachers', teacherId, 'history'), where('teacherId', '==', teacherId))
      ),
    ]);

    const allRefs = [...chunkSnaps.docs.map((d) => d.ref), ...historySnaps.docs.map((d) => d.ref)];
    for (let i = 0; i < allRefs.length; i += 400) {
      const batch = writeBatch(db);
      allRefs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }

    await deleteDoc(doc(db, 'teachers', teacherId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, profilePath);
  }
}

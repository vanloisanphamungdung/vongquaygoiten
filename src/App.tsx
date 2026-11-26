import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  BookOpen,
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  Eraser,
  Expand,
  GraduationCap,
  History,
  ListChecks,
  Minimize2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Settings,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { ConfirmDialog } from './components/ConfirmDialog';
import { GroupDividerPanel } from './components/GroupDividerPanel';
import { GuideModal } from './components/GuideModal';
import { HistoryPanel } from './components/HistoryPanel';
import { ImportModal } from './components/ImportModal';
import { SettingsModal } from './components/SettingsModal';
import { TeacherProfileModal } from './components/TeacherProfileModal';
import { VirtualNameList } from './components/VirtualNameList';
import { WheelCanvas, WheelCanvasHandle } from './components/WheelCanvas';
import { WinnerModal } from './components/WinnerModal';
import { DEFAULT_SETTINGS } from './constants/palettes';
import {
  GroupResult,
  HistoryEntry,
  NameItem,
  ToastMessage,
  WheelSettings,
} from './types';
import {
  getLastTtsError,
  playChimeSound,
  playWinSound,
  prefetchVietnameseVoice,
  speakVietnameseWinner,
  startSpinMusic,
  stopSpeech,
  stopSpinMusic,
  triggerFireworksCelebration,
  unlockAudioContext,
} from './utils/audio';
import { exportListToExcel } from './utils/fileParsers';
import {
  pickUniqueRandomIndices,
  secureRandomInt,
  secureShuffle,
} from './utils/random';
import {
  clearAllPersistedData,
  loadPersistedState,
  saveStateSlice,
} from './utils/storage';
import {
  clearAllHistoryFromCloud,
  deleteHistoryEntryFromCloud,
  deleteTeacherProfileFromCloud,
  ensureTeacherProfileExists,
  getInitialTeacherIdentity,
  loadTeacherProfileFromCloud,
  saveHistoryEntryToCloud,
  saveLocalTeacherIdentity,
  syncTeacherStateToCloud,
} from './utils/teacherCloudStorage';

type WorkspaceTab = 'list' | 'modes' | 'history';

function createUniqueId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function App() {
  const wheelRef = useRef<WheelCanvasHandle>(null);
  const stageWrapperRef = useRef<HTMLDivElement>(null);
  const hydratedRef = useRef(false);
  const cloudReadyRef = useRef(false);
  const skipNextCloudSyncRef = useRef(false);
  const listVersionRef = useRef(0);
  const syncTimeoutRef = useRef<number | null>(null);
  const ttsErrorNotifiedRef = useRef(false);

  const initialIdentity = useMemo(() => getInitialTeacherIdentity(), []);
  const [teacherId, setTeacherId] = useState<string>(initialIdentity.teacherId);
  const [teacherDisplayName, setTeacherDisplayName] = useState<string>(
    initialIdentity.displayName
  );
  const [syncStatus, setSyncStatus] = useState<
    'idle' | 'syncing' | 'synced' | 'offline'
  >('idle');
  const activeTeacherIdRef = useRef(initialIdentity.teacherId);
  useEffect(() => {
    activeTeacherIdRef.current = teacherId;
  }, [teacherId]);

  // Core persisted application state (starts completely empty — no sample data)
  const [items, setItems] = useState<NameItem[]>([]);
  const [eliminatedIds, setEliminatedIds] = useState<string[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [groups, setGroups] = useState<GroupResult[]>([]);
  const [settings, setSettings] = useState<WheelSettings>(DEFAULT_SETTINGS);
  const [roundCounter, setRoundCounter] = useState<number>(0);

  // UI state
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [singleNameInput, setSingleNameInput] = useState('');

  // Spin state
  const [isSpinning, setIsSpinning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const pendingMultiWinnersRef = useRef<NameItem[]>([]);
  const [winnerModalOpen, setWinnerModalOpen] = useState(false);
  const [lastWinners, setLastWinners] = useState<string[]>([]);
  const [lastModeLabel, setLastModeLabel] = useState<string>('Chọn một người');

  // Modals & Fullscreen
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [guideModalOpen, setGuideModalOpen] = useState(false);
  const [teacherModalOpen, setTeacherModalOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Confirmation dialogs
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => void;
  }>({
    open: false,
    title: '',
    description: '',
    confirmLabel: 'Xác nhận',
    onConfirm: () => {},
  });

  // Toast notifications
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((type: ToastMessage['type'], text: string) => {
    const id = createUniqueId();
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  // Hydrate state from IndexedDB and permanent Firestore teacher profile on mount
  useEffect(() => {
    let mounted = true;
    const targetId = initialIdentity.teacherId;

    const hydrate = async () => {
      const loadedLocal = await loadPersistedState();
      if (!mounted) return;

      const localHasData =
        loadedLocal.items.length > 0 || loadedLocal.history.length > 0;

      if (!initialIdentity.fromUrl) {
        setItems(loadedLocal.items);
        setEliminatedIds(loadedLocal.eliminatedIds);
        setHistory(loadedLocal.history);
        setGroups(loadedLocal.groups);
        setSettings(loadedLocal.settings);
        setRoundCounter(loadedLocal.roundCounter);
      }
      hydratedRef.current = true;

      try {
        setSyncStatus('syncing');
        const cloud = await loadTeacherProfileFromCloud(targetId);
        if (!mounted) return;

        if (cloud.exists) {
          skipNextCloudSyncRef.current = true;
          listVersionRef.current = cloud.listVersion;
          setTeacherDisplayName(cloud.displayName);
          setItems(cloud.items);
          setEliminatedIds(cloud.eliminatedIds);
          setHistory(cloud.history);
          setSettings(cloud.settings);
          setRoundCounter(cloud.roundCounter);
          saveStateSlice('items', cloud.items);
          saveStateSlice('eliminatedIds', cloud.eliminatedIds);
          saveStateSlice('history', cloud.history);
          saveStateSlice('settings', cloud.settings);
          saveStateSlice('roundCounter', cloud.roundCounter);
          cloudReadyRef.current = true;
          setSyncStatus('synced');
        } else if (!initialIdentity.fromUrl && localHasData) {
          const nextVer = 1;
          listVersionRef.current = nextVer;
          await syncTeacherStateToCloud({
            teacherId: targetId,
            displayName: initialIdentity.displayName,
            items: loadedLocal.items,
            eliminatedIds: loadedLocal.eliminatedIds,
            settings: loadedLocal.settings,
            roundCounter: loadedLocal.roundCounter,
            nextListVersion: nextVer,
          });
          for (const h of loadedLocal.history) {
            await saveHistoryEntryToCloud(
              targetId,
              h,
              initialIdentity.displayName,
              loadedLocal.settings
            );
          }
          if (!mounted) return;
          cloudReadyRef.current = true;
          setSyncStatus('synced');
        } else {
          await ensureTeacherProfileExists(
            targetId,
            initialIdentity.displayName,
            DEFAULT_SETTINGS,
            0
          );
          if (!mounted) return;
          listVersionRef.current = 0;
          cloudReadyRef.current = true;
          setSyncStatus('synced');
        }
      } catch (err) {
        console.error('Cloud hydration fallback to local storage:', err);
        if (!mounted) return;
        cloudReadyRef.current = true;
        setSyncStatus('offline');
      }
    };

    void hydrate();
    return () => {
      mounted = false;
    };
  }, [initialIdentity]);

  // Debounced auto-sync to Firestore whenever teacher list, display name, or settings change
  useEffect(() => {
    if (!hydratedRef.current || !cloudReadyRef.current) return;
    if (skipNextCloudSyncRef.current) {
      skipNextCloudSyncRef.current = false;
      return;
    }

    if (syncTimeoutRef.current !== null) {
      window.clearTimeout(syncTimeoutRef.current);
    }

    setSyncStatus('syncing');
    const capturedTeacherId = teacherId;
    const capturedDisplayName = teacherDisplayName;
    const capturedItems = items;
    const capturedEliminatedIds = eliminatedIds;
    const capturedSettings = settings;
    const capturedRoundCounter = roundCounter;

    syncTimeoutRef.current = window.setTimeout(async () => {
      if (activeTeacherIdRef.current !== capturedTeacherId) return;
      const nextVersion = listVersionRef.current + 1;
      listVersionRef.current = nextVersion;
      try {
        await syncTeacherStateToCloud({
          teacherId: capturedTeacherId,
          displayName: capturedDisplayName,
          items: capturedItems,
          eliminatedIds: capturedEliminatedIds,
          settings: capturedSettings,
          roundCounter: capturedRoundCounter,
          nextListVersion: nextVersion,
        });
        if (activeTeacherIdRef.current === capturedTeacherId) {
          setSyncStatus('synced');
        }
      } catch (err) {
        console.error('Cloud sync failed, keeping local IndexedDB copy:', err);
        if (activeTeacherIdRef.current === capturedTeacherId) {
          setSyncStatus('offline');
        }
      }
    }, 450);

    return () => {
      if (syncTimeoutRef.current !== null) {
        window.clearTimeout(syncTimeoutRef.current);
      }
    };
  }, [teacherId, teacherDisplayName, items, eliminatedIds, settings, roundCounter]);

  // Sync slices to IndexedDB after hydration
  useEffect(() => {
    if (hydratedRef.current) saveStateSlice('items', items);
  }, [items]);

  useEffect(() => {
    if (hydratedRef.current) saveStateSlice('eliminatedIds', eliminatedIds);
  }, [eliminatedIds]);

  useEffect(() => {
    if (hydratedRef.current) saveStateSlice('history', history);
  }, [history]);

  useEffect(() => {
    if (hydratedRef.current) saveStateSlice('groups', groups);
  }, [groups]);

  useEffect(() => {
    if (hydratedRef.current) saveStateSlice('settings', settings);
  }, [settings]);

  useEffect(() => {
    if (hydratedRef.current) saveStateSlice('roundCounter', roundCounter);
  }, [roundCounter]);

  // Listen to browser fullscreen exit (e.g., pressing ESC)
  useEffect(() => {
    const handleFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Synchronize background spin music with spin/pause state and sound settings
  useEffect(() => {
    if (isSpinning && !isPaused && settings.soundEnabled && settings.spinMusicEnabled) {
      startSpinMusic();
    } else {
      stopSpinMusic();
    }
    return () => {
      stopSpinMusic();
    };
  }, [isSpinning, isPaused, settings.soundEnabled, settings.spinMusicEnabled]);

  const eliminatedSet = useMemo(() => new Set(eliminatedIds), [eliminatedIds]);

  // Items currently active on the wheel
  const activeItems = useMemo(() => {
    if (settings.repeatRule === 'no-repeat') {
      return items.filter((item) => !eliminatedSet.has(item.id));
    }
    return items;
  }, [items, eliminatedSet, settings.repeatRule]);

  // Filtered list for management view
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('vi');
    if (!q) return items;
    return items.filter((it) => it.name.toLocaleLowerCase('vi').includes(q));
  }, [items, searchQuery]);

  const updateSettings = useCallback((patch: Partial<WheelSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdateDisplayName = useCallback(
    (newName: string) => {
      const cleaned = newName.replace(/\s+/g, ' ').trim();
      if (!cleaned) return;
      setTeacherDisplayName(cleaned);
      saveLocalTeacherIdentity(teacherId, cleaned);
      pushToast('success', `Đã cập nhật tên hồ sơ: ${cleaned}`);
    },
    [teacherId, pushToast]
  );

  const handleSwitchTeacherId = useCallback(
    async (targetTeacherId: string) => {
      const cleanedId = targetTeacherId.trim();
      if (!cleanedId) return;

      if (syncTimeoutRef.current !== null) {
        window.clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = null;
      }

      cloudReadyRef.current = false;
      setSyncStatus('syncing');

      try {
        const cloud = await loadTeacherProfileFromCloud(cleanedId);
        wheelRef.current?.resetWheel();
        setIsSpinning(false);
        setIsPaused(false);
        setGroups([]);
        setSearchQuery('');

        if (cloud.exists) {
          skipNextCloudSyncRef.current = true;
          listVersionRef.current = cloud.listVersion;
          setTeacherId(cleanedId);
          setTeacherDisplayName(cloud.displayName);
          setItems(cloud.items);
          setEliminatedIds(cloud.eliminatedIds);
          setHistory(cloud.history);
          setSettings(cloud.settings);
          setRoundCounter(cloud.roundCounter);
          saveLocalTeacherIdentity(cleanedId, cloud.displayName);
          saveStateSlice('items', cloud.items);
          saveStateSlice('eliminatedIds', cloud.eliminatedIds);
          saveStateSlice('history', cloud.history);
          saveStateSlice('groups', []);
          saveStateSlice('settings', cloud.settings);
          saveStateSlice('roundCounter', cloud.roundCounter);
          pushToast(
            'success',
            `Đã mở hồ sơ "${cloud.displayName}" (${cloud.items.length.toLocaleString('vi-VN')} tên).`
          );
        } else {
          const freshName = 'Giáo viên của tôi';
          await ensureTeacherProfileExists(cleanedId, freshName, DEFAULT_SETTINGS, 0);
          skipNextCloudSyncRef.current = true;
          listVersionRef.current = 0;
          setTeacherId(cleanedId);
          setTeacherDisplayName(freshName);
          setItems([]);
          setEliminatedIds([]);
          setHistory([]);
          setSettings(DEFAULT_SETTINGS);
          setRoundCounter(0);
          saveLocalTeacherIdentity(cleanedId, freshName);
          saveStateSlice('items', []);
          saveStateSlice('eliminatedIds', []);
          saveStateSlice('history', []);
          saveStateSlice('groups', []);
          saveStateSlice('settings', DEFAULT_SETTINGS);
          saveStateSlice('roundCounter', 0);
          pushToast('success', `Đã tạo hồ sơ giáo viên mới (${cleanedId}).`);
        }

        if (typeof window !== 'undefined') {
          const url = new URL(window.location.href);
          url.searchParams.set('gv', cleanedId);
          window.history.replaceState({}, '', url.toString());
        }

        cloudReadyRef.current = true;
        setSyncStatus('synced');
      } catch (err) {
        cloudReadyRef.current = true;
        setSyncStatus('offline');
        throw new Error(
          err instanceof Error
            ? 'Không thể kết nối máy chủ lưu trữ. Vui lòng thử lại khi có mạng.'
            : 'Không thể chuyển hồ sơ.'
        );
      }
    },
    [pushToast]
  );

  // Toggle Fullscreen (uses native Fullscreen API with seamless CSS projector fallback)
  const toggleFullscreen = useCallback(async () => {
    if (!isFullscreen) {
      setIsFullscreen(true);
      try {
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
      } catch {
        // Iframe may disallow native Fullscreen API; CSS theater mode still activates cleanly
      }
    } else {
      setIsFullscreen(false);
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
      } catch {
        // Ignore
      }
    }
  }, [isFullscreen]);

  // Group division handler
  const handleDivideGroups = useCallback(() => {
    const pool = activeItems;
    if (pool.length === 0) {
      pushToast('error', 'Danh sách đang trống. Vui lòng nhập danh sách trước khi chia nhóm.');
      return;
    }

    const shuffled = secureShuffle(pool);
    const val = Math.max(1, settings.groupValue);
    let numGroups =
      settings.groupMode === 'by-group-count'
        ? Math.min(shuffled.length, val)
        : Math.max(1, Math.ceil(shuffled.length / val));

    numGroups = Math.max(1, numGroups);

    const newGroups: GroupResult[] = Array.from({ length: numGroups }, (_, idx) => ({
      groupIndex: idx + 1,
      groupName: `Nhóm ${idx + 1}`,
      members: [],
    }));

    shuffled.forEach((member, idx) => {
      newGroups[idx % numGroups].members.push(member);
    });

    setGroups(newGroups);
    setActiveTab('modes');

    if (settings.soundEnabled) playChimeSound();
    if (settings.fireworksEnabled) triggerFireworksCelebration();

    pushToast(
      'success',
      `Đã chia ngẫu nhiên ${pool.length.toLocaleString('vi-VN')} thành viên vào ${numGroups} nhóm.`
    );
  }, [activeItems, settings.groupMode, settings.groupValue, settings.soundEnabled, settings.fireworksEnabled, pushToast]);

  // Trigger a spin
  const handleStartSpin = useCallback(() => {
    if (isSpinning) return;

    if (items.length === 0) {
      pushToast('info', 'Vui lòng nhập danh sách hoặc tải file Word, Excel để bắt đầu.');
      return;
    }

    if (activeItems.length === 0) {
      pushToast(
        'info',
        'Tất cả tên đã được chọn ở chế độ không lặp. Hãy nhấn "Khôi phục" để quay lại.'
      );
      return;
    }

    if (settings.selectionMode === 'groups') {
      handleDivideGroups();
      return;
    }

    unlockAudioContext();
    stopSpeech();
    setWinnerModalOpen(false);

    if (settings.selectionMode === 'multi') {
      const targetCount = Math.min(
        activeItems.length,
        Math.max(1, settings.multiCount)
      );
      const pickedIndices = pickUniqueRandomIndices(activeItems.length, targetCount);
      const pickedItems = pickedIndices.map((idx) => activeItems[idx]);
      pendingMultiWinnersRef.current = pickedItems;

      if (settings.voiceEnabled) {
        prefetchVietnameseVoice(
          pickedItems.map((it) => it.name),
          settings.voiceRegion,
          settings.voiceGender
        );
      }

      // Wheel visually lands on the first picked student
      setIsSpinning(true);
      setIsPaused(false);
      wheelRef.current?.startSpin(pickedIndices[0]);
    } else {
      const winnerIdx = secureRandomInt(activeItems.length);
      const pickedItem = activeItems[winnerIdx];
      pendingMultiWinnersRef.current = [pickedItem];

      if (settings.voiceEnabled) {
        prefetchVietnameseVoice(
          [pickedItem.name],
          settings.voiceRegion,
          settings.voiceGender
        );
      }

      setIsSpinning(true);
      setIsPaused(false);
      wheelRef.current?.startSpin(winnerIdx);
    }
  }, [
    isSpinning,
    items.length,
    activeItems,
    settings.selectionMode,
    settings.multiCount,
    settings.voiceEnabled,
    settings.voiceRegion,
    settings.voiceGender,
    handleDivideGroups,
    pushToast,
  ]);

  const handlePauseResume = useCallback(() => {
    if (!isSpinning) return;
    if (isPaused) {
      setIsPaused(false);
      wheelRef.current?.resumeSpin();
    } else {
      setIsPaused(true);
      wheelRef.current?.pauseSpin();
    }
  }, [isSpinning, isPaused]);

  const handleRestartSpin = useCallback(() => {
    if (activeItems.length === 0) return;
    if (isSpinning) {
      wheelRef.current?.resetWheel();
      setIsSpinning(false);
      setIsPaused(false);
    }
    // Slight timeout so React state settles cleanly before starting a fresh spin
    setTimeout(() => {
      if (settings.selectionMode === 'groups') {
        handleDivideGroups();
        return;
      }
      unlockAudioContext();
      stopSpeech();
      setWinnerModalOpen(false);
      if (settings.selectionMode === 'multi') {
        const targetCount = Math.min(activeItems.length, Math.max(1, settings.multiCount));
        const pickedIndices = pickUniqueRandomIndices(activeItems.length, targetCount);
        const pickedItems = pickedIndices.map((idx) => activeItems[idx]);
        pendingMultiWinnersRef.current = pickedItems;
        if (settings.voiceEnabled) {
          prefetchVietnameseVoice(
            pickedItems.map((it) => it.name),
            settings.voiceRegion,
            settings.voiceGender
          );
        }
        setIsSpinning(true);
        setIsPaused(false);
        wheelRef.current?.startSpin(pickedIndices[0]);
      } else {
        const winnerIdx = secureRandomInt(activeItems.length);
        const pickedItem = activeItems[winnerIdx];
        pendingMultiWinnersRef.current = [pickedItem];
        if (settings.voiceEnabled) {
          prefetchVietnameseVoice(
            [pickedItem.name],
            settings.voiceRegion,
            settings.voiceGender
          );
        }
        setIsSpinning(true);
        setIsPaused(false);
        wheelRef.current?.startSpin(winnerIdx);
      }
    }, 30);
  }, [
    activeItems,
    isSpinning,
    settings.selectionMode,
    settings.multiCount,
    settings.voiceEnabled,
    settings.voiceRegion,
    settings.voiceGender,
    handleDivideGroups,
  ]);

  // Spin finished callback from Canvas
  const handleSpinFinished = useCallback(
    (primaryWinner: NameItem) => {
      stopSpinMusic();
      setIsSpinning(false);
      setIsPaused(false);

      const chosenItems =
        pendingMultiWinnersRef.current.length > 0
          ? pendingMultiWinnersRef.current
          : [primaryWinner];
      const chosenNames = chosenItems.map((it) => it.name);

      const modeLabel =
        settings.selectionMode === 'multi'
          ? `Chọn ${chosenItems.length} người${
              settings.repeatRule === 'no-repeat' ? ' · Không lặp' : ''
            }`
          : settings.repeatRule === 'no-repeat'
          ? 'Chọn liên tiếp (Không lặp)'
          : 'Chọn một người';

      const nextRound = roundCounter + 1;
      setRoundCounter(nextRound);

      const entry: HistoryEntry = {
        id: createUniqueId(),
        roundNumber: nextRound,
        winners: chosenNames,
        modeLabel,
        timestamp: Date.now(),
      };

      setHistory((prev) => [entry, ...prev]);
      void saveHistoryEntryToCloud(
        activeTeacherIdRef.current,
        entry,
        teacherDisplayName,
        settings
      ).catch((err) => console.error('Cloud save history error:', err));

      if (settings.repeatRule === 'no-repeat') {
        const chosenIds = chosenItems.map((it) => it.id);
        setEliminatedIds((prev) => Array.from(new Set([...prev, ...chosenIds])));
      }

      setLastWinners(chosenNames);
      setLastModeLabel(modeLabel);
      setWinnerModalOpen(true);

      if (settings.soundEnabled) {
        playWinSound();
      }
      if (settings.fireworksEnabled) {
        triggerFireworksCelebration();
      }
      if (settings.voiceEnabled) {
        void speakVietnameseWinner(
          chosenNames,
          settings.voiceRegion,
          settings.voiceGender
        ).then((engine) => {
          if (engine !== 'ai' && !ttsErrorNotifiedRef.current) {
            const ttsErr = getLastTtsError();
            if (ttsErr) {
              ttsErrorNotifiedRef.current = true;
              pushToast('info', ttsErr);
            }
          }
        });
      }
    },
    [
      roundCounter,
      teacherDisplayName,
      settings,
      pushToast,
    ]
  );

  // List Management Handlers
  const handleImportConfirm = (
    newNames: string[],
    mode: 'replace' | 'append',
    sourceLabel: string
  ) => {
    const now = Date.now();
    const mapped: NameItem[] = newNames.map((name, i) => ({
      id: createUniqueId(),
      name,
      createdAt: now + i,
    }));

    if (mode === 'replace') {
      setItems(mapped);
      setEliminatedIds([]);
      setGroups([]);
      wheelRef.current?.resetWheel();
      pushToast(
        'success',
        `Đã nhập thành công ${mapped.length.toLocaleString('vi-VN')} tên từ ${sourceLabel}.`
      );
    } else {
      setItems((prev) => [...prev, ...mapped]);
      pushToast(
        'success',
        `Đã thêm ${mapped.length.toLocaleString('vi-VN')} tên từ ${sourceLabel}.`
      );
    }
    setActiveTab('list');
  };

  const handleAddSingleName = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = singleNameInput.replace(/\s+/g, ' ').trim();
    if (!trimmed) return;
    const item: NameItem = {
      id: createUniqueId(),
      name: trimmed,
      createdAt: Date.now(),
    };
    setItems((prev) => [...prev, item]);
    setSingleNameInput('');
    if (settings.soundEnabled) playChimeSound();
  };

  const handleEditItem = (id: string, newName: string) => {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, name: newName } : it))
    );
  };

  const handleDeleteItem = (id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
    setEliminatedIds((prev) => prev.filter((eid) => eid !== id));
  };

  const handleRestoreItem = (id: string) => {
    setEliminatedIds((prev) => prev.filter((eid) => eid !== id));
  };

  const handleRestoreAllEliminated = () => {
    setEliminatedIds([]);
    pushToast('success', 'Đã khôi phục toàn bộ tên vào vòng quay.');
  };

  const handleSortAZ = () => {
    setItems((prev) =>
      [...prev].sort((a, b) => a.name.localeCompare(b.name, 'vi'))
    );
    pushToast('info', 'Đã sắp xếp danh sách theo thứ tự A–Z.');
  };

  const handleReverseList = () => {
    setItems((prev) => [...prev].reverse());
    pushToast('info', 'Đã đảo ngược thứ tự danh sách.');
  };

  const handleShuffleList = () => {
    setItems((prev) => secureShuffle(prev));
    pushToast('info', 'Đã trộn ngẫu nhiên thứ tự danh sách.');
  };

  const requestClearList = () => {
    if (items.length === 0) return;
    setConfirmState({
      open: true,
      title: 'Xác nhận xóa toàn bộ danh sách?',
      description: `Bạn sắp xóa toàn bộ ${items.length.toLocaleString(
        'vi-VN'
      )} tên khỏi vòng quay. Hành động này không thể hoàn tác.`,
      confirmLabel: 'Xóa toàn bộ',
      onConfirm: () => {
        wheelRef.current?.resetWheel();
        setIsSpinning(false);
        setIsPaused(false);
        setItems([]);
        setEliminatedIds([]);
        setGroups([]);
        setSearchQuery('');
        setConfirmState((prev) => ({ ...prev, open: false }));
        pushToast('info', 'Đã xóa toàn bộ danh sách.');
      },
    });
  };

  const requestClearHistory = () => {
    if (history.length === 0) return;
    setConfirmState({
      open: true,
      title: 'Xóa toàn bộ lịch sử quay?',
      description: 'Toàn bộ lịch sử các lượt quay đã lưu sẽ bị xóa khỏi hồ sơ giáo viên.',
      confirmLabel: 'Xóa lịch sử',
      onConfirm: () => {
        setHistory([]);
        setRoundCounter(0);
        setConfirmState((prev) => ({ ...prev, open: false }));
        void clearAllHistoryFromCloud(teacherId).catch((err) =>
          console.error('Clear cloud history error:', err)
        );
        pushToast('info', 'Đã xóa toàn bộ lịch sử quay.');
      },
    });
  };

  const requestClearAllSavedData = () => {
    setConfirmState({
      open: true,
      title: 'Xóa toàn bộ dữ liệu đã lưu?',
      description:
        'Danh sách học sinh, lịch sử quay, kết quả chia nhóm và cài đặt của hồ sơ giáo viên hiện tại sẽ được đặt lại về trạng thái trống ban đầu.',
      confirmLabel: 'Đặt lại tất cả',
      onConfirm: async () => {
        if (syncTimeoutRef.current !== null) {
          window.clearTimeout(syncTimeoutRef.current);
          syncTimeoutRef.current = null;
        }
        await clearAllPersistedData();
        await deleteTeacherProfileFromCloud(teacherId).catch((err) =>
          console.error('Delete cloud profile error:', err)
        );
        listVersionRef.current = 0;
        wheelRef.current?.resetWheel();
        setIsSpinning(false);
        setIsPaused(false);
        setItems([]);
        setEliminatedIds([]);
        setHistory([]);
        setGroups([]);
        setSettings(DEFAULT_SETTINGS);
        setRoundCounter(0);
        setSettingsModalOpen(false);
        setConfirmState((prev) => ({ ...prev, open: false }));
        pushToast('success', 'Đã xóa toàn bộ dữ liệu đã lưu trên máy và đám mây.');
      },
    });
  };

  // Can we spin after closing/continuing from WinnerModal?
  const remainingAfterCurrentSpin =
    settings.repeatRule === 'no-repeat'
      ? items.filter((it) => !eliminatedSet.has(it.id)).length
      : items.length;

  return (
    <div
      ref={stageWrapperRef}
      className={`min-h-screen flex flex-col bg-gradient-to-b from-[#EEF4FC] via-[#F4F7FB] to-[#EBF1FA] text-slate-900 ${
        isFullscreen ? 'fixed inset-0 z-40 overflow-y-auto bg-[#EBF1FA]' : ''
      }`}
    >
      {/* 1. KHU VỰC TIÊU ĐỀ (HEADER) */}
      <header className="relative overflow-hidden border-b border-indigo-900/15 bg-gradient-to-r from-blue-700 via-indigo-700 to-violet-700 text-white shadow-lg">
        {/* Subtle educational & festive decorative motifs */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-20">
          <Star className="absolute left-6 top-2.5 h-7 w-7 text-amber-300 animate-float-slow" />
          <Sparkles className="absolute left-1/3 bottom-1.5 h-6 w-6 text-sky-200" />
          <Sparkles className="absolute right-1/4 top-2 h-8 w-8 text-amber-200 animate-float-slow" />
          <Star className="absolute right-10 bottom-2 h-5 w-5 text-orange-300" />
        </div>

        <div className="relative mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-4 min-w-0">
            <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-200 via-amber-400 to-orange-500 text-slate-950 shadow-xl ring-2 ring-white/40 border-b-2 border-amber-700">
              <GraduationCap className="h-7 w-7" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white truncate drop-shadow-xs">
                  VÒNG QUAY GỌI TÊN
                </h1>
                <Sparkles className="hidden sm:block h-5 w-5 text-amber-300 shrink-0" />
              </div>
              <p className="text-xs sm:text-sm font-medium text-blue-100 truncate">
                Cùng học tập – Cùng khám phá – Cùng tỏa sáng
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTeacherModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 border border-white/20 px-3 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-white/25 transition-colors whitespace-nowrap shrink-0"
              title={`Hồ sơ giáo viên: ${teacherDisplayName} (${teacherId})`}
            >
              {syncStatus === 'syncing' ? (
                <RefreshCw className="h-4 w-4 animate-spin text-amber-200 shrink-0" />
              ) : syncStatus === 'offline' ? (
                <CloudOff className="h-4 w-4 text-amber-200 shrink-0" />
              ) : (
                <Cloud className="h-4 w-4 text-emerald-200 shrink-0" />
              )}
              <span className="max-w-[130px] truncate">{teacherDisplayName}</span>
            </button>

            <button
              type="button"
              onClick={() => setGuideModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 border border-white/15 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-white/25 transition-colors whitespace-nowrap shrink-0"
            >
              <BookOpen className="h-4 w-4" />
              <span className="hidden sm:inline">Hướng dẫn</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 border border-white/15 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-white/25 transition-colors whitespace-nowrap shrink-0"
            >
              <Settings className="h-4 w-4" />
              <span className="hidden sm:inline">Cài đặt</span>
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 border-b-2 border-amber-600 px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-950 shadow-sm hover:bg-amber-300 active:translate-y-0.5 transition-all whitespace-nowrap shrink-0"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="h-4 w-4" />
                  <span>THOÁT TOÀN MÀN HÌNH</span>
                </>
              ) : (
                <>
                  <Expand className="h-4 w-4" />
                  <span className="hidden md:inline">TOÀN MÀN HÌNH</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* MAIN WORKSPACE */}
      <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-5 sm:px-6 sm:py-6">
        <div
          className={`grid gap-6 items-start ${
            isFullscreen ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'
          }`}
        >
          {/* 2 & 3. KHU VỰC VÒNG QUAY + KHU VỰC ĐIỀU KHIỂN */}
          <section
            className={`${
              isFullscreen ? 'mx-auto w-full max-w-4xl' : 'lg:col-span-7 xl:col-span-7'
            } relative overflow-hidden flex flex-col items-center rounded-3xl bg-gradient-to-b from-white via-white to-blue-50/55 p-5 sm:p-7 shadow-xl border border-blue-100/90`}
          >
            {/* Subtle corner stage stars */}
            <div className="pointer-events-none absolute top-4 left-5 text-amber-300/60">
              <Star className="h-5 w-5" />
            </div>
            <div className="pointer-events-none absolute top-4 right-5 text-blue-300/60">
              <Sparkles className="h-5 w-5" />
            </div>

            {/* Clean summary bar above wheel */}
            <div className="relative z-10 mb-2 flex w-full flex-wrap items-center justify-between gap-2 px-4 text-xs sm:text-sm text-slate-600">
              <div className="flex items-center gap-2 font-medium tabular-nums">
                <span>
                  Tổng số: <strong className="text-slate-900">{items.length.toLocaleString('vi-VN')}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Trên vòng quay:{' '}
                  <strong className="text-blue-700">{activeItems.length.toLocaleString('vi-VN')}</strong>
                </span>
              </div>

              <div className="text-xs font-semibold text-violet-700">
                {settings.selectionMode === 'single'
                  ? 'Chế độ: Chọn 1 người'
                  : settings.selectionMode === 'multi'
                  ? `Chế độ: Chọn ${Math.min(Math.max(1, settings.multiCount), Math.max(1, activeItems.length))} người`
                  : 'Chế độ: Chia nhóm'}
                {settings.selectionMode !== 'groups' && settings.repeatRule === 'no-repeat'
                  ? ' · Không lặp'
                  : ''}
              </div>
            </div>

            {/* Center 3D-styled Wheel */}
            <WheelCanvas
              ref={wheelRef}
              items={activeItems}
              paletteId={settings.paletteId}
              spinDurationSec={settings.spinDurationSec}
              spinSpeed={settings.spinSpeed}
              soundEnabled={settings.soundEnabled}
              isSpinning={isSpinning}
              isPaused={isPaused}
              isFullscreen={isFullscreen}
              onSpinFinished={handleSpinFinished}
              onCenterClick={handleStartSpin}
            />

            {/* Primary Control Deck */}
            <div className="relative z-10 mt-5 w-full space-y-3">
              {/* Primary Spin Action Row */}
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={activeItems.length === 0 || isSpinning}
                  onClick={handleStartSpin}
                  className="inline-flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-blue-600 via-violet-600 to-orange-500 px-8 py-3.5 text-base sm:text-lg font-extrabold text-white shadow-lg border-b-4 border-indigo-900/60 hover:brightness-105 active:translate-y-0.5 active:border-b-2 disabled:opacity-40 disabled:cursor-not-allowed disabled:active:translate-y-0 transition-all whitespace-nowrap shrink-0"
                >
                  <Play className="h-5 w-5 fill-current" />
                  {settings.selectionMode === 'groups' ? 'CHIA NHÓM NGAY' : 'QUAY NGAY'}
                </button>

                <button
                  type="button"
                  disabled={!isSpinning}
                  onClick={handlePauseResume}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-400 px-5 py-3.5 text-sm sm:text-base font-bold text-slate-950 shadow-sm border-b-4 border-amber-600 hover:bg-amber-300 active:translate-y-0.5 active:border-b-2 disabled:opacity-40 disabled:cursor-not-allowed disabled:active:translate-y-0 transition-all whitespace-nowrap shrink-0"
                >
                  {isPaused ? (
                    <>
                      <Play className="h-4 w-4 fill-current" />
                      TIẾP TỤC
                    </>
                  ) : (
                    <>
                      <Pause className="h-4 w-4" />
                      TẠM DỪNG
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={activeItems.length === 0}
                  onClick={handleRestartSpin}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-300 border-b-4 border-b-slate-300 bg-white px-5 py-3.5 text-sm sm:text-base font-bold text-slate-800 shadow-xs hover:bg-slate-50 active:translate-y-0.5 active:border-b-2 disabled:opacity-40 disabled:cursor-not-allowed disabled:active:translate-y-0 transition-all whitespace-nowrap shrink-0"
                >
                  <RotateCw className="h-4 w-4 text-blue-600" />
                  QUAY LẠI
                </button>
              </div>

              {/* Secondary Management Action Row */}
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-50 border border-blue-200 px-4 py-2.5 text-xs sm:text-sm font-bold text-blue-700 hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="h-4 w-4" />
                  NHẬP DANH SÁCH
                </button>

                <button
                  type="button"
                  disabled={items.length === 0 || isSpinning}
                  onClick={requestClearList}
                  className="inline-flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs sm:text-sm font-bold text-red-700 hover:bg-red-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                >
                  <Eraser className="h-4 w-4" />
                  XÓA DANH SÁCH
                </button>

                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-100 border border-slate-200 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
                >
                  {isFullscreen ? (
                    <>
                      <Minimize2 className="h-4 w-4" />
                      THU NHỎ
                    </>
                  ) : (
                    <>
                      <Expand className="h-4 w-4" />
                      TOÀN MÀN HÌNH
                    </>
                  )}
                </button>
              </div>
            </div>

            {isFullscreen && settings.selectionMode === 'groups' && groups.length > 0 && (
              <div className="mt-6 w-full border-t border-slate-200 pt-5">
                <h3 className="text-base font-bold text-slate-900 mb-3 text-center">
                  Kết quả chia {groups.length} nhóm
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {groups.map((group) => (
                    <div
                      key={group.groupIndex}
                      className="rounded-2xl border border-blue-200 bg-blue-50/40 p-3.5"
                    >
                      <div className="flex items-center justify-between border-b border-blue-100 pb-2 mb-2">
                        <span className="text-sm font-bold text-blue-800">{group.groupName}</span>
                        <span className="text-xs font-semibold text-slate-500 tabular-nums">
                          {group.members.length} thành viên
                        </span>
                      </div>
                      <ul className="space-y-1 text-sm text-slate-800">
                        {group.members.map((m, idx) => (
                          <li key={m.id} className="truncate font-medium">
                            {idx + 1}. {m.name}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* RIGHT WORKSPACE: DANH SÁCH · CHẾ ĐỘ · LỊCH SỬ */}
          {!isFullscreen && (
            <aside className="lg:col-span-5 xl:col-span-5 rounded-3xl bg-white shadow-lg border border-slate-200/80 overflow-hidden">
              {/* Workspace Tabs */}
              <div className="border-b border-slate-200 bg-slate-50/80 p-2.5">
                <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-200/75 p-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('list')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs sm:text-sm font-bold transition-all whitespace-nowrap ${
                      activeTab === 'list'
                        ? 'bg-white text-blue-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ListChecks className="h-4 w-4 shrink-0" />
                    <span>Danh sách</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('modes')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs sm:text-sm font-bold transition-all whitespace-nowrap ${
                      activeTab === 'modes'
                        ? 'bg-white text-blue-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <SlidersHorizontal className="h-4 w-4 shrink-0" />
                    <span>Chế độ</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('history')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs sm:text-sm font-bold transition-all whitespace-nowrap ${
                      activeTab === 'history'
                        ? 'bg-white text-blue-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <History className="h-4 w-4 shrink-0" />
                    <span>Lịch sử</span>
                  </button>
                </div>
              </div>

              {/* Tab Content */}
              <div className="p-4 sm:p-5">
                {/* TAB 1: DANH SÁCH */}
                {activeTab === 'list' && (
                  <div className="space-y-4">
                    {/* Quick Add Single Name */}
                    <form onSubmit={handleAddSingleName} className="flex gap-2">
                      <input
                        type="text"
                        value={singleNameInput}
                        onChange={(e) => setSingleNameInput(e.target.value)}
                        placeholder="Thêm nhanh một tên mới..."
                        className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                      <button
                        type="submit"
                        disabled={!singleNameInput.trim()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                      >
                        <Plus className="h-4 w-4" />
                        Thêm
                      </button>
                    </form>

                    {/* Search + Import Quick Bar */}
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 min-w-[180px]">
                        <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Tìm kiếm tên..."
                          className="w-full rounded-xl border border-slate-300 bg-slate-50/70 pl-9 pr-8 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none"
                        />
                        {searchQuery && (
                          <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                            aria-label="Xóa tìm kiếm"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setImportModalOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100 transition-colors whitespace-nowrap"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        Word / Excel
                      </button>
                    </div>

                    {/* List Manipulation Toolbar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-600 tabular-nums">
                        Hiển thị {filteredItems.length.toLocaleString('vi-VN')} /{' '}
                        {items.length.toLocaleString('vi-VN')} tên
                      </span>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={items.length < 2}
                          onClick={handleSortAZ}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors"
                          title="Sắp xếp A-Z"
                        >
                          A–Z
                        </button>
                        <button
                          type="button"
                          disabled={items.length < 2}
                          onClick={handleReverseList}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors"
                          title="Đảo thứ tự danh sách"
                        >
                          <ArrowDownUp className="h-3.5 w-3.5" />
                          Đảo
                        </button>
                        <button
                          type="button"
                          disabled={items.length < 2}
                          onClick={handleShuffleList}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors"
                          title="Trộn ngẫu nhiên"
                        >
                          <Shuffle className="h-3.5 w-3.5" />
                          Trộn
                        </button>
                        <button
                          type="button"
                          disabled={items.length === 0}
                          onClick={() => exportListToExcel(items)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors"
                          title="Xuất danh sách ra Excel"
                        >
                          <Download className="h-3.5 w-3.5 text-blue-600" />
                          Excel
                        </button>
                      </div>
                    </div>

                    {/* Eliminated restore notice */}
                    {eliminatedIds.length > 0 && settings.repeatRule === 'no-repeat' && (
                      <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs">
                        <span className="font-medium text-amber-900 tabular-nums">
                          Đã loại {eliminatedIds.length.toLocaleString('vi-VN')} tên đã gọi ở chế độ không lặp.
                        </span>
                        <button
                          type="button"
                          onClick={handleRestoreAllEliminated}
                          className="inline-flex items-center gap-1 font-bold text-blue-700 hover:underline whitespace-nowrap shrink-0"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Khôi phục tất cả
                        </button>
                      </div>
                    )}

                    {/* Virtualized Name List (handles unlimited/thousands of items smoothly) */}
                    <VirtualNameList
                      items={filteredItems}
                      eliminatedSet={eliminatedSet}
                      searchQuery={searchQuery}
                      onEditItem={handleEditItem}
                      onDeleteItem={handleDeleteItem}
                      onRestoreItem={handleRestoreItem}
                    />

                    {items.length > 0 && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={requestClearList}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:text-red-700 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Xóa toàn bộ danh sách
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2: CHẾ ĐỘ CHỌN */}
                {activeTab === 'modes' && (
                  <div className="space-y-5">
                    {/* Hình thức quay */}
                    <div className="space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Hình thức chọn
                      </h3>
                      <div className="grid grid-cols-1 gap-2">
                        <ModeCard
                          active={settings.selectionMode === 'single'}
                          title="Chọn một người"
                          description="Mỗi lượt quay chọn ngẫu nhiên 1 tên duy nhất"
                          onClick={() => updateSettings({ selectionMode: 'single' })}
                        />
                        <ModeCard
                          active={settings.selectionMode === 'multi'}
                          title="Chọn nhiều người"
                          description="Chọn cùng lúc nhiều tên không trùng lặp trong 1 lượt"
                          onClick={() => updateSettings({ selectionMode: 'multi' })}
                        />
                        <ModeCard
                          active={settings.selectionMode === 'groups'}
                          title="Chọn theo nhóm (Chia nhóm)"
                          description="Chia toàn bộ danh sách thành các nhóm học tập ngẫu nhiên"
                          onClick={() => updateSettings({ selectionMode: 'groups' })}
                        />
                      </div>
                    </div>

                    {/* Multi count selector */}
                    {settings.selectionMode === 'multi' && (
                      <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-4 space-y-3">
                        <label className="block text-xs font-bold text-blue-900">
                          Số lượng người cần chọn mỗi lượt:
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                          {[2, 3, 5, 10].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => updateSettings({ multiCount: preset })}
                              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold border transition-colors tabular-nums ${
                                settings.multiCount === preset
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                              }`}
                            >
                              {preset} người
                            </button>
                          ))}
                          <input
                            type="number"
                            min={1}
                            max={Math.max(100, activeItems.length)}
                            value={settings.multiCount}
                            onChange={(e) =>
                              updateSettings({
                                multiCount: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            className="w-20 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none"
                            aria-label="Số lượng tùy chọn"
                          />
                        </div>
                      </div>
                    )}

                    {/* Repeat vs Non-repeat rule (for Single & Multi spin modes) */}
                    {settings.selectionMode !== 'groups' && (
                      <div className="space-y-2">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          Quy tắc lặp lại
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => updateSettings({ repeatRule: 'repeat' })}
                            className={`rounded-2xl border p-3 text-left transition-all ${
                              settings.repeatRule === 'repeat'
                                ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/15'
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}
                          >
                            <p className="text-sm font-bold text-slate-900">Chọn có lặp lại</p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              Giữ lại tên trên vòng quay cho các lượt sau
                            </p>
                          </button>

                          <button
                            type="button"
                            onClick={() => updateSettings({ repeatRule: 'no-repeat' })}
                            className={`rounded-2xl border p-3 text-left transition-all ${
                              settings.repeatRule === 'no-repeat'
                                ? 'border-violet-600 bg-violet-50/70 ring-2 ring-violet-600/15'
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}
                          >
                            <p className="text-sm font-bold text-slate-900">
                              Chọn liên tiếp (Không lặp)
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              Tự động loại tên đã trúng ra khỏi vòng quay
                            </p>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Group Divider UI */}
                    {settings.selectionMode === 'groups' && (
                      <GroupDividerPanel
                        activeCount={activeItems.length}
                        groupMode={settings.groupMode}
                        groupValue={settings.groupValue}
                        groups={groups}
                        onChangeGroupMode={(groupMode) => updateSettings({ groupMode })}
                        onChangeGroupValue={(groupValue) => updateSettings({ groupValue })}
                        onDivideGroups={handleDivideGroups}
                      />
                    )}
                  </div>
                )}

                {/* TAB 3: LỊCH SỬ */}
                {activeTab === 'history' && (
                  <HistoryPanel
                    history={history}
                    onDeleteEntry={(id) => {
                      setHistory((prev) => prev.filter((entry) => entry.id !== id));
                      void deleteHistoryEntryFromCloud(teacherId, id).catch((err) =>
                        console.error('Delete history cloud error:', err)
                      );
                    }}
                    onRequestClearAll={requestClearHistory}
                  />
                )}
              </div>
            </aside>
          )}
        </div>
      </main>

      {/* Modals */}
      <ImportModal
        open={importModalOpen}
        existingCount={items.length}
        onClose={() => setImportModalOpen(false)}
        onImportConfirm={handleImportConfirm}
      />

      <WinnerModal
        open={winnerModalOpen}
        winners={lastWinners}
        modeLabel={lastModeLabel}
        canSpinAgain={remainingAfterCurrentSpin > 0}
        voiceRegion={settings.voiceRegion}
        voiceGender={settings.voiceGender}
        onSpinNext={() => {
          setWinnerModalOpen(false);
          handleStartSpin();
        }}
        onPickAnother={() => {
          setWinnerModalOpen(false);
          handleStartSpin();
        }}
        onClose={() => setWinnerModalOpen(false)}
      />

      <SettingsModal
        open={settingsModalOpen}
        settings={settings}
        onUpdateSettings={updateSettings}
        onRequestClearSavedData={requestClearAllSavedData}
        onClose={() => setSettingsModalOpen(false)}
      />

      <TeacherProfileModal
        open={teacherModalOpen}
        teacherId={teacherId}
        displayName={teacherDisplayName}
        syncStatus={syncStatus}
        itemCount={items.length}
        onUpdateDisplayName={handleUpdateDisplayName}
        onSwitchTeacherId={handleSwitchTeacherId}
        onClose={() => setTeacherModalOpen(false)}
      />

      <GuideModal open={guideModalOpen} onClose={() => setGuideModalOpen(false)} />

      <ConfirmDialog
        open={confirmState.open}
        title={confirmState.title}
        description={confirmState.description}
        confirmLabel={confirmState.confirmLabel}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((prev) => ({ ...prev, open: false }))}
      />

      {/* Toast Notifications */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm font-semibold shadow-xl ${
              toast.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : toast.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-white border-blue-200 text-slate-800'
            }`}
          >
            <CheckCircle2
              className={`h-5 w-5 shrink-0 mt-0.5 ${
                toast.type === 'success'
                  ? 'text-emerald-600'
                  : toast.type === 'error'
                  ? 'text-red-600'
                  : 'text-blue-600'
              }`}
            />
            <span className="flex-1">{toast.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const ModeCard: React.FC<{
  active: boolean;
  title: string;
  description: string;
  onClick: () => void;
}> = ({ active, title, description, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`flex items-start justify-between gap-3 rounded-2xl border p-3.5 text-left transition-all ${
      active
        ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/15'
        : 'border-slate-200 bg-white hover:bg-slate-50'
    }`}
  >
    <div>
      <p className="text-sm font-bold text-slate-900">{title}</p>
      <p className="mt-0.5 text-xs text-slate-500">{description}</p>
    </div>
    <Users
      className={`h-4 w-4 shrink-0 mt-0.5 ${
        active ? 'text-blue-600' : 'text-slate-400'
      }`}
    />
  </button>
);

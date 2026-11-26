export interface NameItem {
  id: string;
  name: string;
  createdAt: number;
}

export type SelectionMode = 'single' | 'multi' | 'groups';

export type RepeatRule = 'repeat' | 'no-repeat';

export type SpinSpeedPreset = 'slow' | 'normal' | 'fast' | 'turbo';

export type VoiceRegion = 'southern' | 'northern';

export type VoiceGender = 'female' | 'male';

export interface WheelSettings {
  spinDurationSec: number; // 2 to 15 seconds
  spinSpeed: SpinSpeedPreset;
  soundEnabled: boolean;
  spinMusicEnabled: boolean;
  voiceEnabled: boolean;
  voiceRegion: VoiceRegion;
  voiceGender: VoiceGender;
  fireworksEnabled: boolean;
  paletteId: string;
  selectionMode: SelectionMode;
  repeatRule: RepeatRule;
  multiCount: number;
  groupMode: 'by-group-count' | 'by-member-count';
  groupValue: number;
}

export interface WheelSliceColor {
  bg: string;
  text: string;
}

export interface WheelPalette {
  id: string;
  name: string;
  description: string;
  colors: WheelSliceColor[];
}

export interface HistoryEntry {
  id: string;
  roundNumber: number;
  winners: string[];
  modeLabel: string;
  timestamp: number;
}

export interface GroupResult {
  groupIndex: number;
  groupName: string;
  members: NameItem[];
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

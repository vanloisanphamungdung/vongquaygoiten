import { WheelPalette, WheelSettings } from '../types';

export const WHEEL_PALETTES: WheelPalette[] = [
  {
    id: 'edu-vibrant',
    name: 'Giáo dục Rực rỡ',
    description: 'Xanh dương, tím, vàng và cam tươi sáng',
    colors: [
      { bg: '#2563EB', text: '#FFFFFF' }, // Royal Blue
      { bg: '#F59E0B', text: '#0F172A' }, // Warm Gold
      { bg: '#7C3AED', text: '#FFFFFF' }, // Vivid Violet
      { bg: '#F97316', text: '#FFFFFF' }, // Bright Orange
      { bg: '#0EA5E9', text: '#FFFFFF' }, // Sky Blue
      { bg: '#FACC15', text: '#0F172A' }, // Sunny Yellow
    ],
  },
  {
    id: 'ocean-gold',
    name: 'Đại dương & Nắng vàng',
    description: 'Xanh biển sâu kết hợp vàng cam nổi bật',
    colors: [
      { bg: '#1D4ED8', text: '#FFFFFF' },
      { bg: '#0284C7', text: '#FFFFFF' },
      { bg: '#F59E0B', text: '#0F172A' },
      { bg: '#0D9488', text: '#FFFFFF' },
      { bg: '#FBBF24', text: '#0F172A' },
      { bg: '#3B82F6', text: '#FFFFFF' },
    ],
  },
  {
    id: 'violet-sunset',
    name: 'Hoàng hôn Năng động',
    description: 'Tím hiện đại phối cam vàng ấm áp',
    colors: [
      { bg: '#6D28D9', text: '#FFFFFF' },
      { bg: '#EA580C', text: '#FFFFFF' },
      { bg: '#9333EA', text: '#FFFFFF' },
      { bg: '#F59E0B', text: '#0F172A' },
      { bg: '#4F46E5', text: '#FFFFFF' },
      { bg: '#FB923C', text: '#0F172A' },
    ],
  },
  {
    id: 'rainbow-class',
    name: 'Cầu vồng Lớp học',
    description: 'Đa sắc màu sinh động cho Mầm non & Tiểu học',
    colors: [
      { bg: '#2563EB', text: '#FFFFFF' },
      { bg: '#10B981', text: '#FFFFFF' },
      { bg: '#F59E0B', text: '#0F172A' },
      { bg: '#F97316', text: '#FFFFFF' },
      { bg: '#8B5CF6', text: '#FFFFFF' },
      { bg: '#EC4899', text: '#FFFFFF' },
    ],
  },
  {
    id: 'pastel-gentle',
    name: 'Pastel Dịu mắt',
    description: 'Tông màu nhẹ nhàng dễ đọc chữ đen',
    colors: [
      { bg: '#BFDBFE', text: '#0F172A' },
      { bg: '#FDE68A', text: '#0F172A' },
      { bg: '#DDD6FE', text: '#0F172A' },
      { bg: '#FED7AA', text: '#0F172A' },
      { bg: '#BAE6FD', text: '#0F172A' },
      { bg: '#A7F3D0', text: '#0F172A' },
    ],
  },
];

export const DEFAULT_SETTINGS: WheelSettings = {
  spinDurationSec: 5,
  spinSpeed: 'normal',
  soundEnabled: true,
  spinMusicEnabled: true,
  voiceEnabled: true,
  voiceRegion: 'southern',
  voiceGender: 'female',
  fireworksEnabled: true,
  paletteId: 'edu-vibrant',
  selectionMode: 'single',
  repeatRule: 'repeat',
  multiCount: 3,
  groupMode: 'by-group-count',
  groupValue: 4,
};

export function getPaletteById(id: string): WheelPalette {
  return WHEEL_PALETTES.find((p) => p.id === id) || WHEEL_PALETTES[0];
}

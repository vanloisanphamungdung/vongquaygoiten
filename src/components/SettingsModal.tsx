import React, { useState } from 'react';
import { Database, Palette, Sparkles, Volume2, Mic, Music, Gauge, X } from 'lucide-react';
import { WHEEL_PALETTES } from '../constants/palettes';
import { SpinSpeedPreset, WheelSettings } from '../types';
import {
  getLastTtsError,
  speakVietnameseWinner,
  unlockAudioContext,
} from '../utils/audio';

interface SettingsModalProps {
  open: boolean;
  settings: WheelSettings;
  onUpdateSettings: (patch: Partial<WheelSettings>) => void;
  onRequestClearSavedData: () => void;
  onClose: () => void;
}

const SPEED_OPTIONS: { id: SpinSpeedPreset; label: string }[] = [
  { id: 'slow', label: 'Chậm' },
  { id: 'normal', label: 'Vừa' },
  { id: 'fast', label: 'Nhanh' },
  { id: 'turbo', label: 'Siêu nhanh' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  onUpdateSettings,
  onRequestClearSavedData,
  onClose,
}) => {
  const [testingVoice, setTestingVoice] = useState(false);
  const [voiceTestError, setVoiceTestError] = useState<string | null>(null);

  if (!open) return null;

  const handleTestVoice = async () => {
    unlockAudioContext();
    setTestingVoice(true);
    setVoiceTestError(null);
    try {
      const engine = await speakVietnameseWinner(
        ['Nguyễn Minh Anh'],
        settings.voiceRegion,
        settings.voiceGender
      );
      if (engine !== 'ai') {
        const err = getLastTtsError();
        if (err) setVoiceTestError(err);
      }
    } finally {
      setTestingVoice(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl border border-slate-200">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 id="settings-modal-title" className="text-xl font-bold text-slate-900">
            Cài đặt vòng quay
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
            aria-label="Đóng cài đặt"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Spin Duration Slider */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="spin-duration-range"
                className="text-sm font-bold text-slate-800"
              >
                Thời gian quay
              </label>
              <span className="text-sm font-bold text-blue-700 tabular-nums">
                {settings.spinDurationSec} giây
              </span>
            </div>
            <input
              id="spin-duration-range"
              type="range"
              min={2}
              max={15}
              step={1}
              value={settings.spinDurationSec}
              onChange={(e) =>
                onUpdateSettings({ spinDurationSec: Number(e.target.value) })
              }
              className="w-full accent-blue-600 cursor-pointer"
            />
            <div className="flex justify-between text-[11px] text-slate-400 tabular-nums">
              <span>2 giây</span>
              <span>8 giây</span>
              <span>15 giây</span>
            </div>
          </div>

          {/* Spin Speed */}
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
              <Gauge className="h-4 w-4 text-blue-600" />
              <span>Tốc độ quay</span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {SPEED_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ spinSpeed: opt.id })}
                  className={`rounded-xl py-2 px-3 text-xs font-semibold border transition-colors ${
                    settings.spinSpeed === opt.id
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Toggles */}
          <div className="space-y-2.5">
            <ToggleRow
              icon={<Volume2 className="h-4 w-4 text-blue-600" />}
              title="Âm thanh khi quay & chiến thắng"
              description="Phát tiếng lạch cạch theo từng ô và nhạc chúc mừng khi dừng"
              checked={settings.soundEnabled}
              onChange={(checked) => onUpdateSettings({ soundEnabled: checked })}
            />
            <ToggleRow
              icon={<Music className="h-4 w-4 text-orange-500" />}
              title="Nhạc nền khi quay"
              description="Phát giai điệu vui tươi, sôi động trong lúc vòng quay đang xoay"
              checked={settings.spinMusicEnabled}
              onChange={(checked) => onUpdateSettings({ spinMusicEnabled: checked })}
            />
            <ToggleRow
              icon={<Mic className="h-4 w-4 text-violet-600" />}
              title="Giọng đọc tên Tiếng Việt"
              description="Đọc to tên học sinh được chọn bằng giọng Tiếng Việt tự nhiên"
              checked={settings.voiceEnabled}
              onChange={(checked) => onUpdateSettings({ voiceEnabled: checked })}
            />

            {settings.voiceEnabled && (
              <div className="rounded-2xl border border-violet-200 bg-violet-50/50 p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <span className="block text-xs font-bold text-slate-700 mb-1.5">
                      Vùng giọng đọc
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ voiceRegion: 'southern' })}
                        className={`rounded-xl py-2 px-2.5 text-xs font-semibold border transition-colors ${
                          settings.voiceRegion === 'southern'
                            ? 'bg-violet-600 text-white border-violet-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        Miền Nam
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ voiceRegion: 'northern' })}
                        className={`rounded-xl py-2 px-2.5 text-xs font-semibold border transition-colors ${
                          settings.voiceRegion === 'northern'
                            ? 'bg-violet-600 text-white border-violet-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        Miền Bắc
                      </button>
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-bold text-slate-700 mb-1.5">
                      Giọng đọc
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ voiceGender: 'female' })}
                        className={`rounded-xl py-2 px-2.5 text-xs font-semibold border transition-colors ${
                          settings.voiceGender === 'female'
                            ? 'bg-violet-600 text-white border-violet-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        Giọng Nữ
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ voiceGender: 'male' })}
                        className={`rounded-xl py-2 px-2.5 text-xs font-semibold border transition-colors ${
                          settings.voiceGender === 'male'
                            ? 'bg-violet-600 text-white border-violet-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        Giọng Nam
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-slate-600">
                    Đang chọn:{' '}
                    <strong className="text-violet-800">
                      Tiếng Việt {settings.voiceRegion === 'southern' ? 'Miền Nam' : 'Miền Bắc'} ·{' '}
                      {settings.voiceGender === 'female' ? 'Nữ' : 'Nam'}
                    </strong>
                  </span>
                  <button
                    type="button"
                    disabled={testingVoice}
                    onClick={handleTestVoice}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-violet-300 px-3 py-1.5 text-xs font-bold text-violet-700 hover:bg-violet-100 disabled:opacity-50 transition-colors"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    {testingVoice ? 'Đang phát...' : 'Nghe thử'}
                  </button>
                </div>

                {voiceTestError && (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 leading-relaxed">
                    {voiceTestError}
                  </p>
                )}
              </div>
            )}

            <ToggleRow
              icon={<Sparkles className="h-4 w-4 text-amber-500" />}
              title="Hiệu ứng pháo hoa & ngôi sao"
              description="Bắn pháo hoa giấy rực rỡ khi tìm ra người chiến thắng"
              checked={settings.fireworksEnabled}
              onChange={(checked) => onUpdateSettings({ fireworksEnabled: checked })}
            />
          </div>

          {/* Color Palette Selection */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
              <Palette className="h-4 w-4 text-orange-500" />
              <span>Bảng màu vòng quay</span>
            </div>
            <div className="grid grid-cols-1 gap-2.5">
              {WHEEL_PALETTES.map((palette) => {
                const isSelected = settings.paletteId === palette.id;
                return (
                  <button
                    key={palette.id}
                    type="button"
                    onClick={() => onUpdateSettings({ paletteId: palette.id })}
                    className={`flex items-center justify-between gap-3 rounded-2xl border p-3 text-left transition-all ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/60 ring-2 ring-blue-600/20'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900">{palette.name}</p>
                      <p className="text-xs text-slate-500">{palette.description}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {palette.colors.map((c, idx) => (
                        <span
                          key={idx}
                          style={{ backgroundColor: c.bg }}
                          className="h-5 w-5 rounded-md border border-black/10"
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Local Browser Data Management */}
          <div className="rounded-2xl border border-red-200 bg-red-50/60 p-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-red-900">
                  <Database className="h-4 w-4 text-red-600" />
                  <span>Dữ liệu lưu trên trình duyệt</span>
                </div>
                <p className="mt-1 text-xs text-red-700 leading-relaxed">
                  Danh sách, lịch sử và cài đặt được lưu tự động trên thiết bị này để bảo mật thông tin học sinh.
                </p>
              </div>
              <button
                type="button"
                onClick={onRequestClearSavedData}
                className="rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 transition-colors whitespace-nowrap shrink-0"
              >
                Xóa dữ liệu đã lưu
              </button>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-200 bg-slate-50 px-6 py-3.5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-bold text-white hover:bg-blue-700 transition-colors"
          >
            Xong
          </button>
        </div>
      </div>
    </div>
  );
};

const ToggleRow: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}> = ({ icon, title, description, checked, onChange }) => (
  <label className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5 cursor-pointer hover:bg-slate-50 transition-colors">
    <div className="flex items-start gap-3">
      <div className="mt-0.5">{icon}</div>
      <div>
        <p className="text-sm font-semibold text-slate-900">{title}</p>
        <p className="text-xs text-slate-500">{description}</p>
      </div>
    </div>
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="h-5 w-5 rounded border-slate-300 text-blue-600 accent-blue-600 cursor-pointer shrink-0"
    />
  </label>
);

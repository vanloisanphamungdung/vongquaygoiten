import React, { useState } from 'react';
import { Award, RefreshCw, RotateCw, Sparkles, Star, Volume2, X } from 'lucide-react';
import { VoiceGender, VoiceRegion } from '../types';
import {
  getLastTtsError,
  speakVietnameseWinner,
  unlockAudioContext,
} from '../utils/audio';

interface WinnerModalProps {
  open: boolean;
  winners: string[];
  modeLabel: string;
  canSpinAgain: boolean;
  voiceRegion: VoiceRegion;
  voiceGender: VoiceGender;
  onSpinNext: () => void;
  onPickAnother: () => void;
  onClose: () => void;
}

export const WinnerModal: React.FC<WinnerModalProps> = ({
  open,
  winners,
  modeLabel,
  canSpinAgain,
  voiceRegion,
  voiceGender,
  onSpinNext,
  onPickAnother,
  onClose,
}) => {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  if (!open || winners.length === 0) return null;

  const isSingle = winners.length === 1;

  const handleReplayVoice = async () => {
    unlockAudioContext();
    setIsSpeaking(true);
    setVoiceError(null);
    try {
      const engine = await speakVietnameseWinner(winners, voiceRegion, voiceGender);
      if (engine !== 'ai') {
        const err = getLastTtsError();
        if (err) setVoiceError(err);
      }
    } finally {
      setIsSpeaking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="winner-modal-title"
    >
      <div className="relative w-full max-w-2xl overflow-hidden rounded-3xl bg-white shadow-2xl border-2 border-amber-300">
        {/* Top celebratory gradient banner */}
        <div className="relative overflow-hidden bg-gradient-to-r from-blue-700 via-violet-700 to-orange-500 px-6 py-7 text-center text-white">
          <div className="pointer-events-none absolute inset-0 opacity-20">
            <Star className="absolute left-8 top-4 h-7 w-7 text-amber-200 animate-float-slow" />
            <Sparkles className="absolute left-1/4 bottom-3 h-6 w-6 text-white" />
            <Star className="absolute right-12 bottom-4 h-6 w-6 text-amber-300 animate-float-slow" />
            <Sparkles className="absolute right-1/4 top-3 h-7 w-7 text-amber-200" />
          </div>

          <button
            type="button"
            onClick={onClose}
            className="absolute right-4 top-4 rounded-xl bg-white/15 p-2 text-white hover:bg-white/25 transition-colors"
            aria-label="Đóng thông báo"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="relative mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-200 via-amber-400 to-orange-400 text-slate-950 shadow-xl ring-4 ring-white/25">
            <Award className="h-9 w-9" />
          </div>

          <h2 id="winner-modal-title" className="relative text-2xl sm:text-3xl font-extrabold tracking-tight">
            Chúc mừng bạn!
          </h2>
          <p className="relative mt-1 text-sm text-blue-100 font-medium">{modeLabel}</p>
        </div>

        {/* Selected Name(s) Display */}
        <div className="px-6 py-8 text-center bg-gradient-to-b from-white to-amber-50/35">
          {isSingle ? (
            <div className="mx-auto max-w-xl rounded-3xl bg-gradient-to-b from-amber-50 via-white to-orange-50/80 px-6 py-8 border-2 border-amber-200 shadow-inner">
              <div className="flex items-center justify-center gap-2 text-amber-600 mb-2">
                <Sparkles className="h-5 w-5" />
                <span className="text-xs font-bold uppercase tracking-wider">Tên được chọn</span>
                <Sparkles className="h-5 w-5" />
              </div>
              <p className="text-3xl sm:text-5xl font-extrabold text-slate-900 break-words leading-tight">
                {winners[0]}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm font-semibold text-slate-600">
                Danh sách {winners.length} bạn được chọn ngẫu nhiên:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[40vh] overflow-y-auto pr-1">
                {winners.map((name, idx) => (
                  <div
                    key={`${name}-${idx}`}
                    className="flex items-center gap-3 rounded-xl bg-blue-50/80 border border-blue-200 px-4 py-3 text-left shadow-xs"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-violet-600 text-xs font-bold text-white tabular-nums">
                      {idx + 1}
                    </span>
                    <span className="text-base sm:text-lg font-bold text-slate-900 break-words">
                      {name}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Voice replay helper */}
          <div className="mt-5 flex flex-col items-center gap-2">
            <button
              type="button"
              disabled={isSpeaking}
              onClick={handleReplayVoice}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 disabled:opacity-60 transition-colors"
            >
              <Volume2 className="h-4 w-4" />
              {isSpeaking
                ? 'Đang đọc tên...'
                : `Đọc lại tên (${voiceRegion === 'southern' ? 'Giọng Miền Nam' : 'Giọng Miền Bắc'})`}
            </button>
            {voiceError && (
              <p className="max-w-md rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800">
                {voiceError}
              </p>
            )}
          </div>

          {/* Primary Classroom Action Buttons */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={!canSpinAgain}
              onClick={onSpinNext}
              className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-violet-600 px-6 py-3 text-sm sm:text-base font-bold text-white shadow-md border-b-4 border-indigo-800 active:translate-y-0.5 active:border-b-2 hover:brightness-105 disabled:opacity-45 disabled:cursor-not-allowed transition-all whitespace-nowrap shrink-0"
            >
              <RotateCw className="h-4 w-4" />
              QUAY TIẾP
            </button>

            <button
              type="button"
              disabled={!canSpinAgain}
              onClick={onPickAnother}
              className="inline-flex items-center gap-2 rounded-2xl bg-amber-400 px-6 py-3 text-sm sm:text-base font-bold text-slate-950 shadow-md border-b-4 border-amber-600 active:translate-y-0.5 active:border-b-2 hover:bg-amber-300 disabled:opacity-45 disabled:cursor-not-allowed transition-all whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-4 w-4" />
              CHỌN NGƯỜI KHÁC
            </button>

            <button
              type="button"
              onClick={onClose}
              className="rounded-2xl bg-slate-100 px-5 py-3 text-sm font-semibold text-slate-700 border-b-4 border-slate-300 active:translate-y-0.5 active:border-b-2 hover:bg-slate-200 transition-all whitespace-nowrap shrink-0"
            >
              Đóng
            </button>
          </div>

          {!canSpinAgain && (
            <p className="mt-3 text-xs font-medium text-amber-700">
              Tất cả tên trong danh sách đã được chọn hết ở chế độ không lặp. Hãy khôi phục vòng quay để tiếp tục!
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

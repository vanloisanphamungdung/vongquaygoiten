import React, { useEffect, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Link2,
  PlusCircle,
  RefreshCw,
  UserCheck,
  X,
} from 'lucide-react';
import {
  generateTeacherCode,
  isValidTeacherCode,
} from '../utils/teacherCloudStorage';

interface TeacherProfileModalProps {
  open: boolean;
  teacherId: string;
  displayName: string;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'offline';
  itemCount: number;
  onUpdateDisplayName: (newName: string) => void;
  onSwitchTeacherId: (targetTeacherId: string) => Promise<void>;
  onClose: () => void;
}

export const TeacherProfileModal: React.FC<TeacherProfileModalProps> = ({
  open,
  teacherId,
  displayName,
  syncStatus,
  itemCount,
  onUpdateDisplayName,
  onSwitchTeacherId,
  onClose,
}) => {
  const [nameDraft, setNameDraft] = useState(displayName);
  const [switchCode, setSwitchCode] = useState('');
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (open) {
      setNameDraft(displayName);
      setSwitchError(null);
    }
  }, [open, displayName]);

  if (!open) return null;

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?gv=${encodeURIComponent(teacherId)}`
      : '';

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(teacherId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    } catch {
      // Ignore
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore
    }
  };

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameDraft.replace(/\s+/g, ' ').trim();
    if (cleaned) {
      onUpdateDisplayName(cleaned);
    }
  };

  const handleSwitchProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = switchCode.trim();
    if (!isValidTeacherCode(cleaned)) {
      setSwitchError(
        'Mã giáo viên phải dài từ 6–64 ký tự và chỉ gồm chữ cái không dấu, số, dấu gạch ngang (-) hoặc gạch dưới (_).'
      );
      return;
    }
    setSwitchError(null);
    setSwitching(true);
    try {
      await onSwitchTeacherId(cleaned);
      setSwitchCode('');
      onClose();
    } catch (err) {
      setSwitchError(
        err instanceof Error ? err.message : 'Không thể chuyển sang hồ sơ này.'
      );
    } finally {
      setSwitching(false);
    }
  };

  const handleCreateFreshProfile = async () => {
    const newCode = generateTeacherCode();
    setSwitching(true);
    try {
      await onSwitchTeacherId(newCode);
      setSwitchCode('');
      onClose();
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="teacher-profile-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl border border-slate-200">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 id="teacher-profile-title" className="text-lg font-bold text-slate-900">
                Hồ sơ giáo viên (Không cần đăng nhập)
              </h2>
              <p className="text-xs text-slate-500">
                Danh sách học sinh được lưu vĩnh viễn theo mã hồ sơ trên đám mây
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
            aria-label="Đóng"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Cloud Sync Banner */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs">
            <div className="flex items-center gap-2.5 text-blue-900 font-semibold">
              <Cloud className="h-4 w-4 text-blue-600 shrink-0" />
              <span>
                {syncStatus === 'syncing'
                  ? 'Đang đồng bộ danh sách lên đám mây...'
                  : syncStatus === 'offline'
                  ? 'Chế độ ngoại tuyến (đã lưu trên máy)'
                  : `Đã lưu vĩnh viễn (${itemCount.toLocaleString('vi-VN')} tên)`}
              </span>
            </div>
            <span className="font-mono font-bold text-blue-700">{teacherId}</span>
          </div>

          {/* Teacher Display Name */}
          <form onSubmit={handleSaveName} className="space-y-2">
            <label className="block text-xs font-bold text-slate-700">
              Tên giáo viên / Tên lớp hiển thị
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={80}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder="VD: Cô Lan - Lớp 5A"
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!nameDraft.trim() || nameDraft.trim() === displayName}
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-45 transition-colors whitespace-nowrap"
              >
                Lưu tên
              </button>
            </div>
          </form>

          {/* Share / Copy Teacher Code & Sync Link */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div>
              <p className="text-xs font-bold text-slate-800">
                Mã hồ sơ & Đường dẫn mở trên máy khác
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Lưu lại mã hoặc mở đường dẫn này trên máy chiếu lớp học để lấy đúng danh sách của bạn mà không cần đăng nhập.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCopyId}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 transition-colors"
              >
                {copiedId ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Đã sao chép mã: {teacherId}
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-blue-600" />
                    Sao chép mã ({teacherId})
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100 transition-colors"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Đã sao chép đường dẫn!
                  </>
                ) : (
                  <>
                    <Link2 className="h-3.5 w-3.5" />
                    Sao chép liên kết mở nhanh
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Switch or Create Profile */}
          <form onSubmit={handleSwitchProfile} className="space-y-2.5 border-t border-slate-200 pt-4">
            <label className="block text-xs font-bold text-slate-700">
              Mở hoặc tạo mới bằng Mã giáo viên (tùy chọn)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={switchCode}
                onChange={(e) => {
                  setSwitchCode(e.target.value);
                  setSwitchError(null);
                }}
                placeholder="Nhập mã hồ sơ (VD: CoLan_Lop5A)"
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-mono text-slate-900 focus:border-blue-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={switching || !switchCode.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-45 transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${switching ? 'animate-spin' : ''}`} />
                Mở hồ sơ
              </button>
            </div>

            {switchError && (
              <p className="text-xs font-medium text-red-600">{switchError}</p>
            )}

            <div className="pt-1">
              <button
                type="button"
                disabled={switching}
                onClick={handleCreateFreshProfile}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                Tạo một hồ sơ giáo viên mới riêng biệt
              </button>
            </div>
          </form>
        </div>

        <div className="border-t border-slate-200 bg-slate-50 px-6 py-3.5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-bold text-white hover:bg-blue-700 transition-colors"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};

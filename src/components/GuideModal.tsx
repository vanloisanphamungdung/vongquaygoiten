import React from 'react';
import { BookOpen, FileSpreadsheet, PlayCircle, Users, X } from 'lucide-react';

interface GuideModalProps {
  open: boolean;
  onClose: () => void;
}

export const GuideModal: React.FC<GuideModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl border border-slate-200">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 text-blue-600" />
            <h2 id="guide-modal-title" className="text-xl font-bold text-slate-900">
              Hướng dẫn sử dụng nhanh
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
            aria-label="Đóng hướng dẫn"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-sm text-slate-700">
          <div className="rounded-2xl border border-blue-100 bg-blue-50/50 p-4 space-y-2">
            <div className="flex items-center gap-2 font-bold text-blue-900">
              <FileSpreadsheet className="h-4 w-4 text-blue-600" />
              <span>1. Nhập danh sách học sinh</span>
            </div>
            <p className="leading-relaxed">
              Nhấn nút <strong>NHẬP DANH SÁCH</strong> để dán trực tiếp từ clipboard, tải file Word (<strong>.docx</strong> — hỗ trợ cả văn bản từng dòng và bảng biểu) hoặc tải file Excel (<strong>.xlsx, .xls</strong> — cho phép chọn Sheet, cột tên hoặc vùng ô).
            </p>
          </div>

          <div className="rounded-2xl border border-violet-100 bg-violet-50/50 p-4 space-y-2">
            <div className="flex items-center gap-2 font-bold text-violet-900">
              <PlayCircle className="h-4 w-4 text-violet-600" />
              <span>2. Điều khiển vòng quay</span>
            </div>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>QUAY NGAY:</strong> Bắt đầu quay ngẫu nhiên công bằng theo xác suất đồng đều.</li>
              <li><strong>TẠM DỪNG / TIẾP TỤC:</strong> Dừng tạm thời vòng quay bất kỳ lúc nào và tiếp tục quay nốt.</li>
              <li><strong>QUAY LẠI:</strong> Hủy lượt quay đang chạy hoặc quay lại lượt mới ngay lập tức.</li>
              <li><strong>TOÀN MÀN HÌNH:</strong> Phóng to sân khấu vòng quay để trình chiếu rõ nét trên máy chiếu hoặc tivi lớp học.</li>
            </ul>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 space-y-2">
            <div className="flex items-center gap-2 font-bold text-amber-900">
              <Users className="h-4 w-4 text-amber-600" />
              <span>3. Các chế độ gọi tên & chia nhóm</span>
            </div>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Chọn một người / Chọn nhiều người:</strong> Gọi 1 bạn hoặc nhiều bạn không trùng nhau trong cùng 1 lượt.</li>
              <li><strong>Chọn liên tiếp (Không lặp):</strong> Tự động loại học sinh đã gọi ra khỏi vòng quay để các bạn còn lại đều được tham gia.</li>
              <li><strong>Chia nhóm ngẫu nhiên:</strong> Chia lớp theo số nhóm hoặc số thành viên mỗi nhóm và tải kết quả về Excel.</li>
            </ul>
          </div>

          <p className="text-xs text-slate-500">
            Mọi danh sách và lịch sử quay đều được lưu trực tiếp trên trình duyệt của bạn, không gửi ra máy chủ bên ngoài và không bị mất khi tải lại trang.
          </p>
        </div>

        <div className="border-t border-slate-200 bg-slate-50 px-6 py-3.5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-bold text-white hover:bg-blue-700 transition-colors"
          >
            Đã hiểu
          </button>
        </div>
      </div>
    </div>
  );
};

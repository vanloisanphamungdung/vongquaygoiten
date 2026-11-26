import React from 'react';
import { Clock, Download, History, Trash2 } from 'lucide-react';
import { HistoryEntry } from '../types';
import { exportHistoryToExcel } from '../utils/fileParsers';

interface HistoryPanelProps {
  history: HistoryEntry[];
  onDeleteEntry: (id: string) => void;
  onRequestClearAll: () => void;
}

export const HistoryPanel: React.FC<HistoryPanelProps> = ({
  history,
  onDeleteEntry,
  onRequestClearAll,
}) => {
  if (history.length === 0) {
    return (
      <div className="flex h-[300px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center">
        <History className="h-8 w-8 text-slate-300 mb-2" />
        <p className="text-sm font-semibold text-slate-700">Chưa có lịch sử quay</p>
        <p className="mt-1 text-xs text-slate-500">
          Tên học sinh và thời gian mỗi lượt quay sẽ tự động được lưu tại đây.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-700 tabular-nums">
          Tổng số lượt đã quay: {history.length.toLocaleString('vi-VN')}
        </span>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => exportHistoryToExcel(history)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-blue-600" />
            Tải Excel
          </button>
          <button
            type="button"
            onClick={onRequestClearAll}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 transition-colors whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Xóa hết
          </button>
        </div>
      </div>

      <div className="max-h-[360px] overflow-y-auto space-y-2 pr-1">
        {history.map((entry) => (
          <div
            key={entry.id}
            className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 hover:border-blue-200 transition-colors"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-bold text-blue-700 tabular-nums">
                  Lượt #{entry.roundNumber}
                </span>
                <span aria-hidden="true">·</span>
                <span>{entry.modeLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Clock className="h-3 w-3" />
                  {new Date(entry.timestamp).toLocaleTimeString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              </div>
              <p className="text-sm font-bold text-slate-900 break-words">
                {entry.winners.join(', ')}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onDeleteEntry(entry.id)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors shrink-0"
              title="Xóa kết quả này"
              aria-label={`Xóa kết quả lượt ${entry.roundNumber}`}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

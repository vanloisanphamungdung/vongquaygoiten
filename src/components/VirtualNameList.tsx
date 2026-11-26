import React, { useRef, useState } from 'react';
import { Check, CheckCircle2, Edit3, RotateCcw, Trash2, X } from 'lucide-react';
import { NameItem } from '../types';

interface VirtualNameListProps {
  items: NameItem[];
  eliminatedSet: Set<string>;
  searchQuery: string;
  onEditItem: (id: string, newName: string) => void;
  onDeleteItem: (id: string) => void;
  onRestoreItem: (id: string) => void;
}

const ROW_HEIGHT = 46;
const VIEWPORT_HEIGHT = 360;
const OVERSCAN = 6;

export const VirtualNameList: React.FC<VirtualNameListProps> = ({
  items,
  eliminatedSet,
  searchQuery,
  onEditItem,
  onDeleteItem,
  onRestoreItem,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState('');

  const totalHeight = items.length * ROW_HEIGHT;
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(VIEWPORT_HEIGHT / ROW_HEIGHT) + OVERSCAN * 2;
  const endIndex = Math.min(items.length, startIndex + visibleCount);

  const visibleItems = items.slice(startIndex, endIndex);

  const beginEdit = (item: NameItem) => {
    setEditingId(item.id);
    setEditingValue(item.name);
  };

  const commitEdit = () => {
    if (editingId && editingValue.trim()) {
      onEditItem(editingId, editingValue.trim());
    }
    setEditingId(null);
    setEditingValue('');
  };

  if (items.length === 0) {
    return (
      <div className="flex h-[260px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center">
        <p className="text-sm font-semibold text-slate-700">
          {searchQuery.trim()
            ? 'Không tìm thấy tên nào khớp với từ khóa tìm kiếm.'
            : 'Danh sách hiện đang trống.'}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          {searchQuery.trim()
            ? 'Hãy thử xóa bộ lọc tìm kiếm để xem toàn bộ danh sách.'
            : 'Nhập tên mới ở trên hoặc bấm "Nhập danh sách" để tải từ Word, Excel.'}
        </p>
      </div>
    );
  }

  return (
    <div
      ref={scrollRef}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      style={{ height: Math.min(VIEWPORT_HEIGHT, Math.max(140, totalHeight + 8)) }}
      className="relative overflow-y-auto rounded-2xl border border-slate-200 bg-white"
    >
      <div style={{ height: totalHeight, position: 'relative' }}>
        {visibleItems.map((item, offsetIdx) => {
          const actualIndex = startIndex + offsetIdx;
          const isEliminated = eliminatedSet.has(item.id);
          const isEditing = editingId === item.id;

          return (
            <div
              key={item.id}
              style={{
                position: 'absolute',
                top: actualIndex * ROW_HEIGHT,
                left: 0,
                right: 0,
                height: ROW_HEIGHT,
              }}
              className={`flex items-center justify-between gap-2 border-b border-slate-100 px-3 transition-colors ${
                isEliminated ? 'bg-slate-50/90' : 'hover:bg-blue-50/40'
              }`}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="w-8 shrink-0 text-right font-mono text-xs text-slate-400 tabular-nums">
                  {actualIndex + 1}
                </span>

                {isEditing ? (
                  <input
                    type="text"
                    autoFocus
                    value={editingValue}
                    onChange={(e) => setEditingValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitEdit();
                      if (e.key === 'Escape') setEditingId(null);
                    }}
                    className="w-full rounded-lg border border-blue-400 bg-white px-2.5 py-1 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                ) : (
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span
                      className={`truncate text-sm font-medium ${
                        isEliminated ? 'line-through text-slate-400' : 'text-slate-800'
                      }`}
                      title={item.name}
                    >
                      {item.name}
                    </span>
                    {isEliminated && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 shrink-0">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Đã gọi
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {isEditing ? (
                  <>
                    <button
                      type="button"
                      onClick={commitEdit}
                      className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50 transition-colors"
                      title="Lưu thay đổi"
                      aria-label="Lưu thay đổi"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 transition-colors"
                      title="Hủy"
                      aria-label="Hủy chỉnh sửa"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </>
                ) : (
                  <>
                    {isEliminated && (
                      <button
                        type="button"
                        onClick={() => onRestoreItem(item.id)}
                        className="rounded-lg p-1.5 text-blue-600 hover:bg-blue-50 transition-colors"
                        title="Đưa lại vào vòng quay"
                        aria-label={`Đưa ${item.name} lại vào vòng quay`}
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => beginEdit(item)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600 transition-colors"
                      title="Chỉnh sửa tên"
                      aria-label={`Chỉnh sửa ${item.name}`}
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteItem(item.id)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 transition-colors"
                      title="Xóa tên này"
                      aria-label={`Xóa ${item.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

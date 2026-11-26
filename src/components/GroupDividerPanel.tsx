import React from 'react';
import { Download, Shuffle, Users } from 'lucide-react';
import { GroupResult } from '../types';
import { exportGroupsToExcel } from '../utils/fileParsers';

interface GroupDividerPanelProps {
  activeCount: number;
  groupMode: 'by-group-count' | 'by-member-count';
  groupValue: number;
  groups: GroupResult[];
  onChangeGroupMode: (mode: 'by-group-count' | 'by-member-count') => void;
  onChangeGroupValue: (value: number) => void;
  onDivideGroups: () => void;
}

export const GroupDividerPanel: React.FC<GroupDividerPanelProps> = ({
  activeCount,
  groupMode,
  groupValue,
  groups,
  onChangeGroupMode,
  onChangeGroupValue,
  onDivideGroups,
}) => {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onChangeGroupMode('by-group-count')}
            className={`rounded-xl px-3 py-2 text-xs font-semibold border transition-colors ${
              groupMode === 'by-group-count'
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            Theo số nhóm
          </button>
          <button
            type="button"
            onClick={() => onChangeGroupMode('by-member-count')}
            className={`rounded-xl px-3 py-2 text-xs font-semibold border transition-colors ${
              groupMode === 'by-member-count'
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            Theo số người / nhóm
          </button>
        </div>

        <div className="flex items-center gap-3">
          <label className="text-xs font-semibold text-slate-700 shrink-0">
            {groupMode === 'by-group-count' ? 'Số lượng nhóm:' : 'Thành viên mỗi nhóm:'}
          </label>
          <input
            type="number"
            min={1}
            max={Math.max(1, activeCount || 100)}
            value={groupValue}
            onChange={(e) => onChangeGroupValue(Math.max(1, Number(e.target.value) || 1))}
            className="w-24 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none"
          />
          <button
            type="button"
            disabled={activeCount === 0}
            onClick={onDivideGroups}
            className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:from-blue-700 hover:to-violet-700 disabled:opacity-45 disabled:cursor-not-allowed transition-all whitespace-nowrap"
          >
            <Shuffle className="h-3.5 w-3.5" />
            Chia nhóm ngay
          </button>
        </div>
      </div>

      {groups.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 tabular-nums">
              Kết quả chia {groups.length} nhóm
            </span>
            <button
              type="button"
              onClick={() => exportGroupsToExcel(groups)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <Download className="h-3.5 w-3.5 text-blue-600" />
              Xuất Excel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[300px] overflow-y-auto pr-1">
            {groups.map((group) => (
              <div
                key={group.groupIndex}
                className="rounded-xl border border-slate-200 bg-white p-3"
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700">
                    <Users className="h-3.5 w-3.5" />
                    {group.groupName}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                    {group.members.length} thành viên
                  </span>
                </div>
                <ul className="space-y-1">
                  {group.members.map((member, mIdx) => (
                    <li key={member.id} className="text-xs text-slate-700 flex items-center gap-1.5">
                      <span className="font-mono text-slate-400 w-5 text-right tabular-nums">
                        {mIdx + 1}.
                      </span>
                      <span className="truncate font-medium">{member.name}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

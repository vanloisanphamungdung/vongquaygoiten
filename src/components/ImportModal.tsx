import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  FileSpreadsheet,
  FileText,
  Upload,
  X,
} from 'lucide-react';
import {
  ExcelWorkbookInspection,
  extractNamesFromExcel,
  getExcelSheetColumns,
  inspectExcelFile,
  parseDirectTextNames,
  parseWordDocument,
} from '../utils/fileParsers';

interface ImportModalProps {
  open: boolean;
  existingCount: number;
  onClose: () => void;
  onImportConfirm: (names: string[], mode: 'replace' | 'append', sourceLabel: string) => void;
}

type ImportTab = 'direct' | 'word' | 'excel';

export const ImportModal: React.FC<ImportModalProps> = ({
  open,
  existingCount,
  onClose,
  onImportConfirm,
}) => {
  const [activeTab, setActiveTab] = useState<ImportTab>('direct');
  const [importMode, setImportMode] = useState<'replace' | 'append'>(
    existingCount > 0 ? 'append' : 'replace'
  );
  const [removeDuplicates, setRemoveDuplicates] = useState(false);

  // Direct text tab
  const [directText, setDirectText] = useState('');

  // Word tab
  const [wordLoading, setWordLoading] = useState(false);
  const [wordError, setWordError] = useState<string | null>(null);
  const [wordFileName, setWordFileName] = useState<string | null>(null);
  const [wordRawNames, setWordRawNames] = useState<string[]>([]);

  // Excel tab
  const [excelLoading, setExcelLoading] = useState(false);
  const [excelError, setExcelError] = useState<string | null>(null);
  const [excelInspection, setExcelInspection] = useState<ExcelWorkbookInspection | null>(null);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [excelScope, setExcelScope] = useState<'column' | 'range'>('column');
  const [selectedColIndex, setSelectedColIndex] = useState<number>(0);
  const [skipHeader, setSkipHeader] = useState<boolean>(true);
  const [rangeStr, setRangeStr] = useState<string>('A2:A100');

  // Direct text parsed preview
  const directPreviewNames = useMemo(
    () => parseDirectTextNames(directText, removeDuplicates),
    [directText, removeDuplicates]
  );

  // Word parsed preview (respects removeDuplicates toggle)
  const wordPreviewNames = useMemo(() => {
    if (!removeDuplicates) return wordRawNames;
    const seen = new Set<string>();
    const res: string[] = [];
    for (const n of wordRawNames) {
      const k = n.toLocaleLowerCase('vi');
      if (!seen.has(k)) {
        seen.add(k);
        res.push(n);
      }
    }
    return res;
  }, [wordRawNames, removeDuplicates]);

  // Excel sheet columns
  const sheetInfo = useMemo(() => {
    if (!excelInspection || !selectedSheet) {
      return { columns: [], rowCount: 0, matrix: [] };
    }
    return getExcelSheetColumns(excelInspection.workbook, selectedSheet);
  }, [excelInspection, selectedSheet]);

  // Excel extracted preview
  const excelPreview = useMemo(() => {
    if (!excelInspection || !selectedSheet) {
      return { names: [] as string[], error: null as string | null };
    }
    try {
      const names = extractNamesFromExcel(excelInspection.workbook, selectedSheet, {
        mode: excelScope,
        colIndex: selectedColIndex,
        skipHeader,
        rangeStr,
        removeDuplicates,
      });
      return { names, error: null };
    } catch (err) {
      return {
        names: [],
        error: err instanceof Error ? err.message : 'Lỗi trích xuất dữ liệu Excel.',
      };
    }
  }, [
    excelInspection,
    selectedSheet,
    excelScope,
    selectedColIndex,
    skipHeader,
    rangeStr,
    removeDuplicates,
  ]);

  if (!open) return null;

  const handleWordFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setWordLoading(true);
    setWordError(null);
    setWordFileName(file.name);
    setWordRawNames([]);

    try {
      const names = await parseWordDocument(file);
      setWordRawNames(names);
    } catch (err) {
      setWordError(
        err instanceof Error ? err.message : 'Không thể đọc file Word. Vui lòng thử lại.'
      );
    } finally {
      setWordLoading(false);
    }
  };

  const handleExcelFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setExcelLoading(true);
    setExcelError(null);
    setExcelInspection(null);

    try {
      const inspection = await inspectExcelFile(file);
      setExcelInspection(inspection);
      const firstSheet = inspection.sheetNames[0];
      setSelectedSheet(firstSheet);

      // Auto-pick best non-STT column (e.g., if column A is numeric STT, pick column B)
      const { columns } = getExcelSheetColumns(inspection.workbook, firstSheet);
      if (columns.length > 0) {
        const likelyNameCol = columns.find(
          (col) =>
            col.headerPreview.toLowerCase().includes('tên') ||
            col.headerPreview.toLowerCase().includes('học sinh') ||
            col.headerPreview.toLowerCase().includes('name')
        );
        if (likelyNameCol) {
          setSelectedColIndex(likelyNameCol.colIndex);
        } else if (
          columns.length >= 2 &&
          columns[0].sampleValues.slice(1).every((v) => /^\d+$/.test(v))
        ) {
          setSelectedColIndex(columns[1].colIndex);
        } else {
          setSelectedColIndex(columns[0].colIndex);
        }
      }
    } catch (err) {
      setExcelError(
        err instanceof Error ? err.message : 'Không thể đọc file Excel. Vui lòng kiểm tra lại.'
      );
    } finally {
      setExcelLoading(false);
    }
  };

  const currentPreviewNames =
    activeTab === 'direct'
      ? directPreviewNames
      : activeTab === 'word'
      ? wordPreviewNames
      : excelPreview.names;

  const canConfirm =
    currentPreviewNames.length > 0 &&
    !(activeTab === 'excel' && excelPreview.error);

  const handleConfirm = () => {
    if (!canConfirm) return;
    const sourceLabel =
      activeTab === 'direct'
        ? 'nhập trực tiếp'
        : activeTab === 'word'
        ? `file Word (${wordFileName || 'docx'})`
        : `file Excel (${excelInspection?.fileName || 'xlsx'})`;
    onImportConfirm(currentPreviewNames, importMode, sourceLabel);
    setDirectText('');
    setWordRawNames([]);
    setWordFileName(null);
    setExcelInspection(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-6 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl border border-slate-200">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="import-modal-title" className="text-xl font-bold text-slate-900">
              Nhập danh sách vào vòng quay
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Hỗ trợ nhập trực tiếp, file Word (.docx) hoặc file Excel (.xlsx, .xls) không giới hạn số lượng
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
            aria-label="Đóng cửa sổ nhập danh sách"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Method Tabs */}
        <div className="border-b border-slate-200 bg-slate-50/70 px-6 py-3">
          <div className="inline-flex rounded-xl bg-slate-200/75 p-1 gap-1 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveTab('direct')}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'direct'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ClipboardPaste className="h-4 w-4" />
              Nhập trực tiếp
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('word')}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'word'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="h-4 w-4" />
              File Word (.docx)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('excel')}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'excel'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="h-4 w-4" />
              File Excel (.xlsx, .xls)
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Tab 1: Direct Input */}
          {activeTab === 'direct' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="space-y-2">
                <label
                  htmlFor="direct-names-textarea"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Nhập hoặc dán danh sách (mỗi dòng một tên)
                </label>
                <textarea
                  id="direct-names-textarea"
                  rows={12}
                  value={directText}
                  onChange={(e) => setDirectText(e.target.value)}
                  placeholder="Dán danh sách học sinh từ Word, Excel hoặc gõ từng dòng tại đây..."
                  className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 resize-y"
                />
                <p className="text-xs text-slate-500">
                  Các dòng trống sẽ tự động được loại bỏ. Hỗ trợ dán hàng nghìn dòng cùng lúc.
                </p>
              </div>

              <PreviewBox names={directPreviewNames} title="Xem trước danh sách hợp lệ" />
            </div>
          )}

          {/* Tab 2: Word Import */}
          {activeTab === 'word' && (
            <div className="space-y-5">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-blue-300 bg-blue-50/50 px-6 py-8 text-center hover:bg-blue-50 transition-colors">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm mb-3">
                  <Upload className="h-6 w-6" />
                </div>
                <span className="text-sm font-bold text-slate-900">
                  {wordLoading
                    ? 'Đang xử lý file Word...'
                    : wordFileName
                    ? `Đã chọn: ${wordFileName}`
                    : 'Nhấn để chọn file Word (.docx)'}
                </span>
                <span className="mt-1 text-xs text-slate-500">
                  Tự động nhận diện danh sách theo dòng hoặc trong bảng biểu Word, giữ nguyên dấu tiếng Việt
                </span>
                <input
                  type="file"
                  accept=".docx,.doc"
                  onChange={handleWordFileChange}
                  className="sr-only"
                />
              </label>

              {wordError && (
                <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                  <AlertCircle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
                  <span>{wordError}</span>
                </div>
              )}

              {wordRawNames.length > 0 && (
                <PreviewBox
                  names={wordPreviewNames}
                  title={`Xem trước từ file Word (${wordPreviewNames.length.toLocaleString('vi-VN')} tên)`}
                />
              )}
            </div>
          )}

          {/* Tab 3: Excel Import */}
          {activeTab === 'excel' && (
            <div className="space-y-5">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-violet-300 bg-violet-50/40 px-6 py-7 text-center hover:bg-violet-50 transition-colors">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-600 text-white shadow-sm mb-3">
                  <FileSpreadsheet className="h-6 w-6" />
                </div>
                <span className="text-sm font-bold text-slate-900">
                  {excelLoading
                    ? 'Đang đọc file Excel...'
                    : excelInspection
                    ? `Đã tải: ${excelInspection.fileName}`
                    : 'Nhấn để chọn file Excel (.xlsx, .xls, .csv)'}
                </span>
                <span className="mt-1 text-xs text-slate-500">
                  Hỗ trợ chọn Sheet, chọn cột hoặc vùng dữ liệu, tự động bỏ qua ô trống
                </span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleExcelFileChange}
                  className="sr-only"
                />
              </label>

              {excelError && (
                <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                  <AlertCircle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
                  <span>{excelError}</span>
                </div>
              )}

              {excelInspection && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                    {/* Sheet selection */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        1. Chọn trang tính (Sheet)
                      </label>
                      <select
                        value={selectedSheet}
                        onChange={(e) => {
                          setSelectedSheet(e.target.value);
                          setSelectedColIndex(0);
                        }}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-500 focus:outline-none"
                      >
                        {excelInspection.sheetNames.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Scope selection */}
                    <div>
                      <span className="block text-xs font-bold text-slate-700 mb-1.5">
                        2. Cách lấy dữ liệu
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setExcelScope('column')}
                          className={`rounded-xl px-3 py-2 text-xs font-semibold border transition-colors ${
                            excelScope === 'column'
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          Theo cột
                        </button>
                        <button
                          type="button"
                          onClick={() => setExcelScope('range')}
                          className={`rounded-xl px-3 py-2 text-xs font-semibold border transition-colors ${
                            excelScope === 'range'
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          Theo vùng ô (Range)
                        </button>
                      </div>
                    </div>

                    {excelScope === 'column' ? (
                      <div className="space-y-3">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1.5">
                            3. Chọn cột chứa tên
                          </label>
                          {sheetInfo.columns.length === 0 ? (
                            <p className="text-xs text-red-600">Sheet này không có dữ liệu.</p>
                          ) : (
                            <select
                              value={selectedColIndex}
                              onChange={(e) => setSelectedColIndex(Number(e.target.value))}
                              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                            >
                              {sheetInfo.columns.map((col) => (
                                <option key={col.colIndex} value={col.colIndex}>
                                  Cột {col.colLetter}: {col.headerPreview} ({col.nonEmptyCount} ô)
                                </option>
                              ))}
                            </select>
                          )}
                        </div>

                        <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={skipHeader}
                            onChange={(e) => setSkipHeader(e.target.checked)}
                            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                          <span>Bỏ qua dòng tiêu đề đầu tiên</span>
                        </label>
                      </div>
                    ) : (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                          3. Nhập vùng dữ liệu (VD: A2:A50 hoặc B2:C30)
                        </label>
                        <input
                          type="text"
                          value={rangeStr}
                          onChange={(e) => setRangeStr(e.target.value)}
                          placeholder="VD: A2:A45"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-mono text-slate-900 focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                    )}

                    {excelPreview.error && (
                      <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>{excelPreview.error}</span>
                      </div>
                    )}
                  </div>

                  <PreviewBox
                    names={excelPreview.names}
                    title={`Xem trước (${excelPreview.names.length.toLocaleString('vi-VN')} tên)`}
                  />
                </div>
              )}
            </div>
          )}

          {/* Shared Options Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="radio"
                  name="import-mode"
                  checked={importMode === 'replace'}
                  onChange={() => setImportMode('replace')}
                  className="h-4 w-4 text-blue-600"
                />
                <span className="font-medium">Thay thế danh sách cũ</span>
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="radio"
                  name="import-mode"
                  checked={importMode === 'append'}
                  onChange={() => setImportMode('append')}
                  className="h-4 w-4 text-blue-600"
                />
                <span className="font-medium">Thêm vào danh sách hiện tại</span>
              </label>
            </div>

            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={removeDuplicates}
                onChange={(e) => setRemoveDuplicates(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <span>Tự động lọc tên trùng nhau</span>
            </label>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-6 py-4">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-600 tabular-nums">
            <CheckCircle2
              className={`h-4 w-4 ${
                currentPreviewNames.length > 0 ? 'text-emerald-600' : 'text-slate-400'
              }`}
            />
            <span>
              Sẵn sàng nhập{' '}
              <strong className="text-slate-900">
                {currentPreviewNames.length.toLocaleString('vi-VN')}
              </strong>{' '}
              tên
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-200 transition-colors whitespace-nowrap"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={!canConfirm}
              onClick={handleConfirm}
              className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              Xác nhận đưa vào vòng quay
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const PreviewBox: React.FC<{ names: string[]; title: string }> = ({ names, title }) => {
  const displaySlice = names.slice(0, 200);
  return (
    <div className="flex flex-col rounded-2xl border border-slate-200 bg-slate-50/70 overflow-hidden h-[290px]">
      <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2.5">
        <span className="text-xs font-bold text-slate-700">{title}</span>
        <span className="text-xs font-semibold text-blue-700 tabular-nums">
          {names.length.toLocaleString('vi-VN')} mục
        </span>
      </div>
      {names.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-4 text-center text-xs text-slate-400">
          Chưa có dữ liệu xem trước
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {displaySlice.map((name, idx) => (
            <div
              key={`${name}-${idx}`}
              className="flex items-center gap-2.5 rounded-lg bg-white px-3 py-1.5 text-xs border border-slate-100"
            >
              <span className="w-7 text-right font-mono text-slate-400 tabular-nums shrink-0">
                {idx + 1}.
              </span>
              <span className="font-medium text-slate-800 truncate">{name}</span>
            </div>
          ))}
          {names.length > displaySlice.length && (
            <p className="py-2 text-center text-xs font-medium text-slate-500">
              ... và {(names.length - displaySlice.length).toLocaleString('vi-VN')} tên khác sẽ được nhập đầy đủ
            </p>
          )}
        </div>
      )}
    </div>
  );
};

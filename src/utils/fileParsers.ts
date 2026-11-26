import * as mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { GroupResult, HistoryEntry, NameItem } from '../types';

export interface ExcelWorkbookInspection {
  workbook: XLSX.WorkBook;
  sheetNames: string[];
  fileName: string;
}

export interface ExcelColumnInfo {
  colIndex: number;
  colLetter: string;
  headerPreview: string;
  sampleValues: string[];
  nonEmptyCount: number;
}

/**
 * Parse multiline text into clean trimmed names.
 */
export function parseDirectTextNames(rawText: string, removeDuplicates: boolean): string[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 0);

  if (!removeDuplicates) return lines;

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const name of lines) {
    const key = name.toLocaleLowerCase('vi');
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(name);
    }
  }
  return unique;
}

/**
 * Parse .docx Word file preserving Vietnamese diacritics, supporting paragraphs, lists, and tables.
 */
export async function parseWordDocument(file: File): Promise<string[]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.doc') && !lower.endsWith('.docx')) {
    throw new Error(
      'Định dạng .doc cũ chưa được hỗ trợ trực tiếp. Vui lòng lưu lại file dưới dạng .docx (Word 2007 trở lên) rồi tải lại.'
    );
  }
  if (!lower.endsWith('.docx')) {
    throw new Error('File không đúng định dạng Word (.docx). Vui lòng chọn file có đuôi .docx.');
  }
  if (file.size === 0) {
    throw new Error('File Word trống, không có dữ liệu.');
  }

  let arrayBuffer: ArrayBuffer;
  try {
    arrayBuffer = await file.arrayBuffer();
  } catch {
    throw new Error('Không thể đọc dữ liệu từ file Word này.');
  }

  try {
    const htmlResult = await mammoth.convertToHtml({ arrayBuffer });
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlResult.value, 'text/html');

    const extracted: string[] = [];
    const tables = doc.querySelectorAll('table');

    // Collect elements outside tables + handle tables row/cell cleanly
    const walkNodes = (root: Element) => {
      for (const child of Array.from(root.children)) {
        const tag = child.tagName.toLowerCase();
        if (tag === 'table') {
          const rows = child.querySelectorAll('tr');
          rows.forEach((tr) => {
            const cells = Array.from(tr.querySelectorAll('td, th'))
              .map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim())
              .filter((txt) => txt.length > 0);

            if (cells.length === 1) {
              extracted.push(cells[0]);
            } else if (cells.length > 1) {
              // If table has STT column + Name column (e.g., "1 | Nguyễn Văn A | 5A"),
              // pick cells that look like names or split each cell if multi-column list.
              // Smart heuristic: if first cell is purely numeric (STT), skip STT & pick the primary name cell
              // or if all cells are names, extract non-numeric cells.
              const firstIsIndex = /^\d+[.)]?$/.test(cells[0]);
              if (firstIsIndex && cells.length >= 2) {
                // Take the second column (usually full name) unless user wants all;
                // Actually check if cells[1] looks like a name
                extracted.push(cells[1]);
              } else {
                for (const cellText of cells) {
                  if (!/^\d+[.)]?$/.test(cellText)) {
                    extracted.push(cellText);
                  }
                }
              }
            }
          });
        } else if (tag === 'ul' || tag === 'ol') {
          child.querySelectorAll('li').forEach((li) => {
            const txt = (li.textContent || '').replace(/\s+/g, ' ').trim();
            if (txt) extracted.push(txt);
          });
        } else if (tag === 'p' || tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
          // Respect soft line breaks (<br>) inside a paragraph
          const htmlWithBreaks = child.innerHTML.replace(/<br\s*\/?>/gi, '\n');
          const temp = doc.createElement('div');
          temp.innerHTML = htmlWithBreaks;
          const lines = (temp.textContent || '')
            .split(/\r?\n/)
            .map((s) => s.replace(/\s+/g, ' ').trim())
            .filter(Boolean);
          extracted.push(...lines);
        } else {
          walkNodes(child);
        }
      }
    };

    if (tables.length > 0 || doc.body.children.length > 0) {
      walkNodes(doc.body);
    }

    // Fallback to raw text if DOM walk yielded nothing
    if (extracted.length === 0) {
      const rawRes = await mammoth.extractRawText({ arrayBuffer });
      const rawLines = rawRes.value
        .split(/\r?\n/)
        .map((l) => l.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      extracted.push(...rawLines);
    }

    if (extracted.length === 0) {
      throw new Error('Không tìm thấy tên hoặc văn bản hợp lệ bên trong file Word.');
    }

    return extracted;
  } catch (err) {
    if (err instanceof Error && err.message.includes('file Word')) {
      throw err;
    }
    throw new Error(
      'File Word bị lỗi hoặc không đúng chuẩn .docx. Vui lòng kiểm tra lại file của bạn.'
    );
  }
}

/**
 * Inspect an Excel file (.xlsx, .xls, .csv) and return workbook + sheets.
 */
export async function inspectExcelFile(file: File): Promise<ExcelWorkbookInspection> {
  const lower = file.name.toLowerCase();
  if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls') && !lower.endsWith('.csv')) {
    throw new Error('File không đúng định dạng Excel (.xlsx, .xls, .csv).');
  }
  if (file.size === 0) {
    throw new Error('File Excel trống, không có dữ liệu.');
  }

  try {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array', codepage: 65001 });
    if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
      throw new Error('File Excel không chứa trang tính (Sheet) nào.');
    }
    return {
      workbook,
      sheetNames: workbook.SheetNames,
      fileName: file.name,
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes('Sheet')) throw err;
    throw new Error('Không thể đọc file Excel. File có thể bị hỏng hoặc được bảo vệ mật khẩu.');
  }
}

export function getExcelSheetColumns(
  workbook: XLSX.WorkBook,
  sheetName: string
): { columns: ExcelColumnInfo[]; rowCount: number; matrix: string[][] } {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) {
    return { columns: [], rowCount: 0, matrix: [] };
  }

  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  const matrix: string[][] = rawRows.map((row) =>
    Array.isArray(row)
      ? row.map((cell) => String(cell ?? '').replace(/\s+/g, ' ').trim())
      : []
  );

  let maxCols = 0;
  for (const row of matrix) {
    if (row.length > maxCols) maxCols = row.length;
  }

  const columns: ExcelColumnInfo[] = [];
  for (let c = 0; c < maxCols; c++) {
    const colLetter = XLSX.utils.encode_col(c);
    const nonEmpty: string[] = [];
    for (let r = 0; r < matrix.length; r++) {
      const val = matrix[r][c];
      if (val && val.length > 0) {
        nonEmpty.push(val);
      }
    }
    if (nonEmpty.length > 0) {
      columns.push({
        colIndex: c,
        colLetter,
        headerPreview: matrix[0]?.[c] || `Cột ${colLetter}`,
        sampleValues: nonEmpty.slice(0, 4),
        nonEmptyCount: nonEmpty.length,
      });
    }
  }

  return { columns, rowCount: matrix.length, matrix };
}

export function extractNamesFromExcel(
  workbook: XLSX.WorkBook,
  sheetName: string,
  options: {
    mode: 'column' | 'range';
    colIndex: number;
    skipHeader: boolean;
    rangeStr: string;
    removeDuplicates: boolean;
  }
): string[] {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) {
    throw new Error('Không tìm thấy Sheet đã chọn.');
  }

  const extracted: string[] = [];

  if (options.mode === 'range') {
    const cleanRange = options.rangeStr.trim().toUpperCase();
    if (!cleanRange) {
      throw new Error('Vui lòng nhập vùng dữ liệu hợp lệ (ví dụ: A2:A50).');
    }
    let decoded: XLSX.Range;
    try {
      decoded = XLSX.utils.decode_range(cleanRange);
    } catch {
      throw new Error('Vùng dữ liệu không hợp lệ. Ví dụ đúng: A2:A50 hoặc B1:C40.');
    }

    if (decoded.s.r > decoded.e.r || decoded.s.c > decoded.e.c) {
      throw new Error('Phạm vi vùng dữ liệu không hợp lệ.');
    }

    for (let r = decoded.s.r; r <= decoded.e.r; r++) {
      for (let c = decoded.s.c; c <= decoded.e.c; c++) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const cell = sheet[addr];
        if (cell && cell.v !== undefined && cell.v !== null) {
          const text = String(cell.v).replace(/\s+/g, ' ').trim();
          if (text.length > 0) {
            extracted.push(text);
          }
        }
      }
    }
  } else {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });
    const startRow = options.skipHeader ? 1 : 0;
    for (let r = startRow; r < rows.length; r++) {
      const row = rows[r];
      if (!Array.isArray(row)) continue;
      const val = String(row[options.colIndex] ?? '').replace(/\s+/g, ' ').trim();
      if (val.length > 0) {
        extracted.push(val);
      }
    }
  }

  if (!options.removeDuplicates) return extracted;

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const name of extracted) {
    const key = name.toLocaleLowerCase('vi');
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(name);
    }
  }
  return unique;
}

/**
 * Export current list to Excel (.xlsx).
 */
export function exportListToExcel(items: NameItem[]): void {
  const rows = items.map((item, index) => ({
    STT: index + 1,
    'Họ và tên / Đối tượng': item.name,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 8 }, { wch: 40 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Danh sách');
  XLSX.writeFile(wb, `Danh_sach_vong_quay_${formatDateTag()}.xlsx`);
}

/**
 * Export spin history to Excel (.xlsx).
 */
export function exportHistoryToExcel(history: HistoryEntry[]): void {
  const rows = history.map((entry) => ({
    'Lượt quay': entry.roundNumber,
    'Kết quả được chọn': entry.winners.join(', '),
    'Chế độ': entry.modeLabel,
    'Thời gian': new Date(entry.timestamp).toLocaleString('vi-VN'),
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 12 }, { wch: 36 }, { wch: 24 }, { wch: 24 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Lịch sử quay');
  XLSX.writeFile(wb, `Lich_su_vong_quay_${formatDateTag()}.xlsx`);
}

/**
 * Export divided groups to Excel (.xlsx).
 */
export function exportGroupsToExcel(groups: GroupResult[]): void {
  const rows: Record<string, string | number>[] = [];
  groups.forEach((group) => {
    group.members.forEach((member, idx) => {
      rows.push({
        Nhóm: group.groupName,
        'STT trong nhóm': idx + 1,
        'Thành viên': member.name,
      });
    });
  });
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 16 }, { wch: 16 }, { wch: 36 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Chia nhóm');
  XLSX.writeFile(wb, `Ket_qua_chia_nhom_${formatDateTag()}.xlsx`);
}

function formatDateTag(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(
    d.getMinutes()
  )}`;
}

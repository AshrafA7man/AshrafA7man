import * as XLSX from 'xlsx';

type Cell = string | number | null | undefined;

/**
 * تصدير جدول لملف Excel (.xlsx) بالعربي ومن اليمين للشمال.
 * نفس توقيع الدالة القديمة: أول صف هو العناوين وبعده الصفوف.
 */
export function downloadExcel(filename: string, headers: string[], rows: Cell[][]) {
  // الصفوف نفسها بتحمل عناوينها؛ لو العناوين الممرّرة كلها فاضية ما نضيفش صف فاضي فوق
  const hasHeader = headers.some((h) => String(h ?? '').trim() !== '');
  const aoa: Cell[][] = hasHeader ? [headers, ...rows] : rows;
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  // اتجاه الورقة من اليمين للشمال
  ws['!views'] = [{ RTL: true }];
  // عرض أعمدة تقريبي حسب أطول محتوى
  const colCount = aoa.reduce((m, r) => Math.max(m, r.length), 0);
  ws['!cols'] = Array.from({ length: colCount }, (_, c) => {
    const w = aoa.reduce((m, r) => {
      const v = r[c];
      const len = v === null || v === undefined ? 0 : String(v).length;
      return Math.max(m, len);
    }, 8);
    return { wch: Math.min(w + 2, 50) };
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'التقرير');
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

/** متوافقة مع القديم: دلوقتي بتصدّر Excel حقيقي بدل CSV */
export const downloadCsv = downloadExcel;

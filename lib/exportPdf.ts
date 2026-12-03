import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export type PdfExportOptions = {
  unitDisplayName: string;
  lineLabel: string;
  paramLabel: string;
  paramTag: string;
  unit: string;
  setpointText: string;
  presetLabel: string;
  rangeFromText?: string;
  rangeToText?: string;
  rows: { ts: string; value: number }[];
  boundMin: number | null;
  boundMax: number | null;
  exportTime?: Date;
};

export type AlarmPdfRow = {
  tag: string;
  description: string | null;
  severity: 'critical' | 'alarm';
  triggeredAt: string;
  clearedAt: string | null;
};

export type AlarmPdfExportOptions = {
  lineLabel: string;
  machine: string;
  statusLabel: string;
  rangeLabel: string;
  severityLabel: string;
  rows: AlarmPdfRow[];
  exportTime?: Date;
};

const MARGIN = 14;
const FOOTER_SPACE = 17;

function formatReportTime(date: Date, includeSeconds = true): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(includeSeconds ? { second: '2-digit' } : {}),
    hourCycle: 'h23',
  }).format(date);
}

function formatReportDateTime(date: Date): string {
  return `${formatReportTime(date)} WIB`;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('id-ID', { maximumSignificantDigits: 15 }).format(value);
}

function cleanFilename(value: string): string {
  return value.trim().replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'laporan';
}

function filenameTimestamp(date: Date): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date).replace(/\D/g, '');
}

function createReportDocument(title: string, metadata: [string, string][]) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setDisplayMode('fullwidth', 'continuous');
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - MARGIN * 2;

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text('SATORIA MIXING MONITOR', MARGIN, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('SISTEM MONITORING OPERASIONAL MESIN MIXING', MARGIN, 19);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(title, MARGIN, 28, { maxWidth: contentWidth });
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.35);
  doc.line(MARGIN, 32, pageWidth - MARGIN, 32);

  const gap = 8;
  const cellWidth = (contentWidth - gap) / 2;
  const labelWidth = 28;
  const valueWidth = cellWidth - labelWidth - 8;
  const rows = Array.from({ length: Math.ceil(metadata.length / 2) }, (_, index) => {
    const cells = metadata.slice(index * 2, index * 2 + 2).map(([label, value]) => ({
      label,
      lines: doc.splitTextToSize(value, valueWidth) as string[],
    }));
    return {
      cells,
      height: Math.max(13, ...cells.map((cell) => 7 + cell.lines.length * 3.7)),
    };
  });
  const boxY = 35;
  const boxHeight = rows.reduce((height, row) => height + row.height, 4);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(MARGIN, boxY, contentWidth, boxHeight, 2, 2, 'FD');

  let rowY = boxY + 2;
  for (const row of rows) {
    row.cells.forEach((cell, cellIndex) => {
      const cellX = MARGIN + 4 + cellIndex * (cellWidth + gap);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(71, 85, 105);
      doc.text(cell.label, cellX, rowY + 4);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(cell.lines, cellX + labelWidth, rowY + 4);
    });
    rowY += row.height;
  }

  doc.setProperties({ title, subject: 'Laporan operasional Satoria Mixing Monitor' });
  return { doc, tableStartY: boxY + boxHeight + 5 };
}

function addReportFooter(doc: jsPDF, title: string, exportTime: Date): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(MARGIN, pageHeight - 12, pageWidth - MARGIN, pageHeight - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(title, MARGIN, pageHeight - 7);
    const dateText = `Dicetak ${formatReportDateTime(exportTime)}`;
    doc.text(dateText, pageWidth - MARGIN, pageHeight - 7, { align: 'right' });
    const pageText = `${page} / ${totalPages}`;
    doc.setFont('helvetica', 'bold');
    doc.text(pageText, pageWidth / 2, pageHeight - 7, { align: 'center' });
  }
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function generateHistoryPdfBlob(options: PdfExportOptions): { blob: Blob; filename: string } {
  const exportTime = options.exportTime ?? new Date();
  const { doc, tableStartY } = createReportDocument('LAPORAN RIWAYAT DATA OPERASIONAL', [
    ['Mesin / Unit', `${options.unitDisplayName} (${options.lineLabel})`],
    ['Periode', options.presetLabel],
    ['Parameter', `${options.paramLabel} (${options.paramTag})`],
    ['Diekspor', formatReportDateTime(exportTime)],
    ['Target SP', options.setpointText],
    ['Total Data', `${options.rows.length} catatan telemetri`],
  ]);

  const body = options.rows.map((row, index) => {
    const outOfBounds =
      (options.boundMin !== null && row.value < options.boundMin) ||
      (options.boundMax !== null && row.value > options.boundMax);
    const status = options.boundMin === null && options.boundMax === null
      ? 'RAW'
      : outOfBounds
        ? 'DI LUAR BATAS'
        : 'NORMAL';
    return [
      String(index + 1),
      formatReportTime(new Date(row.ts)),
      options.unitDisplayName,
      options.paramLabel,
      formatNumber(row.value),
      options.unit,
      status,
    ];
  });

  autoTable(doc, {
    startY: tableStartY,
    margin: { left: MARGIN, right: MARGIN, bottom: FOOTER_SPACE },
    head: [['NO', 'WAKTU (WIB)', 'MESIN', 'PARAMETER', 'NILAI', 'SATUAN', 'STATUS']],
    showHead: 'everyPage',
    body: body.length > 0
      ? body
      : [[{
          content: 'Tidak ada data telemetri pada rentang waktu yang dipilih.',
          colSpan: 7,
          styles: { halign: 'center', fontStyle: 'italic', textColor: [100, 116, 139] },
        }]],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'center',
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { minCellWidth: 8, halign: 'center' },
      1: { minCellWidth: 24, halign: 'center' },
      2: { minCellWidth: 20, halign: 'center' },
      3: { minCellWidth: 34 },
      4: { minCellWidth: 16, halign: 'right', fontStyle: 'bold' },
      5: { minCellWidth: 12, halign: 'center' },
      6: { minCellWidth: 24, halign: 'center' },
    },
    rowPageBreak: 'avoid',
    didParseCell: (data) => {
      if (data.section !== 'body' || data.column.index !== 6 || body.length === 0) return;
      const status = String(data.cell.raw);
      if (status === 'NORMAL') {
        data.cell.styles.fillColor = [220, 252, 231];
        data.cell.styles.textColor = [22, 101, 52];
        data.cell.styles.fontStyle = 'bold';
      } else if (status === 'DI LUAR BATAS') {
        data.cell.styles.fillColor = [254, 226, 226];
        data.cell.styles.textColor = [153, 27, 27];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  addReportFooter(doc, 'Riwayat Data Operasional', exportTime);
  const filename = `Riwayat_Data_${cleanFilename(options.unitDisplayName)}_${cleanFilename(options.paramTag)}_${filenameTimestamp(exportTime)}.pdf`;
  return { blob: doc.output('blob'), filename };
}

function formatDuration(startedAt: string, endedAt: string | null): string {
  if (!endedAt) return 'Aktif';
  const seconds = Math.max(0, Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 1000));
  if (seconds < 60) return `${seconds} dtk`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} mnt ${seconds % 60} dtk`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} j ${Math.floor((seconds % 3600) / 60)} mnt`;
  return `${Math.floor(seconds / 86_400)} hari ${Math.floor((seconds % 86_400) / 3600)} j`;
}

export function generateAlarmHistoryPdfBlob(options: AlarmPdfExportOptions): { blob: Blob; filename: string } {
  const exportTime = options.exportTime ?? new Date();
  const { doc, tableStartY } = createReportDocument('LAPORAN RIWAYAT ALARM', [
    ['Mesin / Line', `${options.machine} (${options.lineLabel})`],
    ['Status', options.statusLabel],
    ['Tingkat', options.severityLabel],
    ['Rentang', options.rangeLabel],
    ['Diekspor', formatReportDateTime(exportTime)],
    ['Total Data', `${options.rows.length} kejadian`],
  ]);

  const body = options.rows.map((row, index) => [
    String(index + 1),
    formatReportTime(new Date(row.triggeredAt)),
    row.tag,
    row.description ?? '–',
    row.severity === 'critical' ? 'E-Stop' : 'Gangguan',
    row.clearedAt ? formatReportTime(new Date(row.clearedAt)) : '–',
    formatDuration(row.triggeredAt, row.clearedAt),
  ]);

  autoTable(doc, {
    startY: tableStartY,
    margin: { left: MARGIN, right: MARGIN, bottom: FOOTER_SPACE },
    head: [['NO', 'MULAI (WIB)', 'TAG', 'KETERANGAN', 'TINGKAT', 'SELESAI (WIB)', 'DURASI']],
    showHead: 'everyPage',
    body: body.length > 0
      ? body
      : [[{
          content: 'Tidak ada alarm pada filter dan rentang waktu yang dipilih.',
          colSpan: 7,
          styles: { halign: 'center', fontStyle: 'italic', textColor: [100, 116, 139] },
        }]],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'center',
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { minCellWidth: 8, halign: 'center' },
      1: { minCellWidth: 24, halign: 'center' },
      2: { minCellWidth: 16 },
      3: { minCellWidth: 50 },
      4: { minCellWidth: 18, halign: 'center' },
      5: { minCellWidth: 24, halign: 'center' },
      6: { minCellWidth: 18, halign: 'center' },
    },
    rowPageBreak: 'avoid',
  });

  addReportFooter(doc, 'Riwayat Alarm', exportTime);
  const filename = `Riwayat_Alarm_${cleanFilename(options.machine)}_${filenameTimestamp(exportTime)}.pdf`;
  return { blob: doc.output('blob'), filename };
}

export async function exportHistoryPdf(options: PdfExportOptions): Promise<void> {
  const { blob, filename } = generateHistoryPdfBlob(options);
  downloadBlob(blob, filename);
}

export async function exportAlarmHistoryPdf(options: AlarmPdfExportOptions): Promise<void> {
  const { blob, filename } = generateAlarmHistoryPdfBlob(options);
  downloadBlob(blob, filename);
}

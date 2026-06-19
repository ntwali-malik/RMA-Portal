import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import { formatRoleLabel } from './roleLabels';

export { formatRoleLabel };

const ORG_NAME = 'Rwanda Mining Association';
const ORG_TAGLINE = 'Official Management Report';
const ORG_ADDRESS = 'Kicukiro, KN3, Silverback Mall, 2nd Floor';
const ORG_CONTACT = 'info@rma.org.rw  |  www.rma.org.rw';

function sanitizeFilename(name) {
  return String(name || 'report')
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 80);
}

function toCell(value) {
  if (value == null) return '';
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
}

function formatReportDate(date) {
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildReportReference(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `RPT/RMA/${y}/${m}/${d}`;
}

function getLogoUrl() {
  if (typeof window === 'undefined') return '';
  const base = process.env.PUBLIC_URL || '';
  return `${window.location.origin}${base}/rma.png`;
}

async function loadImageAsDataUrl(src) {
  if (!src) return '';
  try {
    const response = await fetch(src);
    if (!response.ok) return '';
    const blob = await response.blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return '';
  }
}

function computeColumnWidths(pdf, columns, tableWidth, margin) {
  const minWidths = columns.map((col) => {
    const labelWidth = pdf.getTextWidth(col.label.toUpperCase()) + 4;
    return Math.max(labelWidth, 14);
  });
  const totalMin = minWidths.reduce((s, w) => s + w, 0);
  if (totalMin >= tableWidth) {
    const scale = tableWidth / totalMin;
    return minWidths.map((w) => w * scale);
  }
  const extra = tableWidth - totalMin;
  const weights = columns.map((_, i) => (i === 0 ? 0.8 : i === columns.length - 1 ? 1.2 : 1));
  const weightSum = weights.reduce((s, w) => s + w, 0);
  return minWidths.map((w, i) => w + (extra * weights[i]) / weightSum);
}

/**
 * @param {{
 * title: string;
 * subtitle?: string;
 * generatedAt?: Date;
 * generatedBy?: { name?: string; email?: string; role?: string };
 * reportReference?: string;
 * filters?: Record<string, string | number | null | undefined>;
 * columns: { key: string, label: string }[];
 * rows: Record<string, unknown>[];
 * filename?: string;
 * rowCountLabel?: string;
 * }} input
 */
export function exportReportToExcel(input) {
  const {
    title,
    subtitle = '',
    generatedAt = new Date(),
    generatedBy = {},
    reportReference = buildReportReference(generatedAt),
    filters = {},
    columns,
    rows,
    filename,
  } = input;

  const preparerName = String(generatedBy.name || '').trim()
    || String(generatedBy.email || '').trim()
    || 'Unknown user';
  const preparerRole = formatRoleLabel(generatedBy.role);
  const preparerEmail = generatedBy.email || '—';

  const wb = XLSX.utils.book_new();

  const headerRows = [
    [ORG_NAME],
    [ORG_TAGLINE],
    [],
    ['Report', title],
    ['Description', subtitle],
    ['Reference', reportReference],
    ['Generated', formatReportDate(generatedAt)],
    ['Prepared by', preparerName],
    ['Role', preparerRole],
    ['Email', preparerEmail],
    ['Record count', rows.length],
    [],
  ];

  const filterEntries = Object.entries(filters).filter(
    ([, v]) => v != null && String(v).trim() !== '' && String(v) !== '—'
  );
  const filterRows = filterEntries.length > 0
    ? [['Applied filters'], ...filterEntries.map(([k, v]) => [k, String(v)]), []]
    : [];

  const tableHeader = [columns.map((c) => c.label)];
  const tableRows = rows.map((row) => columns.map((c) => toCell(row[c.key])));
  const ws = XLSX.utils.aoa_to_sheet([...headerRows, ...filterRows, ...tableHeader, ...tableRows]);

  ws['!cols'] = columns.map((c) => ({
    wch: Math.max(c.label.length + 2, 16),
  }));

  XLSX.utils.book_append_sheet(wb, ws, 'Report');

  const summaryRows = [
    ['Organization', ORG_NAME],
    ['Report', title],
    ['Reference', reportReference],
    ['Rows exported', rows.length],
    ['Prepared by', preparerName],
    ['Generated', formatReportDate(generatedAt)],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 22 }, { wch: 48 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

  const out = filename || `${sanitizeFilename(title)}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, out.endsWith('.xlsx') ? out : `${out}.xlsx`);
}

/**
 * @param {{
 * title: string;
 * subtitle?: string;
 * generatedAt?: Date;
 * generatedBy?: { name?: string; email?: string; role?: string };
 * reportReference?: string;
 * filters?: Record<string, string | number | null | undefined>;
 * columns: { key: string, label: string }[];
 * rows: Record<string, unknown>[];
 * filename?: string;
 * }} input
 */
export async function exportReportToPdf(input) {
  const {
    title,
    subtitle = '',
    generatedAt = new Date(),
    generatedBy = {},
    reportReference = buildReportReference(generatedAt),
    filters = {},
    columns,
    rows,
    filename,
  } = input;

  const preparerName = String(generatedBy.name || '').trim()
    || String(generatedBy.email || '').trim()
    || 'Unknown user';
  const preparerRole = formatRoleLabel(generatedBy.role);
  const preparerEmail = generatedBy.email || '—';
  const logoDataUrl = await loadImageAsDataUrl(getLogoUrl());

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 12;
  const footerHeight = 16;
  const contentTop = margin;
  const contentBottom = pageHeight - margin - footerHeight;
  const contentWidth = pageWidth - margin * 2;
  const rowLineHeight = 3.5;

  let y = contentTop;

  const addPage = () => {
    pdf.addPage();
    y = contentTop;
  };

  const ensureSpace = (h) => {
    if (y + h > contentBottom) addPage();
  };

  const drawFooter = (pageNo, pageCount) => {
    const top = pageHeight - margin - footerHeight;
    pdf.setDrawColor(222, 224, 229);
    pdf.setLineWidth(0.25);
    pdf.line(margin, top, pageWidth - margin, top);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.8);
    pdf.setTextColor(100, 116, 139);
    pdf.text(ORG_ADDRESS, margin, top + 4);
    pdf.text(ORG_CONTACT, margin, top + 7.5);

    pdf.setFontSize(6.5);
    pdf.setTextColor(148, 163, 184);
    pdf.text('Confidential — for internal management use', pageWidth / 2, top + 4, { align: 'center' });
    pdf.text(`Prepared by ${preparerName}`, pageWidth / 2, top + 7.5, { align: 'center' });

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.setTextColor(71, 85, 105);
    pdf.text(`Page ${pageNo} of ${pageCount}`, pageWidth - margin, top + 5.5, { align: 'right' });
  };

  // ── Letterhead header ──
  const headerHeight = 24;
  ensureSpace(headerHeight + 4);
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(232, 230, 225);
  pdf.roundedRect(margin, y, contentWidth, headerHeight, 2, 2, 'FD');
  pdf.setDrawColor(45, 125, 111);
  pdf.setLineWidth(0.6);
  pdf.line(margin, y + headerHeight, pageWidth - margin, y + headerHeight);
  pdf.setLineWidth(0.2);

  if (logoDataUrl) {
    const imgType = logoDataUrl.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
    pdf.addImage(logoDataUrl, imgType, margin + 3, y + 4, 22, 14);
  }

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11.5);
  pdf.setTextColor(28, 35, 51);
  pdf.text(ORG_NAME, margin + 28, y + 9);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.2);
  pdf.setTextColor(108, 115, 128);
  pdf.text(ORG_TAGLINE, margin + 28, y + 13.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(75, 85, 99);
  pdf.text('Report ref.', pageWidth - margin - 3, y + 8, { align: 'right' });
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.4);
  pdf.setTextColor(45, 125, 111);
  pdf.text(reportReference, pageWidth - margin - 3, y + 12.5, { align: 'right' });
  y += headerHeight + 5;

  // ── Report title block ──
  const titleLines = pdf.splitTextToSize(title, contentWidth - 6);
  const titleBlockH = 8 + titleLines.length * 5.2 + (subtitle ? 5 : 0);
  ensureSpace(titleBlockH + 2);
  pdf.setFillColor(255, 255, 255);
  pdf.setDrawColor(232, 230, 225);
  pdf.roundedRect(margin, y, contentWidth, titleBlockH, 1.5, 1.5, 'FD');
  pdf.setDrawColor(45, 125, 111);
  pdf.setLineWidth(0.7);
  pdf.line(margin + 1, y + 2, margin + 1, y + titleBlockH - 2);
  pdf.setLineWidth(0.2);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13);
  pdf.setTextColor(28, 35, 51);
  pdf.text(titleLines, margin + 4, y + 6);
  if (subtitle) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(107, 114, 128);
    pdf.text(subtitle, margin + 4, y + 6 + titleLines.length * 5.2);
  }
  y += titleBlockH + 4;

  // ── Meta information (prepared by, date, records) ──
  const metaRows = [
    ['Generated on', formatReportDate(generatedAt)],
    ['Prepared by', preparerName],
    ['Role', preparerRole],
    ['Email', preparerEmail],
    ['Records in report', `${rows.length.toLocaleString()} row${rows.length === 1 ? '' : 's'}`],
  ];
  const metaColW = contentWidth / 2;
  const metaRowH = 5.8;
  const metaBlockH = 6 + metaRows.length * metaRowH;
  ensureSpace(metaBlockH + 2);
  pdf.setFillColor(249, 250, 251);
  pdf.setDrawColor(232, 230, 225);
  pdf.roundedRect(margin, y, contentWidth, metaBlockH, 1.5, 1.5, 'FD');

  let metaY = y + 5;
  metaRows.forEach(([label, value]) => {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(107, 114, 128);
    pdf.text(label, margin + 4, metaY);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.4);
    pdf.setTextColor(31, 41, 55);
    const valueLines = pdf.splitTextToSize(String(value), metaColW - 8);
    pdf.text(valueLines, margin + metaColW + 2, metaY);
    metaY += metaRowH;
  });
  y += metaBlockH + 4;

  // ── Filters ──
  const filterEntries = Object.entries(filters).filter(
    ([key, v]) => !['Viewer role', 'Prepared by', 'Role'].includes(key)
      && v != null && String(v).trim() !== '' && String(v) !== '—'
      && String(v) !== 'All' && String(v) !== 'All roles' && String(v) !== 'All statuses'
  );

  if (filterEntries.length > 0) {
    const filterLabelW = 38;
    let filterBlockH = 8;
    const wrappedFilters = filterEntries.map(([key, val]) => {
      const lines = pdf.splitTextToSize(String(val), contentWidth - filterLabelW - 10);
      filterBlockH += Math.max(metaRowH, lines.length * 3.6 + 1);
      return { key, lines };
    });

    ensureSpace(filterBlockH + 2);
    pdf.setFillColor(255, 255, 255);
    pdf.setDrawColor(232, 230, 225);
    pdf.roundedRect(margin, y, contentWidth, filterBlockH, 1.5, 1.5, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(28, 35, 51);
    pdf.text('Applied filters', margin + 4, y + 5);

    let fy = y + 9;
    wrappedFilters.forEach(({ key, lines }) => {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7);
      pdf.setTextColor(107, 114, 128);
      pdf.text(`${key}:`, margin + 4, fy);
      pdf.setTextColor(55, 65, 81);
      pdf.text(lines, margin + filterLabelW, fy);
      fy += Math.max(metaRowH, lines.length * 3.6 + 1);
    });
    y += filterBlockH + 4;
  }

  // ── Data table ──
  const colWidths = computeColumnWidths(pdf, columns, contentWidth, margin);
  const xPositions = [];
  let colX = margin;
  colWidths.forEach((w) => {
    xPositions.push(colX);
    colX += w;
  });
  const tableHeaderHeight = 8;

  const drawTableHeader = () => {
    pdf.setFillColor(45, 125, 111);
    pdf.setDrawColor(38, 110, 98);
    pdf.rect(margin, y, contentWidth, tableHeaderHeight, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.8);
    pdf.setTextColor(255, 255, 255);
    columns.forEach((col, idx) => {
      const text = pdf.splitTextToSize(col.label.toUpperCase(), colWidths[idx] - 2);
      pdf.text(text, xPositions[idx] + 1.5, y + 5.2);
    });
    xPositions.slice(1).forEach((xLine) => {
      pdf.setDrawColor(103, 159, 149);
      pdf.line(xLine, y, xLine, y + tableHeaderHeight);
    });
    y += tableHeaderHeight;
  };

  ensureSpace(tableHeaderHeight + 6);
  drawTableHeader();

  if (rows.length === 0) {
    ensureSpace(10);
    pdf.setFillColor(252, 252, 251);
    pdf.rect(margin, y, contentWidth, 10, 'F');
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    pdf.text('No records match the selected filters.', pageWidth / 2, y + 6, { align: 'center' });
    y += 10;
  } else {
    rows.forEach((row, rowIndex) => {
      const raw = columns.map((c) => toCell(row[c.key]));
      const linesByCell = raw.map((cell, idx) => pdf.splitTextToSize(String(cell), colWidths[idx] - 2.5));
      const maxLines = Math.max(1, ...linesByCell.map((l) => l.length));
      const rowHeight = Math.max(6.5, 2.2 + maxLines * rowLineHeight);

      if (y + rowHeight > contentBottom) {
        addPage();
        drawTableHeader();
      }

      pdf.setFillColor(rowIndex % 2 === 0 ? 255 : 249, 248, 246);
      pdf.setDrawColor(235, 233, 228);
      pdf.rect(margin, y, contentWidth, rowHeight, 'FD');
      xPositions.slice(1).forEach((xLine) => {
        pdf.setDrawColor(240, 238, 234);
        pdf.line(xLine, y, xLine, y + rowHeight);
      });

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.2);
      pdf.setTextColor(31, 41, 55);
      linesByCell.forEach((lines, idx) => {
        const isNumeric = idx >= Math.max(1, columns.length - 2)
          && /amount|total|weight|price|qty|quantity|transactions/i.test(columns[idx]?.key || '');
        const textY = y + 4.2;
        if (isNumeric) {
          lines.forEach((line, i) => {
            pdf.text(line, xPositions[idx] + colWidths[idx] - 1.5, textY + i * rowLineHeight, { align: 'right' });
          });
        } else {
          pdf.text(lines, xPositions[idx] + 1.5, textY);
        }
      });
      y += rowHeight;
    });
  }

  // ── Certification block (last page) ──
  const certHeight = 22;
  if (y + certHeight > contentBottom) addPage();
  y += 6;
  ensureSpace(certHeight);
  pdf.setFillColor(255, 255, 255);
  pdf.setDrawColor(232, 230, 225);
  pdf.roundedRect(margin, y, contentWidth, certHeight, 1.5, 1.5, 'FD');
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.2);
  pdf.setTextColor(75, 85, 99);
  pdf.text(
    'I certify that the information in this report is accurate to the best of my knowledge and was generated from the RMA management system.',
    margin + 4,
    y + 5,
    { maxWidth: contentWidth - 8 }
  );

  const sigY = y + 14;
  pdf.setDrawColor(203, 213, 225);
  pdf.line(margin + 4, sigY, margin + 72, sigY);
  pdf.line(pageWidth - margin - 72, sigY, pageWidth - margin - 4, sigY);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.8);
  pdf.setTextColor(100, 116, 139);
  pdf.text('Authorized signature', margin + 4, sigY + 4);
  pdf.text('Date', pageWidth - margin - 72, sigY + 4);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.2);
  pdf.setTextColor(51, 65, 85);
  pdf.text(preparerName, margin + 4, sigY - 1.5);
  pdf.text(formatReportDate(generatedAt).split(',')[0], pageWidth - margin - 72, sigY - 1.5);

  const pageCount = pdf.getNumberOfPages();
  for (let pageNo = 1; pageNo <= pageCount; pageNo += 1) {
    pdf.setPage(pageNo);
    drawFooter(pageNo, pageCount);
  }

  const out = filename || `${sanitizeFilename(title)}_${new Date().toISOString().slice(0, 10)}.pdf`;
  pdf.save(out.endsWith('.pdf') ? out : `${out}.pdf`);
}

import { jsPDF } from 'jspdf';
import { formatRwf } from './currencyFormat';
import { ES_LABEL } from './roleLabels';

const ORG_NAME = 'Rwanda Mining Association';
const ORG_TAGLINE = 'Daily expenses activity report';
const ORG_ADDRESS = 'Kicukiro, KN3, Silverback Mall, 2nd Floor';
const ORG_CONTACT = 'info@rma.org.rw  |  www.rma.org.rw';

function sanitizeFilename(name) {
  return String(name || 'daily_expenses_report')
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 72);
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

function formatPdfDate(input) {
  if (!input) return '—';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return String(input).slice(0, 10);
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatPdfDateShort(input) {
  if (!input) return '—';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return String(input).slice(0, 10);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
}

function entryDate(entry) {
  return entry?.spendingDate || entry?.createdAt || null;
}

function entryKind(entry) {
  if (entry?.entryType === 'FUNDING') return 'Top-up';
  const hasItems = Array.isArray(entry?.items) && entry.items.length > 0;
  if (!entry?.expenseId && (hasItems || entry?.spendingDate)) return 'Spending';
  return 'Payment';
}

function entrySummary(entry) {
  const kind = entryKind(entry);
  const mtn = Number(entry?.mtnCharges);
  const mtnNote = Number.isFinite(mtn) && mtn > 0
    ? ` (incl. MTN ${formatRwf(mtn, { maximumFractionDigits: 0 })})`
    : '';
  if (kind === 'Top-up') return (entry.description || 'Daily expenses top-up') + mtnNote;
  if (kind === 'Payment') {
    const staff = entry.expenseStaffName ? ` · ${entry.expenseStaffName}` : '';
    return `Request #${entry.expenseId || '—'}${staff}${mtnNote}`;
  }
  const items = Array.isArray(entry.items) ? entry.items : [];
  if (items.length === 1) return (items[0].label || entry.description || 'Direct spending') + mtnNote;
  if (items.length > 1) return `${items.length} items${entry.description ? ` · ${entry.description}` : ''}${mtnNote}`;
  return (entry.description || 'Direct spending') + mtnNote;
}

function filterLedgerByPeriod(ledger, dateFrom, dateTo) {
  const list = Array.isArray(ledger) ? ledger : [];
  if (!dateFrom && !dateTo) return list;
  const fromMs = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
  const toMs = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;
  return list.filter((entry) => {
    const raw = entryDate(entry);
    if (!raw) return false;
    const ms = new Date(raw).getTime();
    if (Number.isNaN(ms)) return false;
    if (fromMs != null && ms < fromMs) return false;
    if (toMs != null && ms > toMs) return false;
    return true;
  });
}

function summarizeLedger(entries) {
  let totalIn = 0;
  let totalOut = 0;
  entries.forEach((entry) => {
    const amount = Math.abs(Number(entry?.amount) || 0);
    if (entry?.entryType === 'FUNDING') totalIn += amount;
    else totalOut += amount;
  });
  return { totalIn, totalOut, count: entries.length };
}

/**
 * @param {{
 *   wallet?: { name?: string; balance?: number; currency?: string };
 *   ledger?: Array<Record<string, unknown>>;
 *   dateFrom?: string;
 *   dateTo?: string;
 *   preparerName?: string;
 *   generatedAt?: Date;
 * }} input
 * @returns {Promise<Blob>}
 */
export async function buildDailyExpensesReportPdfBlob(input = {}) {
  const {
    wallet = {},
    ledger = [],
    dateFrom = '',
    dateTo = '',
    preparerName = 'Finance',
    generatedAt = new Date(),
  } = input;

  const filtered = filterLedgerByPeriod(ledger, dateFrom, dateTo);
  const summary = summarizeLedger(filtered);
  const logoDataUrl = await loadImageAsDataUrl(getLogoUrl());
  const periodLabel =
    dateFrom && dateTo
      ? `${formatPdfDateShort(dateFrom)} – ${formatPdfDateShort(dateTo)}`
      : dateFrom
        ? `From ${formatPdfDateShort(dateFrom)}`
        : dateTo
          ? `Up to ${formatPdfDateShort(dateTo)}`
          : 'All recorded activity';

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 14;
  const footerHeight = 16;
  const contentBottom = pageHeight - margin - footerHeight;
  const contentWidth = pageWidth - margin * 2;
  let y = margin;

  const addPage = () => {
    pdf.addPage();
    y = margin;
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
    pdf.text(`Daily expenses report for ${ES_LABEL} review`, pageWidth / 2, top + 4, { align: 'center' });
    pdf.text(`Prepared by ${preparerName}`, pageWidth / 2, top + 7.5, { align: 'center' });
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.setTextColor(71, 85, 105);
    pdf.text(`Page ${pageNo} of ${pageCount}`, pageWidth - margin, top + 5.5, { align: 'right' });
  };

  ensureSpace(24);
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(232, 230, 225);
  pdf.roundedRect(margin, y, contentWidth, 24, 2, 2, 'FD');
  pdf.setDrawColor(45, 125, 111);
  pdf.setLineWidth(0.6);
  pdf.line(margin, y + 24, pageWidth - margin, y + 24);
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
  y += 30;

  ensureSpace(20);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.setTextColor(28, 35, 51);
  pdf.text('Daily expenses activity report', margin, y);
  y += 6;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(107, 114, 128);
  pdf.text(`Reporting period: ${periodLabel}`, margin, y);
  y += 8;

  ensureSpace(28);
  pdf.setFillColor(249, 250, 251);
  pdf.setDrawColor(232, 230, 225);
  pdf.roundedRect(margin, y, contentWidth, 24, 1.5, 1.5, 'FD');
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text(`Wallet: ${wallet.name || 'Office daily expenses'}`, margin + 4, y + 7);
  pdf.text(`Current balance: ${formatRwf(Number(wallet.balance) || 0, { maximumFractionDigits: 0 })}`, margin + 4, y + 12.5);
  pdf.text(`Entries in report: ${summary.count}`, margin + 4, y + 18);
  pdf.text(`Total top-ups: ${formatRwf(summary.totalIn, { maximumFractionDigits: 0 })}`, margin + contentWidth / 2, y + 7);
  pdf.text(`Total outflows: ${formatRwf(summary.totalOut, { maximumFractionDigits: 0 })}`, margin + contentWidth / 2, y + 12.5);
  pdf.text(`Generated: ${formatPdfDate(generatedAt)}`, margin + contentWidth / 2, y + 18);
  y += 30;

  ensureSpace(12);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(28, 35, 51);
  pdf.text('Ledger entries', margin, y);
  y += 6;

  const tableHeaderH = 7;
  const rowH = 6;
  const colDate = 28;
  const colType = 22;
  const colAmt = 30;
  const colDesc = contentWidth - colDate - colType - colAmt;

  const drawTableHeader = () => {
    ensureSpace(tableHeaderH + 2);
    pdf.setFillColor(45, 125, 111);
    pdf.rect(margin, y, contentWidth, tableHeaderH, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.setTextColor(255, 255, 255);
    pdf.text('Date', margin + 2, y + 4.5);
    pdf.text('Type', margin + colDate + 2, y + 4.5);
    pdf.text('Summary', margin + colDate + colType + 2, y + 4.5);
    pdf.text('Amount', margin + colDate + colType + colDesc + 2, y + 4.5);
    y += tableHeaderH;
  };

  drawTableHeader();

  if (filtered.length === 0) {
    ensureSpace(8);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(107, 114, 128);
    pdf.text('No ledger activity for the selected period.', margin + 2, y + 4);
    y += 10;
  } else {
    filtered.forEach((entry, idx) => {
      if (y + rowH > contentBottom) {
        addPage();
        drawTableHeader();
      }
      const fill = idx % 2 === 0 ? [255, 255, 255] : [248, 250, 252];
      pdf.setFillColor(...fill);
      pdf.rect(margin, y, contentWidth, rowH, 'F');
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7);
      pdf.setTextColor(51, 65, 85);
      pdf.text(formatPdfDateShort(entryDate(entry)), margin + 2, y + 4);
      pdf.text(entryKind(entry), margin + colDate + 2, y + 4);
      const summaryLines = pdf.splitTextToSize(entrySummary(entry), colDesc - 4);
      pdf.text(summaryLines.slice(0, 1), margin + colDate + colType + 2, y + 4);
      const signed = entry?.entryType === 'FUNDING' ? Number(entry.amount) || 0 : -(Math.abs(Number(entry.amount) || 0));
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(entry?.entryType === 'FUNDING' ? 22 : 185, entry?.entryType === 'FUNDING' ? 101 : 28, entry?.entryType === 'FUNDING' ? 52 : 28);
      pdf.text(formatRwf(Math.abs(signed), { maximumFractionDigits: 0 }), margin + colDate + colType + colDesc + 2, y + 4);
      y += rowH;
    });
  }

  ensureSpace(10);
  pdf.setFont('helvetica', 'italic');
  pdf.setFontSize(7);
  pdf.setTextColor(100, 116, 139);
  pdf.text(
    'This report summarizes completed daily expenses activity and should be attached to petty cash replenishment requests.',
    margin,
    y + 4,
    { maxWidth: contentWidth }
  );

  const pageCount = pdf.getNumberOfPages();
  for (let pageNo = 1; pageNo <= pageCount; pageNo += 1) {
    pdf.setPage(pageNo);
    drawFooter(pageNo, pageCount);
  }

  return pdf.output('blob');
}

/**
 * @param {Parameters<typeof buildDailyExpensesReportPdfBlob>[0]} input
 */
export async function downloadDailyExpensesReportPdf(input = {}) {
  const blob = await buildDailyExpensesReportPdfBlob(input);
  const datePart = input.dateTo || input.dateFrom || new Date().toISOString().slice(0, 10);
  const filename = `RMA_Daily_Expenses_Report_${sanitizeFilename(datePart)}.pdf`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
  return blob;
}

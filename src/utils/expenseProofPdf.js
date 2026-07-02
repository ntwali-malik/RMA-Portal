import { jsPDF } from 'jspdf';
import { formatExpenseAmount, normalizeCurrencyCode } from './currencyFormat';
import { ES_LABEL } from './roleLabels';
import { requiresChairmanApproval } from './expenseApproval';

const ORG_NAME = 'Rwanda Mining Association';
const ORG_TAGLINE = 'Official expense approval record';
const ORG_ADDRESS = 'Kicukiro, KN3, Silverback Mall, 2nd Floor';
const ORG_CONTACT = 'info@rma.org.rw  |  www.rma.org.rw';

function sanitizeFilename(name) {
  return String(name || 'expense')
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 80);
}

function formatCategory(category) {
  return String(category || '').replace(/_/g, ' ') || '—';
}

function formatStatus(status) {
  const key = String(status || '').trim().toUpperCase();
  if (key === 'PENDING_EXSEC') return `Pending ${ES_LABEL}`;
  if (key === 'PENDING_CHAIRMAN') return 'Pending Chairman';
  return String(status || '').replace(/_/g, ' ') || '—';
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

function buildExpenseReference(expense) {
  const id = expense?.id != null ? String(expense.id) : '000';
  const date = expense?.expenseDate ? String(expense.expenseDate).slice(0, 10).replace(/-/g, '') : '';
  return `EXP/RMA/${id}${date ? `/${date}` : ''}`;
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

function lineItemsForPdf(expense) {
  const items = Array.isArray(expense?.items) ? expense.items : [];
  if (items.length > 0) return items;
  if (expense?.amount != null && Number.isFinite(Number(expense.amount))) {
    return [
      {
        label: String(expense.description || '').trim() || formatCategory(expense.category),
        amount: expense.amount,
      },
    ];
  }
  return [];
}

function paymentLabel(expense) {
  if (expense?.paid) {
    const paidAt = expense.paidAt ? formatPdfDateShort(expense.paidAt) : '';
    const by = expense.paidByName ? ` by ${expense.paidByName}` : '';
    return paidAt ? `Paid from daily expenses on ${paidAt}${by}` : `Paid from daily expenses${by}`;
  }
  if (String(expense?.status || '').toUpperCase() === 'APPROVED') {
    return 'Awaiting daily expenses payment';
  }
  return 'Not yet approved';
}

/** True when both approval steps are complete and the expense may be printed as proof. */
export function canPrintExpenseProof(expense) {
  return String(expense?.status || '').toUpperCase() === 'APPROVED';
}

/**
 * @param {Record<string, unknown>} expense
 * @param {{ preparerName?: string; generatedAt?: Date }} [options]
 */
export async function exportExpenseProofPdf(expense, options = {}) {
  if (!canPrintExpenseProof(expense)) {
    throw new Error('Expense must be approved before printing proof.');
  }

  const generatedAt = options.generatedAt || new Date();
  const preparerName = options.preparerName || 'System User';
  const reference = buildExpenseReference(expense);
  const logoDataUrl = await loadImageAsDataUrl(getLogoUrl());
  const items = lineItemsForPdf(expense);
  const currency = expense.currency ? normalizeCurrencyCode(expense.currency) : 'Rwf';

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
    pdf.text('Official proof of approved expense — retain for records', pageWidth / 2, top + 4, { align: 'center' });
    pdf.text(`Document generated by ${preparerName}`, pageWidth / 2, top + 7.5, { align: 'center' });
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.setTextColor(71, 85, 105);
    pdf.text(`Page ${pageNo} of ${pageCount}`, pageWidth - margin, top + 5.5, { align: 'right' });
  };

  const drawMetaRow = (label, value, col = 0) => {
    const colW = contentWidth / 2;
    const x = margin + col * colW;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(107, 114, 128);
    pdf.text(label, x + 3, y);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(31, 41, 55);
    const lines = pdf.splitTextToSize(String(value || '—'), colW - 8);
    pdf.text(lines, x + 3, y + 4);
    return 4 + lines.length * 3.8;
  };

  // Letterhead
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
  pdf.text('Document ref.', pageWidth - margin - 3, y + 8, { align: 'right' });
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.4);
  pdf.setTextColor(45, 125, 111);
  pdf.text(reference, pageWidth - margin - 3, y + 12.5, { align: 'right' });
  y += headerHeight + 6;

  // Title
  const title = 'Expense approval certificate';
  const subtitle = `Expense #${expense.id} · ${formatCategory(expense.category)}`;
  ensureSpace(22);
  pdf.setFillColor(255, 255, 255);
  pdf.setDrawColor(232, 230, 225);
  pdf.roundedRect(margin, y, contentWidth, 18, 1.5, 1.5, 'FD');
  pdf.setDrawColor(45, 125, 111);
  pdf.setLineWidth(0.7);
  pdf.line(margin + 1, y + 2, margin + 1, y + 16);
  pdf.setLineWidth(0.2);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.setTextColor(28, 35, 51);
  pdf.text(title, margin + 5, y + 8);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(107, 114, 128);
  pdf.text(subtitle, margin + 5, y + 14);
  y += 22;

  // Summary block
  ensureSpace(36);
  pdf.setFillColor(249, 250, 251);
  pdf.setDrawColor(232, 230, 225);
  pdf.roundedRect(margin, y, contentWidth, 32, 1.5, 1.5, 'FD');
  const metaStart = y + 5;
  y = metaStart;
  const rowH = Math.max(
    drawMetaRow('Expense date', formatPdfDateShort(expense.expenseDate), 0),
    drawMetaRow('Submitted by', expense.staffName || '—', 1)
  );
  y = metaStart + rowH + 2;
  drawMetaRow('Status', formatStatus(expense.status), 0);
  drawMetaRow('Payment', paymentLabel(expense), 1);
  y = metaStart + 32 + 4;

  // Total highlight
  ensureSpace(14);
  pdf.setFillColor(240, 249, 255);
  pdf.setDrawColor(186, 230, 253);
  pdf.roundedRect(margin, y, contentWidth, 12, 1.5, 1.5, 'FD');
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(71, 85, 105);
  pdf.text('Total approved amount', margin + 4, y + 5);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.setTextColor(45, 125, 111);
  pdf.text(formatExpenseAmount(expense.amount, currency), margin + 4, y + 10.5);
  y += 16;

  // Description
  ensureSpace(16);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(28, 35, 51);
  pdf.text('Description', margin, y);
  y += 5;
  const desc = String(expense.description || '').trim() || 'No description provided.';
  const descLines = pdf.splitTextToSize(desc, contentWidth - 4);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(55, 65, 81);
  ensureSpace(descLines.length * 4 + 2);
  pdf.text(descLines, margin + 2, y);
  y += descLines.length * 4 + 6;

  // Line items table
  ensureSpace(14);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(28, 35, 51);
  pdf.text('Line items', margin, y);
  y += 6;

  const tableHeaderH = 7;
  const rowHTable = 6;
  const colNum = 10;
  const colAmt = 38;
  const colDesc = contentWidth - colNum - colAmt;

  const drawTableHeader = () => {
    ensureSpace(tableHeaderH + 2);
    pdf.setFillColor(45, 125, 111);
    pdf.rect(margin, y, contentWidth, tableHeaderH, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.setTextColor(255, 255, 255);
    pdf.text('#', margin + 2, y + 4.5);
    pdf.text('Description', margin + colNum + 2, y + 4.5);
    pdf.text('Amount', margin + colNum + colDesc + 2, y + 4.5);
    y += tableHeaderH;
  };

  drawTableHeader();
  items.forEach((item, idx) => {
    ensureSpace(rowHTable + 2);
    if (y + rowHTable > contentBottom) {
      addPage();
      drawTableHeader();
    }
    const fill = idx % 2 === 0 ? [255, 255, 255] : [248, 250, 252];
    pdf.setFillColor(...fill);
    pdf.rect(margin, y, contentWidth, rowHTable, 'F');
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(51, 65, 85);
    pdf.text(String(idx + 1), margin + 2, y + 4);
    const labelLines = pdf.splitTextToSize(String(item.label || '—'), colDesc - 4);
    pdf.text(labelLines.slice(0, 2), margin + colNum + 2, y + 4);
    pdf.setFont('helvetica', 'bold');
    pdf.text(formatExpenseAmount(item.amount, currency), margin + colNum + colDesc + 2, y + 4);
    y += rowHTable;
  });

  ensureSpace(8);
  pdf.setDrawColor(186, 230, 253);
  pdf.setLineWidth(0.4);
  pdf.line(margin, y, pageWidth - margin, y);
  y += 4;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(31, 41, 55);
  pdf.text('Total', margin + colNum + 2, y);
  pdf.text(formatExpenseAmount(expense.amount, currency), margin + colNum + colDesc + 2, y);
  y += 10;

  // Approvals
  const financeLine = expense.financeApprovedAt
    ? `Finance: Approved by ${expense.financeApproverName || 'Finance'} on ${formatPdfDate(expense.financeApprovedAt)}`
    : 'Finance: —';
  const exsecLine = expense.exsecApprovedAt
    ? `${ES_LABEL}: Approved by ${expense.exsecApproverName || ES_LABEL} on ${formatPdfDate(expense.exsecApprovedAt)}`
    : `${ES_LABEL}: —`;
  const chairmanLine = expense.chairmanApprovedAt
    ? `Chairman: Approved by ${expense.chairmanApproverName || 'Chairman'} on ${formatPdfDate(expense.chairmanApprovedAt)}`
    : requiresChairmanApproval(expense.amount)
      ? 'Chairman: —'
      : null;
  const approvalBoxHeight = chairmanLine ? 29 : 22;
  ensureSpace(approvalBoxHeight + 6);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(28, 35, 51);
  pdf.text('Approval record', margin, y);
  y += 6;
  pdf.setFillColor(240, 253, 244);
  pdf.setDrawColor(187, 247, 208);
  pdf.roundedRect(margin, y, contentWidth, approvalBoxHeight, 1.5, 1.5, 'FD');
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.5);
  pdf.setTextColor(22, 101, 52);
  pdf.text(financeLine, margin + 4, y + 7, { maxWidth: contentWidth - 8 });
  pdf.text(exsecLine, margin + 4, y + 14, { maxWidth: contentWidth - 8 });
  if (chairmanLine) {
    pdf.text(chairmanLine, margin + 4, y + 21, { maxWidth: contentWidth - 8 });
  }
  y += approvalBoxHeight + 6;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(148, 163, 184);
  ensureSpace(6);
  pdf.text(`Generated on ${formatPdfDate(generatedAt)}`, margin, contentBottom - 2);

  const pageCount = pdf.getNumberOfPages();
  for (let pageNo = 1; pageNo <= pageCount; pageNo += 1) {
    pdf.setPage(pageNo);
    drawFooter(pageNo, pageCount);
  }

  const datePart = expense.expenseDate ? String(expense.expenseDate).slice(0, 10) : generatedAt.toISOString().slice(0, 10);
  const filename = `RMA_Expense_${expense.id}_${sanitizeFilename(formatCategory(expense.category))}_${datePart}.pdf`;
  pdf.save(filename);
}

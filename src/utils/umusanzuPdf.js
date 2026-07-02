import { jsPDF } from 'jspdf';
import { formatRwf } from './currencyFormat';
import { formatPeriodLabel } from './supplyChainReport';

const ORG_NAME = 'Rwanda Mining Association';
const ORG_TAGLINE = 'Official RMA contribution record';
const ORG_ADDRESS = 'Kicukiro, KN3, Silverback Mall, 2nd Floor';
const ORG_CONTACT = '+250 788 317 373  |  info@rma.org.rw  |  www.rma.org.rw';

function sanitizeFilename(name) {
  return String(name || 'umusanzu')
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 72);
}

function formatQty(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return '-';
  return num.toLocaleString('en-RW', { maximumFractionDigits: 4 });
}

function buildDocumentReference(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `UMZ/RMA/${y}/${m}/${d}`;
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

function formatReportDate(date) {
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * @param {{
 *   miningCompany: { companyName?: string; tinNumber?: string; district?: string; representativeName?: string; phone?: string; email?: string };
 *   dateFrom: string;
 *   dateTo: string;
 *   rows: Array<{ date: string; traderName: string; mineral: string; quantity: number; unitPrice?: number | null; totalAmount?: number | null }>;
 *   summary: { transactionCount: number; totalQuantity: number; totalAmount: number; traderCount: number; mineralCount: number };
 *   generatedBy?: { name?: string; email?: string };
 *   generatedAt?: Date;
 * }} input
 */
export async function exportUmusanzuPdf(input) {
  const {
    miningCompany,
    dateFrom,
    dateTo,
    rows,
    summary,
    generatedBy = {},
    generatedAt = new Date(),
  } = input;

  const companyName = String(miningCompany?.companyName || '').trim();
  if (!companyName) {
    throw new Error('Select a mining company before generating the UMUSANZU certificate.');
  }

  const preparerName = String(generatedBy.name || generatedBy.email || 'RMA Staff').trim();
  const reference = buildDocumentReference(generatedAt);
  const periodLabel = formatPeriodLabel(dateFrom, dateTo);
  const logoDataUrl = await loadImageAsDataUrl(getLogoUrl());

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 12;
  const footerHeight = 14;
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
    pdf.setFontSize(6.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text(ORG_ADDRESS, margin, top + 4);
    pdf.text(ORG_CONTACT, margin, top + 7.5);
    pdf.text(
      'UMUSANZU - official proof of minerals supplied to registered mineral traders for RMA contribution.',
      pageWidth / 2,
      top + 4,
      { align: 'center' }
    );
    pdf.text(`Issued by ${preparerName}`, pageWidth / 2, top + 7.5, { align: 'center' });
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.setTextColor(71, 85, 105);
    pdf.text(`Page ${pageNo} of ${pageCount}`, pageWidth - margin, top + 5.5, { align: 'right' });
  };

  // Letterhead
  const headerHeight = 22;
  pdf.setFillColor(248, 250, 252);
  pdf.setDrawColor(232, 230, 225);
  pdf.roundedRect(margin, y, contentWidth, headerHeight, 2, 2, 'FD');
  pdf.setDrawColor(45, 125, 111);
  pdf.setLineWidth(0.6);
  pdf.line(margin, y + headerHeight, pageWidth - margin, y + headerHeight);
  pdf.setLineWidth(0.2);

  if (logoDataUrl) {
    const imgType = logoDataUrl.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
    pdf.addImage(logoDataUrl, imgType, margin + 3, y + 3, 20, 13);
  }

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.setTextColor(28, 35, 51);
  pdf.text(ORG_NAME, margin + 26, y + 8);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(108, 115, 128);
  pdf.text(ORG_TAGLINE, margin + 26, y + 12.5);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.8);
  pdf.setTextColor(75, 85, 99);
  pdf.text('Document ref.', pageWidth - margin - 3, y + 7, { align: 'right' });
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.2);
  pdf.setTextColor(45, 125, 111);
  pdf.text(reference, pageWidth - margin - 3, y + 11.5, { align: 'right' });
  y += headerHeight + 4;

  // Title
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.setTextColor(28, 35, 51);
  pdf.text('UMUSANZU - Mining Company Supply Certificate', margin, y + 4);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(107, 114, 128);
  pdf.text(
    'Proof of minerals supplied to mineral traders, recorded as RMA contributions',
    margin,
    y + 9
  );
  y += 14;

  // Mining company + period
  const colW = contentWidth / 2 - 2;
  const infoH = 28;
  ensureSpace(infoH + 4);
  pdf.setFillColor(249, 250, 251);
  pdf.setDrawColor(232, 230, 225);
  pdf.roundedRect(margin, y, contentWidth, infoH, 1.5, 1.5, 'FD');

  const leftX = margin + 4;
  const rightX = margin + colW + 6;
  let ly = y + 5;
  let ry = y + 5;

  const labelValue = (x, yy, label, value) => {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.8);
    pdf.setTextColor(107, 114, 128);
    pdf.text(label, x, yy);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.6);
    pdf.setTextColor(31, 41, 55);
    pdf.text(pdf.splitTextToSize(String(value || '-'), colW - 6), x, yy + 3.5);
    return yy + 8;
  };

  ly = labelValue(leftX, ly, 'Mining company', companyName);
  ly = labelValue(leftX, ly, 'TIN', miningCompany.tinNumber || '-');
  labelValue(leftX, ly, 'District', miningCompany.district || '-');

  ry = labelValue(rightX, ry, 'Reporting period', periodLabel);
  ry = labelValue(rightX, ry, 'Representative', miningCompany.representativeName || '-');
  labelValue(rightX, ry, 'Contact', miningCompany.phone || miningCompany.email || '-');
  y += infoH + 4;

  // Detail table
  const columns = [
    { key: 'num', label: '#', w: 7 },
    { key: 'date', label: 'Date', w: 22 },
    { key: 'trader', label: 'Mineral trader', w: 38 },
    { key: 'mineral', label: 'Mineral', w: 22 },
    { key: 'qty', label: 'Qty (kg)', w: 18 },
    { key: 'unitPrice', label: 'Unit price', w: 22 },
    { key: 'total', label: 'Total (Rwf)', w: 26 },
  ];
  const tableWidth = columns.reduce((s, c) => s + c.w, 0);
  const scale = contentWidth / tableWidth;
  const colWidths = columns.map((c) => c.w * scale);
  const xPositions = [];
  let cx = margin;
  colWidths.forEach((w) => {
    xPositions.push(cx);
    cx += w;
  });
  const headerH = 7;
  const rowLineH = 3.4;

  const drawTableHeader = () => {
    pdf.setFillColor(45, 125, 111);
    pdf.rect(margin, y, contentWidth, headerH, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(255, 255, 255);
    columns.forEach((col, idx) => {
      const align = ['qty', 'unitPrice', 'total', 'num'].includes(col.key) ? 'right' : 'left';
      const pad = align === 'right' ? colWidths[idx] - 2 : 1.5;
      pdf.text(col.label.toUpperCase(), xPositions[idx] + pad, y + 4.8, { align });
    });
    y += headerH;
  };

  ensureSpace(headerH + 8);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(28, 35, 51);
  pdf.text('Supply detail', margin, y);
  y += 5;
  drawTableHeader();

  if (rows.length === 0) {
    ensureSpace(8);
    pdf.setFillColor(252, 252, 251);
    pdf.rect(margin, y, contentWidth, 8, 'F');
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(7.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text('No supply records for this mining company in the selected period.', pageWidth / 2, y + 5, { align: 'center' });
    y += 8;
  } else {
    rows.forEach((row, idx) => {
      const cells = [
        String(idx + 1),
        row.date,
        row.traderName,
        row.mineral,
        formatQty(row.quantity),
        row.unitPrice != null ? formatRwf(row.unitPrice, { maximumFractionDigits: 0 }) : '-',
        row.totalAmount != null ? formatRwf(row.totalAmount, { maximumFractionDigits: 0 }) : '-',
      ];
      const linesByCell = cells.map((cell, i) => pdf.splitTextToSize(String(cell), colWidths[i] - 2));
      const maxLines = Math.max(1, ...linesByCell.map((l) => l.length));
      const rowH = Math.max(6, 2 + maxLines * rowLineH);

      if (y + rowH > contentBottom) {
        addPage();
        drawTableHeader();
      }

      pdf.setFillColor(idx % 2 === 0 ? 255 : 249, 248, 246);
      pdf.setDrawColor(235, 233, 228);
      pdf.rect(margin, y, contentWidth, rowH, 'FD');
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(6.8);
      pdf.setTextColor(31, 41, 55);
      linesByCell.forEach((lines, i) => {
        const align = ['qty', 'unitPrice', 'total', 'num'].includes(columns[i].key) ? 'right' : 'left';
        const pad = align === 'right' ? colWidths[i] - 1.5 : 1.5;
        lines.forEach((line, li) => {
          pdf.text(line, xPositions[i] + pad, y + 4 + li * rowLineH, { align });
        });
      });
      y += rowH;
    });

    const totalRowH = headerH;
    if (y + totalRowH > contentBottom) {
      addPage();
      drawTableHeader();
    }
    pdf.setFillColor(45, 125, 111);
    pdf.rect(margin, y, contentWidth, totalRowH, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(6.5);
    pdf.setTextColor(255, 255, 255);
    pdf.text('TOTAL', xPositions[0] + 1.5, y + 4.8);
    pdf.text(formatQty(summary.totalQuantity), xPositions[4] + colWidths[4] - 1.5, y + 4.8, { align: 'right' });
    pdf.text(
      formatRwf(summary.totalAmount, { maximumFractionDigits: 0 }),
      xPositions[6] + colWidths[6] - 1.5,
      y + 4.8,
      { align: 'right' }
    );
    y += totalRowH;
  }

  // Certification
  const certH = 24;
  if (y + certH > contentBottom) addPage();
  y += 6;
  ensureSpace(certH);
  pdf.setFillColor(255, 255, 255);
  pdf.setDrawColor(232, 230, 225);
  pdf.roundedRect(margin, y, contentWidth, certH, 1.5, 1.5, 'FD');
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.2);
  pdf.setTextColor(75, 85, 99);
  pdf.text(
    `This certificate confirms that ${companyName} supplied the minerals listed above to the stated mineral traders during ${periodLabel}. `
    + 'These records are maintained by the Rwanda Mining Association as proof of contribution (UMUSANZU) toward RMA operations.',
    margin + 4,
    y + 5,
    { maxWidth: contentWidth - 8 }
  );
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.8);
  pdf.setTextColor(100, 116, 139);
  pdf.text(`Generated on ${formatReportDate(generatedAt)}`, margin + 4, y + 16);

  const sigY = y + 20;
  pdf.setDrawColor(203, 213, 225);
  pdf.line(margin + 4, sigY, margin + 70, sigY);
  pdf.line(pageWidth / 2 - 35, sigY, pageWidth / 2 + 35, sigY);
  pdf.line(pageWidth - margin - 70, sigY, pageWidth - margin - 4, sigY);
  pdf.setFontSize(6.5);
  pdf.text('RMA authorized officer', margin + 4, sigY + 3.5);
  pdf.text('Mining company representative', pageWidth / 2 - 35, sigY + 3.5);
  pdf.text('Date', pageWidth - margin - 70, sigY + 3.5);

  const pageCount = pdf.getNumberOfPages();
  for (let pageNo = 1; pageNo <= pageCount; pageNo += 1) {
    pdf.setPage(pageNo);
    drawFooter(pageNo, pageCount);
  }

  const filename = `RMA_UMUSANZU_${sanitizeFilename(companyName)}_${dateFrom || 'period'}.pdf`;
  pdf.save(filename);
}

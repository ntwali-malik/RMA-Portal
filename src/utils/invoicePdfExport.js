import { jsPDF } from 'jspdf';
import {
  amountInWordsFromTotal,
  buildInvoicePdfFilename,
  formatInvoiceDate,
  formatMonthLabel,
  fmtInvoiceNum,
  normalizeInvoiceLines,
} from './invoiceFormat';

const GREEN = [27, 107, 66];
const INK = [17, 17, 17];
const MUTED = [51, 51, 51];
const BORDER = [197, 197, 197];

function getLogoUrl(file) {
  if (typeof window === 'undefined') return '';
  const base = process.env.PUBLIC_URL || '';
  return `${window.location.origin}${base}/${file}`;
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

function drawBox(pdf, x, y, w, h) {
  pdf.setDrawColor(...BORDER);
  pdf.setLineWidth(0.25);
  pdf.roundedRect(x, y, w, h, 1, 1, 'S');
}

function buildColPositions(startX, colWidths) {
  const positions = [startX];
  colWidths.forEach((width) => {
    positions.push(positions[positions.length - 1] + width);
  });
  return positions;
}

function drawTableGrid(pdf, colPositions, y, height, headerH, rowH, grandRowY = null) {
  pdf.setDrawColor(...BORDER);
  pdf.setLineWidth(0.12);

  const gridBottom = grandRowY != null ? grandRowY : y + height;

  colPositions.slice(1, -1).forEach((x) => {
    pdf.line(x, y, x, gridBottom);
  });

  for (let rowY = y + headerH; rowY < gridBottom; rowY += rowH) {
    pdf.line(colPositions[0], rowY, colPositions[colPositions.length - 1], rowY);
  }
}

function cellTextX(colIndex, colPositions, colWidths, align, pad = 2) {
  if (align === 'center') {
    return colPositions[colIndex] + colWidths[colIndex] / 2;
  }
  if (align === 'right') {
    return colPositions[colIndex + 1] - pad;
  }
  return colPositions[colIndex] + pad;
}

function labelValue(pdf, x, y, label, value, maxWidth) {
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(...INK);
  pdf.text(`${label}: `, x, y);
  const labelW = pdf.getTextWidth(`${label}: `);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(...MUTED);
  const lines = pdf.splitTextToSize(String(value || '—'), maxWidth - labelW);
  pdf.text(lines, x + labelW, y);
  return lines.length * 3.6;
}

/**
 * Build a single-page vector PDF with real text (not a screenshot).
 * @param {object} data - invoice preview payload
 * @returns {Promise<jsPDF>}
 */
export async function buildInvoicePdfDocument(data) {
  const {
    traderName,
    traderTin,
    traderPhone,
    traderEmail,
    month,
    transactions = [],
    invoiceReference,
    generatedDate = new Date(),
    organizationName = 'Rwanda Mining Association',
    accountName = 'Rwanda Mining Association',
    accountNumber = '4075200001114',
    bankName = 'Equity Bank',
    paymentTermsDays = 30,
    executiveSecretary = 'Joseph NIYONGABO',
    executiveTitle = 'E.S',
    contactAddress = 'Kicukiro, KN3, Silverback Mall, 2nd Floor',
    contactPhone = '+250 788 317 373 / +250 788 356 504',
    contactEmail = 'info@rma.org.rw',
    contactWebsite = 'www.rma.org.rw',
    amountInWords,
    grandTotalRwf,
  } = data || {};

  const { lines, grandTotal, totalWeight } = normalizeInvoiceLines(transactions, month);
  const totalDue = Number(grandTotalRwf ?? grandTotal) || 0;
  const invoiceNo =
    invoiceReference || `INV/RMA/${new Date().getFullYear()}/${String(new Date().getMonth() + 1).padStart(2, '0')}/001`;
  const words = amountInWordsFromTotal(totalDue, amountInWords);

  const [rmaLogo, psfLogo] = await Promise.all([
    loadImageAsDataUrl(getLogoUrl('rma.png')),
    loadImageAsDataUrl(getLogoUrl('psf.png')),
  ]);

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 12;
  const contentW = pageW - margin * 2;
  let y = margin;

  // Header logos + title
  if (rmaLogo) {
    const type = rmaLogo.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
    pdf.addImage(rmaLogo, type, margin, y, 18, 14);
  }
  if (psfLogo) {
    const type = psfLogo.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
    pdf.addImage(psfLogo, type, pageW - margin - 20, y, 20, 12);
  }

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.setTextColor(...INK);
  pdf.text(organizationName, pageW / 2, y + 5, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(...MUTED);
  pdf.text('Official Monthly Trading Invoice', pageW / 2, y + 10, { align: 'center' });
  y += 18;

  pdf.setDrawColor(...GREEN);
  pdf.setLineWidth(0.6);
  pdf.line(margin, y, pageW - margin, y);
  y += 6;

  // INVOICE meta box
  const metaH = month ? 22 : 18;
  drawBox(pdf, margin, y, contentW, metaH);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(...INK);
  pdf.text('INVOICE', margin + 3, y + 5);
  let my = y + 10;
  my += labelValue(pdf, margin + 3, my, 'Invoice No', invoiceNo, contentW - 6);
  my = y + 14;
  labelValue(pdf, margin + 3, my, 'Date', formatInvoiceDate(generatedDate), contentW / 2 - 3);
  if (month) {
    labelValue(pdf, margin + contentW / 2, my, 'Period', formatMonthLabel(month), contentW / 2 - 3);
  }
  y += metaH + 4;

  // Bill to / Payment columns
  const colW = (contentW - 4) / 2;
  const colH = 28;
  drawBox(pdf, margin, y, colW, colH);
  drawBox(pdf, margin + colW + 4, y, colW, colH);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor(...INK);
  pdf.text('Bill To', margin + 3, y + 5);
  pdf.text('Payment Details', margin + colW + 7, y + 5);

  let by = y + 10;
  by += labelValue(pdf, margin + 3, by, 'Name', traderName, colW - 6);
  by = y + 14;
  if (traderTin) labelValue(pdf, margin + 3, by, 'TIN', traderTin, colW - 6);
  by = y + 18;
  if (traderPhone) labelValue(pdf, margin + 3, by, 'Phone', traderPhone, colW - 6);
  by = y + 22;
  if (traderEmail) labelValue(pdf, margin + 3, by, 'Email', traderEmail, colW - 6);

  let py = y + 10;
  py += labelValue(pdf, margin + colW + 7, py, 'Account', accountName, colW - 6);
  py = y + 14;
  labelValue(pdf, margin + colW + 7, py, 'Account No', accountNumber, colW - 6);
  py = y + 18;
  labelValue(pdf, margin + colW + 7, py, 'Bank', bankName, colW - 6);
  y += colH + 4;

  // Table layout
  const headerH = 8;
  const rowH = lines.length > 8 ? 6 : 7;
  const bodyRows = Math.max(lines.length, 1);
  const tableH = headerH + bodyRows * rowH + rowH;
  const colWidths = [11, 38, 34, 30, 34, 39];
  const tableX = margin;
  const colPositions = buildColPositions(tableX, colWidths);
  const cellAligns = ['center', 'left', 'left', 'right', 'right', 'right'];
  const headers = ['#', 'PERIOD', 'MINERAL', 'WEIGHT (KG)', 'PRICE/KG (RWF)', 'TOTAL (RWF)'];

  drawBox(pdf, tableX, y, contentW, tableH);

  // Header row
  pdf.setFillColor(...GREEN);
  pdf.rect(tableX, y, contentW, headerH, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(5.5);
  pdf.setTextColor(255, 255, 255);
  headers.forEach((label, i) => {
    const tx = cellTextX(i, colPositions, colWidths, cellAligns[i]);
    pdf.text(label, tx, y + 5.2, { align: cellAligns[i] });
  });

  let ry = y + headerH;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(6.5);
  pdf.setTextColor(...MUTED);

  if (lines.length === 0) {
    pdf.setFillColor(255, 255, 255);
    pdf.rect(tableX, ry, contentW, rowH, 'F');
    pdf.text('No transactions for this period', tableX + contentW / 2, ry + 4.5, { align: 'center' });
    ry += rowH;
  } else {
    lines.forEach((line, index) => {
      pdf.setFillColor(index % 2 === 1 ? 247 : 255, index % 2 === 1 ? 247 : 255, index % 2 === 1 ? 247 : 255);
      pdf.rect(tableX, ry, contentW, rowH, 'F');
      const cells = [
        String(index + 1),
        line.periodLabel,
        line.mineralName,
        fmtInvoiceNum(line.quantity, 1),
        fmtInvoiceNum(line.unitPrice),
        fmtInvoiceNum(line.totalAmount),
      ];
      cells.forEach((cell, i) => {
        const align = cellAligns[i];
        const tx = cellTextX(i, colPositions, colWidths, align);
        const maxW = colWidths[i] - 4;
        const text = pdf.splitTextToSize(String(cell), maxW);
        pdf.text(text[0] || '', tx, ry + 4.5, { align });
      });
      ry += rowH;
    });
  }

  // Grand total row
  pdf.setFillColor(239, 239, 239);
  pdf.rect(tableX, ry, contentW, rowH, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(6.5);
  pdf.setTextColor(...INK);
  pdf.text('Grand Total', cellTextX(0, colPositions, colWidths, 'left', 2), ry + 4.5);
  pdf.text(
    fmtInvoiceNum(totalWeight, 1),
    cellTextX(3, colPositions, colWidths, 'right'),
    ry + 4.5,
    { align: 'right' }
  );
  pdf.text(
    fmtInvoiceNum(totalDue),
    cellTextX(5, colPositions, colWidths, 'right'),
    ry + 4.5,
    { align: 'right' }
  );

  const grandRowY = ry;
  drawTableGrid(pdf, colPositions, y, tableH, headerH, rowH, grandRowY);
  pdf.setDrawColor(154, 154, 154);
  pdf.setLineWidth(0.22);
  pdf.line(tableX, grandRowY, tableX + contentW, grandRowY);

  y += tableH + 4;

  // Amount in words
  const wordsH = 10;
  drawBox(pdf, margin, y, contentW, wordsH);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(...INK);
  pdf.text('Amount In Words:', margin + 3, y + 4);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(...MUTED);
  const wordLines = pdf.splitTextToSize(words, contentW - 38);
  pdf.text(wordLines, margin + 32, y + 4);
  y += wordsH + 3;

  // Payment terms
  const termsH = 9;
  drawBox(pdf, margin, y, contentW, termsH);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(...INK);
  pdf.text('Payment Terms:', margin + 3, y + 5);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(...MUTED);
  pdf.text(`Payment due within ${paymentTermsDays} days from Invoice date.`, margin + 30, y + 5);
  y += termsH + 4;

  // Signature (bottom right)
  const sigW = 58;
  const sigH = 26;
  const sigX = pageW - margin - sigW;
  drawBox(pdf, sigX, y, sigW, sigH);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7.5);
  pdf.setTextColor(...INK);
  pdf.text('Authorized Signature', sigX + 3, y + 5);
  pdf.setDrawColor(51, 51, 51);
  pdf.line(sigX + 3, y + 14, sigX + sigW - 3, y + 14);
  pdf.setFont('helvetica', 'bold');
  pdf.text(executiveSecretary, sigX + 3, y + 19);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.text(executiveTitle, sigX + 3, y + 23);

  // Footer pinned near bottom
  const footerY = pageH - margin - 14;
  pdf.setDrawColor(51, 51, 51);
  pdf.setLineWidth(0.3);
  pdf.line(margin, footerY, pageW - margin, footerY);

  pdf.setFontSize(6);
  pdf.setTextColor(...MUTED);
  pdf.setFont('helvetica', 'bold');
  pdf.text('Address:', margin, footerY + 4);
  pdf.setFont('helvetica', 'normal');
  pdf.text(contactAddress, margin + 14, footerY + 4);
  pdf.setFont('helvetica', 'bold');
  pdf.text('Phone:', margin, footerY + 8);
  pdf.setFont('helvetica', 'normal');
  pdf.text(contactPhone, margin + 12, footerY + 8);

  pdf.setFont('helvetica', 'bold');
  pdf.text('Email:', pageW - margin - 50, footerY + 4);
  pdf.setFont('helvetica', 'normal');
  pdf.text(contactEmail, pageW - margin - 38, footerY + 4);
  pdf.setFont('helvetica', 'bold');
  pdf.text('Website:', pageW - margin - 50, footerY + 8);
  pdf.setFont('helvetica', 'normal');
  pdf.text(contactWebsite, pageW - margin - 38, footerY + 8);

  pdf.setFontSize(6);
  pdf.text('Page 1 of 1', pageW - margin, pageH - margin, { align: 'right' });

  return pdf;
}

export async function downloadInvoicePdf(invoiceData, filename) {
  const pdf = await buildInvoicePdfDocument(invoiceData);
  pdf.save(filename || buildInvoicePdfFilename(invoiceData));
}

export async function printInvoicePdf(invoiceData) {
  const pdf = await buildInvoicePdfDocument(invoiceData);
  pdf.autoPrint({ variant: 'non-conform' });
  const blobUrl = pdf.output('bloburl');
  const win = window.open(blobUrl, '_blank');
  if (!win) {
    pdf.save(buildInvoicePdfFilename(invoiceData));
  }
}

export { buildInvoicePdfFilename };

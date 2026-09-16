import { jsPDF } from 'jspdf';
import {
  drawClearancePdfFooter,
  drawClearancePdfHeader,
  drawExecutiveSecretarySignature,
  drawInlineField,
  formatPdfDate,
  getKigaliTodayIso,
} from './clearancePdfShared';

function sanitizeFilename(name) {
  return String(name || 'travel-clearance')
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 80);
}

export function computeTravelDays(departureDate, returnDate) {
  if (!departureDate || !returnDate) return 0;
  const start = new Date(`${departureDate}T12:00:00`);
  const end = new Date(`${returnDate}T12:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 0;
  const diff = Math.round((end - start) / (24 * 60 * 60 * 1000));
  return diff + 1;
}

export async function generateTravelClearancePdf(form, options = {}) {
  const doneAtKigaliOn = options.doneAtKigaliOn || getKigaliTodayIso();
  const status = options.status || 'PENDING';
  const reviewerName = options.reviewerName || '';
  const reviewedAt = options.reviewedAt || '';
  const rejectionReason = options.rejectionReason || '';

  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const { margin, contentWidth, startY } = await drawClearancePdfHeader(doc, 'TRAVEL CLEARANCE FORM');

  let y = startY;
  y = drawInlineField(doc, 'Name', form.name, margin, y, contentWidth);
  y = drawInlineField(doc, 'Title', form.title, margin, y, contentWidth);
  y = drawInlineField(doc, 'Authorized to travel to', form.authorizedDestination, margin, y, contentWidth);
  y = drawInlineField(doc, 'Purpose', form.purpose, margin, y, contentWidth);
  y = drawInlineField(doc, 'Sponsor', form.sponsor, margin, y, contentWidth);
  y = drawInlineField(doc, 'Departure Date', formatPdfDate(form.departureDate), margin, y, contentWidth);
  y = drawInlineField(doc, 'Date of Return', formatPdfDate(form.returnDate), margin, y, contentWidth);
  y = drawInlineField(doc, 'Days', String(form.days ?? computeTravelDays(form.departureDate, form.returnDate)), margin, y, contentWidth);

  y += 4;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(10);
  doc.setTextColor(40, 40, 40);
  doc.text(`Done at Kigali on ${formatPdfDate(doneAtKigaliOn)}`, margin, y);
  y = drawExecutiveSecretarySignature(doc, margin, y);

  if (status && status !== 'PENDING') {
    y += 12;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(status === 'APPROVED' ? 22 : 160, status === 'APPROVED' ? 120 : 40, status === 'APPROVED' ? 60 : 40);
    doc.text(`Status: ${status}`, margin, y);
    if (reviewerName) {
      y += 7;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(60, 60, 60);
      doc.text(`Reviewed by: ${reviewerName}${reviewedAt ? ` on ${formatPdfDate(reviewedAt)}` : ''}`, margin, y);
    }
    if (status === 'REJECTED' && rejectionReason) {
      y += 7;
      doc.text(`Reason: ${rejectionReason}`, margin, y);
    }
  }

  drawClearancePdfFooter(doc, y, 'Official travel clearance request — Rwanda Mining Association');

  const fileName = `${sanitizeFilename(form.name || 'travel-clearance')}.pdf`;
  const blob = doc.output('blob');
  const dataUri = doc.output('datauristring');
  const comma = dataUri.indexOf(',');
  const pdfBase64 = comma >= 0 ? dataUri.slice(comma + 1) : dataUri;

  return {
    blob,
    pdfBase64,
    fileName,
    contentType: 'application/pdf',
    doneAtKigaliOn,
  };
}

export async function downloadTravelClearanceFormPdf(form, options = {}) {
  const { blob, fileName } = await generateTravelClearancePdf(form, options);
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

import { jsPDF } from 'jspdf';
import {
  drawClearancePdfFooter,
  drawClearancePdfHeader,
  drawExecutiveSecretarySignature,
  drawInlineField,
  formatPdfDate,
  getKigaliTodayIso,
} from './clearancePdfShared';

const LEAVE_TYPE_LABELS = {
  ANNUAL: 'Annual leave',
  SICK: 'Sick leave',
  MATERNITY: 'Maternity leave',
  PATERNITY: 'Paternity leave',
  COMPASSIONATE: 'Compassionate leave',
  UNPAID: 'Unpaid leave',
  STUDY: 'Study leave',
  OTHER: 'Other',
};

function sanitizeFilename(name) {
  return String(name || 'leave-clearance')
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 80);
}

function formatLeaveType(value) {
  if (!value) return '—';
  return LEAVE_TYPE_LABELS[value] || String(value).replace(/_/g, ' ');
}

export function computeLeaveDays(startDate, endDate) {
  if (!startDate || !endDate) return 0;
  const start = new Date(`${startDate}T12:00:00`);
  const end = new Date(`${endDate}T12:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 0;
  const diff = Math.round((end - start) / (24 * 60 * 60 * 1000));
  return diff + 1;
}

export async function generateLeaveClearancePdf(form, options = {}) {
  const doneAtKigaliOn = options.doneAtKigaliOn || getKigaliTodayIso();
  const status = options.status || 'PENDING';
  const reviewerName = options.reviewerName || '';
  const reviewedAt = options.reviewedAt || '';
  const rejectionReason = options.rejectionReason || '';

  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const { margin, contentWidth, startY } = await drawClearancePdfHeader(doc, 'LEAVE CLEARANCE FORM');

  let y = startY;
  y = drawInlineField(doc, 'Name', form.name, margin, y, contentWidth);
  y = drawInlineField(doc, 'Title', form.title, margin, y, contentWidth);
  if (form.department) {
    y = drawInlineField(doc, 'Department / Unit', form.department, margin, y, contentWidth);
  }
  y = drawInlineField(doc, 'Type of leave', formatLeaveType(form.leaveType), margin, y, contentWidth);
  y = drawInlineField(doc, 'Reason', form.reason, margin, y, contentWidth);
  y = drawInlineField(doc, 'Start date', formatPdfDate(form.startDate), margin, y, contentWidth);
  y = drawInlineField(doc, 'End date', formatPdfDate(form.endDate), margin, y, contentWidth);
  if (form.resumptionDate) {
    y = drawInlineField(doc, 'Resumption date', formatPdfDate(form.resumptionDate), margin, y, contentWidth);
  }
  y = drawInlineField(doc, 'Days', String(form.days ?? computeLeaveDays(form.startDate, form.endDate)), margin, y, contentWidth);
  y = drawInlineField(doc, 'Relieving officer', form.relievingOfficer, margin, y, contentWidth);
  if (form.handoverNotes) {
    y = drawInlineField(doc, 'Handover notes', form.handoverNotes, margin, y, contentWidth);
  }
  if (form.contactPhone) {
    y = drawInlineField(doc, 'Contact phone', form.contactPhone, margin, y, contentWidth);
  }
  if (form.contactAddress) {
    y = drawInlineField(doc, 'Address while on leave', form.contactAddress, margin, y, contentWidth);
  }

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

  drawClearancePdfFooter(doc, y, 'Official leave clearance request — Rwanda Mining Association');

  const fileName = `${sanitizeFilename(form.name || 'leave-clearance')}.pdf`;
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

export async function downloadLeaveClearanceFormPdf(form, options = {}) {
  const { blob, fileName } = await generateLeaveClearancePdf(form, options);
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

export { LEAVE_TYPE_LABELS, formatLeaveType };

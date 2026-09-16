export const ORG_NAME = 'Rwanda Mining Association';
export const ORG_ADDRESS = 'Kicukiro, KN3, Silverback Mall, 2nd Floor';
export const ORG_CONTACT = 'info@rma.org.rw  |  www.rma.org.rw';

export function getLogoUrl() {
  if (typeof window === 'undefined') return '';
  const base = process.env.PUBLIC_URL || '';
  return `${window.location.origin}${base}/rma.png`;
}

export async function loadImageAsDataUrl(src) {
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

function isLogoBackgroundPixel(r, g, b, a) {
  if (a < 16) return true;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max <= 95 && max - min <= 20) return true;
  return r <= 70 && g <= 70 && b <= 70;
}

/** Downscale logo, remove dark PNG background, return compact PNG for PDF embedding. */
export async function loadCompactLogoDataUrl(src, maxSize = 256) {
  const raw = await loadImageAsDataUrl(src);
  if (!raw || typeof document === 'undefined') return '';

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height, 1));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        resolve('');
        return;
      }

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      try {
        const imageData = ctx.getImageData(0, 0, width, height);
        const { data } = imageData;
        for (let i = 0; i < data.length; i += 4) {
          if (isLogoBackgroundPixel(data[i], data[i + 1], data[i + 2], data[i + 3])) {
            data[i] = 255;
            data[i + 1] = 255;
            data[i + 2] = 255;
            data[i + 3] = 255;
          }
        }
        ctx.putImageData(imageData, 0, 0);
      } catch {
        // If pixel access fails, keep the white-backed draw only.
      }

      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve('');
    img.src = raw;
  });
}

/** Label and value on one line: "Name: maliki ntwali" */
export function drawInlineField(doc, label, value, x, y, width) {
  const lineHeight = 5;
  const labelText = String(label || '').trim().endsWith(':') ? String(label).trim() : `${String(label || '').trim()}:`;
  const valueText = String(value || '—').replace(/\r?\n+/g, ' ').trim();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(60, 60, 60);
  doc.text(labelText, x, y);

  const labelWidth = doc.getTextWidth(labelText);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(20, 20, 20);
  const lines = doc.splitTextToSize(valueText, Math.max(20, width - labelWidth));
  doc.text(lines, x + labelWidth, y);

  return y + Math.max(1, lines.length) * lineHeight + 4;
}

export function formatPdfDate(input) {
  if (!input) return '—';
  const d = new Date(`${String(input).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(input).slice(0, 10);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
}

export function getKigaliTodayIso() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Kigali',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export async function drawClearancePdfHeader(doc, formTitle) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 18;
  const contentWidth = pageWidth - margin * 2;

  const logoDataUrl = await loadCompactLogoDataUrl(getLogoUrl());
  const logoOffset = logoDataUrl ? 22 : 0;

  if (logoDataUrl) {
    doc.addImage(logoDataUrl, 'PNG', margin, 12, 18, 18);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(20, 20, 20);
  doc.text(ORG_NAME, margin + logoOffset, 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90, 90, 90);
  doc.text(ORG_ADDRESS, margin + logoOffset, 24);
  doc.text(ORG_CONTACT, margin + logoOffset, 29);

  doc.setDrawColor(180, 180, 180);
  doc.line(margin, 34, pageWidth - margin, 34);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(20, 20, 20);
  doc.text(formTitle, pageWidth / 2, 44, { align: 'center' });

  return { margin, contentWidth, startY: 56 };
}

/** Signature block for Executive Secretary under "Done at …". */
export function drawExecutiveSecretarySignature(doc, margin, startY) {
  let y = startY + 18;
  const lineWidth = 55;
  doc.setDrawColor(40, 40, 40);
  doc.setLineWidth(0.35);
  doc.line(margin, y, margin + lineWidth, y);

  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(20, 20, 20);
  doc.text('Deus Kayitakirwa', margin, y);

  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(60, 60, 60);
  doc.text('Executive Secretary', margin, y);

  return y;
}

export function drawClearancePdfFooter(doc, y, footerText) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 18;
  const footerY = Math.max(y + 20, 230);

  doc.setDrawColor(180, 180, 180);
  doc.line(margin, footerY, pageWidth - margin, footerY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(120, 120, 120);
  doc.text(footerText, pageWidth / 2, footerY + 6, { align: 'center' });

  return footerY;
}

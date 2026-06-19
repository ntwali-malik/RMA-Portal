const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function formatInvoiceDate(input) {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
}

export function formatMonthLabel(monthStr) {
  if (!monthStr) return '';
  const [year, m] = monthStr.split('-');
  return `${MONTH_NAMES[parseInt(m, 10) - 1] || m} ${year}`;
}

/** e.g. "1-31 May 2026" */
export function formatBillingPeriodRange(monthStr) {
  if (!monthStr) return '—';
  const [year, m] = monthStr.split('-');
  const monthIndex = parseInt(m, 10) - 1;
  if (!year || monthIndex < 0 || monthIndex > 11) return monthStr;
  const lastDay = new Date(Number(year), monthIndex + 1, 0).getDate();
  const monthName = MONTH_NAMES[monthIndex];
  return `1-${lastDay} ${monthName} ${year}`;
}

export function fmtInvoiceNum(n, decimals = 0) {
  return Number(n).toLocaleString('en-RW', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function numberToWords(num) {
  if (num === 0) return 'zero';
  const ones = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  const teens = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const scales = ['', 'thousand', 'million'];

  function convertHundreds(n) {
    let result = '';
    if (n >= 100) {
      result += `${ones[Math.floor(n / 100)]} hundred `;
      n %= 100;
    }
    if (n >= 20) {
      result += `${tens[Math.floor(n / 10)]} `;
      n %= 10;
    } else if (n >= 10) {
      result += `${teens[n - 10]} `;
      return result;
    }
    if (n > 0) result += `${ones[n]} `;
    return result;
  }

  let result = '';
  let scaleIndex = 0;
  let n = Math.floor(num);
  while (n > 0) {
    const chunk = n % 1000;
    if (chunk !== 0) {
      result = `${convertHundreds(chunk)}${scales[scaleIndex]} ${result}`;
    }
    n = Math.floor(n / 1000);
    scaleIndex += 1;
  }
  return result.trim();
}

export function amountInWordsFromTotal(total, preset) {
  if (preset) return preset;
  const amount = Math.floor(Number(total) || 0);
  const words = numberToWords(amount);
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} Rwandan Francs Only`;
}

export function normalizeInvoiceLines(transactions = [], month) {
  const periodLabel = formatBillingPeriodRange(month);
  let grandTotal = 0;
  let totalWeight = 0;

  const lines = transactions
    .map((tx) => {
      const quantity = Number(tx.quantity) || 0;
      const unitPrice = Number(tx.unitPrice) || 0;
      const totalAmount = Number(tx.totalAmount) || quantity * unitPrice;
      grandTotal += totalAmount;
      totalWeight += quantity;
      return {
        id: tx.id,
        periodLabel,
        mineralName: tx.mineralName || '—',
        quantity,
        unitPrice,
        totalAmount,
      };
    })
    .sort((a, b) => String(a.mineralName).localeCompare(String(b.mineralName)));

  return { lines, grandTotal, totalWeight };
}

export function buildInvoicePdfFilename(invoiceData) {
  const trader = String(invoiceData?.traderName || 'invoice')
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 40);
  const month = String(invoiceData?.month || 'month').replace(/[^\d-]/g, '');
  const ref = String(invoiceData?.invoiceReference || '')
    .replace(/[^\w/-]/g, '')
    .replace(/\//g, '_');
  return ref ? `RMA_${ref}.pdf` : `RMA_Invoice_${trader}_${month}.pdf`;
}

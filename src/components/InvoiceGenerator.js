import { forwardRef, useMemo } from 'react';
import {
  amountInWordsFromTotal,
  formatInvoiceDate,
  formatMonthLabel,
  fmtInvoiceNum,
  normalizeInvoiceLines,
} from '../utils/invoiceFormat';
import { buildInvoicePdfFilename, downloadInvoicePdf, printInvoicePdf } from '../utils/invoicePdfExport';
import './invoiceGenerator.css';

const InvoiceGenerator = forwardRef(function InvoiceGenerator({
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
}, ref) {
  const { lines, grandTotal, totalWeight } = useMemo(
    () => normalizeInvoiceLines(transactions, month),
    [transactions, month]
  );

  const totalDue = Number(grandTotalRwf ?? grandTotal) || 0;
  const periodLabel = formatMonthLabel(month);
  const invoiceNo =
    invoiceReference || `INV/RMA/${new Date().getFullYear()}/${String(new Date().getMonth() + 1).padStart(2, '0')}/001`;
  const issueDate = formatInvoiceDate(generatedDate);
  const totalInWords = amountInWordsFromTotal(totalDue, amountInWords);

  return (
    <div className="rma-invoice" ref={ref}>
      <div className="rma-invoice-sheet">
        <header className="rma-inv-header">
          <div className="rma-inv-header-logo">
            <img src={`${process.env.PUBLIC_URL}/rma.png`} alt="RMA" className="rma-inv-logo-rma" />
          </div>
          <div className="rma-inv-header-title">
            <h1>{organizationName}</h1>
            <p>Official Monthly Trading Invoice</p>
          </div>
          <div className="rma-inv-header-logo rma-inv-header-logo--right">
            <img src={`${process.env.PUBLIC_URL}/psf.png`} alt="PSF" className="rma-inv-logo-psf" />
          </div>
        </header>

        <div className="rma-inv-rule" aria-hidden />

        <section className="rma-inv-box rma-inv-meta">
          <h2>INVOICE</h2>
          <p><strong>Invoice No:</strong> {invoiceNo}</p>
          <p><strong>Date:</strong> {issueDate}</p>
          {month ? <p><strong>Period:</strong> {periodLabel}</p> : null}
        </section>

        <div className="rma-inv-columns">
          <section className="rma-inv-box">
            <h3>Bill To</h3>
            <p><strong>Name:</strong> {traderName || '—'}</p>
            {traderTin ? <p><strong>TIN:</strong> {traderTin}</p> : null}
            {traderPhone ? <p><strong>Phone:</strong> {traderPhone}</p> : null}
            {traderEmail ? <p><strong>Email:</strong> {traderEmail}</p> : null}
          </section>
          <section className="rma-inv-box">
            <h3>Payment Details</h3>
            <p><strong>Account:</strong> {accountName}</p>
            <p><strong>Account No:</strong> {accountNumber}</p>
            <p><strong>Bank:</strong> {bankName}</p>
          </section>
        </div>

        <div className="rma-inv-table-wrap">
          <table className="rma-inv-table">
            <colgroup>
              <col className="col-idx" />
              <col className="col-period" />
              <col className="col-mineral" />
              <col className="col-num" />
              <col className="col-num" />
              <col className="col-num" />
            </colgroup>
            <thead>
              <tr>
                <th className="idx">#</th>
                <th>Period</th>
                <th>Mineral</th>
                <th className="num">Weight (Kg)</th>
                <th className="num">Price/Kg (Rwf)</th>
                <th className="num">Total (Rwf)</th>
              </tr>
            </thead>
            <tbody>
              {lines.length === 0 ? (
                <tr>
                  <td colSpan={6} className="rma-inv-empty">No transactions for this period</td>
                </tr>
              ) : (
                lines.map((line, index) => (
                  <tr key={line.id || `line-${index}`}>
                    <td className="idx">{index + 1}</td>
                    <td>{line.periodLabel}</td>
                    <td>{line.mineralName}</td>
                    <td className="num">{fmtInvoiceNum(line.quantity, 1)}</td>
                    <td className="num">{fmtInvoiceNum(line.unitPrice)}</td>
                    <td className="num">{fmtInvoiceNum(line.totalAmount)}</td>
                  </tr>
                ))
              )}
            </tbody>
            {lines.length > 0 ? (
              <tfoot>
                <tr className="rma-inv-grand-row">
                  <td colSpan={3} className="grand-label">Grand Total</td>
                  <td className="num grand-val">{fmtInvoiceNum(totalWeight, 1)}</td>
                  <td className="num grand-empty" aria-hidden="true">{'\u00a0'}</td>
                  <td className="num grand-val">{fmtInvoiceNum(totalDue)}</td>
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>

        <section className="rma-inv-box rma-inv-words">
          <p><strong>Amount In Words:</strong> {totalInWords}</p>
        </section>

        <section className="rma-inv-box rma-inv-terms">
          <p>
            <strong>Payment Terms:</strong> Payment due within {paymentTermsDays} days from Invoice date.
          </p>
        </section>

        <div className="rma-inv-signature-wrap">
          <section className="rma-inv-box rma-inv-signature">
            <p className="sig-label">Authorized Signature</p>
            <div className="sig-line" />
            <p className="sig-name">{executiveSecretary}</p>
            <p className="sig-title">{executiveTitle}</p>
          </section>
        </div>

        <footer className="rma-inv-footer">
          <div className="rma-inv-footer-rule" aria-hidden />
          <div className="rma-inv-footer-grid">
            <div className="rma-inv-footer-col">
              <p><strong>Address:</strong> {contactAddress}</p>
              <p><strong>Phone:</strong> {contactPhone}</p>
            </div>
            <div className="rma-inv-footer-col rma-inv-footer-col--right">
              <p><strong>Email:</strong> {contactEmail}</p>
              <p><strong>Website:</strong> {contactWebsite}</p>
            </div>
          </div>
          <p className="rma-inv-page">Page 1 of 1</p>
        </footer>
      </div>
    </div>
  );
});

InvoiceGenerator.displayName = 'InvoiceGenerator';

export default InvoiceGenerator;
export { buildInvoicePdfFilename, downloadInvoicePdf, printInvoicePdf };

export function useInvoicePrint() {
  return { downloadInvoicePdf, printInvoicePdf };
}

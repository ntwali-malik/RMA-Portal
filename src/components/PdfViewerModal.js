import { useEffect } from 'react';
import './pdfViewerModal.css';

export default function PdfViewerModal({
  title,
  fileName,
  blobUrl,
  loading = false,
  error = '',
  onClose,
  onDownload,
}) {
  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'Escape') onClose?.();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  function openInNewTab() {
    if (!blobUrl) return;
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
  }

  return (
    <div className="pdf-viewer-overlay" role="presentation" onClick={onClose}>
      <div
        className="pdf-viewer-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title || 'PDF viewer'}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="pdf-viewer-head">
          <div className="pdf-viewer-head-text">
            <h2>{title || 'Geology report'}</h2>
            {fileName ? <p>{fileName}</p> : null}
          </div>
          <button type="button" className="pdf-viewer-close" onClick={onClose} aria-label="Close viewer">
            ×
          </button>
        </header>

        <div className="pdf-viewer-toolbar">
          <button type="button" className="btn-secondary" onClick={openInNewTab} disabled={!blobUrl || loading}>
            Open in new tab
          </button>
          <button type="button" className="btn-secondary" onClick={onDownload} disabled={!blobUrl || loading}>
            Download
          </button>
        </div>

        <div className="pdf-viewer-body">
          {loading ? <p className="pdf-viewer-status">Loading report…</p> : null}
          {error ? <p className="pdf-viewer-error" role="alert">{error}</p> : null}
          {!loading && !error && blobUrl ? (
            <iframe
              title={fileName || 'PDF report'}
              src={blobUrl}
              className="pdf-viewer-frame"
            />
          ) : null}
          {!loading && !error && !blobUrl ? (
            <p className="pdf-viewer-status">No report to display.</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

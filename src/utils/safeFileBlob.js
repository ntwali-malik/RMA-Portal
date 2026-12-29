const PDF_MAGIC = '%PDF-';

/**
 * Re-labels a downloaded file by what it really contains, not by what the server says.
 * A real PDF opens as a PDF; anything else becomes a plain download, so a web page or
 * script uploaded as a "PDF" can never run inside the portal.
 * @param {Blob} blob
 * @returns {Promise<Blob>}
 */
export async function asSafePdfBlob(blob) {
  const head = new Uint8Array(await blob.slice(0, 1024).arrayBuffer());
  let text = '';
  for (let i = 0; i < head.length; i += 1) text += String.fromCharCode(head[i]);
  const type = text.includes(PDF_MAGIC) ? 'application/pdf' : 'application/octet-stream';
  return new Blob([blob], { type });
}

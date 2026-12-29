package rma.project.rma.util;

import java.nio.charset.StandardCharsets;
import org.springframework.http.ContentDisposition;
import org.springframework.http.MediaType;
import org.springframework.util.StringUtils;

/**
 * Checks uploaded files by their content, never by the type the browser claims.
 * Stops a page or script being uploaded as a "PDF" and then opened on the portal's own address.
 */
public final class UploadedFiles {

	private static final byte[] PDF_MAGIC = "%PDF-".getBytes(StandardCharsets.US_ASCII);

	private UploadedFiles() {
	}

	/** True when the bytes start like a PDF file. */
	public static boolean isPdf(byte[] data) {
		if (data == null || data.length < PDF_MAGIC.length) {
			return false;
		}
		// Some PDF writers put a few bytes of junk before the header; the PDF spec allows up to 1024.
		int limit = Math.min(data.length - PDF_MAGIC.length, 1024);
		for (int start = 0; start <= limit; start++) {
			if (matchesAt(data, start)) {
				return true;
			}
		}
		return false;
	}

	/** Returns the stored type for an upload, or rejects it when it is not a real PDF. */
	public static String requirePdf(byte[] data) {
		if (!isPdf(data)) {
			throw new IllegalArgumentException("The file must be a PDF document");
		}
		return MediaType.APPLICATION_PDF_VALUE;
	}

	/** The type to serve stored bytes as: PDF only when the bytes really are a PDF. */
	public static MediaType downloadType(byte[] data) {
		return isPdf(data) ? MediaType.APPLICATION_PDF : MediaType.APPLICATION_OCTET_STREAM;
	}

	/** A Content-Disposition header value that always downloads, with a safely encoded file name. */
	public static String attachmentHeader(String fileName, String fallback) {
		String name = StringUtils.hasText(fileName) ? fileName.trim() : fallback;
		name = name.replaceAll("[\\r\\n\"\\\\/]", "_");
		return ContentDisposition.attachment().filename(name, StandardCharsets.UTF_8).build().toString();
	}

	private static boolean matchesAt(byte[] data, int start) {
		for (int i = 0; i < PDF_MAGIC.length; i++) {
			if (data[start + i] != PDF_MAGIC[i]) {
				return false;
			}
		}
		return true;
	}
}

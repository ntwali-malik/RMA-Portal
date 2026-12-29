package rma.project.rma.util;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

class UploadedFilesTest {

	private static byte[] bytes(String s) {
		return s.getBytes(StandardCharsets.ISO_8859_1);
	}

	@Test
	void acceptsRealPdfAndRejectsPagesCalledPdf() {
		assertThat(UploadedFiles.requirePdf(bytes("%PDF-1.7\n%\u00e2\u00e3"))).isEqualTo("application/pdf");
		assertThat(UploadedFiles.isPdf(bytes("\n\n%PDF-1.4"))).isTrue();
		assertThatThrownBy(() -> UploadedFiles.requirePdf(bytes("<html><script>alert(1)</script>")))
				.isInstanceOf(IllegalArgumentException.class)
				.hasMessage("The file must be a PDF document");
		assertThatThrownBy(() -> UploadedFiles.requirePdf(new byte[0])).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> UploadedFiles.requirePdf(null)).isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void oldStoredFilesThatAreNotPdfDownloadAsPlainFiles() {
		assertThat(UploadedFiles.downloadType(bytes("%PDF-1.7"))).isEqualTo(MediaType.APPLICATION_PDF);
		assertThat(UploadedFiles.downloadType(bytes("<svg onload=alert(1)>"))).isEqualTo(MediaType.APPLICATION_OCTET_STREAM);
	}

	@Test
	void fileNameCannotBreakTheHeader() {
		String header = UploadedFiles.attachmentHeader("re\"port\r\nSet-Cookie: x.pdf", "document.pdf");
		assertThat(header).startsWith("attachment;").doesNotContain("\r").doesNotContain("\n");
		assertThat(UploadedFiles.attachmentHeader("  ", "document.pdf")).contains("document.pdf");
	}
}

package rma.project.rma.notification;

import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import rma.project.rma.config.AppProperties;
import rma.project.rma.entity.Invoice;
import rma.project.rma.entity.Member;

@Service
@RequiredArgsConstructor
@Slf4j
public class InvoiceNotificationService {

	private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("d MMMM yyyy", Locale.ENGLISH);

	private final AppProperties appProperties;
	private final ObjectProvider<JavaMailSender> javaMailSender;

	public void notifyInvoiceIssued(Invoice invoice) {
		if (invoice == null || invoice.getTrader() == null) {
			return;
		}
		Member trader = invoice.getTrader();
		if (!StringUtils.hasText(trader.getEmail())) {
			log.warn("Invoice {} issued but trader {} has no email", invoice.getInvoiceReference(), trader.getId());
			return;
		}
		try {
			sendInvoiceIssuedEmail(trader, invoice);
		} catch (Exception ex) {
			log.error("Failed to send invoice issued email for {}", invoice.getInvoiceReference(), ex);
		}
	}

	private void sendInvoiceIssuedEmail(Member trader, Invoice invoice) {
		JavaMailSender sender = javaMailSender.getIfAvailable();
		if (sender == null) {
			log.warn("Invoice issued email skipped (JavaMailSender not configured) for {}", invoice.getInvoiceReference());
			return;
		}
		if (!StringUtils.hasText(appProperties.mail().from())) {
			log.warn("Invoice issued email skipped (app.mail.from not set) for {}", invoice.getInvoiceReference());
			return;
		}

		String company = trader.getCompanyName() != null ? trader.getCompanyName() : "Mineral trader";
		String reference = invoice.getInvoiceReference() != null ? invoice.getInvoiceReference() : "invoice";
		String month = invoice.getBillingMonth() != null ? invoice.getBillingMonth() : "";
		String amount = formatRwf(invoice.getAmountDue());
		String dueDate = invoice.getDueDate() != null ? invoice.getDueDate().format(DATE_FMT) : "—";

		String body = """
				Dear %s,

				Your monthly trading invoice has been issued by Rwanda Mining Association.

				Invoice reference: %s
				Billing period: %s
				Amount due: %s RWF
				Due date: %s

				Please sign in to your RMA portal to view the invoice and submit your payment.

				Rwanda Mining Association
				info@rma.org.rw
				""".formatted(company, reference, month, amount, dueDate);

		SimpleMailMessage message = new SimpleMailMessage();
		message.setFrom(appProperties.mail().from());
		message.setTo(trader.getEmail().trim());
		message.setSubject("RMA invoice issued — " + reference);
		message.setText(body);
		sender.send(message);
		log.info("Sent invoice issued email to {} for {}", trader.getEmail(), reference);
	}

	private static String formatRwf(BigDecimal amount) {
		if (amount == null) {
			return "0";
		}
		NumberFormat fmt = NumberFormat.getNumberInstance(Locale.US);
		fmt.setMaximumFractionDigits(0);
		fmt.setMinimumFractionDigits(0);
		return fmt.format(amount);
	}
}

package rma.project.rma.controller;

import static rma.project.rma.security.RoleExpressions.INVOICE_READ_ACCESS;

import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import rma.project.rma.dto.InvoiceMonthlySummaryResponse;
import rma.project.rma.dto.InvoicePaymentResponse;
import rma.project.rma.dto.InvoiceReceivablesSummaryResponse;
import rma.project.rma.dto.InvoiceRecordResponse;
import rma.project.rma.dto.PendingInvoicePaymentResponse;
import rma.project.rma.dto.RecordInvoicePaymentRequest;
import rma.project.rma.dto.RejectInvoicePaymentRequest;
import rma.project.rma.dto.TraderInvoiceResponse;
import rma.project.rma.entity.InvoiceStatus;
import rma.project.rma.security.UserPrincipal;
import rma.project.rma.service.InvoiceService;

@RestController
@RequestMapping("/api/v1/invoices")
@RequiredArgsConstructor
public class InvoiceController {

	private final InvoiceService invoiceService;

	@GetMapping
	@PreAuthorize(INVOICE_READ_ACCESS)
	public List<InvoiceRecordResponse> list(
			@RequestParam(required = false) String month,
			@RequestParam(required = false) InvoiceStatus status) {
		return invoiceService.listInvoices(month, status);
	}

	@GetMapping("/summary")
	@PreAuthorize(INVOICE_READ_ACCESS)
	public InvoiceMonthlySummaryResponse summary(@RequestParam String month) {
		return invoiceService.monthlySummary(month);
	}

	@GetMapping("/receivables-summary")
	@PreAuthorize(INVOICE_READ_ACCESS)
	public InvoiceReceivablesSummaryResponse receivablesSummary(@RequestParam(required = false) String month) {
		return invoiceService.receivablesSummary(month);
	}

	@GetMapping("/payments/pending")
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public List<PendingInvoicePaymentResponse> pendingTraderPayments() {
		return invoiceService.listPendingTraderPayments();
	}

	@PostMapping("/payments/{paymentId}/confirm")
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public InvoicePaymentResponse confirmTraderPayment(
			@PathVariable Long paymentId, @AuthenticationPrincipal UserPrincipal principal) {
		return invoiceService.confirmTraderPayment(paymentId, principal);
	}

	@PostMapping("/payments/{paymentId}/reject")
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public InvoicePaymentResponse rejectTraderPayment(
			@PathVariable Long paymentId,
			@RequestBody(required = false) RejectInvoicePaymentRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return invoiceService.rejectTraderPayment(paymentId, request, principal);
	}

	@GetMapping("/my")
	@PreAuthorize("hasRole('MTRADER')")
	public List<InvoiceRecordResponse> myInvoices(@AuthenticationPrincipal UserPrincipal principal) {
		return invoiceService.listMyInvoices(principal);
	}

	@GetMapping("/my/{id}")
	@PreAuthorize("hasRole('MTRADER')")
	public InvoiceRecordResponse myInvoice(
			@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return invoiceService.getMyInvoice(id, principal);
	}

	@GetMapping("/{id}")
	@PreAuthorize(INVOICE_READ_ACCESS)
	public InvoiceRecordResponse get(@PathVariable Long id) {
		return invoiceService.getInvoice(id);
	}

	@GetMapping("/traders/{traderId}")
	@PreAuthorize(INVOICE_READ_ACCESS)
	public TraderInvoiceResponse traderInvoice(
			@PathVariable Long traderId, @RequestParam String month) {
		return invoiceService.traderInvoice(traderId, month);
	}

	@PostMapping("/traders/{traderId}/issue")
	@ResponseStatus(HttpStatus.CREATED)
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public InvoiceRecordResponse issue(
			@PathVariable Long traderId,
			@RequestParam String month,
			@AuthenticationPrincipal UserPrincipal principal) {
		return invoiceService.issueInvoice(traderId, month, principal);
	}

	@PostMapping("/{id}/payments")
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public InvoiceRecordResponse recordPayment(
			@PathVariable Long id,
			@Valid @RequestBody RecordInvoicePaymentRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return invoiceService.recordPayment(id, request, principal);
	}

	@PostMapping("/{id}/trader-payments")
	@PreAuthorize("hasRole('MTRADER')")
	public InvoiceRecordResponse submitTraderPayment(
			@PathVariable Long id,
			@Valid @RequestBody RecordInvoicePaymentRequest request,
			@AuthenticationPrincipal UserPrincipal principal) {
		return invoiceService.submitTraderPayment(id, request, principal);
	}

	@PostMapping("/{id}/cancel")
	@PreAuthorize("hasAnyRole('ADMIN', 'FINANCE')")
	public InvoiceRecordResponse cancel(
			@PathVariable Long id, @AuthenticationPrincipal UserPrincipal principal) {
		return invoiceService.cancelInvoice(id, principal);
	}
}

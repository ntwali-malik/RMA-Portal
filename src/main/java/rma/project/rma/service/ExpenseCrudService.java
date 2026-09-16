package rma.project.rma.service;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import rma.project.rma.dto.ExpenseApprovalRequest;
import rma.project.rma.dto.ExpenseCrudRequest;
import rma.project.rma.dto.ExpenseItemRequest;
import rma.project.rma.dto.ExpenseResponse;
import rma.project.rma.entity.CurrencyCode;
import rma.project.rma.entity.Employee;
import rma.project.rma.entity.Expense;
import rma.project.rma.entity.ExpenseApprovalRules;
import rma.project.rma.entity.ExpenseCategory;
import rma.project.rma.entity.ExpenseItem;
import rma.project.rma.entity.ExpenseStatus;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.repository.EmployeeRepository;
import rma.project.rma.repository.ExpenseRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.UserPrincipal;

@Service
@RequiredArgsConstructor
public class ExpenseCrudService {

	private static final int MAX_ITEMS = 100;
	private static final int MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
	private static final Set<ExpenseCategory> FINANCE_ONLY_CATEGORIES = EnumSet.of(
			ExpenseCategory.SALARY,
			ExpenseCategory.PETTY_CASH,
			ExpenseCategory.FUND);

	private final ExpenseRepository expenseRepository;
	private final UserRepository userRepository;
	private final EmployeeRepository employeeRepository;

	@Transactional(readOnly = true)
	public List<ExpenseResponse> listAll(UserPrincipal current) {
		List<Expense> expenses = current.role() == UserRole.STAFF || current.role() == UserRole.OPMGR
				? expenseRepository.findByStaffIdWithItems(current.id())
				: expenseRepository.findAllWithItems();
		return expenses.stream().map(ExpenseResponse::from).toList();
	}

	@Transactional(readOnly = true)
	public ExpenseResponse getById(Long id, UserPrincipal current) {
		Expense expense = expenseRepository
				.findByIdWithItems(id)
				.orElseThrow(() -> new IllegalArgumentException("Expense not found"));
		assertCanRead(expense, current);
		return ExpenseResponse.from(expense);
	}

	@Transactional
	public ExpenseResponse create(ExpenseCrudRequest request, UserPrincipal current) {
		assertFinanceOnlyCategoryAllowed(request.category(), current.role());
		Expense expense = new Expense();
		User actor = resolveUser(current.id(), "Current user");
		applyEditableFields(expense, request);
		applyAttachment(expense, request, null);
		validatePettyCashAttachment(expense, request.category(), current.role());
		expense.setStaff(resolveStaff(request.staffId(), actor, current.role(), true));
		if (current.role() == UserRole.FINANCE || current.role() == UserRole.ADMIN) {
			expense.setStatus(ExpenseStatus.PENDING_EXSEC);
			expense.setFinanceApprover(actor);
			expense.setFinanceApprovedAt(Instant.now());
		} else {
			expense.setStatus(ExpenseStatus.PENDING_FINANCE);
			expense.setFinanceApprover(null);
			expense.setFinanceApprovedAt(null);
		}
		expense.setPaid(false);
		expense.setPaidAt(null);
		expense.setExsecApprover(null);
		expense.setExsecApprovedAt(null);
		expense.setChairmanApprover(null);
		expense.setChairmanApprovedAt(null);
		expense.setRejectionReason(null);
		return ExpenseResponse.from(expenseRepository.save(expense));
	}

	@Transactional
	public ExpenseResponse update(Long id, ExpenseCrudRequest request, UserPrincipal current) {
		Expense expense = expenseRepository
				.findByIdWithItems(id)
				.orElseThrow(() -> new IllegalArgumentException("Expense not found"));
		assertCanEdit(expense, current);
		assertFinanceOnlyCategoryAllowed(request.category(), current.role());
		applyEditableFields(expense, request);
		applyAttachment(expense, request, expense);
		validatePettyCashAttachment(expense, request.category(), current.role());
		if (request.staffId() != null && current.role() == UserRole.ADMIN) {
			expense.setStaff(resolveUser(request.staffId(), "Staff"));
		}
		return ExpenseResponse.from(expense);
	}

	@Transactional
	public ExpenseResponse financeReview(Long id, ExpenseApprovalRequest request, UserPrincipal current) {
		if (current.role() != UserRole.FINANCE && current.role() != UserRole.ADMIN) {
			throw new AccessDeniedException("Only finance can review this stage");
		}
		Expense expense = expenseRepository
				.findByIdWithItems(id)
				.orElseThrow(() -> new IllegalArgumentException("Expense not found"));
		if (expense.getStatus() != ExpenseStatus.PENDING_FINANCE) {
			throw new IllegalArgumentException("Expense is not awaiting finance approval");
		}
		expense.setFinanceApprover(resolveUser(current.id(), "Finance approver"));
		expense.setFinanceApprovedAt(Instant.now());
		if (request.approved()) {
			expense.setStatus(ExpenseStatus.PENDING_EXSEC);
			expense.setRejectionReason(null);
		} else {
			requireRejectionReason(request.rejectionReason());
			expense.setStatus(ExpenseStatus.REJECTED);
			expense.setRejectionReason(request.rejectionReason().trim());
		}
		return ExpenseResponse.from(expense);
	}

	@Transactional
	public ExpenseResponse exsecReview(Long id, ExpenseApprovalRequest request, UserPrincipal current) {
		if (current.role() != UserRole.EXSEC && current.role() != UserRole.ADMIN) {
			throw new AccessDeniedException("Only E.S can review this stage");
		}
		Expense expense = expenseRepository
				.findByIdWithItems(id)
				.orElseThrow(() -> new IllegalArgumentException("Expense not found"));
		if (expense.getStatus() != ExpenseStatus.PENDING_EXSEC) {
			throw new IllegalArgumentException("Expense is not awaiting E.S approval");
		}
		if (expense.getStaff().getId().equals(current.id())) {
			throw new AccessDeniedException("You cannot approve your own expense request");
		}
		expense.setExsecApprover(resolveUser(current.id(), "Executive secretary approver"));
		expense.setExsecApprovedAt(Instant.now());
		if (request.approved()) {
			if (ExpenseApprovalRules.requiresChairmanApproval(expense.getAmount())) {
				expense.setStatus(ExpenseStatus.PENDING_CHAIRMAN);
			} else {
				expense.setStatus(ExpenseStatus.APPROVED);
			}
			expense.setRejectionReason(null);
		} else {
			requireRejectionReason(request.rejectionReason());
			expense.setStatus(ExpenseStatus.REJECTED);
			expense.setRejectionReason(request.rejectionReason().trim());
		}
		return ExpenseResponse.from(expense);
	}

	@Transactional
	public ExpenseResponse chairmanReview(Long id, ExpenseApprovalRequest request, UserPrincipal current) {
		if (current.role() != UserRole.CHAIRMAN && current.role() != UserRole.ADMIN) {
			throw new AccessDeniedException("Only chairman can review this stage");
		}
		Expense expense = expenseRepository
				.findByIdWithItems(id)
				.orElseThrow(() -> new IllegalArgumentException("Expense not found"));
		if (expense.getStatus() != ExpenseStatus.PENDING_CHAIRMAN) {
			throw new IllegalArgumentException("Expense is not awaiting chairman approval");
		}
		if (!ExpenseApprovalRules.requiresChairmanApproval(expense.getAmount())) {
			throw new IllegalArgumentException("This expense does not require chairman approval");
		}
		expense.setChairmanApprover(resolveUser(current.id(), "Chairman approver"));
		expense.setChairmanApprovedAt(Instant.now());
		if (request.approved()) {
			expense.setStatus(ExpenseStatus.APPROVED);
			expense.setRejectionReason(null);
		} else {
			requireRejectionReason(request.rejectionReason());
			expense.setStatus(ExpenseStatus.REJECTED);
			expense.setRejectionReason(request.rejectionReason().trim());
		}
		return ExpenseResponse.from(expense);
	}

	@Transactional
	public ExpenseResponse markPaid(Long id, UserPrincipal current) {
		if (current.role() != UserRole.FINANCE && current.role() != UserRole.ADMIN) {
			throw new AccessDeniedException("Only finance can mark payment");
		}
		Expense expense = expenseRepository
				.findByIdWithItems(id)
				.orElseThrow(() -> new IllegalArgumentException("Expense not found"));
		if (expense.getStatus() != ExpenseStatus.APPROVED) {
			throw new IllegalArgumentException("Only approved expenses can be paid");
		}
		if (expense.isPaid()) {
			throw new IllegalArgumentException("Expense is already marked as paid");
		}
		expense.setPaid(true);
		expense.setPaidAt(Instant.now());
		return ExpenseResponse.from(expense);
	}

	@Transactional
	public void delete(Long id, UserPrincipal current) {
		Expense expense = expenseRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Expense not found"));
		assertCanDelete(expense, current);
		expenseRepository.delete(expense);
	}

	@Transactional(readOnly = true)
	public ResponseEntity<byte[]> getAttachment(Long id, UserPrincipal current) {
		Expense expense = expenseRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Expense not found"));
		assertCanRead(expense, current);
		byte[] data = expense.getAttachmentData();
		if (data == null || data.length == 0) {
			throw new IllegalArgumentException("This expense has no attachment");
		}
		String fileName = StringUtils.hasText(expense.getAttachmentFileName())
				? expense.getAttachmentFileName().trim()
				: "expense-attachment-" + expense.getId() + ".pdf";
		String contentType = StringUtils.hasText(expense.getAttachmentContentType())
				? expense.getAttachmentContentType().trim()
				: MediaType.APPLICATION_OCTET_STREAM_VALUE;
		return ResponseEntity.ok()
				.header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + fileName.replace("\"", "") + "\"")
				.contentType(MediaType.parseMediaType(contentType))
				.body(data);
	}

	private void applyEditableFields(Expense expense, ExpenseCrudRequest request) {
		expense.setExpenseDate(request.expenseDate());
		expense.setCategory(request.category());
		expense.setCurrency(CurrencyCode.RWF);
		expense.setDescription(request.description().trim());
		if (expense.getPaymentMethod() == null) {
			expense.setPaymentMethod(rma.project.rma.entity.PaymentMethod.CASH);
		}
		validateSalaryLineAmounts(request.category(), request.items());
		replaceItems(expense, request.items());
		expense.setAmount(calculateTotal(expense.getItems()));
	}

	private void applyAttachment(Expense expense, ExpenseCrudRequest request, Expense existing) {
		if (!StringUtils.hasText(request.attachmentBase64())) {
			return;
		}
		if (!StringUtils.hasText(request.attachmentFileName())) {
			throw new IllegalArgumentException("Attachment file name is required");
		}
		byte[] data = decodeAttachment(request.attachmentBase64());
		if (data.length > MAX_ATTACHMENT_BYTES) {
			throw new IllegalArgumentException("Attachment is too large (maximum 5 MB)");
		}
		expense.setAttachmentFileName(request.attachmentFileName().trim());
		expense.setAttachmentContentType(
				StringUtils.hasText(request.attachmentContentType())
						? request.attachmentContentType().trim()
						: MediaType.APPLICATION_PDF_VALUE);
		expense.setAttachmentData(data);
	}

	private byte[] decodeAttachment(String attachmentBase64) {
		String raw = attachmentBase64.trim();
		int comma = raw.indexOf(',');
		if (raw.startsWith("data:") && comma > 0) {
			raw = raw.substring(comma + 1);
		}
		try {
			return Base64.getDecoder().decode(raw);
		} catch (IllegalArgumentException ex) {
			throw new IllegalArgumentException("Attachment could not be decoded");
		}
	}

	private void assertFinanceOnlyCategoryAllowed(ExpenseCategory category, UserRole role) {
		if (!FINANCE_ONLY_CATEGORIES.contains(category)) {
			return;
		}
		if (role != UserRole.FINANCE && role != UserRole.ADMIN) {
			throw new AccessDeniedException("Only finance can submit " + category.name().toLowerCase().replace('_', ' ')
					+ " expense requests");
		}
	}

	private void validatePettyCashAttachment(Expense expense, ExpenseCategory category, UserRole role) {
		if (category != ExpenseCategory.PETTY_CASH) {
			return;
		}
		if (role != UserRole.FINANCE && role != UserRole.ADMIN) {
			throw new AccessDeniedException("Only finance can submit petty cash replenishment requests");
		}
		byte[] data = expense.getAttachmentData();
		if (data == null || data.length == 0) {
			throw new IllegalArgumentException(
					"Attach the completed daily expenses report for E.S review");
		}
	}

	private void replaceItems(Expense expense, List<ExpenseItemRequest> itemRequests) {
		if (itemRequests == null || itemRequests.isEmpty()) {
			throw new IllegalArgumentException("At least one expense line item is required");
		}
		if (itemRequests.size() > MAX_ITEMS) {
			throw new IllegalArgumentException("Too many line items (maximum " + MAX_ITEMS + ")");
		}
		expense.getItems().clear();
		int order = 0;
		for (ExpenseItemRequest itemRequest : itemRequests) {
			ExpenseItem item = new ExpenseItem();
			item.setExpense(expense);
			item.setLabel(itemRequest.label().trim());
			item.setAmount(itemRequest.amount());
			BigDecimal communicationAmount = normalizeAllowanceAmount(itemRequest.communicationAmount());
			BigDecimal transportAmount = normalizeAllowanceAmount(itemRequest.transportAmount());
			item.setCommunicationAmount(communicationAmount);
			item.setTransportAmount(transportAmount);
			item.setLineOrder(order++);
			if (itemRequest.employeeId() != null) {
				Employee employee = employeeRepository
						.findById(itemRequest.employeeId())
						.orElseThrow(() -> new IllegalArgumentException("Employee not found: " + itemRequest.employeeId()));
				item.setEmployee(employee);
				if (!StringUtils.hasText(item.getLabel())) {
					item.setLabel(employee.getFullName());
				}
				if (expense.getCategory() == ExpenseCategory.SALARY) {
					BigDecimal allowances = communicationAmount.add(transportAmount);
					if (itemRequest.amount().compareTo(allowances) < 0) {
						throw new IllegalArgumentException(
								"Salary line total must be at least the transport and communication amounts for "
										+ item.getLabel());
					}
				}
			}
			expense.getItems().add(item);
		}
	}

	private BigDecimal calculateTotal(List<ExpenseItem> items) {
		BigDecimal total = BigDecimal.ZERO;
		for (ExpenseItem item : items) {
			total = total.add(item.getAmount());
		}
		if (total.compareTo(BigDecimal.ZERO) <= 0) {
			throw new IllegalArgumentException("Expense total must be greater than zero");
		}
		return total;
	}

	private User resolveStaff(Long requestedStaffId, User actor, UserRole role, boolean isCreate) {
		if (role == UserRole.ADMIN && requestedStaffId != null) {
			return resolveUser(requestedStaffId, "Staff");
		}
		if (role == UserRole.STAFF || role == UserRole.EXSEC || role == UserRole.OPMGR || role == UserRole.FINANCE || role == UserRole.ADMIN) {
			return actor;
		}
		if (isCreate) {
			throw new AccessDeniedException("Only staff, E.S, operation manager, finance, or admin can submit expense");
		}
		return actor;
	}

	private User resolveUser(Long userId, String label) {
		return userRepository.findById(userId).orElseThrow(() -> new IllegalArgumentException(label + " not found"));
	}

	private void assertCanRead(Expense expense, UserPrincipal current) {
		if ((current.role() == UserRole.STAFF || current.role() == UserRole.OPMGR)
				&& !expense.getStaff().getId().equals(current.id())) {
			throw new AccessDeniedException("You can only access your own expenses");
		}
	}

	private void assertCanEdit(Expense expense, UserPrincipal current) {
		if (expense.getStatus() == ExpenseStatus.APPROVED || expense.getStatus() == ExpenseStatus.REJECTED) {
			throw new AccessDeniedException("Approved or rejected expense requests cannot be edited");
		}
		if (current.role() == UserRole.ADMIN) {
			return;
		}
		if (current.role() == UserRole.FINANCE
				&& expense.getStaff().getId().equals(current.id())
				&& expense.getStatus() == ExpenseStatus.PENDING_EXSEC) {
			return;
		}
		if (current.role() == UserRole.STAFF
				&& expense.getStaff().getId().equals(current.id())
				&& expense.getStatus() == ExpenseStatus.PENDING_FINANCE) {
			return;
		}
		if (current.role() == UserRole.EXSEC
				&& expense.getStaff().getId().equals(current.id())
				&& expense.getStatus() == ExpenseStatus.PENDING_FINANCE) {
			return;
		}
		if (current.role() == UserRole.OPMGR
				&& expense.getStaff().getId().equals(current.id())
				&& expense.getStatus() == ExpenseStatus.PENDING_FINANCE) {
			return;
		}
		throw new AccessDeniedException("Only the owning staff can edit this expense");
	}

	private void assertCanDelete(Expense expense, UserPrincipal current) {
		if (current.role() == UserRole.ADMIN) {
			return;
		}
		if (current.role() == UserRole.FINANCE
				&& expense.getStaff().getId().equals(current.id())
				&& expense.getStatus() == ExpenseStatus.PENDING_EXSEC) {
			return;
		}
		if (current.role() == UserRole.STAFF
				&& expense.getStaff().getId().equals(current.id())
				&& expense.getStatus() == ExpenseStatus.PENDING_FINANCE) {
			return;
		}
		if (current.role() == UserRole.EXSEC
				&& expense.getStaff().getId().equals(current.id())
				&& expense.getStatus() == ExpenseStatus.PENDING_FINANCE) {
			return;
		}
		if (current.role() == UserRole.OPMGR
				&& expense.getStaff().getId().equals(current.id())
				&& expense.getStatus() == ExpenseStatus.PENDING_FINANCE) {
			return;
		}
		throw new AccessDeniedException("Only the owning staff can delete this expense");
	}

	private void requireRejectionReason(String rejectionReason) {
		if (!StringUtils.hasText(rejectionReason)) {
			throw new IllegalArgumentException("Rejection reason is required when rejecting an expense");
		}
	}

	private void validateSalaryLineAmounts(ExpenseCategory category, List<ExpenseItemRequest> itemRequests) {
		if (category != ExpenseCategory.SALARY || itemRequests == null) {
			return;
		}
		for (ExpenseItemRequest item : itemRequests) {
			BigDecimal communication = normalizeAllowanceAmount(item.communicationAmount());
			BigDecimal transport = normalizeAllowanceAmount(item.transportAmount());
			BigDecimal allowances = communication.add(transport);
			if (allowances.compareTo(item.amount()) > 0) {
				throw new IllegalArgumentException(
						"Transport and communication amounts cannot exceed the line total for " + item.label().trim());
			}
		}
	}

	private static BigDecimal normalizeAllowanceAmount(BigDecimal amount) {
		if (amount == null || amount.compareTo(BigDecimal.ZERO) < 0) {
			return BigDecimal.ZERO;
		}
		return amount;
	}
}

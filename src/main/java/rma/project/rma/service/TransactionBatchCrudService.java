package rma.project.rma.service;

import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import rma.project.rma.dto.CreateTransactionBatchRequest;
import rma.project.rma.dto.TransactionBatchResponse;
import rma.project.rma.dto.UpdateTransactionBatchRequest;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.TransactionBatch;
import rma.project.rma.entity.User;
import rma.project.rma.repository.MemberRepository;
import rma.project.rma.repository.TransactionBatchRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.UserPrincipal;

@Service
@RequiredArgsConstructor
public class TransactionBatchCrudService {

	private final TransactionBatchRepository transactionBatchRepository;
	private final MemberRepository memberRepository;
	private final UserRepository userRepository;

	@Transactional(readOnly = true)
	public List<TransactionBatchResponse> listAll() {
		return transactionBatchRepository.findAll().stream().map(TransactionBatchResponse::from).toList();
	}

	@Transactional(readOnly = true)
	public TransactionBatchResponse getById(Long id) {
		TransactionBatch batch = transactionBatchRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Transaction batch not found"));
		return TransactionBatchResponse.from(batch);
	}

	@Transactional
	public TransactionBatchResponse create(CreateTransactionBatchRequest request, UserPrincipal current) {
		TransactionBatch batch = new TransactionBatch();
		batch.setBuyer(resolveBuyer(request.buyerId()));
		batch.setBatchDate(request.batchDate());
		batch.setTotalAmount(request.totalAmount());
		batch.setRecordedBy(resolveRecorder(current));
		return TransactionBatchResponse.from(transactionBatchRepository.save(batch));
	}

	@Transactional
	public TransactionBatchResponse update(Long id, UpdateTransactionBatchRequest request, UserPrincipal current) {
		TransactionBatch batch = transactionBatchRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Transaction batch not found"));
		if (request.buyerId() != null) {
			batch.setBuyer(resolveBuyer(request.buyerId()));
		}
		if (request.batchDate() != null) {
			batch.setBatchDate(request.batchDate());
		}
		if (request.totalAmount() != null) {
			batch.setTotalAmount(request.totalAmount());
		}
		if (batch.getRecordedBy() == null) {
			batch.setRecordedBy(resolveRecorder(current));
		}
		return TransactionBatchResponse.from(batch);
	}

	@Transactional
	public void delete(Long id) {
		if (!transactionBatchRepository.existsById(id)) {
			throw new IllegalArgumentException("Transaction batch not found");
		}
		transactionBatchRepository.deleteById(id);
	}

	private Member resolveBuyer(Long id) {
		Member buyer = memberRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Buyer not found"));
		if (!buyer.isMineralTrader()) {
			throw new IllegalArgumentException("Buyer must be a mineral trader member");
		}
		return buyer;
	}

	private User resolveRecorder(UserPrincipal current) {
		if (current == null) {
			return null;
		}
		return userRepository
				.findById(current.id())
				.orElseThrow(() -> new IllegalArgumentException("Recorded by not found"));
	}
}

package rma.project.rma.service;

import java.math.BigDecimal;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import rma.project.rma.dto.CreateMineralTransactionRequest;
import rma.project.rma.dto.MineralTransactionResponse;
import rma.project.rma.dto.UpdateMineralTransactionRequest;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.Mineral;
import rma.project.rma.entity.MineralSaleType;
import rma.project.rma.entity.MineralTransaction;
import rma.project.rma.entity.StaffFunction;
import rma.project.rma.entity.TransactionBatch;
import rma.project.rma.entity.TransactionStatus;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.repository.MemberRepository;
import rma.project.rma.repository.MineralRepository;
import rma.project.rma.repository.MineralTransactionRepository;
import rma.project.rma.repository.TransactionBatchRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.UserPrincipal;

@Service
@RequiredArgsConstructor
public class MineralTransactionCrudService {

	private final MineralTransactionRepository mineralTransactionRepository;
	private final MemberRepository memberRepository;
	private final MineralRepository mineralRepository;
	private final TransactionBatchRepository transactionBatchRepository;
	private final UserRepository userRepository;
	private final TraderScope traderScope;

	@Transactional(readOnly = true)
	public List<MineralTransactionResponse> listAll(UserPrincipal current) {
		assertCanRead(current);
		Member own = traderScope.ownMember(current).orElse(null);
		return mineralTransactionRepository.findAllWithRelations().stream()
				.filter(tx -> own == null || involves(tx, own))
				.map(MineralTransactionResponse::from)
				.toList();
	}

	@Transactional(readOnly = true)
	public MineralTransactionResponse getById(Long id, UserPrincipal current) {
		assertCanRead(current);
		MineralTransaction tx = mineralTransactionRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Mineral transaction not found"));
		assertStaffRecoveryOfficerCanRead(current);
		traderScope.ownMember(current).ifPresent(own -> {
			if (!involves(tx, own)) {
				throw new AccessDeniedException("Not allowed to view this mineral transaction");
			}
		});
		return MineralTransactionResponse.from(tx);
	}

	@Transactional
	public MineralTransactionResponse create(CreateMineralTransactionRequest request, UserPrincipal current) {
		MineralSaleType saleType = request.saleType() != null ? request.saleType() : MineralSaleType.PRIMARY;
		TransactionBatch batch = resolveBatch(request.batchId());
		Member own = traderScope.ownMember(current).orElse(null);
		assertTraderOwnsBuyer(own, batch.getBuyer());
		Member seller = resolveSeller(request.sellerId(), saleType);
		validateParticipants(seller, batch.getBuyer(), saleType);

		MineralTransaction tx = new MineralTransaction();
		tx.setSaleType(saleType);
		tx.setSeller(seller);
		tx.setBatch(batch);
		tx.setMineral(resolveMineral(request.mineralId()));
		tx.setQuantity(request.quantity());
		applyPricing(tx, saleType, request.unitPrice());
		tx.setStatus(request.status() != null ? request.status() : TransactionStatus.PENDING);
		tx.setTransactionDate(request.transactionDate());
		return MineralTransactionResponse.from(mineralTransactionRepository.save(tx));
	}

	@Transactional
	public MineralTransactionResponse update(Long id, UpdateMineralTransactionRequest request, UserPrincipal current) {
		MineralTransaction tx = mineralTransactionRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Mineral transaction not found"));
		Member own = traderScope.ownMember(current).orElse(null);
		assertTraderOwnsBuyer(own, tx.getBatch().getBuyer());

		MineralSaleType saleType = request.saleType() != null ? request.saleType() : tx.getSaleType();
		if (saleType == null) {
			saleType = MineralSaleType.PRIMARY;
		}
		tx.setSaleType(saleType);

		if (request.sellerId() != null) {
			tx.setSeller(resolveSeller(request.sellerId(), saleType));
		}
		if (request.batchId() != null) {
			tx.setBatch(resolveBatch(request.batchId()));
		} else if (request.buyerId() != null) {
			tx.setBatch(reassignBatchBuyer(tx, request.buyerId()));
		}
		assertTraderOwnsBuyer(own, tx.getBatch().getBuyer());
		validateParticipants(tx.getSeller(), tx.getBatch().getBuyer(), saleType);

		if (request.mineralId() != null) {
			tx.setMineral(resolveMineral(request.mineralId()));
		}
		if (request.quantity() != null) {
			tx.setQuantity(request.quantity());
		}
		if (request.unitPrice() != null || saleType == MineralSaleType.LOCAL) {
			applyPricing(tx, saleType, request.unitPrice());
		} else {
			applyPricing(tx, saleType, tx.getUnitPrice());
		}
		if (request.status() != null) {
			tx.setStatus(request.status());
		}
		if (request.transactionDate() != null) {
			tx.setTransactionDate(request.transactionDate());
		}
		return MineralTransactionResponse.from(tx);
	}

	@Transactional
	public void delete(Long id, UserPrincipal current) {
		MineralTransaction tx = mineralTransactionRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Mineral transaction not found"));
		Member own = traderScope.ownMember(current).orElse(null);
		assertTraderOwnsBuyer(own, tx.getBatch().getBuyer());
		mineralTransactionRepository.delete(tx);
	}

	/** True when the member is the buyer or the seller of the transaction. */
	private static boolean involves(MineralTransaction tx, Member member) {
		Member buyer = tx.getBatch() != null ? tx.getBatch().getBuyer() : null;
		return TraderScope.sameMember(buyer, member) || TraderScope.sameMember(tx.getSeller(), member);
	}

	/** Traders may only record or change transactions bought by their own company. */
	private static void assertTraderOwnsBuyer(Member own, Member buyer) {
		if (own != null && !TraderScope.sameMember(own, buyer)) {
			throw new AccessDeniedException("You can only manage transactions of your own company");
		}
	}

	private void applyPricing(MineralTransaction tx, MineralSaleType saleType, BigDecimal unitPrice) {
		if (saleType == MineralSaleType.LOCAL) {
			tx.setUnitPrice(BigDecimal.ZERO);
			tx.setTotalAmount(BigDecimal.ZERO);
			return;
		}
		if (unitPrice == null || unitPrice.compareTo(BigDecimal.ZERO) <= 0) {
			throw new IllegalArgumentException("Unit price is required for standard sales");
		}
		tx.setUnitPrice(unitPrice);
	}

	private Member resolveSeller(Long id, MineralSaleType saleType) {
		Member seller = resolveMember(id, "Seller");
		if (saleType == MineralSaleType.LOCAL) {
			if (!seller.isMineralTrader()) {
				throw new IllegalArgumentException("Local sale seller must be a mineral trader");
			}
			return seller;
		}
		if (!seller.isMiningCompany()) {
			throw new IllegalArgumentException("Seller must be a mining company member");
		}
		return seller;
	}

	private void validateParticipants(Member seller, Member buyer, MineralSaleType saleType) {
		if (seller == null || buyer == null) {
			return;
		}
		if (seller.getId().equals(buyer.getId())) {
			throw new IllegalArgumentException("Seller and buyer must be different members");
		}
		if (saleType == MineralSaleType.LOCAL) {
			if (!seller.isMineralTrader()) {
				throw new IllegalArgumentException("Local sale seller must be a mineral trader");
			}
			if (!buyer.isMineralTrader()) {
				throw new IllegalArgumentException("Local sale buyer must be a mineral trader");
			}
		} else if (!seller.isMiningCompany()) {
			throw new IllegalArgumentException("Standard sale seller must be a mining company");
		}
	}

	private TransactionBatch reassignBatchBuyer(MineralTransaction tx, Long buyerId) {
		Member buyer = resolveBuyer(buyerId);
		TransactionBatch current = tx.getBatch();
		if (current.getBuyer() != null && buyer.getId().equals(current.getBuyer().getId())) {
			return current;
		}
		TransactionBatch batch = new TransactionBatch();
		batch.setBuyer(buyer);
		batch.setBatchDate(current.getBatchDate());
		batch.setTotalAmount(tx.getTotalAmount() != null ? tx.getTotalAmount() : BigDecimal.ZERO);
		batch.setRecordedBy(current.getRecordedBy());
		return transactionBatchRepository.save(batch);
	}

	private Member resolveMember(Long id, String label) {
		return memberRepository.findById(id).orElseThrow(() -> new IllegalArgumentException(label + " not found"));
	}

	private Member resolveBuyer(Long id) {
		Member buyer = resolveMember(id, "Buyer");
		if (!buyer.isMineralTrader()) {
			throw new IllegalArgumentException("Buyer must be a mineral trader member");
		}
		return buyer;
	}

	private Mineral resolveMineral(Long id) {
		return mineralRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("Mineral not found"));
	}

	private TransactionBatch resolveBatch(Long id) {
		TransactionBatch batch = transactionBatchRepository
				.findById(id)
				.orElseThrow(() -> new IllegalArgumentException("Transaction batch not found"));
		if (batch.getBuyer() == null || !batch.getBuyer().isMineralTrader()) {
			throw new IllegalArgumentException("Transaction batch buyer must be a mineral trader member");
		}
		return batch;
	}

	private void assertCanRead(UserPrincipal current) {
		if (current.role() != UserRole.STAFF) {
			return;
		}
		if (!isRecoveryOfficerStaff(current)) {
			throw new AccessDeniedException("Mineral transactions are only available to recovery officers and authorized roles");
		}
	}

	private void assertStaffRecoveryOfficerCanRead(UserPrincipal current) {
		if (current.role() != UserRole.STAFF) {
			return;
		}
		if (!isRecoveryOfficerStaff(current)) {
			throw new AccessDeniedException("Not allowed to view this mineral transaction");
		}
	}

	private boolean isRecoveryOfficerStaff(UserPrincipal current) {
		if (current.role() != UserRole.STAFF) {
			return false;
		}
		User user = userRepository.findById(current.id()).orElse(null);
		return user != null && user.getStaffFunction() == StaffFunction.RECOVERY_OFFICER;
	}
}

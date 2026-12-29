package rma.project.rma.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;
import rma.project.rma.dto.CreateMineralTransactionRequest;
import rma.project.rma.dto.MemberResponse;
import rma.project.rma.dto.MineralTransactionResponse;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.MemberType;
import rma.project.rma.entity.MineralSaleType;
import rma.project.rma.entity.MineralTransaction;
import rma.project.rma.entity.TransactionBatch;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.repository.MemberRepository;
import rma.project.rma.repository.MineralRepository;
import rma.project.rma.repository.MineralTransactionRepository;
import rma.project.rma.repository.TransactionBatchRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.StaffFunctionAuthorizationService;
import rma.project.rma.security.UserPrincipal;

/** A mineral trader only sees and changes their own company's records. */
class TraderScopeTest {

	private final UserRepository users = mock(UserRepository.class);
	private final MemberRepository members = mock(MemberRepository.class);
	private final MineralTransactionRepository txs = mock(MineralTransactionRepository.class);
	private final TransactionBatchRepository batches = mock(TransactionBatchRepository.class);
	private final TraderScope scope = new TraderScope(users, members);
	private final MineralTransactionCrudService txService =
			new MineralTransactionCrudService(txs, members, mock(MineralRepository.class), batches, users, scope);
	private final MemberCrudService memberService =
			new MemberCrudService(members, mock(StaffFunctionAuthorizationService.class), scope);

	private final UserPrincipal trader = new UserPrincipal(1L, "own@x.rw", UserRole.MTRADER, false);
	private final UserPrincipal admin = new UserPrincipal(2L, "admin@x.rw", UserRole.ADMIN, false);
	private Member own;
	private Member other;
	private Member mine;
	private MineralTransaction ownTx;
	private MineralTransaction otherTx;

	private static Member member(long id, String email, MemberType type) {
		Member m = new Member();
		m.setId(id);
		m.setCompanyName("Company " + id);
		m.setEmail(email);
		m.setPhone("0788000000");
		m.setTinNumber("12345678" + id);
		m.setRoles(new java.util.HashSet<>(Set.of(type)));
		return m;
	}

	private static MineralTransaction tx(long id, Member buyer, Member seller) {
		TransactionBatch batch = new TransactionBatch();
		batch.setId(id * 10);
		batch.setBuyer(buyer);
		batch.setBatchDate(LocalDate.of(2026, 12, 1));
		batch.setTotalAmount(BigDecimal.ZERO);
		MineralTransaction t = new MineralTransaction();
		t.setId(id);
		t.setBatch(batch);
		t.setSeller(seller);
		return t;
	}

	@BeforeEach
	void setUp() {
		own = member(10, "own@x.rw", MemberType.MINERAL_TRADER);
		other = member(11, "other@x.rw", MemberType.MINERAL_TRADER);
		mine = member(12, "mine@x.rw", MemberType.MINING_COMPANY);
		ownTx = tx(100, own, mine);
		otherTx = tx(101, other, mine);
		User user = new User();
		user.setId(1L);
		user.setEmail("own@x.rw");
		when(users.findById(1L)).thenReturn(Optional.of(user));
		when(members.findByEmailIgnoreCaseAndRole("own@x.rw", MemberType.MINERAL_TRADER)).thenReturn(Optional.of(own));
		when(txs.findAllWithRelations()).thenReturn(List.of(ownTx, otherTx));
		when(txs.findById(100L)).thenReturn(Optional.of(ownTx));
		when(txs.findById(101L)).thenReturn(Optional.of(otherTx));
		when(batches.findById(1010L)).thenReturn(Optional.of(otherTx.getBatch()));
		when(members.findAll()).thenReturn(List.of(own, other, mine));
	}

	@Test
	void traderListsOnlyOwnTransactionsWhileAdminSeesAll() {
		assertThat(txService.listAll(trader)).extracting(MineralTransactionResponse::id).containsExactly(100L);
		assertThat(txService.listAll(admin)).hasSize(2);
		assertThatThrownBy(() -> txService.getById(101L, trader)).isInstanceOf(AccessDeniedException.class);
	}

	@Test
	void traderCannotDeleteOrRecordForAnotherCompany() {
		assertThatThrownBy(() -> txService.delete(101L, trader)).isInstanceOf(AccessDeniedException.class);
		verify(txs, never()).delete(any(MineralTransaction.class));
		txService.delete(100L, trader);
		verify(txs).delete(ownTx);

		var request = new CreateMineralTransactionRequest(
				12L, 1010L, 1L, BigDecimal.ONE, BigDecimal.TEN, null, MineralSaleType.PRIMARY, LocalDate.of(2026, 12, 2));
		assertThatThrownBy(() -> txService.create(request, trader)).isInstanceOf(AccessDeniedException.class);
		verify(txs, never()).save(any());
	}

	@Test
	void traderSeesOwnCompanyInFullAndOnlyNamesOfOthers() {
		List<MemberResponse> list = memberService.listAll(trader);
		MemberResponse self = list.stream().filter(m -> m.id() == 10L).findFirst().orElseThrow();
		MemberResponse rival = list.stream().filter(m -> m.id() == 11L).findFirst().orElseThrow();
		assertThat(self.email()).isEqualTo("own@x.rw");
		assertThat(rival.companyName()).isEqualTo("Company 11");
		assertThat(rival.roles()).containsExactly(MemberType.MINERAL_TRADER);
		assertThat(rival.email()).isNull();
		assertThat(rival.phone()).isNull();
		assertThat(rival.tinNumber()).isNull();
		assertThat(memberService.listAll(admin).get(1).email()).isEqualTo("other@x.rw");
	}

	@Test
	void traderWithoutALinkedCompanyIsRefused() {
		when(members.findByEmailIgnoreCaseAndRole("own@x.rw", MemberType.MINERAL_TRADER)).thenReturn(Optional.empty());
		assertThatThrownBy(() -> txService.listAll(trader)).isInstanceOf(AccessDeniedException.class);
	}
}

package rma.project.rma.service;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import rma.project.rma.dto.CreateVoucherRequest;
import rma.project.rma.dto.MemberOptionResponse;
import rma.project.rma.dto.MineralOptionResponse;
import rma.project.rma.dto.UpdateVoucherRequest;
import rma.project.rma.dto.UserOptionResponse;
import rma.project.rma.dto.VoucherLineRequest;
import rma.project.rma.dto.VoucherPageOptionsResponse;
import rma.project.rma.dto.VoucherResponse;
import rma.project.rma.dto.VoucherSignatureInput;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.Mineral;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.entity.Voucher;
import rma.project.rma.entity.VoucherItemLine;
import rma.project.rma.entity.VoucherSignatureEntry;
import rma.project.rma.entity.VoucherSignatureRole;
import rma.project.rma.entity.VoucherStatus;
import rma.project.rma.repository.MemberRepository;
import rma.project.rma.repository.MineralRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.repository.VoucherRepository;
import rma.project.rma.security.UserPrincipal;

@Service
@RequiredArgsConstructor
public class VoucherCrudService {

	private static final MathContext CALC_MC = new MathContext(14, RoundingMode.HALF_UP);
	private static final int MONEY_SCALE = 4;

	private final Object voucherNumberLock = new Object();

	private final VoucherRepository voucherRepository;
	private final MemberRepository memberRepository;
	private final UserRepository userRepository;
	private final MineralRepository mineralRepository;

	@Transactional(readOnly = true)
	public List<MemberOptionResponse> memberOptions() {
		return memberRepository.findAll().stream()
				.map(m -> new MemberOptionResponse(m.getId(), m.getCompanyName()))
				.toList();
	}

	@Transactional(readOnly = true)
	public List<UserOptionResponse> fieldAgentOptions() {
		return allFieldAgentOptions();
	}

	@Transactional(readOnly = true)
	public VoucherPageOptionsResponse pageOptions() {
		return new VoucherPageOptionsResponse(memberOptions(), allFieldAgentOptions(), mineralOptions());
	}

	private List<MineralOptionResponse> mineralOptions() {
		return mineralRepository.findAll().stream()
				.sorted((a, b) -> a.getName().compareToIgnoreCase(b.getName()))
				.map(m -> new MineralOptionResponse(m.getId(), m.getName(), m.getUnit(), m.getPrice()))
				.toList();
	}

	private List<UserOptionResponse> allFieldAgentOptions() {
		return userRepository.findAll().stream()
				.filter(u -> u.getRole() == UserRole.MTRADER)
				.map(u -> new UserOptionResponse(
						u.getId(),
						u.getEmail(),
						displayName(u.getFirstName(), u.getLastName(), u.getEmail())))
				.toList();
	}

	private static String displayName(String firstName, String lastName, String email) {
		String first = firstName != null ? firstName.trim() : "";
		String last = lastName != null ? lastName.trim() : "";
		if (!first.isEmpty() || !last.isEmpty()) {
			return (first + " " + last).trim();
		}
		return email;
	}

	private static String certificationTemplate(VoucherSignatureRole role) {
		return switch (role) {
			case COMPTOIR_REP -> "I certify this voucher as Comptoir representative";
			case VERIFIER -> "I certify this voucher as Verifier";
			case MINE_MEMBER -> "I certify this voucher as Mine member";
		};
	}

	@Transactional(readOnly = true)
	public List<VoucherResponse> listAll() {
		return voucherRepository.findAllByOrderByRecordingDateDesc().stream()
				.map(VoucherResponse::from)
				.toList();
	}

	@Transactional(readOnly = true)
	public VoucherResponse getById(Long id) {
		Voucher v = voucherRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("Voucher not found"));
		return VoucherResponse.from(v);
	}

	@Transactional
	public VoucherResponse create(CreateVoucherRequest request, UserPrincipal principal) {
		Member member = memberRepository
				.findById(request.memberId())
				.orElseThrow(() -> new IllegalArgumentException("Member not found"));

		Long agentUserId = resolveFieldAgentUserId(request.fieldAgentUserId(), principal);
		User agent = userRepository
				.findById(agentUserId)
				.orElseThrow(() -> new IllegalArgumentException("Field agent user not found"));

		VoucherStatus status = request.status() != null ? request.status() : VoucherStatus.DRAFT;

		List<VoucherItemLine> lines = buildValidatedLines(request.items());
		BigDecimal total = sumLineTotals(lines);
		List<VoucherSignatureEntry> signatures = buildSignatureEntries(request.signatures());
		assertSignaturesForStatus(status, signatures);

		Voucher v = new Voucher();
		v.setMember(member);
		v.setRecordingDate(request.recordingDate());
		v.setFieldAgent(agent);
		v.setTotalAmount(total);
		v.setStatus(status);
		v.setGpsLat(request.gpsLat());
		v.setGpsLng(request.gpsLng());
		v.setItems(lines);
		v.setSignatures(signatures);

		synchronized (voucherNumberLock) {
			v.setVoucherNumber(nextSequentialVoucherNumber());
			voucherRepository.saveAndFlush(v);
		}
		return VoucherResponse.from(voucherRepository.findById(v.getId()).orElseThrow());
	}

	@Transactional
	public VoucherResponse update(Long id, UpdateVoucherRequest request) {
		Voucher v = voucherRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("Voucher not found"));

		if (request.recordingDate() != null) {
			v.setRecordingDate(request.recordingDate());
		}
		if (request.items() != null) {
			if (request.items().isEmpty()) {
				throw new IllegalArgumentException("Voucher must have at least one line item.");
			}
			List<VoucherItemLine> lines = buildValidatedLines(request.items());
			v.setItems(lines);
			v.setTotalAmount(sumLineTotals(lines));
		}
		if (request.signatures() != null) {
			v.setSignatures(buildSignatureEntries(request.signatures()));
		}
		if (request.status() != null) {
			v.setStatus(request.status());
		}
		if (request.gpsLat() != null) {
			v.setGpsLat(request.gpsLat());
		}
		if (request.gpsLng() != null) {
			v.setGpsLng(request.gpsLng());
		}
		assertSignaturesForStatus(v.getStatus(), v.getSignatures());
		return VoucherResponse.from(v);
	}

	@Transactional
	public void delete(Long id) {
		Voucher v = voucherRepository.findById(id).orElseThrow(() -> new IllegalArgumentException("Voucher not found"));
		voucherRepository.delete(v);
	}

	private List<VoucherItemLine> buildValidatedLines(List<VoucherLineRequest> lines) {
		Set<Long> seenMinerals = new HashSet<>();
		List<VoucherItemLine> out = new ArrayList<>();
		for (VoucherLineRequest line : lines) {
			if (!seenMinerals.add(line.mineralId())) {
				throw new IllegalArgumentException("Duplicate mineral on voucher: id " + line.mineralId());
			}
			Mineral m = mineralRepository
					.findById(line.mineralId())
					.orElseThrow(() -> new IllegalArgumentException("Mineral not found: " + line.mineralId()));
			BigDecimal qty = line.quantityKg().setScale(MONEY_SCALE, RoundingMode.HALF_UP);
			BigDecimal unit = line.unitPrice().setScale(MONEY_SCALE, RoundingMode.HALF_UP);
			BigDecimal lineTotal = qty.multiply(unit, CALC_MC).setScale(MONEY_SCALE, RoundingMode.HALF_UP);
			out.add(new VoucherItemLine(m.getId(), m.getName(), qty, unit, lineTotal));
		}
		return out;
	}

	private static BigDecimal sumLineTotals(List<VoucherItemLine> lines) {
		BigDecimal sum = BigDecimal.ZERO;
		for (VoucherItemLine line : lines) {
			sum = sum.add(line.getTotalPrice(), CALC_MC);
		}
		return sum.setScale(MONEY_SCALE, RoundingMode.HALF_UP);
	}

	private List<VoucherSignatureEntry> buildSignatureEntries(List<VoucherSignatureInput> inputs) {
		if (inputs == null || inputs.isEmpty()) {
			return new ArrayList<>();
		}
		Instant now = Instant.now();
		EnumMap<VoucherSignatureRole, VoucherSignatureEntry> byRole = new EnumMap<>(VoucherSignatureRole.class);
		for (VoucherSignatureInput in : inputs) {
			if (!Boolean.TRUE.equals(in.certified())) {
				continue;
			}
			String name = in.signedByName() != null ? in.signedByName().trim() : "";
			if (name.isEmpty()) {
				throw new IllegalArgumentException(
						"Signed name is required when the certification checkbox is selected for role " + in.role());
			}
			byRole.put(
					in.role(),
					new VoucherSignatureEntry(
							in.role(), true, name, certificationTemplate(in.role()), now));
		}
		return new ArrayList<>(byRole.values());
	}

	private void assertSignaturesForStatus(VoucherStatus status, List<VoucherSignatureEntry> sigs) {
		if (status != VoucherStatus.SUBMITTED && status != VoucherStatus.APPROVED) {
			return;
		}
		List<VoucherSignatureEntry> list = sigs != null ? sigs : List.of();
		Set<VoucherSignatureRole> present = EnumSet.noneOf(VoucherSignatureRole.class);
		for (VoucherSignatureEntry e : list) {
			if (e.isCertified() && e.getSignedByName() != null && !e.getSignedByName().isBlank()) {
				present.add(e.getRole());
			}
		}
		for (VoucherSignatureRole r : VoucherSignatureRole.values()) {
			if (!present.contains(r)) {
				throw new IllegalArgumentException(
						"Status "
								+ status
								+ " requires all three certifications (Comptoir representative, Verifier, Mine member).");
			}
		}
	}

	private Long resolveFieldAgentUserId(Long requestedAgentUserId, UserPrincipal principal) {
		if (requestedAgentUserId != null) {
			return requestedAgentUserId;
		}
		return principal.id();
	}

	private String nextSequentialVoucherNumber() {
		long next = voucherRepository.maxSequentialVoucherSuffix() + 1;
		return "VCH-" + String.format("%03d", next);
	}
}

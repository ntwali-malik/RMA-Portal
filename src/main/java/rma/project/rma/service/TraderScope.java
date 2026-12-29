package rma.project.rma.service;

import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.MemberType;
import rma.project.rma.entity.User;
import rma.project.rma.entity.UserRole;
import rma.project.rma.repository.MemberRepository;
import rma.project.rma.repository.UserRepository;
import rma.project.rma.security.UserPrincipal;

/**
 * Limits mineral traders (MTRADER) to their own company's data. Other roles are not limited here.
 * A trader's company is the MINERAL_TRADER member whose email matches the trader's account email.
 */
@Component
@RequiredArgsConstructor
public class TraderScope {

	private final UserRepository userRepository;
	private final MemberRepository memberRepository;

	public boolean isTrader(UserPrincipal principal) {
		return principal != null && principal.role() == UserRole.MTRADER;
	}

	/**
	 * The trader's own member, or empty when the caller is not a trader.
	 * Throws when the caller is a trader whose account is not linked to a member.
	 */
	public Optional<Member> ownMember(UserPrincipal principal) {
		if (!isTrader(principal)) {
			return Optional.empty();
		}
		User user = userRepository
				.findById(principal.id())
				.orElseThrow(() -> new AccessDeniedException("Account not found"));
		if (!StringUtils.hasText(user.getEmail())) {
			throw new AccessDeniedException("Your account is not linked to a mineral trader. Contact RMA support.");
		}
		Member member = memberRepository
				.findByEmailIgnoreCaseAndRole(user.getEmail().trim(), MemberType.MINERAL_TRADER)
				.orElseThrow(() -> new AccessDeniedException(
						"Your account is not linked to a mineral trader. Contact RMA support."));
		return Optional.of(member);
	}

	public static boolean sameMember(Member a, Member b) {
		return a != null && b != null && a.getId() != null && a.getId().equals(b.getId());
	}
}

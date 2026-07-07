package rma.project.rma.security;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import rma.project.rma.entity.Member;
import rma.project.rma.entity.MemberType;
import rma.project.rma.entity.UserRole;
import rma.project.rma.repository.MemberRepository;

@Component("memberAuth")
public class MemberAuthorizationService {

	private final MemberRepository memberRepository;

	public MemberAuthorizationService(MemberRepository memberRepository) {
		this.memberRepository = memberRepository;
	}

	/** Operation managers may update/delete mining company and mineral trader members. */
	public boolean canMutateMember(Long memberId) {
		Authentication auth = SecurityContextHolder.getContext().getAuthentication();
		if (auth == null || !(auth.getPrincipal() instanceof UserPrincipal principal)) {
			return false;
		}
		if (principal.role() == UserRole.ADMIN) {
			return true;
		}
		if (principal.role() != UserRole.OPMGR) {
			return false;
		}
		Member member = memberRepository.findById(memberId).orElse(null);
		if (member == null) {
			return false;
		}
		return member.getRoles().contains(MemberType.MINING_COMPANY)
				|| member.getRoles().contains(MemberType.MINERAL_TRADER);
	}
}

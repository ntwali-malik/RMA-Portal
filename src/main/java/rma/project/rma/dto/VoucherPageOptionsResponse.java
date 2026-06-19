package rma.project.rma.dto;

import java.util.List;

public record VoucherPageOptionsResponse(
		List<MemberOptionResponse> members,
		List<UserOptionResponse> fieldAgents,
		List<MineralOptionResponse> minerals) {}

package rma.project.rma.dto;

import java.util.UUID;

public record LoginChallengeResponse(UUID challengeId, int expiresInSeconds, int resendAfterSeconds, String message) {}

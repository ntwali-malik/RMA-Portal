package rma.project.rma.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public record LoginVerifyRequest(
		@NotNull UUID challengeId,
		@NotBlank @Size(min = 4, max = 12) String otp
) {}

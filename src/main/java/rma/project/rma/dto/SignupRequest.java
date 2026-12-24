package rma.project.rma.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record SignupRequest(
		@NotBlank @Size(max = 100) String firstName,
		@NotBlank @Size(max = 100) String lastName,
		@NotBlank @Email @Size(max = 255) String email,
		@NotBlank @Pattern(regexp = FieldFormats.PHONE, message = FieldFormats.PHONE_MESSAGE) String phone,
		@NotBlank @Size(min = 8, max = 128) String password
) {}

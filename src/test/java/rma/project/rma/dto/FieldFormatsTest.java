package rma.project.rma.dto;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.validation.Validation;
import jakarta.validation.Validator;
import java.util.Set;
import org.junit.jupiter.api.Test;
import rma.project.rma.entity.UserRole;

class FieldFormatsTest {

	private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

	private Set<String> errors(Object request) {
		return validator.validate(request).stream()
				.map(v -> v.getPropertyPath() + ": " + v.getMessage())
				.collect(java.util.stream.Collectors.toSet());
	}

	private static UpdateMemberRequest member(String tin, String phone) {
		return new UpdateMemberRequest(null, tin, null, null, null, null, null, null, null, null, null, null, null,
				null, null, null, null, null, null, null, null, null, null, null, null, phone, null, null, null);
	}

	@Test
	void tinMustBeNineDigits() {
		assertThat(errors(member("102345678", null))).isEmpty();
		for (String bad : new String[] {"12345678", "1023456789", "10234567a", "102 345 678"}) {
			assertThat(errors(member(bad, null))).containsExactly("tinNumber: TIN must be exactly 9 digits");
		}
	}

	@Test
	void phoneMustBeRwandaMobile() {
		for (String ok : new String[] {"0788123456", "0791234567", "0721234567", "0731234567", ""}) {
			assertThat(errors(member(null, ok))).as(ok).isEmpty();
		}
		for (String bad : new String[] {"078812345", "07881234567", "+250788123456", "0252123456", "0751234567"}) {
			assertThat(errors(member(null, bad))).as(bad).hasSize(1);
		}
	}

	@Test
	void optionalUserPhoneMayBeLeftOut() {
		var user = new CreateUserRequest("Aline", "Uwase", "aline@rma.rw", null, "password123", UserRole.STAFF, null, null, null, null);
		assertThat(errors(user)).isEmpty();
	}
}

package rma.project.rma.controller;

import jakarta.validation.Valid;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import rma.project.rma.dto.AuthResponse;
import rma.project.rma.dto.ChangePasswordRequest;
import rma.project.rma.dto.CreateUserRequest;
import rma.project.rma.dto.ForgotPasswordRequest;
import rma.project.rma.dto.LoginChallengeResponse;
import rma.project.rma.dto.LoginRequest;
import rma.project.rma.dto.LoginResendRequest;
import rma.project.rma.dto.LoginVerifyRequest;
import rma.project.rma.dto.MeResponse;
import rma.project.rma.dto.MessageResponse;
import rma.project.rma.dto.PasswordResetTokenStatusResponse;
import rma.project.rma.dto.ResetPasswordRequest;
import rma.project.rma.dto.SignupRequest;
import rma.project.rma.dto.UpdateUserRequest;
import rma.project.rma.dto.UserResponse;
import rma.project.rma.entity.User;
import rma.project.rma.security.JwtService;
import rma.project.rma.security.UserPrincipal;
import rma.project.rma.service.AuthService;
import rma.project.rma.service.PasswordResetService;
import rma.project.rma.service.UserCrudService;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class UserController {

	private final AuthService authService;
	private final UserCrudService userCrudService;
	private final JwtService jwtService;
	private final PasswordResetService passwordResetService;

	// --- Authentication ---

	@PostMapping("/auth/signup")
	@ResponseStatus(HttpStatus.CREATED)
	public AuthResponse signup(@Valid @RequestBody SignupRequest request) {
		return authService.signup(request);
	}

	@PostMapping("/auth/login")
	public LoginChallengeResponse login(@Valid @RequestBody LoginRequest request) {
		return authService.initiateLogin(request);
	}

	@PostMapping("/auth/login/verify")
	public AuthResponse verifyLogin(@Valid @RequestBody LoginVerifyRequest request) {
		return authService.verifyLogin(request);
	}

	@PostMapping("/auth/login/resend")
	public LoginChallengeResponse resendLoginOtp(@Valid @RequestBody LoginResendRequest request) {
		return authService.resendLoginOtp(request.challengeId());
	}

	@PostMapping("/auth/forgot-password")
	public MessageResponse forgotPassword(@Valid @RequestBody ForgotPasswordRequest request) {
		return passwordResetService.requestReset(request);
	}

	@GetMapping("/auth/reset-password/validate")
	public PasswordResetTokenStatusResponse validateResetToken(
			@org.springframework.web.bind.annotation.RequestParam("token") java.util.UUID token) {
		return passwordResetService.validateToken(token);
	}

	@PostMapping("/auth/reset-password")
	public MessageResponse resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
		return passwordResetService.resetPassword(request);
	}

	// --- CRUD ---

	@GetMapping("/users")
	@PreAuthorize("hasRole('ADMIN')")
	public List<UserResponse> listUsers() {
		return userCrudService.listAll();
	}

	/** Must be registered before {@code /users/{id}} so {@code me} is not parsed as a numeric id. */
	@GetMapping("/users/me")
	@PreAuthorize("isAuthenticated()")
	public MeResponse currentUser(@AuthenticationPrincipal UserPrincipal principal) {
		return new MeResponse(userCrudService.getById(principal.id(), principal));
	}

	@PostMapping("/users/me/change-password")
	@PreAuthorize("isAuthenticated()")
	public AuthResponse changePassword(
			@Valid @RequestBody ChangePasswordRequest request, @AuthenticationPrincipal UserPrincipal principal) {
		User user = userCrudService.changeOwnPassword(request, principal);
		String token = jwtService.createAccessToken(user);
		return new AuthResponse(token, UserResponse.from(user));
	}

	@GetMapping("/users/{id}")
	@PreAuthorize("hasRole('ADMIN') or @userAuth.isSelf(#id)")
	public UserResponse getUser(@PathVariable Long id, @AuthenticationPrincipal UserPrincipal current) {
		return userCrudService.getById(id, current);
	}

	@PostMapping("/users")
	@ResponseStatus(HttpStatus.CREATED)
	@PreAuthorize("hasRole('ADMIN')")
	public UserResponse createUser(@Valid @RequestBody CreateUserRequest request) {
		return userCrudService.create(request);
	}

	@PutMapping("/users/{id}")
	@PreAuthorize("hasRole('ADMIN') or @userAuth.isSelf(#id)")
	public UserResponse updateUser(
			@PathVariable Long id,
			@Valid @RequestBody UpdateUserRequest request,
			@AuthenticationPrincipal UserPrincipal current) {
		return userCrudService.update(id, request, current);
	}

	@DeleteMapping("/users/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@PreAuthorize("hasRole('ADMIN')")
	public void deleteUser(@PathVariable Long id) {
		userCrudService.delete(id);
	}
}

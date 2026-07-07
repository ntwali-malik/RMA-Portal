package rma.project.rma.controller;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import rma.project.rma.dto.AuthResponse;
import rma.project.rma.dto.ChangePasswordRequest;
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
import rma.project.rma.dto.UserResponse;
import rma.project.rma.entity.User;
import rma.project.rma.security.JwtService;
import rma.project.rma.security.UserPrincipal;
import rma.project.rma.service.AuthService;
import rma.project.rma.service.PasswordResetService;
import rma.project.rma.service.UserCrudService;

/**
 * Same behaviour as {@code /api/v1/auth/*} for clients that call {@code /api/users/*}.
 */
@RestController
@RequestMapping("/api/users")
@RequiredArgsConstructor
public class UsersAuthCompatController {

	private final AuthService authService;
	private final UserCrudService userCrudService;
	private final JwtService jwtService;
	private final PasswordResetService passwordResetService;

	@PostMapping("/signup")
	@ResponseStatus(HttpStatus.CREATED)
	public AuthResponse signup(@Valid @RequestBody SignupRequest request) {
		return authService.signup(request);
	}

	@PostMapping("/login")
	public LoginChallengeResponse login(@Valid @RequestBody LoginRequest request) {
		return authService.initiateLogin(request);
	}

	@PostMapping("/login/verify")
	public AuthResponse verifyLogin(@Valid @RequestBody LoginVerifyRequest request) {
		return authService.verifyLogin(request);
	}

	@PostMapping("/login/resend")
	public LoginChallengeResponse resendLoginOtp(@Valid @RequestBody LoginResendRequest request) {
		return authService.resendLoginOtp(request.challengeId());
	}

	@PostMapping("/forgot-password")
	public MessageResponse forgotPassword(@Valid @RequestBody ForgotPasswordRequest request) {
		return passwordResetService.requestReset(request);
	}

	@GetMapping("/reset-password/validate")
	public PasswordResetTokenStatusResponse validateResetToken(@RequestParam("token") java.util.UUID token) {
		return passwordResetService.validateToken(token);
	}

	@PostMapping("/reset-password")
	public MessageResponse resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
		return passwordResetService.resetPassword(request);
	}

	@GetMapping("/me")
	@PreAuthorize("isAuthenticated()")
	public MeResponse currentUser(@AuthenticationPrincipal UserPrincipal principal) {
		return new MeResponse(userCrudService.getById(principal.id(), principal));
	}

	@PostMapping("/me/change-password")
	@PreAuthorize("isAuthenticated()")
	public AuthResponse changePassword(
			@Valid @RequestBody ChangePasswordRequest request, @AuthenticationPrincipal UserPrincipal principal) {
		User user = userCrudService.changeOwnPassword(request, principal);
		String token = jwtService.createAccessToken(user);
		return new AuthResponse(token, UserResponse.from(user));
	}
}

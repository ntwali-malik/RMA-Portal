package rma.project.rma.notification;

public record OtpDeliveryResult(boolean emailDelivered, boolean consoleFallback) {

	public String userMessage() {
		if (consoleFallback) {
			return "OTP generated — check the server console if the email did not arrive (dev fallback enabled)";
		}
		return "OTP sent to your email — enter the code from that message";
	}
}

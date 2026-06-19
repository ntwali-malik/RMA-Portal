package rma.project.rma.notification;

public record OtpDeliveryResult(boolean emailDelivered, boolean phoneDelivered) {

	public boolean anyDelivered() {
		return emailDelivered || phoneDelivered;
	}

	public boolean bothDelivered() {
		return emailDelivered && phoneDelivered;
	}

	public String userMessage() {
		if (bothDelivered()) {
			return "OTP sent to your email and phone — use the same code from either message";
		}
		if (emailDelivered()) {
			return "OTP sent to your email only (SMS could not be delivered)";
		}
		return "OTP sent to your phone only (email could not be delivered)";
	}
}

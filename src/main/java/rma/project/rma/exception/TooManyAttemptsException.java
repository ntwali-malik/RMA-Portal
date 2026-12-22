package rma.project.rma.exception;

import lombok.Getter;

/** The caller must wait before trying again (HTTP 429). */
@Getter
public class TooManyAttemptsException extends RuntimeException {

	private final long retryAfterSeconds;

	public TooManyAttemptsException(String message, long retryAfterSeconds) {
		super(message);
		this.retryAfterSeconds = retryAfterSeconds;
	}
}

package rma.project.rma.notification;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import rma.project.rma.config.AfricasTalkingProperties;

@Component
@RequiredArgsConstructor
@Slf4j
public class AfricasTalkingSmsClient {

	private static final int SUCCESS_STATUS_CODE = 101;

	private final AfricasTalkingProperties properties;

	public boolean isConfigured() {
		return StringUtils.hasText(properties.username()) && StringUtils.hasText(properties.apiKey());
	}

	public void send(String toE164, String message) {
		if (!isConfigured()) {
			throw new IllegalStateException(
					"Africa's Talking is not configured: set africastalking.username and africastalking.api-key");
		}
		MultiValueMap<String, String> body = new LinkedMultiValueMap<>();
		body.add("username", properties.username().trim());
		body.add("to", toE164);
		body.add("message", message);
		if (StringUtils.hasText(properties.senderId())) {
			body.add("from", properties.senderId().trim());
		}

		RestClient client = RestClient.builder().baseUrl(properties.messagingBaseUrl()).build();
		try {
			SendSmsResponse response = client.post()
					.uri("/version1/messaging")
					.header("apiKey", properties.apiKey().trim())
					.accept(MediaType.APPLICATION_JSON)
					.contentType(MediaType.APPLICATION_FORM_URLENCODED)
					.body(body)
					.retrieve()
					.body(SendSmsResponse.class);

			if (response == null || !response.hasSuccessfulDelivery(toE164)) {
				String detail = response != null ? response.summary() : "empty response";
				throw new IllegalStateException("Africa's Talking did not confirm SMS delivery: " + detail);
			}
		} catch (RestClientResponseException e) {
			log.error(
					"Africa's Talking HTTP {} for {}: {}",
					e.getStatusCode().value(),
					toE164,
					e.getResponseBodyAsString());
			throw new IllegalStateException(
					"Africa's Talking rejected SMS: " + e.getStatusCode() + " " + e.getResponseBodyAsString(), e);
		}
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	private static final class SendSmsResponse {

		@JsonProperty("SMSMessageData")
		private SmsMessageData smsMessageData;

		boolean hasSuccessfulDelivery(String toE164) {
			if (smsMessageData == null || smsMessageData.recipients == null) {
				return false;
			}
			return smsMessageData.recipients.stream()
					.anyMatch(r -> r.isSuccess() && (r.number == null || r.number.equals(toE164)));
		}

		String summary() {
			if (smsMessageData == null) {
				return "no SMSMessageData";
			}
			if (smsMessageData.message != null) {
				return smsMessageData.message;
			}
			if (smsMessageData.recipients == null || smsMessageData.recipients.isEmpty()) {
				return "no recipients";
			}
			Recipient first = smsMessageData.recipients.get(0);
			return first.status + " (" + first.statusCode + ")";
		}
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	private static final class SmsMessageData {

		private String message;
		private List<Recipient> recipients;
	}

	@JsonIgnoreProperties(ignoreUnknown = true)
	private static final class Recipient {

		private int statusCode;
		private String number;
		private String status;

		boolean isSuccess() {
			return statusCode == SUCCESS_STATUS_CODE
					|| (status != null && status.equalsIgnoreCase("Success"));
		}
	}
}

package rma.project.rma.dto;

/** Formats shared by request validation; the portal's forms apply the same rules (src/utils/fieldRules.js). */
public final class FieldFormats {

	/** Rwanda Revenue Authority TIN. */
	public static final String TIN = "^\\d{9}$";
	public static final String TIN_MESSAGE = "TIN must be exactly 9 digits";

	/** Rwanda mobile number, saved as 07XXXXXXXX; empty is allowed where the field is optional. */
	public static final String PHONE = "^(07[2389]\\d{7})?$";
	public static final String PHONE_MESSAGE =
			"Phone number must be a Rwanda mobile number of 10 digits starting with 072, 073, 078 or 079";

	public static final String DIGITS = "^\\d*$";
	public static final String DIGITS_MESSAGE = "MoMo code must contain digits only";

	private FieldFormats() {}
}

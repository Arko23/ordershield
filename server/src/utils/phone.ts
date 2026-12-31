import { AppError } from "./errors";

export const BD_PHONE_REGEX = /^01[3-9]\d{8}$/;
const BENGALI_DIGIT_REGEX = /[০-৯]/g;

/**
 * Transliterates Bengali numerals (`০-৯`) to ASCII digits (`0-9`).
 */
function transliterateBengaliDigits(value: string): string {
  return value.replace(BENGALI_DIGIT_REGEX, (digit) =>
    String(digit.charCodeAt(0) - 0x09e6)
  );
}

/**
 * Normalizes a Bangladeshi mobile number into the canonical 11-digit format
 * `01XXXXXXXXX` (where the third digit is `3-9`).
 *
 * Examples:
 * - `+8801711-000000` -> `01711000000`
 * - `008801711000000` -> `01711000000`
 * - `8801711000000`   -> `01711000000`
 * - `01711 000 000`   -> `01711000000`
 * - `০১৭১১-০০০০০০`    -> `01711000000`
 */
export function normalizeBdPhone(raw: string): string {
  const ascii = transliterateBengaliDigits(raw);
  const stripped = ascii.trim().replace(/[\s\-().]+/g, "");
  const normalized = stripped.replace(/^(?:\+88|0088|88)(?=01)/, "");

  if (!BD_PHONE_REGEX.test(normalized)) {
    throw new AppError(
      400,
      "INVALID_BD_PHONE",
      "Enter a valid 11-digit Bangladeshi mobile number (e.g. 01711-000000)"
    );
  }

  return normalized;
}

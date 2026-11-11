/**
 * Shared Indian vehicle number validation & formatting utilities.
 * Used by simple-loading-task/page.tsx, simple-unloading-task/page.tsx,
 * and edit-task/[id]/page.tsx.
 */

const INDIAN_STATE_CODES = [
  "AN", "AP", "AR", "AS", "BR", "CG", "CH", "DD", "DL", "DN",
  "GA", "GJ", "HP", "HR", "JH", "JK", "KA", "KL", "LA", "LD",
  "MH", "ML", "MN", "MP", "MZ", "NL", "OD", "PB", "PY", "RJ",
  "SK", "TN", "TR", "TS", "UK", "UP", "WB",
]

/**
 * Auto-formats a raw vehicle number input into standard Indian format:
 * e.g. "mh12ab1234" → "MH 12 AB 1234"
 *      "mh12a1234"  → "MH 12 A 1234"
 *
 * After stripping spaces and uppercasing, the function reconstructs the
 * number segment-by-segment so that spaces are inserted automatically as
 * the user types:
 *   - chars 0-1  → state code  (always 2 letters)
 *   - chars 2-3  → RTO code    (always 2 digits)
 *   - remaining  → series + registration number, detected dynamically:
 *       · If the next 2 chars are both letters → 2-letter series (e.g. AB)
 *       · Otherwise, if the next char is a letter → 1-letter series (e.g. A)
 *       · Registration number follows (up to 4 digits)
 */
export function formatVehicleNumber(raw: string): string {
  // Strip all spaces, uppercase
  const clean = raw.replace(/\s+/g, "").toUpperCase()

  // State code only (≤ 2 chars)
  if (clean.length <= 2) return clean

  // State + partial/full RTO code (3–4 chars)
  if (clean.length <= 4) return `${clean.slice(0, 2)} ${clean.slice(2)}`

  const state = clean.slice(0, 2)
  const rto   = clean.slice(2, 4)
  const rest  = clean.slice(4)       // everything after the RTO digits

  // State + RTO + partial series, not yet enough to determine series length
  if (rest.length === 0) return `${state} ${rto}`

  // Detect series length from character types:
  //   2-letter series: next two chars are both letters (e.g. "AB...")
  //   1-letter series: next char is a letter (e.g. "A...")
  const twoLetterSeries = rest.length >= 2 && /^[A-Z]{2}/.test(rest)

  if (twoLetterSeries) {
    const series = rest.slice(0, 2)
    const num    = rest.slice(2, 6)   // up to 4 digits
    return num.length > 0
      ? `${state} ${rto} ${series} ${num}`
      : `${state} ${rto} ${series}`
  }

  // 1-letter series (or series not yet entered)
  const series = rest.slice(0, 1)
  const num    = rest.slice(1, 5)    // up to 4 digits
  return num.length > 0
    ? `${state} ${rto} ${series} ${num}`
    : `${state} ${rto} ${series}`
}

/**
 * Returns an error string if the vehicle number is invalid, or "" if valid.
 * Expected format: "MH 12 AB 1234" (state code, district, series, number)
 */
export function getVehicleValidationError(vehicleNo: string): string {
  if (!vehicleNo.trim()) return ""

  const parts = vehicleNo.trim().split(" ")

  // Must have exactly 4 parts
  if (parts.length < 4) return "Format: MH 12 AB 1234"

  const [stateCode, districtCode, series, number] = parts

  // State code: 2 uppercase letters, must be a valid Indian state
  if (!/^[A-Z]{2}$/.test(stateCode)) return "Invalid state code (e.g. MH)"
  if (!INDIAN_STATE_CODES.includes(stateCode)) return `Unknown state code: ${stateCode}`

  // District code: 2 digits
  if (!/^\d{2}$/.test(districtCode)) return "District code must be 2 digits (e.g. 12)"

  // Series: 1–2 uppercase letters
  if (!/^[A-Z]{1,2}$/.test(series)) return "Series must be 1–2 letters (e.g. A or AB)"

  // Number: exactly 4 digits
  if (!/^\d{4}$/.test(number)) return "Number must be exactly 4 digits (e.g. 1234)"

  return "" // valid
}

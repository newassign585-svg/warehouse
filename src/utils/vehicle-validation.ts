/**
 * Shared Indian vehicle number validation & formatting utilities.
 * Used by create-do/page.tsx and simple-loading-task/page.tsx.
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
 */
export function formatVehicleNumber(raw: string): string {
  // Strip all spaces, uppercase
  const clean = raw.replace(/\s+/g, "").toUpperCase()

  if (clean.length <= 2) return clean
  if (clean.length <= 4) return `${clean.slice(0, 2)} ${clean.slice(2)}`
  if (clean.length <= 6) return `${clean.slice(0, 2)} ${clean.slice(2, 4)} ${clean.slice(4)}`
  return `${clean.slice(0, 2)} ${clean.slice(2, 4)} ${clean.slice(4, 6)} ${clean.slice(6, 10)}`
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

  // Series: 1–3 uppercase letters
  if (!/^[A-Z]{1,3}$/.test(series)) return "Series must be 1–3 letters (e.g. AB)"

  // Number: 1–4 digits
  if (!/^\d{1,4}$/.test(number)) return "Number must be 1–4 digits (e.g. 1234)"

  return "" // valid
}

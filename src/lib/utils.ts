import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// ─── Operational Date Logic ───────────────────────────────────────────────────
// Business Rule: Records starting between 12:00 AM (inclusive) and 4:00 AM
// (exclusive) belong to the PREVIOUS operational date.
// Records starting at or after 4:00 AM belong to the current calendar date.
//
// All calculations are performed in IST (Asia/Kolkata, UTC+5:30).
//
// @param calendarDate  YYYY-MM-DD string of the calendar date (IST)
// @param startTime     HH:MM string of the start time (IST, 24-hour)
// @returns             YYYY-MM-DD string of the operational date
export function getOperationalDate(calendarDate: string, startTime: string): string {
  if (!calendarDate || !startTime) return calendarDate

  const [hStr, mStr] = startTime.split(":")
  const hour = parseInt(hStr, 10)
  const minute = parseInt(mStr, 10)

  // 00:00 (inclusive) to 03:59 (inclusive) → previous operational date
  if (hour >= 0 && (hour < 3 || (hour === 3 && minute <= 59))) {
    // Subtract one day from calendarDate
    const [y, mo, d] = calendarDate.split("-").map(Number)
    const dt = new Date(y, mo - 1, d) // local date — no timezone shift
    dt.setDate(dt.getDate() - 1)
    const year = dt.getFullYear()
    const month = String(dt.getMonth() + 1).padStart(2, "0")
    const day = String(dt.getDate()).padStart(2, "0")
    return `${year}-${month}-${day}`
  }

  // 04:00 and later → same calendar date
  return calendarDate
}

// Get the current operational date in IST.
// Between midnight and 4 AM IST, returns yesterday's date.
export function getCurrentOperationalDate(): string {
  const now = new Date()
  // Get current IST date and time components
  const istStr = now.toLocaleString("en-CA", { timeZone: "Asia/Kolkata", hour12: false })
  // en-CA gives "YYYY-MM-DD, HH:MM:SS"
  const [datePart, timePart] = istStr.split(", ")
  const timeStr = (timePart ?? "").substring(0, 5) // "HH:MM"
  return getOperationalDate(datePart, timeStr)
}

const IST_OFFSET_MS = 330 * 60 * 1000

/** Returns the Indian Standard Time (IST) greeting for the given epoch ms. */
export function getISTGreeting(timestampMs: number = Date.now()): string {
  const safeMs = Number.isFinite(timestampMs) ? timestampMs : Date.now()
  // IST is permanently UTC+05:30 (no DST), avoiding locale-specific "24" hour formatting quirks.
  const istHour = new Date(safeMs + IST_OFFSET_MS).getUTCHours()
  if (istHour >= 4 && istHour < 12) return "Good Morning"
  if (istHour >= 12 && istHour < 17) return "Good Afternoon"
  return "Good Evening"
}

// ─── Timezone-safe date utilities ─────────────────────────────────────────────
export const dateUtils = {
  // Get current date in local timezone as YYYY-MM-DD string
  getCurrentLocalDate: (): string => {
    const today = new Date()
    const year = today.getFullYear()
    const month = String(today.getMonth() + 1).padStart(2, "0")
    const day = String(today.getDate()).padStart(2, "0")
    return `${year}-${month}-${day}`
  },

  // Get current IST date in YYYY-MM-DD (using Intl, works on UTC servers too)
  getCurrentISTDate: (): string => {
    return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
  },

  // Get current time in local timezone as HH:MM string
  getCurrentLocalTime: (): string => {
    const now = new Date()
    const hours = String(now.getHours()).padStart(2, "0")
    const minutes = String(now.getMinutes()).padStart(2, "0")
    return `${hours}:${minutes}`
  },

  // Get current IST time as HH:MM (24-hour)
  getCurrentISTTime: (): string => {
    return new Date().toLocaleTimeString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
  },

  // Format date for database storage - ONLY the date part (YYYY-MM-DD)
  formatForDatabase: (date: string, time: string): string => {
    return date
  },

  // Convert date object to local YYYY-MM-DD string (timezone-safe)
  dateToLocalString: (date: Date): string => {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, "0")
    const day = String(date.getDate()).padStart(2, "0")
    return `${year}-${month}-${day}`
  },

  // Create date in local timezone to avoid shifts
  createLocalDate: (year: number, month: number, day: number): Date => {
    return new Date(year, month, day)
  },

  // Parse date string safely (avoid timezone conversion)
  parseLocalDate: (dateStr: string): Date => {
    const [year, month, day] = dateStr.split("-").map(Number)
    return new Date(year, month - 1, day) // month is 0-indexed
  },

  // Get start of day in UTC (YYYY-MM-DD format for direct string comparison)
  getDateStartUTC: (dateString: string): string => {
    // Simply return the date string as-is - no timezone conversion needed
    // Database stores dates in YYYY-MM-DD format
    return dateString
  },

  // Get end of day in UTC (YYYY-MM-DD format for direct string comparison)
  getDateEndUTC: (dateString: string): string => {
    // Simply return the date string as-is - no timezone conversion needed
    // Filter will use .lte with this to include entire day
    return dateString
  },
}

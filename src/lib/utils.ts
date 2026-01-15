import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Timezone-safe date utilities
export const dateUtils = {
  // Get current date in local timezone as YYYY-MM-DD string
  getCurrentLocalDate: (): string => {
    const today = new Date()
    const year = today.getFullYear()
    const month = String(today.getMonth() + 1).padStart(2, "0")
    const day = String(today.getDate()).padStart(2, "0")
    return `${year}-${month}-${day}`
  },

  // Get current time in local timezone as HH:MM string
  getCurrentLocalTime: (): string => {
    const now = new Date()
    const hours = String(now.getHours()).padStart(2, "0")
    const minutes = String(now.getMinutes()).padStart(2, "0")
    return `${hours}:${minutes}`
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

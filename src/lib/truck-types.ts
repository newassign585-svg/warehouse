export interface TruckTypeSpec {
  code: string
  maxVolume: number
  maxWeightT: number
}

export const TRUCK_TYPES: TruckTypeSpec[] = [
  { code: "T1", maxVolume: 21000, maxWeightT: 9 },
  { code: "T4", maxVolume: 40000, maxWeightT: 27 },
  { code: "T2", maxVolume: 28000, maxWeightT: 16 },
  { code: "T5", maxVolume: 33000, maxWeightT: 21 },
  { code: "T6", maxVolume: 50000, maxWeightT: 33 },
  { code: "A5", maxVolume: 33000, maxWeightT: 25 },
  { code: "A8", maxVolume: 40000, maxWeightT: 29 },
  { code: "U2", maxVolume: 32000, maxWeightT: 16 },
  { code: "T3", maxVolume: 30300, maxWeightT: 22 },
  { code: "T8", maxVolume: 40000, maxWeightT: 25 },
  { code: "A2", maxVolume: 28000, maxWeightT: 18.5 },
  { code: "TA", maxVolume: 21000, maxWeightT: 10 },
  { code: "X8", maxVolume: 21000, maxWeightT: 10 },
]

export function getTruckTypeSpec(code: string | null | undefined): TruckTypeSpec | null {
  if (!code) return null
  const upper = code.trim().toUpperCase()
  return TRUCK_TYPES.find((t) => t.code === upper) ?? null
}

/**
 * Compute Estimated Time of Completion (ETC) in minutes:
 * - Powder (Bags): 45 mins per 10 tons (4.5 mins / ton)
 * - Bar (Box): 20 mins per 10 tons (2.0 mins / ton)
 */
export function computeProductEtcMinutes(
  unit: string | null | undefined,
  totalWeightKg: number,
): number | null {
  if (!Number.isFinite(totalWeightKg) || totalWeightKg <= 0) return null
  const u = (unit ?? "").trim().toUpperCase()
  const tonnes = totalWeightKg / 1000
  if (u.includes("BAG")) {
    return Math.round(tonnes * 4.5 * 100) / 100
  }
  if (u.includes("BOX")) {
    return Math.round(tonnes * 2.0 * 100) / 100
  }
  return null
}

export function formatEtcMinutes(mins: number | null | undefined): string {
  if (mins === null || mins === undefined || !Number.isFinite(mins) || mins <= 0) return "—"
  const totalSec = Math.round(mins * 60)
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return s > 0 && m < 5 ? `${m}m ${s}s` : `${m}m`
  return `${s}s`
}

export interface DelayCategorySpec {
  id: string
  label: string
  subcategories: readonly string[]
}

/**
 * DockFlow Management Intelligence — Product-to-product delay reason master
 * 5 Categories, 23 Subcategories
 */
export const DELAY_REASON_CATEGORIES: readonly DelayCategorySpec[] = [
  {
    id: "equipment",
    label: "Equipment",
    subcategories: [
      "BOPT Breakdown",
      "Reach Truck Breakdown",
      "BOPT Speed Was Less",
      "RT Speed Was Less",
      "BOPT Shortage",
      "RT Shortage",
      "BOPT Battery Was Down",
      "RT Battery Was Down",
    ],
  },
  {
    id: "infrastructure",
    label: "Infrastructure",
    subcategories: [
      "Wet Floor",
      "Dock Maintenance",
      "Warehouse Space",
      "Longer Movements",
    ],
  },
  {
    id: "manpower",
    label: "Manpower",
    subcategories: [
      "Loader Shortage",
      "RT Operator Shortage",
      "BOPT Operator Shortage",
    ],
  },
  {
    id: "material",
    label: "Material",
    subcategories: [
      "Product Unavailable",
      "QC Not Clear",
      "Packing Issue",
      "Product Change",
    ],
  },
  {
    id: "truck",
    label: "Truck",
    subcategories: [
      "Driver Unavailable",
      "Floor Damage",
      "Tarpaulin",
      "Foul Smell",
    ],
  },
] as const

export const INCHARGE_DELAY_REASON_CATEGORIES: readonly DelayCategorySpec[] =
  DELAY_REASON_CATEGORIES.map((cat) =>
    cat.id === "manpower"
      ? {
          ...cat,
          subcategories: [...cat.subcategories, "Supervisor Inefficiency"],
        }
      : cat,
  )

export const BAY_IDLE_REASONS = [
  "No Truck Assigned",
  "Truck Positioning Delay",
  "Dock Maintenance",
  "BOPT / Reach Truck Unavailable",
  "Manpower / Loader Shortage",
  "Material Pending",
  "Shift Changeover",
  "Supervisor Unavailable",
  "Other",
] as const

export const UNLOAD_REASONS = [
  "Wrong products",
  "Credit blocked",
  "Over weight",
  "Under weight",
  "Truck/Transporter Issue",
  "Order Cancelled",
] as const

export type UnloadReason = (typeof UNLOAD_REASONS)[number]

/**
 * Optional grace period (in minutes) added to expected completion time (ETC)
 * before requiring a delay category + subcategory. Defaults to 0 minutes.
 */
export const ETC_GRACE_MINUTES = Math.max(
  0,
  Number(process.env.NEXT_PUBLIC_ETC_GRACE_MINUTES ?? 0) || 0,
)

export function isEtcExceeded(
  startedAtIso: string | null | undefined,
  etcMinutes: number | null | undefined,
  endedAtMs: number = Date.now(),
): { exceeded: boolean; elapsedMin: number; limitMin: number } {
  if (etcMinutes === null || etcMinutes === undefined || !Number.isFinite(etcMinutes) || etcMinutes <= 0 || !startedAtIso) {
    return { exceeded: false, elapsedMin: 0, limitMin: 0 }
  }
  const sMs = new Date(
    startedAtIso.includes("+") || startedAtIso.endsWith("Z") ? startedAtIso : `${startedAtIso}Z`,
  ).getTime()
  if (Number.isNaN(sMs)) {
    return { exceeded: false, elapsedMin: 0, limitMin: etcMinutes + ETC_GRACE_MINUTES }
  }
  const elapsedMin = Math.max(0, (endedAtMs - sMs) / 60000)
  const limitMin = etcMinutes + ETC_GRACE_MINUTES
  return { exceeded: elapsedMin > limitMin, elapsedMin, limitMin }
}

export function formatStructuredDelayReason(category: string, subcategory: string): string {
  return `${category.trim()} — ${subcategory.trim()}`
}

export function resolveDelayReasonFromPayload(
  body: {
    delayCategory?: unknown
    delaySubcategory?: unknown
    delayReason?: unknown
  },
  options?: { allowInchargeReasons?: boolean },
): { valid: boolean; formatted: string; error?: string } {
  const categories = options?.allowInchargeReasons
    ? INCHARGE_DELAY_REASON_CATEGORIES
    : DELAY_REASON_CATEGORIES
  const catRaw = typeof body.delayCategory === "string" ? body.delayCategory.trim() : ""
  const subRaw = typeof body.delaySubcategory === "string" ? body.delaySubcategory.trim() : ""

  if (catRaw || subRaw) {
    const cat = categories.find(
      (c) => c.label.toLowerCase() === catRaw.toLowerCase() || c.id.toLowerCase() === catRaw.toLowerCase(),
    )
    if (!cat) {
      return { valid: false, formatted: "", error: "Select a valid delay category." }
    }
    const sub = cat.subcategories.find((s) => s.toLowerCase() === subRaw.toLowerCase())
    if (!sub) {
      return { valid: false, formatted: "", error: `Select a valid subcategory under ${cat.label}.` }
    }
    return { valid: true, formatted: formatStructuredDelayReason(cat.label, sub) }
  }

  const rawReason = typeof body.delayReason === "string" ? body.delayReason.trim() : ""
  if (rawReason) {
    for (const cat of categories) {
      for (const sub of cat.subcategories) {
        if (
          rawReason.toLowerCase() === formatStructuredDelayReason(cat.label, sub).toLowerCase() ||
          rawReason.toLowerCase() === `${cat.label}: ${sub}`.toLowerCase()
        ) {
          return { valid: true, formatted: formatStructuredDelayReason(cat.label, sub) }
        }
      }
    }
    return { valid: false, formatted: "", error: "Please select a valid delay category and subcategory." }
  }

  return { valid: false, formatted: "", error: "Delay category and subcategory are required." }
}

export function isValidUnloadReason(reason: string): boolean {
  const clean = reason.trim().toLowerCase()
  return UNLOAD_REASONS.some((r) => r.toLowerCase() === clean)
}

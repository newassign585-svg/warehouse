"use client"

import { useState, useEffect, useCallback, useMemo } from "react"
import {
  Truck,
  Weight,
  FileCheck2,
  PackageMinus,
  Calendar,
  Filter,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  GitBranch,
  Info,
  Warehouse,
  AlertTriangle,
  ArrowRight,
  Package,
} from "lucide-react"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { getCurrentOperationalDate } from "@/lib/utils"
import { DELAY_REASON_CATEGORIES } from "@/lib/reason-masters"
import { computeProductEtcMinutes } from "@/lib/truck-types"

interface RawTaskRow {
  id: number
  loading_date: string | null
  description: string | null
  bay_number: string | null
  status: string | null
  task_type: string | null
  invoice_signed: boolean | null
  linked_unloaded_tonnes?: number | null
  do_master?: { vehicle_no?: string | null } | Array<{ vehicle_no?: string | null }> | null
  loading_task_dos?: Array<{
    do_master?: { vehicle_no?: string | null } | Array<{ vehicle_no?: string | null }> | null
  }> | null
  loading_task_products?: Array<{
    id?: number
    status?: string | null
    planned_quantity?: number | null
    actual_quantity?: number | null
    started_at?: string | null
    completed_at?: string | null
    etc_minutes?: number | null
    delay_reason?: string | null
    product?: {
      id?: number
      product_code?: string | null
      name?: string | null
      unit?: string | null
      unit_weight?: number | null
    } | Array<{
      id?: number
      product_code?: string | null
      name?: string | null
      unit?: string | null
      unit_weight?: number | null
    }> | null
  }> | null
  loading_task_product_runs?: Array<{
    loading_task_product_id?: number | null
    started_at?: string | null
    ended_at?: string | null
    status?: string | null
  }> | null
  loading_task_submissions?: Array<{
    loading_task_submission_products?: Array<{
      quantity?: number | null
      product?: { unit_weight?: number | null } | Array<{ unit_weight?: number | null }> | null
    }> | null
  }> | null
}

function getPreviousDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number)
  const dt = new Date(y, (m || 1) - 1, d || 1)
  dt.setDate(dt.getDate() - 1)
  const yy = dt.getFullYear()
  const mm = String(dt.getMonth() + 1).padStart(2, "0")
  const dd = String(dt.getDate()).padStart(2, "0")
  return `${yy}-${mm}-${dd}`
}

function formatHeaderDateLabel(dateStr: string, todayStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number)
  const dt = new Date(y, (m || 1) - 1, d || 1)
  const formatted = dt.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
  return dateStr === todayStr ? `Today, ${formatted}` : formatted
}

function isUnloadingTask(t: RawTaskRow): boolean {
  return (
    t.task_type === "unloading" ||
    (typeof t.description === "string" && t.description.startsWith("UNLOADING:"))
  )
}

function getNormalizedVehicleKey(t: RawTaskRow): string {
  const dm = Array.isArray(t.do_master) ? t.do_master[0] : t.do_master
  const childDmRaw = t.loading_task_dos?.[0]?.do_master
  const childDm = Array.isArray(childDmRaw) ? childDmRaw[0] : childDmRaw
  const raw =
    dm?.vehicle_no ||
    childDm?.vehicle_no ||
    (t.description ? t.description.replace(/^UNLOADING:/, "").trim() : "") ||
    ""
  const normalized = raw.replace(/\s+/g, "").toUpperCase()
  return normalized || `TASK-${t.id}`
}

function isTaskDone(t: RawTaskRow): boolean {
  return t.status === "completed" || (t.loading_task_submissions?.length ?? 0) > 0
}

function computeDoneTonnage(t: RawTaskRow): number {
  const subs = t.loading_task_submissions ?? []
  const subProducts = subs[0]?.loading_task_submission_products ?? []
  if (subProducts.length > 0) {
    return (
      subProducts.reduce((sum, sp) => {
        const prod = Array.isArray(sp.product) ? sp.product[0] : sp.product
        return sum + (Number(sp.quantity) || 0) * (Number(prod?.unit_weight) || 0)
      }, 0) / 1000
    )
  }
  const ltp = t.loading_task_products ?? []
  return (
    ltp.reduce((sum, lp) => {
      const prod = Array.isArray(lp.product) ? lp.product[0] : lp.product
      const qty = Number(lp.actual_quantity ?? lp.planned_quantity) || 0
      return sum + qty * (Number(prod?.unit_weight) || 0)
    }, 0) / 1000
  )
}

function computeKpiSummary(tasks: RawTaskRow[], bayFilter: string) {
  const filtered =
    bayFilter === "all"
      ? tasks
      : tasks.filter((t) => String(t.bay_number ?? "").trim() === bayFilter)

  const totalVehicles = new Set<string>()
  const loadedVehicles = new Set<string>()
  const invoicedVehicles = new Set<string>()
  const unloadedVehicles = new Set<string>()

  let loadingDoneT = 0
  let unloadingDoneT = 0
  let invoicedDoneT = 0

  for (const t of filtered) {
    const vKey = getNormalizedVehicleKey(t)
    totalVehicles.add(vKey)

    const unload = isUnloadingTask(t)
    const done = isTaskDone(t)

    if (!unload && done) {
      loadedVehicles.add(vKey)
      loadingDoneT += computeDoneTonnage(t)
    }
    if (!unload && Boolean(t.invoice_signed)) {
      invoicedVehicles.add(vKey)
      if (done) {
        invoicedDoneT += Math.max(
          0,
          computeDoneTonnage(t) - (Number(t.linked_unloaded_tonnes) || 0),
        )
      }
    }
    if (unload && done) {
      unloadedVehicles.add(vKey)
      unloadingDoneT += computeDoneTonnage(t)
    }
  }

  const totalTrucks = totalVehicles.size
  const loadedTrucks = loadedVehicles.size
  const invoicedTrucks = invoicedVehicles.size
  const unloadedTrucks = unloadedVehicles.size
  const totalTonnage = loadingDoneT + unloadingDoneT

  return {
    totalTrucks,
    loadedTrucks,
    invoicedTrucks,
    unloadedTrucks,
    loadingDoneT,
    unloadingDoneT,
    invoicedDoneT,
    totalTonnage,
    loadedPct: totalTrucks > 0 ? Math.round((loadedTrucks / totalTrucks) * 100) : 0,
    invoicedPct: totalTrucks > 0 ? Math.round((invoicedTrucks / totalTrucks) * 100) : 0,
    unloadedPct: totalTrucks > 0 ? Math.round((unloadedTrucks / totalTrucks) * 100) : 0,
  }
}

const LOSS_CATEGORY_META: Record<string, { label: string; color: string }> = {
  Equipment:      { label: "Equipment Related",      color: "#9333ea" },
  Manpower:       { label: "Manpower Related",       color: "#3b82f6" },
  Material:       { label: "Material Related",       color: "#22c55e" },
  Infrastructure: { label: "Infrastructure Related", color: "#eab308" },
  Truck:          { label: "Truck Related",          color: "#ec4899" },
  Others:         { label: "Others / Unspecified",   color: "#9ca3af" },
}

const LOSS_CATEGORY_ORDER = ["Equipment", "Manpower", "Material", "Infrastructure", "Truck", "Others"] as const

function parseTsMs(iso: string | null | undefined): number {
  if (!iso) return NaN
  const normalized = iso.includes("+") || iso.endsWith("Z") ? iso : `${iso}Z`
  return new Date(normalized).getTime()
}

function parseDelayCategoryAndReason(raw: string | null | undefined): {
  category: string
  subcategory: string
} {
  const clean = (raw ?? "").trim()
  if (!clean) return { category: "Others", subcategory: "Unspecified Delay" }

  for (const cat of DELAY_REASON_CATEGORIES) {
    const lowerClean = clean.toLowerCase()
    const prefixDash = `${cat.label.toLowerCase()} — `
    const prefixColon = `${cat.label.toLowerCase()}: `
    if (lowerClean.startsWith(prefixDash)) {
      return { category: cat.label, subcategory: clean.slice(prefixDash.length).trim() || cat.label }
    }
    if (lowerClean.startsWith(prefixColon)) {
      return { category: cat.label, subcategory: clean.slice(prefixColon.length).trim() || cat.label }
    }
    const matchedSub = cat.subcategories.find((s) => s.toLowerCase() === lowerClean)
    if (matchedSub) {
      return { category: cat.label, subcategory: matchedSub }
    }
  }

  return { category: "Others", subcategory: clean }
}

function formatLossDur(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "0 min"
  if (minutes >= 60) {
    return `${(minutes / 60).toFixed(1)} hrs`
  }
  return `${Math.round(minutes)} min`
}

interface LossSubcategoryItem {
  reason: string
  minutes: number
  count: number
}

interface LossCategoryBucket {
  key: string
  label: string
  color: string
  minutes: number
  pct: number
  reasons: LossSubcategoryItem[]
}

interface TopLossReasonItem {
  reason: string
  categoryKey: string
  categoryLabel: string
  color: string
  minutes: number
  count: number
  pct: number
}

function computeLossTreeSummary(tasks: RawTaskRow[], bayFilter: string) {
  const filtered =
    bayFilter === "all"
      ? tasks
      : tasks.filter((t) => String(t.bay_number ?? "").trim() === bayFilter)

  let totalPlannedEtcMin = 0
  let totalActualMin = 0
  let totalLossMin = 0
  let timedTrucksCount = 0
  let delayedTrucksCount = 0

  const catMinutes = new Map<string, number>()
  const catReasons = new Map<string, Map<string, { minutes: number; count: number }>>()

  const addAttributedLoss = (category: string, subcategory: string, minutes: number) => {
    if (minutes <= 0) return
    catMinutes.set(category, (catMinutes.get(category) ?? 0) + minutes)
    const rMap = catReasons.get(category) ?? new Map<string, { minutes: number; count: number }>()
    const prev = rMap.get(subcategory) ?? { minutes: 0, count: 0 }
    prev.minutes += minutes
    prev.count += 1
    rMap.set(subcategory, prev)
    catReasons.set(category, rMap)
  }

  for (const t of filtered) {
    const items = t.loading_task_products ?? []
    if (items.length === 0) continue

    const runsByProduct = new Map<number, number>()
    for (const r of t.loading_task_product_runs ?? []) {
      if (r.status !== "closed" || !r.loading_task_product_id || !r.started_at || !r.ended_at) continue
      const sMs = parseTsMs(r.started_at)
      const eMs = parseTsMs(r.ended_at)
      if (!Number.isNaN(sMs) && !Number.isNaN(eMs) && eMs > sMs) {
        const pid = Number(r.loading_task_product_id)
        runsByProduct.set(pid, (runsByProduct.get(pid) ?? 0) + (eMs - sMs) / 60000)
      }
    }

    let truckEtcMin = 0
    let truckActualMin = 0
    const delayedItems: Array<{ category: string; subcategory: string; excessMin: number }> = []
    let hasAnyTimedProduct = false

    for (const p of items) {
      // Only include completed products; active running time sums closed runs (excludes hold/transfer pauses)
      if (p.status !== "completed" && !p.completed_at) continue
      const hasRuns = p.id ? runsByProduct.has(Number(p.id)) : false
      let actualMin = hasRuns ? (runsByProduct.get(Number(p.id)) ?? 0) : 0
      if (!hasRuns && p.started_at && p.completed_at) {
        const sMs = parseTsMs(p.started_at)
        const eMs = parseTsMs(p.completed_at)
        if (!Number.isNaN(sMs) && !Number.isNaN(eMs) && eMs > sMs) {
          actualMin = (eMs - sMs) / 60000
        }
      }
      if (actualMin <= 0) continue

      hasAnyTimedProduct = true
      const prod = Array.isArray(p.product) ? p.product[0] : p.product
      const qty = Number(p.actual_quantity ?? p.planned_quantity) || 0
      const weightKg = qty * (Number(prod?.unit_weight) || 0)
      const etcMin =
        p.etc_minutes !== null && p.etc_minutes !== undefined && Number(p.etc_minutes) > 0
          ? Number(p.etc_minutes)
          : (computeProductEtcMinutes(prod?.unit, weightKg) ?? 0)

      truckEtcMin += etcMin
      truckActualMin += actualMin

      const excessMin = Math.max(0, actualMin - etcMin)
      if (excessMin > 0) {
        const parsed = parseDelayCategoryAndReason(p.delay_reason)
        delayedItems.push({ ...parsed, excessMin })
      }
    }

    if (!hasAnyTimedProduct) continue

    timedTrucksCount += 1
    totalPlannedEtcMin += truckEtcMin
    totalActualMin += truckActualMin

    const truckLossMin = Math.max(0, truckActualMin - truckEtcMin)
    if (truckLossMin <= 0) continue

    delayedTrucksCount += 1
    totalLossMin += truckLossMin

    const totalPositiveExcess = delayedItems.reduce((s, d) => s + d.excessMin, 0)
    if (totalPositiveExcess > 0) {
      for (const d of delayedItems) {
        const share = (d.excessMin / totalPositiveExcess) * truckLossMin
        addAttributedLoss(d.category, d.subcategory, share)
      }
    } else {
      addAttributedLoss("Others", "Unspecified Delay", truckLossMin)
    }
  }

  const lossPctOfActual =
    totalActualMin > 0 ? Math.min(100, (totalLossMin / totalActualMin) * 100) : 0

  const categories: LossCategoryBucket[] = LOSS_CATEGORY_ORDER.map((key) => {
    const minutes = catMinutes.get(key) ?? 0
    const rMap = catReasons.get(key)
    const reasons: LossSubcategoryItem[] = rMap
      ? Array.from(rMap.entries())
          .map(([reason, stats]) => ({ reason, minutes: stats.minutes, count: stats.count }))
          .sort((a, b) => b.minutes - a.minutes)
      : []
    const meta = LOSS_CATEGORY_META[key]
    return {
      key,
      label: meta.label,
      color: meta.color,
      minutes,
      pct: totalLossMin > 0 ? Math.round((minutes / totalLossMin) * 100) : 0,
      reasons,
    }
  })
    .filter((c) => c.minutes > 0 || c.key !== "Others")
    .sort((a, b) => b.minutes - a.minutes)

  const topReasons: TopLossReasonItem[] = categories
    .flatMap((cat) =>
      cat.reasons.map((r) => ({
        reason: r.reason,
        categoryKey: cat.key,
        categoryLabel: cat.label,
        color: cat.color,
        minutes: r.minutes,
        count: r.count,
        pct: totalLossMin > 0 ? Math.round((r.minutes / totalLossMin) * 100) : 0,
      })),
    )
    .sort((a, b) => b.minutes - a.minutes)

  return {
    totalPlannedEtcMin,
    totalActualMin,
    totalLossMin,
    lossPctOfActual,
    timedTrucksCount,
    delayedTrucksCount,
    categories,
    topReasons,
  }
}

function LossDonutChart({
  categories,
  totalLossMin,
  activeKey,
  onHoverKey,
}: {
  categories: LossCategoryBucket[]
  totalLossMin: number
  activeKey: string | null
  onHoverKey: (key: string | null) => void
}) {
  const size = 176
  const strokeWidth = 26
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const nonZero = useMemo(
    () => categories.filter((c) => c.minutes > 0),
    [categories],
  )
  const activeCat = activeKey ? nonZero.find((c) => c.key === activeKey) ?? null : null

  const segments = useMemo(() => {
    if (totalLossMin <= 0) return []
    let cumulative = 0
    return nonZero.map((c) => {
      const len = (c.minutes / totalLossMin) * circumference
      const seg = { ...c, len, offset: -cumulative }
      cumulative += len
      return seg
    })
  }, [nonZero, totalLossMin, circumference])

  return (
    <div className="relative flex items-center justify-center flex-shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={totalLossMin <= 0 ? "#dcfce7" : "#f3f4f6"}
          strokeWidth={strokeWidth}
        />
        {segments.map((seg) => {
          const isDimmed = activeKey !== null && activeKey !== seg.key
          return (
            <circle
              key={seg.key}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth={activeKey === seg.key ? strokeWidth + 4 : strokeWidth}
              strokeDasharray={`${seg.len} ${circumference}`}
              strokeDashoffset={seg.offset}
              opacity={isDimmed ? 0.35 : 1}
              className="transition-all duration-300 cursor-pointer"
              onMouseEnter={() => onHoverKey(seg.key)}
              onMouseLeave={() => onHoverKey(null)}
              onClick={() => onHoverKey(activeKey === seg.key ? null : seg.key)}
            />
          )
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
        <span className="text-xl font-black text-gray-900 leading-tight">
          {formatLossDur(activeCat ? activeCat.minutes : totalLossMin)}
        </span>
        <span className="text-[11px] font-semibold text-gray-500 leading-tight mt-0.5 truncate max-w-[104px]">
          {activeCat ? activeCat.key : totalLossMin > 0 ? "Time Loss" : "On Schedule"}
        </span>
      </div>
    </div>
  )
}

function formatHrs(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "0.0 hrs"
  return `${(minutes / 60).toFixed(1)} hrs`
}

function formatHmDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "00h 00m"
  const totalSec = Math.round(minutes * 60)
  if (totalSec < 60) return `${totalSec}s`
  const totalMin = Math.round(minutes)
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m`
}

interface ProductPerformanceRow {
  key: string
  name: string
  code: string
  weightT: number
  totalMin: number
  trucksCount: number
  throughputTph: number
  avgLoadMin: number
}

function computeProductPerformanceSummary(tasks: RawTaskRow[], bayFilter: string) {
  const filtered =
    bayFilter === "all"
      ? tasks
      : tasks.filter((t) => String(t.bay_number ?? "").trim() === bayFilter)

  const byProduct = new Map<
    string,
    {
      name: string
      code: string
      weightT: number
      totalMin: number
      truckKeys: Set<string>
    }
  >()

  for (const t of filtered) {
    // Loading dispatches only so unloading doesn't distort outbound loading speeds
    if (isUnloadingTask(t)) continue
    const items = t.loading_task_products ?? []
    if (items.length === 0) continue

    const vKey = getNormalizedVehicleKey(t)
    const runsByProduct = new Map<number, number>()
    for (const r of t.loading_task_product_runs ?? []) {
      if (r.status !== "closed" || !r.loading_task_product_id || !r.started_at || !r.ended_at) continue
      const sMs = parseTsMs(r.started_at)
      const eMs = parseTsMs(r.ended_at)
      if (!Number.isNaN(sMs) && !Number.isNaN(eMs) && eMs > sMs) {
        const pid = Number(r.loading_task_product_id)
        runsByProduct.set(pid, (runsByProduct.get(pid) ?? 0) + (eMs - sMs) / 60000)
      }
    }

    for (const p of items) {
      if (p.status !== "completed" && !p.completed_at) continue
      const hasRuns = p.id ? runsByProduct.has(Number(p.id)) : false
      let activeMin = hasRuns ? (runsByProduct.get(Number(p.id)) ?? 0) : 0
      if (!hasRuns && p.started_at && p.completed_at) {
        const sMs = parseTsMs(p.started_at)
        const eMs = parseTsMs(p.completed_at)
        if (!Number.isNaN(sMs) && !Number.isNaN(eMs) && eMs > sMs) {
          activeMin = (eMs - sMs) / 60000
        }
      }
      if (activeMin <= 0) continue

      const prod = Array.isArray(p.product) ? p.product[0] : p.product
      const prodName = prod?.name?.trim() || prod?.product_code?.trim() || "Unknown Product"
      const prodCode = prod?.product_code?.trim() || ""
      const key = prod?.id ? `id:${prod.id}` : `name:${prodName.toLowerCase()}`
      const qty = Number(p.actual_quantity ?? p.planned_quantity) || 0
      const weightT = (qty * (Number(prod?.unit_weight) || 0)) / 1000

      const entry = byProduct.get(key) ?? {
        name: prodName,
        code: prodCode,
        weightT: 0,
        totalMin: 0,
        truckKeys: new Set<string>(),
      }
      entry.weightT += weightT
      entry.totalMin += activeMin
      entry.truckKeys.add(vKey)
      byProduct.set(key, entry)
    }
  }

  const allProducts: ProductPerformanceRow[] = Array.from(byProduct.entries())
    .map(([key, v]) => {
      const trucksCount = v.truckKeys.size
      const totalHrs = v.totalMin / 60
      return {
        key,
        name: v.name,
        code: v.code,
        weightT: v.weightT,
        totalMin: v.totalMin,
        trucksCount,
        throughputTph: totalHrs > 0 ? v.weightT / totalHrs : 0,
        avgLoadMin: trucksCount > 0 ? v.totalMin / trucksCount : 0,
      }
    })
    .sort((a, b) => b.weightT - a.weightT)

  const topFour = allProducts.slice(0, 4)
  const rest = allProducts.slice(4)

  const displayRows: ProductPerformanceRow[] = [...topFour]
  if (rest.length > 0) {
    const restWeight = rest.reduce((s, r) => s + r.weightT, 0)
    const restMin = rest.reduce((s, r) => s + r.totalMin, 0)
    const restTruckSet = new Set<string>()
    for (const r of rest) {
      const raw = byProduct.get(r.key)
      if (raw) {
        for (const tk of raw.truckKeys) restTruckSet.add(tk)
      }
    }
    const restTrucks = restTruckSet.size || rest.reduce((s, r) => s + r.trucksCount, 0)
    const restHrs = restMin / 60
    displayRows.push({
      key: "__others__",
      name: `Others (${rest.length})`,
      code: "",
      weightT: restWeight,
      totalMin: restMin,
      trucksCount: restTrucks,
      throughputTph: restHrs > 0 ? restWeight / restHrs : 0,
      avgLoadMin: restTrucks > 0 ? restMin / restTrucks : 0,
    })
  }

  return {
    allProducts,
    displayRows,
  }
}

function computeBayUtilisation(
  lossData: { totalPlannedEtcMin: number; totalLossMin: number },
  bayFilter: string,
) {
  const bayCount = bayFilter === "all" ? 12 : 1
  const availableMin = 16 * bayCount * 60
  const productiveMin = Math.max(0, lossData.totalPlannedEtcMin)
  const lossMin = Math.max(0, lossData.totalLossMin)
  const idleMin = Math.max(0, availableMin - (productiveMin + lossMin))
  const utilisationPct =
    availableMin > 0 ? Math.min(100, Math.round((productiveMin / availableMin) * 100)) : 0

  return {
    bayCount,
    availableMin,
    productiveMin,
    lossMin,
    idleMin,
    utilisationPct,
  }
}

function BayUtilisationGauge({ pct }: { pct: number }) {
  const clamped = Math.max(0, Math.min(100, pct))
  const width = 180
  const height = 104
  const strokeWidth = 22
  const r = (width - strokeWidth) / 2
  const cx = width / 2
  const cy = height - 10
  const halfCirc = Math.PI * r
  const filledLen = (clamped / 100) * halfCirc

  return (
    <div className="relative flex flex-col items-center justify-end flex-shrink-0" style={{ width, height }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke="#e5e7eb"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
        {clamped > 0 && (
          <path
            d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
            fill="none"
            stroke="#22c55e"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${filledLen} ${halfCirc}`}
            className="transition-all duration-500"
          />
        )}
      </svg>
      <div className="absolute bottom-2 flex flex-col items-center text-center pointer-events-none">
        <span className="text-2xl font-black text-gray-900 leading-none">{clamped}%</span>
        <span className="text-[11px] font-semibold text-gray-500 mt-1">Utilisation</span>
      </div>
    </div>
  )
}

function ProgressRing({
  pct,
  color = "#22c55e",
  trackColor = "#e5e7eb",
}: {
  pct: number
  color?: string
  trackColor?: string
}) {
  const clamped = Math.max(0, Math.min(100, pct))
  const size = 46
  const stroke = 4.5
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference - (clamped / 100) * circumference

  return (
    <div className="relative flex items-center justify-center flex-shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-all duration-500"
        />
      </svg>
      <span className="absolute text-[11px] font-extrabold text-gray-800">{clamped}%</span>
    </div>
  )
}

function DeltaLine({
  diff,
  unitLabel,
  fallbackText,
}: {
  diff: number | null
  unitLabel: string
  fallbackText: string
}) {
  if (diff === null) {
    return <p className="text-[11px] text-gray-500 font-medium truncate">{fallbackText}</p>
  }
  const positive = diff >= 0
  return (
    <p
      className={`text-[11px] font-semibold flex items-center gap-0.5 truncate ${
        positive ? "text-emerald-600" : "text-rose-600"
      }`}
    >
      {positive ? <ArrowUp className="h-3 w-3 flex-shrink-0" /> : <ArrowDown className="h-3 w-3 flex-shrink-0" />}
      <span>
        {positive ? "+" : ""}
        {unitLabel} vs yesterday
      </span>
    </p>
  )
}

export default function SpectatorManagementIntelligence({
  date,
  onDateChange,
}: {
  date: string
  onDateChange?: (nextDate: string) => void
}) {
  const supabase = useMemo(() => createClientComponentClient(), [])
  const todayStr = getCurrentOperationalDate()
  const prevDate = useMemo(() => getPreviousDate(date), [date])

  const [allTasks, setAllTasks] = useState<RawTaskRow[]>([])
  const [bayFilter, setBayFilter] = useState<string>("all")
  const [activeLossCategory, setActiveLossCategory] = useState<string | null>(null)
  const [showAllReasonsModal, setShowAllReasonsModal] = useState<boolean>(false)
  const [showAllProductsModal, setShowAllProductsModal] = useState<boolean>(false)
  const [loading, setLoading] = useState<boolean>(true)
  const [lastUpdated, setLastUpdated] = useState<string>("")

  const fetchIntelligence = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/do-tasks?dateFrom=${encodeURIComponent(prevDate)}&dateTo=${encodeURIComponent(date)}&status=all&includeOpen=false&includeSubmissions=true`,
        { cache: "no-store" },
      )
      if (!res.ok) return
      const json = await res.json()
      setAllTasks((json.tasks as RawTaskRow[]) ?? [])
      setLastUpdated(
        new Date().toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
          timeZone: "Asia/Kolkata",
        }),
      )
    } catch (err) {
      console.error("Failed to fetch Management Intelligence:", err)
    } finally {
      setLoading(false)
    }
  }, [date, prevDate])

  useEffect(() => {
    setLoading(true)
    fetchIntelligence()
    const poll = setInterval(fetchIntelligence, 30000)
    const channel = supabase
      .channel("spectator-management-intelligence")
      .on("postgres_changes", { event: "*", schema: "public", table: "loading_tasks" }, fetchIntelligence)
      .on("postgres_changes", { event: "*", schema: "public", table: "loading_task_submissions" }, fetchIntelligence)
      .on("postgres_changes", { event: "*", schema: "public", table: "loading_task_products" }, fetchIntelligence)
      .subscribe()

    return () => {
      clearInterval(poll)
      supabase.removeChannel(channel)
    }
  }, [supabase, fetchIntelligence])

  const bayOptions = useMemo(() => {
    const bays = new Set<string>()
    for (let i = 1; i <= 12; i++) bays.add(String(i))
    for (const t of allTasks) {
      if (t.bay_number && String(t.bay_number).trim()) {
        bays.add(String(t.bay_number).trim())
      }
    }
    return Array.from(bays).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  }, [allTasks])

  const todaySummary = useMemo(
    () =>
      computeKpiSummary(
        allTasks.filter((t) => t.loading_date === date),
        bayFilter,
      ),
    [allTasks, date, bayFilter],
  )

  const yesterdaySummary = useMemo(
    () =>
      computeKpiSummary(
        allTasks.filter((t) => t.loading_date === prevDate),
        bayFilter,
      ),
    [allTasks, prevDate, bayFilter],
  )

  const lossSummary = useMemo(
    () =>
      computeLossTreeSummary(
        allTasks.filter((t) => t.loading_date === date),
        bayFilter,
      ),
    [allTasks, date, bayFilter],
  )

  const selectedLossCat = useMemo(
    () =>
      activeLossCategory
        ? lossSummary.categories.find((c) => c.key === activeLossCategory) ?? null
        : null,
    [activeLossCategory, lossSummary.categories],
  )

  const yesterdayLossSummary = useMemo(
    () =>
      computeLossTreeSummary(
        allTasks.filter((t) => t.loading_date === prevDate),
        bayFilter,
      ),
    [allTasks, prevDate, bayFilter],
  )

  const bayUtil = useMemo(
    () => computeBayUtilisation(lossSummary, bayFilter),
    [lossSummary, bayFilter],
  )

  const yesterdayBayUtil = useMemo(
    () => computeBayUtilisation(yesterdayLossSummary, bayFilter),
    [yesterdayLossSummary, bayFilter],
  )

  const bayUtilPpDelta =
    yesterdayBayUtil.productiveMin > 0
      ? bayUtil.utilisationPct - yesterdayBayUtil.utilisationPct
      : null

  const productPerf = useMemo(
    () =>
      computeProductPerformanceSummary(
        allTasks.filter((t) => t.loading_date === date),
        bayFilter,
      ),
    [allTasks, date, bayFilter],
  )

  const loadedTruckDelta =
    yesterdaySummary.loadedTrucks > 0
      ? todaySummary.loadedTrucks - yesterdaySummary.loadedTrucks
      : null
  const tonnageDeltaPct =
    yesterdaySummary.totalTonnage > 0
      ? Math.round(
          ((todaySummary.totalTonnage - yesterdaySummary.totalTonnage) /
            yesterdaySummary.totalTonnage) *
            100,
        )
      : null
  const invoiceDelta =
    yesterdaySummary.invoicedTrucks > 0
      ? todaySummary.invoicedTrucks - yesterdaySummary.invoicedTrucks
      : null
  const unloadedTruckDelta =
    yesterdaySummary.unloadedTrucks > 0
      ? todaySummary.unloadedTrucks - yesterdaySummary.unloadedTrucks
      : null

  return (
    <div className="space-y-4">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-extrabold text-gray-900 tracking-tight">
            Management Intelligence
          </h1>
          <p className="text-xs text-gray-500">
            Warehouse Operations Analytics &amp; Performance
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Date Chip */}
          <label className="inline-flex items-center gap-1.5 bg-white border border-gray-200 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-gray-700 shadow-sm cursor-pointer hover:border-gray-300">
            <Calendar className="h-3.5 w-3.5 text-gray-500 flex-shrink-0" />
            <span>{formatHeaderDateLabel(date, todayStr)}</span>
            {onDateChange && (
              <input
                type="date"
                value={date}
                onChange={(e) => {
                  if (e.target.value) onDateChange(e.target.value)
                }}
                className="sr-only"
                aria-label="Select analytics date"
              />
            )}
          </label>

          {/* Bay Filter */}
          <div className="inline-flex items-center gap-1.5 bg-white border border-gray-200 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-gray-700 shadow-sm">
            <Filter className="h-3.5 w-3.5 text-gray-400 flex-shrink-0" />
            <select
              value={bayFilter}
              onChange={(e) => setBayFilter(e.target.value)}
              className="bg-transparent focus:outline-none text-xs font-semibold text-gray-700 pr-1 cursor-pointer"
              aria-label="Filter by bay"
            >
              <option value="all">All Bays</option>
              {bayOptions.map((b) => (
                <option key={b} value={b}>
                  Bay {b.padStart(2, "0")}
                </option>
              ))}
            </select>
          </div>

          {/* Live + Updated */}
          <div className="inline-flex items-center gap-2 bg-white border border-gray-200 rounded-xl px-2.5 py-1.5 text-xs shadow-sm">
            <span className="inline-flex items-center gap-1 font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full text-[11px]">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live
            </span>
            {lastUpdated && (
              <span className="text-[11px] text-gray-500 hidden sm:inline">
                Updated: {lastUpdated}
              </span>
            )}
            <button
              type="button"
              onClick={fetchIntelligence}
              className="text-gray-400 hover:text-gray-700 transition-colors"
              aria-label="Refresh intelligence"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Step 1: Top 4 KPI Cards */}
      {loading && allTasks.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-white border border-gray-100 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {/* 1. Loaded Trucks */}
          <div className="bg-white border border-gray-100 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-11 w-11 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center flex-shrink-0">
                <Truck className="h-5 w-5 text-blue-600" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-semibold text-gray-500 truncate">Loaded Trucks</p>
                <p className="text-2xl font-black text-gray-900 leading-tight">
                  {todaySummary.loadedTrucks}
                  <span className="text-base font-bold text-gray-400">
                    {" "}
                    / {todaySummary.totalTrucks}
                  </span>
                </p>
                <p className="text-[11px] font-medium text-gray-500 truncate">
                  Loaded:{" "}
                  <span className="font-bold text-blue-600">
                    {todaySummary.loadingDoneT.toFixed(1)} T
                  </span>
                </p>
                <DeltaLine
                  diff={loadedTruckDelta}
                  unitLabel={`${loadedTruckDelta ?? 0} trucks`}
                  fallbackText="Unique trucks loaded today"
                />
              </div>
            </div>
            <ProgressRing pct={todaySummary.loadedPct} color="#22c55e" />
          </div>

          {/* 2. Total Tonnage (Loading + Unloading) */}
          <div className="bg-white border border-gray-100 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-11 w-11 rounded-2xl bg-amber-50 border border-amber-100 flex items-center justify-center flex-shrink-0">
                <Weight className="h-5 w-5 text-amber-600" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-semibold text-gray-500 truncate">Total Tonnage</p>
                <p className="text-2xl font-black text-gray-900 leading-tight">
                  {todaySummary.totalTonnage.toFixed(1)}
                  <span className="text-sm font-bold text-gray-400 ml-1">T</span>
                </p>
                <p className="text-[11px] font-medium text-gray-500 truncate">
                  Load{" "}
                  <span className="font-bold text-emerald-600">
                    {todaySummary.loadingDoneT.toFixed(1)} T
                  </span>{" "}
                  + Unload{" "}
                  <span className="font-bold text-orange-600">
                    {todaySummary.unloadingDoneT.toFixed(1)} T
                  </span>
                </p>
                {tonnageDeltaPct !== null && (
                  <DeltaLine
                    diff={tonnageDeltaPct}
                    unitLabel={`${tonnageDeltaPct}%`}
                    fallbackText=""
                  />
                )}
              </div>
            </div>
          </div>

          {/* 3. Invoices (Dispatched Trucks) */}
          <div className="bg-white border border-gray-100 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-11 w-11 rounded-2xl bg-purple-50 border border-purple-100 flex items-center justify-center flex-shrink-0">
                <FileCheck2 className="h-5 w-5 text-purple-600" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-semibold text-gray-500 truncate">Invoices</p>
                <p className="text-2xl font-black text-gray-900 leading-tight">
                  {todaySummary.invoicedTrucks}
                  <span className="text-base font-bold text-gray-400">
                    {" "}
                    / {todaySummary.totalTrucks}
                  </span>
                </p>
                <p className="text-[11px] font-medium text-gray-500 truncate">
                  Invoiced:{" "}
                  <span className="font-bold text-purple-600">
                    {todaySummary.invoicedDoneT.toFixed(1)} T
                  </span>
                </p>
                <DeltaLine
                  diff={invoiceDelta}
                  unitLabel={`${invoiceDelta ?? 0} trucks`}
                  fallbackText="Unique trucks invoiced today"
                />
              </div>
            </div>
            <ProgressRing pct={todaySummary.invoicedPct} color="#9333ea" />
          </div>

          {/* 4. Unloading Trucks */}
          <div className="bg-white border border-gray-100 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-11 w-11 rounded-2xl bg-orange-50 border border-orange-100 flex items-center justify-center flex-shrink-0">
                <PackageMinus className="h-5 w-5 text-orange-600" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-semibold text-gray-500 truncate">Unloading Trucks</p>
                <p className="text-2xl font-black text-gray-900 leading-tight">
                  {todaySummary.unloadedTrucks}
                  <span className="text-base font-bold text-gray-400">
                    {" "}
                    / {todaySummary.totalTrucks}
                  </span>
                </p>
                <DeltaLine
                  diff={unloadedTruckDelta}
                  unitLabel={`${unloadedTruckDelta ?? 0} trucks`}
                  fallbackText="Unique trucks unloaded today"
                />
              </div>
            </div>
            <ProgressRing pct={todaySummary.unloadedPct} color="#ea580c" />
          </div>
        </div>
      )}

      {/* Step 2 & 3: Loss Tree – Loading Time Loss + Bay Utilisation */}
      {!(loading && allTasks.length === 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 bg-white border border-gray-100 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center flex-shrink-0">
                  <GitBranch className="h-4 w-4 text-purple-600" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-sm sm:text-base font-extrabold text-gray-900">
                      Loss Tree – Loading Time Loss
                    </h2>
                    <span
                      title="Total Loss = sum across delayed trucks of (Actual Running Time − Planned ETC). Excludes hold & transfer pauses."
                      className="text-gray-400 hover:text-gray-600 cursor-help"
                    >
                      <Info className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500">
                    Running timer vs Planned ETC · Excludes Hold &amp; Transfer time
                  </p>
                </div>
              </div>

              <div className="inline-flex items-center gap-1.5 bg-gray-100/80 border border-gray-200 rounded-xl px-3 py-1.5 text-xs">
                <span className="text-gray-600 font-medium">Total Loss:</span>
                <span className="font-extrabold text-gray-900">
                  {formatLossDur(lossSummary.totalLossMin)}
                </span>
                {lossSummary.totalActualMin > 0 && (
                  <span className="font-bold text-purple-700">
                    ({lossSummary.lossPctOfActual.toFixed(1)}%)
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col md:flex-row items-center gap-6">
              <LossDonutChart
                categories={lossSummary.categories}
                totalLossMin={lossSummary.totalLossMin}
                activeKey={activeLossCategory}
                onHoverKey={setActiveLossCategory}
              />

              <div className="flex-1 w-full space-y-2">
                {lossSummary.categories.map((cat) => {
                  const isSelected = activeLossCategory === cat.key
                  return (
                    <button
                      key={cat.key}
                      type="button"
                      onMouseEnter={() => setActiveLossCategory(cat.key)}
                      onMouseLeave={() => setActiveLossCategory(null)}
                      onClick={() =>
                        setActiveLossCategory((prev) => (prev === cat.key ? null : cat.key))
                      }
                      className={`w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-xl text-left transition-colors ${
                        isSelected ? "bg-purple-50/70" : "hover:bg-gray-50"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="h-3 w-3 rounded-[4px] flex-shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="text-xs sm:text-sm font-semibold text-gray-800 truncate">
                          {cat.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 flex-shrink-0">
                        <span className="text-xs sm:text-sm font-bold text-gray-900 tabular-nums w-16 text-right">
                          {formatLossDur(cat.minutes)}
                        </span>
                        <span
                          className="text-xs sm:text-sm font-extrabold tabular-nums w-10 text-right"
                          style={{ color: cat.minutes > 0 ? cat.color : "#9ca3af" }}
                        >
                          {cat.pct}%
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Supervisor Subcategory Detail Strip (when a category with reasons is hovered/tapped) */}
            {selectedLossCat && selectedLossCat.reasons.length > 0 && (
              <div className="bg-purple-50/50 border border-purple-100 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-purple-900 mr-1">
                  {selectedLossCat.label} reasons:
                </span>
                {selectedLossCat.reasons.map((r) => (
                  <span
                    key={r.reason}
                    className="inline-flex items-center gap-1.5 bg-white border border-purple-200 text-gray-800 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                  >
                    <span>{r.reason}</span>
                    <span className="text-purple-700 font-bold">{formatLossDur(r.minutes)}</span>
                  </span>
                ))}
              </div>
            )}

            {/* Footer Verification Metrics */}
            <div className="pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-500">
              <div className="flex flex-wrap items-center gap-4">
                <span>
                  Planned ETC:{" "}
                  <strong className="text-gray-800">
                    {formatLossDur(lossSummary.totalPlannedEtcMin)}
                  </strong>
                </span>
                <span>
                  Running Time:{" "}
                  <strong className="text-gray-800">
                    {formatLossDur(lossSummary.totalActualMin)}
                  </strong>
                </span>
              </div>
              <span>
                Delayed Trucks:{" "}
                <strong className="text-gray-800">
                  {lossSummary.delayedTrucksCount} / {lossSummary.timedTrucksCount}
                </strong>
              </span>
            </div>
          </div>

          {/* Step 3: Bay Utilisation */}
          <div className="lg:col-span-5 bg-white border border-gray-100 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center flex-shrink-0">
                  <Warehouse className="h-4 w-4 text-purple-600" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-gray-900">
                    Bay Utilisation
                  </h2>
                  <p className="text-[11px] text-gray-500">
                    16h × {bayUtil.bayCount} {bayUtil.bayCount === 1 ? "bay" : "bays"} capacity
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-5">
              <div className="flex flex-col items-center gap-1.5">
                <BayUtilisationGauge pct={bayUtil.utilisationPct} />
                {bayUtilPpDelta !== null ? (
                  <p
                    className={`text-xs font-bold flex items-center gap-0.5 ${
                      bayUtilPpDelta >= 0 ? "text-emerald-600" : "text-rose-600"
                    }`}
                  >
                    {bayUtilPpDelta >= 0 ? (
                      <ArrowUp className="h-3.5 w-3.5" />
                    ) : (
                      <ArrowDown className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {bayUtilPpDelta >= 0 ? "+" : ""}
                      {bayUtilPpDelta} pp vs yesterday
                    </span>
                  </p>
                ) : (
                  <p className="text-[11px] text-gray-400 font-medium">
                    Productive / Available
                  </p>
                )}
              </div>

              <div className="flex-1 w-full space-y-2.5 text-xs sm:text-sm">
                <div className="flex items-center justify-between gap-2 py-1 border-b border-gray-50">
                  <span className="text-gray-600 font-medium">Productive Time</span>
                  <span className="font-extrabold text-gray-900 tabular-nums">
                    {formatHrs(bayUtil.productiveMin)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 py-1 border-b border-gray-50">
                  <span className="text-gray-600 font-medium">Loss Time</span>
                  <span className="font-extrabold text-purple-700 tabular-nums">
                    {formatHrs(bayUtil.lossMin)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 py-1 border-b border-gray-50">
                  <span className="text-gray-600 font-medium">Idle Time</span>
                  <span className="font-extrabold text-gray-700 tabular-nums">
                    {formatHrs(bayUtil.idleMin)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-gray-900 font-semibold">Available Time</span>
                  <span className="font-black text-gray-900 tabular-nums">
                    {formatHrs(bayUtil.availableMin)}
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-gray-100 text-[11px] text-gray-500 flex items-center justify-between gap-2">
              <span>Idle = Available − (Productive + Loss)</span>
              <span>Excludes Hold &amp; Transfer</span>
            </div>
          </div>
        </div>
      )}

      {/* Step 4 & 5: Top Loss Reasons + Product Performance */}
      {!(loading && allTasks.length === 0) && (() => {
        const displayedReasons = lossSummary.topReasons.slice(0, 5)
        const maxReasonMin = lossSummary.topReasons[0]?.minutes ?? 0
        const maxProductTph = Math.max(...productPerf.displayRows.map((p) => p.throughputTph), 0)
        return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 bg-white border border-gray-100 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center flex-shrink-0">
                    <AlertTriangle className="h-4 w-4 text-purple-600" />
                  </div>
                  <h2 className="text-sm sm:text-base font-extrabold text-gray-900">
                    Top Loss Reasons
                  </h2>
                </div>
                {lossSummary.topReasons.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAllReasonsModal(true)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-purple-600 hover:text-purple-800 transition-colors"
                  >
                    <span>View All</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {displayedReasons.length === 0 ? (
                <div className="py-6 text-center text-xs text-gray-400">
                  No delay reasons recorded for {formatHeaderDateLabel(date, todayStr)}.
                </div>
              ) : (
                <div className="space-y-3">
                  {displayedReasons.map((item) => {
                    const widthPct =
                      maxReasonMin > 0
                        ? Math.max(8, Math.round((item.minutes / maxReasonMin) * 100))
                        : 0
                    return (
                      <div
                        key={`${item.categoryKey}-${item.reason}`}
                        className="grid grid-cols-12 items-center gap-2.5 text-xs"
                        title={`${item.categoryLabel}: ${item.reason} (${item.count} occurrence${item.count === 1 ? "" : "s"})`}
                      >
                        <div className="col-span-5 flex items-center gap-1.5 min-w-0">
                          <span
                            className="h-2 w-2 rounded-full flex-shrink-0"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="font-semibold text-gray-800 truncate">
                            {item.reason}
                          </span>
                        </div>
                        <div className="col-span-4">
                          <div className="h-2.5 w-full bg-gray-100 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 via-purple-600 to-violet-600 transition-all duration-500"
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </div>
                        <div className="col-span-3 text-right font-bold text-gray-900 tabular-nums whitespace-nowrap">
                          <span>{formatLossDur(item.minutes)}</span>
                          <span className="text-purple-700 ml-1">({item.pct}%)</span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Step 5: Product Performance */}
            <div className="lg:col-span-7 bg-white border border-gray-100 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col justify-between space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center flex-shrink-0">
                    <Package className="h-4 w-4 text-purple-600" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base font-extrabold text-gray-900">
                      Product Performance
                    </h2>
                    <p className="text-[11px] text-gray-500">
                      Throughput (T/hr) &amp; Avg. Load Time per truck · Excludes Hold &amp; Transfer
                    </p>
                  </div>
                </div>
                {productPerf.allProducts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAllProductsModal(true)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-purple-600 hover:text-purple-800 transition-colors"
                  >
                    <span>View All</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {productPerf.displayRows.length === 0 ? (
                <div className="py-6 text-center text-xs text-gray-400">
                  No completed product timings recorded for {formatHeaderDateLabel(date, todayStr)}.
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-12 items-center gap-2 text-[11px] font-semibold text-gray-500 pb-1 border-b border-gray-100">
                    <span className="col-span-4">Product</span>
                    <span className="col-span-5 text-center">Throughput (T/hr)</span>
                    <span className="col-span-3 text-right">Avg. Load Time</span>
                  </div>
                  {productPerf.displayRows.map((prod) => {
                    const barPct =
                      maxProductTph > 0
                        ? Math.max(8, Math.round((prod.throughputTph / maxProductTph) * 100))
                        : 0
                    return (
                      <div
                        key={prod.key}
                        className="grid grid-cols-12 items-center gap-2 text-xs"
                        title={`${prod.name} · ${prod.weightT.toFixed(2)} T across ${prod.trucksCount} truck${prod.trucksCount === 1 ? "" : "s"}`}
                      >
                        <div className="col-span-4 min-w-0">
                          <p className="font-semibold text-gray-800 truncate">{prod.name}</p>
                        </div>
                        <div className="col-span-5 flex items-center gap-2">
                          <div className="h-2.5 flex-1 bg-gray-100 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-green-500 transition-all duration-500"
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                          <span className="font-extrabold text-gray-900 tabular-nums w-11 text-right flex-shrink-0">
                            {prod.throughputTph.toFixed(1)}
                          </span>
                        </div>
                        <div className="col-span-3 text-right font-bold text-gray-800 tabular-nums whitespace-nowrap">
                          {formatHmDuration(prod.avgLoadMin)}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        )
      })()}

      {/* All Loss Subreasons Modal */}
      <Dialog open={showAllReasonsModal} onOpenChange={setShowAllReasonsModal}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-extrabold text-gray-900">
              <AlertTriangle className="h-4 w-4 text-purple-600" />
              All Loss Reasons ({lossSummary.topReasons.length})
            </DialogTitle>
          </DialogHeader>
          <div className="overflow-y-auto divide-y divide-gray-100 pr-1">
            {lossSummary.topReasons.map((item, idx) => {
              const maxReasonMin = lossSummary.topReasons[0]?.minutes ?? 0
              const widthPct =
                maxReasonMin > 0
                  ? Math.max(8, Math.round((item.minutes / maxReasonMin) * 100))
                  : 0
              return (
                <div
                  key={`${item.categoryKey}-${item.reason}`}
                  className="py-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[11px] font-bold text-gray-400 w-4 flex-shrink-0">
                        {idx + 1}.
                      </span>
                      <span className="font-bold text-gray-900 truncate">{item.reason}</span>
                      <span
                        className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 flex-shrink-0"
                        style={{ borderLeft: `3px solid ${item.color}` }}
                      >
                        {item.categoryKey}
                      </span>
                    </div>
                    <div className="font-bold text-gray-900 tabular-nums whitespace-nowrap flex-shrink-0">
                      {formatLossDur(item.minutes)}{" "}
                      <span className="text-purple-700">({item.pct}%)</span>
                    </div>
                  </div>
                  <div className="h-2 w-full bg-gray-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 via-purple-600 to-violet-600"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </DialogContent>
      </Dialog>

      {/* All Products Performance Modal */}
      <Dialog open={showAllProductsModal} onOpenChange={setShowAllProductsModal}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-extrabold text-gray-900">
              <Package className="h-4 w-4 text-purple-600" />
              All Products Performance ({productPerf.allProducts.length})
            </DialogTitle>
          </DialogHeader>
          <div className="overflow-y-auto pr-1">
            <div className="grid grid-cols-12 gap-2 px-2 py-2 text-[11px] font-bold text-gray-500 border-b border-gray-200 sticky top-0 bg-white">
              <span className="col-span-5">Product</span>
              <span className="col-span-2 text-right">Weight</span>
              <span className="col-span-1 text-right">Trucks</span>
              <span className="col-span-2 text-right">T/hr</span>
              <span className="col-span-2 text-right">Avg Time</span>
            </div>
            <div className="divide-y divide-gray-100">
              {productPerf.allProducts.map((prod) => (
                <div
                  key={prod.key}
                  className="grid grid-cols-12 items-center gap-2 px-2 py-2.5 text-xs hover:bg-gray-50"
                >
                  <div className="col-span-5 min-w-0">
                    <p className="font-semibold text-gray-900 truncate">{prod.name}</p>
                    {prod.code && (
                      <p className="text-[10px] font-mono text-gray-400 truncate">{prod.code}</p>
                    )}
                  </div>
                  <span className="col-span-2 text-right font-semibold text-gray-700 tabular-nums">
                    {prod.weightT.toFixed(2)} T
                  </span>
                  <span className="col-span-1 text-right font-semibold text-gray-700 tabular-nums">
                    {prod.trucksCount}
                  </span>
                  <span className="col-span-2 text-right font-extrabold text-emerald-700 tabular-nums">
                    {prod.throughputTph.toFixed(1)}
                  </span>
                  <span className="col-span-2 text-right font-bold text-gray-800 tabular-nums">
                    {formatHmDuration(prod.avgLoadMin)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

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
  Users,
  ArrowLeft,
  ChevronRight,
  ExternalLink,
  Target,
  Clock,
  BarChart3,
  Gauge,
  TrendingUp,
} from "lucide-react"
import Link from "next/link"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { getCurrentOperationalDate } from "@/lib/utils"
import { DELAY_REASON_CATEGORIES } from "@/lib/reason-masters"
import { computeProductEtcMinutes, getTruckTypeSpec } from "@/lib/truck-types"

interface RawTaskRow {
  id: number
  loading_date: string | null
  description: string | null
  bay_number: string | null
  status: string | null
  task_type: string | null
  truck_type?: string | null
  created_at?: string | null
  invoice_signed: boolean | null
  invoice_signed_at?: string | null
  planned_start_time?: string | null
  planned_end_time?: string | null
  linked_unloaded_tonnes?: number | null
  do_master?: { do_number?: string | null; physical_do_number?: string | null; vehicle_no?: string | null } | Array<{ do_number?: string | null; physical_do_number?: string | null; vehicle_no?: string | null }> | null
  users?: { id?: number; name?: string | null } | Array<{ id?: number; name?: string | null }> | null
  loading_task_dos?: Array<{
    do_master?: { do_number?: string | null; physical_do_number?: string | null; vehicle_no?: string | null } | Array<{ do_number?: string | null; physical_do_number?: string | null; vehicle_no?: string | null }> | null
  }> | null
  loading_task_products?: Array<{
    id?: number
    product_id?: number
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
    product_id?: number | null
    supervisor_id?: number | null
    team_session_id?: number | null
    operational_date?: string | null
    quantity_loaded?: number | null
    started_at?: string | null
    ended_at?: string | null
    status?: string | null
    supervisor?: { id?: number; name?: string | null } | Array<{ id?: number; name?: string | null }> | null
  }> | null
  loading_task_team_sessions?: Array<{
    id?: number
    supervisor_id?: number | null
    loader_ids?: number[] | null
    loader_names?: string[] | null
    bopt_ids?: number[] | null
    bopt_names?: string[] | null
    supervisor?: { id?: number; name?: string | null } | Array<{ id?: number; name?: string | null }> | null
  }> | null
  loading_task_assignments?: Array<{
    loader_id?: number | null
    loaders?: { id?: number; name?: string | null } | Array<{ id?: number; name?: string | null }> | null
  }> | null
  loading_task_bopt_assignments?: Array<{
    bopt_id?: number | null
    bopts?: { id?: number; name?: string | null } | Array<{ id?: number; name?: string | null }> | null
  }> | null
  loading_task_submissions?: Array<{
    remark?: string | null
    loading_task_submission_products?: Array<{
      quantity?: number | null
      product?: { unit_weight?: number | null } | Array<{ unit_weight?: number | null }> | null
    }> | null
  }> | null
}

function shiftDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number)
  const dt = new Date(y, (m || 1) - 1, d || 1)
  dt.setDate(dt.getDate() + deltaDays)
  const yy = dt.getFullYear()
  const mm = String(dt.getMonth() + 1).padStart(2, "0")
  const dd = String(dt.getDate()).padStart(2, "0")
  return `${yy}-${mm}-${dd}`
}

function getPreviousDate(dateStr: string): string {
  return shiftDate(dateStr, -1)
}

function formatShortDayLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number)
  const dt = new Date(y, (m || 1) - 1, d || 1)
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short" })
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

function computePlannedTonnage(t: RawTaskRow): number {
  const ltp = t.loading_task_products ?? []
  return (
    ltp.reduce((sum, lp) => {
      const prod = Array.isArray(lp.product) ? lp.product[0] : lp.product
      const qty = Number(lp.planned_quantity ?? lp.actual_quantity) || 0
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
  let expectedLoadingT = 0
  let expectedUnloadingT = 0
  let totalActiveHrs = 0

  for (const t of filtered) {
    const vKey = getNormalizedVehicleKey(t)
    totalVehicles.add(vKey)

    const unload = isUnloadingTask(t)
    const done = isTaskDone(t)

    if (!unload) {
      expectedLoadingT += computePlannedTonnage(t)
    } else {
      expectedUnloadingT += computePlannedTonnage(t)
    }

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
    if (done) {
      const closedRuns = (t.loading_task_product_runs ?? []).filter(
        (r) => r.status === "closed" && r.started_at && r.ended_at,
      )
      if (closedRuns.length > 0) {
        for (const r of closedRuns) {
          const sMs = parseTsMs(r.started_at)
          const eMs = parseTsMs(r.ended_at)
          if (!Number.isNaN(sMs) && !Number.isNaN(eMs) && eMs > sMs) {
            totalActiveHrs += (eMs - sMs) / 3600000
          }
        }
      } else {
        let prodHrs = 0
        for (const p of t.loading_task_products ?? []) {
          if (p.started_at && p.completed_at) {
            const sMs = parseTsMs(p.started_at)
            const eMs = parseTsMs(p.completed_at)
            if (!Number.isNaN(sMs) && !Number.isNaN(eMs) && eMs > sMs) {
              prodHrs += (eMs - sMs) / 3600000
            }
          }
        }
        if (prodHrs > 0) {
          totalActiveHrs += prodHrs
        } else if (t.planned_start_time && t.planned_end_time) {
          const sIso = t.planned_start_time.includes("+") || t.planned_start_time.endsWith("Z")
            ? t.planned_start_time
            : `${t.planned_start_time}+05:30`
          const eIso = t.planned_end_time.includes("+") || t.planned_end_time.endsWith("Z")
            ? t.planned_end_time
            : `${t.planned_end_time}+05:30`
          const sMs = new Date(sIso).getTime()
          const eMs = new Date(eIso).getTime()
          if (!Number.isNaN(sMs) && !Number.isNaN(eMs) && eMs > sMs) {
            totalActiveHrs += (eMs - sMs) / 3600000
          }
        }
      }
    }
  }

  const totalTrucks = totalVehicles.size
  const loadedTrucks = loadedVehicles.size
  const invoicedTrucks = invoicedVehicles.size
  const unloadedTrucks = unloadedVehicles.size
  const totalTonnage = loadingDoneT + unloadingDoneT
  const expectedTotalT = expectedLoadingT + expectedUnloadingT
  const throughputTph = totalActiveHrs > 0 ? totalTonnage / totalActiveHrs : 0

  return {
    totalTrucks,
    loadedTrucks,
    invoicedTrucks,
    unloadedTrucks,
    loadingDoneT,
    unloadingDoneT,
    invoicedDoneT,
    expectedLoadingT,
    expectedUnloadingT,
    expectedTotalT,
    totalTonnage,
    totalActiveHrs,
    throughputTph,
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
  const size = 154
  const strokeWidth = 22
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
    <div className="relative flex items-center justify-center flex-shrink-0 w-[132px] h-[132px] xl:w-[116px] xl:h-[116px]">
      <svg viewBox={`0 0 ${size} ${size}`} className="-rotate-90 w-full h-full">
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

type ManpowerRoleKey = "supervisors" | "loaders" | "bopts"

interface ManpowerTaskContribution {
  taskId: number
  vehicleNo: string
  bayNumber: string
  isUnload: boolean
  contributedT: number
  activeMin: number
}

interface ManpowerMemberStat {
  key: string
  name: string
  role: ManpowerRoleKey
  targetT: number
  loadingT: number
  unloadingT: number
  totalT: number
  pct: number
  tasksCount: number
  contributions: ManpowerTaskContribution[]
}

interface ManpowerRoleRow {
  role: ManpowerRoleKey
  label: string
  shortLabel: string
  targetPerPersonT: number
  headcount: number
  activeContributors: number
  expectedT: number
  actualT: number
  pct: number
  members: ManpowerMemberStat[]
}

const ROLE_TARGETS: Record<
  ManpowerRoleKey,
  { label: string; shortLabel: string; targetT: number; fixedHeadcount: number }
> = {
  supervisors: { label: "Supervisors", shortLabel: "Supervisor", targetT: 70, fixedHeadcount: 20 },
  loaders: { label: "Loaders", shortLabel: "Loader", targetT: 35, fixedHeadcount: 48 },
  bopts: { label: "BOPT Operators", shortLabel: "BOPT", targetT: 70, fixedHeadcount: 20 },
}

function parseTeamRemarkList(remark: string | null | undefined, key: "Loaders" | "BOPT"): string[] {
  if (!remark) return []
  const match = remark.match(new RegExp(`${key}:\\s*([^|]+)`))
  if (!match) return []
  const val = match[1].trim()
  if (!val || val === "None") return []
  return val.split(",").map((s) => s.trim()).filter(Boolean)
}

function getVehicleDisplay(t: RawTaskRow): string {
  const dm = Array.isArray(t.do_master) ? t.do_master[0] : t.do_master
  const childDmRaw = t.loading_task_dos?.[0]?.do_master
  const childDm = Array.isArray(childDmRaw) ? childDmRaw[0] : childDmRaw
  return (
    dm?.vehicle_no ||
    childDm?.vehicle_no ||
    (t.description ? t.description.replace(/^UNLOADING:/, "").trim() : "") ||
    `Task #${t.id}`
  )
}

function computeManpowerProductivity(
  tasks: RawTaskRow[],
  targetDate: string,
  bayFilter: string,
) {
  const filteredTasks =
    bayFilter === "all"
      ? tasks
      : tasks.filter((t) => String(t.bay_number ?? "").trim() === bayFilter)

  type MemberAccum = {
    name: string
    loadingT: number
    unloadingT: number
    taskMap: Map<number, ManpowerTaskContribution>
  }

  const accums: Record<ManpowerRoleKey, Map<string, MemberAccum>> = {
    supervisors: new Map(),
    loaders: new Map(),
    bopts: new Map(),
  }

  const nameToCanonicalKey: Record<ManpowerRoleKey, Map<string, string>> = {
    supervisors: new Map(),
    loaders: new Map(),
    bopts: new Map(),
  }
  const idToCanonicalKey: Record<ManpowerRoleKey, Map<number, string>> = {
    supervisors: new Map(),
    loaders: new Map(),
    bopts: new Map(),
  }

  const creditMember = (
    role: ManpowerRoleKey,
    id: number | null | undefined,
    rawName: string | null | undefined,
    task: RawTaskRow,
    ton: number,
    activeMin: number,
    isUnload: boolean,
  ) => {
    const cleanName = (rawName ?? "").trim()
    const canonicalById = id ? idToCanonicalKey[role].get(Number(id)) : undefined
    const canonicalByName = cleanName ? nameToCanonicalKey[role].get(cleanName.toLowerCase()) : undefined
    const key =
      canonicalById ||
      canonicalByName ||
      (cleanName ? `name:${cleanName.toLowerCase()}` : id ? `id:${id}` : "")
    if (!key) return

    const existing = accums[role].get(key) ?? {
      name: cleanName || `User #${id}`,
      loadingT: 0,
      unloadingT: 0,
      taskMap: new Map<number, ManpowerTaskContribution>(),
    }

    if (isUnload) existing.unloadingT += ton
    else existing.loadingT += ton

    const prevTask = existing.taskMap.get(task.id) ?? {
      taskId: task.id,
      vehicleNo: getVehicleDisplay(task),
      bayNumber: String(task.bay_number ?? "").trim(),
      isUnload,
      contributedT: 0,
      activeMin: 0,
    }
    prevTask.contributedT += ton
    prevTask.activeMin += activeMin
    existing.taskMap.set(task.id, prevTask)
    accums[role].set(key, existing)
  }

  for (const t of filteredTasks) {
    const unload = isUnloadingTask(t)
    const uwMap = new Map<number, number>()
    for (const lp of t.loading_task_products ?? []) {
      const prod = Array.isArray(lp.product) ? lp.product[0] : lp.product
      const pid = Number(lp.product_id ?? prod?.id)
      if (pid) uwMap.set(pid, Number(prod?.unit_weight) || 0)
    }

    const sessionById = new Map<
      number,
      NonNullable<RawTaskRow["loading_task_team_sessions"]>[number]
    >()
    for (const s of t.loading_task_team_sessions ?? []) {
      if (s.id) sessionById.set(Number(s.id), s)
    }

    const fallbackSupObj = Array.isArray(t.users) ? t.users[0] : t.users
    const remarkText = t.loading_task_submissions?.[0]?.remark

    const fallbackLoaders: Array<{ id?: number | null; name: string }> = []
    for (const a of t.loading_task_assignments ?? []) {
      const l = Array.isArray(a.loaders) ? a.loaders[0] : a.loaders
      if (l?.name) fallbackLoaders.push({ id: l.id ?? a.loader_id, name: l.name })
    }
    if (fallbackLoaders.length === 0 && (t.loading_task_team_sessions?.length ?? 0) > 0) {
      const s = t.loading_task_team_sessions![0]
      const lNames = s.loader_names ?? []
      const lIds = s.loader_ids ?? []
      lNames.forEach((n, idx) => {
        if (n) fallbackLoaders.push({ id: lIds[idx] ?? null, name: n })
      })
    }
    if (fallbackLoaders.length === 0) {
      for (const n of parseTeamRemarkList(remarkText, "Loaders")) {
        fallbackLoaders.push({ name: n })
      }
    }

    const fallbackBopts: Array<{ id?: number | null; name: string }> = []
    for (const b of t.loading_task_bopt_assignments ?? []) {
      const bo = Array.isArray(b.bopts) ? b.bopts[0] : b.bopts
      if (bo?.name) fallbackBopts.push({ id: bo.id ?? b.bopt_id, name: bo.name })
    }
    if (fallbackBopts.length === 0 && (t.loading_task_team_sessions?.length ?? 0) > 0) {
      const s = t.loading_task_team_sessions![0]
      const bNames = s.bopt_names ?? []
      const bIds = s.bopt_ids ?? []
      bNames.forEach((n, idx) => {
        if (n) fallbackBopts.push({ id: bIds[idx] ?? null, name: n })
      })
    }
    if (fallbackBopts.length === 0) {
      for (const n of parseTeamRemarkList(remarkText, "BOPT")) {
        fallbackBopts.push({ name: n })
      }
    }

    const closedRuns = (t.loading_task_product_runs ?? []).filter(
      (r) => r.status === "closed" && (Number(r.quantity_loaded) || 0) > 0,
    )

    if (closedRuns.length > 0) {
      for (const r of closedRuns) {
        const matchesDate = r.operational_date
          ? String(r.operational_date) === targetDate
          : t.loading_date === targetDate
        if (!matchesDate) continue

        const uw = uwMap.get(Number(r.product_id)) ?? 0
        const ton = ((Number(r.quantity_loaded) || 0) * uw) / 1000
        if (ton <= 0) continue

        let runMin = 0
        if (r.started_at && r.ended_at) {
          const sMs = parseTsMs(r.started_at)
          const eMs = parseTsMs(r.ended_at)
          if (!Number.isNaN(sMs) && !Number.isNaN(eMs) && eMs > sMs) {
            runMin = (eMs - sMs) / 60000
          }
        }

        const runSupObj = Array.isArray(r.supervisor) ? r.supervisor[0] : r.supervisor
        const sess = r.team_session_id ? sessionById.get(Number(r.team_session_id)) : undefined
        const sessSupObj = sess ? (Array.isArray(sess.supervisor) ? sess.supervisor[0] : sess.supervisor) : null

        const supId = r.supervisor_id ?? sess?.supervisor_id ?? fallbackSupObj?.id
        const supName = runSupObj?.name ?? sessSupObj?.name ?? fallbackSupObj?.name
        if (supId || supName) {
          creditMember("supervisors", supId, supName, t, ton, runMin, unload)
        }

        let runLoaders: Array<{ id?: number | null; name: string }> = []
        if (sess && (sess.loader_names?.length ?? 0) > 0) {
          const lIds = sess.loader_ids ?? []
          runLoaders = (sess.loader_names ?? [])
            .map((name, idx) => ({ id: lIds[idx] ?? null, name }))
            .filter((x) => Boolean(x.name))
        } else {
          runLoaders = fallbackLoaders
        }
        if (runLoaders.length > 0) {
          const shareT = ton / runLoaders.length
          for (const l of runLoaders) {
            creditMember("loaders", l.id, l.name, t, shareT, runMin, unload)
          }
        }

        let runBopts: Array<{ id?: number | null; name: string }> = []
        if (sess && (sess.bopt_names?.length ?? 0) > 0) {
          const bIds = sess.bopt_ids ?? []
          runBopts = (sess.bopt_names ?? [])
            .map((name, idx) => ({ id: bIds[idx] ?? null, name }))
            .filter((x) => Boolean(x.name))
        } else {
          runBopts = fallbackBopts
        }
        if (runBopts.length > 0) {
          const shareT = ton / runBopts.length
          for (const b of runBopts) {
            creditMember("bopts", b.id, b.name, t, shareT, runMin, unload)
          }
        }
      }
      continue
    }

    // Legacy tasks without runs: attribute on loading_date if completed
    if (t.loading_date !== targetDate || !isTaskDone(t)) continue
    const ton = computeDoneTonnage(t)
    if (ton <= 0) continue

    let taskMin = 0
    for (const p of t.loading_task_products ?? []) {
      if (p.started_at && p.completed_at) {
        const sMs = parseTsMs(p.started_at)
        const eMs = parseTsMs(p.completed_at)
        if (!Number.isNaN(sMs) && !Number.isNaN(eMs) && eMs > sMs) {
          taskMin += (eMs - sMs) / 60000
        }
      }
    }

    if (fallbackSupObj?.id || fallbackSupObj?.name) {
      creditMember("supervisors", fallbackSupObj.id, fallbackSupObj.name, t, ton, taskMin, unload)
    }
    if (fallbackLoaders.length > 0) {
      const shareT = ton / fallbackLoaders.length
      for (const l of fallbackLoaders) {
        creditMember("loaders", l.id, l.name, t, shareT, taskMin, unload)
      }
    }
    if (fallbackBopts.length > 0) {
      const shareT = ton / fallbackBopts.length
      for (const b of fallbackBopts) {
        creditMember("bopts", b.id, b.name, t, shareT, taskMin, unload)
      }
    }
  }

  const roles: ManpowerRoleRow[] = (["supervisors", "loaders", "bopts"] as const).map((role) => {
    const meta = ROLE_TARGETS[role]
    const members: ManpowerMemberStat[] = Array.from(accums[role].entries())
      .map(([key, v]) => {
        const totalT = v.loadingT + v.unloadingT
        return {
          key,
          name: v.name,
          role,
          targetT: meta.targetT,
          loadingT: v.loadingT,
          unloadingT: v.unloadingT,
          totalT,
          pct: meta.targetT > 0 ? Math.round((totalT / meta.targetT) * 100) : 0,
          tasksCount: v.taskMap.size,
          contributions: Array.from(v.taskMap.values()).sort((a, b) => b.contributedT - a.contributedT),
        }
      })
      .sort((a, b) => b.totalT - a.totalT || a.name.localeCompare(b.name))

    const activeContributors = members.filter((m) => m.totalT > 0).length
    const headcount = bayFilter === "all" ? meta.fixedHeadcount : activeContributors
    const expectedT = headcount * meta.targetT
    const actualT = members.reduce((s, m) => s + m.totalT, 0)
    const pct = expectedT > 0 ? Math.round((actualT / expectedT) * 100) : 0

    return {
      role,
      label: meta.label,
      shortLabel: meta.shortLabel,
      targetPerPersonT: meta.targetT,
      headcount,
      activeContributors,
      expectedT,
      actualT,
      pct,
      members,
    }
  })

  const totalExpectedT = roles.reduce((s, r) => s + r.expectedT, 0)
  const totalActualT = roles.reduce((s, r) => s + r.actualT, 0)
  const overallPct = totalExpectedT > 0 ? Math.round((totalActualT / totalExpectedT) * 100) : 0

  return {
    roles,
    totalExpectedT,
    totalActualT,
    overallPct,
  }
}

interface TruckTonnageSlabStat {
  key: "10T" | "15T" | "20T" | "25T" | "30T"
  label: string
  trucksCount: number
  totalMin: number
  avgMin: number
}

const TONNAGE_SLAB_DEFS: ReadonlyArray<{
  key: "10T" | "15T" | "20T" | "25T" | "30T"
  label: string
  match: (capacityT: number) => boolean
}> = [
  { key: "10T", label: "10T", match: (c) => c > 0 && c <= 12.5 },
  { key: "15T", label: "15T", match: (c) => c > 12.5 && c <= 17.5 },
  { key: "20T", label: "20T", match: (c) => c > 17.5 && c <= 22.5 },
  { key: "25T", label: "25T", match: (c) => c > 22.5 && c <= 27.5 },
  { key: "30T", label: "30T", match: (c) => c > 27.5 },
]

function getTaskLoadingActiveMin(t: RawTaskRow): number {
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

  let totalMin = 0
  let hasTimedProduct = false
  for (const p of t.loading_task_products ?? []) {
    const hasRuns = p.id ? runsByProduct.has(Number(p.id)) : false
    let min = hasRuns ? (runsByProduct.get(Number(p.id)) ?? 0) : 0
    if (!hasRuns && p.started_at && p.completed_at) {
      const sMs = parseTsMs(p.started_at)
      const eMs = parseTsMs(p.completed_at)
      if (!Number.isNaN(sMs) && !Number.isNaN(eMs) && eMs > sMs) {
        min = (eMs - sMs) / 60000
      }
    }
    if (min > 0) {
      hasTimedProduct = true
      totalMin += min
    }
  }

  if (hasTimedProduct) return totalMin

  if (t.planned_start_time && t.planned_end_time) {
    const sIso = t.planned_start_time.includes("+") || t.planned_start_time.endsWith("Z")
      ? t.planned_start_time
      : `${t.planned_start_time}+05:30`
    const eIso = t.planned_end_time.includes("+") || t.planned_end_time.endsWith("Z")
      ? t.planned_end_time
      : `${t.planned_end_time}+05:30`
    const sMs = new Date(sIso).getTime()
    const eMs = new Date(eIso).getTime()
    if (!Number.isNaN(sMs) && !Number.isNaN(eMs) && eMs > sMs) {
      return (eMs - sMs) / 60000
    }
  }
  return 0
}

function getTaskDoCount(t: RawTaskRow): number {
  const childDos = t.loading_task_dos ?? []
  if (childDos.length > 0) return childDos.length
  return 1
}

function computeOperationalEfficiency(tasks: RawTaskRow[], bayFilter: string) {
  const filtered =
    bayFilter === "all"
      ? tasks
      : tasks.filter((t) => String(t.bay_number ?? "").trim() === bayFilter)

  // 1. Avg DO Completion Time (created_at -> invoice_signed_at across invoiced DOs)
  let weightedDoMinSum = 0
  let invoicedDosCount = 0

  for (const t of filtered) {
    if (isUnloadingTask(t)) continue
    if (!t.invoice_signed || !t.invoice_signed_at || !t.created_at) continue

    const createdMs = parseTsMs(t.created_at)
    const invoicedMs = parseTsMs(t.invoice_signed_at)
    if (Number.isNaN(createdMs) || Number.isNaN(invoicedMs) || invoicedMs < createdMs) continue

    const durationMin = (invoicedMs - createdMs) / 60000
    const doCount = getTaskDoCount(t)
    weightedDoMinSum += durationMin * doCount
    invoicedDosCount += doCount
  }

  const avgDoCompletionMin = invoicedDosCount > 0 ? weightedDoMinSum / invoicedDosCount : 0

  // 2. Truck Loading Time grouped by 10T, 15T, 20T, 25T, 30T truck capacity (from truck_type, fallback to loaded weight)
  const slabTotals = new Map<
    "10T" | "15T" | "20T" | "25T" | "30T",
    { trucksCount: number; totalMin: number }
  >()
  for (const def of TONNAGE_SLAB_DEFS) {
    slabTotals.set(def.key, { trucksCount: 0, totalMin: 0 })
  }

  for (const t of filtered) {
    if (isUnloadingTask(t) || !isTaskDone(t)) continue
    const loadingMin = getTaskLoadingActiveMin(t)
    if (loadingMin <= 0) continue

    const specCapT = getTruckTypeSpec(t.truck_type)?.maxWeightT ?? 0
    const effectiveT = specCapT > 0 ? specCapT : computeDoneTonnage(t)
    if (effectiveT <= 0) continue

    const slab = TONNAGE_SLAB_DEFS.find((d) => d.match(effectiveT))
    if (!slab) continue

    const entry = slabTotals.get(slab.key)!
    entry.trucksCount += 1
    entry.totalMin += loadingMin
  }

  const slabs: TruckTonnageSlabStat[] = TONNAGE_SLAB_DEFS.map((def) => {
    const entry = slabTotals.get(def.key)!
    return {
      key: def.key,
      label: def.label,
      trucksCount: entry.trucksCount,
      totalMin: entry.totalMin,
      avgMin: entry.trucksCount > 0 ? entry.totalMin / entry.trucksCount : 0,
    }
  })

  return {
    invoicedDosCount,
    avgDoCompletionMin,
    slabs,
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

type ThroughputTrendMode = "tph" | "tday"

interface ThroughputPoint {
  key: string
  label: string
  value: number
  tonnage: number
  hrs: number
  sublabel: string
}

const TREND_SLOTS: ReadonlyArray<{ label: string; startH: number; endH: number }> = [
  { label: "07-09", startH: 7, endH: 9 },
  { label: "09-11", startH: 9, endH: 11 },
  { label: "11-13", startH: 11, endH: 13 },
  { label: "13-15", startH: 13, endH: 15 },
  { label: "15-17", startH: 15, endH: 17 },
  { label: "17-19", startH: 17, endH: 19 },
  { label: "19-21", startH: 19, endH: 21 },
  { label: "21-23", startH: 21, endH: 23 },
  { label: "23-01", startH: 23, endH: 25 },
  { label: "01-03", startH: 25, endH: 27 },
]

function getISTHourFromIso(iso: string | null | undefined): number | null {
  if (!iso) return null
  const ms = parseTsMs(iso)
  if (Number.isNaN(ms)) return null
  const h = Number(
    new Date(ms).toLocaleTimeString("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      hour12: false,
    }),
  )
  return Number.isFinite(h) ? h : null
}

function getSlotIndexForHour(hour: number | null): number {
  if (hour === null) return -1
  // Operational day runs 07:00 AM through 03:00 AM next day (hours 0..2 map to 24..26)
  const normHour = hour < 7 ? hour + 24 : hour
  const idx = TREND_SLOTS.findIndex((s) => normHour >= s.startH && normHour < s.endH)
  if (idx >= 0) return idx
  if (hour >= 3 && hour < 7) return TREND_SLOTS.length - 1
  return -1
}

function computeThroughputTrend(
  allTasks: RawTaskRow[],
  targetDate: string,
  bayFilter: string,
) {
  const filtered =
    bayFilter === "all"
      ? allTasks
      : allTasks.filter((t) => String(t.bay_number ?? "").trim() === bayFilter)

  const slotAccum = TREND_SLOTS.map((s) => ({
    label: s.label,
    tonnage: 0,
    hrs: 0,
  }))

  for (const t of filtered) {
    const uwMap = new Map<number, number>()
    for (const lp of t.loading_task_products ?? []) {
      const prod = Array.isArray(lp.product) ? lp.product[0] : lp.product
      const pid = Number(lp.product_id ?? prod?.id)
      if (pid) uwMap.set(pid, Number(prod?.unit_weight) || 0)
    }

    const closedRuns = (t.loading_task_product_runs ?? []).filter(
      (r) => r.status === "closed" && r.started_at && r.ended_at && (Number(r.quantity_loaded) || 0) > 0,
    )

    if (closedRuns.length > 0) {
      for (const r of closedRuns) {
        const matchesDate = r.operational_date
          ? String(r.operational_date) === targetDate
          : t.loading_date === targetDate
        if (!matchesDate) continue
        const sMs = parseTsMs(r.started_at)
        const eMs = parseTsMs(r.ended_at)
        if (Number.isNaN(sMs) || Number.isNaN(eMs) || eMs <= sMs) continue
        const idx = getSlotIndexForHour(getISTHourFromIso(r.ended_at))
        if (idx < 0) continue
        const uw = uwMap.get(Number(r.product_id)) ?? 0
        slotAccum[idx].tonnage += ((Number(r.quantity_loaded) || 0) * uw) / 1000
        slotAccum[idx].hrs += (eMs - sMs) / 3600000
      }
      continue
    }

    if (t.loading_date !== targetDate || !isTaskDone(t)) continue
    const timedProds = (t.loading_task_products ?? []).filter((p) => p.started_at && p.completed_at)
    if (timedProds.length > 0) {
      for (const p of timedProds) {
        const prod = Array.isArray(p.product) ? p.product[0] : p.product
        const sMs = parseTsMs(p.started_at)
        const eMs = parseTsMs(p.completed_at)
        if (Number.isNaN(sMs) || Number.isNaN(eMs) || eMs <= sMs) continue
        const idx = getSlotIndexForHour(getISTHourFromIso(p.completed_at))
        if (idx < 0) continue
        const qty = Number(p.actual_quantity ?? p.planned_quantity) || 0
        slotAccum[idx].tonnage += (qty * (Number(prod?.unit_weight) || 0)) / 1000
        slotAccum[idx].hrs += (eMs - sMs) / 3600000
      }
    } else if (t.planned_end_time) {
      const endIso = t.planned_end_time.includes("+") || t.planned_end_time.endsWith("Z")
        ? t.planned_end_time
        : `${t.planned_end_time}+05:30`
      const startIso = t.planned_start_time
        ? (t.planned_start_time.includes("+") || t.planned_start_time.endsWith("Z")
            ? t.planned_start_time
            : `${t.planned_start_time}+05:30`)
        : null
      const h = getISTHourFromIso(endIso)
      const idx = getSlotIndexForHour(h)
      if (idx >= 0) {
        const ton = computeDoneTonnage(t)
        let hrs = 0
        if (startIso) {
          const sMs = new Date(startIso).getTime()
          const eMs = new Date(endIso).getTime()
          if (!Number.isNaN(sMs) && !Number.isNaN(eMs) && eMs > sMs) hrs = (eMs - sMs) / 3600000
        }
        slotAccum[idx].tonnage += ton
        slotAccum[idx].hrs += hrs > 0 ? hrs : 1
      }
    }
  }

  const hourlyPoints: ThroughputPoint[] = slotAccum.map((s) => {
    const tph = s.hrs > 0 ? s.tonnage / s.hrs : 0
    return {
      key: s.label,
      label: s.label,
      value: Math.round(tph * 10) / 10,
      tonnage: s.tonnage,
      hrs: s.hrs,
      sublabel: `${s.tonnage.toFixed(1)} T · ${s.hrs.toFixed(1)} hrs`,
    }
  })

  const dailyPoints: ThroughputPoint[] = []
  for (let offset = -6; offset <= 0; offset++) {
    const dayStr = shiftDate(targetDate, offset)
    let dayTon = 0
    let dayTrucks = 0
    for (const t of filtered) {
      if (t.loading_date !== dayStr || !isTaskDone(t)) continue
      dayTon += computeDoneTonnage(t)
      dayTrucks += 1
    }
    dailyPoints.push({
      key: dayStr,
      label: formatShortDayLabel(dayStr),
      value: Math.round(dayTon * 10) / 10,
      tonnage: dayTon,
      hrs: dayTrucks,
      sublabel: `${dayTrucks} task${dayTrucks === 1 ? "" : "s"}`,
    })
  }

  return { hourlyPoints, dailyPoints }
}

function ThroughputTrendChart({
  points,
  unitSuffix,
}: {
  points: ThroughputPoint[]
  unitSuffix: "T/hr" | "T"
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)

  const width = 500
  const height = 165
  const padL = 32
  const padR = 16
  const padT = 28
  const padB = 24
  const plotW = width - padL - padR
  const plotH = height - padT - padB

  const rawMax = Math.max(...points.map((p) => p.value), 0)
  const yMax = rawMax > 0 ? Math.ceil((rawMax * 1.2) / 10) * 10 : 80
  const yTicks = [0, Math.round(yMax * 0.33), Math.round(yMax * 0.66), yMax]

  let peakIdx = -1
  let peakVal = 0
  points.forEach((p, idx) => {
    if (p.value > peakVal) {
      peakVal = p.value
      peakIdx = idx
    }
  })

  const coords = points.map((p, idx) => {
    const x = points.length > 1 ? padL + (idx / (points.length - 1)) * plotW : padL + plotW / 2
    const y = padT + plotH - (yMax > 0 ? (p.value / yMax) * plotH : 0)
    return { x, y, point: p }
  })

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ")
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : ""

  const highlightIdx = hoverIdx !== null ? hoverIdx : peakIdx
  const highlightCoord = highlightIdx >= 0 ? coords[highlightIdx] : null

  return (
    <div className="relative w-full flex-1 min-h-0 flex flex-col justify-center">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto xl:max-h-[168px] overflow-visible select-none"
        role="img"
        aria-label="Throughput trend chart"
      >
        <defs>
          <linearGradient id="throughputAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#9333ea" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#9333ea" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {yTicks.map((tick) => {
          const y = padT + plotH - (yMax > 0 ? (tick / yMax) * plotH : 0)
          return (
            <g key={tick}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="#f3f4f6"
                strokeWidth="1"
              />
              <text
                x={padL - 5}
                y={y + 3}
                textAnchor="end"
                fontSize="10.5"
                fontWeight="600"
                fill="#9ca3af"
              >
                {tick}
              </text>
            </g>
          )
        })}

        {areaPath && <path d={areaPath} fill="url(#throughputAreaGrad)" />}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke="#9333ea"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {coords.map((c, idx) => {
          const isHighlight = idx === highlightIdx && c.point.value > 0
          return (
            <g key={c.point.key}>
              <circle
                cx={c.x}
                cy={c.y}
                r={isHighlight ? 4.5 : 3}
                fill={isHighlight ? "#7e22ce" : "#9333ea"}
                stroke="#ffffff"
                strokeWidth="1.5"
                className="cursor-pointer transition-all"
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
                onClick={() => setHoverIdx((prev) => (prev === idx ? null : idx))}
              />
              <text
                x={c.x}
                y={height - 6}
                textAnchor="middle"
                fontSize="8.5"
                fontWeight={isHighlight ? "700" : "600"}
                fill={isHighlight ? "#6b21a8" : "#9ca3af"}
              >
                {c.point.label}
              </text>
            </g>
          )
        })}

        {highlightCoord && highlightCoord.point.value > 0 && (() => {
          const label = `${highlightCoord.point.value.toFixed(1)} ${unitSuffix}`
          const boxW = Math.max(54, label.length * 5.6 + 12)
          const clampedX = Math.max(padL + boxW / 2, Math.min(width - padR - boxW / 2, highlightCoord.x))
          const boxY = Math.max(2, highlightCoord.y - 24)
          return (
            <g className="pointer-events-none">
              <rect
                x={clampedX - boxW / 2}
                y={boxY}
                width={boxW}
                height={17}
                rx={6}
                fill="#7e22ce"
              />
              <text
                x={clampedX}
                y={boxY + 11.5}
                textAnchor="middle"
                fontSize="8.5"
                fontWeight="800"
                fill="#ffffff"
              >
                {label}
              </text>
            </g>
          )
        })()}
      </svg>

      {hoverIdx !== null && coords[hoverIdx] ? (
        <p className="text-[11px] text-center text-purple-800 font-semibold mt-1">
          {coords[hoverIdx].point.label}: {coords[hoverIdx].point.value.toFixed(1)} {unitSuffix} ·{" "}
          {coords[hoverIdx].point.sublabel}
        </p>
      ) : peakVal <= 0 ? (
        <p className="text-[11px] text-center text-gray-400 mt-1">
          No active interval throughput data for this view.
        </p>
      ) : (
        <p className="text-[11px] text-center text-gray-500 mt-1">
          Peak {unitSuffix === "T/hr" ? "window" : "day"}:{" "}
          <strong className="text-purple-700">
            {coords[peakIdx].point.label} ({peakVal.toFixed(1)} {unitSuffix})
          </strong>
        </p>
      )}
    </div>
  )
}

function BayUtilisationGauge({ pct }: { pct: number }) {
  const clamped = Math.max(0, Math.min(100, pct))
  const width = 154
  const height = 90
  const strokeWidth = 19
  const r = (width - strokeWidth) / 2
  const cx = width / 2
  const cy = height - 10
  const halfCirc = Math.PI * r
  const filledLen = (clamped / 100) * halfCirc

  return (
    <div className="relative flex flex-col items-center justify-end flex-shrink-0 w-[144px] h-[82px] xl:w-[126px] xl:h-[74px]">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full">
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
    <div className="relative flex items-center justify-center flex-shrink-0 w-14 h-14 xl:w-12 xl:h-12">
      <svg viewBox={`0 0 ${size} ${size}`} className="-rotate-90 w-full h-full">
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
      <span className="absolute text-xs xl:text-[11px] font-extrabold text-gray-800">{clamped}%</span>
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
    return <p className="text-xs xl:text-[11px] text-gray-500 font-medium truncate">{fallbackText}</p>
  }
  const positive = diff >= 0
  return (
    <p
      className={`text-xs xl:text-[11px] font-semibold flex items-center gap-0.5 truncate ${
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
  const sevenDaysAgo = useMemo(() => shiftDate(date, -6), [date])

  const [allTasks, setAllTasks] = useState<RawTaskRow[]>([])
  const [bayFilter, setBayFilter] = useState<string>("all")
  const [activeLossCategory, setActiveLossCategory] = useState<string | null>(null)
  const [trendMode, setTrendMode] = useState<ThroughputTrendMode>("tph")
  const [showAllReasonsModal, setShowAllReasonsModal] = useState<boolean>(false)
  const [showAllProductsModal, setShowAllProductsModal] = useState<boolean>(false)
  const [showAllManpowerModal, setShowAllManpowerModal] = useState<boolean>(false)
  const [manpowerRoleTab, setManpowerRoleTab] = useState<ManpowerRoleKey>("supervisors")
  const [selectedMemberKey, setSelectedMemberKey] = useState<string | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [lastUpdated, setLastUpdated] = useState<string>("")

  const fetchIntelligence = useCallback(async () => {
    try {
      const tasksRes = await fetch(
        `/api/do-tasks?dateFrom=${encodeURIComponent(sevenDaysAgo)}&dateTo=${encodeURIComponent(date)}&status=all&includeOpen=false&includeSubmissions=true`,
        { cache: "no-store" },
      )

      if (tasksRes.ok) {
        const json = await tasksRes.json()
        setAllTasks((json.tasks as RawTaskRow[]) ?? [])
      }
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
  }, [date, sevenDaysAgo])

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

  const manpowerSummary = useMemo(
    () => computeManpowerProductivity(allTasks, date, bayFilter),
    [allTasks, date, bayFilter],
  )

  const activeManpowerRole = useMemo(
    () => manpowerSummary.roles.find((r) => r.role === manpowerRoleTab) ?? manpowerSummary.roles[0],
    [manpowerSummary.roles, manpowerRoleTab],
  )

  const selectedManpowerMember = useMemo(
    () =>
      selectedMemberKey && activeManpowerRole
        ? activeManpowerRole.members.find((m) => m.key === selectedMemberKey) ?? null
        : null,
    [selectedMemberKey, activeManpowerRole],
  )

  const todayEff = useMemo(
    () =>
      computeOperationalEfficiency(
        allTasks.filter((t) => t.loading_date === date),
        bayFilter,
      ),
    [allTasks, date, bayFilter],
  )

  const yesterdayEff = useMemo(
    () =>
      computeOperationalEfficiency(
        allTasks.filter((t) => t.loading_date === prevDate),
        bayFilter,
      ),
    [allTasks, prevDate, bayFilter],
  )

  const doCompletionMinDelta =
    yesterdayEff.invoicedDosCount > 0 && todayEff.invoicedDosCount > 0
      ? Math.round(todayEff.avgDoCompletionMin - yesterdayEff.avgDoCompletionMin)
      : null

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
  const throughputDeltaPct =
    yesterdaySummary.throughputTph > 0
      ? Math.round(
          ((todaySummary.throughputTph - yesterdaySummary.throughputTph) /
            yesterdaySummary.throughputTph) *
            100,
        )
      : null

  const throughputTrend = useMemo(
    () => computeThroughputTrend(allTasks, date, bayFilter),
    [allTasks, date, bayFilter],
  )

  return (
    <div className="space-y-4 xl:space-y-0 xl:h-full xl:flex xl:flex-col xl:gap-2 xl:min-h-0">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 xl:flex-shrink-0">
        <div className="flex flex-col xl:flex-row xl:items-baseline xl:gap-2.5">
          <h1 className="text-lg sm:text-xl xl:text-lg font-extrabold text-gray-900 tracking-tight leading-none">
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

      {/* Step 1: Top 5 KPI Cards (Loaded Trucks, Total Tonnage, Invoices, Unloading Trucks, Throughput) */}
      {loading && allTasks.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 xl:gap-2.5 xl:flex-shrink-0">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-28 xl:h-20 rounded-2xl bg-white border border-gray-100 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 xl:gap-2.5 xl:flex-shrink-0">
          {/* 1. Loaded Trucks */}
          <div className="bg-white border border-gray-100 rounded-2xl p-4 xl:px-3.5 xl:py-2.5 shadow-sm flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-11 w-11 xl:h-10 xl:w-10 rounded-2xl xl:rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center flex-shrink-0">
                <Truck className="h-5 w-5 text-blue-600" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs xl:text-xs font-semibold text-gray-500 truncate">Loaded Trucks</p>
                <p className="text-2xl xl:text-2xl font-black text-gray-900 leading-tight">
                  {todaySummary.loadedTrucks}
                  <span className="text-base xl:text-sm font-bold text-gray-400">
                    {" "}
                    / {todaySummary.totalTrucks}
                  </span>
                </p>
                <p className="text-xs xl:text-xs font-medium text-gray-500 truncate">
                  Loaded:{" "}
                  <span className="font-bold text-blue-600">
                    {todaySummary.loadingDoneT.toFixed(1)}
                  </span>
                  <span className="font-semibold text-gray-400">
                    {" "}
                    / {todaySummary.expectedLoadingT.toFixed(1)} T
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
          <div className="bg-white border border-gray-100 rounded-2xl p-4 xl:px-3.5 xl:py-2.5 shadow-sm flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-11 w-11 xl:h-10 xl:w-10 rounded-2xl xl:rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center flex-shrink-0">
                <Weight className="h-5 w-5 text-amber-600" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs xl:text-xs font-semibold text-gray-500 truncate">Total Tonnage</p>
                <p className="text-2xl xl:text-2xl font-black text-gray-900 leading-tight">
                  {todaySummary.totalTonnage.toFixed(1)}
                  <span className="text-base xl:text-sm font-bold text-gray-400">
                    {" "}
                    / {todaySummary.expectedTotalT.toFixed(1)} T
                  </span>
                </p>
                <p className="text-xs xl:text-xs font-medium text-gray-500 truncate">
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
          <div className="bg-white border border-gray-100 rounded-2xl p-4 xl:px-3.5 xl:py-2.5 shadow-sm flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-11 w-11 xl:h-10 xl:w-10 rounded-2xl xl:rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center flex-shrink-0">
                <FileCheck2 className="h-5 w-5 text-purple-600" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs xl:text-xs font-semibold text-gray-500 truncate">Invoices</p>
                <p className="text-2xl xl:text-2xl font-black text-gray-900 leading-tight">
                  {todaySummary.invoicedTrucks}
                  <span className="text-base xl:text-sm font-bold text-gray-400">
                    {" "}
                    / {todaySummary.totalTrucks}
                  </span>
                </p>
                <p className="text-xs xl:text-xs font-medium text-gray-500 truncate">
                  Invoiced:{" "}
                  <span className="font-bold text-purple-600">
                    {todaySummary.invoicedDoneT.toFixed(1)}
                  </span>
                  <span className="font-semibold text-gray-400">
                    {" "}
                    / {todaySummary.expectedLoadingT.toFixed(1)} T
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
          <div className="bg-white border border-gray-100 rounded-2xl p-4 xl:px-3.5 xl:py-2.5 shadow-sm flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-11 w-11 xl:h-10 xl:w-10 rounded-2xl xl:rounded-xl bg-orange-50 border border-orange-100 flex items-center justify-center flex-shrink-0">
                <PackageMinus className="h-5 w-5 text-orange-600" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs xl:text-xs font-semibold text-gray-500 truncate">Unloading Trucks</p>
                <p className="text-2xl xl:text-2xl font-black text-gray-900 leading-tight">
                  {todaySummary.unloadedTrucks}
                  <span className="text-base xl:text-sm font-bold text-gray-400">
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

          {/* 5. Throughput (T/hr) */}
          <div className="bg-white border border-gray-100 rounded-2xl p-4 xl:px-3.5 xl:py-2.5 shadow-sm flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-11 w-11 xl:h-10 xl:w-10 rounded-2xl xl:rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center flex-shrink-0">
                <Gauge className="h-5 w-5 text-emerald-600" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs xl:text-xs font-semibold text-gray-500 truncate">Throughput</p>
                <p className="text-2xl xl:text-2xl font-black text-gray-900 leading-tight tabular-nums">
                  {todaySummary.throughputTph > 0 ? todaySummary.throughputTph.toFixed(1) : "0.0"}
                  <span className="text-sm xl:text-sm font-bold text-gray-700 ml-1">T/hr</span>
                </p>
                <DeltaLine
                  diff={throughputDeltaPct}
                  unitLabel={`${throughputDeltaPct ?? 0}%`}
                  fallbackText={
                    todaySummary.totalActiveHrs > 0
                      ? `${todaySummary.totalActiveHrs.toFixed(1)} running hrs`
                      : "Active running T/hr"
                  }
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Step 2, 3 & 9: Loss Tree – Loading Time Loss + Bay Utilisation + Throughput Trend */}
      {!(loading && allTasks.length === 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-[1.35fr_1fr_1.15fr] gap-4 xl:gap-2.5 xl:flex-[1.08] xl:min-h-0">
          <div className="relative bg-white border border-gray-100 rounded-2xl p-4 sm:p-5 xl:p-3 shadow-sm flex flex-col justify-between space-y-4 xl:space-y-1.5 min-h-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 xl:h-7 xl:w-7 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center flex-shrink-0">
                  <GitBranch className="h-4 w-4 xl:h-3.5 xl:w-3.5 text-purple-600" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-sm sm:text-base xl:text-sm font-extrabold text-gray-900">
                      Loss Tree – Loading Time Loss
                    </h2>
                    <span
                      title="Total Loss = sum across delayed trucks of (Actual Running Time − Planned ETC). Excludes hold & transfer pauses."
                      className="text-gray-400 hover:text-gray-600 cursor-help"
                    >
                      <Info className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 xl:hidden">
                    Running timer vs Planned ETC · Excludes Hold &amp; Transfer time
                  </p>
                </div>
              </div>

              <div className="inline-flex items-center gap-1.5 bg-gray-100/80 border border-gray-200 rounded-xl px-2.5 py-1 text-xs xl:text-[11px]">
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

            <div className="flex flex-col md:flex-row items-center gap-5 xl:gap-4 min-h-0 flex-1">
              <LossDonutChart
                categories={lossSummary.categories}
                totalLossMin={lossSummary.totalLossMin}
                activeKey={activeLossCategory}
                onHoverKey={setActiveLossCategory}
              />

              <div className="flex-1 w-full space-y-1.5 xl:space-y-0.5">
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
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1 xl:py-0.5 rounded-lg text-left transition-colors ${
                        isSelected ? "bg-purple-50/70" : "hover:bg-gray-50"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-[3px] flex-shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="text-xs xl:text-[12px] font-semibold text-gray-800 truncate">
                          {cat.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5 flex-shrink-0">
                        <span className="text-xs xl:text-[12px] font-bold text-gray-900 tabular-nums w-14 text-right">
                          {formatLossDur(cat.minutes)}
                        </span>
                        <span
                          className="text-xs xl:text-[12px] font-extrabold tabular-nums w-9 text-right"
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

            {/* Floating Subcategory Detail Modal/Popover (keeps parent card height constant) */}
            {selectedLossCat && selectedLossCat.reasons.length > 0 && (
              <div
                role="tooltip"
                className="pointer-events-none absolute left-3 right-3 bottom-10 z-30 bg-white/95 backdrop-blur-sm border border-purple-200 rounded-xl px-3.5 py-2.5 shadow-xl"
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-2.5 w-2.5 rounded-[3px] flex-shrink-0"
                      style={{ backgroundColor: selectedLossCat.color }}
                    />
                    <span className="text-xs font-extrabold text-gray-900 truncate">
                      {selectedLossCat.label}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-purple-700 flex-shrink-0">
                    {formatLossDur(selectedLossCat.minutes)} ({selectedLossCat.pct}%)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedLossCat.reasons.map((r) => (
                    <span
                      key={r.reason}
                      className="inline-flex items-center gap-1.5 bg-purple-50/80 border border-purple-200 text-gray-800 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                    >
                      <span>{r.reason}</span>
                      <span className="text-purple-700 font-bold">{formatLossDur(r.minutes)}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Footer Verification Metrics */}
            <div className="pt-2.5 xl:pt-1.5 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2 text-[11px] xl:text-[10px] text-gray-500">
              <div className="flex flex-wrap items-center gap-3">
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
          <div className="bg-white border border-gray-100 rounded-2xl p-4 sm:p-5 xl:p-3 shadow-sm flex flex-col justify-between space-y-4 xl:space-y-1.5 min-h-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 xl:h-7 xl:w-7 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center flex-shrink-0">
                  <Warehouse className="h-4 w-4 xl:h-3.5 xl:w-3.5 text-purple-600" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base xl:text-sm font-extrabold text-gray-900">
                    Bay Utilisation
                  </h2>
                  <p className="text-[11px] xl:text-[10px] text-gray-500">
                    16h × {bayUtil.bayCount} {bayUtil.bayCount === 1 ? "bay" : "bays"} capacity
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 xl:gap-3 flex-1 min-h-0">
              <div className="flex flex-col items-center gap-1">
                <BayUtilisationGauge pct={bayUtil.utilisationPct} />
                {bayUtilPpDelta !== null ? (
                  <p
                    className={`text-xs xl:text-[11px] font-bold flex items-center gap-0.5 ${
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
                  <p className="text-[11px] xl:text-[10px] text-gray-400 font-medium">
                    Productive / Available
                  </p>
                )}
              </div>

              <div className="flex-1 w-full space-y-2 xl:space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2 py-1 xl:py-0.5 border-b border-gray-50">
                  <span className="text-gray-600 font-medium">Productive Time</span>
                  <span className="font-extrabold text-gray-900 tabular-nums whitespace-nowrap">
                    {formatHrs(bayUtil.productiveMin)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 py-1 xl:py-0.5 border-b border-gray-50">
                  <span className="text-gray-600 font-medium">Loss Time</span>
                  <span className="font-extrabold text-purple-700 tabular-nums whitespace-nowrap">
                    {formatHrs(bayUtil.lossMin)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 py-1 xl:py-0.5 border-b border-gray-50">
                  <span className="text-gray-600 font-medium">Idle Time</span>
                  <span className="font-extrabold text-gray-700 tabular-nums whitespace-nowrap">
                    {formatHrs(bayUtil.idleMin)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1 xl:pt-0.5">
                  <span className="text-gray-900 font-semibold">Available Time</span>
                  <span className="font-black text-gray-900 tabular-nums whitespace-nowrap">
                    {formatHrs(bayUtil.availableMin)}
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-2.5 xl:pt-1.5 border-t border-gray-100 text-[11px] xl:text-[10px] text-gray-500 flex items-center justify-between gap-2">
              {/* <span>Idle = Available − (Productive + Loss)</span> */}
              {/* <span>Excludes Hold &amp; Transfer</span> */}
            </div>
          </div>

          {/* Step 9: Throughput Trend (T/hr 2-hour windows | T/day 7-day trend) */}
          <div className="lg:col-span-2 xl:col-span-1 bg-white border border-gray-100 rounded-2xl p-4 sm:p-5 xl:p-3 shadow-sm flex flex-col justify-between space-y-3 xl:space-y-1.5 min-h-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="h-8 w-8 xl:h-7 xl:w-7 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center flex-shrink-0">
                  <TrendingUp className="h-4 w-4 xl:h-3.5 xl:w-3.5 text-purple-600" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base xl:text-sm font-extrabold text-gray-900 truncate">
                    Throughput Trend
                  </h2>
                  <p className="text-[11px] text-gray-500 truncate xl:hidden">
                    {trendMode === "tph" ? "2-hourly rate (T/hr)" : "7-day tonnage (T/day)"}
                  </p>
                </div>
              </div>

              <div className="inline-flex items-center bg-gray-100 p-0.5 rounded-full flex-shrink-0">
                <button
                  type="button"
                  onClick={() => setTrendMode("tph")}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-all ${
                    trendMode === "tph"
                      ? "bg-purple-600 text-white shadow-xs"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  T/hr
                </button>
                <button
                  type="button"
                  onClick={() => setTrendMode("tday")}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-all ${
                    trendMode === "tday"
                      ? "bg-purple-600 text-white shadow-xs"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  T/day
                </button>
              </div>
            </div>

            <ThroughputTrendChart
              points={trendMode === "tph" ? throughputTrend.hourlyPoints : throughputTrend.dailyPoints}
              unitSuffix={trendMode === "tph" ? "T/hr" : "T"}
            />
          </div>
        </div>
      )}

      {/* Step 4, 5 & 6: Top Loss Reasons + Product Performance + Manpower Productivity */}
      {!(loading && allTasks.length === 0) && (() => {
        const displayedReasons = lossSummary.topReasons.slice(0, 5)
        const maxReasonMin = lossSummary.topReasons[0]?.minutes ?? 0
        const maxProductTph = Math.max(...productPerf.displayRows.map((p) => p.throughputTph), 0)
        return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 xl:gap-2.5 xl:flex-1 xl:min-h-0">
            <div className="lg:col-span-4 bg-white border border-gray-100 rounded-2xl p-4 sm:p-5 xl:p-3 shadow-sm flex flex-col justify-between space-y-3.5 xl:space-y-1.5 min-h-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 xl:h-7 xl:w-7 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center flex-shrink-0">
                    <AlertTriangle className="h-4 w-4 xl:h-3.5 xl:w-3.5 text-purple-600" />
                  </div>
                  <h2 className="text-sm sm:text-base xl:text-sm font-extrabold text-gray-900">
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
                <div className="py-6 xl:py-3 text-center text-xs text-gray-400">
                  No delay reasons recorded for {formatHeaderDateLabel(date, todayStr)}.
                </div>
              ) : (
                <div className="space-y-2.5 xl:space-y-1.5 flex-1 flex flex-col justify-center">
                  {displayedReasons.map((item) => {
                    const widthPct =
                      maxReasonMin > 0
                        ? Math.max(8, Math.round((item.minutes / maxReasonMin) * 100))
                        : 0
                    return (
                      <div
                        key={`${item.categoryKey}-${item.reason}`}
                        className="grid grid-cols-12 items-center gap-2 text-xs"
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
                        <div className="col-span-3">
                          <div className="h-2 w-full bg-gray-100 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 via-purple-600 to-violet-600 transition-all duration-500"
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </div>
                        <div className="col-span-4 text-right font-bold text-gray-900 tabular-nums whitespace-nowrap">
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
            <div className="lg:col-span-4 bg-white border border-gray-100 rounded-2xl p-4 sm:p-5 xl:p-3 shadow-sm flex flex-col justify-between space-y-3.5 xl:space-y-1.5 min-h-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 xl:h-7 xl:w-7 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center flex-shrink-0">
                    <Package className="h-4 w-4 xl:h-3.5 xl:w-3.5 text-purple-600" />
                  </div>
                  <div>
                    <h2 className="text-sm sm:text-base xl:text-sm font-extrabold text-gray-900">
                      Product Performance
                    </h2>
                    <p className="text-[11px] text-gray-500 truncate xl:hidden">
                      Throughput (T/hr)
                    </p>
                  </div>
                </div>
                {productPerf.allProducts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAllProductsModal(true)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-purple-600 hover:text-purple-800 transition-colors flex-shrink-0"
                  >
                    <span>View All</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {productPerf.displayRows.length === 0 ? (
                <div className="py-6 xl:py-3 text-center text-xs text-gray-400">
                  No completed product timings recorded for {formatHeaderDateLabel(date, todayStr)}.
                </div>
              ) : (
                <div className="space-y-2 xl:space-y-1 flex-1 flex flex-col justify-center">
                  <div className="grid grid-cols-12 items-center gap-2 text-[11px] font-semibold text-gray-500 pb-1 border-b border-gray-100">
                    <span className="col-span-5">Product</span>
                    <span className="col-span-7 text-right">Throughput (T/hr)</span>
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
                        <div className="col-span-5 min-w-0">
                          <p className="font-semibold text-gray-800 truncate">{prod.name}</p>
                        </div>
                        <div className="col-span-7 flex items-center gap-2">
                          <div className="h-2 flex-1 bg-gray-100 rounded-full overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-green-500 transition-all duration-500"
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                          <span className="font-extrabold text-gray-900 tabular-nums w-10 text-right flex-shrink-0">
                            {prod.throughputTph.toFixed(1)}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Step 6: Manpower Productivity */}
            <div className="lg:col-span-4 bg-white border border-gray-100 rounded-2xl p-4 sm:p-5 xl:p-3 shadow-sm flex flex-col justify-between space-y-3.5 xl:space-y-1.5 min-h-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="h-8 w-8 xl:h-7 xl:w-7 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center flex-shrink-0">
                    <Users className="h-4 w-4 xl:h-3.5 xl:w-3.5 text-purple-600" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base xl:text-sm font-extrabold text-gray-900 truncate">
                      Manpower Productivity
                    </h2>
                    <p className="text-[11px] text-gray-500 truncate xl:hidden">
                      Load + Unload vs Target · Overall {manpowerSummary.overallPct}%
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMemberKey(null)
                    setShowAllManpowerModal(true)
                  }}
                  className="inline-flex items-center gap-1 text-xs font-bold text-purple-600 hover:text-purple-800 transition-colors flex-shrink-0"
                >
                  <span>View All</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="space-y-2 xl:space-y-1 flex-1 flex flex-col justify-center">
                <div className="grid grid-cols-12 items-center gap-2 text-[11px] font-semibold text-gray-500 pb-1 border-b border-gray-100">
                  <span className="col-span-5">Role</span>
                  <span className="col-span-3 text-right">Output / Exp</span>
                  <span className="col-span-4 text-right">Productivity</span>
                </div>
                {manpowerSummary.roles.map((r) => {
                  const barW = Math.min(100, Math.max(0, r.pct))
                  return (
                    <button
                      key={r.role}
                      type="button"
                      onClick={() => {
                        setManpowerRoleTab(r.role)
                        setSelectedMemberKey(null)
                        setShowAllManpowerModal(true)
                      }}
                      title={`${r.label}: ${r.actualT.toFixed(1)} T done vs ${r.expectedT} T expected (${r.headcount} × ${r.targetPerPersonT}T) · Active today: ${r.activeContributors}`}
                      className="w-full grid grid-cols-12 items-center gap-2 text-xs text-left hover:bg-gray-50 rounded-lg py-0.5 transition-colors"
                    >
                      <div className="col-span-5 min-w-0">
                        <span className="font-semibold text-gray-800 truncate block">
                          {r.label} ({r.headcount})
                        </span>
                      </div>
                      <div className="col-span-3 text-right font-bold text-gray-900 tabular-nums whitespace-nowrap text-[11px]">
                        <span>{r.actualT.toFixed(1)}</span>
                        <span className="text-gray-400 font-medium">/{r.expectedT}T</span>
                      </div>
                      <div className="col-span-4 flex items-center gap-1.5">
                        <div className="h-2 flex-1 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              r.pct >= 100
                                ? "bg-gradient-to-r from-emerald-500 to-green-600"
                                : "bg-gradient-to-r from-emerald-400 to-green-500"
                            }`}
                            style={{ width: `${barW}%` }}
                          />
                        </div>
                        <span className="font-extrabold text-gray-900 tabular-nums w-9 text-right flex-shrink-0">
                          {r.pct}%
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>

              <div className="pt-2 xl:pt-1.5 border-t border-gray-100 flex items-center justify-between gap-2 text-[11px] xl:text-[10px] text-gray-500">
                <span>
                  Total:{" "}
                  <strong className="text-gray-900">
                    {manpowerSummary.totalActualT.toFixed(1)} / {manpowerSummary.totalExpectedT} T
                  </strong>
                </span>
                <span>SV 70T · BOPT 70T · Loader 35T</span>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Step 7 & 8: Operational Efficiency + Capacity & Improvement Opportunity */}
      {!(loading && allTasks.length === 0) && (() => {
        const bayCount = bayFilter === "all" ? 12 : 1
        const actualDailyT = todaySummary.invoicedDoneT
        const theoreticalCapacityT = 14 * bayCount * 10
        const capacityPct =
          theoreticalCapacityT > 0
            ? Math.round((actualDailyT / theoreticalCapacityT) * 100)
            : 0

        // Operational day: 09:00 AM to 11:00 PM IST (14h = 840m)
        const startMin = 7 * 60
        const endMin = 23 * 60
        const totalDayMin = endMin - startMin
        let elapsedMin = totalDayMin
        let remainingMin = 0

        if (date === todayStr) {
          const istParts = new Intl.DateTimeFormat("en-GB", {
            timeZone: "Asia/Kolkata",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
          }).formatToParts(new Date())
          const hh = Number(istParts.find((p) => p.type === "hour")?.value ?? 0)
          const mm = Number(istParts.find((p) => p.type === "minute")?.value ?? 0)
          const nowMin = (Number.isFinite(hh) ? hh : 0) * 60 + (Number.isFinite(mm) ? mm : 0)
          elapsedMin = Math.max(0, Math.min(totalDayMin, nowMin - startMin))
          remainingMin = Math.max(0, endMin - Math.max(startMin, nowMin))
        } else if (date > todayStr) {
          elapsedMin = 0
          remainingMin = totalDayMin
        }

        const elapsedHrs = elapsedMin / 60
        const remainingHrs = remainingMin / 60
        const possibleDispatchT = actualDailyT + remainingHrs * bayCount * 10
        const currentRateTph = elapsedHrs > 0 ? actualDailyT / elapsedHrs : 0
        const requiredRateTph =
          remainingHrs > 0 ? Math.max(0, theoreticalCapacityT - actualDailyT) / remainingHrs : 0

        const formatClockHm = (mins: number) => {
          const m = Math.max(0, Math.round(mins))
          const h = Math.floor(m / 60)
          const rem = m % 60
          return `${String(h).padStart(2, "0")}h ${String(rem).padStart(2, "0")}m`
        }

        const formatTonCompact = (val: number) =>
          Math.abs(val - Math.round(val)) < 0.05
            ? Math.round(val).toLocaleString("en-IN")
            : val.toLocaleString("en-IN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })

        return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 xl:gap-2.5 xl:flex-shrink-0">
            {/* Step 7: Operational Efficiency — 2 Compact Squares */}
            <div className="lg:col-span-6 bg-white border border-gray-100 rounded-2xl p-4 sm:p-5 xl:px-3.5 xl:py-2.5 shadow-sm flex flex-col justify-between space-y-3 xl:space-y-1.5">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 xl:h-6 xl:w-6 rounded-xl xl:rounded-lg bg-purple-50 border border-purple-100 flex items-center justify-center flex-shrink-0">
                  <Target className="h-4 w-4 xl:h-3.5 xl:w-3.5 text-purple-600" />
                </div>
                <h2 className="text-sm sm:text-base xl:text-sm font-extrabold text-gray-900">
                  Operational Efficiency
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 xl:gap-2.5 flex-1">
                {/* Square 1: Avg. DO Completion Time */}
                <div className="sm:col-span-4 rounded-xl border border-gray-100 bg-gray-50/50 p-3 xl:px-2.5 xl:py-2 flex flex-col items-center justify-center text-center space-y-1 xl:space-y-0.5">
                  <div className="h-7 w-7 xl:h-6 xl:w-6 rounded-full bg-purple-50 border border-purple-100 flex items-center justify-center">
                    <Clock className="h-3.5 w-3.5 xl:h-3 xl:w-3 text-purple-600" />
                  </div>
                  <p className="text-xl xl:text-lg font-black text-gray-900 tabular-nums leading-tight">
                    {todayEff.invoicedDosCount > 0
                      ? formatHmDuration(todayEff.avgDoCompletionMin)
                      : "—"}
                  </p>
                  <p className="text-[11px] xl:text-[10px] font-semibold text-gray-600 leading-tight">
                    Avg. DO Completion
                  </p>
                  {doCompletionMinDelta !== null ? (
                    <p
                      className={`text-[10px] font-bold flex items-center gap-0.5 ${
                        doCompletionMinDelta <= 0 ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {doCompletionMinDelta <= 0 ? (
                        <ArrowDown className="h-3 w-3" />
                      ) : (
                        <ArrowUp className="h-3 w-3" />
                      )}
                      <span>
                        {doCompletionMinDelta > 0 ? "+" : ""}
                        {doCompletionMinDelta} min
                      </span>
                    </p>
                  ) : (
                    <p className="text-[10px] text-gray-400">
                      {todayEff.invoicedDosCount} DO{todayEff.invoicedDosCount === 1 ? "" : "s"} invoiced
                    </p>
                  )}
                </div>

                {/* Square 2: Truck Loading Time by Tonnage Type (10, 15, 20, 25, 30) */}
                <div className="sm:col-span-8 rounded-xl border border-gray-100 bg-gray-50/50 p-3 xl:px-2.5 xl:py-2 flex flex-col justify-between space-y-2 xl:space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <div className="h-6 w-6 xl:h-5 xl:w-5 rounded-full bg-purple-50 border border-purple-100 flex items-center justify-center">
                        <Truck className="h-3 w-3 text-purple-600" />
                      </div>
                      <p className="text-xs xl:text-[11px] font-bold text-gray-700">Avg. Truck Loading Time</p>
                    </div>
                    <span className="text-[10px] font-semibold text-gray-400">By Tonnage</span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                    {todayEff.slabs.map((slab) => (
                      <div
                        key={slab.key}
                        className="rounded-lg bg-white border border-gray-100 px-1.5 py-1.5 text-center shadow-2xs"
                        title={`${slab.label} trucks (${slab.trucksCount}) · Total active loading: ${formatLossDur(slab.totalMin)}`}
                      >
                        <span className="inline-block text-[10px] font-extrabold text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded-full">
                          {slab.label}
                        </span>
                        <p className="text-xs font-black text-gray-900 tabular-nums mt-0.5 whitespace-nowrap">
                          {slab.trucksCount > 0 ? formatHmDuration(slab.avgMin) : "—"}
                        </p>
                        <p className="text-[9px] text-gray-400">
                          {slab.trucksCount} truck{slab.trucksCount === 1 ? "" : "s"}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Step 8: Capacity & Improvement Opportunity */}
            <div className="lg:col-span-6 bg-white border border-gray-100 rounded-2xl p-4 sm:p-5 xl:px-3.5 xl:py-2.5 shadow-sm flex flex-col justify-between space-y-3 xl:space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 xl:h-6 xl:w-6 rounded-xl xl:rounded-lg bg-purple-50 border border-purple-100 flex items-center justify-center flex-shrink-0">
                    <BarChart3 className="h-4 w-4 xl:h-3.5 xl:w-3.5 text-purple-600" />
                  </div>
                  <h2 className="text-sm sm:text-base xl:text-sm font-extrabold text-gray-900">
                    Capacity &amp; Improvement Opportunity
                  </h2>
                </div>
                <span className="text-[10px] font-semibold text-gray-400">
                  14 × {bayCount} {bayCount === 1 ? "bay" : "bays"} × 10 T
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 items-stretch gap-2.5 xl:gap-2 flex-1">
                {/* Left: Actual, Theoretical, Achievement */}
                <div className="sm:col-span-6 grid grid-cols-3 items-center gap-2 rounded-xl border border-gray-100 bg-gray-50/40 px-2.5 py-1.5">
                  <div className="space-y-0.5">
                    <p className="text-[10px] font-semibold text-gray-500 leading-tight">
                      Actual Tonnage
                      <span className="block text-[9px] text-gray-400">(Till Now)</span>
                    </p>
                    <p className="text-lg xl:text-base font-black text-gray-900 tabular-nums">
                      {formatTonCompact(actualDailyT)} T
                    </p>
                  </div>

                  <div className="space-y-0.5 border-l border-gray-200 pl-2">
                    <p className="text-[10px] font-semibold text-gray-500 leading-tight">
                      Theoretical Capacity
                      <span className="block text-[9px] text-gray-400">(Full Day)</span>
                    </p>
                    <p className="text-lg xl:text-base font-black text-gray-900 tabular-nums">
                      {formatTonCompact(theoreticalCapacityT)} T
                    </p>
                  </div>

                  <div className="flex flex-col items-center space-y-0.5 border-l border-gray-200 pl-2">
                    <p className="text-[10px] font-semibold text-gray-500 text-center leading-tight">
                      Capacity
                      <span className="block">Achievement</span>
                    </p>
                    <span
                      className={`inline-flex items-center justify-center px-2.5 py-0.5 rounded-lg text-sm font-black tabular-nums ${
                        capacityPct >= 80
                          ? "bg-emerald-100 text-emerald-700"
                          : capacityPct >= 50
                            ? "bg-amber-100 text-amber-800"
                            : "bg-rose-100 text-rose-700"
                      }`}
                    >
                      {capacityPct}%
                    </span>
                  </div>
                </div>

                {/* Right: Possible & Ideal Dispatch Potential */}
                <div className="sm:col-span-6 rounded-xl bg-purple-50/70 border border-purple-200 px-3 py-1.5 flex items-center gap-2.5">
                  <div className="h-8 w-8 xl:h-7 xl:w-7 rounded-full bg-white border border-purple-200 flex items-center justify-center flex-shrink-0">
                    <Target className="h-4 w-4 xl:h-3.5 xl:w-3.5 text-purple-600" />
                  </div>
                  <div className="flex-1 grid grid-cols-2 gap-2 min-w-0">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold text-purple-900 leading-tight">
                        Possible Dispatch Potential
                        <span className="block text-[9px] font-medium text-purple-700">
                          (Rem. hrs × {bayCount} × 10T)
                        </span>
                      </p>
                      <p className="text-lg xl:text-base font-black text-gray-900 tabular-nums leading-tight mt-0.5">
                        {formatTonCompact(possibleDispatchT)} T
                      </p>
                    </div>
                    <div className="min-w-0 border-l border-purple-200 pl-2">
                      <p className="text-[10px] font-bold text-purple-900 leading-tight">
                        Ideal Dispatch Potential
                        <span className="block text-[9px] font-medium text-purple-700">
                          (Full Day Target)
                        </span>
                      </p>
                      <p className="text-lg xl:text-base font-black text-gray-900 tabular-nums leading-tight mt-0.5">
                        {formatTonCompact(theoreticalCapacityT)} T
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Strip: Elapsed / Remaining Time + Current / Required Throughput */}
              <div className="grid grid-cols-1 sm:grid-cols-12 items-center gap-2.5 xl:gap-2">
                <div className="sm:col-span-5 rounded-xl border border-gray-100 bg-gray-50/50 px-2.5 py-1.5 flex items-center gap-2.5">
                  <div className="h-7 w-7 rounded-full bg-purple-100 flex items-center justify-center flex-shrink-0">
                    <Clock className="h-3.5 w-3.5 text-purple-700" />
                  </div>
                  <div className="flex-1 grid grid-cols-2 gap-2">
                    <div>
                      <p className="text-[9px] font-semibold text-gray-500">Elapsed Time</p>
                      <p className="text-xs font-extrabold text-gray-900 tabular-nums">
                        {formatClockHm(elapsedMin)}
                      </p>
                    </div>
                    <div className="border-l border-gray-200 pl-2">
                      <p className="text-[9px] font-semibold text-gray-500">Remaining (till 11 PM)</p>
                      <p className="text-xs font-extrabold text-gray-900 tabular-nums">
                        {formatClockHm(remainingMin)}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="sm:col-span-7 rounded-xl bg-purple-50/60 border border-purple-100 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-gray-700">
                    Current Throughput:{" "}
                    <strong className="text-gray-900 tabular-nums">
                      {currentRateTph.toFixed(1)} T/hr
                    </strong>
                  </span>
                  <span className="text-purple-300 hidden sm:inline">|</span>
                  <span className="font-semibold text-gray-700">
                    Required for Ideal:{" "}
                    <strong className="text-purple-800 tabular-nums">
                      {requiredRateTph.toFixed(1)} T/hr
                    </strong>
                  </span>
                </div>
              </div>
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
              <span className="col-span-6">Product</span>
              <span className="col-span-2 text-right">Weight</span>
              <span className="col-span-2 text-right">Trucks</span>
              <span className="col-span-2 text-right">T/hr</span>
            </div>
            <div className="divide-y divide-gray-100">
              {productPerf.allProducts.map((prod) => (
                <div
                  key={prod.key}
                  className="grid grid-cols-12 items-center gap-2 px-2 py-2.5 text-xs hover:bg-gray-50"
                >
                  <div className="col-span-6 min-w-0">
                    <p className="font-semibold text-gray-900 truncate">{prod.name}</p>
                    {prod.code && (
                      <p className="text-[10px] font-mono text-gray-400 truncate">{prod.code}</p>
                    )}
                  </div>
                  <span className="col-span-2 text-right font-semibold text-gray-700 tabular-nums">
                    {prod.weightT.toFixed(2)} T
                  </span>
                  <span className="col-span-2 text-right font-semibold text-gray-700 tabular-nums">
                    {prod.trucksCount}
                  </span>
                  <span className="col-span-2 text-right font-extrabold text-emerald-700 tabular-nums">
                    {prod.throughputTph.toFixed(1)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Manpower Productivity View All + Individual Sub-Profile Modal */}
      <Dialog
        open={showAllManpowerModal}
        onOpenChange={(open) => {
          setShowAllManpowerModal(open)
          if (!open) setSelectedMemberKey(null)
        }}
      >
        <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-extrabold text-gray-900">
              {selectedManpowerMember ? (
                <button
                  type="button"
                  onClick={() => setSelectedMemberKey(null)}
                  className="inline-flex items-center gap-1.5 text-sm font-bold text-purple-600 hover:text-purple-800"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>{activeManpowerRole?.label}</span>
                </button>
              ) : (
                <>
                  <Users className="h-4 w-4 text-purple-600" />
                  <span>Manpower Productivity — {formatHeaderDateLabel(date, todayStr)}</span>
                </>
              )}
            </DialogTitle>
          </DialogHeader>

          {selectedManpowerMember ? (
            /* Individual Sub-Profile View */
            <div className="overflow-y-auto space-y-4 pr-1">
              <div className="bg-gradient-to-br from-purple-50 to-indigo-50/70 border border-purple-100 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white text-purple-700 border border-purple-200">
                    {ROLE_TARGETS[selectedManpowerMember.role].shortLabel} · Target {selectedManpowerMember.targetT} T
                  </span>
                  <h3 className="text-lg font-black text-gray-900 mt-1">
                    {selectedManpowerMember.name}
                  </h3>
                  <p className="text-xs text-gray-600 mt-0.5">
                    Load:{" "}
                    <strong className="text-emerald-700">
                      {selectedManpowerMember.loadingT.toFixed(2)} T
                    </strong>{" "}
                    · Unload:{" "}
                    <strong className="text-orange-600">
                      {selectedManpowerMember.unloadingT.toFixed(2)} T
                    </strong>{" "}
                    · Tasks:{" "}
                    <strong className="text-gray-900">{selectedManpowerMember.tasksCount}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <p className="text-xs text-gray-500 font-medium">Total Contributed</p>
                    <p className="text-xl font-black text-gray-900">
                      {selectedManpowerMember.totalT.toFixed(2)}{" "}
                      <span className="text-xs font-bold text-gray-400">
                        / {selectedManpowerMember.targetT} T
                      </span>
                    </p>
                  </div>
                  <ProgressRing
                    pct={selectedManpowerMember.pct}
                    color={selectedManpowerMember.pct >= 100 ? "#16a34a" : "#9333ea"}
                  />
                </div>
              </div>

              {selectedManpowerMember.contributions.length === 0 ? (
                <div className="py-8 text-center text-xs text-gray-400 border border-dashed border-gray-200 rounded-xl">
                  No loading or unloading tasks recorded for {selectedManpowerMember.name} on this date.
                </div>
              ) : (
                <div className="border border-gray-100 rounded-xl overflow-hidden">
                  <div className="grid grid-cols-12 gap-2 px-3 py-2 bg-gray-50 border-b border-gray-100 text-[11px] font-bold text-gray-500">
                    <span className="col-span-4">Truck</span>
                    <span className="col-span-2">Type</span>
                    <span className="col-span-2">Bay</span>
                    <span className="col-span-2 text-right">Time</span>
                    <span className="col-span-2 text-right">Contributed</span>
                  </div>
                  <div className="divide-y divide-gray-100">
                    {selectedManpowerMember.contributions.map((c) => (
                      <Link
                        key={c.taskId}
                        href={`/simple-task-detail/${c.taskId}`}
                        className="grid grid-cols-12 items-center gap-2 px-3 py-2.5 text-xs hover:bg-purple-50/40 transition-colors"
                      >
                        <span className="col-span-4 font-bold text-gray-900 truncate flex items-center gap-1">
                          <span className="truncate">{c.vehicleNo}</span>
                          <ExternalLink className="h-3 w-3 text-gray-400 flex-shrink-0" />
                        </span>
                        <span className="col-span-2">
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                              c.isUnload
                                ? "bg-orange-100 text-orange-700"
                                : "bg-blue-100 text-blue-700"
                            }`}
                          >
                            {c.isUnload ? "UNLOAD" : "LOAD"}
                          </span>
                        </span>
                        <span className="col-span-2 text-gray-600 truncate">
                          {c.bayNumber ? `Bay ${c.bayNumber.padStart(2, "0")}` : "—"}
                        </span>
                        <span className="col-span-2 text-right text-gray-600 tabular-nums">
                          {c.activeMin > 0 ? formatLossDur(c.activeMin) : "—"}
                        </span>
                        <span className="col-span-2 text-right font-extrabold text-gray-900 tabular-nums">
                          {c.contributedT.toFixed(2)} T
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Role Tabs & Member List View */
            <div className="flex flex-col min-h-0 flex-1 space-y-3">
              <div className="flex items-center gap-1.5 bg-gray-100 p-1 rounded-xl">
                {manpowerSummary.roles.map((r) => (
                  <button
                    key={r.role}
                    type="button"
                    onClick={() => {
                      setManpowerRoleTab(r.role)
                      setSelectedMemberKey(null)
                    }}
                    className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition-all ${
                      manpowerRoleTab === r.role
                        ? "bg-white text-purple-700 shadow-sm"
                        : "text-gray-600 hover:text-gray-900"
                    }`}
                  >
                    {r.label} ({r.headcount}) · {r.pct}%
                  </button>
                ))}
              </div>

              {activeManpowerRole && (
                <>
                  <div className="bg-purple-50/60 border border-purple-100 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-purple-950">
                      {/* Expected: <strong>{activeManpowerRole.expectedT} T</strong> ({activeManpowerRole.headcount} × {activeManpowerRole.targetPerPersonT}T) */}
                    </span>
                    <span className="font-semibold text-purple-950">
                      Done: <strong className="text-emerald-700">{activeManpowerRole.actualT.toFixed(1)} T</strong> ·{" "}
                      <strong className="text-purple-700">{activeManpowerRole.pct}%</strong>
                    </span>
                  </div>

                  <div className="overflow-y-auto divide-y divide-gray-100 pr-1">
                    {activeManpowerRole.members.length === 0 ? (
                      <div className="py-8 text-center text-xs text-gray-400">
                        No members found for this role.
                      </div>
                    ) : (
                      activeManpowerRole.members.map((m) => {
                        const barPct = Math.min(100, Math.max(0, m.pct))
                        return (
                          <button
                            key={m.key}
                            type="button"
                            onClick={() => setSelectedMemberKey(m.key)}
                            className="w-full py-2.5 px-2 flex items-center justify-between gap-3 text-left hover:bg-gray-50 rounded-lg transition-colors"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-xs sm:text-sm font-bold text-gray-900 truncate">
                                  {m.name}
                                </span>
                                <span className="text-[10px] text-gray-500 font-medium">
                                  {m.tasksCount} truck{m.tasksCount === 1 ? "" : "s"}
                                </span>
                              </div>
                              <p className="text-[11px] text-gray-500 mt-0.5">
                                Load <strong className="text-emerald-700">{m.loadingT.toFixed(1)} T</strong>
                                {m.unloadingT > 0 && (
                                  <>
                                    {" "}
                                    · Unload <strong className="text-orange-600">{m.unloadingT.toFixed(1)} T</strong>
                                  </>
                                )}
                              </p>
                            </div>
                            <div className="flex items-center gap-3 flex-shrink-0">
                              <div className="text-right">
                                <p className="text-xs font-extrabold text-gray-900 tabular-nums">
                                  {m.totalT.toFixed(1)} / {m.targetT} T
                                </p>
                                <div className="w-20 h-1.5 bg-gray-100 rounded-full overflow-hidden mt-1">
                                  <div
                                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-green-500"
                                    style={{ width: `${barPct}%` }}
                                  />
                                </div>
                              </div>
                              <span
                                className={`text-xs font-black tabular-nums w-10 text-right ${
                                  m.pct >= 100
                                    ? "text-emerald-600"
                                    : m.pct > 0
                                      ? "text-gray-900"
                                      : "text-gray-400"
                                }`}
                              >
                                {m.pct}%
                              </span>
                              <ChevronRight className="h-4 w-4 text-gray-300" />
                            </div>
                          </button>
                        )
                      })
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

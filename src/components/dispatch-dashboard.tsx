"use client"

import { useState, useEffect, useCallback, useMemo } from "react"
import Link from "next/link"
import Image from "next/image"
import { useRouter, useSearchParams } from "next/navigation"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import {
  Truck, MapPin, Users, User,
  RefreshCw, TrendingUp, LayoutDashboard, ClipboardList,
  FileText, ChevronRight, Search, X, Radio, Maximize2, Minimize2, BarChart3
} from "lucide-react"
import Sidebar from "@/components/sidebar"
import LiveBaysBoard from "@/components/live-bays-board"
import {
  SpectatorLiveOperationsView,
  SpectatorPerformanceBoardView,
} from "@/components/spectator-tv-views"
import SpectatorManagementIntelligence from "@/components/spectator-management-intelligence"
import { getCurrentOperationalDate } from "@/lib/utils"

// ─── Types ────────────────────────────────────────────────────────────────────
interface TaskRow {
  id: number
  description: string
  bay_number: string
  loading_date: string
  planned_start_time: string
  planned_end_time: string
  created_at: string
  submit_time: string
  remark: string
  supervisor: string
  loaders: string[]
  bopts: string[]
  products: { name: string; code: string; quantity: number; unit_weight: number; unit: string }[]
  productLogs: {
    name: string
    code: string
    quantity: number
    unit_weight: number
    started_at: string | null
    completed_at: string | null
    delay_reason?: string | null
  }[]
  shift_id: number | null
  invoice_signed: boolean
  source_task_id: number | null
  truck_type: string | null
  unload_reason: string | null
  physical_do_number: string | null
}

interface DayBucket { date: string; label: string; weightT: number; trips: number }
interface ShiftDef   { id: number; name: string; start_time: string; end_time: string }
interface PersonStat { name: string; tasks: number; w: number; hrs: number }
interface BayStat    { bay: string; tasks: number; weightT: number; hrs: number; avgMin: number }
interface ShiftStat  {
  label: string
  tasks: number
  weightT: number
  ds: number[]
  color: typeof SHIFT_COLORS[number]
}

type PerfTab = "loaders" | "supervisors" | "bopts" | "bays"

// ─── Helpers ──────────────────────────────────────────────────────────────────
function toIST(iso: string): Date {
  const s = iso.includes("+") || iso.endsWith("Z") ? iso : iso + "+05:30"
  return new Date(s)
}
function durMin(s: string, e: string) {
  return Math.max(0, Math.round((toIST(e).getTime() - toIST(s).getTime()) / 60000))
}
function fmt(n: number, d = 2) { return n.toFixed(d) }
function fmtDur(m: number) {
  if (!m) return "—"
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`
}
function fmtDateShort(d: string) {
  return new Date(d + "T00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short" })
}
function fmtDateFull(d: string) {
  return new Date(d + "T00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
}
function fmtTime(iso: string) {
  if (!iso) return "—"
  // planned_start_time / planned_end_time are stored WITHOUT timezone (bare IST)
  const s = iso.includes("+") || iso.endsWith("Z") ? iso : iso + "+05:30"
  return new Date(s).toLocaleTimeString("en-IN", {
    hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata"
  })
}
// For UTC columns (created_at, submit_time) — bare strings are UTC, not IST
function fmtTimeUTC(iso: string) {
  if (!iso) return "—"
  const s = iso.includes("+") || iso.endsWith("Z") ? iso : iso + "Z"
  return new Date(s).toLocaleTimeString("en-IN", {
    hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata"
  })
}
function dayLabel(d: string, anchorToday: string) {
  const [dy, dm, dd] = d.split("-").map(Number)
  const [ty, tm, td] = anchorToday.split("-").map(Number)
  const date  = new Date(dy, dm - 1, dd)
  const today = new Date(ty, tm - 1, td)
  const diff  = Math.round((today.getTime() - date.getTime()) / 86400000)
  if (diff === 0) return "Today"
  if (diff === 1) return "Yesterday"
  return date.toLocaleDateString("en-IN", { weekday: "short" })
}
function isUnload(d: string) { return d?.startsWith("UNLOADING:") }
function vehicle(d: string)  { return d?.replace(/^UNLOADING:/, "") ?? "—" }

function parseFromRemark(remark: string, key: "Loaders" | "BOPT"): string[] {
  if (!remark) return []
  const match = remark.match(new RegExp(`${key}:\\s*([^|]+)`))
  if (!match) return []
  const val = match[1].trim()
  if (!val || val === "None") return []
  return val.split(",").map(s => s.trim()).filter(Boolean)
}

function taskWeight(t: TaskRow) {
  return t.products.reduce((s, p) => s + p.quantity * p.unit_weight, 0) / 1000
}

/**
 * Actual active loading hours (sum of individual product start -> end durations).
 * Excludes Pending and Paused idle gaps between products.
 * Falls back to overall task duration only for legacy tasks without product logs.
 */
function activeTaskHours(t: TaskRow): number {
  const timedLogs = t.productLogs.filter((p) => p.started_at && p.completed_at)
  if (timedLogs.length > 0) {
    let totalMs = 0
    for (const p of timedLogs) {
      const s = toIST(p.started_at!).getTime()
      const e = toIST(p.completed_at!).getTime()
      if (!Number.isNaN(s) && !Number.isNaN(e) && e > s) {
        totalMs += e - s
      }
    }
    return totalMs / 3600000
  }
  return t.planned_start_time && t.planned_end_time
    ? durMin(t.planned_start_time, t.planned_end_time) / 60
    : 0
}

function taskQtyLabel(t: TaskRow): string | null {
  const qtyByUnit = new Map<string, number>()
  for (const p of t.products) {
    const u = p.unit || "UNITS"
    qtyByUnit.set(u, (qtyByUnit.get(u) ?? 0) + p.quantity)
  }
  return qtyByUnit.size > 0
    ? Array.from(qtyByUnit.entries()).map(([u, q]) => `${q} ${u}`).join(" · ")
    : null
}

// Determine shift for a task given shift definitions
function getShiftId(iso: string, shiftDefs: ShiftDef[]): number | null {
  if (!iso || !shiftDefs.length) return null
  const s = iso.includes("+") || iso.endsWith("Z") ? iso : iso + "+05:30"
  const taskHM = new Date(s).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" })
  const [th, tm] = taskHM.split(":").map(Number)
  const taskMins = th * 60 + tm

  for (const sh of shiftDefs) {
    const [sh_h, sh_m] = sh.start_time.substring(0, 5).split(":").map(Number)
    const [eh, em]     = sh.end_time.substring(0, 5).split(":").map(Number)
    const shStart = sh_h * 60 + sh_m
    const shEnd   = eh * 60 + em
    if (shEnd > shStart) {
      if (taskMins >= shStart && taskMins < shEnd) return sh.id
    } else {
      // crosses midnight
      if (taskMins >= shStart || taskMins < shEnd) return sh.id
    }
  }
  return shiftDefs[0]?.id ?? null
}

// Last N operational days ending on anchorDate (YYYY-MM-DD)
function lastNDaysFrom(anchorDate: string, n: number): string[] {
  const [y, m, d] = anchorDate.split("-").map(Number)
  const days: string[] = []
  for (let i = n - 1; i >= 0; i--) {
    const dt = new Date(y, m - 1, d)
    dt.setDate(dt.getDate() - i)
    const yy = dt.getFullYear()
    const mm = String(dt.getMonth() + 1).padStart(2, "0")
    const dd = String(dt.getDate()).padStart(2, "0")
    days.push(`${yy}-${mm}-${dd}`)
  }
  return days
}

function filterTasks(
  tasks: TaskRow[],
  selectedShift: number | null,
  shiftDefs: ShiftDef[],
  searchQuery: string
) {
  const shiftFiltered = selectedShift
    ? tasks.filter(t => (t.shift_id ?? getShiftId(t.planned_start_time, shiftDefs)) === selectedShift)
    : tasks

  const q = searchQuery.trim().toLowerCase()
  const filtered = q
    ? shiftFiltered.filter(t => {
        const veh     = vehicle(t.description).toLowerCase()
        const sup     = t.supervisor.toLowerCase()
        const bay     = t.bay_number.toLowerCase()
        const loaders = t.loaders.map(l => l.toLowerCase()).join(" ")
        const bopts   = t.bopts.map(b => b.toLowerCase()).join(" ")
        const typeStr = isUnload(t.description) ? "unload unloading" : "load loading"
        return (
          veh.includes(q) ||
          sup.includes(q) ||
          bay.includes(q) ||
          `bay ${bay}`.includes(q) ||
          loaders.includes(q) ||
          bopts.includes(q) ||
          typeStr.includes(q)
        )
      })
    : shiftFiltered

  return { shiftFiltered, filtered, hasQuery: q.length > 0 }
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────
function Skel({ h = "h-24", r = "rounded-2xl" }: { h?: string; r?: string }) {
  return <div className={`${h} ${r} bg-gray-100 animate-pulse`} />
}

// ─── Bottom Nav ───────────────────────────────────────────────────────────────
const BOTTOM_TABS = [
  { id: "overview",    label: "Home",        icon: LayoutDashboard },
  { id: "tasks",       label: "Tasks",       icon: ClipboardList },
  { id: "performance", label: "Performance", icon: TrendingUp },
  { id: "reports",     label: "Reports",     icon: FileText },
] as const
type Tab = typeof BOTTOM_TABS[number]["id"] | "intelligence"

const SHIFT_COLORS = [
  { bg: "bg-blue-50",   border: "border-blue-200",   icon: "text-blue-600",   bar: "bg-blue-500",   label: "text-blue-700"  },
  { bg: "bg-violet-50", border: "border-violet-200",  icon: "text-violet-600", bar: "bg-violet-500", label: "text-violet-700" },
  { bg: "bg-amber-50",  border: "border-amber-200",   icon: "text-amber-600",  bar: "bg-amber-500",  label: "text-amber-700"  },
]

const DAY_COLORS = ["bg-blue-400", "bg-violet-400", "bg-emerald-400", "bg-amber-400", "bg-rose-400", "bg-cyan-400", "bg-indigo-400"]

// ─── Shared Shift-wise Dispatch Card ──────────────────────────────────────────
function ShiftDispatchCard({
  shiftDefs,
  visibleShiftStats,
  selectedShift,
  onSelectShift,
  totalW,
  loading,
  getShiftSupStats,
  onOpenSupervisorReport,
  compact = false,
}: {
  shiftDefs: ShiftDef[]
  visibleShiftStats: ShiftStat[]
  selectedShift: number | null
  onSelectShift: (s: number | null) => void
  totalW: number
  loading: boolean
  getShiftSupStats: (shiftId: number | null) => PersonStat[]
  onOpenSupervisorReport: (name: string) => void
  compact?: boolean
}) {
  return (
    <div className={`bg-white border border-gray-100 rounded-2xl shadow-sm overflow-hidden ${compact ? "flex flex-col min-h-0" : ""}`}>
      {/* Filter pills */}
      {shiftDefs.length > 0 && (
        <div className={`${compact ? "px-3.5 py-2 flex items-center justify-between gap-2 flex-wrap" : "px-3 pt-2.5 pb-2"} border-b border-gray-100 flex-shrink-0`}>
          {compact && <span className="text-xs font-bold text-gray-800">Shift-wise Dispatch</span>}
          <div className="flex items-center gap-1.5 flex-wrap">
            {!compact && <span className="text-[9px] font-bold text-gray-400 uppercase tracking-wider mr-0.5">Shift</span>}
            <button
              onClick={() => onSelectShift(null)}
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold transition-all border ${
                selectedShift === null
                  ? "bg-gray-900 text-white border-gray-900"
                  : "bg-gray-50 text-gray-500 border-gray-200 hover:border-gray-400"
              }`}
            >All</button>
            {shiftDefs.map(s => (
              <button
                key={s.id}
                onClick={() => onSelectShift(selectedShift === s.id ? null : s.id)}
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold transition-all border ${
                  selectedShift === s.id
                    ? "bg-emerald-600 text-white border-emerald-600"
                    : "bg-gray-50 text-gray-500 border-gray-200 hover:border-emerald-400 hover:text-emerald-700"
                }`}
              >{s.name}</button>
            ))}
          </div>
        </div>
      )}

      {/* Shift rows */}
      <div className={compact ? "flex-1 min-h-0 overflow-y-auto" : ""}>
        {loading ? (
          <div className="p-3 space-y-2"><Skel h="h-10" /><Skel h="h-10" /></div>
        ) : visibleShiftStats.length === 0 ? (
          <div className="p-6 text-center text-xs text-gray-400">No shift data</div>
        ) : (
          <div className="divide-y divide-gray-50">
            {visibleShiftStats.map((s) => {
              const shiftDef  = shiftDefs.find(sd => sd.name === s.label)
              const shiftId   = shiftDef?.id ?? null
              const isOpen    = selectedShift === shiftId
              const shiftPct  = s.weightT > 0 && totalW > 0
                ? Math.min(100, Math.round((s.weightT / totalW) * 100)) : 0
              const avgDur    = s.ds.length ? Math.round(s.ds.reduce((a, b) => a + b, 0) / s.ds.length) : 0
              const shiftSups = isOpen ? getShiftSupStats(shiftId) : []
              const maxSupW   = shiftSups.length > 0 ? shiftSups[0].w : 1
              return (
                <div key={s.label}>
                  {/* Shift header row — clickable */}
                  <div
                    className={`${compact ? "px-3.5 py-2" : "px-3 py-2.5"} flex items-center gap-2.5 cursor-pointer transition-colors ${isOpen ? "bg-violet-50/60" : "hover:bg-gray-50 active:bg-gray-100"}`}
                    onClick={() => onSelectShift(isOpen ? null : shiftId)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelectShift(isOpen ? null : shiftId) } }}
                    aria-expanded={isOpen}
                    aria-label={`${isOpen ? "Collapse" : "Expand"} ${s.label} shift supervisors`}
                  >
                    <div className={`${compact ? "h-7 w-7" : "h-8 w-8"} rounded-lg ${s.color.bg} flex items-center justify-center flex-shrink-0`}>
                      <span className={`text-[11px] font-black ${s.color.label}`}>{s.label?.charAt(0) ?? "S"}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-baseline gap-1.5">
                          <span className={`text-[11px] font-bold ${s.color.label}`}>{s.label}</span>
                          <span className={`${compact ? "text-sm" : "text-base"} font-black text-gray-900`}>{fmt(s.weightT)}<span className="text-[10px] text-gray-400 ml-0.5">T</span></span>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          {avgDur > 0 && <span className="text-[9px] text-gray-400">{fmtDur(avgDur)}/task</span>}
                          <span className="text-[9px] text-gray-500">{s.tasks}t</span>
                          <span className={`text-[10px] font-bold ${s.color.label}`}>{shiftPct}%</span>
                          <span className={`text-[10px] text-gray-400 transition-transform duration-200 ${isOpen ? "rotate-90" : ""}`}>›</span>
                        </div>
                      </div>
                      <div className="h-1 bg-gray-100 rounded-full overflow-hidden">
                        <div className={`h-1 ${s.color.bar} rounded-full transition-all duration-500`} style={{ width: `${shiftPct}%` }} />
                      </div>
                    </div>
                  </div>

                  {/* Expanded: supervisor summary for this shift */}
                  {isOpen && (
                    <div className="bg-violet-50/40 border-t border-violet-100/60 pb-1">
                      <div className="flex items-center gap-1.5 px-3 pt-2 pb-1">
                        <Users className="h-3 w-3 text-violet-500" />
                        <span className="text-[9px] font-bold text-violet-600 uppercase tracking-wider">Supervisors · {s.label} Shift</span>
                      </div>

                      {shiftSups.length === 0 ? (
                        <div className="px-3 py-2.5 text-center text-[10px] text-gray-400">
                          No supervisor data for this shift
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-12 gap-1 px-3 py-1 border-b border-violet-100/60">
                            <div className="col-span-1 text-[8px] text-gray-400 font-semibold">#</div>
                            <div className="col-span-5 text-[8px] text-gray-400 font-semibold">NAME</div>
                            <div className="col-span-2 text-center text-[8px] text-gray-400 font-semibold">TASKS</div>
                            <div className="col-span-2 text-right text-[8px] text-gray-400 font-semibold">TONNAGE</div>
                            <div className="col-span-2 text-right text-[8px] text-gray-400 font-semibold">T/HR</div>
                          </div>

                          {shiftSups.map((sup, idx) => {
                            const thr      = sup.hrs > 0 ? sup.w / sup.hrs : 0
                            const pct      = maxSupW > 0 ? (sup.w / maxSupW) * 100 : 0
                            const initials = sup.name.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase()
                            return (
                              <div
                                key={sup.name}
                                className="px-3 py-1.5 cursor-pointer hover:bg-violet-100/50 active:bg-violet-100 transition-colors"
                                onClick={() => onOpenSupervisorReport(sup.name)}
                                role="button"
                                tabIndex={0}
                                onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpenSupervisorReport(sup.name) } }}
                                aria-label={`View ${sup.name}'s individual report`}
                              >
                                <div className="grid grid-cols-12 gap-1 items-center">
                                  <div className="col-span-1">
                                    <span className="text-[9px] font-bold text-gray-300">{idx + 1}</span>
                                  </div>
                                  <div className="col-span-5 flex items-center gap-1.5 min-w-0">
                                    <div className="h-5 w-5 rounded-full bg-violet-100 flex items-center justify-center flex-shrink-0">
                                      <span className="text-[8px] font-black text-violet-700">{initials}</span>
                                    </div>
                                    <p className="text-[10px] font-semibold text-gray-800 truncate">{sup.name}</p>
                                  </div>
                                  <div className="col-span-2 text-center">
                                    <span className="text-[10px] font-bold text-gray-700">{sup.tasks}</span>
                                  </div>
                                  <div className="col-span-2 text-right">
                                    <span className="text-[10px] font-black text-violet-600">{fmt(sup.w)}</span>
                                  </div>
                                  <div className="col-span-2 text-right flex items-center justify-end gap-0.5">
                                    <span className="text-[9px] font-bold text-gray-500">{thr > 0 ? fmt(thr, 2) : "—"}</span>
                                    <span className="text-gray-300 text-[9px]">›</span>
                                  </div>
                                </div>
                                <div className="mt-1 ml-6 h-0.5 bg-gray-100 rounded-full overflow-hidden">
                                  <div className="h-0.5 bg-violet-400 rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
                                </div>
                              </div>
                            )
                          })}
                        </>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Shared Performance Card ──────────────────────────────────────────────────
const PERF_TABS: { id: PerfTab; label: string; color: string }[] = [
  { id: "loaders",     label: "Loaders",     color: "bg-emerald-500" },
  { id: "supervisors", label: "Supervisors", color: "bg-violet-500"  },
  { id: "bopts",       label: "BOPT Ops",    color: "bg-amber-500"   },
  { id: "bays",        label: "Bays",        color: "bg-blue-500"    },
]

function PerformanceSection({
  perfTab,
  onSelectPerfTab,
  allLoaders,
  allSups,
  allBopts,
  bayStats,
  headcounts,
  onOpenReport,
  compact = false,
  onSwitchToReports,
}: {
  perfTab: PerfTab
  onSelectPerfTab: (t: PerfTab) => void
  allLoaders: PersonStat[]
  allSups: PersonStat[]
  allBopts: PersonStat[]
  bayStats: BayStat[]
  headcounts: { loaders: number; supervisors: number; bopts: number }
  onOpenReport: (name: string, type: PerfTab) => void
  compact?: boolean
  onSwitchToReports?: () => void
}) {
  const isBays = perfTab === "bays"
  const rows = perfTab === "loaders" ? allLoaders
             : perfTab === "supervisors" ? allSups
             : perfTab === "bopts" ? allBopts
             : []

  const totalInDB   = perfTab === "loaders" ? headcounts.loaders
                    : perfTab === "supervisors" ? headcounts.supervisors
                    : perfTab === "bopts" ? headcounts.bopts
                    : bayStats.length
  const activeToday = isBays ? bayStats.length : rows.length

  const totalTonnage = isBays
    ? bayStats.reduce((s, b) => s + b.weightT, 0)
    : rows.reduce((s, r) => s + r.w, 0)
  const maxW = isBays
    ? (bayStats.length > 0 ? Math.max(...bayStats.map(b => b.weightT), 0.01) : 1)
    : (rows.length > 0 ? rows[0].w : 1)

  const accentColor = perfTab === "loaders" ? "text-emerald-600" : perfTab === "supervisors" ? "text-violet-600" : perfTab === "bopts" ? "text-amber-600" : "text-blue-600"
  const barColor    = perfTab === "loaders" ? "bg-emerald-500"   : perfTab === "supervisors" ? "bg-violet-500"   : perfTab === "bopts" ? "bg-amber-500"   : "bg-blue-500"
  const avatarBg    = perfTab === "loaders" ? "bg-emerald-100"   : perfTab === "supervisors" ? "bg-violet-100"   : perfTab === "bopts" ? "bg-amber-100"   : "bg-blue-100"
  const avatarText  = perfTab === "loaders" ? "text-emerald-700" : perfTab === "supervisors" ? "text-violet-700" : perfTab === "bopts" ? "text-amber-700"  : "text-blue-700"

  const peopleTable = !rows.length ? (
    <div className="p-8 text-center">
      <Users className="h-7 w-7 text-gray-200 mx-auto mb-1.5" />
      <p className="text-xs text-gray-400">No data for this date</p>
    </div>
  ) : (
    <>
      <div className={`grid grid-cols-12 gap-1 px-3 py-1.5 bg-gray-50 border-b border-gray-100 ${compact ? "sticky top-0 z-10" : ""}`}>
        <div className="col-span-1 text-[9px] text-gray-400 font-semibold">#</div>
        <div className="col-span-5 text-[9px] text-gray-400 font-semibold">
          NAME
          {(perfTab === "loaders" || perfTab === "supervisors") && (
            <span className="ml-1 text-[8px] text-gray-300 font-normal normal-case">· {compact ? "click" : "tap"} for report</span>
          )}
        </div>
        <div className="col-span-2 text-center text-[9px] text-gray-400 font-semibold">TASKS</div>
        <div className="col-span-2 text-right text-[9px] text-gray-400 font-semibold">TONNAGE</div>
        <div className="col-span-2 text-right text-[9px] text-gray-400 font-semibold">T/HR</div>
      </div>
      <div className={`divide-y divide-gray-50 ${compact ? "pb-14" : ""}`}>
        {rows.map((r, i) => {
          const thr = r.hrs > 0 ? r.w / r.hrs : 0
          const initials = r.name.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase()
          const pct = maxW > 0 ? (r.w / maxW) * 100 : 0
          const isClickable = perfTab === "loaders" || perfTab === "supervisors"
          return (
            <div
              key={r.name}
              className={`px-3 ${compact ? "py-2" : "py-2.5"} ${isClickable ? "cursor-pointer hover:bg-gray-50 active:bg-gray-100 transition-colors" : ""}`}
              onClick={isClickable ? () => onOpenReport(r.name, perfTab) : undefined}
              role={isClickable ? "button" : undefined}
              tabIndex={isClickable ? 0 : undefined}
              onKeyDown={isClickable ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpenReport(r.name, perfTab) } } : undefined}
              aria-label={isClickable ? `View ${r.name}'s daily report` : undefined}
            >
              <div className="grid grid-cols-12 gap-1 items-center">
                <div className="col-span-1">
                  <span className="text-[10px] font-bold text-gray-300">{i + 1}</span>
                </div>
                <div className="col-span-5 flex items-center gap-2 min-w-0">
                  <div className={`${compact ? "h-6 w-6" : "h-7 w-7"} rounded-full ${avatarBg} flex items-center justify-center flex-shrink-0`}>
                    <span className={`text-[9px] font-black ${avatarText}`}>{initials}</span>
                  </div>
                  <p className="text-[11px] font-semibold truncate text-gray-800">{r.name}</p>
                </div>
                <div className="col-span-2 text-center">
                  <span className="text-[11px] font-bold text-gray-700">{r.tasks}</span>
                </div>
                <div className="col-span-2 text-right">
                  <span className={`text-[11px] font-black ${accentColor}`}>{fmt(r.w)}</span>
                </div>
                <div className="col-span-2 text-right flex items-center justify-end gap-1">
                  <span className="text-[10px] font-bold text-gray-500">{thr > 0 ? fmt(thr, 2) : "—"}</span>
                  {isClickable && <span className="text-gray-300 text-[10px]">›</span>}
                </div>
              </div>
              <div className={`${compact ? "mt-1 ml-8" : "mt-1.5 ml-9"} h-1 bg-gray-100 rounded-full overflow-hidden`}>
                <div className={`h-1 ${barColor} rounded-full transition-all duration-500`} style={{ width: `${pct}%` }} />
              </div>
            </div>
          )
        })}
      </div>
    </>
  )

  const baysTable = !bayStats.length ? (
    <div className="p-8 text-center">
      <MapPin className="h-7 w-7 text-gray-200 mx-auto mb-1.5" />
      <p className="text-xs text-gray-400">No bay data for this date</p>
    </div>
  ) : (
    <>
      <div className={`grid grid-cols-12 gap-1 px-3 py-1.5 bg-gray-50 border-b border-gray-100 ${compact ? "sticky top-0 z-10" : ""}`}>
        <div className="col-span-1 text-[9px] text-gray-400 font-semibold">#</div>
        <div className="col-span-4 text-[9px] text-gray-400 font-semibold">BAY</div>
        <div className="col-span-2 text-center text-[9px] text-gray-400 font-semibold">TRUCKS</div>
        <div className="col-span-2 text-right text-[9px] text-gray-400 font-semibold">TONNAGE</div>
        <div className="col-span-1 text-right text-[9px] text-gray-400 font-semibold">T/HR</div>
        <div className="col-span-2 text-right text-[9px] text-gray-400 font-semibold">AVG DUR</div>
      </div>
      <div className={`divide-y divide-gray-50 ${compact ? "pb-14" : ""}`}>
        {bayStats.map((b, i) => {
          const thr = b.hrs > 0 ? b.weightT / b.hrs : 0
          const pct = maxW > 0 ? (b.weightT / maxW) * 100 : 0
          const BAY_BG  = ["bg-blue-100", "bg-violet-100", "bg-amber-100", "bg-emerald-100", "bg-rose-100", "bg-cyan-100"]
          const BAY_TXT = ["text-blue-700", "text-violet-700", "text-amber-700", "text-emerald-700", "text-rose-700", "text-cyan-700"]
          const bg = BAY_BG[i % BAY_BG.length]
          const tx = BAY_TXT[i % BAY_TXT.length]
          return (
            <div key={b.bay} className={`px-3 ${compact ? "py-2" : "py-2.5"}`}>
              <div className="grid grid-cols-12 gap-1 items-center">
                <div className="col-span-1">
                  <span className="text-[10px] font-bold text-gray-300">{i + 1}</span>
                </div>
                <div className="col-span-4 flex items-center gap-2 min-w-0">
                  <div className={`${compact ? "h-6 w-6" : "h-7 w-7"} rounded-full ${bg} flex items-center justify-center flex-shrink-0`}>
                    <span className={`text-[9px] font-black ${tx}`}>{b.bay}</span>
                  </div>
                  <p className="text-[11px] font-semibold text-gray-800">Bay {b.bay}</p>
                </div>
                <div className="col-span-2 text-center">
                  <span className="text-[11px] font-bold text-gray-700">{b.tasks}</span>
                </div>
                <div className="col-span-2 text-right">
                  <span className={`text-[11px] font-black ${accentColor}`}>{fmt(b.weightT)}</span>
                </div>
                <div className="col-span-1 text-right">
                  <span className="text-[10px] font-bold text-gray-500">{thr > 0 ? fmt(thr, 2) : "—"}</span>
                </div>
                <div className="col-span-2 text-right">
                  <span className="text-[10px] font-bold text-gray-500">{b.avgMin > 0 ? fmtDur(b.avgMin) : "—"}</span>
                </div>
              </div>
              <div className={`${compact ? "mt-1 ml-8" : "mt-1.5 ml-9"} h-1 bg-gray-100 rounded-full overflow-hidden`}>
                <div className={`h-1 ${barColor} rounded-full transition-all duration-500`} style={{ width: `${pct}%` }} />
              </div>
            </div>
          )
        })}
      </div>
    </>
  )

  if (compact) {
    return (
      <div className="flex-1 min-h-0 flex flex-col bg-white border border-gray-100 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-3.5 py-2 border-b border-gray-100 flex-shrink-0 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center bg-gray-100 p-0.5 rounded-lg">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white text-gray-900 shadow-sm text-[11px] font-bold">
                <TrendingUp className="h-3 w-3 text-teal-600" />
                Performance
              </span>
              {onSwitchToReports && (
                <button
                  type="button"
                  onClick={onSwitchToReports}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold text-gray-500 hover:text-gray-800 transition-colors"
                >
                  <FileText className="h-3 w-3" />
                  Reports
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[10px]">
              <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-semibold">
                Total {totalInDB > 0 ? totalInDB : activeToday}
              </span>
              <span className={`px-2 py-0.5 rounded-full bg-gray-50 font-bold ${accentColor}`}>
                Active {activeToday}
              </span>
              <span className={`px-2 py-0.5 rounded-full bg-gray-50 font-bold ${accentColor}`}>
                {fmt(totalTonnage)} T
              </span>
            </div>
          </div>

          <div className="flex gap-1 bg-gray-100 p-0.5 rounded-xl">
            {PERF_TABS.map(t => (
              <button
                key={t.id}
                onClick={() => onSelectPerfTab(t.id)}
                className={`flex-1 py-1 text-[10px] font-bold rounded-lg transition-all ${
                  perfTab === t.id
                    ? `${t.color} text-white shadow-sm`
                    : "text-gray-500 hover:text-gray-700"
                }`}
              >{t.label}</button>
            ))}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto">
          {!isBays ? peopleTable : baysTable}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3 pb-6">
      <p className="text-sm font-bold text-gray-800">Performance</p>

      {/* Tab pills */}
      <div className="flex gap-1 bg-gray-100 p-1 rounded-xl">
        {PERF_TABS.map(t => (
          <button
            key={t.id}
            onClick={() => onSelectPerfTab(t.id)}
            className={`flex-1 py-1.5 text-[10px] font-bold rounded-lg transition-all ${
              perfTab === t.id
                ? `${t.color} text-white shadow-sm`
                : "text-gray-500 hover:text-gray-700"
            }`}
          >{t.label}</button>
        ))}
      </div>

      {/* Stats bar */}
      <div className="grid grid-cols-3 gap-2">
        <div className="bg-white border border-gray-100 rounded-xl p-3 text-center shadow-sm">
          <p className="text-lg font-black text-gray-900">{totalInDB > 0 ? totalInDB : activeToday}</p>
          <p className="text-[9px] text-gray-400 font-medium">Total</p>
        </div>
        <div className="bg-white border border-gray-100 rounded-xl p-3 text-center shadow-sm">
          <p className={`text-lg font-black ${accentColor}`}>{activeToday}</p>
          <p className="text-[9px] text-gray-400 font-medium">Active Today</p>
        </div>
        <div className="bg-white border border-gray-100 rounded-xl p-3 text-center shadow-sm">
          <p className={`text-lg font-black ${accentColor}`}>{fmt(totalTonnage)}</p>
          <p className="text-[9px] text-gray-400 font-medium">Total T</p>
        </div>
      </div>

      <div className="bg-white border border-gray-100 rounded-2xl shadow-sm overflow-hidden">
        {!isBays ? peopleTable : baysTable}
      </div>
    </div>
  )
}

// ─── Shared Reports Section ───────────────────────────────────────────────────
function ReportsSection({
  date,
  totalTasks,
  loadingTasksCount,
  unloadTasksCount,
  totalW,
  loadingW,
  unloadW,
  avgMin,
  activeBaysCount,
  throughput,
  weekData,
  onSelectDate,
  compact = false,
  onSwitchToPerformance,
}: {
  date: string
  totalTasks: number
  loadingTasksCount: number
  unloadTasksCount: number
  totalW: number
  loadingW: number
  unloadW: number
  avgMin: number
  activeBaysCount: number
  throughput: number
  weekData: DayBucket[]
  onSelectDate: (d: string) => void
  compact?: boolean
  onSwitchToPerformance?: () => void
}) {
  const summaryRows = [
    { label: "Total Tasks Completed",   value: String(totalTasks) },
    { label: "Loading Tasks",           value: String(loadingTasksCount) },
    { label: "Unloading Tasks",         value: String(unloadTasksCount) },
    { label: "Total Weight Dispatched", value: `${fmt(totalW)} T` },
    { label: "Loading Weight",          value: `${fmt(loadingW)} T` },
    { label: "Unloading Weight",        value: `${fmt(unloadW)} T` },
    { label: "Average Duration",        value: fmtDur(avgMin) },
    { label: "Bays Active Today",       value: String(activeBaysCount) },
    { label: "Throughput",              value: `${fmt(throughput, 1)} T/hr` },
  ]

  if (compact) {
    return (
      <div className="flex-1 min-h-0 flex flex-col bg-white border border-gray-100 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-3.5 py-2 border-b border-gray-100 flex-shrink-0 flex items-center justify-between gap-2">
          <div className="inline-flex items-center bg-gray-100 p-0.5 rounded-lg">
            {onSwitchToPerformance && (
              <button
                type="button"
                onClick={onSwitchToPerformance}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold text-gray-500 hover:text-gray-800 transition-colors"
              >
                <TrendingUp className="h-3 w-3" />
                Performance
              </button>
            )}
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white text-gray-900 shadow-sm text-[11px] font-bold">
              <FileText className="h-3 w-3 text-teal-600" />
              Reports
            </span>
          </div>
          <span className="text-[10px] font-semibold text-gray-500 bg-gray-100 px-2 py-0.5 rounded-full">
            {fmtDateFull(date)}
          </span>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 pb-14">
          {/* Summary Report grid */}
          <div>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1.5">
              Summary Report — {fmtDateFull(date)}
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {summaryRows.map(row => (
                <div key={row.label} className="bg-gray-50/80 border border-gray-100 rounded-xl px-2.5 py-2">
                  <p className="text-[9px] text-gray-400 truncate">{row.label}</p>
                  <p className="text-xs font-black text-gray-900 mt-0.5">{row.value}</p>
                </div>
              ))}
            </div>
          </div>

          {/* 7-Day Archive */}
          <div>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1.5">
              7-Day Archive
            </p>
            <div className="border border-gray-100 rounded-xl overflow-hidden divide-y divide-gray-50">
              {weekData.slice().reverse().map((d) => (
                <div
                  key={d.date}
                  onClick={() => onSelectDate(d.date)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelectDate(d.date) } }}
                  className={`flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-gray-50 transition-colors ${d.date === date ? "bg-teal-50/40" : "bg-white"}`}
                >
                  <div>
                    <p className="text-[11px] font-semibold text-gray-800">{d.label}</p>
                    <p className="text-[9px] text-gray-400">{fmtDateShort(d.date)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-right">
                      <p className="text-xs font-black text-gray-900">{fmt(d.weightT)} T</p>
                      <p className="text-[9px] text-gray-400">{d.trips} trips</p>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 text-gray-300 flex-shrink-0" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3 pb-6">
      <p className="text-sm font-bold text-gray-800">Summary Report — {fmtDateFull(date)}</p>
      <div className="bg-white border border-gray-100 rounded-2xl p-4 shadow-sm space-y-3">
        {summaryRows.map(row => (
          <div key={row.label} className="flex items-center justify-between py-1.5 border-b border-gray-50 last:border-0">
            <span className="text-xs text-gray-500">{row.label}</span>
            <span className="text-xs font-bold text-gray-900">{row.value}</span>
          </div>
        ))}
      </div>
      <p className="text-sm font-bold text-gray-800">7-Day Archive</p>
      <div className="bg-white border border-gray-100 rounded-2xl overflow-hidden shadow-sm">
        {weekData.slice().reverse().map((d) => (
          <div key={d.date}
            onClick={() => onSelectDate(d.date)}
            className={`flex items-center justify-between px-4 py-3 border-b border-gray-50 last:border-0 cursor-pointer hover:bg-gray-50 transition-colors ${d.date === date ? "bg-gray-50" : ""}`}
          >
            <div>
              <p className="text-xs font-semibold text-gray-800">{d.label}</p>
              <p className="text-[10px] text-gray-400">{fmtDateShort(d.date)}</p>
            </div>
            <div className="text-right">
              <p className="text-sm font-black text-gray-900">{fmt(d.weightT)} T</p>
              <p className="text-[10px] text-gray-400">{d.trips} trips</p>
            </div>
            <ChevronRight className="h-3.5 w-3.5 text-gray-300 ml-2 flex-shrink-0" />
          </div>
        ))}
      </div>
    </div>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function DispatchDashboard() {
  const supabase = useMemo(() => createClientComponentClient(), [])
  const router = useRouter()
  const searchParams = useSearchParams()
  // Use operational date so midnight–4 AM IST maps to previous day
  const todayStr = getCurrentOperationalDate()

  // ── URL-synced state (preserves state across back navigation) ──────────────
  const date    = searchParams.get("date") ?? todayStr
  const tab     = (searchParams.get("tab") as Tab | null) ?? "overview"
  const perfTab = (searchParams.get("perfTab") as PerfTab | null) ?? "loaders"
  const desktopMode = (searchParams.get("view") as "live" | "intelligence" | "performance" | "overview" | null) ?? "live"
  const selectedShift = searchParams.get("shift") ? Number(searchParams.get("shift")) : null

  function pushParams(updates: Record<string, string | null>) {
    const p = new URLSearchParams(searchParams.toString())
    for (const [k, v] of Object.entries(updates)) {
      if (v === null || v === "") p.delete(k)
      else p.set(k, v)
    }
    const qs = p.toString()
    router.replace(qs ? `/spectator?${qs}` : "/spectator", { scroll: false })
  }

  function pushParam(key: string, value: string | null) {
    pushParams({ [key]: value })
  }

  function setDate(d: string)                 { pushParam("date", d) }
  function setTab(t: Tab)                     { setSearchQuery(""); pushParam("tab", t) }
  function setPerfTab(t: PerfTab)             { pushParam("perfTab", t) }
  function setDesktopMode(v: "live" | "intelligence" | "performance" | "overview") { pushParam("view", v) }
  function setSelectedShift(s: number | null) { pushParam("shift", s === null ? null : String(s)) }
  function openBaysPerformance()              { pushParams({ tab: "performance", perfTab: "bays" }) }

  const [tasks, setTasks]           = useState<TaskRow[]>([])
  const [linkedUnloadedBySourceId, setLinkedUnloadedBySourceId] = useState<Map<number, number>>(new Map())
  const [shiftDefs, setShiftDefs]   = useState<ShiftDef[]>([])
  const [weekData, setWeekData]     = useState<DayBucket[]>([])
  const [loading, setLoading]       = useState(true)
  const [headcounts, setHeadcounts] = useState({ loaders: 0, supervisors: 0, bopts: 0 })
  const [searchQuery, setSearchQuery] = useState("")
  const [desktopLeftView, setDesktopLeftView] = useState<"live" | "completed">("live")
  const [mobileTasksView, setMobileTasksView] = useState<"live" | "completed">("live")
  const [completedTypeFilter, setCompletedTypeFilter] = useState<"dispatched" | "loaded" | "unloaded">("dispatched")
  const [tvFullscreen, setTvFullscreen] = useState(false)

  // ── Fetch helpers ─────────────────────────────────────────────────────────
  const mapTask = (t: any): TaskRow => {
    const sub     = t.loading_task_submissions?.[0]
    const sup     = Array.isArray(t.users) ? t.users[0] : t.users
    const doRaw   = Array.isArray(t.do_master) ? t.do_master[0] : t.do_master
    const remark  = sub?.remark ?? ""
    const lFromT  = (t.loading_task_assignments ?? [])
      .map((a: any) => (Array.isArray(a.loaders) ? a.loaders[0]?.name : a.loaders?.name) ?? "").filter(Boolean)
    const bFromT  = (t.loading_task_bopt_assignments ?? [])
      .map((a: any) => (Array.isArray(a.bopts) ? a.bopts[0]?.name : a.bopts?.name) ?? "").filter(Boolean)
    return {
      id: t.id,
      description: t.description ?? "",
      bay_number: t.bay_number ?? "",
      loading_date: t.loading_date ?? "",
      planned_start_time: t.planned_start_time ?? "",
      planned_end_time: t.planned_end_time ?? "",
      created_at: t.created_at ?? "",
      submit_time: sub?.submit_time ?? "",
      remark,
      supervisor: sup?.name ?? "",
      loaders: lFromT.length ? lFromT : parseFromRemark(remark, "Loaders"),
      bopts:   bFromT.length ? bFromT : parseFromRemark(remark, "BOPT"),
      products: (sub?.loading_task_submission_products ?? []).map((sp: any) => ({
        name: sp.product?.name ?? "", code: sp.product?.product_code ?? "",
        quantity: Number(sp.quantity) || 0, unit_weight: Number(sp.product?.unit_weight) || 0,
        unit: (sp.product?.unit ?? "").toUpperCase() || "UNITS",
      })),
      productLogs: (t.loading_task_products ?? []).map((lp: any) => ({
        name: lp.product?.name ?? "",
        code: lp.product?.product_code ?? "",
        quantity: Number(lp.actual_quantity ?? lp.planned_quantity) || 0,
        unit_weight: Number(lp.product?.unit_weight) || 0,
        started_at: lp.started_at ?? null,
        completed_at: lp.completed_at ?? null,
        delay_reason: (lp.delay_reason as string | null) ?? null,
      })),
      shift_id: t.shift_id ?? null,
      invoice_signed: Boolean(t.invoice_signed),
      source_task_id: t.source_task_id ? Number(t.source_task_id) : null,
      truck_type: (t.truck_type as string | null) ?? null,
      unload_reason: (t.unload_reason as string | null) ?? null,
      physical_do_number: (doRaw?.physical_do_number as string | null) ?? null,
    }
  }

  const TASK_SELECT = `
    id, description, bay_number, loading_date, planned_start_time, planned_end_time,
    shift_id, created_at, invoice_signed, source_task_id, truck_type, unload_reason,
    do_master:do_id ( physical_do_number ),
    users:supervisor_id ( name ),
    loading_task_submissions!inner ( submit_time, remark,
      loading_task_submission_products ( quantity, product:product_id ( name, product_code, unit_weight, unit ) )
    ),
    loading_task_products (
      actual_quantity, planned_quantity, started_at, completed_at, delay_reason,
      product:product_id ( name, product_code, unit_weight )
    ),
    loading_task_assignments ( loaders:loader_id ( name ) ),
    loading_task_bopt_assignments ( bopts:bopt_id ( name ) )
  `

  const fetchAll = useCallback(async () => {
    setLoading(true)
    const opToday = getCurrentOperationalDate()
    const days7 = lastNDaysFrom(opToday, 7)
    const sevenDaysAgo = days7[0]

    const tasksQ = supabase.from("loading_tasks").select(TASK_SELECT)
      .eq("loading_date", date).order("id", { ascending: false })

    const [tasksRes, shiftRes, weekRes, loadersCount, boptsCount, supCount] = await Promise.all([
      tasksQ,
      supabase.from("shifts").select("id, name, start_time, end_time").order("start_time"),
      supabase.from("loading_tasks").select(`
        loading_date,
        loading_task_submissions!inner ( loading_task_submission_products ( quantity, product:product_id ( unit_weight ) ) )
      `).gte("loading_date", sevenDaysAgo).lte("loading_date", opToday),
      supabase.from("loaders").select("id", { count: "exact", head: true }),
      supabase.from("bopts").select("id",   { count: "exact", head: true }),
      supabase.from("users").select("id",   { count: "exact", head: true })
        .eq("role", "loading_supervisor"),
    ])

    if (!tasksRes.error && tasksRes.data) {
      const mapped = tasksRes.data.map(mapTask)
      setTasks(mapped)

      const loadingIds = mapped.filter((t) => !isUnload(t.description)).map((t) => t.id)
      const unloadMap = new Map<number, number>()
      if (loadingIds.length > 0) {
        const { data: linkedUnloads } = await supabase
          .from("loading_tasks")
          .select("id, source_task_id, loading_task_submissions!inner ( loading_task_submission_products ( quantity, product:product_id ( unit_weight ) ) )")
          .in("source_task_id", loadingIds)
        for (const u of linkedUnloads ?? []) {
          const sid = Number(u.source_task_id)
          if (!sid) continue
          const sub = (u.loading_task_submissions as any[])?.[0]
          const w = (sub?.loading_task_submission_products ?? []).reduce(
            (s: number, sp: any) => s + (Number(sp.quantity) || 0) * (Number(sp.product?.unit_weight) || 0),
            0,
          ) / 1000
          unloadMap.set(sid, (unloadMap.get(sid) ?? 0) + w)
        }
      }
      setLinkedUnloadedBySourceId(unloadMap)
    }
    if (!shiftRes.error && shiftRes.data) setShiftDefs(shiftRes.data)
    setHeadcounts({
      loaders:     loadersCount.count ?? 0,
      supervisors: supCount.count     ?? 0,
      bopts:       boptsCount.count   ?? 0,
    })

    // Build 7-day buckets anchored to operational date
    if (!weekRes.error && weekRes.data) {
      const bucketMap = new Map<string, DayBucket>()
      for (const d of days7) bucketMap.set(d, { date: d, label: dayLabel(d, opToday), weightT: 0, trips: 0 })
      for (const t of weekRes.data) {
        const d = t.loading_date
        if (!bucketMap.has(d)) continue
        const b = bucketMap.get(d)!
        b.trips++
        const sub = (t.loading_task_submissions as any[])?.[0]
        const w = (sub?.loading_task_submission_products ?? []).reduce((s: number, sp: any) =>
          s + (Number(sp.quantity) || 0) * (Number(sp.product?.unit_weight) || 0), 0) / 1000
        b.weightT += w
      }
      setWeekData(days7.map(d => bucketMap.get(d)!))
    }

    setLoading(false)
  }, [date, supabase])

  useEffect(() => { fetchAll() }, [fetchAll])

  // ── Computed ──────────────────────────────────────────────────────────────
  const loadingTasksCount = tasks.filter(t => !isUnload(t.description)).length
  const unloadTasksCount  = tasks.filter(t =>  isUnload(t.description)).length
  const totalW    = tasks.reduce((s, t) => s + taskWeight(t), 0)
  const loadingW  = tasks.filter(t => !isUnload(t.description)).reduce((s, t) => s + taskWeight(t), 0)
  const unloadW   = tasks.filter(t =>  isUnload(t.description)).reduce((s, t) => s + taskWeight(t), 0)
  const dispatchedTasks = tasks.filter((t) => !isUnload(t.description) && t.invoice_signed)
  const dispatchedW = dispatchedTasks.reduce(
    (s, t) => s + Math.max(0, taskWeight(t) - (linkedUnloadedBySourceId.get(t.id) ?? 0)),
    0,
  )
  const dispatchedTrucksCount = dispatchedTasks.filter(
    (t) => Math.max(0, taskWeight(t) - (linkedUnloadedBySourceId.get(t.id) ?? 0)) > 0,
  ).length
  const baysUsed  = new Set(tasks.map(t => t.bay_number).filter(Boolean))

  const durs = tasks
    .map(t => Math.round(activeTaskHours(t) * 60))
    .filter(d => d > 0)
  const avgMin = durs.length ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : 0

  // Weekly max as implied target
  const weekMax = weekData.length ? Math.max(...weekData.map(d => d.weightT), 1) : 1
  const targetW = Math.max(weekMax * 1.1, totalW + 1) // 10% above best day
  const dispatchPct = Math.min(100, Math.round((totalW / targetW) * 100))

  // Warehouse throughput: total tonnage ÷ sum of actual active loading hours (excluding Pending & Paused)
  const totalTaskHrs = tasks.reduce((s, t) => s + activeTaskHours(t), 0)
  const throughput = totalTaskHrs > 0 ? totalW / totalTaskHrs : 0

  // Shift breakdown
  const shiftMap = new Map<number, { label: string; tasks: number; weightT: number; ds: number[] }>()
  for (const sh of shiftDefs) shiftMap.set(sh.id, { label: sh.name, tasks: 0, weightT: 0, ds: [] })

  for (const t of tasks) {
    const sid = t.shift_id ?? getShiftId(t.planned_start_time, shiftDefs)
    if (sid == null) continue
    if (!shiftMap.has(sid)) continue
    const entry = shiftMap.get(sid)!
    entry.tasks++
    entry.weightT += taskWeight(t)
    const d = t.planned_start_time && t.planned_end_time ? durMin(t.planned_start_time, t.planned_end_time) : 0
    if (d > 0) entry.ds.push(d)
  }

  const shiftStats: ShiftStat[] = shiftDefs.map((sh, i) => {
    const e = shiftMap.get(sh.id) ?? { label: sh.name, tasks: 0, weightT: 0, ds: [] }
    return { ...e, color: SHIFT_COLORS[i % SHIFT_COLORS.length] }
  })

  // Local-only filter for shift cards — does NOT affect global KPIs
  const visibleShiftStats = selectedShift
    ? shiftStats.filter(s => shiftDefs.find(sd => sd.id === selectedShift)?.name === s.label)
    : shiftStats

  // People stats — weight split evenly per person; hrs = actual active loading hours (excludes paused/pending)
  const loaderMap = new Map<string, { tasks: number; w: number; hrs: number }>()
  const boptMap   = new Map<string, { tasks: number; w: number; hrs: number }>()
  for (const t of tasks) {
    const w       = taskWeight(t)
    const lw      = t.loaders.length > 0 ? w / t.loaders.length : 0
    const bw      = t.bopts.length   > 0 ? w / t.bopts.length   : 0
    const taskHrs = activeTaskHours(t)
    for (const name of t.loaders) {
      const e = loaderMap.get(name) ?? { tasks: 0, w: 0, hrs: 0 }
      e.tasks++; e.w += lw; e.hrs += taskHrs; loaderMap.set(name, e)
    }
    for (const name of t.bopts) {
      const e = boptMap.get(name) ?? { tasks: 0, w: 0, hrs: 0 }
      e.tasks++; e.w += bw; e.hrs += taskHrs; boptMap.set(name, e)
    }
  }
  const allLoaders: PersonStat[] = [...loaderMap.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.w - a.w)
  const allBopts: PersonStat[]   = [...boptMap.entries()].map(([name, v])   => ({ name, ...v })).sort((a, b) => b.w - a.w)

  const supMap = new Map<string, { tasks: number; w: number; hrs: number }>()
  for (const t of tasks) {
    if (!t.supervisor) continue
    const taskHrs = activeTaskHours(t)
    const e = supMap.get(t.supervisor) ?? { tasks: 0, w: 0, hrs: 0 }
    e.tasks++; e.w += taskWeight(t); e.hrs += taskHrs; supMap.set(t.supervisor, e)
  }
  const allSups: PersonStat[] = [...supMap.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.w - a.w)

  // Bay stats
  const bayMap = new Map<string, { tasks: number; w: number; ds: number[]; hrs: number }>()
  for (const t of tasks) {
    const bay = t.bay_number || "?"
    const e = bayMap.get(bay) ?? { tasks: 0, w: 0, ds: [], hrs: 0 }
    e.tasks++; e.w += taskWeight(t)
    const activeHrs = activeTaskHours(t)
    if (activeHrs > 0) { e.ds.push(Math.round(activeHrs * 60)); e.hrs += activeHrs }
    bayMap.set(bay, e)
  }
  const bayStats: BayStat[] = [...bayMap.entries()]
    .map(([bay, v]) => ({ bay, tasks: v.tasks, weightT: v.w, hrs: v.hrs, avgMin: v.ds.length ? Math.round(v.ds.reduce((a, b) => a + b, 0) / v.ds.length) : 0 }))
    .sort((a, b) => a.bay.localeCompare(b.bay, undefined, { numeric: true }))

  // Per-shift supervisor stats (shift-filtered)
  function getShiftSupStats(shiftId: number | null): PersonStat[] {
    const filteredTasks = shiftId
      ? tasks.filter(t => (t.shift_id ?? getShiftId(t.planned_start_time, shiftDefs)) === shiftId)
      : tasks
    const map = new Map<string, { tasks: number; w: number; hrs: number }>()
    for (const t of filteredTasks) {
      if (!t.supervisor) continue
      const taskHrs = activeTaskHours(t)
      const e = map.get(t.supervisor) ?? { tasks: 0, w: 0, hrs: 0 }
      e.tasks++; e.w += taskWeight(t); e.hrs += taskHrs; map.set(t.supervisor, e)
    }
    return [...map.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.w - a.w)
  }

  function openIndividualReport(name: string, type: PerfTab) {
    router.push(`/spectator/individual-report?name=${encodeURIComponent(name)}&type=${type}&date=${date}&perfTab=${type}`)
  }

  // Filtered tasks (Dispatched = invoice-signed loading trucks; Loaded = all loading; Unloaded = unloading activities)
  const loadedCompletedTasks = tasks.filter((t) => !isUnload(t.description))
  const unloadedCompletedTasks = tasks.filter((t) => isUnload(t.description))
  const baseCompletedTasks =
    completedTypeFilter === "dispatched"
      ? dispatchedTasks
      : completedTypeFilter === "loaded"
        ? loadedCompletedTasks
        : unloadedCompletedTasks
  const { shiftFiltered, filtered: filteredTasks, hasQuery } = filterTasks(baseCompletedTasks, selectedShift, shiftDefs, searchQuery)
  const activeShiftName = selectedShift ? shiftDefs.find(s => s.id === selectedShift)?.name : null
  const taskDetailSuffix = searchParams.toString() ? `?${searchParams.toString()}` : ""

  // ── Mobile Views ──────────────────────────────────────────────────────────
  const mobileOverview = (
    <div className="space-y-2.5 pb-6">
      {/* Unified KPI + 7-Day Card */}
      <div className="bg-white border border-gray-100 rounded-2xl shadow-sm overflow-hidden">
        <div className="grid grid-cols-2 divide-x divide-gray-100">
          {/* Total Dispatch */}
          <div className="p-3 border-b border-gray-100">
            <div className="flex items-center gap-1.5 mb-1.5">
              <div className="h-6 w-6 rounded-lg bg-cyan-50 flex items-center justify-center flex-shrink-0">
                <TrendingUp className="h-3 w-3 text-cyan-600" />
              </div>
              <span className="text-[9px] font-semibold text-gray-400 flex-1 truncate">Total Dispatch</span>
              <span className="text-[9px] font-bold text-cyan-600 bg-cyan-50 px-1.5 py-0.5 rounded-full">{dispatchPct}%</span>
            </div>
            <p className="text-[22px] font-black text-gray-900 leading-none">{fmt(totalW)}<span className="text-[11px] text-gray-400 ml-0.5">T</span></p>
            <p className="text-[9px] text-gray-400 mt-0.5">Best day: {fmt(weekMax)} T</p>
            <div className="mt-1.5 h-1 bg-gray-100 rounded-full overflow-hidden">
              <div className="h-1 bg-cyan-500 rounded-full transition-all duration-500" style={{ width: `${dispatchPct}%` }} />
            </div>
          </div>

          {/* Trucks */}
          <div className="p-3 border-b border-gray-100">
            <div className="flex items-center gap-1.5 mb-1.5">
              <div className="h-6 w-6 rounded-lg bg-emerald-50 flex items-center justify-center flex-shrink-0">
                <Truck className="h-3 w-3 text-emerald-600" />
              </div>
              <span className="text-[9px] font-semibold text-gray-400">Trucks</span>
            </div>
            <p className="text-[22px] font-black text-gray-900 leading-none">{tasks.length}</p>
            <p className="text-[9px] text-gray-400 mt-0.5">
              <span className="text-emerald-600 font-semibold">{loadingTasksCount} Loading</span>
              <span className="mx-1">·</span>
              <span className="text-orange-500 font-semibold">{unloadTasksCount} Unloading</span>
            </p>
          </div>

          {/* Avg Tonnage */}
          <div className="p-3">
            <div className="flex items-center gap-1.5 mb-1.5">
              <div className="h-6 w-6 rounded-lg bg-violet-50 flex items-center justify-center flex-shrink-0">
                <TrendingUp className="h-3 w-3 text-violet-600" />
              </div>
              <span className="text-[9px] font-semibold text-gray-400">Avg. Tonnage</span>
            </div>
            <p className="text-[22px] font-black text-gray-900 leading-none">
              {throughput > 0 ? fmt(throughput, 1) : "—"}<span className="text-[11px] text-gray-400 ml-0.5">{throughput > 0 ? "T" : ""}</span>
            </p>
            <p className="text-[9px] text-gray-400 mt-0.5">T/hr avg throughput</p>
          </div>

          {/* Active Bays */}
          <div className="p-3">
            <div className="flex items-center gap-1.5 mb-1.5">
              <div className="h-6 w-6 rounded-lg bg-amber-50 flex items-center justify-center flex-shrink-0">
                <MapPin className="h-3 w-3 text-amber-600" />
              </div>
              <span className="text-[9px] font-semibold text-gray-400">Active Bays</span>
            </div>
            <p className="text-[22px] font-black text-gray-900 leading-none">
              {baysUsed.size}<span className="text-[11px] text-gray-400 ml-0.5">/12</span>
            </p>
            <p className="text-[9px] text-gray-400 mt-0.5">bays in use today</p>
          </div>
        </div>

        {/* 7-Day sparkline fused as card footer */}
        <div className="border-t border-gray-100 px-3 pt-2 pb-2.5">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[9px] font-bold text-gray-400 uppercase tracking-wider">7-Day Trend</span>
            <span className="text-[9px] text-gray-400 cursor-pointer" onClick={() => setDate(todayStr)}>peak {fmt(weekMax, 0)} T</span>
          </div>
          <div className="grid grid-cols-7 gap-1">
            {weekData.map((d, i) => {
              const isSelectedDay = d.date === date
              const pct = weekMax > 0 ? (d.weightT / weekMax) * 100 : 0
              return (
                <div
                  key={d.date}
                  onClick={() => setDate(d.date)}
                  className={`rounded-lg py-1.5 px-0.5 text-center cursor-pointer transition-all ${
                    isSelectedDay ? "bg-gray-900" : "bg-gray-50 hover:bg-gray-100"
                  }`}
                >
                  <p className="text-[7px] font-semibold mb-1 text-gray-400">{d.label}</p>
                  <div className="flex flex-col items-center justify-end h-5 mb-0.5">
                    <div
                      className={`w-2.5 rounded-sm ${isSelectedDay ? "bg-white/70" : DAY_COLORS[i % DAY_COLORS.length]}`}
                      style={{ height: `${Math.max(2, pct * 0.2)}px` }}
                    />
                  </div>
                  <p className={`text-[7px] font-black ${isSelectedDay ? "text-white" : "text-gray-700"}`}>
                    {d.weightT > 0 ? fmt(d.weightT, 0) : "·"}
                  </p>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Shift Filter + Dispatch */}
      <ShiftDispatchCard
        shiftDefs={shiftDefs}
        visibleShiftStats={visibleShiftStats}
        selectedShift={selectedShift}
        onSelectShift={setSelectedShift}
        totalW={totalW}
        loading={loading}
        getShiftSupStats={getShiftSupStats}
        onOpenSupervisorReport={(name) => openIndividualReport(name, "supervisors")}
      />

      {/* Live Bays Feed on Home Overview */}
      <div className="pt-1">
        <div className="flex items-center justify-between mb-2 px-0.5">
          <span className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
            <Radio className="h-3.5 w-3.5 text-emerald-600 animate-pulse" />
            Live Bay Operations
          </span>
        </div>
        <LiveBaysBoard compact />
      </div>
    </div>
  )

  const mobileTasks = (
    <div className="space-y-3 pb-6">
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex bg-gray-100 p-0.5 rounded-xl">
          <button
            type="button"
            onClick={() => setMobileTasksView("live")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
              mobileTasksView === "live"
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-gray-600 hover:text-gray-900"
            }`}
          >
            <Radio className="h-3 w-3" /> Live Bays
          </button>
          <button
            type="button"
            onClick={() => setMobileTasksView("completed")}
            className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
              mobileTasksView === "completed"
                ? "bg-white text-gray-900 shadow-sm"
                : "text-gray-600 hover:text-gray-900"
            }`}
          >
            Completed ({filteredTasks.length})
          </button>
        </div>
      </div>

      {mobileTasksView === "live" ? (
        <LiveBaysBoard />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex bg-gray-100 p-0.5 rounded-lg">
              {(
                [
                  { key: "dispatched", label: `Dispatched (${dispatchedTasks.length})` },
                  { key: "loaded", label: `Loaded (${loadedCompletedTasks.length})` },
                  { key: "unloaded", label: `Unloaded (${unloadedCompletedTasks.length})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setCompletedTypeFilter(opt.key)}
                  className={`px-2 py-1 text-[10px] font-bold rounded-md transition-colors ${
                    completedTypeFilter === opt.key
                      ? opt.key === "unloaded"
                        ? "bg-orange-600 text-white shadow-sm"
                        : opt.key === "loaded"
                          ? "bg-purple-600 text-white shadow-sm"
                          : "bg-emerald-600 text-white shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full font-semibold">
              {filteredTasks.length}{hasQuery ? ` of ${shiftFiltered.length}` : ""}
            </span>
          </div>

      {!filteredTasks.length ? (
        <div className="bg-white rounded-2xl p-10 text-center border border-gray-100">
          <Truck className="h-8 w-8 text-gray-200 mx-auto mb-2" />
          <p className="text-sm text-gray-400">
            {hasQuery ? `No tasks match "${searchQuery}"` : `No completed tasks for this date${selectedShift ? " in the selected shift" : ""}`}
          </p>
          {hasQuery && (
            <button onClick={() => setSearchQuery("")} className="mt-2 text-xs text-teal-600 font-semibold hover:underline">
              Clear search
            </button>
          )}
        </div>
      ) : filteredTasks.map((t) => {
        const rawW     = taskWeight(t)
        const unlW     = !isUnload(t.description) && completedTypeFilter === "dispatched"
          ? (linkedUnloadedBySourceId.get(t.id) ?? 0)
          : 0
        const w        = Math.max(0, rawW - unlW)
        const dur      = t.planned_start_time && t.planned_end_time
          ? durMin(t.planned_start_time, t.planned_end_time) : 0
        const unload   = isUnload(t.description)
        const qtyLabel = taskQtyLabel(t)
        return (
          <Link key={t.id} href={`/simple-task-detail/${t.id}${taskDetailSuffix}`}
            className="block bg-white rounded-2xl shadow-sm overflow-hidden border border-gray-100 active:scale-[0.99] transition-transform"
          >
            <div className="flex items-start gap-3 p-4">
              <div className={`w-1 self-stretch rounded-full flex-shrink-0 ${unload ? "bg-orange-400" : "bg-emerald-500"}`} />
              <div className={`h-11 w-11 rounded-2xl flex items-center justify-center flex-shrink-0 ${unload ? "bg-orange-100" : "bg-emerald-100"}`}>
                <Truck className={`h-5 w-5 ${unload ? "text-orange-600" : "text-emerald-600"}`} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-black text-gray-900 truncate leading-tight">{vehicle(t.description)}</p>
                    <p className="text-[11px] text-gray-400 mt-0.5">
                      {qtyLabel ?? "—"}{w > 0 ? <> · <strong>{fmt(w)} T</strong></> : ""}
                      {unlW > 0 && <span className="text-orange-600 ml-1">(-{fmt(unlW)} T unloaded)</span>}
                    </p>
                  </div>
                  <span className={`text-[9px] font-bold px-2 py-1 rounded-full flex-shrink-0 ${
                    unload
                      ? "bg-orange-50 text-orange-600 border border-orange-200"
                      : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  }`}>✓ {t.created_at ? `Submitted: ${fmtTimeUTC(t.created_at)}` : "Submitted"}</span>
                </div>

                <div className="grid grid-cols-3 gap-1 mt-2.5 pt-2.5 border-t border-gray-50">
                  <div>
                    <p className="text-[9px] text-gray-400">Start</p>
                    <p className="text-[11px] font-bold text-gray-700">{t.planned_start_time ? fmtTime(t.planned_start_time) : "—"}</p>
                  </div>
                  <div>
                    <p className="text-[9px] text-gray-400">End</p>
                    <p className="text-[11px] font-bold text-gray-700">{t.planned_end_time ? fmtTime(t.planned_end_time) : "—"}</p>
                  </div>
                  <div>
                    <p className="text-[9px] text-gray-400">Duration</p>
                    <p className="text-[11px] font-bold text-gray-700">{fmtDur(dur)}</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 px-4 pb-3 pt-0 flex-wrap">
              {t.bay_number && (
                <span className="flex items-center gap-1 text-[10px] text-gray-500">
                  <MapPin className="h-2.5 w-2.5 text-blue-400" />
                  Bay {t.bay_number}
                </span>
              )}
              {t.supervisor && (
                <span className="flex items-center gap-1 text-[10px] text-gray-500">
                  <User className="h-2.5 w-2.5 text-violet-400" />
                  {t.supervisor}
                </span>
              )}
              {t.loaders.length > 0 && (
                <span className="flex items-center gap-1 text-[10px] text-gray-500">
                  <Users className="h-2.5 w-2.5 text-emerald-400" />
                  {t.loaders.join(", ")}
                </span>
              )}
              {(() => {
                const delays = Array.from(new Set(t.productLogs.map((p) => p.delay_reason).filter(Boolean)))
                if (delays.length === 0) return null
                return (
                  <span className="text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                    Delay: {delays.join(" · ")}
                  </span>
                )
              })()}
            </div>
          </Link>
        )
      })}
        </>
      )}
    </div>
  )

  // ── Desktop View (xl+, full-page TV modes + overview workspace) ──
  const yesterdayBucket = weekData.length >= 2 ? weekData[weekData.length - 2] : undefined

  const desktopView = (
    <div className={`hidden xl:flex xl:flex-col h-full min-h-0 ${desktopMode === "intelligence" ? "gap-2 p-2.5 overflow-hidden" : "gap-3 p-3.5"}`}>
      {desktopMode === "intelligence" ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <SpectatorManagementIntelligence date={date} onDateChange={setDate} />
        </div>
      ) : loading ? (
        <div className="flex flex-col h-full gap-3 min-h-0">
          <div className="grid grid-cols-12 gap-3 flex-shrink-0">
            <div className="col-span-7 grid grid-cols-4 gap-2.5">
              <Skel h="h-[96px]" /><Skel h="h-[96px]" /><Skel h="h-[96px]" /><Skel h="h-[96px]" />
            </div>
            <div className="col-span-5"><Skel h="h-[96px]" /></div>
          </div>
          <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
            <div className="col-span-7"><Skel h="h-full" /></div>
            <div className="col-span-5 flex flex-col gap-3">
              <Skel h="h-[42%]" />
              <Skel h="h-[58%]" />
            </div>
          </div>
        </div>
      ) : desktopMode === "live" ? (
        <SpectatorLiveOperationsView
          completedTrucksCount={dispatchedTrucksCount}
          dispatchedTonnage={dispatchedW}
          loadedTonnage={totalW}
          yesterdayTrucksCount={yesterdayBucket?.trips}
          yesterdayTonnage={yesterdayBucket?.weightT}
          completedThroughput={throughput}
          completedActiveHours={totalTaskHrs}
        />
      ) : desktopMode === "performance" ? (
        <SpectatorPerformanceBoardView
          tasks={tasks}
          allSups={allSups}
          allLoaders={allLoaders}
          allBopts={allBopts}
          bayStats={bayStats}
          headcounts={headcounts}
          onOpenReport={openIndividualReport}
        />
      ) : (
        <>
          {/* ── Top Row: 4 Compact KPI Cards + 7-Day Trend ── */}
          <div className="grid grid-cols-12 gap-3 flex-shrink-0">
            {/* 4 KPI cards */}
            <div className="col-span-7 grid grid-cols-4 gap-2.5">
              {/* Total Dispatch */}
              <div className="bg-white border border-gray-100 rounded-2xl px-3.5 py-2.5 shadow-sm flex flex-col justify-between">
                <div className="flex items-center gap-1.5">
                  <div className="h-6 w-6 rounded-lg bg-cyan-50 flex items-center justify-center flex-shrink-0">
                    <TrendingUp className="h-3.5 w-3.5 text-cyan-600" />
                  </div>
                  <span className="text-[10px] font-semibold text-gray-500 flex-1 truncate">Total Dispatch</span>
                  <span className="text-[10px] font-bold text-cyan-600 bg-cyan-50 px-1.5 py-0.5 rounded-full">{dispatchPct}%</span>
                </div>
                <div className="mt-1">
                  <p className="text-xl font-black text-gray-900 leading-tight">
                    {fmt(totalW)}<span className="text-xs font-bold text-gray-400 ml-0.5">T</span>
                  </p>
                  <div className="mt-1 h-1 bg-gray-100 rounded-full overflow-hidden">
                    <div className="h-1 bg-cyan-500 rounded-full transition-all duration-500" style={{ width: `${dispatchPct}%` }} />
                  </div>
                </div>
                <p className="text-[10px] text-gray-400 mt-1 truncate" title={`Loading: ${fmt(loadingW)} T · Unloading: ${fmt(unloadW)} T`}>
                  Best: {fmt(weekMax)} T
                </p>
              </div>

              {/* Trucks */}
              <div className="bg-white border border-gray-100 rounded-2xl px-3.5 py-2.5 shadow-sm flex flex-col justify-between">
                <div className="flex items-center gap-1.5">
                  <div className="h-6 w-6 rounded-lg bg-emerald-50 flex items-center justify-center flex-shrink-0">
                    <Truck className="h-3.5 w-3.5 text-emerald-600" />
                  </div>
                  <span className="text-[10px] font-semibold text-gray-500 truncate">Trucks</span>
                </div>
                <p className="text-xl font-black text-gray-900 leading-tight mt-1">{tasks.length}</p>
                <p className="text-[10px] text-gray-400 mt-1 truncate">
                  <span className="text-emerald-600 font-semibold">{loadingTasksCount} Load</span>
                  <span className="mx-1">·</span>
                  <span className="text-orange-500 font-semibold">{unloadTasksCount} Unload</span>
                </p>
              </div>

              {/* Avg Tonnage / Throughput + Avg Dur */}
              <div className="bg-white border border-gray-100 rounded-2xl px-3.5 py-2.5 shadow-sm flex flex-col justify-between">
                <div className="flex items-center gap-1.5">
                  <div className="h-6 w-6 rounded-lg bg-violet-50 flex items-center justify-center flex-shrink-0">
                    <TrendingUp className="h-3.5 w-3.5 text-violet-600" />
                  </div>
                  <span className="text-[10px] font-semibold text-gray-500 truncate">Avg. Tonnage</span>
                </div>
                <p className="text-xl font-black text-gray-900 leading-tight mt-1">
                  {throughput > 0 ? fmt(throughput, 1) : "—"}
                  {throughput > 0 && <span className="text-xs font-bold text-gray-400 ml-0.5">T/hr</span>}
                </p>
                <p className="text-[10px] text-gray-400 mt-1 truncate">
                  Avg dur: <span className="font-semibold text-gray-600">{fmtDur(avgMin)}</span>
                </p>
              </div>

              {/* Active Bays */}
              <div
                onClick={openBaysPerformance}
                role="button"
                tabIndex={0}
                onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openBaysPerformance() } }}
                title="View Bay performance"
                className="bg-white border border-gray-100 rounded-2xl px-3.5 py-2.5 shadow-sm flex flex-col justify-between cursor-pointer hover:border-amber-200 transition-colors"
              >
                <div className="flex items-center gap-1.5">
                  <div className="h-6 w-6 rounded-lg bg-amber-50 flex items-center justify-center flex-shrink-0">
                    <MapPin className="h-3.5 w-3.5 text-amber-600" />
                  </div>
                  <span className="text-[10px] font-semibold text-gray-500 truncate">Active Bays</span>
                </div>
                <p className="text-xl font-black text-gray-900 leading-tight mt-1">
                  {baysUsed.size}<span className="text-xs font-bold text-gray-400 ml-0.5">/12</span>
                </p>
                <p className="text-[10px] text-gray-400 mt-1 truncate">
                  bays in use · <span className="text-amber-600 font-semibold">view ›</span>
                </p>
              </div>
            </div>

            {/* 7-Day Trend + Daily Load/Unload Summary */}
            <div className="col-span-5 bg-white border border-gray-100 rounded-2xl px-3.5 py-2 shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">7-Day Trend</span>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="text-gray-400">
                    Load <strong className="text-emerald-600">{fmt(loadingW, 1)}T</strong> · Unload <strong className="text-orange-500">{fmt(unloadW, 1)}T</strong>
                  </span>
                  <button
                    onClick={() => setDate(todayStr)}
                    className="text-[10px] text-gray-400 hover:text-gray-700 font-medium transition-colors"
                    title="Jump to today"
                  >
                    peak {fmt(weekMax, 0)} T
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-7 gap-1 mt-1">
                {weekData.map((d, i) => {
                  const isSelectedDay = d.date === date
                  const pct = weekMax > 0 ? (d.weightT / weekMax) * 100 : 0
                  return (
                    <button
                      key={d.date}
                      type="button"
                      onClick={() => setDate(d.date)}
                      title={`${fmtDateFull(d.date)}: ${fmt(d.weightT)} T (${d.trips} trips)`}
                      className={`rounded-xl py-1 px-0.5 text-center transition-all ${
                        isSelectedDay ? "bg-gray-900 shadow-sm" : "bg-gray-50 hover:bg-gray-100"
                      }`}
                    >
                      <p className={`text-[8px] font-semibold leading-none ${isSelectedDay ? "text-gray-300" : "text-gray-400"}`}>{d.label}</p>
                      <div className="flex flex-col items-center justify-end h-4 my-0.5">
                        <div
                          className={`w-2.5 rounded-sm ${isSelectedDay ? "bg-white/80" : DAY_COLORS[i % DAY_COLORS.length]}`}
                          style={{ height: `${Math.max(2, pct * 0.16)}px` }}
                        />
                      </div>
                      <p className={`text-[9px] font-black leading-none ${isSelectedDay ? "text-white" : "text-gray-700"}`}>
                        {d.weightT > 0 ? fmt(d.weightT, 0) : "·"}
                      </p>
                      <p className={`text-[7px] leading-none mt-0.5 ${isSelectedDay ? "text-gray-400" : "text-gray-400"}`}>
                        {d.trips}t
                      </p>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {/* ── Main Workspace Row: Tasks Table (Left) + Shift & Performance (Right) ── */}
          <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">

            {/* Left: Live Bays / Completed Tasks Toggle */}
            <div className="col-span-7 flex flex-col min-h-0 bg-white border border-gray-100 rounded-2xl shadow-sm overflow-hidden">
              <div className="px-4 py-2.5 border-b border-gray-100 flex items-center gap-2.5 flex-shrink-0">
                <div className="inline-flex bg-gray-100 p-0.5 rounded-xl flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => setDesktopLeftView("live")}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold rounded-lg transition-all ${
                      desktopLeftView === "live"
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-gray-600 hover:text-gray-900"
                    }`}
                  >
                    <Radio className="h-3 w-3" /> Live Bays
                  </button>
                  <button
                    type="button"
                    onClick={() => setDesktopLeftView("completed")}
                    className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition-all ${
                      desktopLeftView === "completed"
                        ? "bg-white text-gray-900 shadow-sm"
                        : "text-gray-600 hover:text-gray-900"
                    }`}
                  >
                    Completed ({filteredTasks.length}{hasQuery ? `/${shiftFiltered.length}` : ""})
                  </button>
                </div>
                {activeShiftName && desktopLeftView === "completed" && (
                  <button
                    onClick={() => setSelectedShift(null)}
                    className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors flex-shrink-0"
                    title="Clear shift filter"
                  >
                    {activeShiftName}
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}

                {desktopLeftView === "completed" && (
                  <div className="inline-flex bg-gray-100 p-0.5 rounded-xl flex-shrink-0">
                    {(
                      [
                        { key: "dispatched", label: `Dispatched (${dispatchedTasks.length})` },
                        { key: "loaded", label: `Loaded (${loadedCompletedTasks.length})` },
                        { key: "unloaded", label: `Unloaded (${unloadedCompletedTasks.length})` },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setCompletedTypeFilter(opt.key)}
                        className={`px-2 py-1 text-[10px] font-bold rounded-lg transition-all ${
                          completedTypeFilter === opt.key
                            ? opt.key === "unloaded"
                              ? "bg-orange-600 text-white shadow-sm"
                              : opt.key === "loaded"
                                ? "bg-purple-600 text-white shadow-sm"
                                : "bg-emerald-600 text-white shadow-sm"
                            : "text-gray-600 hover:text-gray-900"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}

                {desktopLeftView === "completed" && (
                  <div className="flex-1 relative flex items-center max-w-xs ml-auto">
                    <Search className="absolute left-2.5 h-3.5 w-3.5 text-gray-400 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      placeholder="Search vehicle, supervisor, loader, bay…"
                      className="w-full pl-8 pr-7 py-1 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-400/40 focus:border-teal-400 transition-all placeholder:text-gray-400"
                    />
                    {searchQuery && (
                      <button
                        onClick={() => setSearchQuery("")}
                        className="absolute right-2 h-4 w-4 rounded-full bg-gray-300 flex items-center justify-center hover:bg-gray-400 transition-colors"
                        aria-label="Clear search"
                      >
                        <X className="h-2.5 w-2.5 text-white" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {desktopLeftView === "live" ? (
                <div className="flex-1 min-h-0 overflow-y-auto p-3.5 bg-gray-50/40">
                  <LiveBaysBoard compact defaultShowAllBays />
                </div>
              ) : !filteredTasks.length ? (
                <div className="flex-1 flex flex-col items-center justify-center py-12 text-center text-xs text-gray-400">
                  <Truck className="h-8 w-8 text-gray-200 mb-2" />
                  <p>{hasQuery ? `No tasks match "${searchQuery}"` : `No completed tasks for this date${selectedShift ? " in the selected shift" : ""}`}</p>
                  {hasQuery && (
                    <button onClick={() => setSearchQuery("")} className="mt-2 text-teal-600 font-semibold hover:underline">
                      Clear search
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex-1 min-h-0 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 z-10 bg-gray-50 border-b border-gray-100">
                      <tr className="text-[10px] text-gray-400 font-semibold uppercase tracking-wide">
                        <th className="text-left px-3 py-2">#</th>
                        <th className="text-left px-2.5 py-2">Vehicle</th>
                        <th className="text-left px-2 py-2">Type</th>
                        <th className="text-left px-2 py-2">Bay</th>
                        <th className="text-left px-2 py-2">Supervisor</th>
                        <th className="text-center px-2 py-2">Loaders</th>
                        <th className="text-center px-2 py-2">BOPT</th>
                        <th className="text-left px-2 py-2 hidden 2xl:table-cell">Time</th>
                        <th className="text-right px-2.5 py-2">Weight (T)</th>
                        <th className="text-right px-3 py-2">Dur</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {filteredTasks.map((t, i) => {
                        const rawW     = taskWeight(t)
                        const unlW     = !isUnload(t.description) && completedTypeFilter === "dispatched"
                          ? (linkedUnloadedBySourceId.get(t.id) ?? 0)
                          : 0
                        const w        = Math.max(0, rawW - unlW)
                        const d        = t.planned_start_time && t.planned_end_time ? durMin(t.planned_start_time, t.planned_end_time) : 0
                        const unload   = isUnload(t.description)
                        const qtyLabel = taskQtyLabel(t)
                        const detailHref = `/simple-task-detail/${t.id}${taskDetailSuffix}`
                        return (
                          <tr
                            key={t.id}
                            onClick={() => router.push(detailHref)}
                            onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); router.push(detailHref) } }}
                            role="button"
                            tabIndex={0}
                            aria-label={`Open task ${vehicle(t.description)}`}
                            className="hover:bg-teal-50/40 cursor-pointer transition-colors group"
                          >
                            <td className="px-3 py-2 text-gray-300 font-medium">{i + 1}</td>
                            <td className="px-2.5 py-2">
                              <p className="font-bold text-gray-900 group-hover:text-teal-700 leading-tight">{vehicle(t.description)}</p>
                              {qtyLabel && <p className="text-[9px] text-gray-400 leading-tight">{qtyLabel}</p>}
                              {(() => {
                                const delays = Array.from(new Set(t.productLogs.map((p) => p.delay_reason).filter(Boolean)))
                                if (delays.length === 0) return null
                                return (
                                  <p className="text-[9px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 mt-0.5 inline-block">
                                    Delay: {delays.join(" · ")}
                                  </p>
                                )
                              })()}
                            </td>
                            <td className="px-2 py-2">
                              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${unload ? "bg-orange-100 text-orange-600" : "bg-blue-100 text-blue-600"}`}>
                                {unload ? "UNLOAD" : "LOAD"}
                              </span>
                            </td>
                            <td className="px-2 py-2 text-gray-600 whitespace-nowrap">{t.bay_number ? `Bay ${t.bay_number}` : "—"}</td>
                            <td className="px-2 py-2 text-gray-700 max-w-[110px] truncate" title={t.supervisor}>{t.supervisor || "—"}</td>
                            <td className="px-2 py-2 text-center text-gray-600" title={t.loaders.join(", ") || "None"}>{t.loaders.length || "—"}</td>
                            <td className="px-2 py-2 text-center text-gray-600" title={t.bopts.join(", ") || "None"}>{t.bopts.length || "—"}</td>
                            <td className="px-2 py-2 text-[10px] text-gray-500 whitespace-nowrap hidden 2xl:table-cell" title={t.created_at ? `Submitted: ${fmtTimeUTC(t.created_at)}` : undefined}>
                              {t.planned_start_time ? fmtTime(t.planned_start_time) : "—"}
                              {t.planned_end_time ? ` – ${fmtTime(t.planned_end_time)}` : ""}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono font-bold text-gray-900">
                              <span>{w > 0 ? fmt(w) : "—"}</span>
                              {unlW > 0 && (
                                <span className="block text-[9px] font-medium text-orange-600">
                                  -{fmt(unlW)} T unl
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right text-gray-500 whitespace-nowrap">
                              <span>{d > 0 ? fmtDur(d) : "—"}</span>
                              <span className="text-gray-300 group-hover:text-teal-500 ml-1">›</span>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Right: Shift-wise Dispatch (Top) + Tabbed Performance (Bottom) */}
            <div className="col-span-5 flex flex-col gap-3 min-h-0">
              <div className="flex-shrink-0 max-h-[45%] flex flex-col min-h-0">
                <ShiftDispatchCard
                  shiftDefs={shiftDefs}
                  visibleShiftStats={visibleShiftStats}
                  selectedShift={selectedShift}
                  onSelectShift={setSelectedShift}
                  totalW={totalW}
                  loading={loading}
                  getShiftSupStats={getShiftSupStats}
                  onOpenSupervisorReport={(name) => openIndividualReport(name, "supervisors")}
                  compact
                />
              </div>

              {tab === "reports" ? (
                <ReportsSection
                  date={date}
                  totalTasks={tasks.length}
                  loadingTasksCount={loadingTasksCount}
                  unloadTasksCount={unloadTasksCount}
                  totalW={totalW}
                  loadingW={loadingW}
                  unloadW={unloadW}
                  avgMin={avgMin}
                  activeBaysCount={baysUsed.size}
                  throughput={throughput}
                  weekData={weekData}
                  onSelectDate={setDate}
                  compact
                  onSwitchToPerformance={() => pushParam("tab", "performance")}
                />
              ) : (
                <PerformanceSection
                  perfTab={perfTab}
                  onSelectPerfTab={setPerfTab}
                  allLoaders={allLoaders}
                  allSups={allSups}
                  allBopts={allBopts}
                  bayStats={bayStats}
                  headcounts={headcounts}
                  onOpenReport={openIndividualReport}
                  compact
                  onSwitchToReports={() => pushParam("tab", "reports")}
                />
              )}
            </div>

          </div>
        </>
      )}
    </div>
  )

  // ── Final Render ──────────────────────────────────────────────────────────
  return (
    <div className="flex min-h-screen xl:h-screen xl:overflow-hidden bg-[#f5f5f7]">
      {!tvFullscreen && <Sidebar />}

      <div className="flex-1 min-w-0 flex flex-col xl:h-full xl:overflow-hidden">
        {/* ── Header — ≡  Shraddha Enterprises  [TV Tabs] [date 📅] [⟳] [⛶] ── */}
        <div className="bg-white border-b border-gray-100 sticky top-0 z-20 shadow-sm flex-shrink-0">
          <div className="px-4 py-2.5 flex items-center gap-3 min-w-0">

            {/* Hamburger placeholder (sidebar toggle area) */}
            {!tvFullscreen && <div className="pl-8 md:pl-0 flex-shrink-0" />}

            {/* Company name */}
            <p className="text-base font-bold text-gray-900 truncate tracking-tight">
              Shraddha Enterprises
            </p>

            {/* Desktop Full-Page View Switcher */}
            <div className="hidden xl:inline-flex items-center bg-gray-100 p-1 rounded-xl mx-auto">
              <button
                type="button"
                onClick={() => setDesktopMode("live")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  desktopMode === "live"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                <Radio className="h-3.5 w-3.5" />
                Live Operations
              </button>
              <button
                type="button"
                onClick={() => setDesktopMode("intelligence")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  desktopMode === "intelligence"
                    ? "bg-purple-600 text-white shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Management Intelligence
              </button>
              <button
                type="button"
                onClick={() => setDesktopMode("performance")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  desktopMode === "performance"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                <TrendingUp className="h-3.5 w-3.5" />
                Operations Performance
              </button>
              <button
                type="button"
                onClick={() => setDesktopMode("overview")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  desktopMode === "overview"
                    ? "bg-white text-gray-900 shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                Overview &amp; Tasks
              </button>
            </div>

            <div className="flex-1 xl:hidden" />

            {/* Quick jump back to today when viewing another date */}
            {date !== todayStr && (
              <button
                onClick={() => setDate(todayStr)}
                className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-xl text-[11px] font-semibold bg-gray-100 text-gray-700 hover:bg-gray-200 transition-colors flex-shrink-0"
              >
                Today
              </button>
            )}

            {/* Date picker */}
            <div className="flex items-center gap-1.5 border border-gray-200 rounded-xl px-2.5 py-1.5 bg-gray-50 flex-shrink-0">
              <input
                type="date" value={date}
                onChange={e => setDate(e.target.value)}
                className="text-xs text-gray-700 bg-transparent focus:outline-none w-[104px]"
              />
            </div>

            {/* Refresh */}
            <button onClick={fetchAll}
              className="h-8 w-8 rounded-xl border border-gray-200 flex items-center justify-center text-gray-500 hover:bg-gray-50 transition-colors flex-shrink-0"
              aria-label="Refresh"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>

            {/* Full-Screen / Hide Sidebar TV Toggle */}
            <button
              type="button"
              onClick={() => setTvFullscreen((v) => !v)}
              className="hidden xl:flex h-8 px-2.5 rounded-xl border border-gray-200 items-center gap-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-50 transition-colors flex-shrink-0"
              title={tvFullscreen ? "Show Sidebar" : "Full-Screen TV View"}
            >
              {tvFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              {tvFullscreen ? "Exit Full" : "Full View"}
            </button>
          </div>

          {/* ── Search bar — only shown on mobile Tasks tab ── */}
          {tab === "tasks" && (
            <div className="xl:hidden px-4 pb-3">
              <div className="relative flex items-center">
                <Search className="absolute left-3 h-3.5 w-3.5 text-gray-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search by vehicle no., supervisor, loader, bay…"
                  className="w-full pl-9 pr-8 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-400/40 focus:border-teal-400 transition-all placeholder:text-gray-400"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2.5 h-4 w-4 rounded-full bg-gray-300 flex items-center justify-center hover:bg-gray-400 transition-colors"
                  >
                    <X className="h-2.5 w-2.5 text-white" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ── Body ── */}
        <div className="flex-1 min-h-0 overflow-y-auto xl:overflow-hidden">

          {/* Mobile content */}
          <div className="xl:hidden px-3 pt-3 pb-24">
            {(tab === "overview" || tab === "intelligence") && (
              <div className="flex items-center gap-1 bg-white border border-gray-200 p-1 rounded-xl mb-3 shadow-xs">
                <button
                  type="button"
                  onClick={() => setTab("overview")}
                  className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all ${
                    tab === "overview"
                      ? "bg-gray-900 text-white shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  Overview
                </button>
                <button
                  type="button"
                  onClick={() => setTab("intelligence")}
                  className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all inline-flex items-center justify-center gap-1.5 ${
                    tab === "intelligence"
                      ? "bg-purple-600 text-white shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  <BarChart3 className="h-3.5 w-3.5" />
                  Management Intelligence
                </button>
              </div>
            )}
            {tab === "intelligence" ? (
              <SpectatorManagementIntelligence date={date} onDateChange={setDate} />
            ) : loading ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3"><Skel h="h-28" /><Skel h="h-28" /><Skel h="h-28" /><Skel h="h-28" /></div>
                <Skel h="h-40" /><Skel h="h-32" />
              </div>
            ) : (
              <>
                {tab === "overview"    && mobileOverview}
                {tab === "tasks"       && mobileTasks}
                {tab === "performance" && (
                  <PerformanceSection
                    perfTab={perfTab}
                    onSelectPerfTab={setPerfTab}
                    allLoaders={allLoaders}
                    allSups={allSups}
                    allBopts={allBopts}
                    bayStats={bayStats}
                    headcounts={headcounts}
                    onOpenReport={openIndividualReport}
                  />
                )}
                {tab === "reports"     && (
                  <ReportsSection
                    date={date}
                    totalTasks={tasks.length}
                    loadingTasksCount={loadingTasksCount}
                    unloadTasksCount={unloadTasksCount}
                    totalW={totalW}
                    loadingW={loadingW}
                    unloadW={unloadW}
                    avgMin={avgMin}
                    activeBaysCount={baysUsed.size}
                    throughput={throughput}
                    weekData={weekData}
                    onSelectDate={setDate}
                  />
                )}
              </>
            )}
          </div>

          {/* Desktop content */}
          {desktopView}
        </div>

        {/* ── Bottom nav (mobile only) ── */}
        <div className="xl:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 z-30 shadow-[0_-1px_8px_rgba(0,0,0,0.06)]">
          <div className="flex items-end h-16">
            {/* Home */}
            <button onClick={() => setTab("overview")}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-semibold transition-colors ${
                tab === "overview" ? "text-teal-600" : "text-gray-400"
              }`}>
              <LayoutDashboard className={`h-5 w-5 transition-transform ${tab === "overview" ? "scale-110" : ""}`} />
              Home
              {tab === "overview" && <div className="h-0.5 w-5 bg-teal-500 rounded-full mt-0.5" />}
            </button>

            {/* Tasks */}
            <button onClick={() => setTab("tasks")}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-semibold transition-colors ${
                tab === "tasks" ? "text-teal-600" : "text-gray-400"
              }`}>
              <ClipboardList className={`h-5 w-5 transition-transform ${tab === "tasks" ? "scale-110" : ""}`} />
              Tasks
              {tab === "tasks" && <div className="h-0.5 w-5 bg-teal-500 rounded-full mt-0.5" />}
            </button>

            {/* Centre — DockFlow product icon */}
            <div className="flex-1 flex flex-col items-center justify-end pb-2 relative">
              <div className="absolute -top-6 w-14 h-14 rounded-full bg-white shadow-[0_4px_20px_rgba(0,0,0,0.18)] border-2 border-gray-100 flex items-center justify-center">
                <Image src="/icon.png" alt="DockFlow" width={34} height={34} className="object-contain" />
              </div>
              <div className="h-6 w-6 opacity-0" />
            </div>

            {/* Performance */}
            <button onClick={() => setTab("performance")}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-semibold transition-colors ${
                tab === "performance" ? "text-teal-600" : "text-gray-400"
              }`}>
              <TrendingUp className={`h-5 w-5 transition-transform ${tab === "performance" ? "scale-110" : ""}`} />
              Performance
              {tab === "performance" && <div className="h-0.5 w-5 bg-teal-500 rounded-full mt-0.5" />}
            </button>

            {/* Reports */}
            <button onClick={() => setTab("reports")}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-semibold transition-colors ${
                tab === "reports" ? "text-teal-600" : "text-gray-400"
              }`}>
              <FileText className={`h-5 w-5 transition-transform ${tab === "reports" ? "scale-110" : ""}`} />
              Reports
              {tab === "reports" && <div className="h-0.5 w-5 bg-teal-500 rounded-full mt-0.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

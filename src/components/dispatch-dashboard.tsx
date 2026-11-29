"use client"

import { useState, useEffect, useCallback } from "react"
import Link from "next/link"
import Image from "next/image"
import { useRouter, useSearchParams } from "next/navigation"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import {
  Truck, Clock, MapPin, Users, HardHat, User,
  RefreshCw, TrendingUp, LayoutDashboard, ClipboardList,
  BarChart3, FileText, Package, ChevronRight, Activity, Search, X
} from "lucide-react"
import Sidebar from "@/components/sidebar"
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
  shift_id: number | null
}

interface DayBucket { date: string; label: string; weightT: number; trips: number }
interface ShiftDef   { id: number; name: string; start_time: string; end_time: string }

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
function dayLabel(d: string) {
  const date = new Date(d + "T00:00")
  const today = new Date()
  today.setHours(0,0,0,0)
  const diff = Math.round((today.getTime() - date.getTime()) / 86400000)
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

// Determine shift for a task given shift definitions
function getShiftId(iso: string, shiftDefs: ShiftDef[]): number | null {
  if (!iso || !shiftDefs.length) return null
  const s = iso.includes("+") || iso.endsWith("Z") ? iso : iso + "+05:30"
  const taskHM = new Date(s).toLocaleTimeString("en-IN", { hour:"2-digit", minute:"2-digit", hour12:false, timeZone:"Asia/Kolkata" })
  const [th, tm] = taskHM.split(":").map(Number)
  const taskMins = th * 60 + tm

  for (const sh of shiftDefs) {
    const [sh_h, sh_m] = sh.start_time.substring(0,5).split(":").map(Number)
    const [eh, em]     = sh.end_time.substring(0,5).split(":").map(Number)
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

// Last N days as YYYY-MM-DD strings (IST)
function lastNDays(n: number): string[] {
  const days: string[] = []
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    days.push(d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }))
  }
  return days
}

// ─── Progress Bar ─────────────────────────────────────────────────────────────
function PBar({ pct, color = "bg-emerald-500", h = "h-2" }: { pct: number; color?: string; h?: string }) {
  return (
    <div className={`w-full ${h} bg-gray-100 rounded-full overflow-hidden`}>
      <div className={`${h} ${color} rounded-full transition-all duration-500`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
    </div>
  )
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────
function Skel({ h = "h-24", r = "rounded-2xl" }: { h?: string; r?: string }) {
  return <div className={`${h} ${r} bg-gray-100 animate-pulse`} />
}

// ─── Bottom Nav ───────────────────────────────────────────────────────────────
const BOTTOM_TABS = [
  { id: "overview",     label: "Home",        icon: LayoutDashboard },
  { id: "tasks",        label: "Tasks",        icon: ClipboardList },
  { id: "performance",  label: "Performance",  icon: TrendingUp },
  { id: "reports",      label: "Reports",      icon: FileText },
] as const
type Tab = typeof BOTTOM_TABS[number]["id"]

const SHIFT_COLORS = [
  { bg: "bg-blue-50",   border: "border-blue-200",   icon: "text-blue-600",   bar: "bg-blue-500",   label: "text-blue-700"  },
  { bg: "bg-violet-50", border: "border-violet-200",  icon: "text-violet-600", bar: "bg-violet-500", label: "text-violet-700" },
  { bg: "bg-amber-50",  border: "border-amber-200",   icon: "text-amber-600",  bar: "bg-amber-500",  label: "text-amber-700"  },
]

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function DispatchDashboard() {
  const supabase = createClientComponentClient()
  const router = useRouter()
  const searchParams = useSearchParams()
  // Use operational date so midnight–4 AM IST maps to previous day
  const todayStr = getCurrentOperationalDate()

  // ── URL-synced state (preserves state across back navigation) ──────────────
  const date = searchParams.get("date") ?? todayStr
  const tab  = (searchParams.get("tab") as Tab | null) ?? "overview"
  const selectedShift = searchParams.get("shift") ? Number(searchParams.get("shift")) : null

  function pushParam(key: string, value: string | null) {
    const p = new URLSearchParams(searchParams.toString())
    if (value === null || value === "") p.delete(key)
    else p.set(key, value)
    router.replace(`/spectator?${p.toString()}`, { scroll: false })
  }

  function setDate(d: string) { pushParam("date", d) }
  function setTab(t: Tab)     { setSearchQuery(""); pushParam("tab", t) }
  function setSelectedShift(s: number | null) { pushParam("shift", s === null ? null : String(s)) }

  const [tasks, setTasks]     = useState<TaskRow[]>([])
  const [shiftDefs, setShiftDefs] = useState<ShiftDef[]>([])
  const [weekData, setWeekData]   = useState<DayBucket[]>([])
  const [loading, setLoading] = useState(true)
  const [headcounts, setHeadcounts] = useState({ loaders: 0, supervisors: 0, bopts: 0 })
  const [searchQuery, setSearchQuery] = useState("")

  // ── Fetch helpers ─────────────────────────────────────────────────────────
  const mapTask = (t: any): TaskRow => {
    const sub     = t.loading_task_submissions?.[0]
    const sup     = Array.isArray(t.users) ? t.users[0] : t.users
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
      shift_id: t.shift_id ?? null,
    }
  }

  const TASK_SELECT = `
    id, description, bay_number, loading_date, planned_start_time, planned_end_time,
    shift_id, created_at,
    users:supervisor_id ( name ),
    loading_task_submissions!inner ( submit_time, remark,
      loading_task_submission_products ( quantity, product:product_id ( name, product_code, unit_weight, unit ) )
    ),
    loading_task_assignments ( loaders:loader_id ( name ) ),
    loading_task_bopt_assignments ( bopts:bopt_id ( name ) )
  `

  const fetchAll = useCallback(async () => {
    setLoading(true)
    const sevenDaysAgo = lastNDays(7)[0]

    const tasksQ = supabase.from("loading_tasks").select(TASK_SELECT)
      .eq("loading_date", date).order("id", { ascending: false })

    const [tasksRes, shiftRes, weekRes, loadersCount, boptsCount, supCount] = await Promise.all([
      tasksQ,
      supabase.from("shifts").select("id, name, start_time, end_time").order("start_time"),
      supabase.from("loading_tasks").select(`
        loading_date,
        loading_task_submissions!inner ( loading_task_submission_products ( quantity, product:product_id ( unit_weight ) ) )
      `).gte("loading_date", sevenDaysAgo).lte("loading_date", todayStr),
      supabase.from("loaders").select("id", { count: "exact", head: true }),
      supabase.from("bopts").select("id",   { count: "exact", head: true }),
      supabase.from("users").select("id",   { count: "exact", head: true })
        .eq("role", "loading_supervisor"),
    ])

    if (!tasksRes.error && tasksRes.data) setTasks(tasksRes.data.map(mapTask))
    if (!shiftRes.error && shiftRes.data)  setShiftDefs(shiftRes.data)
    setHeadcounts({
      loaders:     loadersCount.count ?? 0,
      supervisors: supCount.count     ?? 0,
      bopts:       boptsCount.count   ?? 0,
    })

    // Build 7-day buckets
    if (!weekRes.error && weekRes.data) {
      const bucketMap = new Map<string, DayBucket>()
      for (const d of lastNDays(7)) bucketMap.set(d, { date: d, label: dayLabel(d), weightT: 0, trips: 0 })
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
      setWeekData(lastNDays(7).map(d => bucketMap.get(d)!))
    }

    setLoading(false)
  }, [date, supabase])

  useEffect(() => { fetchAll() }, [fetchAll])

  // ── Computed ──────────────────────────────────────────────────────────────
  const totalW    = tasks.reduce((s, t) => s + taskWeight(t), 0)
  const loadingW  = tasks.filter(t => !isUnload(t.description)).reduce((s, t) => s + taskWeight(t), 0)
  const unloadW   = tasks.filter(t =>  isUnload(t.description)).reduce((s, t) => s + taskWeight(t), 0)
  const baysUsed  = new Set(tasks.map(t => t.bay_number).filter(Boolean))

  const durs = tasks
    .filter(t => t.planned_start_time && t.planned_end_time)
    .map(t => durMin(t.planned_start_time, t.planned_end_time)).filter(d => d > 0)
  const avgMin = durs.length ? Math.round(durs.reduce((a, b) => a + b) / durs.length) : 0

  // Weekly max as implied target
  const weekMax = weekData.length ? Math.max(...weekData.map(d => d.weightT), 1) : 1
  const targetW = Math.max(weekMax * 1.1, totalW + 1) // 10% above best day
  const dispatchPct = Math.min(100, Math.round((totalW / targetW) * 100))

  // Warehouse throughput: total tonnage ÷ sum of all individual truck durations
  // Count every truck's duration separately (even when trucks overlap in time).
  // Excludes trucks with missing timestamps (they don't contribute to the divisor).
  const totalTaskHrs = tasks.reduce((s, t) => {
    const d = (t.planned_start_time && t.planned_end_time)
      ? durMin(t.planned_start_time, t.planned_end_time) / 60
      : 0
    return s + d
  }, 0)
  const throughput = totalTaskHrs > 0 ? totalW / totalTaskHrs : 0

  // Shift breakdown
  const shiftMap = new Map<number, { label: string; tasks: number; weightT: number; ds: number[] }>()
  for (const sh of shiftDefs) shiftMap.set(sh.id, { label: sh.name, tasks: 0, weightT: 0, ds: [] })

  for (const t of tasks) {
    // Prefer the shift_id stored at task-creation time (set by the supervisor's login shift).
    // Fall back to time-based derivation only for older records that pre-date shift_id storage.
    const sid = t.shift_id ?? getShiftId(t.planned_start_time, shiftDefs)
    if (sid == null) continue
    if (!shiftMap.has(sid)) continue
    const entry = shiftMap.get(sid)!
    entry.tasks++
    entry.weightT += taskWeight(t)
    const d = t.planned_start_time && t.planned_end_time ? durMin(t.planned_start_time, t.planned_end_time) : 0
    if (d > 0) entry.ds.push(d)
  }

  const shiftStats = shiftDefs.map((sh, i) => {
    const e = shiftMap.get(sh.id) ?? { label: sh.name, tasks: 0, weightT: 0, ds: [] }
    return { ...e, color: SHIFT_COLORS[i % SHIFT_COLORS.length] }
  })

  // Local-only filter for shift cards — does NOT affect global data
  const visibleShiftStats = selectedShift
    ? shiftStats.filter(s => shiftDefs.find(sd => sd.id === selectedShift)?.name === s.label)
    : shiftStats

  // People stats — weight split evenly per person; hrs = sum of each assigned task's duration
  // T/HR = individual tonnage / individual total task hours (not clock hours)
  const loaderMap = new Map<string, { tasks: number; w: number; hrs: number }>()
  const boptMap   = new Map<string, { tasks: number; w: number; hrs: number }>()
  for (const t of tasks) {
    const w       = taskWeight(t)
    const lw      = t.loaders.length > 0 ? w / t.loaders.length : 0
    const bw      = t.bopts.length   > 0 ? w / t.bopts.length   : 0
    // Each assigned person worked for the full task duration (they all handled the same truck)
    const taskHrs = (t.planned_start_time && t.planned_end_time)
      ? durMin(t.planned_start_time, t.planned_end_time) / 60
      : 0
    for (const name of t.loaders) {
      const e = loaderMap.get(name) ?? { tasks: 0, w: 0, hrs: 0 }
      e.tasks++; e.w += lw; e.hrs += taskHrs; loaderMap.set(name, e)
    }
    for (const name of t.bopts) {
      const e = boptMap.get(name) ?? { tasks: 0, w: 0, hrs: 0 }
      e.tasks++; e.w += bw; e.hrs += taskHrs; boptMap.set(name, e)
    }
  }
  const allLoaders = [...loaderMap.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.w - a.w)
  const allBopts   = [...boptMap.entries()].map(([name, v])   => ({ name, ...v })).sort((a, b) => b.w - a.w)
  const topLoaders = allLoaders.slice(0, 6)

  const supMap = new Map<string, { tasks: number; w: number; hrs: number }>()
  for (const t of tasks) {
    if (!t.supervisor) continue
    const taskHrs = (t.planned_start_time && t.planned_end_time)
      ? durMin(t.planned_start_time, t.planned_end_time) / 60
      : 0
    const e = supMap.get(t.supervisor) ?? { tasks: 0, w: 0, hrs: 0 }
    e.tasks++; e.w += taskWeight(t); e.hrs += taskHrs; supMap.set(t.supervisor, e)
  }
  const allSups  = [...supMap.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.w - a.w)
  const topSups  = allSups.slice(0, 6)

  // Bay stats — totalHrs = sum of all task durations at this bay
  const bayMap = new Map<string, { tasks: number; w: number; ds: number[]; hrs: number }>()
  for (const t of tasks) {
    const bay = t.bay_number || "?"
    const e = bayMap.get(bay) ?? { tasks: 0, w: 0, ds: [], hrs: 0 }
    e.tasks++; e.w += taskWeight(t)
    const d = t.planned_start_time && t.planned_end_time ? durMin(t.planned_start_time, t.planned_end_time) : 0
    if (d > 0) { e.ds.push(d); e.hrs += d / 60 }
    bayMap.set(bay, e)
  }
  const bayStats = [...bayMap.entries()]
    .map(([bay, v]) => ({ bay, tasks: v.tasks, weightT: v.w, hrs: v.hrs, avgMin: v.ds.length ? Math.round(v.ds.reduce((a,b)=>a+b)/v.ds.length) : 0 }))
    .sort((a,b) => Number(a.bay)-Number(b.bay))

  // ── Shared stat card colours ──────────────────────────────────────────────
  const STAT_CARDS = [
    {
      label: "Total Dispatch", value: `${fmt(totalW)} T`,
      sub: `Best day: ${fmt(weekMax)} T`, pct: dispatchPct,
      iconBg: "bg-cyan-100", iconColor: "text-cyan-600", barColor: "bg-cyan-500",
      icon: <TrendingUp className="h-5 w-5" />,
    },
    {
      label: "Trucks", value: String(tasks.length),
      sub: `${tasks.filter(t=>!isUnload(t.description)).length} Loading · ${tasks.filter(t=>isUnload(t.description)).length} Unloading`,
      iconBg: "bg-emerald-100", iconColor: "text-emerald-600",
      icon: <Truck className="h-5 w-5" />,
    },
    {
      label: "Avg. Tonnage", value: throughput > 0 ? `${fmt(throughput, 1)}` : "—",
      sub: "T/hr avg throughput",
      iconBg: "bg-violet-100", iconColor: "text-violet-600",
      icon: <TrendingUp className="h-5 w-5" />,
    },
    {
      label: "Active Bays", value: String(baysUsed.size),
      sub: `of 12 total`,
      iconBg: "bg-amber-100", iconColor: "text-amber-600",
      icon: <MapPin className="h-5 w-5" />,
    },
  ]

  // ── Computed: per-shift supervisor stats (shift-filtered) ─────────────────
  function getShiftSupStats(shiftId: number | null) {
    const filteredTasks = shiftId
      ? tasks.filter(t => (t.shift_id ?? getShiftId(t.planned_start_time, shiftDefs)) === shiftId)
      : tasks
    const map = new Map<string, { tasks: number; w: number; hrs: number }>()
    for (const t of filteredTasks) {
      if (!t.supervisor) continue
      const taskHrs = (t.planned_start_time && t.planned_end_time)
        ? durMin(t.planned_start_time, t.planned_end_time) / 60 : 0
      const e = map.get(t.supervisor) ?? { tasks: 0, w: 0, hrs: 0 }
      e.tasks++; e.w += taskWeight(t); e.hrs += taskHrs; map.set(t.supervisor, e)
    }
    return [...map.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.w - a.w)
  }

  // ── Render: Overview ──────────────────────────────────────────────────────
  function OverviewContent() {
    return (
      <div className="space-y-2.5 pb-6">

        {/* ── Unified KPI + 7-Day Card ── */}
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
                <span className="text-emerald-600 font-semibold">{tasks.filter(t => !isUnload(t.description)).length} Loading</span>
                <span className="mx-1">·</span>
                <span className="text-orange-500 font-semibold">{tasks.filter(t => isUnload(t.description)).length} Unloading</span>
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
                const isToday = d.date === date
                const pct = weekMax > 0 ? (d.weightT / weekMax) * 100 : 0
                const DAY_COLORS = ["bg-blue-400","bg-violet-400","bg-emerald-400","bg-amber-400","bg-rose-400","bg-cyan-400","bg-indigo-400"]
                return (
                  <div
                    key={d.date}
                    onClick={() => setDate(d.date)}
                    className={`rounded-lg py-1.5 px-0.5 text-center cursor-pointer transition-all ${
                      isToday ? "bg-gray-900" : "bg-gray-50 hover:bg-gray-100"
                    }`}
                  >
                    <p className={`text-[7px] font-semibold mb-1 ${isToday ? "text-gray-400" : "text-gray-400"}`}>{d.label}</p>
                    <div className="flex flex-col items-center justify-end h-5 mb-0.5">
                      <div
                        className={`w-2.5 rounded-sm ${isToday ? "bg-white/70" : DAY_COLORS[i % DAY_COLORS.length]}`}
                        style={{ height: `${Math.max(2, pct * 0.2)}px` }}
                      />
                    </div>
                    <p className={`text-[7px] font-black ${isToday ? "text-white" : "text-gray-700"}`}>
                      {d.weightT > 0 ? fmt(d.weightT, 0) : "·"}
                    </p>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* ── Shift Filter + Dispatch (single card) ── */}
        <div className="bg-white border border-gray-100 rounded-2xl shadow-sm overflow-hidden">

          {/* Filter pills */}
          {shiftDefs.length > 0 && (
            <div className="px-3 pt-2.5 pb-2 border-b border-gray-50">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[9px] font-bold text-gray-400 uppercase tracking-wider mr-0.5">Shift</span>
                <button
                  onClick={() => setSelectedShift(null)}
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold transition-all border ${
                    selectedShift === null
                      ? "bg-gray-900 text-white border-gray-900"
                      : "bg-gray-50 text-gray-500 border-gray-200 hover:border-gray-400"
                  }`}
                >All</button>
                {shiftDefs.map(s => (
                  <button
                    key={s.id}
                    onClick={() => setSelectedShift(selectedShift === s.id ? null : s.id)}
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
          {loading ? (
            <div className="p-3 space-y-2"><Skel h="h-12" /><Skel h="h-12" /></div>
          ) : visibleShiftStats.length === 0 ? (
            <div className="p-6 text-center text-xs text-gray-400">No shift data</div>
          ) : (
            <div className="divide-y divide-gray-50">
              {visibleShiftStats.map((s) => {
                const shiftDef = shiftDefs.find(sd => sd.name === s.label)
                const shiftId  = shiftDef?.id ?? null
                const isOpen   = selectedShift === shiftId
                const shiftPct = s.weightT > 0 && totalW > 0
                  ? Math.min(100, Math.round((s.weightT / totalW) * 100)) : 0
                const avgDur = s.ds.length ? Math.round(s.ds.reduce((a, b) => a + b) / s.ds.length) : 0
                const shiftSups = isOpen ? getShiftSupStats(shiftId) : []
                const maxSupW   = shiftSups.length > 0 ? shiftSups[0].w : 1
                return (
                  <div key={s.label}>
                    {/* Shift header row — clickable */}
                    <div
                      className={`px-3 py-2.5 flex items-center gap-2.5 cursor-pointer transition-colors ${isOpen ? "bg-violet-50/60" : "hover:bg-gray-50 active:bg-gray-100"}`}
                      onClick={() => setSelectedShift(isOpen ? null : shiftId)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={e => { if (e.key === "Enter" || e.key === " ") setSelectedShift(isOpen ? null : shiftId) }}
                      aria-expanded={isOpen}
                      aria-label={`${isOpen ? "Collapse" : "Expand"} ${s.label} shift supervisors`}
                    >
                      <div className={`h-8 w-8 rounded-lg ${s.color.bg} flex items-center justify-center flex-shrink-0`}>
                        <span className={`text-[11px] font-black ${s.color.label}`}>{s.label?.charAt(0) ?? "S"}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-baseline gap-1.5">
                            <span className={`text-[11px] font-bold ${s.color.label}`}>{s.label}</span>
                            <span className="text-base font-black text-gray-900">{fmt(s.weightT)}<span className="text-[10px] text-gray-400 ml-0.5">T</span></span>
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
                        {/* Section header */}
                        <div className="flex items-center gap-1.5 px-3 pt-2.5 pb-1.5">
                          <Users className="h-3 w-3 text-violet-500" />
                          <span className="text-[9px] font-bold text-violet-600 uppercase tracking-wider">Supervisors · {s.label} Shift</span>
                        </div>

                        {shiftSups.length === 0 ? (
                          <div className="px-3 py-3 text-center text-[10px] text-gray-400">
                            No supervisor data for this shift
                          </div>
                        ) : (
                          <>
                            {/* Column headers */}
                            <div className="grid grid-cols-12 gap-1 px-3 py-1 border-b border-violet-100/60">
                              <div className="col-span-1 text-[8px] text-gray-400 font-semibold">#</div>
                              <div className="col-span-5 text-[8px] text-gray-400 font-semibold">NAME</div>
                              <div className="col-span-2 text-center text-[8px] text-gray-400 font-semibold">TASKS</div>
                              <div className="col-span-2 text-right text-[8px] text-gray-400 font-semibold">TONNAGE</div>
                              <div className="col-span-2 text-right text-[8px] text-gray-400 font-semibold">T/HR</div>
                            </div>

                            {/* Supervisor rows */}
                            {shiftSups.map((sup, idx) => {
                              const thr      = sup.hrs > 0 ? sup.w / sup.hrs : 0
                              const pct      = maxSupW > 0 ? (sup.w / maxSupW) * 100 : 0
                              const initials = sup.name.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase()
                              const reportUrl = `/spectator/individual-report?name=${encodeURIComponent(sup.name)}&type=supervisors&date=${date}&perfTab=supervisors`
                              return (
                                <div
                                  key={sup.name}
                                  className="px-3 py-2 cursor-pointer hover:bg-violet-100/50 active:bg-violet-100 transition-colors"
                                  onClick={() => router.push(reportUrl)}
                                  role="button"
                                  tabIndex={0}
                                  onKeyDown={e => { if (e.key === "Enter" || e.key === " ") router.push(reportUrl) }}
                                  aria-label={`View ${sup.name}'s individual report`}
                                >
                                  <div className="grid grid-cols-12 gap-1 items-center">
                                    <div className="col-span-1">
                                      <span className="text-[9px] font-bold text-gray-300">{idx + 1}</span>
                                    </div>
                                    <div className="col-span-5 flex items-center gap-1.5 min-w-0">
                                      <div className="h-6 w-6 rounded-full bg-violet-100 flex items-center justify-center flex-shrink-0">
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
                                  <div className="mt-1 ml-7 h-0.5 bg-gray-100 rounded-full overflow-hidden">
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

  // ── Render: Tasks ─────────────────────────────────────────────────────────
  function TasksContent() {
    // Filter tasks by selected shift — use stored shift_id first, fall back to time-based derivation
    const shiftFilteredTasks = selectedShift
      ? tasks.filter(t => (t.shift_id ?? getShiftId(t.planned_start_time, shiftDefs)) === selectedShift)
      : tasks

    // Apply search query on top of shift filter
    const q = searchQuery.trim().toLowerCase()
    const filteredTasks = q
      ? shiftFilteredTasks.filter(t => {
          const veh = vehicle(t.description).toLowerCase()
          const sup = t.supervisor.toLowerCase()
          const bay = t.bay_number.toLowerCase()
          const loaders = t.loaders.map(l => l.toLowerCase()).join(" ")
          const bopts = t.bopts.map(b => b.toLowerCase()).join(" ")
          return veh.includes(q) || sup.includes(q) || bay.includes(q) || loaders.includes(q) || bopts.includes(q)
        })
      : shiftFilteredTasks

    return (
      <div className="space-y-3 pb-6">
        <div className="flex items-center justify-between">
          <p className="text-sm font-bold text-gray-800">Completed Tasks</p>
          <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full font-semibold">{filteredTasks.length}{q ? ` of ${shiftFilteredTasks.length}` : ""}</span>
        </div>

        {!filteredTasks.length ? (
          <div className="bg-white rounded-2xl p-10 text-center border border-gray-100">
            <Truck className="h-8 w-8 text-gray-200 mx-auto mb-2" />
            <p className="text-sm text-gray-400">
              {q ? `No tasks match "${searchQuery}"` : `No completed tasks for this date${selectedShift ? " in the selected shift" : ""}`}
            </p>
            {q && (
              <button onClick={() => setSearchQuery("")} className="mt-2 text-xs text-teal-600 font-semibold hover:underline">
                Clear search
              </button>
            )}
          </div>
        ) : filteredTasks.map((t) => {
          const w        = taskWeight(t)
          const dur      = t.planned_start_time && t.planned_end_time
            ? durMin(t.planned_start_time, t.planned_end_time) : 0
          const unload   = isUnload(t.description)
          // Build quantity grouped by unit: e.g. "12 BOXES · 13 BAGS"
          const qtyByUnit = new Map<string, number>()
          for (const p of t.products) {
            const u = p.unit || "UNITS"
            qtyByUnit.set(u, (qtyByUnit.get(u) ?? 0) + p.quantity)
          }
          const qtyLabel = qtyByUnit.size > 0
            ? Array.from(qtyByUnit.entries()).map(([u, q]) => `${q} ${u}`).join(' · ')
            : null
          return (
            <Link key={t.id} href={`/simple-task-detail/${t.id}?${searchParams.toString()}`}
              className="block bg-white rounded-2xl shadow-sm overflow-hidden border border-gray-100 active:scale-[0.99] transition-transform"
            >
              <div className="flex items-start gap-3 p-4">
                {/* Accent bar */}
                <div className={`w-1 self-stretch rounded-full flex-shrink-0 ${unload ? "bg-orange-400" : "bg-emerald-500"}`} />

                {/* Truck icon */}
                <div className={`h-11 w-11 rounded-2xl flex items-center justify-center flex-shrink-0 ${unload ? "bg-orange-100" : "bg-emerald-100"}`}>
                  <Truck className={`h-5 w-5 ${unload ? "text-orange-600" : "text-emerald-600"}`} />
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-black text-gray-900 truncate leading-tight">{vehicle(t.description)}</p>
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        {qtyLabel ?? "—"}{w > 0 ? <> · <strong>{fmt(w)} T</strong></> : ""}
                      </p>
                    </div>
                    <span className={`text-[9px] font-bold px-2 py-1 rounded-full flex-shrink-0 ${
                      unload
                        ? "bg-orange-50 text-orange-600 border border-orange-200"
                        : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    }`}>✓ {t.created_at ? `Submitted: ${fmtTimeUTC(t.created_at)}` : "Submitted"}</span>
                  </div>

                  {/* Start / End / Duration */}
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

              {/* Bottom meta strip */}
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
              </div>
            </Link>
          )
        })}
      </div>
    )
  }

  // ── Render: Performance ───────────────────────────────────────────────────

  function PerformanceContent() {
    // Sync perfTab to URL so back-navigation restores the active sub-tab
    const perfTab = (searchParams.get("perfTab") as "loaders"|"supervisors"|"bopts"|"bays") ?? "loaders"
    function setPerfTab(t: "loaders"|"supervisors"|"bopts"|"bays") {
      pushParam("perfTab", t)
    }

    const isBays = perfTab === "bays"
    const rows = perfTab === "loaders" ? allLoaders
               : perfTab === "supervisors" ? allSups
               : perfTab === "bopts" ? allBopts
               : []

    const totalInDB  = perfTab === "loaders" ? headcounts.loaders
                     : perfTab === "supervisors" ? headcounts.supervisors
                     : perfTab === "bopts" ? headcounts.bopts
                     : bayStats.length
    const activeToday = isBays ? bayStats.length : rows.length

    const PERF_TABS: { id: "loaders"|"supervisors"|"bopts"|"bays"; label: string; color: string }[] = [
      { id: "loaders",     label: "Loaders",     color: "bg-emerald-500" },
      { id: "supervisors", label: "Supervisors", color: "bg-violet-500"  },
      { id: "bopts",       label: "BOPT Ops",    color: "bg-amber-500"   },
      { id: "bays",        label: "Bays",        color: "bg-blue-500"    },
    ]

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

    return (
      <div className="space-y-3 pb-6">
        <p className="text-sm font-bold text-gray-800">Performance</p>

        {/* Tab pills */}
        <div className="flex gap-1 bg-gray-100 p-1 rounded-xl">
          {PERF_TABS.map(t => (
            <button key={t.id} onClick={() => setPerfTab(t.id)}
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
            <p className="text-lg font-black text-gray-900">{totalInDB > 0 ? totalInDB : (isBays ? bayStats.length : rows.length)}</p>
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

        {/* People table (Loaders / Supervisors / BOPT Ops) */}
        {!isBays && (
          !rows.length ? (
            <div className="bg-white rounded-2xl p-8 text-center border border-gray-100">
              <Users className="h-8 w-8 text-gray-200 mx-auto mb-2" />
              <p className="text-sm text-gray-400">No data for this date</p>
            </div>
          ) : (
            <div className="bg-white border border-gray-100 rounded-2xl shadow-sm overflow-hidden">
              <div className="grid grid-cols-12 gap-1 px-3 py-2 bg-gray-50 border-b border-gray-100">
                <div className="col-span-1 text-[9px] text-gray-400 font-semibold">#</div>
                <div className="col-span-5 text-[9px] text-gray-400 font-semibold">
                  NAME
                  {(perfTab === "loaders" || perfTab === "supervisors") && (
                    <span className="ml-1 text-[8px] text-gray-300 font-normal normal-case">· tap for report</span>
                  )}
                </div>
                <div className="col-span-2 text-center text-[9px] text-gray-400 font-semibold">TASKS</div>
                <div className="col-span-2 text-right text-[9px] text-gray-400 font-semibold">TONNAGE</div>
                <div className="col-span-2 text-right text-[9px] text-gray-400 font-semibold">T/HR</div>
              </div>
              <div className="divide-y divide-gray-50">
                {rows.map((r, i) => {
                  // T/HR = individual tonnage / individual total task hours
                  const thr = r.hrs > 0 ? r.w / r.hrs : 0
                  const initials = r.name.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase()
                  const pct = maxW > 0 ? (r.w / maxW) * 100 : 0
                  // Only loaders and supervisors have individual reports
                  const isClickable = perfTab === "loaders" || perfTab === "supervisors"
                  const reportUrl = `/spectator/individual-report?name=${encodeURIComponent(r.name)}&type=${perfTab}&date=${date}&perfTab=${perfTab}`
                  return (
                    <div
                      key={r.name}
                      className={`px-3 py-2.5 ${isClickable ? "cursor-pointer hover:bg-gray-50 active:bg-gray-100 transition-colors" : ""}`}
                      onClick={isClickable ? () => router.push(reportUrl) : undefined}
                      role={isClickable ? "button" : undefined}
                      tabIndex={isClickable ? 0 : undefined}
                      onKeyDown={isClickable ? (e) => { if (e.key === "Enter" || e.key === " ") router.push(reportUrl) } : undefined}
                      aria-label={isClickable ? `View ${r.name}'s daily report` : undefined}
                    >
                      <div className="grid grid-cols-12 gap-1 items-center">
                        <div className="col-span-1">
                          <span className="text-[10px] font-bold text-gray-300">{i + 1}</span>
                        </div>
                        <div className="col-span-5 flex items-center gap-2 min-w-0">
                          <div className={`h-7 w-7 rounded-full ${avatarBg} flex items-center justify-center flex-shrink-0`}>
                            <span className={`text-[9px] font-black ${avatarText}`}>{initials}</span>
                          </div>
                          <p className={`text-[11px] font-semibold truncate ${isClickable ? "text-gray-800 group-hover:underline" : "text-gray-800"}`}>{r.name}</p>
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
                      <div className="mt-1.5 ml-9 h-1 bg-gray-100 rounded-full overflow-hidden">
                        <div className={`h-1 ${barColor} rounded-full transition-all duration-500`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )
        )}

        {/* Bays table */}
        {isBays && (
          !bayStats.length ? (
            <div className="bg-white rounded-2xl p-8 text-center border border-gray-100">
              <MapPin className="h-8 w-8 text-gray-200 mx-auto mb-2" />
              <p className="text-sm text-gray-400">No bay data for this date</p>
            </div>
          ) : (
            <div className="bg-white border border-gray-100 rounded-2xl shadow-sm overflow-hidden">
              <div className="grid grid-cols-12 gap-1 px-3 py-2 bg-gray-50 border-b border-gray-100">
                <div className="col-span-1 text-[9px] text-gray-400 font-semibold">#</div>
                <div className="col-span-4 text-[9px] text-gray-400 font-semibold">BAY</div>
                <div className="col-span-2 text-center text-[9px] text-gray-400 font-semibold">TRUCKS</div>
                <div className="col-span-2 text-right text-[9px] text-gray-400 font-semibold">TONNAGE</div>
                <div className="col-span-1 text-right text-[9px] text-gray-400 font-semibold">T/HR</div>
                <div className="col-span-2 text-right text-[9px] text-gray-400 font-semibold">AVG DUR</div>
              </div>
              <div className="divide-y divide-gray-50">
                {bayStats.map((b, i) => {
                  // T/HR = bay total tonnage / sum of all task durations at this bay
                  const thr = b.hrs > 0 ? b.weightT / b.hrs : 0
                  const pct = maxW > 0 ? (b.weightT / maxW) * 100 : 0
                  const BAY_BG = ["bg-blue-100","bg-violet-100","bg-amber-100","bg-emerald-100","bg-rose-100","bg-cyan-100"]
                  const BAY_TXT = ["text-blue-700","text-violet-700","text-amber-700","text-emerald-700","text-rose-700","text-cyan-700"]
                  const bg = BAY_BG[i % BAY_BG.length]
                  const tx = BAY_TXT[i % BAY_TXT.length]
                  return (
                    <div key={b.bay} className="px-3 py-2.5">
                      <div className="grid grid-cols-12 gap-1 items-center">
                        <div className="col-span-1">
                          <span className="text-[10px] font-bold text-gray-300">{i + 1}</span>
                        </div>
                        <div className="col-span-4 flex items-center gap-2 min-w-0">
                          <div className={`h-7 w-7 rounded-full ${bg} flex items-center justify-center flex-shrink-0`}>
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
                      <div className="mt-1.5 ml-9 h-1 bg-gray-100 rounded-full overflow-hidden">
                        <div className={`h-1 ${barColor} rounded-full transition-all duration-500`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )
        )}
      </div>
    )
  }

  // ── Render: Reports ───────────────────────────────────────────────────────
  function ReportsContent() {
    return (
      <div className="space-y-3 pb-6">
        <p className="text-sm font-bold text-gray-800">Summary Report — {fmtDateFull(date)}</p>
        <div className="bg-white border border-gray-100 rounded-2xl p-4 shadow-sm space-y-3">
          {[
            { label: "Total Tasks Completed", value: String(tasks.length) },
            { label: "Loading Tasks", value: String(tasks.filter(t=>!isUnload(t.description)).length) },
            { label: "Unloading Tasks", value: String(tasks.filter(t=>isUnload(t.description)).length) },
            { label: "Total Weight Dispatched", value: `${fmt(totalW)} T` },
            { label: "Loading Weight", value: `${fmt(loadingW)} T` },
            { label: "Unloading Weight", value: `${fmt(unloadW)} T` },
            { label: "Average Duration", value: fmtDur(avgMin) },
            { label: "Bays Active Today", value: String(baysUsed.size) },
            { label: "Throughput", value: `${fmt(throughput, 1)} T/hr` },
          ].map(row => (
            <div key={row.label} className="flex items-center justify-between py-1.5 border-b border-gray-50 last:border-0">
              <span className="text-xs text-gray-500">{row.label}</span>
              <span className="text-xs font-bold text-gray-900">{row.value}</span>
            </div>
          ))}
        </div>
        <p className="text-sm font-bold text-gray-800">7-Day Archive</p>
        <div className="bg-white border border-gray-100 rounded-2xl overflow-hidden shadow-sm">
          {weekData.slice().reverse().map((d, i) => (
            <div key={d.date}
              onClick={() => setDate(d.date)}
              className={`flex items-center justify-between px-4 py-3 border-b border-gray-50 last:border-0 cursor-pointer hover:bg-gray-50 transition-colors ${d.date===date?"bg-gray-50":""}`}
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

  // ── DESKTOP view (xl+) ────────────────────────────────────────────────────
  function DesktopLayout() {
    // For desktop table, also filter by selected shift
    const desktopShiftFiltered = selectedShift
      ? tasks.filter(t => (t.shift_id ?? getShiftId(t.planned_start_time, shiftDefs)) === selectedShift)
      : tasks

    // Apply search query
    const dq = searchQuery.trim().toLowerCase()
    const desktopFilteredTasks = dq
      ? desktopShiftFiltered.filter(t => {
          const veh = vehicle(t.description).toLowerCase()
          const sup = t.supervisor.toLowerCase()
          const bay = t.bay_number.toLowerCase()
          const loaders = t.loaders.map(l => l.toLowerCase()).join(" ")
          const bopts = t.bopts.map(b => b.toLowerCase()).join(" ")
          return veh.includes(dq) || sup.includes(dq) || bay.includes(dq) || loaders.includes(dq) || bopts.includes(dq)
        })
      : desktopShiftFiltered
    return (
      <div className="hidden xl:grid xl:grid-cols-3 gap-5 p-5 pb-10">
        {loading ? (
          <>
            <div className="xl:col-span-2 space-y-4"><Skel h="h-40 rounded-2xl"/><Skel h="h-80 rounded-2xl"/></div>
            <div className="space-y-4"><Skel h="h-56 rounded-2xl"/><Skel h="h-60 rounded-2xl"/></div>
          </>
        ) : (
          <>
            <div className="xl:col-span-2 space-y-5">
              {/* KPI row */}
              <div className="grid grid-cols-4 gap-4">
                {STAT_CARDS.map((c, i) => (
                  <div key={c.label} className="bg-white border border-gray-100 rounded-2xl p-4 shadow-sm">
                    <div className={`h-10 w-10 rounded-xl ${c.iconBg} flex items-center justify-center mb-3`}>
                      <span className={c.iconColor}>{c.icon}</span>
                    </div>
                    <p className="text-2xl font-black text-gray-900">{c.value}</p>
                    <p className="text-[10px] text-gray-400 mt-0.5">{c.sub}</p>
                    {i === 0 && <div className="mt-2"><PBar pct={dispatchPct} color={c.barColor ?? "bg-cyan-500"} h="h-1.5"/></div>}
                    <p className="text-[10px] text-gray-500 font-semibold mt-2">{c.label}</p>
                  </div>
                ))}
              </div>

              {/* Tasks table */}
              <div className="bg-white border border-gray-100 rounded-2xl shadow-sm overflow-hidden">
                <div className="px-5 py-3.5 border-b border-gray-100 flex items-center gap-3">
                  <p className="text-sm font-bold text-gray-800 flex-shrink-0">Completed Tasks</p>
                  <span className="text-xs text-gray-400 flex-shrink-0">
                    {desktopFilteredTasks.length}{dq ? ` of ${desktopShiftFiltered.length}` : ""} records{selectedShift ? ` · ${shiftDefs.find(s => s.id === selectedShift)?.name ?? ""}` : ""}
                  </span>
                  {/* Desktop search bar */}
                  <div className="flex-1 relative flex items-center max-w-xs ml-auto">
                    <Search className="absolute left-3 h-3.5 w-3.5 text-gray-400 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      placeholder="Search vehicle, supervisor, loader, bay…"
                      className="w-full pl-9 pr-8 py-1.5 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-400/40 focus:border-teal-400 transition-all placeholder:text-gray-400"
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
                {!desktopFilteredTasks.length ? (
                  <div className="py-12 text-center text-sm text-gray-400">
                    {dq ? `No tasks match "${searchQuery}"` : `No completed tasks for this date${selectedShift ? " in the selected shift" : ""}`}
                    {dq && (
                      <button onClick={() => setSearchQuery("")} className="ml-2 text-teal-600 font-semibold hover:underline">
                        Clear
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-100 text-[10px] text-gray-400 font-semibold uppercase tracking-wide">
                          <th className="text-left px-4 py-3">#</th>
                          <th className="text-left px-3 py-3">Vehicle</th>
                          <th className="text-left px-3 py-3">Type</th>
                          <th className="text-left px-3 py-3">Bay</th>
                          <th className="text-left px-3 py-3">Supervisor</th>
                          <th className="text-center px-3 py-3">Loaders</th>
                          <th className="text-center px-3 py-3">BOPT</th>
                          <th className="text-right px-3 py-3">Weight (T)</th>
                          <th className="text-right px-4 py-3">Duration</th>
                        </tr>
                      </thead>
                      <tbody>
                        {desktopFilteredTasks.map((t, i) => {
                          const w = taskWeight(t)
                          const d = t.planned_start_time && t.planned_end_time ? durMin(t.planned_start_time, t.planned_end_time) : 0
                          const unload = isUnload(t.description)
                          return (
                            <tr key={t.id} className="border-b border-gray-50 hover:bg-gray-50">
                              <td className="px-4 py-2.5 text-gray-300">{i+1}</td>
                              <td className="px-3 py-2.5 font-bold text-gray-900">{vehicle(t.description)}</td>
                              <td className="px-3 py-2.5">
                                <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${unload?"bg-orange-100 text-orange-600":"bg-blue-100 text-blue-600"}`}>
                                  {unload?"UNLOAD":"LOAD"}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-gray-600">{t.bay_number?`Bay ${t.bay_number}`:"—"}</td>
                              <td className="px-3 py-2.5 text-gray-700 max-w-[100px] truncate">{t.supervisor||"—"}</td>
                              <td className="px-3 py-2.5 text-center text-gray-600">{t.loaders.length||"—"}</td>
                              <td className="px-3 py-2.5 text-center text-gray-600">{t.bopts.length||"—"}</td>
                              <td className="px-3 py-2.5 text-right font-mono font-bold text-gray-900">{w>0?fmt(w):"—"}</td>
                              <td className="px-4 py-2.5 text-right text-gray-500">{d>0?fmtDur(d):"—"}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Bay performance */}
              {bayStats.length > 0 && (
                <div className="bg-white border border-gray-100 rounded-2xl shadow-sm overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-gray-100">
                    <p className="text-sm font-bold text-gray-800">Bay Performance</p>
                  </div>
                  <div className="grid grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 divide-x divide-y divide-gray-50">
                    {bayStats.map(b => (
                      <div key={b.bay} className="p-4">
                        <p className="text-xs font-bold text-gray-700">Bay {b.bay}</p>
                        <p className="text-xl font-black text-gray-900 mt-1">{fmt(b.weightT)}<span className="text-xs text-gray-400 ml-0.5">T</span></p>
                        <p className="text-[10px] text-gray-400">{b.tasks} trucks</p>
                        <p className="text-[10px] text-gray-400">{b.avgMin>0?fmtDur(b.avgMin):"—"} avg</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right column */}
            <div className="space-y-5">
              {/* 24h progress */}
              <div className="bg-white border border-gray-100 rounded-2xl shadow-sm p-4">
                <p className="text-sm font-bold text-gray-800 mb-3">24-Hour Progress</p>
                <div className="grid grid-cols-3 gap-2 mb-4">
                  {[
                    { l:"Dispatched", v:`${fmt(totalW)} T`, c:"text-emerald-600" },
                    { l:"Remaining",  v:`${fmt(Math.max(0,targetW-totalW))} T`, c:"text-orange-500" },
                    { l:"Achievement",v:`${dispatchPct}%`, c:"text-cyan-600" },
                  ].map(k=>(
                    <div key={k.l} className="text-center">
                      <p className="text-[10px] text-gray-400">{k.l}</p>
                      <p className={`text-sm font-black ${k.c}`}>{k.v}</p>
                    </div>
                  ))}
                </div>
                <PBar pct={dispatchPct} color="bg-emerald-500" h="h-2.5" />
                <div className="grid grid-cols-2 gap-3 mt-3">
                  <div className="bg-violet-50 rounded-xl p-2.5">
                    <p className="text-[10px] text-gray-400">Throughput</p>
                    <p className="text-sm font-bold text-gray-800">{fmt(throughput,1)} T/hr</p>
                  </div>
                  <div className="bg-amber-50 rounded-xl p-2.5">
                    <p className="text-[10px] text-gray-400">Avg Duration</p>
                    <p className="text-sm font-bold text-gray-800">{fmtDur(avgMin)}</p>
                  </div>
                </div>
              </div>

              {/* Shifts */}
              <div className="bg-white border border-gray-100 rounded-2xl shadow-sm overflow-hidden">
                <div className="px-4 py-3.5 border-b border-gray-100">
                  <p className="text-sm font-bold text-gray-800">Shift-wise Dispatch</p>
                </div>
                <div className="divide-y divide-gray-50">
                  {shiftStats.map(s => (
                    <div key={s.label} className="px-4 py-3">
                      <div className="flex items-center justify-between mb-1.5">
                        <p className={`text-xs font-bold ${s.color.label}`}>{s.label}</p>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black text-gray-800">{fmt(s.weightT)} T</span>
                          <span className="text-[10px] text-gray-400">{s.tasks} trips</span>
                        </div>
                      </div>
                      <PBar pct={s.tasks>0?Math.min(100,Math.round((s.weightT/Math.max(totalW,0.01))*100)):0} color={s.color.bar} h="h-1.5"/>
                    </div>
                  ))}
                </div>
              </div>

              {/* 7-day */}
              <div className="bg-white border border-gray-100 rounded-2xl shadow-sm overflow-hidden">
                <div className="px-4 py-3.5 border-b border-gray-100">
                  <p className="text-sm font-bold text-gray-800">7-Day Overview</p>
                </div>
                <div className="divide-y divide-gray-50">
                  {weekData.slice().reverse().map(d => (
                    <div key={d.date}
                      onClick={() => setDate(d.date)}
                      className={`flex items-center justify-between px-4 py-2.5 cursor-pointer hover:bg-gray-50 transition-colors ${d.date===date?"bg-gray-50":""}`}
                    >
                      <div>
                        <p className="text-xs font-semibold text-gray-800">{d.label}</p>
                        <p className="text-[10px] text-gray-400">{fmtDateShort(d.date)}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-bold text-gray-900">{fmt(d.weightT)} T</p>
                        <p className="text-[10px] text-gray-400">{d.trips} trips</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Top Loaders */}
              {topLoaders.length > 0 && (
                <div className="bg-white border border-gray-100 rounded-2xl shadow-sm overflow-hidden">
                  <div className="px-4 py-3.5 border-b border-gray-100 flex items-center gap-2">
                    <Users className="h-4 w-4 text-gray-400"/>
                    <p className="text-sm font-bold text-gray-800">Top Loaders</p>
                  </div>
                  <div className="divide-y divide-gray-50">
                    {topLoaders.slice(0,5).map((l,i) => (
                      <div key={l.name} className="flex items-center gap-3 px-4 py-2.5">
                        <span className="text-xs font-bold text-gray-200 w-4">{i+1}</span>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-gray-800 truncate">{l.name}</p>
                          <div className="mt-1 h-1 bg-gray-100 rounded-full overflow-hidden">
                            <div className="h-1 bg-emerald-500 rounded-full" style={{width:`${topLoaders[0].w>0?(l.w/topLoaders[0].w)*100:0}%`}}/>
                          </div>
                        </div>
                        <p className="text-xs font-bold text-gray-800 flex-shrink-0">{fmt(l.w)} T</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    )
  }

  // ── Final Render ──────────────────────────────────────────────────────────
  return (
    <div className="flex min-h-screen bg-[#f5f5f7]">
      <Sidebar />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* ── Header — matches reference: ≡  Shraddha Enterprises  [date 📅] [⟳] ── */}
        <div className="bg-white border-b border-gray-100 sticky top-0 z-20 shadow-sm">
          <div className="px-4 py-3 flex items-center gap-3 min-w-0">

            {/* Hamburger placeholder (sidebar toggle area) */}
            <div className="pl-8 md:pl-0 flex-shrink-0" />

            {/* Company name — main title like reference */}
            <p className="flex-1 text-base font-bold text-gray-900 truncate tracking-tight">
              Shraddha Enterprises
            </p>

            {/* Date picker with calendar icon styling */}
            <div className="flex items-center gap-1.5 border border-gray-200 rounded-xl px-2.5 py-1.5 bg-gray-50 flex-shrink-0">
              <input
                type="date" value={date}
                onChange={e => setDate(e.target.value)}
                className="text-xs text-gray-700 bg-transparent focus:outline-none w-[88px]"
              />
            </div>

            {/* Refresh */}
            <button onClick={fetchAll}
              className="h-8 w-8 rounded-xl border border-gray-200 flex items-center justify-center text-gray-500 hover:bg-gray-50 transition-colors flex-shrink-0">
              <RefreshCw className={`h-3.5 w-3.5 ${loading?"animate-spin":""}`}/>
            </button>
          </div>

          {/* ── Search bar — only shown on Tasks tab ── */}
          {tab === "tasks" && (
            <div className="px-4 pb-3">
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
        <div className="flex-1 overflow-y-auto">

          {/* Mobile content */}
          <div className="xl:hidden px-3 pt-4 pb-24">
            {loading ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3"><Skel h="h-28"/><Skel h="h-28"/><Skel h="h-28"/><Skel h="h-28"/></div>
                <Skel h="h-40"/><Skel h="h-32"/>
              </div>
            ) : (
              <>
                {tab==="overview"    && <OverviewContent/>}
                {tab==="tasks"       && <TasksContent/>}
                {tab==="performance" && <PerformanceContent/>}
                {tab==="reports"     && <ReportsContent/>}
              </>
            )}
          </div>

          {/* Desktop content */}
          <DesktopLayout />
        </div>

        {/* ── Bottom nav (mobile only) ── */}
        <div className="xl:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 z-30 shadow-[0_-1px_8px_rgba(0,0,0,0.06)]">
          <div className="flex items-end h-16">

            {/* Home */}
            <button onClick={() => setTab("overview")}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-semibold transition-colors ${
                tab==="overview" ? "text-teal-600" : "text-gray-400"
              }`}>
              <LayoutDashboard className={`h-5 w-5 transition-transform ${tab==="overview"?"scale-110":""}`}/>
              Home
              {tab==="overview" && <div className="h-0.5 w-5 bg-teal-500 rounded-full mt-0.5"/>}
            </button>

            {/* Tasks */}
            <button onClick={() => setTab("tasks")}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-semibold transition-colors ${
                tab==="tasks" ? "text-teal-600" : "text-gray-400"
              }`}>
              <ClipboardList className={`h-5 w-5 transition-transform ${tab==="tasks"?"scale-110":""}`}/>
              Tasks
              {tab==="tasks" && <div className="h-0.5 w-5 bg-teal-500 rounded-full mt-0.5"/>}
            </button>

            {/* Centre — DockFlow product icon, white circle with shadow (matches ref) */}
            <div className="flex-1 flex flex-col items-center justify-end pb-2 relative">
              <div className="absolute -top-6 w-14 h-14 rounded-full bg-white shadow-[0_4px_20px_rgba(0,0,0,0.18)] border-2 border-gray-100 flex items-center justify-center">
                <Image src="/icon.png" alt="DockFlow" width={34} height={34} className="object-contain"/>
              </div>
              {/* spacer */}
              <div className="h-6 w-6 opacity-0"/>
            </div>

            {/* Performance */}
            <button onClick={() => setTab("performance")}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-semibold transition-colors ${
                tab==="performance" ? "text-teal-600" : "text-gray-400"
              }`}>
              <TrendingUp className={`h-5 w-5 transition-transform ${tab==="performance"?"scale-110":""}`}/>
              Performance
              {tab==="performance" && <div className="h-0.5 w-5 bg-teal-500 rounded-full mt-0.5"/>}
            </button>

            {/* Reports */}
            <button onClick={() => setTab("reports")}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-semibold transition-colors ${
                tab==="reports" ? "text-teal-600" : "text-gray-400"
              }`}>
              <FileText className={`h-5 w-5 transition-transform ${tab==="reports"?"scale-110":""}`}/>
              Reports
              {tab==="reports" && <div className="h-0.5 w-5 bg-teal-500 rounded-full mt-0.5"/>}
            </button>

          </div>
        </div>
      </div>
    </div>
  )
}

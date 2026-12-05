"use client"

import { useState, useEffect, useCallback } from "react"
import {
  Truck, Package, Gauge, Layers, PlayCircle, Pause, Clock, Warehouse,
  Users, HardHat, CheckCircle, X, MapPin, User,
} from "lucide-react"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import {
  normalizeLiveDoTask,
  getTaskVehicleNo,
  formatShortTimeIST,
  formatElapsedSince,
  getDoLiveStage,
  getDoStageStyle,
  type LiveDoTask,
} from "@/types/live-do-types"

const ALL_BAYS = Array.from({ length: 12 }, (_, i) => String(i + 1))

export interface TvPersonStat {
  name: string
  tasks: number
  w: number
  hrs: number
}

export interface TvBayStat {
  bay: string
  tasks: number
  weightT: number
  hrs: number
  avgMin: number
}

export interface TvCompletedTask {
  id: number
  planned_start_time: string
  planned_end_time: string
  submit_time: string
  products: Array<{
    name: string
    code: string
    quantity: number
    unit_weight: number
    unit: string
  }>
  productLogs?: Array<{
    name: string
    code: string
    quantity: number
    unit_weight: number
    started_at: string | null
    completed_at: string | null
  }>
}

function durationHours(startIso: string | null | undefined, endIso: string | null | undefined): number {
  if (!startIso || !endIso) return 0
  const s = parseISTDate(startIso).getTime()
  const e = parseISTDate(endIso).getTime()
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return 0
  return (e - s) / 3600000
}

function fmtCompactDuration(startIso: string | null | undefined, nowMs: number): string {
  if (!startIso) return "—"
  const startMs = new Date(startIso.includes("+") || startIso.endsWith("Z") ? startIso : `${startIso}Z`).getTime()
  if (Number.isNaN(startMs) || nowMs < startMs) return "0 min"
  const mins = Math.floor((nowMs - startMs) / 60000)
  if (mins >= 60) return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m`
  return `${mins} min`
}

function computeBayTonnage(task: LiveDoTask) {
  let totalT = 0
  let loadedT = 0
  for (const p of task.loading_task_products) {
    const uw = Number(p.product?.unit_weight) || 0
    totalT += ((Number(p.planned_quantity) || 0) * uw) / 1000
    if (p.status === "completed") {
      loadedT += ((Number(p.actual_quantity ?? p.planned_quantity) || 0) * uw) / 1000
    }
  }
  const doneCount = task.loading_task_products.filter((p) => p.status === "completed").length
  const totalCount = task.loading_task_products.length
  const pct = totalT > 0
    ? Math.min(100, Math.round((loadedT / totalT) * 100))
    : totalCount > 0
      ? Math.round((doneCount / totalCount) * 100)
      : 0
  return { totalT, loadedT, pct, doneCount, totalCount }
}

function pctDelta(todayVal: number, yesterdayVal?: number): string | null {
  if (!yesterdayVal || yesterdayVal <= 0) return null
  const diff = Math.round(((todayVal - yesterdayVal) / yesterdayVal) * 100)
  return `${diff >= 0 ? "+" : ""}${diff}% vs. yesterday`
}

// ═════════════════════════════════════════════════════════════════════════════
// 1. FULL-PAGE 12-BAY LIVE OPERATIONS VIEW (TV SCREEN 1)
// ═════════════════════════════════════════════════════════════════════════════
export function SpectatorLiveOperationsView({
  completedTrucksCount,
  dispatchedTonnage,
  yesterdayTrucksCount,
  yesterdayTonnage,
  completedThroughput,
  completedActiveHours = 0,
}: {
  completedTrucksCount: number
  dispatchedTonnage: number
  yesterdayTrucksCount?: number
  yesterdayTonnage?: number
  completedThroughput: number
  completedActiveHours?: number
}) {
  const supabase = createClientComponentClient()
  const [liveTasks, setLiveTasks] = useState<LiveDoTask[]>([])
  const [selectedBayTask, setSelectedBayTask] = useState<LiveDoTask | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const fetchLive = useCallback(async () => {
    try {
      const res = await fetch("/api/do-tasks?status=planned,in_progress", { cache: "no-store" })
      if (!res.ok) return
      const data = await res.json()
      setLiveTasks(((data.tasks as Record<string, unknown>[]) ?? []).map(normalizeLiveDoTask))
    } catch (err) {
      console.error("Error fetching live bays:", err)
    }
  }, [])

  useEffect(() => {
    fetchLive()
    const poll = setInterval(fetchLive, 20000)
    const channel = supabase
      .channel("spectator-tv-live-bays")
      .on("postgres_changes", { event: "*", schema: "public", table: "loading_tasks" }, fetchLive)
      .on("postgres_changes", { event: "*", schema: "public", table: "loading_task_products" }, fetchLive)
      .subscribe()
    return () => {
      clearInterval(poll)
      supabase.removeChannel(channel)
    }
  }, [supabase, fetchLive])

  const inProgressByBay = new Map<string, LiveDoTask>()
  const pendingByBay = new Map<string, LiveDoTask[]>()

  for (const t of liveTasks) {
    if (!t.bay_number) continue
    if (t.status === "in_progress") {
      inProgressByBay.set(t.bay_number, t)
    } else if (t.status === "planned") {
      const arr = pendingByBay.get(t.bay_number) ?? []
      arr.push(t)
      pendingByBay.set(t.bay_number, arr)
    }
  }

  const currentLoadingCount = liveTasks.filter((t) => t.status === "in_progress").length
  const liveActiveLoadedT = liveTasks.reduce((sum, t) => sum + computeBayTonnage(t).loadedT, 0)
  const totalLoadedTonnage = dispatchedTonnage + liveActiveLoadedT
  const liveCompletedProdHrs = liveTasks.reduce(
    (sum, t) =>
      sum +
      t.loading_task_products.reduce((s, p) => {
        if (p.status !== "completed" || !p.started_at || !p.completed_at) return s
        return s + durationHours(p.started_at, p.completed_at)
      }, 0),
    0,
  )
  const totalActiveLoadingHrs = completedActiveHours + liveCompletedProdHrs
  const activeThroughput =
    totalActiveLoadingHrs > 0 ? totalLoadedTonnage / totalActiveLoadingHrs : completedThroughput

  const trucksDelta = pctDelta(completedTrucksCount, yesterdayTrucksCount)
  const tonnageDelta = pctDelta(dispatchedTonnage, yesterdayTonnage)

  const activeCount = liveTasks.filter((t) => getDoLiveStage(t) === "active").length
  const pausedCount = liveTasks.filter((t) => getDoLiveStage(t) === "paused").length
  const pendingCount = liveTasks.filter((t) => getDoLiveStage(t) === "pending").length

  return (
    <div className="flex flex-col h-full gap-3 min-h-0">
      {/* Top 5 KPI Cards */}
      <div className="grid grid-cols-5 gap-3 flex-shrink-0">
        {/* 1. Completed Trucks */}
        <div className="bg-white border border-gray-100 rounded-2xl px-4 py-3 shadow-sm flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-emerald-50 flex items-center justify-center flex-shrink-0">
            <Truck className="h-5 w-5 text-emerald-600" />
          </div>
          <div className="min-w-0">
            <p className="text-2xl font-black text-gray-900 leading-none">{completedTrucksCount}</p>
            <p className="text-xs font-semibold text-gray-500 mt-1 truncate">Completed Trucks</p>
            {trucksDelta && (
              <p className="text-[10px] font-bold text-emerald-600 mt-0.5 truncate">{trucksDelta}</p>
            )}
          </div>
        </div>

        {/* 2. Current Loading */}
        <div className="bg-white border border-gray-100 rounded-2xl px-4 py-3 shadow-sm flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-indigo-50 flex items-center justify-center flex-shrink-0">
            <Truck className="h-5 w-5 text-indigo-600" />
          </div>
          <div className="min-w-0">
            <p className="text-2xl font-black text-gray-900 leading-none">{currentLoadingCount}</p>
            <p className="text-xs font-semibold text-gray-500 mt-1 truncate">Current Loading</p>
            <p className="text-[10px] font-semibold text-gray-500 mt-0.5 truncate">
              <span className="text-emerald-600">{activeCount} Active</span> ·{" "}
              <span className="text-orange-600">{pausedCount} Paused</span> ·{" "}
              <span className="text-blue-600">{pendingCount} Pend</span>
            </p>
          </div>
        </div>

        {/* 3. Dispatched Tonnage */}
        <div className="bg-white border border-gray-100 rounded-2xl px-4 py-3 shadow-sm flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-purple-50 flex items-center justify-center flex-shrink-0">
            <Layers className="h-5 w-5 text-purple-600" />
          </div>
          <div className="min-w-0">
            <p className="text-2xl font-black text-gray-900 leading-none">{dispatchedTonnage.toFixed(2)} T</p>
            <p className="text-xs font-semibold text-gray-500 mt-1 truncate">Dispatched Tonnage</p>
            {tonnageDelta && (
              <p className="text-[10px] font-bold text-emerald-600 mt-0.5 truncate">{tonnageDelta}</p>
            )}
          </div>
        </div>

        {/* 4. Loaded Tonnage */}
        <div className="bg-white border border-gray-100 rounded-2xl px-4 py-3 shadow-sm flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-amber-50 flex items-center justify-center flex-shrink-0">
            <Package className="h-5 w-5 text-amber-600" />
          </div>
          <div className="min-w-0">
            <p className="text-2xl font-black text-gray-900 leading-none">{totalLoadedTonnage.toFixed(2)} T</p>
            <p className="text-xs font-semibold text-gray-500 mt-1 truncate">Loaded Tonnage</p>
            <p className="text-[10px] text-amber-700 font-semibold mt-0.5 truncate">
              +{liveActiveLoadedT.toFixed(2)} T on live bays
            </p>
          </div>
        </div>

        {/* 5. Current Throughput */}
        <div className="bg-white border border-gray-100 rounded-2xl px-4 py-3 shadow-sm flex items-center gap-3">
          <div className="h-11 w-11 rounded-2xl bg-blue-50 flex items-center justify-center flex-shrink-0">
            <Gauge className="h-5 w-5 text-blue-600" />
          </div>
          <div className="min-w-0">
            <p className="text-2xl font-black text-gray-900 leading-none">
              {activeThroughput > 0 ? `${activeThroughput.toFixed(1)} T/hr` : "—"}
            </p>
            <p className="text-xs font-semibold text-gray-500 mt-1 truncate">Current Throughput</p>
            <p className="text-[10px] text-gray-400 mt-0.5 truncate">Active loading rate</p>
          </div>
        </div>
      </div>

      {/* 12-Bay Grid (6 columns × 2 rows on xl+) */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
        <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-3 h-full auto-rows-fr">
          {ALL_BAYS.map((bay) => {
            const active = inProgressByBay.get(bay)
            const pendingList = pendingByBay.get(bay) ?? []
            const primary = active ?? pendingList[0] ?? null
            const bayTitle = `BAY ${bay.padStart(2, "0")}`

            if (!primary) {
              return (
                <div
                  key={bay}
                  className="bg-white/90 border border-gray-200/90 rounded-2xl p-3.5 shadow-sm flex flex-col items-center justify-between text-center min-h-[190px]"
                >
                  <div className="space-y-1.5">
                    <p className="text-sm font-black text-gray-800 tracking-wide">{bayTitle}</p>
                    <span className="inline-flex items-center px-3 py-0.5 rounded-full bg-slate-200/80 text-slate-600 text-[10px] font-bold">
                      — Inactive
                    </span>
                  </div>
                  <div className="flex flex-col items-center gap-1.5 my-auto">
                    <Warehouse className="h-8 w-8 text-slate-300" />
                    <p className="text-xs font-semibold text-slate-400">Bay Inactive</p>
                  </div>
                  <div className="h-3" />
                </div>
              )
            }

            const stage = getDoLiveStage(primary)
            const style = getDoStageStyle(stage, primary.task_type)
            const currentProd = primary.loading_task_products.find((p) => p.status === "in_progress")
            const nextProd = primary.loading_task_products.find((p) => p.status === "pending")
            const { totalT, loadedT, pct, doneCount, totalCount } = computeBayTonnage(primary)
            const displayIndex = currentProd ? Math.min(doneCount + 1, totalCount) : doneCount

            const materialTitle = currentProd
              ? currentProd.product?.name || currentProd.product?.product_code || "Material"
              : nextProd
                ? nextProd.product?.name || nextProd.product?.product_code || "Next Material"
                : "All Done"

            return (
              <button
                key={bay}
                type="button"
                onClick={() => setSelectedBayTask(primary)}
                className={`bg-white border-2 ${style.borderClass} rounded-2xl p-3.5 shadow-sm hover:shadow-md transition-all text-left flex flex-col justify-between min-h-[190px]`}
              >
                {/* Top: BAY XX + Stage Pill */}
                <div className="flex flex-col items-center text-center gap-1.5 w-full">
                  <p className="text-sm font-black text-gray-900 tracking-wide">{bayTitle}</p>
                  <span className={`inline-flex items-center gap-1 px-3 py-0.5 rounded-full text-[11px] font-bold ${style.pillClass}`}>
                    {stage === "active" && <PlayCircle className="h-3 w-3" />}
                    {stage === "paused" && <Pause className="h-3 w-3" />}
                    {stage === "pending" && <Clock className="h-3 w-3" />}
                    {style.label}
                  </span>
                </div>

                {/* Middle: Vehicle + Supervisor + Current Material */}
                <div className="space-y-1.5 w-full mt-2">
                  <div className="flex items-start gap-1.5">
                    <Truck className="h-4 w-4 text-gray-500 flex-shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-xs font-black text-gray-900 truncate leading-tight">
                        {getTaskVehicleNo(primary)}
                      </p>
                      <p className="text-[10px] text-gray-500 truncate mt-0.5">
                        Supervisor: <span className="font-semibold text-gray-700">{primary.users?.name || "—"}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-1.5">
                    <Package className="h-3.5 w-3.5 text-gray-400 flex-shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] text-gray-600 truncate leading-tight">
                        {stage === "active" ? "Current: " : stage === "paused" ? "Next: " : "First: "}
                        <strong className="text-gray-900">{materialTitle}</strong>
                      </p>
                      <p className="text-[10px] font-bold text-gray-500 text-center">
                        {displayIndex}/{totalCount}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Bottom: Tonnage % bar + Elapsed Time */}
                <div className="w-full space-y-1.5 mt-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-black text-gray-900">{pct}%</span>
                    <span className="font-bold text-gray-700 font-mono text-[10px]">
                      {loadedT.toFixed(2)} T / {totalT.toFixed(2)} T
                    </span>
                  </div>
                  <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                    <div
                      className={`h-2 rounded-full transition-all duration-300 ${style.progressBarClass}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-gray-500 pt-0.5">
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3 text-gray-400" /> Elapsed Time:
                    </span>
                    <span className="font-bold text-gray-900 font-mono">
                      {primary.started_at ? fmtCompactDuration(primary.started_at, nowMs) : "Pending"}
                    </span>
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Bay Detail Modal on Click */}
      <Dialog open={!!selectedBayTask} onOpenChange={(open) => !open && setSelectedBayTask(null)}>
        <DialogContent className="max-w-lg">
          {selectedBayTask && (() => {
            const st = getDoLiveStage(selectedBayTask)
            const stStyle = getDoStageStyle(st, selectedBayTask.task_type)
            const loaders = selectedBayTask.loading_task_assignments.map((a) => a.loaders?.name).filter(Boolean)
            const bopts = selectedBayTask.loading_task_bopt_assignments.map((b) => b.bopts?.name).filter(Boolean)
            return (
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center justify-between gap-2 pr-6">
                    <span className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-purple-600" />
                      Bay {String(selectedBayTask.bay_number ?? "—").padStart(2, "0")} · {getTaskVehicleNo(selectedBayTask)}
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${stStyle.pillClass}`}>
                      {stStyle.label}
                    </span>
                  </DialogTitle>
                </DialogHeader>
                <div className="space-y-3 text-xs">
                  <div className="bg-gray-50 rounded-xl p-3 grid grid-cols-2 gap-2">
                    <div className="flex items-center gap-1.5">
                      <Truck className="h-3.5 w-3.5 text-gray-400" />
                      <span>Type: <strong>{selectedBayTask.task_type === "unloading" ? "Unloading" : "Loading"}</strong></span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-gray-400" />
                      <span>Supervisor: <strong>{selectedBayTask.users?.name || "—"}</strong></span>
                    </div>
                    <div className="flex items-center gap-1.5 col-span-2">
                      <Users className="h-3.5 w-3.5 text-emerald-500" />
                      <span>Loaders: <strong>{loaders.join(", ") || "—"}</strong></span>
                    </div>
                    <div className="flex items-center gap-1.5 col-span-2">
                      <HardHat className="h-3.5 w-3.5 text-amber-500" />
                      <span>BOPT: <strong>{bopts.join(", ") || "—"}</strong></span>
                    </div>
                  </div>

                  <div className="border border-gray-100 rounded-xl divide-y divide-gray-100">
                    {selectedBayTask.loading_task_products.map((item) => {
                      const pName = item.product?.name || item.product?.product_code || `#${item.product_id}`
                      return (
                        <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {item.status === "completed" ? (
                              <CheckCircle className="h-4 w-4 text-green-600 flex-shrink-0" />
                            ) : item.status === "in_progress" ? (
                              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse flex-shrink-0 mx-0.5" />
                            ) : (
                              <span className="h-2.5 w-2.5 rounded-full border border-gray-300 flex-shrink-0 mx-0.5" />
                            )}
                            <div className="min-w-0">
                              <p className="font-semibold text-gray-900 truncate">{pName}</p>
                              <p className="text-[11px] text-gray-500">
                                {item.actual_quantity ?? item.planned_quantity} {item.product?.unit || "Units"}
                              </p>
                            </div>
                          </div>
                          <div className="text-right font-mono text-[11px] text-gray-600 flex-shrink-0">
                            {item.status === "completed"
                              ? `${formatShortTimeIST(item.started_at)} – ${formatShortTimeIST(item.completed_at)}`
                              : item.status === "in_progress"
                                ? `Live · ${formatElapsedSince(item.started_at, nowMs)}`
                                : "Pending"}
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setSelectedBayTask(null)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 font-semibold"
                    >
                      <X className="h-3.5 w-3.5" /> Close
                    </button>
                  </div>
                </div>
              </>
            )
          })()}
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ═════════════════════════════════════════════════════════════════════════════
// 2. FULL-PAGE 6-COLUMN OPERATIONS PERFORMANCE BOARD (TV SCREEN 2)
// ═════════════════════════════════════════════════════════════════════════════
const TWO_HOUR_SLOTS = [
  { label: "06:00 – 08:00", startH: 6, endH: 8 },
  { label: "08:00 – 10:00", startH: 8, endH: 10 },
  { label: "10:00 – 12:00", startH: 10, endH: 12 },
  { label: "12:00 – 14:00", startH: 12, endH: 14 },
  { label: "14:00 – 16:00", startH: 14, endH: 16 },
  { label: "16:00 – 18:00", startH: 16, endH: 18 },
  { label: "18:00 – 20:00", startH: 18, endH: 20 },
  { label: "20:00 – 22:00", startH: 20, endH: 22 },
  { label: "22:00 – 06:00", startH: 22, endH: 6 },
]

function parseISTDate(iso: string): Date {
  const s = iso.includes("+") || iso.endsWith("Z") ? iso : `${iso}+05:30`
  return new Date(s)
}

function getISTHour(iso: string): number | null {
  if (!iso) return null
  const d = parseISTDate(iso)
  if (Number.isNaN(d.getTime())) return null
  const hStr = d.toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false })
  return parseInt(hStr, 10)
}

function RankBadge({ index }: { index: number }) {
  if (index < 3) {
    return (
      <span className="h-5 w-5 rounded-full bg-emerald-500 text-white text-[10px] font-black flex items-center justify-center flex-shrink-0">
        {index + 1}
      </span>
    )
  }
  return (
    <span className="h-5 w-5 text-[10px] font-bold text-gray-500 flex items-center justify-center flex-shrink-0">
      {index + 1}
    </span>
  )
}

export function SpectatorPerformanceBoardView({
  tasks,
  allSups,
  allLoaders,
  allBopts,
  bayStats,
  headcounts,
  onOpenReport,
}: {
  tasks: TvCompletedTask[]
  allSups: TvPersonStat[]
  allLoaders: TvPersonStat[]
  allBopts: TvPersonStat[]
  bayStats: TvBayStat[]
  headcounts: { loaders: number; supervisors: number; bopts: number }
  onOpenReport: (name: string, type: "loaders" | "supervisors") => void
}) {
  // Top 10 Products by tonnage (using per-product active loading hours, excluding Pending/Paused gaps)
  const productMap = new Map<string, { w: number; hrs: number }>()
  for (const t of tasks) {
    const timedLogs = (t.productLogs ?? []).filter((p) => p.started_at && p.completed_at)
    if (timedLogs.length > 0) {
      for (const p of timedLogs) {
        const name = p.name || p.code || "Product"
        const wT = (p.quantity * p.unit_weight) / 1000
        const hrs = durationHours(p.started_at, p.completed_at)
        const entry = productMap.get(name) ?? { w: 0, hrs: 0 }
        entry.w += wT
        entry.hrs += hrs
        productMap.set(name, entry)
      }
      continue
    }
    const taskHrs = durationHours(t.planned_start_time, t.planned_end_time)
    for (const p of t.products) {
      const name = p.name || p.code || "Product"
      const wT = (p.quantity * p.unit_weight) / 1000
      const entry = productMap.get(name) ?? { w: 0, hrs: 0 }
      entry.w += wT
      entry.hrs += taskHrs
      productMap.set(name, entry)
    }
  }
  const topProducts = [...productMap.entries()]
    .map(([name, v]) => ({ name, w: v.w, thr: v.hrs > 0 ? v.w / v.hrs : 0 }))
    .sort((a, b) => b.w - a.w)
    .slice(0, 10)

  // 2-Hourly Output (T/hr calculated over actual active loading hours in each window)
  const currentISTHour = Number(
    new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }),
  )
  const slotStats = TWO_HOUR_SLOTS.map((slot) => {
    let tonnage = 0
    let activeHrs = 0
    for (const t of tasks) {
      const timedLogs = (t.productLogs ?? []).filter((p) => p.started_at && p.completed_at)
      if (timedLogs.length > 0) {
        for (const p of timedLogs) {
          const h = getISTHour(p.completed_at || "")
          if (h === null) continue
          const inSlot = slot.endH > slot.startH ? (h >= slot.startH && h < slot.endH) : (h >= slot.startH || h < slot.endH)
          if (inSlot) {
            tonnage += (p.quantity * p.unit_weight) / 1000
            activeHrs += durationHours(p.started_at, p.completed_at)
          }
        }
        continue
      }
      const refIso = t.planned_end_time || t.submit_time || t.planned_start_time
      const h = getISTHour(refIso)
      if (h === null) continue
      const inSlot = slot.endH > slot.startH ? (h >= slot.startH && h < slot.endH) : (h >= slot.startH || h < slot.endH)
      if (inSlot) {
        tonnage += t.products.reduce((s, p) => s + (p.quantity * p.unit_weight) / 1000, 0)
        activeHrs += durationHours(t.planned_start_time, t.planned_end_time)
      }
    }
    const isCurrent = slot.endH > slot.startH
      ? (currentISTHour >= slot.startH && currentISTHour < slot.endH)
      : (currentISTHour >= slot.startH || currentISTHour < slot.endH)
    return {
      label: slot.label,
      tonnage,
      thr: activeHrs > 0 ? tonnage / activeHrs : tonnage > 0 ? tonnage / (slot.endH > slot.startH ? 2 : 8) : 0,
      isCurrent,
    }
  })

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3 h-full min-h-0">
      {/* 1. Supervisors */}
      <div className="bg-white border border-gray-100 rounded-2xl shadow-sm flex flex-col min-h-0 overflow-hidden">
        <div className="px-3 py-2.5 border-b border-gray-100 flex items-center gap-2">
          <div className="h-8 w-8 rounded-xl bg-blue-50 flex items-center justify-center flex-shrink-0">
            <Users className="h-4 w-4 text-blue-600" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black text-gray-900">Supervisors</p>
            <span className="inline-block text-[10px] font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full">
              {headcounts.supervisors || allSups.length} ({allSups.length} Active)
            </span>
          </div>
        </div>
        <div className="px-3 py-1.5 bg-gray-50 border-b border-gray-100 grid grid-cols-12 text-[9px] font-bold text-gray-400">
          <span className="col-span-2">#</span>
          <span className="col-span-5">Supervisor</span>
          <span className="col-span-3 text-right">Tonnage</span>
          <span className="col-span-2 text-right">T/hr</span>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-gray-50">
          {allSups.slice(0, 10).map((s, i) => (
            <button
              key={s.name}
              type="button"
              onClick={() => onOpenReport(s.name, "supervisors")}
              className="w-full px-3 py-2 grid grid-cols-12 items-center text-[11px] hover:bg-blue-50/40 text-left transition-colors"
            >
              <span className="col-span-2"><RankBadge index={i} /></span>
              <span className="col-span-5 font-semibold text-gray-800 truncate pr-1">{s.name}</span>
              <span className="col-span-3 text-right font-bold text-gray-900">{s.w.toFixed(1)} T</span>
              <span className="col-span-2 text-right text-gray-600 font-medium">{s.hrs > 0 ? (s.w / s.hrs).toFixed(1) : "—"}</span>
            </button>
          ))}
          {allSups.length === 0 && <p className="p-6 text-center text-xs text-gray-400">No data</p>}
        </div>
      </div>

      {/* 2. Loaders */}
      <div className="bg-white border border-gray-100 rounded-2xl shadow-sm flex flex-col min-h-0 overflow-hidden">
        <div className="px-3 py-2.5 border-b border-gray-100 flex items-center gap-2">
          <div className="h-8 w-8 rounded-xl bg-amber-50 flex items-center justify-center flex-shrink-0">
            <HardHat className="h-4 w-4 text-amber-600" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black text-gray-900">Loaders</p>
            <span className="inline-block text-[10px] font-bold bg-amber-50 text-amber-700 px-2 py-0.5 rounded-full">
              {headcounts.loaders || allLoaders.length} ({allLoaders.length} Active)
            </span>
          </div>
        </div>
        <div className="px-3 py-1.5 bg-gray-50 border-b border-gray-100 grid grid-cols-12 text-[9px] font-bold text-gray-400">
          <span className="col-span-2">#</span>
          <span className="col-span-5">Loader</span>
          <span className="col-span-3 text-right">Tonnage</span>
          <span className="col-span-2 text-right">T/hr</span>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-gray-50">
          {allLoaders.slice(0, 10).map((l, i) => (
            <button
              key={l.name}
              type="button"
              onClick={() => onOpenReport(l.name, "loaders")}
              className="w-full px-3 py-2 grid grid-cols-12 items-center text-[11px] hover:bg-amber-50/40 text-left transition-colors"
            >
              <span className="col-span-2"><RankBadge index={i} /></span>
              <span className="col-span-5 font-semibold text-gray-800 truncate pr-1">{l.name}</span>
              <span className="col-span-3 text-right font-bold text-gray-900">{l.w.toFixed(1)} T</span>
              <span className="col-span-2 text-right text-gray-600 font-medium">{l.hrs > 0 ? (l.w / l.hrs).toFixed(1) : "—"}</span>
            </button>
          ))}
          {allLoaders.length === 0 && <p className="p-6 text-center text-xs text-gray-400">No data</p>}
        </div>
      </div>

      {/* 3. BOPT Operators */}
      <div className="bg-white border border-gray-100 rounded-2xl shadow-sm flex flex-col min-h-0 overflow-hidden">
        <div className="px-3 py-2.5 border-b border-gray-100 flex items-center gap-2">
          <div className="h-8 w-8 rounded-xl bg-purple-50 flex items-center justify-center flex-shrink-0">
            <HardHat className="h-4 w-4 text-purple-600" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black text-gray-900">BOPT Operators</p>
            <span className="inline-block text-[10px] font-bold bg-purple-50 text-purple-700 px-2 py-0.5 rounded-full">
              {headcounts.bopts || allBopts.length} ({allBopts.length} Active)
            </span>
          </div>
        </div>
        <div className="px-3 py-1.5 bg-gray-50 border-b border-gray-100 grid grid-cols-12 text-[9px] font-bold text-gray-400">
          <span className="col-span-2">#</span>
          <span className="col-span-5">Operator</span>
          <span className="col-span-3 text-right">Tonnage</span>
          <span className="col-span-2 text-right">T/hr</span>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-gray-50">
          {allBopts.slice(0, 10).map((b, i) => (
            <div
              key={b.name}
              className="px-3 py-2 grid grid-cols-12 items-center text-[11px]"
            >
              <span className="col-span-2"><RankBadge index={i} /></span>
              <span className="col-span-5 font-semibold text-gray-800 truncate pr-1">{b.name}</span>
              <span className="col-span-3 text-right font-bold text-gray-900">{b.w.toFixed(1)} T</span>
              <span className="col-span-2 text-right text-gray-600 font-medium">{b.hrs > 0 ? (b.w / b.hrs).toFixed(1) : "—"}</span>
            </div>
          ))}
          {allBopts.length === 0 && <p className="p-6 text-center text-xs text-gray-400">No data</p>}
        </div>
      </div>

      {/* 4. Bays */}
      <div className="bg-white border border-gray-100 rounded-2xl shadow-sm flex flex-col min-h-0 overflow-hidden">
        <div className="px-3 py-2.5 border-b border-gray-100 flex items-center gap-2">
          <div className="h-8 w-8 rounded-xl bg-emerald-50 flex items-center justify-center flex-shrink-0">
            <Warehouse className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black text-gray-900">Bays</p>
            <span className="inline-block text-[10px] font-bold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full">
              12 ({bayStats.length} Active)
            </span>
          </div>
        </div>
        <div className="px-3 py-1.5 bg-gray-50 border-b border-gray-100 grid grid-cols-12 text-[9px] font-bold text-gray-400">
          <span className="col-span-2">#</span>
          <span className="col-span-5">Bay</span>
          <span className="col-span-3 text-right">Tonnage</span>
          <span className="col-span-2 text-right">T/hr</span>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-gray-50">
          {bayStats
            .slice()
            .sort((a, b) => b.weightT - a.weightT)
            .slice(0, 10)
            .map((b, i) => (
              <div key={b.bay} className="px-3 py-2 grid grid-cols-12 items-center text-[11px]">
                <span className="col-span-2"><RankBadge index={i} /></span>
                <span className="col-span-5 font-semibold text-gray-800 truncate">Bay {b.bay.padStart(2, "0")}</span>
                <span className="col-span-3 text-right font-bold text-gray-900">{b.weightT.toFixed(1)} T</span>
                <span className="col-span-2 text-right text-gray-600 font-medium">{b.hrs > 0 ? (b.weightT / b.hrs).toFixed(1) : "—"}</span>
              </div>
            ))}
          {bayStats.length === 0 && <p className="p-6 text-center text-xs text-gray-400">No data</p>}
        </div>
      </div>

      {/* 5. Products */}
      <div className="bg-white border border-gray-100 rounded-2xl shadow-sm flex flex-col min-h-0 overflow-hidden">
        <div className="px-3 py-2.5 border-b border-gray-100 flex items-center gap-2">
          <div className="h-8 w-8 rounded-xl bg-fuchsia-50 flex items-center justify-center flex-shrink-0">
            <Package className="h-4 w-4 text-fuchsia-600" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black text-gray-900">Products</p>
            <span className="inline-block text-[10px] font-bold bg-fuchsia-50 text-fuchsia-700 px-2 py-0.5 rounded-full">
              {productMap.size} Loaded
            </span>
          </div>
        </div>
        <div className="px-3 py-1.5 bg-gray-50 border-b border-gray-100 grid grid-cols-12 text-[9px] font-bold text-gray-400">
          <span className="col-span-2">#</span>
          <span className="col-span-5">Product</span>
          <span className="col-span-3 text-right">Tonnage</span>
          <span className="col-span-2 text-right">T/hr</span>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-gray-50">
          {topProducts.map((p, i) => (
            <div key={p.name} className="px-3 py-2 grid grid-cols-12 items-center text-[11px]">
              <span className="col-span-2"><RankBadge index={i} /></span>
              <span className="col-span-5 font-semibold text-gray-800 truncate pr-1" title={p.name}>{p.name}</span>
              <span className="col-span-3 text-right font-bold text-gray-900">{p.w.toFixed(1)} T</span>
              <span className="col-span-2 text-right text-gray-600 font-medium">{p.thr > 0 ? p.thr.toFixed(1) : "—"}</span>
            </div>
          ))}
          {topProducts.length === 0 && <p className="p-6 text-center text-xs text-gray-400">No data</p>}
        </div>
      </div>

      {/* 6. 2-Hourly Output */}
      <div className="bg-white border border-gray-100 rounded-2xl shadow-sm flex flex-col min-h-0 overflow-hidden">
        <div className="px-3 py-2.5 border-b border-gray-100 flex items-center gap-2">
          <div className="h-8 w-8 rounded-xl bg-indigo-50 flex items-center justify-center flex-shrink-0">
            <Gauge className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black text-gray-900">2-Hourly Output</p>
            <span className="inline-block text-[10px] font-bold bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full">
              IST Intervals
            </span>
          </div>
        </div>
        <div className="px-3 py-1.5 bg-gray-50 border-b border-gray-100 grid grid-cols-12 text-[9px] font-bold text-gray-400">
          <span className="col-span-5">Time Range</span>
          <span className="col-span-4 text-right">Tonnage</span>
          <span className="col-span-3 text-right">T/hr</span>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-gray-50">
          {slotStats.map((slot) => (
            <div
              key={slot.label}
              className={`px-3 py-2.5 grid grid-cols-12 items-center text-[11px] ${
                slot.isCurrent ? "bg-indigo-50/90 font-bold text-indigo-950" : ""
              }`}
            >
              <span className="col-span-5 truncate">{slot.label}</span>
              <span className="col-span-4 text-right font-bold">
                {slot.tonnage > 0 ? `${slot.tonnage.toFixed(2)} T` : "—"}
              </span>
              <span className="col-span-3 text-right font-medium text-gray-600">
                {slot.thr > 0 ? slot.thr.toFixed(1) : "—"}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

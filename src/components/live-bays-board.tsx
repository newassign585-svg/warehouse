"use client"

import { useState, useEffect, useCallback } from "react"
import Link from "next/link"
import {
  MapPin, Truck, Users, Clock, CheckCircle, PlayCircle,
  RefreshCw, HardHat, Eye, EyeOff, ChevronRight, Pause, PauseCircle, ArrowRightLeft, Warehouse, Plus, Layers,
} from "lucide-react"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import {
  normalizeLiveDoTask,
  getTaskVehicleNo,
  getTaskDoNumbers,
  getChildDoSummaries,
  taskMatchesSearch,
  computeTaskTonnage,
  formatShortTimeIST,
  formatElapsedSince,
  getDoLiveStage,
  getDoStageStyle,
  type LiveDoTask,
} from "@/types/live-do-types"
import { computeProductEtcMinutes, formatEtcMinutes } from "@/lib/truck-types"

const ALL_BAYS = Array.from({ length: 12 }, (_, i) => String(i + 1))

export default function LiveBaysBoard({
  compact = false,
  linkToExecution = false,
  searchQuery = "",
  defaultShowAllBays = false,
  mineOnly = false,
  tasksOnly = false,
}: {
  compact?: boolean
  linkToExecution?: boolean
  searchQuery?: string
  defaultShowAllBays?: boolean
  mineOnly?: boolean
  tasksOnly?: boolean
}) {
  const supabase = createClientComponentClient()
  const [tasks, setTasks] = useState<LiveDoTask[]>([])
  const [loading, setLoading] = useState(true)
  const [showIdle, setShowIdle] = useState(defaultShowAllBays)
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const fetchLive = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const params = new URLSearchParams({ status: "planned,in_progress,on_hold" })
      if (mineOnly) params.set("mine", "true")
      if (!tasksOnly) params.set("includeRecentCompletedMinutes", "15")
      const res = await fetch(`/api/do-tasks?${params.toString()}`, { cache: "no-store" })
      if (!res.ok) return
      const data = await res.json()
      const normalized = ((data.tasks as Record<string, unknown>[]) ?? []).map(normalizeLiveDoTask)
      setTasks(normalized)
    } catch (err) {
      console.error("Failed to fetch live bay tasks:", err)
    } finally {
      setLoading(false)
    }
  }, [mineOnly, tasksOnly])

  useEffect(() => {
    fetchLive()
    const poll = setInterval(() => fetchLive(true), 25000)

    const channel = supabase
      .channel("live-bays-board")
      .on("postgres_changes", { event: "*", schema: "public", table: "loading_tasks" }, () => fetchLive(true))
      .on("postgres_changes", { event: "*", schema: "public", table: "loading_task_dos" }, () => fetchLive(true))
      .on("postgres_changes", { event: "*", schema: "public", table: "loading_task_products" }, () => fetchLive(true))
      .on("postgres_changes", { event: "*", schema: "public", table: "loading_task_product_runs" }, () => fetchLive(true))
      .subscribe()

    return () => {
      clearInterval(poll)
      supabase.removeChannel(channel)
    }
  }, [supabase, fetchLive])

  const filteredTasks = searchQuery.trim()
    ? tasks.filter((t) => taskMatchesSearch(t, searchQuery))
    : tasks

  const COMPLETED_BAY_WINDOW_MS = 15 * 60 * 1000
  const activeOrPlannedTasks = filteredTasks.filter((t) => t.status !== "completed" && t.status !== "on_hold")
  const onHoldTasks = filteredTasks.filter((t) => t.status === "on_hold")

  const activeCount = activeOrPlannedTasks.filter((t) => getDoLiveStage(t) === "active").length
  const pausedCount = activeOrPlannedTasks.filter((t) => {
    const st = getDoLiveStage(t)
    return st === "paused" || st === "handover"
  }).length
  const pendingCount = activeOrPlannedTasks.filter((t) => getDoLiveStage(t) === "pending").length
  const onHoldCount = onHoldTasks.length

  const inProgressByBay = new Map<string, LiveDoTask>()
  for (const t of activeOrPlannedTasks) {
    if (t.status === "in_progress" && t.bay_number) {
      inProgressByBay.set(t.bay_number, t)
    }
  }

  const pendingByBay = new Map<string, LiveDoTask[]>()
  for (const t of activeOrPlannedTasks) {
    if (t.status === "planned") {
      const b = t.bay_number || "Unassigned"
      const arr = pendingByBay.get(b) ?? []
      arr.push(t)
      pendingByBay.set(b, arr)
    }
  }

  const onHoldByBay = new Map<string, LiveDoTask>()
  for (const t of onHoldTasks) {
    if (t.bay_number && !onHoldByBay.has(t.bay_number)) {
      onHoldByBay.set(t.bay_number, t)
    }
  }

  const recentCompletedByBay = new Map<string, LiveDoTask>()
  for (const t of filteredTasks) {
    if (t.status === "completed" && t.bay_number && t.completed_at) {
      const compStr = t.completed_at.includes("+") || t.completed_at.endsWith("Z") ? t.completed_at : `${t.completed_at}Z`
      const compMs = new Date(compStr).getTime()
      if (!Number.isNaN(compMs) && nowMs - compMs < COMPLETED_BAY_WINDOW_MS) {
        const existing = recentCompletedByBay.get(t.bay_number)
        const existingMs = existing?.completed_at
          ? new Date(existing.completed_at.includes("+") || existing.completed_at.endsWith("Z") ? existing.completed_at : `${existing.completed_at}Z`).getTime()
          : 0
        if (!existing || compMs > existingMs) {
          recentCompletedByBay.set(t.bay_number, t)
        }
      }
    }
  }

  const displacedOnHoldTasks = onHoldTasks.filter((t) => {
    if (!t.bay_number) return true
    const hasNewer =
      inProgressByBay.has(t.bay_number) ||
      (pendingByBay.get(t.bay_number)?.length ?? 0) > 0 ||
      recentCompletedByBay.has(t.bay_number)
    return hasNewer || onHoldByBay.get(t.bay_number)?.id !== t.id
  })

  const visibleBays = showIdle
    ? ALL_BAYS
    : ALL_BAYS.filter(
        (b) =>
          inProgressByBay.has(b) ||
          (pendingByBay.get(b)?.length ?? 0) > 0 ||
          recentCompletedByBay.has(b) ||
          onHoldByBay.has(b),
      )

  const sortedTasks = [...activeOrPlannedTasks, ...onHoldTasks].sort((a, b) => {
    if (a.status !== b.status) {
      const rank = (s: string) => (s === "in_progress" ? 0 : s === "planned" ? 1 : 2)
      return rank(a.status) - rank(b.status)
    }
    return (a.bay_number ?? "").localeCompare(b.bay_number ?? "", undefined, { numeric: true })
  })

  const renderTaskCard = (primaryTask: LiveDoTask, extraPending: LiveDoTask[] = []) => {
    const bayCode = primaryTask.bay_number ? `BAY ${primaryTask.bay_number.padStart(2, "0")}` : "NO BAY"
    const stage = getDoLiveStage(primaryTask)
    const style = getDoStageStyle(stage, primaryTask.task_type)
    const isUnload = primaryTask.task_type === "unloading"
    const currentProd = primaryTask.loading_task_products.find((p) => p.status === "in_progress")
    const nextPendingProd = primaryTask.loading_task_products.find((p) => p.status === "pending")
    const doneProds = primaryTask.loading_task_products.filter((p) => p.status === "completed").length
    const totalProds = primaryTask.loading_task_products.length
    const { totalT, loadedT, pct } = computeTaskTonnage(primaryTask)
    const childDos = getChildDoSummaries(primaryTask)
    const doIndexById = new Map(childDos.map((d) => [d.do_id, d.index]))

    const loaderNames = primaryTask.loading_task_assignments.map((a) => a.loaders?.name).filter(Boolean)
    const boptNames = primaryTask.loading_task_bopt_assignments.map((b) => b.bopts?.name).filter(Boolean)

    const isMultiDo = childDos.length > 1

    const cardBody = (
      <div
        className={`${
          isMultiDo
            ? "bg-gradient-to-b from-indigo-50/70 via-white to-white border-2 border-indigo-400 ring-1 ring-indigo-100"
            : `bg-white border-2 ${style.borderClass}`
        } rounded-2xl shadow-sm overflow-hidden flex flex-col ${
          linkToExecution ? "hover:shadow-md transition-all cursor-pointer" : ""
        }`}
      >
        {/* Bay Top Bar */}
        <div className={`px-3.5 pt-3 pb-2 flex items-center justify-between gap-2 border-b ${isMultiDo ? "border-indigo-100 bg-indigo-50/40" : "border-gray-100"}`}>
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm font-black text-gray-900 tracking-tight">{bayCode}</span>
            {isMultiDo && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-extrabold">
                <Layers className="h-2.5 w-2.5" />
                {childDos.length} DOs
              </span>
            )}
          </div>

          {/* Color-coded Stage Pill */}
          <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full flex-shrink-0 ${style.pillClass}`}>
            {stage === "active" && <PlayCircle className="h-3 w-3" />}
            {stage === "paused" && <Pause className="h-3 w-3" />}
            {stage === "on_hold" && <PauseCircle className="h-3 w-3" />}
            {stage === "handover" && <ArrowRightLeft className="h-3 w-3" />}
            {stage === "pending" && <Clock className="h-3 w-3" />}
            {stage === "completed" && <CheckCircle className="h-3 w-3" />}
            {style.label}
          </span>
        </div>

        {/* Vehicle + Supervisor */}
        <div className="px-3.5 py-2.5 space-y-2.5 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Truck className="h-4 w-4 text-gray-400 flex-shrink-0" />
              <div className="min-w-0">
                <div className="flex items-center gap-1 flex-wrap">
                  <p className="text-sm font-bold text-gray-900 truncate leading-tight">
                    {getTaskVehicleNo(primaryTask)}
                  </p>
                  {getTaskDoNumbers(primaryTask).map((num) => (
                    <span key={num} className="font-mono text-[10px] font-bold bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded">
                      {num}
                    </span>
                  ))}
                </div>
                <p className="text-[11px] text-gray-500 truncate mt-0.5">
                  Supervisor: <strong className="text-gray-700">{primaryTask.users?.name || "Unclaimed"}</strong>
                </p>
              </div>
            </div>

            {primaryTask.started_at && (
              <span className="text-[11px] font-mono font-bold text-gray-700 bg-gray-100 px-2 py-0.5 rounded-md flex-shrink-0">
                {formatElapsedSince(
                  primaryTask.started_at,
                  nowMs,
                  primaryTask.status === "completed" ? primaryTask.completed_at : null,
                )}
              </span>
            )}
          </div>

          {/* Multi-DO Per-DO Live Status Strip */}
          {childDos.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {childDos.map((d) => (
                <span
                  key={d.do_id}
                  title={`${d.do_number}: ${d.doneCount}/${d.totalCount} products`}
                  className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    d.stage === "completed"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : d.stage === "active"
                        ? isUnload
                          ? "bg-orange-50 text-orange-700 border-orange-200"
                          : "bg-purple-50 text-purple-700 border-purple-200"
                        : d.stage === "partial"
                          ? "bg-amber-50 text-amber-700 border-amber-200"
                          : "bg-gray-50 text-gray-500 border-gray-200"
                  }`}
                >
                  {d.stage === "completed" ? (
                    <CheckCircle className="h-2.5 w-2.5" />
                  ) : d.stage === "active" ? (
                    <span className={`h-1.5 w-1.5 rounded-full animate-pulse ${isUnload ? "bg-orange-600" : "bg-purple-600"}`} />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-gray-300" />
                  )}
                  DO {d.index}
                  <span className="font-normal opacity-85">
                    {d.stage === "completed"
                      ? "Done"
                      : d.stage === "active"
                        ? isUnload
                          ? "Unloading"
                          : "Loading"
                        : d.stage === "partial"
                          ? "Partial"
                          : "Pending"}
                  </span>
                </span>
              ))}
            </div>
          )}

          {/* Current / Paused / Pending / Completed Material Box */}
          <div className={`rounded-xl border px-3 py-2 ${style.cardBgClass} ${style.borderClass}`}>
            {stage === "completed" ? (
              <>
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-bold uppercase tracking-wider text-violet-700">
                    Completed ({doneProds}/{totalProds} done)
                  </span>
                  <span className="text-violet-700 font-semibold">
                    {primaryTask.completed_at ? `Ended ${formatShortTimeIST(primaryTask.completed_at)}` : "Done"}
                  </span>
                </div>
                <p className="text-xs font-bold text-gray-900 mt-0.5 truncate">
                  {isUnload ? "Unloading Completed" : "Loading Completed"} · Ready for next DO
                </p>
              </>
            ) : stage === "active" && currentProd ? (
              <>
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-bold uppercase tracking-wider text-gray-600">
                    Current ({doneProds + 1}/{totalProds})
                  </span>
                  <span className="font-mono font-bold text-gray-800">
                    {formatElapsedSince(currentProd.started_at, nowMs)}
                  </span>
                </div>
                <p className="text-xs font-bold text-gray-900 mt-0.5 truncate">
                  {currentProd.product?.name || currentProd.product?.product_code || "Product"}
                </p>
                <p className="text-[11px] text-gray-600 mt-0.5 flex items-center justify-between gap-2">
                  <span>
                    {currentProd.planned_quantity} {currentProd.product?.unit || "Units"} · Started{" "}
                    {formatShortTimeIST(currentProd.started_at)}
                  </span>
                  {(() => {
                    const etc =
                      currentProd.etc_minutes ??
                      computeProductEtcMinutes(
                        currentProd.product?.unit,
                        currentProd.planned_quantity * (Number(currentProd.product?.unit_weight) || 0),
                      )
                    return etc ? (
                      <span className="font-bold text-blue-700 flex-shrink-0">ETC {formatEtcMinutes(etc)}</span>
                    ) : null
                  })()}
                </p>
              </>
            ) : stage === "paused" ? (
              <>
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-bold uppercase tracking-wider text-orange-700">
                    Paused ({doneProds}/{totalProds} done)
                  </span>
                  <span className="text-orange-700 font-semibold">Waiting next product</span>
                </div>
                <p className="text-xs font-bold text-gray-900 mt-0.5 truncate">
                  {nextPendingProd
                    ? `Next: ${nextPendingProd.product?.name || nextPendingProd.product?.product_code}`
                    : "All products stopped — ready to submit"}
                </p>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-bold uppercase tracking-wider text-blue-700">
                    Pending ({totalProds} product{totalProds !== 1 ? "s" : ""})
                  </span>
                  <span className="text-blue-700 font-semibold">Not started yet</span>
                </div>
                <p className="text-xs font-bold text-gray-900 mt-0.5 truncate">
                  First: {nextPendingProd?.product?.name || nextPendingProd?.product?.product_code || "—"}
                </p>
              </>
            )}
          </div>

          {/* Tonnage Progress Bar */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-black text-gray-900">{pct}%</span>
              <span className="font-semibold text-gray-700 font-mono text-[11px]">
                {loadedT.toFixed(2)} T / {totalT.toFixed(2)} T
              </span>
            </div>
            <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
              <div
                className={`h-1.5 rounded-full transition-all duration-300 ${style.progressBarClass}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          {/* Compact Per-Product Material Timeline */}
          <div className="divide-y divide-gray-50 border border-gray-100 rounded-xl overflow-hidden">
            {primaryTask.loading_task_products.map((item) => {
              const pName = item.product?.name || item.product?.product_code || `#${item.product_id}`
              const unit = item.product?.unit || ""
              const qty = item.actual_quantity ?? item.planned_quantity
              return (
                <div
                  key={item.id}
                  className={`px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] ${
                    item.status === "in_progress"
                      ? `${style.cardBgClass} font-semibold text-gray-900`
                      : item.status === "completed"
                        ? "bg-white text-gray-500"
                        : "bg-gray-50/40 text-gray-400"
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {item.status === "completed" ? (
                      <CheckCircle className="h-3.5 w-3.5 text-green-600 flex-shrink-0" />
                    ) : item.status === "in_progress" ? (
                      <span className={`h-2.5 w-2.5 rounded-full flex-shrink-0 mx-0.5 ${style.dotClass}`} />
                    ) : (
                      <span className="h-2.5 w-2.5 rounded-full border border-gray-300 flex-shrink-0 mx-0.5" />
                    )}
                    {childDos.length > 1 && item.do_id && doIndexById.has(item.do_id) && (
                      <span className="text-[9px] font-extrabold bg-slate-100 text-slate-600 px-1 py-0.5 rounded flex-shrink-0">
                        DO{doIndexById.get(item.do_id)}
                      </span>
                    )}
                    <span className="truncate">{pName}</span>
                    <span className="text-[10px] text-gray-400 flex-shrink-0">
                      ({qty} {unit})
                    </span>
                    {item.delay_reason && (
                      <span
                        className="text-[9px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded truncate max-w-[140px]"
                        title={`Delay: ${item.delay_reason}`}
                      >
                        {item.delay_reason}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] font-mono flex-shrink-0">
                    {item.status === "completed"
                      ? `${formatShortTimeIST(item.started_at)}–${formatShortTimeIST(item.completed_at)}`
                      : item.status === "in_progress"
                        ? formatElapsedSince(item.started_at, nowMs)
                        : "Pending"}
                  </span>
                </div>
              )
            })}
          </div>

          {/* Team Footer */}
          <div className="pt-1.5 flex items-center justify-between gap-2 border-t border-gray-100">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-gray-500 min-w-0">
              <span className="inline-flex items-center gap-1 font-semibold uppercase text-[9px] text-gray-400">
                {isUnload ? "Unload" : "Load"}
              </span>
              {loaderNames.length > 0 && (
                <span className="flex items-center gap-1 truncate">
                  <Users className="h-3 w-3 text-emerald-500 flex-shrink-0" />
                  <span className="truncate">{loaderNames.join(", ")}</span>
                </span>
              )}
              {boptNames.length > 0 && (
                <span className="flex items-center gap-1 truncate">
                  <HardHat className="h-3 w-3 text-amber-500 flex-shrink-0" />
                  <span className="truncate">{boptNames.join(", ")}</span>
                </span>
              )}
            </div>
            {linkToExecution && (
              <span className="text-[11px] font-bold text-purple-700 inline-flex items-center flex-shrink-0">
                {stage === "completed" ? "View Detail" : stage === "pending" ? "Start" : "Manage"}{" "}
                <ChevronRight className="h-3.5 w-3.5" />
              </span>
            )}
          </div>

          {/* Extra queued DOs on this same bay */}
          {extraPending.length > 0 && (
            <div className="space-y-1 pt-1">
              {extraPending.map((qTask) => {
                const qInner = (
                  <div className="bg-blue-50/70 border border-blue-200 rounded-lg px-2.5 py-1.5 text-[10px] text-blue-900 flex items-center justify-between">
                    <span>
                      Queued: <strong>{getTaskVehicleNo(qTask)}</strong>
                    </span>
                    {linkToExecution && (
                      <span className="font-bold text-blue-700 inline-flex items-center">
                        Open <ChevronRight className="h-3 w-3" />
                      </span>
                    )}
                  </div>
                )
                return linkToExecution ? (
                  <Link key={qTask.id} href={`/task-live/${qTask.id}`} className="block">
                    {qInner}
                  </Link>
                ) : (
                  <div key={qTask.id}>{qInner}</div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    )

    return linkToExecution ? (
      <Link
        key={primaryTask.id}
        href={stage === "completed" ? `/simple-task-detail/${primaryTask.id}` : `/task-live/${primaryTask.id}`}
        className="block"
      >
        {cardBody}
      </Link>
    ) : (
      <div key={primaryTask.id}>{cardBody}</div>
    )
  }

  return (
    <div className="space-y-3">
      {/* Color-Coded Stage Summary Strip */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="inline-flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold px-2.5 py-1 rounded-full">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            {activeCount} Active
          </span>
          <span className="inline-flex items-center gap-1 bg-orange-50 border border-orange-200 text-orange-700 text-[11px] font-bold px-2.5 py-1 rounded-full">
            <Pause className="h-3 w-3" />
            {pausedCount} Paused
          </span>
          <span className="inline-flex items-center gap-1 bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-bold px-2.5 py-1 rounded-full">
            <Clock className="h-3 w-3" />
            {pendingCount} Pending
          </span>
          {onHoldCount > 0 && (
            <span className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold px-2.5 py-1 rounded-full">
              <PauseCircle className="h-3 w-3" />
              {onHoldCount} On Hold
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {!tasksOnly && (
            <button
              type="button"
              onClick={() => setShowIdle((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-600 bg-white border border-gray-200 hover:bg-gray-50 px-2.5 py-1 rounded-lg"
            >
              {showIdle ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
              {showIdle ? "Active Only" : "All 12 Bays"}
            </button>
          )}
          <button
            type="button"
            onClick={() => fetchLive(true)}
            className="h-7 w-7 rounded-lg bg-white border border-gray-200 flex items-center justify-center text-gray-500 hover:bg-gray-50"
            aria-label="Refresh live bays"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Tasks-only mode (for Supervisor DOs view — renders ONLY his task cards, never empty bays) */}
      {tasksOnly ? (
        !loading && sortedTasks.length === 0 ? (
          <div className="bg-white border border-gray-100 rounded-2xl p-8 text-center shadow-sm space-y-2">
            <Truck className="h-8 w-8 text-gray-300 mx-auto" />
            <p className="text-sm font-semibold text-gray-700">No active or pending DOs</p>
            <p className="text-xs text-gray-400">
              {mineOnly
                ? "Search by Truck or DO Number above to claim and start a DO."
                : "No active or pending DOs at the moment."}
            </p>
          </div>
        ) : (
          <div className={`grid gap-3 ${compact ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1 md:grid-cols-2 xl:grid-cols-3"}`}>
            {sortedTasks.map((t) => renderTaskCard(t))}
          </div>
        )
      ) : (
        <>
          {/* Empty state */}
          {!loading && visibleBays.length === 0 && (
            <div className="bg-white border border-gray-100 rounded-2xl p-8 text-center shadow-sm">
              <MapPin className="h-8 w-8 text-gray-200 mx-auto mb-2" />
              <p className="text-sm font-semibold text-gray-700">No bays currently active or pending</p>
              <p className="text-xs text-gray-400 mt-1">
                Pending, Active, and Paused DOs will appear here in real time.
              </p>
            </div>
          )}

          {/* Displaced On Hold Vehicles Top Strip (when another DO uses their original bay) */}
          {!loading && displacedOnHoldTasks.length > 0 && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl px-3.5 py-2 flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-rose-800">
                <PauseCircle className="h-3.5 w-3.5 text-rose-600" />
                On Hold ({displacedOnHoldTasks.length}):
              </span>
              {displacedOnHoldTasks.map((ht) => (
                <Link
                  key={ht.id}
                  href={`/task-live/${ht.id}`}
                  className="inline-flex items-center gap-1.5 bg-white border border-rose-300 text-rose-900 px-2.5 py-0.5 rounded-full text-[11px] font-semibold hover:bg-rose-100/50"
                >
                  <span>{getTaskVehicleNo(ht)}</span>
                  <span className="text-rose-600 font-bold">
                    (Bay {ht.bay_number ? ht.bay_number.padStart(2, "0") : "—"} Hold)
                  </span>
                </Link>
              ))}
            </div>
          )}

          {/* 12-Bay Operations Grid */}
          {visibleBays.length > 0 && (
            <div className={`grid gap-3 ${compact ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1 md:grid-cols-2 xl:grid-cols-3"}`}>
              {visibleBays.map((bay) => {
                const active = inProgressByBay.get(bay)
                const pendingList = pendingByBay.get(bay) ?? []
                const primaryTask = active ?? pendingList[0] ?? recentCompletedByBay.get(bay) ?? onHoldByBay.get(bay) ?? null
                const extraPending = active ? pendingList : pendingList.slice(1)
                const bayCode = `BAY ${bay.padStart(2, "0")}`

                // Inactive Bay Card — 1-tap to start a DO on this bay for supervisors
                if (!primaryTask) {
                  const emptyCard = (
                    <div
                      className={`bg-white/80 border border-gray-200 rounded-2xl p-3.5 flex flex-col items-center justify-center text-center min-h-[148px] gap-2 ${
                        linkToExecution ? "hover:border-purple-300 hover:bg-purple-50/30 transition-all cursor-pointer group" : ""
                      }`}
                    >
                      <p className="text-xs font-black tracking-wide text-gray-700">{bayCode}</p>
                      <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-600 text-[10px] font-bold px-2.5 py-0.5 rounded-full">
                        — Available
                      </span>
                      <Warehouse className="h-6 w-6 text-slate-300 mt-0.5 group-hover:text-purple-400 transition-colors" />
                      {linkToExecution ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-600">
                          <Plus className="h-3 w-3" /> Start DO on {bayCode}
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-slate-400">Bay Inactive</span>
                      )}
                    </div>
                  )
                  return linkToExecution ? (
                    <Link key={bay} href={`/simple-loading-task?bay=${bay}`} className="block">
                      {emptyCard}
                    </Link>
                  ) : (
                    <div key={bay}>{emptyCard}</div>
                  )
                }

                return renderTaskCard(primaryTask, extraPending)
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}

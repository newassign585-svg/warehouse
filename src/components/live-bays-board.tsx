"use client"

import { useState, useEffect, useCallback } from "react"
import Link from "next/link"
import {
  MapPin, Truck, Users, Package, Clock, CheckCircle, PlayCircle,
  RefreshCw, Radio, User, HardHat, Eye, EyeOff, ChevronRight,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import {
  normalizeLiveDoTask,
  getTaskVehicleNo,
  formatShortTimeIST,
  formatElapsedSince,
  type LiveDoTask,
} from "@/types/live-do-types"

const ALL_BAYS = Array.from({ length: 12 }, (_, i) => String(i + 1))

export default function LiveBaysBoard({
  compact = false,
  linkToExecution = false,
  searchQuery = "",
}: {
  compact?: boolean
  linkToExecution?: boolean
  searchQuery?: string
}) {
  const supabase = createClientComponentClient()
  const [tasks, setTasks] = useState<LiveDoTask[]>([])
  const [loading, setLoading] = useState(true)
  const [showIdle, setShowIdle] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const fetchLive = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await fetch("/api/do-tasks?status=planned,in_progress", { cache: "no-store" })
      if (!res.ok) return
      const data = await res.json()
      const normalized = ((data.tasks as Record<string, unknown>[]) ?? []).map(normalizeLiveDoTask)
      setTasks(normalized)
    } catch (err) {
      console.error("Failed to fetch live bay tasks:", err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchLive()
    const poll = setInterval(() => fetchLive(true), 25000)

    const channel = supabase
      .channel("live-bays-board")
      .on("postgres_changes", { event: "*", schema: "public", table: "loading_tasks" }, () => fetchLive(true))
      .on("postgres_changes", { event: "*", schema: "public", table: "loading_task_products" }, () => fetchLive(true))
      .subscribe()

    return () => {
      clearInterval(poll)
      supabase.removeChannel(channel)
    }
  }, [supabase, fetchLive])

  const q = searchQuery.trim().toLowerCase()
  const filteredTasks = q
    ? tasks.filter(
        (t) =>
          getTaskVehicleNo(t).toLowerCase().includes(q) ||
          (t.do_master?.do_number ?? "").toLowerCase().includes(q) ||
          (t.do_master?.physical_do_number ?? "").toLowerCase().includes(q) ||
          (t.bay_number ?? "").toLowerCase().includes(q) ||
          (t.users?.name ?? "").toLowerCase().includes(q),
      )
    : tasks

  const activeTasks = filteredTasks.filter((t) => t.status === "in_progress")
  const plannedTasks = filteredTasks.filter((t) => t.status === "planned")

  const activeByBay = new Map<string, LiveDoTask>()
  for (const t of activeTasks) {
    if (t.bay_number) activeByBay.set(t.bay_number, t)
  }

  const queuedByBay = new Map<string, LiveDoTask[]>()
  for (const t of plannedTasks) {
    const b = t.bay_number || "Unassigned"
    const arr = queuedByBay.get(b) ?? []
    arr.push(t)
    queuedByBay.set(b, arr)
  }

  const visibleBays = showIdle
    ? ALL_BAYS
    : ALL_BAYS.filter((b) => activeByBay.has(b) || (queuedByBay.get(b)?.length ?? 0) > 0)

  return (
    <div className="space-y-3">
      {/* Header strip */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold px-2.5 py-1 rounded-full">
            <Radio className="h-3 w-3 animate-pulse" />
            {activeTasks.length} Live Bay{activeTasks.length !== 1 ? "s" : ""}
          </span>
          <span className="inline-flex items-center gap-1 bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-semibold px-2.5 py-1 rounded-full">
            <Clock className="h-3 w-3" />
            {plannedTasks.length} Queued DO{plannedTasks.length !== 1 ? "s" : ""}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowIdle((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-600 bg-white border border-gray-200 hover:bg-gray-50 px-2.5 py-1 rounded-lg"
          >
            {showIdle ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
            {showIdle ? "Hide Idle" : "All 12 Bays"}
          </button>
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

      {/* Empty state when nothing active/queued and idle bays hidden */}
      {!loading && visibleBays.length === 0 && (
        <div className="bg-white border border-gray-100 rounded-2xl p-8 text-center shadow-sm">
          <MapPin className="h-8 w-8 text-gray-200 mx-auto mb-2" />
          <p className="text-sm font-semibold text-gray-700">No bays currently active</p>
          <p className="text-xs text-gray-400 mt-1">
            When a Loading Supervisor creates a DO or starts a product on a bay, it will appear here live.
          </p>
        </div>
      )}

      {/* Bay Cards Grid */}
      {visibleBays.length > 0 && (
        <div className={`grid gap-3 ${compact ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1 md:grid-cols-2 xl:grid-cols-3"}`}>
          {visibleBays.map((bay) => {
            const active = activeByBay.get(bay)
            const queued = queuedByBay.get(bay) ?? []
            const isLive = !!active

            if (!active && queued.length === 0) {
              return (
                <div
                  key={bay}
                  className="bg-white/70 border border-dashed border-gray-200 rounded-2xl px-4 py-3 flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <div className="h-7 w-7 rounded-lg bg-gray-100 flex items-center justify-center text-xs font-bold text-gray-500">
                      {bay}
                    </div>
                    <span className="text-xs font-semibold text-gray-500">Bay {bay}</span>
                  </div>
                  <span className="text-[11px] text-gray-400 font-medium">Idle</span>
                </div>
              )
            }

            if (!active) {
              // Only queued DOs waiting on this bay
              return (
                <div key={bay} className="bg-white border border-amber-200 rounded-2xl p-3.5 shadow-sm space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="h-7 w-7 rounded-lg bg-amber-100 text-amber-800 text-xs font-black flex items-center justify-center">
                        B{bay}
                      </span>
                      <span className="text-xs font-bold text-gray-800">Bay {bay}</span>
                    </div>
                    <Badge className="bg-amber-100 text-amber-800 border-0 text-[10px]">
                      {queued.length} Queued
                    </Badge>
                  </div>
                  {queued.map((q) => {
                    const inner = (
                      <div className={`bg-amber-50/50 border border-amber-100 rounded-xl p-2.5 text-xs space-y-1 ${
                        linkToExecution ? "hover:bg-amber-100/60 hover:border-amber-300 transition-colors" : ""
                      }`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-gray-900">
                            {q.do_master?.do_number || "DO"} · {getTaskVehicleNo(q)}
                          </span>
                          <span className="text-[10px] font-semibold text-amber-700 uppercase">
                            {q.task_type}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <p className="text-[11px] text-gray-500">
                            {q.loading_task_products.length} product(s) · {q.users?.name || "Supervisor"}
                          </p>
                          {linkToExecution && (
                            <span className="text-[11px] font-bold text-purple-700 inline-flex items-center">
                              Start <ChevronRight className="h-3.5 w-3.5" />
                            </span>
                          )}
                        </div>
                      </div>
                    )
                    return linkToExecution ? (
                      <Link key={q.id} href={`/task-live/${q.id}`} className="block">
                        {inner}
                      </Link>
                    ) : (
                      <div key={q.id}>{inner}</div>
                    )
                  })}
                </div>
              )
            }

            // Active LIVE Bay Card
            const isUnload = active.task_type === "unloading"
            const currentProd = active.loading_task_products.find((p) => p.status === "in_progress")
            const doneProds = active.loading_task_products.filter((p) => p.status === "completed").length
            const totalProds = active.loading_task_products.length
            const loaderNames = active.loading_task_assignments.map((a) => a.loaders?.name).filter(Boolean)
            const boptNames = active.loading_task_bopt_assignments.map((b) => b.bopts?.name).filter(Boolean)

            const cardContent = (
              <div
                className={`bg-white border-2 border-emerald-400 rounded-2xl shadow-sm overflow-hidden flex flex-col ${
                  linkToExecution ? "hover:shadow-md hover:border-emerald-500 transition-all cursor-pointer" : ""
                }`}
              >
                {/* Bay Header */}
                <div className="bg-emerald-600 px-3.5 py-2.5 text-white flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="h-7 px-2 rounded-lg bg-white/20 text-xs font-black flex items-center justify-center flex-shrink-0">
                      Bay {bay}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {active.do_master?.do_number && (
                          <span className="text-xs font-black truncate">{active.do_master.do_number}</span>
                        )}
                        {active.do_master?.physical_do_number && (
                          <span className="text-[10px] font-semibold bg-white/15 px-1.5 py-0.5 rounded">
                            {active.do_master.physical_do_number}
                          </span>
                        )}
                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase ${
                          isUnload ? "bg-orange-500 text-white" : "bg-white/20 text-white"
                        }`}>
                          {isUnload ? "Unload" : "Load"}
                        </span>
                      </div>
                      <p className="text-[11px] text-emerald-100 flex items-center gap-1 truncate">
                        <Truck className="h-3 w-3 flex-shrink-0" />
                        {getTaskVehicleNo(active)}
                      </p>
                    </div>
                  </div>

                  <div className="text-right flex-shrink-0">
                    <div className="inline-flex items-center gap-1 bg-white/20 px-2 py-0.5 rounded-full text-[10px] font-bold">
                      <span className="h-1.5 w-1.5 rounded-full bg-red-400 animate-pulse" />
                      LIVE
                    </div>
                    <p className="text-[11px] font-mono font-bold mt-0.5">
                      {formatElapsedSince(active.started_at, nowMs)}
                    </p>
                  </div>
                </div>

                {/* Currently Loading Product Highlight */}
                <div className="p-3 space-y-2.5 flex-1">
                  {currentProd ? (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 flex items-center gap-1">
                          <PlayCircle className="h-3 w-3" /> Currently {isUnload ? "Unloading" : "Loading"}
                        </span>
                        <span className="text-xs font-mono font-black text-emerald-900">
                          {formatElapsedSince(currentProd.started_at, nowMs)}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-gray-900 mt-1">
                        {currentProd.product?.name || currentProd.product?.product_code || "Product"}
                      </p>
                      <div className="flex items-center justify-between text-[11px] text-emerald-800 mt-0.5">
                        <span>
                          {currentProd.planned_quantity} {currentProd.product?.unit || "Units"}
                          {currentProd.product?.unit_weight
                            ? ` · ${((currentProd.planned_quantity * currentProd.product.unit_weight) / 1000).toFixed(2)} T`
                            : ""}
                        </span>
                        <span>Started {formatShortTimeIST(currentProd.started_at)}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-xs text-amber-800 font-medium">
                      DO active — waiting for supervisor to start next product ({doneProds}/{totalProds} done)
                    </div>
                  )}

                  {/* Per-product timeline */}
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider flex items-center justify-between">
                      <span className="flex items-center gap-1"><Package className="h-3 w-3" /> Materials</span>
                      <span>{doneProds}/{totalProds} done</span>
                    </p>
                    <div className="divide-y divide-gray-50 border border-gray-100 rounded-xl overflow-hidden">
                      {active.loading_task_products.map((item) => {
                        const pName = item.product?.name || item.product?.product_code || `#${item.product_id}`
                        const unit = item.product?.unit || ""
                        const qty = item.actual_quantity ?? item.planned_quantity
                        return (
                          <div
                            key={item.id}
                            className={`px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] ${
                              item.status === "in_progress"
                                ? "bg-emerald-50/60 font-semibold text-gray-900"
                                : item.status === "completed"
                                  ? "bg-white text-gray-500"
                                  : "bg-gray-50/40 text-gray-400"
                            }`}
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              {item.status === "completed" ? (
                                <CheckCircle className="h-3.5 w-3.5 text-green-600 flex-shrink-0" />
                              ) : item.status === "in_progress" ? (
                                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse flex-shrink-0 mx-0.5" />
                              ) : (
                                <span className="h-2.5 w-2.5 rounded-full border border-gray-300 flex-shrink-0 mx-0.5" />
                              )}
                              <span className="truncate">{pName}</span>
                              <span className="text-[10px] text-gray-400 flex-shrink-0">
                                ({qty} {unit})
                              </span>
                            </div>

                            <span className="text-[10px] font-mono flex-shrink-0">
                              {item.status === "completed"
                                ? `${formatShortTimeIST(item.started_at)}–${formatShortTimeIST(item.completed_at)}`
                                : item.status === "in_progress"
                                  ? formatElapsedSince(item.started_at, nowMs)
                                  : "Queued"}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  {/* Team footer */}
                  <div className="pt-1.5 flex items-center justify-between gap-2 border-t border-gray-100">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-gray-500 min-w-0">
                      {active.users?.name && (
                        <span className="flex items-center gap-1">
                          <User className="h-3 w-3 text-violet-500" /> {active.users.name}
                        </span>
                      )}
                      {loaderNames.length > 0 && (
                        <span className="flex items-center gap-1">
                          <Users className="h-3 w-3 text-emerald-500" /> {loaderNames.join(", ")}
                        </span>
                      )}
                      {boptNames.length > 0 && (
                        <span className="flex items-center gap-1">
                          <HardHat className="h-3 w-3 text-amber-500" /> {boptNames.join(", ")}
                        </span>
                      )}
                    </div>
                    {linkToExecution && (
                      <span className="text-[11px] font-bold text-emerald-700 inline-flex items-center flex-shrink-0">
                        Manage <ChevronRight className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </div>

                  {queued.length > 0 && (
                    <div className="bg-amber-50 rounded-lg px-2.5 py-1.5 text-[10px] text-amber-800">
                      Next queued on Bay {bay}:{" "}
                      <strong>{queued.map((q) => q.do_master?.do_number || getTaskVehicleNo(q)).join(", ")}</strong>
                    </div>
                  )}
                </div>

                {!isLive && null}
              </div>
            )

            return linkToExecution ? (
              <Link key={bay} href={`/task-live/${active.id}`} className="block">
                {cardContent}
              </Link>
            ) : (
              <div key={bay}>{cardContent}</div>
            )
          })}
        </div>
      )}
    </div>
  )
}

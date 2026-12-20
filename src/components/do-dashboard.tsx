"use client"

import { useState, useEffect, useCallback, useMemo, Suspense } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import {
  RotateCcw, Plus, Search, X, Truck, Package, Clock,
  CheckCircle, PauseCircle, PlayCircle, Pencil, Trash2, Eye,
  Loader2, AlertTriangle, Layers, ArrowUpFromLine, ArrowDownToLine, FileCheck,
} from "lucide-react"
import DashboardHeader from "@/components/dashboard-header"
import DoSupervisorNav, {
  readDoSupNavMemory,
  writeDoSupNavMemory,
} from "@/components/do-supervisor-nav"
import Sidebar from "@/components/sidebar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { getCurrentOperationalDate, getISTGreeting } from "@/lib/utils"
import { useUser } from "@/lib/user-context"
import {
  normalizeLiveDoTask,
  getTaskVehicleNo,
  getTaskDoNumbers,
  taskMatchesSearch,
  getDoLiveStage,
  getDoStageStyle,
  computeTaskTonnage,
  formatShortTimeIST,
  type LiveDoTask,
} from "@/types/live-do-types"

type DoPoolFilter = "all" | "unclaimed" | "active" | "on_hold" | "pending_invoice" | "completed"

function DODashboardContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user } = useUser()
  const supabase = createClientComponentClient()

  const [dateFilter, setDateFilter] = useState<string>(
    () => searchParams.get("date") ?? getCurrentOperationalDate(),
  )
  const [tasks, setTasks] = useState<LiveDoTask[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [operationFilter, setOperationFilter] = useState<"loaded" | "unloaded">("loaded")
  const [statusFilter, setStatusFilter] = useState<DoPoolFilter>("all")
  const [invoiceSubTab, setInvoiceSubTab] = useState<"pending" | "signed">("pending")
  const [memoryHydrated, setMemoryHydrated] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<LiveDoTask | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [signingId, setSigningId] = useState<number | null>(null)

  const rawTab = searchParams.get("tab")
  const mobileTab: "home" | "dos" | "invoices" =
    rawTab === "dos" ? "dos" : rawTab === "invoices" ? "invoices" : "home"

  const goToMobileTab = useCallback(
    (
      nextTab: "home" | "dos" | "invoices",
      opts?: { op?: "loaded" | "unloaded"; status?: DoPoolFilter; invoiceView?: "pending" | "signed" },
    ) => {
      if (opts?.op) setOperationFilter(opts.op)
      if (opts?.status) setStatusFilter(opts.status)
      if (opts?.invoiceView) setInvoiceSubTab(opts.invoiceView)
      writeDoSupNavMemory({
        tab: nextTab,
        date: dateFilter,
        op: opts?.op ?? operationFilter,
        status: opts?.status ?? statusFilter,
        invoiceView: opts?.invoiceView ?? invoiceSubTab,
      })
      const params = new URLSearchParams(searchParams.toString())
      if (nextTab === "home") params.delete("tab")
      else params.set("tab", nextTab)
      if (dateFilter) params.set("date", dateFilter)
      const qs = params.toString()
      router.replace(qs ? `/dashboard?${qs}` : "/dashboard", { scroll: false })
    },
    [router, searchParams, dateFilter, operationFilter, statusFilter, invoiceSubTab],
  )

  const syncDateParam = useCallback(
    (newDate: string) => {
      setDateFilter(newDate)
      writeDoSupNavMemory({ date: newDate })
      const params = new URLSearchParams(searchParams.toString())
      if (newDate) params.set("date", newDate)
      else params.delete("date")
      router.replace(`/dashboard?${params.toString()}`, { scroll: false })
    },
    [router, searchParams],
  )

  const loadTasks = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const qs = dateFilter
        ? `/api/do-tasks?status=all&date=${encodeURIComponent(dateFilter)}&includeOpen=true`
        : `/api/do-tasks?status=all`
      const res = await fetch(qs, { cache: "no-store" })
      if (!res.ok) return
      const data = await res.json()
      setTasks(((data.tasks as Record<string, unknown>[]) ?? []).map(normalizeLiveDoTask))
    } catch (err) {
      console.error("Failed to fetch DO Supervisor tasks:", err)
    } finally {
      if (!silent) setLoading(false)
    }
  }, [dateFilter])

  useEffect(() => {
    loadTasks(false)
    const poll = setInterval(() => loadTasks(true), 20000)
    const channel = supabase
      .channel("do-supervisor-dashboard-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "loading_tasks" }, () => loadTasks(true))
      .on("postgres_changes", { event: "*", schema: "public", table: "loading_task_dos" }, () => loadTasks(true))
      .on("postgres_changes", { event: "*", schema: "public", table: "loading_task_products" }, () => loadTasks(true))
      .subscribe()
    return () => {
      clearInterval(poll)
      supabase.removeChannel(channel)
    }
  }, [loadTasks, supabase])

  const { loadedTasks, unloadedTasks } = useMemo(() => {
    const loaded: LiveDoTask[] = []
    const unloaded: LiveDoTask[] = []
    for (const t of tasks) {
      if (t.task_type === "unloading") unloaded.push(t)
      else loaded.push(t)
    }
    return { loadedTasks: loaded, unloadedTasks: unloaded }
  }, [tasks])

  const activePool = operationFilter === "loaded" ? loadedTasks : unloadedTasks

  const counts = useMemo(() => {
    const unclaimed = activePool.filter((t) => t.status === "planned" && t.supervisor_id === null).length
    const active = activePool.filter(
      (t) => t.status === "in_progress" || (t.status === "planned" && t.supervisor_id !== null),
    ).length
    const onHold = activePool.filter((t) => t.status === "on_hold").length
    const pendingInvoice = loadedTasks.filter(
      (t) => t.status === "completed" && !t.invoice_signed,
    ).length
    const signedInvoice = loadedTasks.filter(
      (t) => t.status === "completed" && t.invoice_signed,
    ).length
    const completed = activePool.filter((t) => t.status === "completed").length
    const plannedT = activePool.reduce((sum, t) => {
      const base = computeTaskTonnage(t).totalT
      if (operationFilter === "loaded") {
        return sum + Math.max(0, base - (t.linked_unloaded_tonnes ?? 0))
      }
      return sum + base
    }, 0)
    return {
      all: activePool.length,
      unclaimed,
      active,
      onHold,
      pendingInvoice,
      signedInvoice,
      completed,
      plannedT,
    }
  }, [activePool, loadedTasks, operationFilter])

  useEffect(() => {
    const mem = readDoSupNavMemory()
    if (searchParams.get("date") === null && mem.date !== undefined) {
      setDateFilter(mem.date)
    }
    if (mem.op) setOperationFilter(mem.op)
    if (mem.status) setStatusFilter(mem.status as DoPoolFilter)
    if (mem.invoiceView) setInvoiceSubTab(mem.invoiceView)
    setMemoryHydrated(true)
    // Only restore saved navigation memory once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!memoryHydrated) return
    writeDoSupNavMemory({
      tab: mobileTab,
      date: dateFilter,
      op: operationFilter,
      status: statusFilter,
      invoiceView: invoiceSubTab,
      pendingInvoiceCount: counts.pendingInvoice,
    })
  }, [memoryHydrated, mobileTab, dateFilter, operationFilter, statusFilter, invoiceSubTab, counts.pendingInvoice])

  const invoiceFilteredTasks = useMemo(() => {
    return loadedTasks.filter((t) => {
      if (t.status !== "completed") return false
      if (invoiceSubTab === "pending" && t.invoice_signed) return false
      if (invoiceSubTab === "signed" && !t.invoice_signed) return false
      return taskMatchesSearch(t, searchQuery)
    })
  }, [loadedTasks, invoiceSubTab, searchQuery])

  const filteredTasks = useMemo(() => {
    return activePool.filter((t) => {
      if (statusFilter === "unclaimed" && !(t.status === "planned" && t.supervisor_id === null)) return false
      if (
        statusFilter === "active" &&
        !(t.status === "in_progress" || (t.status === "planned" && t.supervisor_id !== null))
      ) {
        return false
      }
      if (statusFilter === "on_hold" && t.status !== "on_hold") return false
      if (
        statusFilter === "pending_invoice" &&
        !(t.status === "completed" && t.task_type !== "unloading" && !t.invoice_signed)
      ) {
        return false
      }
      if (statusFilter === "completed" && t.status !== "completed") return false
      return taskMatchesSearch(t, searchQuery)
    })
  }, [activePool, statusFilter, searchQuery])

  const handleSignInvoice = async (taskId: number) => {
    setSigningId(taskId)
    try {
      const res = await fetch(`/api/do-tasks/${taskId}/sign-invoice`, { method: "POST" })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(data.error || "Failed to sign invoice")
        return
      }
      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? { ...t, invoice_signed: true, invoice_signed_at: data.invoice_signed_at ?? new Date().toISOString() }
            : t,
        ),
      )
    } finally {
      setSigningId(null)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    setDeleteError(null)
    try {
      const res = await fetch(`/api/tickets/${deleteTarget.id}`, { method: "DELETE" })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setDeleteError(data.error || "Failed to delete DO")
        return
      }
      setTasks((prev) => prev.filter((t) => t.id !== deleteTarget.id))
      setDeleteTarget(null)
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Failed to delete DO")
    } finally {
      setDeleting(false)
    }
  }

  const greeting = getISTGreeting()

  const renderDoCard = (task: LiveDoTask) => {
    const isUnclaimed = task.status === "planned" && task.supervisor_id === null
    const stage = getDoLiveStage(task)
    const style = getDoStageStyle(stage, task.task_type)
    const { totalT, loadedT, pct } = computeTaskTonnage(task)
    const doNumbers = getTaskDoNumbers(task)
    const vehicle = getTaskVehicleNo(task)
    const isUnload = task.task_type === "unloading"
    const linkedUnloads = !isUnload ? (task.linked_unloads ?? []) : []
    const unloadedT = !isUnload ? (task.linked_unloaded_tonnes ?? 0) : 0
    const hasPendingUnload = linkedUnloads.some((u) => u.status !== "completed")
    const baseActualOrPlannedT = task.status === "completed" ? loadedT || totalT : totalT
    const netT = !isUnload ? Math.max(0, baseActualOrPlannedT - unloadedT) : totalT
    const needsInvoiceSign = task.status === "completed" && !isUnload && !task.invoice_signed

    return (
      <div
        key={task.id}
        className={`bg-white border-2 ${isUnclaimed ? "border-blue-200" : style.borderClass} rounded-2xl p-3.5 sm:p-4 shadow-sm flex flex-col justify-between gap-3 min-w-0 w-full overflow-hidden`}
      >
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1 flex-wrap">
                {doNumbers.map((num) => (
                  <span
                    key={num}
                    className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded-md border ${
                      isUnload
                        ? "bg-orange-50 text-orange-800 border-orange-200"
                        : "bg-blue-50 text-blue-700 border-blue-200"
                    }`}
                  >
                    {isUnload ? `Ref DO: ${num}` : `DO: ${num}`}
                  </span>
                ))}
                {task.truck_type && (
                  <span className="text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200 px-1.5 py-0.5 rounded">
                    {task.truck_type}
                  </span>
                )}
                <Badge
                  className={`text-[10px] px-1.5 py-0 border ${
                    isUnload
                      ? "bg-orange-50 text-orange-700 border-orange-200"
                      : "bg-purple-50 text-purple-700 border-purple-200"
                  }`}
                >
                  {isUnload ? (
                    <><ArrowDownToLine className="h-2.5 w-2.5 mr-0.5" /> Unloading</>
                  ) : (
                    <><ArrowUpFromLine className="h-2.5 w-2.5 mr-0.5" /> Loading</>
                  )}
                </Badge>
              </div>
              <p className="text-base font-black text-gray-900 mt-1.5 truncate">{vehicle}</p>
            </div>

            {isUnclaimed ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-blue-100 text-blue-800 flex-shrink-0">
                <Clock className="h-3 w-3" /> Unclaimed
              </span>
            ) : task.status === "on_hold" ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-rose-600 text-white flex-shrink-0">
                <PauseCircle className="h-3 w-3" /> On Hold
              </span>
            ) : (
              <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full flex-shrink-0 ${style.pillClass}`}>
                {style.label}
              </span>
            )}
          </div>

          <div className="bg-gray-50 rounded-xl px-3 py-2 text-xs flex items-center justify-between gap-2">
            {isUnclaimed ? (
              <span className="text-blue-700 font-medium">
                Waiting for Loading Supervisor to claim &amp; pick Bay
              </span>
            ) : (
              <>
                <span className="text-gray-700 truncate">
                  LS: <strong>{task.users?.name || "Assigned"}</strong>
                </span>
                <span className="font-bold text-gray-900 flex-shrink-0">
                  {task.bay_number ? `Bay ${task.bay_number}` : "Bay pending"}
                </span>
              </>
            )}
          </div>

          <div className="space-y-1 text-xs">
            {task.loading_task_products.slice(0, 3).map((item) => {
              const baseQty =
                item.actual_quantity !== null && item.actual_quantity > 0
                  ? item.actual_quantity
                  : item.planned_quantity
              const unlQty = !isUnload ? (task.unloaded_by_product?.[item.product_id] ?? 0) : 0
              const presentQty = Math.max(0, baseQty - unlQty)
              return (
                <div key={item.id} className="space-y-0.5">
                  <div className="flex items-center justify-between gap-2 text-gray-700">
                    <span className="truncate font-medium">
                      {item.product?.name || item.product?.product_code || `Product #${item.product_id}`}
                    </span>
                    <span className="font-mono text-[11px] font-semibold flex-shrink-0">
                      {unlQty > 0 ? (
                        <>
                          <span className="text-emerald-700 font-bold">{presentQty}</span>{" "}
                          {item.product?.unit || ""}{" "}
                          <span className="text-[10px] text-orange-600">
                            ({baseQty}−{unlQty})
                          </span>
                        </>
                      ) : (
                        <>
                          {item.actual_quantity !== null && item.actual_quantity > 0
                            ? `${item.actual_quantity}/${item.planned_quantity}`
                            : item.planned_quantity}{" "}
                          {item.product?.unit || ""}
                        </>
                      )}
                    </span>
                  </div>
                  {item.delay_reason && (
                    <p className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 inline-block font-medium">
                      Delay: {item.delay_reason}
                    </p>
                  )}
                </div>
              )
            })}
            {task.loading_task_products.length > 3 && (
              <p className="text-[11px] text-gray-400">
                +{task.loading_task_products.length - 3} more item(s) across {doNumbers.length} DO(s)
              </p>
            )}
          </div>

          {!isUnclaimed && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-gray-600">
                <span>{!isUnload && unloadedT > 0 ? "Present on Truck (Net)" : "Progress"}</span>
                <span className="font-mono font-semibold">
                  {!isUnload && unloadedT > 0
                    ? `${netT.toFixed(2)} T net (of ${baseActualOrPlannedT.toFixed(2)} T)`
                    : `${loadedT.toFixed(2)} T / ${totalT.toFixed(2)} T (${pct}%)`}
                </span>
              </div>
              <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${style.progressBarClass}`}
                  style={{
                    width: `${
                      !isUnload && unloadedT > 0 && baseActualOrPlannedT > 0
                        ? Math.min(100, Math.round((netT / baseActualOrPlannedT) * 100))
                        : pct
                    }%`,
                  }}
                />
              </div>
            </div>
          )}

          {isUnload && task.unload_reason && (
            <div className="bg-orange-50 border border-orange-100 rounded-lg px-2.5 py-1.5 text-[11px] text-orange-900">
              <strong>Unload Reason:</strong> {task.unload_reason}
            </div>
          )}

          {!isUnload && linkedUnloads.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 text-[11px] text-amber-950 space-y-0.5">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 font-semibold">
                <span>Loaded: {baseActualOrPlannedT.toFixed(2)} T</span>
                <span className="text-orange-700">Unloaded: -{unloadedT.toFixed(2)} T</span>
                <span className="text-emerald-700 font-bold">Net: {netT.toFixed(2)} T</span>
              </div>
              {hasPendingUnload && (
                <p className="text-[10px] text-orange-700 font-medium">
                  Unloading in progress/pending — finish unloading before signing invoice.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="pt-2.5 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-gray-400">
            {task.created_at ? `Created ${formatShortTimeIST(task.created_at)}` : `${totalT.toFixed(2)} T`}
          </span>

          {isUnclaimed ? (
            <div className="flex items-center gap-1.5">
              <Link href={`/edit-task/${task.id}`}>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-violet-50 text-violet-700 hover:bg-violet-100"
                >
                  <Pencil className="h-3 w-3" /> Edit
                </button>
              </Link>
              <button
                type="button"
                onClick={() => {
                  setDeleteError(null)
                  setDeleteTarget(task)
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100"
              >
                <Trash2 className="h-3 w-3" /> Delete
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 flex-wrap">
              {needsInvoiceSign ? (
                hasPendingUnload ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">
                    Unload Pending
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={signingId === task.id}
                    onClick={() => handleSignInvoice(task.id)}
                    className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <FileCheck className="h-3.5 w-3.5" />
                    {signingId === task.id ? "Signing…" : `Sign Invoice (${netT.toFixed(2)} T)`}
                  </button>
                )
              ) : task.status === "completed" && !isUnload && task.invoice_signed ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <FileCheck className="h-3 w-3" /> Dispatched ({netT.toFixed(2)} T)
                </span>
              ) : null}
              <Link href={`/simple-task-detail/${task.id}?view=overview`}>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100"
                >
                  <Eye className="h-3.5 w-3.5" /> View Details
                </button>
              </Link>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen bg-gray-50 overflow-x-hidden max-w-full">
      <Sidebar />
      <main className="flex-1 min-w-0 max-w-full overflow-x-hidden pb-24 md:pb-8">
        <div className="sticky top-0 z-30 bg-white border-b border-gray-200 shadow-sm">
          <DashboardHeader title="DO Dashboard" />
        </div>

        <div className="max-w-6xl mx-auto p-3 sm:p-6 space-y-3.5 sm:space-y-5 min-w-0">
          {/* Greeting + Date + Desktop Create CTA (Mobile shows on Home tab only) */}
          <div
            className={`bg-white border border-gray-200 rounded-2xl p-4 shadow-sm flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
              mobileTab === "home" ? "flex" : "hidden md:flex"
            }`}
          >
            <div>
              <h2 className="text-lg font-extrabold text-gray-900 leading-tight">
                {greeting}, {user?.name || "DO Supervisor"}
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                DO Supervisor · Manage dispatches, unloading &amp; invoices
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => syncDateParam(e.target.value)}
                className="border border-gray-300 rounded-xl px-3 py-2 text-xs font-medium bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                style={{ colorScheme: "light" }}
              />
              {dateFilter ? (
                <button
                  type="button"
                  onClick={() => syncDateParam("")}
                  className="inline-flex items-center gap-1 text-xs font-medium text-gray-600 hover:text-gray-900 px-2.5 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> All Dates
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => syncDateParam(getCurrentOperationalDate())}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-800 px-2.5 py-2 rounded-xl border border-blue-200 bg-blue-50"
                >
                  Today
                </button>
              )}

              <Link href="/supervisor-create-do" className="hidden sm:inline-block">
                <Button className="bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-semibold rounded-xl text-xs h-9 px-4 shadow-sm">
                  <Plus className="h-4 w-4 mr-1" /> Create New DO
                </Button>
              </Link>
            </div>
          </div>

          {/* Mobile Home Primary CTA */}
          {mobileTab === "home" && (
            <div className="md:hidden">
              <Link href="/supervisor-create-do" className="block">
                <div className="bg-gradient-to-r from-purple-600 to-indigo-600 text-white rounded-2xl px-4 py-3.5 shadow-md flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-white/15 flex items-center justify-center">
                      <Plus className="h-5 w-5 text-white" />
                    </div>
                    <div>
                      <p className="text-[11px] text-purple-100 font-medium">Loading or Unloading Truck</p>
                      <p className="text-base font-bold leading-tight">Create Dispatch Order</p>
                    </div>
                  </div>
                  <span className="text-xs font-bold bg-white/20 px-2.5 py-1 rounded-full">Start →</span>
                </div>
              </Link>
            </div>
          )}

          {/* KPI Strip (Desktop always; Mobile on Home tab — 1-tap jumps to DOs/Invoices) */}
          <div
            className={`grid-cols-2 lg:grid-cols-4 gap-3 ${
              mobileTab === "home" ? "grid" : "hidden md:grid"
            }`}
          >
            <button
              type="button"
              onClick={() => goToMobileTab("dos", { op: "loaded", status: "unclaimed" })}
              className="bg-white border border-gray-200 hover:border-blue-300 rounded-2xl p-3.5 flex items-center gap-3 shadow-sm text-left transition-colors"
            >
              <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center flex-shrink-0">
                <Package className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xl font-black text-gray-900 leading-none">{counts.unclaimed}</p>
                <p className="text-[11px] text-gray-500 mt-1">Waiting LS Claim</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => goToMobileTab("dos", { op: "loaded", status: "active" })}
              className="bg-white border border-gray-200 hover:border-amber-300 rounded-2xl p-3.5 flex items-center gap-3 shadow-sm text-left transition-colors"
            >
              <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0">
                <PlayCircle className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xl font-black text-gray-900 leading-none">{counts.active}</p>
                <p className="text-[11px] text-gray-500 mt-1">In Progress</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => goToMobileTab("dos", { op: "loaded", status: "completed" })}
              className="bg-white border border-gray-200 hover:border-emerald-300 rounded-2xl p-3.5 flex items-center gap-3 shadow-sm text-left transition-colors"
            >
              <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0">
                <CheckCircle className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xl font-black text-gray-900 leading-none">{counts.completed}</p>
                <p className="text-[11px] text-gray-500 mt-1">Completed</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => goToMobileTab("invoices", { invoiceView: "pending" })}
              className="bg-white border border-gray-200 hover:border-purple-300 rounded-2xl p-3.5 flex items-center gap-3 shadow-sm text-left transition-colors"
            >
              <div className="h-10 w-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center flex-shrink-0">
                <Layers className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xl font-black text-gray-900 leading-none">{counts.plannedT.toFixed(1)} T</p>
                <p className="text-[11px] text-gray-500 mt-1">
                  {operationFilter === "loaded" ? "Planned Loading (T)" : "Planned Unloading (T)"}
                </p>
              </div>
            </button>
          </div>

          {/* Mobile Home Quick Action Cards (Pending Invoices & Unloaded Activities) */}
          {mobileTab === "home" && (
            <div className="md:hidden space-y-2.5">
              <button
                type="button"
                onClick={() => goToMobileTab("invoices", { invoiceView: "pending" })}
                className="w-full bg-white border border-amber-200 rounded-2xl p-3.5 shadow-sm flex items-center justify-between text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0">
                    <FileCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-gray-900">Pending Invoice Sign-Off</p>
                    <p className="text-[11px] text-gray-500">
                      {counts.pendingInvoice > 0
                        ? `${counts.pendingInvoice} completed truck${counts.pendingInvoice > 1 ? "s" : ""} ready to sign`
                        : "All completed invoices signed"}
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-amber-100 text-amber-800">
                  {counts.pendingInvoice}
                </span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => goToMobileTab("dos", { op: "loaded", status: "all" })}
                  className="bg-white border border-gray-200 rounded-2xl p-3.5 shadow-sm text-left"
                >
                  <div className="flex items-center gap-1.5 text-purple-600 text-xs font-bold">
                    <ArrowUpFromLine className="h-3.5 w-3.5" /> Loaded DOs
                  </div>
                  <p className="text-lg font-black text-gray-900 mt-1">{loadedTasks.length}</p>
                  <p className="text-[10px] text-gray-400">Tap to view list →</p>
                </button>

                <button
                  type="button"
                  onClick={() => goToMobileTab("dos", { op: "unloaded", status: "all" })}
                  className="bg-white border border-gray-200 rounded-2xl p-3.5 shadow-sm text-left"
                >
                  <div className="flex items-center gap-1.5 text-orange-600 text-xs font-bold">
                    <ArrowDownToLine className="h-3.5 w-3.5" /> Unloaded
                  </div>
                  <p className="text-lg font-black text-gray-900 mt-1">{unloadedTasks.length}</p>
                  <p className="text-[10px] text-gray-400">Tap to view list →</p>
                </button>
              </div>
            </div>
          )}

          {/* Mobile Invoices Filter Header */}
          {mobileTab === "invoices" && (
            <div className="md:hidden bg-white border border-gray-200 rounded-2xl p-3 shadow-sm space-y-2.5 min-w-0">
              <div className="grid grid-cols-2 bg-gray-100 p-1 rounded-xl gap-1">
                <button
                  type="button"
                  onClick={() => setInvoiceSubTab("pending")}
                  className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all text-center ${
                    invoiceSubTab === "pending" ? "bg-amber-600 text-white shadow-sm" : "text-gray-600"
                  }`}
                >
                  Pending ({counts.pendingInvoice})
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceSubTab("signed")}
                  className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all text-center ${
                    invoiceSubTab === "signed" ? "bg-emerald-600 text-white shadow-sm" : "text-gray-600"
                  }`}
                >
                  Signed ({counts.signedInvoice})
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => syncDateParam(e.target.value)}
                  className="flex-1 min-w-0 border border-gray-200 rounded-xl px-2.5 py-1.5 text-xs font-medium bg-white"
                  style={{ colorScheme: "light" }}
                />
                {dateFilter ? (
                  <button
                    type="button"
                    onClick={() => syncDateParam("")}
                    className="text-xs font-medium text-gray-600 px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white whitespace-nowrap"
                  >
                    All Dates
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => syncDateParam(getCurrentOperationalDate())}
                    className="text-xs font-semibold text-blue-600 px-2.5 py-1.5 rounded-xl border border-blue-200 bg-blue-50 whitespace-nowrap"
                  >
                    Today
                  </button>
                )}
              </div>
              <div className="relative">
                <Search className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search DO or Vehicle Number..."
                  className="pl-9 pr-8 h-9 text-xs rounded-xl border-gray-200"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Search + Loaded/Unloaded Toggle + Status Filters (Desktop always; Mobile on DOs tab) */}
          <div
            className={`bg-white border border-gray-200 rounded-2xl p-3 sm:p-3.5 shadow-sm space-y-2.5 min-w-0 max-w-full ${
              mobileTab === "dos" ? "block" : "hidden md:block"
            }`}
          >
            <div className="flex flex-col md:flex-row gap-2.5 min-w-0">
              <div className="grid grid-cols-2 sm:inline-flex bg-gray-100 p-1 rounded-xl gap-1 sm:gap-0 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => setOperationFilter("loaded")}
                  className={`inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                    operationFilter === "loaded"
                      ? "bg-purple-600 text-white shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  <ArrowUpFromLine className="h-3.5 w-3.5 flex-shrink-0" />
                  <span className="truncate">Loaded ({loadedTasks.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOperationFilter("unloaded")
                    if (statusFilter === "pending_invoice") setStatusFilter("all")
                  }}
                  className={`inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                    operationFilter === "unloaded"
                      ? "bg-orange-600 text-white shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  <ArrowDownToLine className="h-3.5 w-3.5 flex-shrink-0" />
                  <span className="truncate">Unloaded ({unloadedTasks.length})</span>
                </button>
              </div>

              {/* Mobile-only clean date row (fits 100% inside narrow phones without horizontal overflow) */}
              <div className="flex md:hidden items-center justify-between gap-2 min-w-0">
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => syncDateParam(e.target.value)}
                  className="flex-1 min-w-0 border border-gray-200 rounded-xl px-2.5 py-1.5 text-xs font-medium bg-white"
                  style={{ colorScheme: "light" }}
                />
                {dateFilter ? (
                  <button
                    type="button"
                    onClick={() => syncDateParam("")}
                    className="text-xs font-medium text-gray-600 px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white whitespace-nowrap flex-shrink-0"
                  >
                    All Dates
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => syncDateParam(getCurrentOperationalDate())}
                    className="text-xs font-semibold text-blue-600 px-2.5 py-1.5 rounded-xl border border-blue-200 bg-blue-50 whitespace-nowrap flex-shrink-0"
                  >
                    Today
                  </button>
                )}
              </div>

              <div className="relative flex-1 min-w-0">
                <Search className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search DO Number or Vehicle No..."
                  className="pl-9 pr-8 h-10 text-sm rounded-xl border-gray-200 w-full"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex gap-1.5 w-full max-w-full overflow-x-auto pb-1 md:flex-wrap">
              {(
                [
                  { key: "all", label: `All (${counts.all})` },
                  { key: "unclaimed", label: `Unclaimed (${counts.unclaimed})` },
                  { key: "active", label: `In Progress (${counts.active})` },
                  { key: "on_hold", label: `On Hold (${counts.onHold})` },
                  ...(operationFilter === "loaded"
                    ? [{ key: "pending_invoice", label: `Pending Invoice (${counts.pendingInvoice})` } as const]
                    : []),
                  { key: "completed", label: `Completed (${counts.completed})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap flex-shrink-0 ${
                    statusFilter === tab.key
                      ? tab.key === "unclaimed"
                        ? "bg-blue-600 text-white border-blue-600"
                        : tab.key === "on_hold"
                          ? "bg-rose-600 text-white border-rose-600"
                          : tab.key === "pending_invoice"
                            ? "bg-amber-600 text-white border-amber-600"
                            : tab.key === "completed"
                              ? "bg-emerald-600 text-white border-emerald-600"
                              : "bg-gray-900 text-white border-gray-900"
                      : "bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Desktop DO List (Always visible on md+) */}
          <div className="hidden md:block">
            {loading ? (
              <div className="py-16 flex flex-col items-center justify-center text-gray-400 gap-2">
                <Loader2 className="h-7 w-7 animate-spin" />
                <p className="text-xs">Loading Dispatch Orders…</p>
              </div>
            ) : filteredTasks.length === 0 ? (
              <div className="bg-white border border-gray-200 rounded-2xl p-12 text-center space-y-2">
                <Truck className="h-8 w-8 text-gray-300 mx-auto" />
                <p className="text-sm font-bold text-gray-700">
                  {operationFilter === "unloaded" ? "No Unloading Activities found" : "No Dispatch Orders found"}
                </p>
                <p className="text-xs text-gray-500">
                  {operationFilter === "unloaded"
                    ? "Schedule unloading from an already completed loaded truck, or adjust your search / date filters."
                    : "Create a new DO or adjust your search / date filters."}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {filteredTasks.map(renderDoCard)}
              </div>
            )}
          </div>

          {/* Mobile Card List (Only on DOs or Invoices tab so Home stays uncluttered) */}
          {(mobileTab === "dos" || mobileTab === "invoices") && (
            <div className="md:hidden">
              {(() => {
                const mobileList = mobileTab === "invoices" ? invoiceFilteredTasks : filteredTasks
                if (loading) {
                  return (
                    <div className="py-12 flex flex-col items-center justify-center text-gray-400 gap-2">
                      <Loader2 className="h-6 w-6 animate-spin" />
                      <p className="text-xs">Loading…</p>
                    </div>
                  )
                }
                if (mobileList.length === 0) {
                  return (
                    <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center space-y-1.5">
                      <Truck className="h-7 w-7 text-gray-300 mx-auto" />
                      <p className="text-sm font-bold text-gray-700">
                        {mobileTab === "invoices"
                          ? invoiceSubTab === "pending"
                            ? "No pending invoices"
                            : "No signed invoices"
                          : operationFilter === "unloaded"
                            ? "No Unloading Activities found"
                            : "No Dispatch Orders found"}
                      </p>
                    </div>
                  )
                }
                return <div className="grid grid-cols-1 gap-3">{mobileList.map(renderDoCard)}</div>
              })()}
            </div>
          )}
        </div>

        {/* Delete Confirmation Modal */}
        {deleteTarget && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-xl border border-gray-200 max-w-md w-full p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">Delete Unclaimed Dispatch?</h3>
                  <p className="text-xs text-gray-600 mt-1">
                    This permanently deletes{" "}
                    <span className="font-semibold text-gray-900">
                      {getTaskDoNumbers(deleteTarget).join(", ") || `#${deleteTarget.id}`}
                    </span>{" "}
                    ({getTaskVehicleNo(deleteTarget)}).
                  </p>
                </div>
              </div>
              {deleteError && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {deleteError}
                </div>
              )}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                  className="px-3.5 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleConfirmDelete}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl"
                >
                  {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  {deleting ? "Deleting..." : "Confirm Delete"}
                </button>
              </div>
            </div>
          </div>
        )}
        {/* Sticky Bottom Nav — DO Supervisor (mobile only) */}
        <DoSupervisorNav activeTab={mobileTab} pendingInvoiceCount={counts.pendingInvoice} />
      </main>
    </div>
  )
}

export default function DODashboard() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-500">Loading DO Dashboard...</div>}>
      <DODashboardContent />
    </Suspense>
  )
}

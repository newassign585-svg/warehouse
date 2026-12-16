"use client"

import { useState, useEffect, useCallback, useRef, Suspense } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import {
  ArrowLeft, ArrowRight, ArrowRightLeft, Truck, MapPin, Package, Users, HardHat, Play, Square,
  CheckCircle, Clock, Loader2, AlertTriangle, RefreshCw, Info, Pencil, Pause, PauseCircle,
  Zap, Plus, Lock, ChevronDown, ChevronUp, Trash2,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { toast } from "sonner"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import Sidebar from "@/components/sidebar"
import LoadingSupervisorNav from "@/components/loading-supervisor-nav"
import { DoHoldModal, DoResumeTeamCard, DoTransferModal } from "@/components/do-handover-modals"
import { useUser } from "@/lib/user-context"
import {
  normalizeLiveDoTask,
  getTaskVehicleNo,
  getTaskDoNumbers,
  formatShortTimeIST,
  formatElapsedSince,
  getDoLiveStage,
  getDoStageStyle,
  getProductProgress,
  getProductRunBreakdownForOwner,
  type LiveDoProductItem,
  type LiveDoTask,
} from "@/types/live-do-types"
import { computeProductEtcMinutes, formatEtcMinutes } from "@/lib/truck-types"
import { DELAY_REASON_CATEGORIES, isEtcExceeded } from "@/lib/reason-masters"

function formatDurationMinutes(startIso: string | null, endIso: string | null, nowMs: number): string {
  if (!startIso) return "0 min"
  const startMs = new Date(startIso.includes("+") || startIso.endsWith("Z") ? startIso : `${startIso}Z`).getTime()
  const endMs = endIso
    ? new Date(endIso.includes("+") || endIso.endsWith("Z") ? endIso : `${endIso}Z`).getTime()
    : nowMs
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return "0 min"
  const mins = Math.max(0, Math.floor((endMs - startMs) / 60000))
  if (mins >= 60) {
    const h = Math.floor(mins / 60)
    const m = mins % 60
    return `${h}h ${m}m`
  }
  return `${mins} min`
}

function TaskLiveContent() {
  const params = useParams()
  const router = useRouter()
  const initialTaskId = params?.id as string
  const supabase = createClientComponentClient()
  const { user, isLoadingSupervisor, isAdmin, isWareHouseIncharge } = useUser()

  const [activeTaskId, setActiveTaskId] = useState<string>(initialTaskId)
  const [jobs, setJobs] = useState<LiveDoTask[]>([])
  const [task, setTask] = useState<LiveDoTask | null>(null)
  const [bayOccupiedBy, setBayOccupiedBy] = useState<{
    id: number
    do_number: string | null
    vehicle_no: string | null
  } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [step, setStep] = useState<"execution" | "review">("execution")
  const [editingQty, setEditingQty] = useState(false)
  const [qtyInputs, setQtyInputs] = useState<Record<number, string>>({})
  const [holdModalOpen, setHoldModalOpen] = useState(false)
  const [transferModalOpen, setTransferModalOpen] = useState(false)
  const [collapsedDos, setCollapsedDos] = useState<Record<number, boolean>>({})
  const [delayModalItem, setDelayModalItem] = useState<{
    id: number
    name: string
    elapsedMin: number
    etcMin: number
    mode: "end" | "backfill_start" | "backfill_complete"
    nextStartId?: number
    nextStartName?: string
  } | null>(null)
  const [delayCategory, setDelayCategory] = useState("")
  const [delaySubcategory, setDelaySubcategory] = useState("")
  const initializedCollapseTaskIdRef = useRef<number | null>(null)
  const firstQtyInputRef = useRef<HTMLInputElement | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    setActiveTaskId(initialTaskId)
  }, [initialTaskId])

  // 1-second live clock for running timers
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const fetchAllData = useCallback(async (targetId: string, silent = false) => {
    if (!targetId) return
    if (!silent) setLoading(true)
    try {
      const jobsUrl = isAdmin || isWareHouseIncharge
        ? "/api/do-tasks?status=planned,in_progress,on_hold"
        : "/api/do-tasks?status=planned,in_progress,on_hold&mine=true"

      const [taskRes, jobsRes] = await Promise.all([
        fetch(`/api/do-tasks/${targetId}`, { cache: "no-store" }),
        fetch(jobsUrl, { cache: "no-store" }).catch(() => null),
      ])

      const data = await taskRes.json()
      if (!taskRes.ok) {
        setError(data.error || "Failed to load DO task")
        return
      }

      const normalized = normalizeLiveDoTask(data.task)
      setTask(normalized)
      if (normalized.dos.length > 1 && initializedCollapseTaskIdRef.current !== normalized.id) {
        initializedCollapseTaskIdRef.current = normalized.id
        const activeDoId =
          normalized.dos.find((d) =>
            normalized.loading_task_products.some((p) => p.do_id === d.do_id && p.status === "in_progress"),
          )?.do_id ??
          normalized.dos.find((d) =>
            normalized.loading_task_products.some((p) => p.do_id === d.do_id && p.status !== "completed"),
          )?.do_id ??
          normalized.dos[0]?.do_id
        const initialCollapsed: Record<number, boolean> = {}
        for (const d of normalized.dos) {
          initialCollapsed[d.do_id] = d.do_id !== activeDoId
        }
        setCollapsedDos(initialCollapsed)
      }
      setBayOccupiedBy(data.bayOccupiedBy ?? null)
      setQtyInputs((prev) => {
        const next = { ...prev }
        for (const item of normalized.loading_task_products) {
          const breakdown = getProductRunBreakdownForOwner(
            item,
            normalized.product_runs,
            normalized.supervisor_id,
          )
          // Seed/refresh editable shift qty whenever item finishes or wasn't typed yet
          if (next[item.id] === undefined || normalized.status !== "completed") {
            if (next[item.id] === undefined) {
              next[item.id] = String(breakdown.editableOwnerQty)
            }
          }
        }
        return next
      })

      if (jobsRes && jobsRes.ok) {
        const jobsData = await jobsRes.json()
        const normalizedJobs = ((jobsData.tasks as Record<string, unknown>[]) ?? []).map(normalizeLiveDoTask)
        // Sort in_progress first, then planned, preserving Bay order
        normalizedJobs.sort((a, b) => {
          if (a.status !== b.status) return a.status === "in_progress" ? -1 : 1
          return (a.bay_number ?? "").localeCompare(b.bay_number ?? "", undefined, { numeric: true })
        })
        setJobs(normalizedJobs)
      }

      setError(null)
    } catch {
      setError("Network error while loading DO task")
    } finally {
      setLoading(false)
    }
  }, [isAdmin, isWareHouseIncharge])

  useEffect(() => {
    fetchAllData(activeTaskId)
  }, [activeTaskId, fetchAllData])

  // Realtime sync across all active/planned tasks & product logs
  useEffect(() => {
    const channel = supabase
      .channel(`task-live-workspace-${activeTaskId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "loading_tasks" },
        () => fetchAllData(activeTaskId, true),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "loading_task_products" },
        () => fetchAllData(activeTaskId, true),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "loading_task_product_runs" },
        () => fetchAllData(activeTaskId, true),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "loading_task_team_sessions" },
        () => fetchAllData(activeTaskId, true),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "loading_task_dos" },
        () => fetchAllData(activeTaskId, true),
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [activeTaskId, supabase, fetchAllData])

  const handleSwitchJob = (jobId: number) => {
    const idStr = String(jobId)
    if (idStr === activeTaskId) return
    setStep("execution")
    setEditingQty(false)
    setActiveTaskId(idStr)
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", `/task-live/${idStr}`)
    }
  }

  const handleStartProduct = async (itemId: number, productName: string) => {
    if (!task) return
    setBusyAction(`start-${itemId}`)
    try {
      const res = await fetch(`/api/do-tasks/${task.id}/products/${itemId}/start`, {
        method: "POST",
      })
      const data = await res.json()
      if (!res.ok) {
        if (data.requiresDelayReason && data.missingDelayItemId) {
          setDelayCategory("")
          setDelaySubcategory("")
          setDelayModalItem({
            id: Number(data.missingDelayItemId),
            name: String(data.missingDelayProductName || "Previous product"),
            elapsedMin: Number(data.missingDelayElapsedMin) || 0,
            etcMin: Number(data.missingDelayEtcMin) || 0,
            mode: "backfill_start",
            nextStartId: itemId,
            nextStartName: productName,
          })
          return
        }
        throw new Error(data.error || "Could not start product")
      }
      toast.success(`Started: ${productName}`)
      await fetchAllData(String(task.id), true)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to start product")
    } finally {
      setBusyAction(null)
    }
  }

  const handleStopProduct = async (
    itemId: number,
    productName: string,
    delayPayload?: { delayCategory: string; delaySubcategory: string },
    itemEtcMin?: number | null,
    itemStartedAt?: string | null,
  ) => {
    if (!task) return
    if (itemEtcMin && itemEtcMin > 0 && itemStartedAt && !delayPayload) {
      const check = isEtcExceeded(itemStartedAt, itemEtcMin)
      if (check.exceeded) {
        setDelayCategory("")
        setDelaySubcategory("")
        setDelayModalItem({
          id: itemId,
          name: productName,
          elapsedMin: Math.round(check.elapsedMin),
          etcMin: Math.round(itemEtcMin),
          mode: "end",
        })
        return
      }
    }

    setBusyAction(`end-${itemId}`)
    try {
      const res = await fetch(`/api/do-tasks/${task.id}/products/${itemId}/end`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(delayPayload ? delayPayload : {}),
      })
      const data = await res.json()
      if (!res.ok) {
        if (data.requiresDelayReason) {
          setDelayCategory("")
          setDelaySubcategory("")
          setDelayModalItem({
            id: itemId,
            name: productName,
            elapsedMin: Number(data.elapsedMin) || Math.round(itemEtcMin ?? 0),
            etcMin: Number(data.etcMin) || Math.round(itemEtcMin ?? 0),
            mode: "end",
          })
          return
        }
        throw new Error(data.error || "Could not stop product")
      }
      toast.success(`Stopped: ${productName}`)
      setDelayModalItem(null)
      await fetchAllData(String(task.id), true)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to stop product")
    } finally {
      setBusyAction(null)
    }
  }

  const handleDropChildDo = async (doId: number, doNumber: string) => {
    if (!task) return
    if (!window.confirm(`Remove unstarted DO ${doNumber} from ${getTaskVehicleNo(task)}?`)) return
    setBusyAction(`drop-do-${doId}`)
    try {
      const res = await fetch(`/api/do-tasks/${task.id}/dos/${doId}`, { method: "DELETE" })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "Could not remove DO")
      toast.success(`Removed ${doNumber} from truck`)
      await fetchAllData(String(task.id), true)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove DO")
    } finally {
      setBusyAction(null)
    }
  }

  const handleConfirmSubmit = async () => {
    if (!task) return
    const loadedQuantities: Array<{ id: number; actualQuantity: number }> = []
    for (const item of task.loading_task_products) {
      const breakdown = getProductRunBreakdownForOwner(item, task.product_runs, task.supervisor_id)
      const editableVal = Number(qtyInputs[item.id] ?? breakdown.editableOwnerQty)
      if (!Number.isFinite(editableVal) || editableVal < 0) {
        toast.error(`Enter a valid loaded quantity for ${item.product?.name || "product"}`)
        return
      }
      const totalActual = breakdown.lockedPriorQty + editableVal
      if (totalActual <= 0) {
        toast.error(`Total loaded quantity must be > 0 for ${item.product?.name || "product"}`)
        return
      }
      loadedQuantities.push({ id: item.id, actualQuantity: totalActual })
    }

    setBusyAction("complete-task")
    try {
      const res = await fetch(`/api/do-tasks/${task.id}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ loadedQuantities }),
      })
      const data = await res.json()
      if (!res.ok) {
        if (data.requiresDelayReason && data.missingDelayItemId) {
          setDelayCategory("")
          setDelaySubcategory("")
          setDelayModalItem({
            id: Number(data.missingDelayItemId),
            name: String(data.missingDelayProductName || "Overdue product"),
            elapsedMin: Number(data.missingDelayElapsedMin) || 0,
            etcMin: Number(data.missingDelayEtcMin) || 0,
            mode: "backfill_complete",
          })
          return
        }
        throw new Error(data.error || "Could not submit DO")
      }
      toast.success("DO Submitted Successfully!")
      router.push("/dashboard")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit DO")
    } finally {
      setBusyAction(null)
    }
  }

  const handleSubmitDelayModal = async () => {
    if (!task || !delayModalItem || !delayCategory || !delaySubcategory) return
    if (delayModalItem.mode === "end") {
      await handleStopProduct(delayModalItem.id, delayModalItem.name, {
        delayCategory,
        delaySubcategory,
      })
      return
    }

    setBusyAction(`delay-${delayModalItem.id}`)
    try {
      const res = await fetch(`/api/do-tasks/${task.id}/products/${delayModalItem.id}/delay-reason`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ delayCategory, delaySubcategory }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to save delay reason")

      const modalCopy = delayModalItem
      setDelayModalItem(null)
      toast.success("Delay reason recorded")
      await fetchAllData(String(task.id), true)

      if (modalCopy.mode === "backfill_start" && modalCopy.nextStartId && modalCopy.nextStartName) {
        await handleStartProduct(modalCopy.nextStartId, modalCopy.nextStartName)
      } else if (modalCopy.mode === "backfill_complete") {
        await handleConfirmSubmit()
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save delay reason")
    } finally {
      setBusyAction(null)
    }
  }

  const isUnload = task?.task_type === "unloading"
  const opVerb = isUnload ? "Unloading" : "Loading"
  const liveStage = task ? getDoLiveStage(task) : "pending"
  const stageStyle = getDoStageStyle(liveStage, task?.task_type ?? "loading")
  const activeProduct = task?.loading_task_products.find((p) => p.status === "in_progress") ?? null
  const doneCount = task?.loading_task_products.filter((p) => p.status === "completed").length ?? 0
  const totalCount = task?.loading_task_products.length ?? 0
  const allProductsDone = totalCount > 0 && doneCount === totalCount && !activeProduct
  const progressPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0

  const totalPlannedWeightT = (task?.loading_task_products ?? []).reduce(
    (s, p) => s + (p.planned_quantity * (Number(p.product?.unit_weight) || 0)) / 1000,
    0,
  )
  const totalLoadedWeightT = (task?.loading_task_products ?? []).reduce((s, p) => {
    const { loadedQty } = getProductProgress(p, task?.product_runs ?? [])
    return s + (loadedQty * (Number(p.product?.unit_weight) || 0)) / 1000
  }, 0)

  const reviewTotalDoQty = (task?.loading_task_products ?? []).reduce((s, p) => s + p.planned_quantity, 0)
  const reviewTotalLoadedQty = (task?.loading_task_products ?? []).reduce((s, p) => {
    const b = getProductRunBreakdownForOwner(p, task?.product_runs ?? [], task?.supervisor_id ?? null)
    const editableVal = Number(qtyInputs[p.id] ?? b.editableOwnerQty) || 0
    return s + b.lockedPriorQty + editableVal
  }, 0)
  const reviewTotalWeightT = (task?.loading_task_products ?? []).reduce((s, p) => {
    const b = getProductRunBreakdownForOwner(p, task?.product_runs ?? [], task?.supervisor_id ?? null)
    const editableVal = Number(qtyInputs[p.id] ?? b.editableOwnerQty) || 0
    return s + ((b.lockedPriorQty + editableVal) * (Number(p.product?.unit_weight) || 0)) / 1000
  }, 0)

  const isUnclaimedPool = Boolean(task && task.status === "planned" && task.supervisor_id === null)
  const isHeldOrHandover = Boolean(
    task && (task.status === "on_hold" || task.handover_pending || isUnclaimedPool),
  )

  const renderBottomActionsCard = () => {
    if (!task) return null
    if (task.status === "completed") {
      return (
        <div className="bg-green-50 border border-green-200 rounded-xl p-4 text-center space-y-2">
          <CheckCircle className="h-7 w-7 text-green-600 mx-auto" />
          <p className="text-sm font-bold text-green-900">DO Completed</p>
          <Link href="/dashboard">
            <Button size="sm" className="bg-green-600 hover:bg-green-700 text-white">
              Return to Home
            </Button>
          </Link>
        </div>
      )
    }
    return (
      <div className="bg-white border border-gray-200 rounded-xl p-3.5 md:p-4 space-y-2.5 shadow-sm">
        <div className="flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 text-gray-600 font-medium">
            <Package className="h-3.5 w-3.5 text-gray-400" />
            Total Loaded Weight
          </span>
          <span className="font-bold text-gray-900">
            {totalLoadedWeightT.toFixed(2)} T / {totalPlannedWeightT.toFixed(2)} T
          </span>
        </div>
        <Button
          type="button"
          onClick={() => setStep("review")}
          disabled={!allProductsDone || busyAction !== null}
          className="w-full h-11 bg-purple-600 hover:bg-purple-700 text-white font-semibold text-sm rounded-xl disabled:opacity-50"
        >
          <span>Next: Review Dispatch Order</span>
          <ArrowRight className="h-4 w-4 ml-2" />
        </Button>
        <div className="pt-1 border-t border-gray-100 flex items-center gap-2">
          {task.status !== "on_hold" && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setHoldModalOpen(true)}
              disabled={busyAction !== null}
              className="flex-1 h-9 text-xs font-semibold border-rose-200 text-rose-700 hover:bg-rose-50 rounded-xl"
            >
              <PauseCircle className="h-3.5 w-3.5 mr-1.5" />
              {(task.dos?.length ?? 0) > 1 ? `Hold Truck (${task.dos.length} DOs)` : "Put on Hold"}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => setTransferModalOpen(true)}
            disabled={busyAction !== null}
            className="flex-1 h-9 text-xs font-semibold border-indigo-200 text-indigo-700 hover:bg-indigo-50 rounded-xl"
          >
            <ArrowRightLeft className="h-3.5 w-3.5 mr-1.5" />
            {(task.dos?.length ?? 0) > 1 ? `Transfer Truck (${task.dos.length} DOs)` : "Transfer DO"}
          </Button>
        </div>
      </div>
    )
  }

  const loaderNames = (task?.loading_task_assignments ?? []).map((a) => a.loaders?.name).filter(Boolean).join(", ")
  const boptNames = (task?.loading_task_bopt_assignments ?? []).map((b) => b.bopts?.name).filter(Boolean).join(", ")

  // Ensure current task appears in the top switcher even if newly created/completed
  const tabJobs: LiveDoTask[] = (() => {
    if (!task) return jobs
    if (task.status !== "completed" && !jobs.some((j) => j.id === task.id)) {
      return [task, ...jobs]
    }
    return jobs
  })()

  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar />
      <div className="flex-1 flex flex-col min-h-screen min-w-0">
        {/* Topbar */}
        <div className="bg-white border-b border-gray-200 px-4 py-3 flex items-center gap-3 sticky top-0 z-10">
          {step === "review" ? (
            <button
              type="button"
              onClick={() => { setStep("execution"); setEditingQty(false) }}
              className="text-gray-500 hover:text-gray-800"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          ) : (
            <Link href="/dashboard" className="text-gray-500 hover:text-gray-800">
              <ArrowLeft className="h-5 w-5" />
            </Link>
          )}
          <h1 className="text-base font-semibold text-gray-900 flex-1 truncate">
            {step === "review" ? "Review Dispatch Order" : `${opVerb} Execution`}
          </h1>
          {step === "execution" && task && (
            <Badge className={`${stageStyle.pillClass} border-0 font-bold text-[11px] px-2.5 flex items-center gap-1`}>
              {liveStage === "active" && <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />}
              {liveStage === "paused" && <Pause className="h-3 w-3" />}
              {liveStage === "active" ? "LIVE" : stageStyle.label}
            </Badge>
          )}
          {step === "execution" && (
            <button
              type="button"
              onClick={() => fetchAllData(activeTaskId, true)}
              className="h-8 w-8 rounded-lg border border-gray-200 flex items-center justify-center text-gray-500 hover:bg-gray-50"
              aria-label="Refresh"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto pb-28 md:pb-8">
          <div className="w-full max-w-lg md:max-w-6xl mx-auto px-3 md:px-6 py-3 md:py-5 space-y-3 md:space-y-4">
            {/* ══ ACTIVE JOBS TOP TAB SWITCHER (1-tap switch between trucks) ══ */}
            {step === "execution" && tabJobs.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-xs font-bold text-gray-700 flex items-center gap-1">
                    <Zap className="h-3.5 w-3.5 text-purple-600" />
                    Active Jobs ({tabJobs.length})
                  </span>
                  {(isAdmin || isWareHouseIncharge) && (
                    <Link
                      href="/supervisor-create-do"
                      className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-purple-600 hover:text-purple-700"
                    >
                      <Plus className="h-3 w-3" /> New DO
                    </Link>
                  )}
                </div>

                <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                  {tabJobs.map((job) => {
                    const isSelected = String(job.id) === activeTaskId
                    const jobStage = getDoLiveStage(job)
                    const jobStyle = getDoStageStyle(jobStage, job.task_type)
                    const jobDone = job.loading_task_products.filter((p) => p.status === "completed").length
                    const jobTotal = job.loading_task_products.length
                    return (
                      <button
                        key={job.id}
                        type="button"
                        onClick={() => handleSwitchJob(job.id)}
                        className={`flex-shrink-0 min-w-[144px] text-left rounded-xl px-3 py-2 border transition-all ${
                          isSelected
                            ? `${jobStyle.cardBgClass} ${jobStyle.borderClass} ring-2 ring-purple-100 shadow-sm`
                            : `bg-white ${jobStyle.borderClass} hover:shadow-sm`
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-gray-900">
                            Bay {String(job.bay_number ?? "—").padStart(2, "0")}
                          </span>
                          <span className={`inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded-full border ${jobStyle.softBadgeClass}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${jobStyle.dotClass}`} />
                            {jobStyle.label}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1">
                          <p className="text-[11px] font-semibold truncate text-gray-700">
                            {getTaskVehicleNo(job)}
                          </p>
                          <span className="text-[10px] text-gray-400 font-semibold flex-shrink-0">
                            {jobDone}/{jobTotal}
                          </span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {loading && (
              <div className="flex flex-col items-center justify-center py-20 gap-2 text-gray-400">
                <Loader2 className="h-7 w-7 animate-spin" />
                <p className="text-xs">Loading DO details…</p>
              </div>
            )}

            {error && (
              <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-center">
                <p className="text-sm font-medium text-red-700">{error}</p>
                <Button variant="outline" size="sm" className="mt-3" onClick={() => fetchAllData(activeTaskId)}>
                  Retry
                </Button>
              </div>
            )}

            {/* ══ SCREEN 3: LOADING EXECUTION ═════════════════════════════════ */}
            {!loading && task && step === "execution" && (
              <div className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-5 lg:items-start">
                <div className="space-y-3 lg:col-span-5 lg:sticky lg:top-20">
                {/* Summary Banner */}
                <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
                  <div className={`bg-purple-50/80 px-3.5 py-2.5 space-y-1${loaderNames || boptNames ? " border-b border-purple-100" : ""}`}>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Truck className="h-4 w-4 text-purple-600" />
                        <span className="text-sm font-bold text-gray-900">
                          {getTaskVehicleNo(task)}
                        </span>
                        {getTaskDoNumbers(task).map((num) => (
                          <span
                            key={num}
                            className="font-mono text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded"
                          >
                            DO: {num}
                          </span>
                        ))}
                        {task.truck_type && (
                          <span className="text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200 px-1.5 py-0.5 rounded">
                            {task.truck_type}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="flex items-center gap-1 font-semibold text-purple-800 bg-white border border-purple-200 px-2 py-0.5 rounded-full">
                          <MapPin className="h-3 w-3 text-purple-600" />
                          {task.bay_number ? `Bay ${String(task.bay_number).padStart(2, "0")}` : "Bay Unassigned"}
                        </span>
                        {task.started_at && (
                          <span className="font-mono font-bold text-purple-700">
                            {formatElapsedSince(task.started_at, nowMs, task.completed_at)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Loaders + BOPT (only rendered once assigned) */}
                  {(loaderNames || boptNames) && (
                    <div className={`px-3.5 py-2.5 grid gap-2 text-xs ${loaderNames && boptNames ? "grid-cols-2" : "grid-cols-1"}`}>
                      {loaderNames && (
                        <div className="flex items-start gap-1.5 min-w-0">
                          <Users className="h-3.5 w-3.5 text-gray-400 flex-shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="text-[10px] text-gray-400 font-medium">Current Loaders</p>
                            <p className="font-semibold text-gray-800 truncate">{loaderNames}</p>
                          </div>
                        </div>
                      )}
                      {boptNames && (
                        <div className="flex items-start gap-1.5 min-w-0">
                          <HardHat className="h-3.5 w-3.5 text-amber-500 flex-shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="text-[10px] text-gray-400 font-medium">Current BOPT</p>
                            <p className="font-semibold text-gray-800 truncate">{boptNames}</p>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Claim Unassigned DO OR Unhold OR Handover Team Setup Card */}
                {isUnclaimedPool && (
                  <DoResumeTeamCard
                    task={task}
                    mode="claim"
                    onSuccess={() => fetchAllData(String(task.id), true)}
                  />
                )}
                {task.status === "on_hold" && (
                  <DoResumeTeamCard
                    task={task}
                    mode="unhold"
                    onSuccess={() => fetchAllData(String(task.id), true)}
                  />
                )}
                {task.status !== "on_hold" && task.status !== "completed" && task.handover_pending && !isUnclaimedPool && (
                  <DoResumeTeamCard
                    task={task}
                    mode="handover"
                    onSuccess={() => fetchAllData(String(task.id), true)}
                  />
                )}

                {/* Bay Conflict Alert */}
                {task.status === "planned" && !task.handover_pending && !isUnclaimedPool && bayOccupiedBy && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2.5">
                    <AlertTriangle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />
                    <div className="text-xs text-amber-900">
                      <p className="font-semibold">Bay {task.bay_number} is currently busy</p>
                      <p className="text-amber-700 mt-0.5">
                        {bayOccupiedBy.vehicle_no || "Another task"} is active on this bay. Complete it before starting here.
                      </p>
                    </div>
                  </div>
                )}

                {/* Stage Status Banner (Pending / Paused) */}
                {liveStage === "pending" && !bayOccupiedBy && !isUnclaimedPool && (
                  <div className="bg-blue-50 border border-blue-200 rounded-xl px-3.5 py-2.5 flex items-center justify-between text-xs text-blue-900">
                    <span className="font-semibold flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-blue-500" />
                      Pending — tap Start {opVerb} on any product below to begin
                    </span>
                  </div>
                )}

                {liveStage === "paused" && (
                  <div className="bg-orange-50 border border-orange-200 rounded-xl px-3.5 py-2.5 flex items-center justify-between text-xs text-orange-900">
                    <span className="font-semibold flex items-center gap-1.5">
                      <Pause className="h-3.5 w-3.5 text-orange-600" />
                      {allProductsDone
                        ? "All products stopped — tap Next: Review Dispatch Order"
                        : "Paused — tap Start on the next product to resume"}
                    </span>
                  </div>
                )}

                {/* Desktop Total Weight, Next Step & Hold/Transfer CTA (shown in left panel on lg+) */}
                <div className="hidden lg:block">
                  {renderBottomActionsCard()}
                </div>
                </div>

                {/* Right Column (Desktop): Products Execution List */}
                <div className="space-y-3 lg:col-span-7">
                {/* Progress Header */}
                <div className="space-y-1.5 px-0.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-gray-800">
                      Products ({totalCount})
                    </span>
                    <span className="text-gray-600 font-semibold">
                      {doneCount} of {totalCount} Completed
                    </span>
                  </div>
                  <div className="h-1.5 bg-gray-200 rounded-full overflow-hidden">
                    <div
                      className="h-1.5 bg-green-500 rounded-full transition-all duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                {/* Product Cards (Grouped by DO when multi-DO vehicle, flat list for single DO) */}
                <div className="space-y-2.5">
                  {(() => {
                    const renderProductCard = (item: LiveDoProductItem) => {
                      const pName = item.product?.name || item.product?.product_code || `Product #${item.product_id}`
                      const unit = item.product?.unit || "Units"
                      const unitWt = Number(item.product?.unit_weight) || 0
                      const plannedWtT = ((item.planned_quantity * unitWt) / 1000).toFixed(2)
                      const etcMin = item.etc_minutes ?? computeProductEtcMinutes(item.product?.unit, item.planned_quantity * unitWt)
                      const isOverEtc = Boolean(
                        item.status === "in_progress" && etcMin && etcMin > 0 && isEtcExceeded(item.started_at, etcMin, nowMs).exceeded,
                      )
                      const { loadedQty, remainingQty, closedRuns } = getProductProgress(item, task.product_runs)
                      const isItemActive = item.status === "in_progress"
                      const isItemDone = item.status === "completed"
                      const isItemPartial = item.status === "partial"
                      const anotherActive = !!activeProduct && activeProduct.id !== item.id
                      const disableStart =
                        busyAction !== null ||
                        task.status === "completed" ||
                        isHeldOrHandover ||
                        anotherActive ||
                        (task.status === "planned" && !!bayOccupiedBy)

                      return (
                        <div
                          key={item.id}
                          className={`bg-white rounded-xl border p-3.5 shadow-sm transition-all ${
                            isItemActive
                              ? "border-purple-500 ring-2 ring-purple-100"
                              : isItemDone
                                ? "border-green-200"
                                : isItemPartial
                                  ? "border-amber-300 bg-amber-50/20"
                                  : "border-gray-200"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-start gap-2.5 min-w-0">
                              {isItemDone ? (
                                <div className="h-8 w-8 rounded-full bg-green-100 flex items-center justify-center flex-shrink-0">
                                  <CheckCircle className="h-4 w-4 text-green-600" />
                                </div>
                              ) : isItemActive ? (
                                <div className="h-8 w-8 rounded-full bg-purple-600 flex items-center justify-center flex-shrink-0">
                                  <Play className="h-4 w-4 text-white fill-current ml-0.5" />
                                </div>
                              ) : isItemPartial ? (
                                <div className="h-8 w-8 rounded-lg bg-amber-100 flex items-center justify-center flex-shrink-0">
                                  <PauseCircle className="h-4 w-4 text-amber-600" />
                                </div>
                              ) : (
                                <div className="h-8 w-8 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0">
                                  <Pause className="h-4 w-4 text-gray-500" />
                                </div>
                              )}

                              <div className="min-w-0">
                                <p className="text-sm font-bold text-gray-900 truncate">{pName}</p>
                                <p className="text-xs text-gray-500 mt-0.5">
                                  {isItemPartial || (isItemActive && loadedQty > 0) ? (
                                    <>
                                      <span className="font-semibold text-amber-800">
                                        Loaded {loadedQty}/{item.planned_quantity} {unit}
                                      </span>
                                      {" · "}
                                      <span className="font-semibold text-purple-700">
                                        {remainingQty} left
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      {item.planned_quantity} {unit}
                                      {unitWt > 0 ? ` | ${plannedWtT} T` : ""}
                                    </>
                                  )}
                                  {etcMin !== null && etcMin > 0 && (
                                    <span className="ml-1.5 text-[10px] font-bold bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded">
                                      ETC: {formatEtcMinutes(etcMin)}
                                    </span>
                                  )}
                                </p>
                              </div>
                            </div>

                            <Badge
                              className={
                                isItemDone
                                  ? "bg-green-100 text-green-700 border-0 flex-shrink-0"
                                  : isItemActive
                                    ? "bg-purple-600 text-white border-0 flex-shrink-0"
                                    : isItemPartial
                                      ? "bg-amber-100 text-amber-800 border-0 flex-shrink-0"
                                      : "bg-gray-100 text-gray-600 border-0 flex-shrink-0"
                              }
                            >
                              {isItemDone
                                ? "Completed"
                                : isItemActive
                                  ? "In Progress"
                                  : isItemPartial
                                    ? `Partial (${loadedQty}/${item.planned_quantity})`
                                    : "Pending"}
                            </Badge>
                          </div>

                          {closedRuns.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1">
                              {closedRuns.map((run) => (
                                <span
                                  key={run.id}
                                  className="inline-flex items-center gap-1 text-[10px] font-semibold bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full"
                                >
                                  {run.supervisor_name || "Supervisor"}: {run.quantity_loaded} {unit}
                                </span>
                              ))}
                            </div>
                          )}

                          {isItemDone && (
                            <div className="mt-2.5 pt-2 border-t border-gray-100 space-y-1 text-xs text-gray-600">
                              <div className="flex items-center justify-between">
                                <span>
                                  Start: <strong>{formatShortTimeIST(item.started_at)}</strong>
                                  {" · "}
                                  Stop: <strong>{formatShortTimeIST(item.completed_at)}</strong>
                                </span>
                                <span className="flex items-center gap-1 font-semibold text-gray-700">
                                  <Clock className="h-3 w-3 text-gray-400" />
                                  {formatDurationMinutes(item.started_at, item.completed_at, nowMs)}
                                </span>
                              </div>
                              {item.delay_reason && (
                                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-100 rounded px-2 py-1">
                                  <strong>Delay Reason:</strong> {item.delay_reason}
                                </p>
                              )}
                            </div>
                          )}

                          {isItemActive && (
                            <div className="mt-2.5 pt-2 border-t border-purple-100 space-y-2.5">
                              <div className="flex items-center justify-between text-xs text-gray-700">
                                <span>
                                  Started: <strong>{formatShortTimeIST(item.started_at)}</strong>
                                </span>
                                <span className={`flex items-center gap-1 font-bold font-mono ${isOverEtc ? "text-red-600" : "text-purple-700"}`}>
                                  <Clock className="h-3.5 w-3.5" />
                                  {formatDurationMinutes(item.started_at, null, nowMs)}
                                  {isOverEtc && <span className="text-[10px] bg-red-100 text-red-700 px-1.5 py-0.5 rounded ml-1">Over ETC</span>}
                                </span>
                              </div>
                              <Button
                                type="button"
                                onClick={() => handleStopProduct(item.id, pName, undefined, etcMin, item.started_at)}
                                disabled={busyAction !== null}
                                className="w-full h-10 bg-red-600 hover:bg-red-700 text-white font-semibold text-sm rounded-xl"
                              >
                                {busyAction === `end-${item.id}` ? (
                                  <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Stopping…</>
                                ) : (
                                  <><Square className="h-4 w-4 mr-2 fill-current" /> Stop {opVerb}</>
                                )}
                              </Button>
                            </div>
                          )}

                          {(item.status === "pending" || isItemPartial) && task.status !== "completed" && (
                            <div className="mt-2.5 pt-2 border-t border-gray-100">
                              <Button
                                type="button"
                                onClick={() => handleStartProduct(item.id, pName)}
                                disabled={disableStart}
                                className={`w-full h-9 text-xs font-semibold rounded-xl ${
                                  disableStart
                                    ? "bg-gray-100 text-gray-400 hover:bg-gray-100"
                                    : isItemPartial
                                      ? "bg-amber-600 hover:bg-amber-700 text-white"
                                      : isUnload
                                        ? "bg-orange-600 hover:bg-orange-700 text-white"
                                        : "bg-purple-600 hover:bg-purple-700 text-white"
                                }`}
                              >
                                {busyAction === `start-${item.id}` ? (
                                  <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Starting…</>
                                ) : isHeldOrHandover ? (
                                  <><Lock className="h-3.5 w-3.5 mr-1.5" /> {task.status === "on_hold" ? "Unhold DO First" : isUnclaimedPool ? "Claim DO First" : "Confirm Team First"}</>
                                ) : isItemPartial ? (
                                  <><Play className="h-3.5 w-3.5 mr-1.5 fill-current" /> Resume Remaining ({remainingQty} {unit})</>
                                ) : (
                                  <><Play className="h-3.5 w-3.5 mr-1.5 fill-current" /> Start {opVerb}</>
                                )}
                              </Button>
                            </div>
                          )}
                        </div>
                      )
                    }

                    if ((task.dos?.length ?? 0) <= 1) {
                      return task.loading_task_products.map((item) => renderProductCard(item))
                    }

                    return task.dos.map((childDo, doIdx) => {
                      const items = task.loading_task_products.filter((p) => p.do_id === childDo.do_id)
                      const doDone = items.filter((p) => p.status === "completed").length
                      const doActive = items.some((p) => p.status === "in_progress")
                      const doPartial = items.some((p) => p.status === "partial") || (doDone > 0 && doDone < items.length)
                      const doAllDone = items.length > 0 && doDone === items.length
                      const doWtT =
                        items.reduce((s, p) => s + ((Number(p.planned_quantity) || 0) * (Number(p.product?.unit_weight) || 0)) / 1000, 0)
                      const isCollapsed = Boolean(collapsedDos[childDo.do_id])
                      const canDropDo =
                        task.status !== "completed" &&
                        items.every((p) => p.status === "pending" && (Number(p.actual_quantity) || 0) === 0)

                      return (
                        <div
                          key={childDo.do_id}
                          className={`border rounded-2xl overflow-hidden transition-colors ${
                            doActive
                              ? "border-purple-400 bg-purple-50/25 shadow-sm"
                              : doAllDone
                                ? "border-emerald-200 bg-emerald-50/20"
                                : "border-purple-200/80 bg-purple-50/15"
                          }`}
                        >
                          <div className="px-3.5 py-2.5 bg-white border-b border-purple-100 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedDos((prev) => ({ ...prev, [childDo.do_id]: !prev[childDo.do_id] }))
                              }
                              className="flex items-center gap-2 text-left min-w-0 flex-1"
                            >
                              {isCollapsed ? (
                                <ChevronDown className="h-4 w-4 text-gray-400 flex-shrink-0" />
                              ) : (
                                <ChevronUp className="h-4 w-4 text-gray-400 flex-shrink-0" />
                              )}
                              <span className="text-xs font-extrabold text-gray-900">
                                DO {doIdx + 1}
                              </span>
                              <span className="font-mono text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 px-1.5 py-0.5 rounded">
                                {childDo.do_number}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex-shrink-0 ${
                                  doAllDone
                                    ? "bg-emerald-100 text-emerald-700"
                                    : doActive
                                      ? isUnload
                                        ? "bg-orange-100 text-orange-700"
                                        : "bg-purple-100 text-purple-700"
                                      : doPartial
                                        ? "bg-amber-100 text-amber-700"
                                        : "bg-gray-100 text-gray-600"
                                }`}
                              >
                                {doAllDone ? "✓ Done" : doActive ? `${opVerb}ing` : doPartial ? "Partial" : "Pending"}
                              </span>
                              <span className="text-[11px] text-gray-500 font-semibold truncate">
                                {doDone}/{items.length} · {doWtT.toFixed(2)} T
                              </span>
                            </button>

                            {canDropDo && (
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => handleDropChildDo(childDo.do_id, childDo.do_number)}
                                title="Drop unstarted DO from this truck"
                                className="inline-flex items-center gap-1 text-[10px] font-semibold text-red-600 hover:text-red-800 bg-red-50 hover:bg-red-100 px-2 py-1 rounded-lg flex-shrink-0"
                              >
                                <Trash2 className="h-3 w-3" /> Drop DO
                              </button>
                            )}
                          </div>

                          {!isCollapsed && (
                            <div className="p-2.5 space-y-2">
                              {items.map((item) => renderProductCard(item))}
                            </div>
                          )}
                        </div>
                      )
                    })
                  })()}
                </div>

                {/* Mobile Bottom Total Weight, Next Step & Hold/Transfer CTA */}
                <div className="lg:hidden">
                  {renderBottomActionsCard()}
                </div>
                </div>
              </div>
            )}

            {/* ══ SCREEN 4: REVIEW DISPATCH ORDER (ONLY QUANTITY EDITABLE) ════ */}
            {!loading && task && step === "review" && (
              <div className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-5 lg:items-start">
                <div className="space-y-3 lg:col-span-5 lg:sticky lg:top-20">
                {/* Read-only DO Summary */}
                <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
                  <div className="bg-purple-50/80 border-b border-purple-100 px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Truck className="h-3.5 w-3.5 text-purple-600" />
                      <span className="text-sm font-bold text-gray-900">
                        Dispatch Order Summary
                      </span>
                    </div>
                  </div>

                  <div className="px-3.5 py-2.5 divide-y divide-gray-50 text-xs">
                    <div className="py-1.5 flex items-center justify-between">
                      <span className="text-gray-500 flex items-center gap-1.5"><Truck className="h-3.5 w-3.5 text-gray-400" /> Vehicle</span>
                      <span className="font-semibold text-gray-900">{getTaskVehicleNo(task)}</span>
                    </div>
                    {getTaskDoNumbers(task).length > 0 && (
                      <div className="py-1.5 flex items-center justify-between gap-2">
                        <span className="text-gray-500 flex items-center gap-1.5">DO Number{getTaskDoNumbers(task).length > 1 ? "s" : ""}</span>
                        <span className="font-mono text-[11px] font-bold text-blue-700 text-right">
                          {getTaskDoNumbers(task).join(", ")}
                        </span>
                      </div>
                    )}
                    <div className="py-1.5 flex items-center justify-between">
                      <span className="text-gray-500 flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-gray-400" /> Bay</span>
                      <span className="font-semibold text-gray-900">Bay {String(task.bay_number ?? "—").padStart(2, "0")}</span>
                    </div>
                    <div className="py-1.5 flex items-center justify-between">
                      <span className="text-gray-500 flex items-center gap-1.5"><Users className="h-3.5 w-3.5 text-gray-400" /> Supervisor</span>
                      <span className="font-semibold text-gray-900">{task.users?.name || user?.name || "—"}</span>
                    </div>
                    {loaderNames && (
                      <div className="py-1.5 flex items-center justify-between gap-4">
                        <span className="text-gray-500 flex items-center gap-1.5 flex-shrink-0"><Users className="h-3.5 w-3.5 text-gray-400" /> Loaders</span>
                        <span className="font-semibold text-gray-900 text-right truncate">{loaderNames}</span>
                      </div>
                    )}
                    {boptNames && (
                      <div className="py-1.5 flex items-center justify-between gap-4">
                        <span className="text-gray-500 flex items-center gap-1.5 flex-shrink-0"><HardHat className="h-3.5 w-3.5 text-gray-400" /> BOPT Operator</span>
                        <span className="font-semibold text-gray-900 text-right truncate">{boptNames}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Desktop Confirm & Submit / Edit panel */}
                <div className="hidden lg:block space-y-3">
                  <div className="bg-purple-50 border border-purple-100 rounded-xl px-3.5 py-2.5 flex items-start gap-2 text-xs text-purple-900">
                    <Info className="h-4 w-4 text-purple-600 flex-shrink-0 mt-0.5" />
                    <p>Tap <strong>Edit Loaded Qty</strong> below only if you need to adjust Loaded Qty. Weight is calculated automatically.</p>
                  </div>
                  <Button
                    type="button"
                    onClick={handleConfirmSubmit}
                    disabled={busyAction !== null}
                    className="w-full h-11 bg-green-600 hover:bg-green-700 text-white font-semibold text-sm rounded-xl"
                  >
                    {busyAction === "complete-task" ? (
                      <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Submitting DO…</>
                    ) : (
                      <><CheckCircle className="h-4 w-4 mr-2" /> Confirm &amp; Submit DO</>
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (editingQty) {
                        setEditingQty(false)
                      } else {
                        setEditingQty(true)
                        setTimeout(() => {
                          firstQtyInputRef.current?.focus()
                          firstQtyInputRef.current?.select()
                        }, 30)
                      }
                    }}
                    disabled={busyAction !== null}
                    className="w-full h-10 text-sm font-semibold rounded-xl border-gray-300 text-gray-700"
                  >
                    {editingQty ? (
                      <><CheckCircle className="h-3.5 w-3.5 mr-1.5 text-green-600" /> Done Editing</>
                    ) : (
                      <><Pencil className="h-3.5 w-3.5 mr-1.5" /> Edit Loaded Qty</>
                    )}
                  </Button>
                </div>
                </div>

                {/* Right Column (Desktop): Product-wise Details (read-only unless Edit clicked) */}
                <div className="space-y-3 lg:col-span-7">
                {/* Product-wise Details (No horizontal scroll — ONLY Loaded Qty is editable via Edit button) */}
                <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
                  <div className="px-3.5 py-2.5 border-b border-gray-100 flex items-center justify-between">
                    <p className="text-xs font-bold text-gray-900">Product-wise Details</p>
                    <span className={`text-[10px] font-medium ${editingQty ? "text-purple-600" : "text-gray-400"}`}>
                      {editingQty ? "Editing Loaded Qty" : "Tap Edit to change Qty"}
                    </span>
                  </div>
                  <div className="divide-y divide-gray-100">
                    {task.loading_task_products.map((item, idx) => {
                      const pName = item.product?.name || item.product?.product_code || `Product #${item.product_id}`
                      const unit = item.product?.unit || "Units"
                      const unitWt = Number(item.product?.unit_weight) || 0
                      const breakdown = getProductRunBreakdownForOwner(
                        item,
                        task.product_runs,
                        task.supervisor_id,
                      )
                      const ownValStr = qtyInputs[item.id] ?? String(breakdown.editableOwnerQty)
                      const ownQtyNum = Number(ownValStr) || 0
                      const totalQtyNum = breakdown.lockedPriorQty + ownQtyNum
                      const wtT = ((totalQtyNum * unitWt) / 1000).toFixed(2)
                      const prodDoNumber =
                        (task.dos?.length ?? 0) > 1
                          ? task.dos.find((d) => d.do_id === item.do_id)?.do_number
                          : null
                      return (
                        <div key={item.id} className="px-3.5 py-2.5 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {prodDoNumber && (
                                  <span className="font-mono text-[9px] font-bold bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded">
                                    {prodDoNumber}
                                  </span>
                                )}
                                <p className="text-xs font-semibold text-gray-900 break-words leading-snug">{pName}</p>
                              </div>
                              {(item.started_at || item.completed_at) && (
                                <p className="text-[10px] text-emerald-700 font-medium mt-0.5">
                                  {formatShortTimeIST(item.started_at)} – {formatShortTimeIST(item.completed_at)} IST
                                  {" · "}
                                  {formatDurationMinutes(item.started_at, item.completed_at, nowMs)}
                                </p>
                              )}
                            </div>
                            <span className="text-xs font-mono font-bold text-gray-800 flex-shrink-0">
                              {wtT} T
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-gray-50 rounded-lg px-2.5 py-1.5">
                            <span className="text-gray-600">
                              DO Qty: <strong className="text-gray-900">{item.planned_quantity} {unit}</strong>
                            </span>
                            {breakdown.hasPriorLocked && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-700 bg-slate-200/80 px-2 py-0.5 rounded-full">
                                <Lock className="h-2.5 w-2.5" />
                                Prior Locked: {breakdown.lockedPriorQty}
                              </span>
                            )}
                            <div className="flex items-center gap-1.5">
                              <span className="text-gray-600">
                                {breakdown.hasPriorLocked ? "Your Qty:" : "Loaded:"}
                              </span>
                              {editingQty ? (
                                <Input
                                  ref={idx === 0 ? firstQtyInputRef : undefined}
                                  type="number"
                                  min={breakdown.hasPriorLocked ? "0" : "1"}
                                  value={ownValStr}
                                  onChange={(e) => setQtyInputs((prev) => ({ ...prev, [item.id]: e.target.value }))}
                                  disabled={busyAction !== null}
                                  className="h-7 w-20 text-center text-xs font-bold bg-white border-purple-500 ring-2 ring-purple-100"
                                />
                              ) : (
                                <span className="font-bold text-gray-900 px-2 py-0.5 rounded bg-white border border-gray-200">
                                  {breakdown.hasPriorLocked
                                    ? `${ownValStr} (Total ${totalQtyNum}) ${unit}`
                                    : `${totalQtyNum} ${unit}`}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                  <div className="px-3.5 py-2.5 bg-green-50 border-t border-green-100 flex items-center justify-between text-xs font-bold text-gray-900">
                    <span>Total ({reviewTotalDoQty} DO · {reviewTotalLoadedQty} Loaded)</span>
                    <span className="font-mono text-green-800">{reviewTotalWeightT.toFixed(2)} T</span>
                  </div>
                </div>

                {/* Mobile Info Hint & Submit Buttons */}
                <div className="lg:hidden space-y-2.5">
                {/* Info Hint */}
                <div className="bg-purple-50 border border-purple-100 rounded-xl px-3.5 py-2.5 flex items-start gap-2 text-xs text-purple-900">
                  <Info className="h-4 w-4 text-purple-600 flex-shrink-0 mt-0.5" />
                  <p>Tap <strong>Edit</strong> below only if you need to change <strong>Loaded Qty</strong>. Weight is calculated automatically.</p>
                </div>

                {/* Confirm & Submit / Edit Loaded Qty Buttons */}
                <div className="space-y-2 pt-1">
                  <Button
                    type="button"
                    onClick={handleConfirmSubmit}
                    disabled={busyAction !== null}
                    className="w-full h-11 bg-green-600 hover:bg-green-700 text-white font-semibold text-sm rounded-xl"
                  >
                    {busyAction === "complete-task" ? (
                      <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Submitting DO…</>
                    ) : (
                      <><CheckCircle className="h-4 w-4 mr-2" /> Confirm &amp; Submit DO</>
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (editingQty) {
                        setEditingQty(false)
                      } else {
                        setEditingQty(true)
                        setTimeout(() => {
                          firstQtyInputRef.current?.focus()
                          firstQtyInputRef.current?.select()
                        }, 30)
                      }
                    }}
                    disabled={busyAction !== null}
                    className="w-full h-10 text-sm font-semibold rounded-xl border-gray-300 text-gray-700"
                  >
                    {editingQty ? (
                      <><CheckCircle className="h-3.5 w-3.5 mr-1.5 text-green-600" /> Done Editing</>
                    ) : (
                      <><Pencil className="h-3.5 w-3.5 mr-1.5" /> Edit</>
                    )}
                  </Button>
                </div>
                </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {isLoadingSupervisor && <LoadingSupervisorNav activeTab="dos" />}

        {task && (
          <>
            <DoHoldModal
              open={holdModalOpen}
              onOpenChange={setHoldModalOpen}
              task={task}
              activeProduct={activeProduct}
              onSuccess={() => fetchAllData(String(task.id), true)}
            />
            <DoTransferModal
              open={transferModalOpen}
              onOpenChange={setTransferModalOpen}
              task={task}
              activeProduct={activeProduct}
              onSuccess={async () => {
                await fetchAllData(String(task.id), true)
                router.push("/dashboard")
              }}
            />
          </>
        )}

        {delayModalItem && (() => {
          const activeCategorySpec = DELAY_REASON_CATEGORIES.find((c) => c.label === delayCategory) ?? null
          return (
            <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl shadow-xl border border-gray-200 max-w-lg w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="h-5 w-5 text-red-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-bold text-gray-900">ETC Exceeded — Select Delay Reason</h3>
                    <p className="text-xs text-gray-600 mt-0.5">
                      <strong>{delayModalItem.name}</strong> took {delayModalItem.elapsedMin}m (target ETC: {delayModalItem.etcMin}m). Select a category and reason before proceeding.
                    </p>
                  </div>
                </div>

                {/* Step 1: 5 Categories */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">
                    1. Issue Category *
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {DELAY_REASON_CATEGORIES.map((cat) => {
                      const isSelected = delayCategory === cat.label
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => {
                            setDelayCategory(cat.label)
                            setDelaySubcategory("")
                          }}
                          className={`px-3 py-2 rounded-xl border text-left text-xs font-bold transition-all ${
                            isSelected
                              ? "bg-red-600 text-white border-red-600 shadow-sm"
                              : "bg-gray-50 text-gray-800 border-gray-200 hover:bg-gray-100"
                          }`}
                        >
                          <span>{cat.label}</span>
                          <span className={`ml-1 text-[10px] font-medium ${isSelected ? "text-red-100" : "text-gray-400"}`}>
                            ({cat.subcategories.length})
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Step 2: Subcategories for selected category */}
                {activeCategorySpec && (
                  <div className="space-y-1.5 pt-1 border-t border-gray-100">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">
                      2. {activeCategorySpec.label} Reason *
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {activeCategorySpec.subcategories.map((sub, idx) => {
                        const isSubSelected = delaySubcategory === sub
                        return (
                          <button
                            key={sub}
                            type="button"
                            onClick={() => setDelaySubcategory(sub)}
                            className={`px-3 py-2 rounded-xl border text-left text-xs font-semibold transition-all flex items-center justify-between gap-2 ${
                              isSubSelected
                                ? "bg-purple-600 text-white border-purple-600 shadow-sm"
                                : "bg-white text-gray-800 border-gray-200 hover:bg-purple-50"
                            }`}
                          >
                            <span className="truncate">
                              {String(idx + 1).padStart(2, "0")} {sub}
                            </span>
                            {isSubSelected && <span className="text-[10px] font-bold">✓</span>}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                  <Button variant="outline" size="sm" onClick={() => setDelayModalItem(null)} disabled={busyAction !== null}>
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    className="bg-red-600 hover:bg-red-700 text-white"
                    disabled={!delayCategory || !delaySubcategory || busyAction !== null}
                    onClick={handleSubmitDelayModal}
                  >
                    {busyAction !== null ? "Saving…" : delayModalItem.mode === "end" ? "Save & Stop Product" : "Save & Continue"}
                  </Button>
                </div>
              </div>
            </div>
          )
        })()}
      </div>
    </div>
  )
}

export default function TaskLivePage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <Loader2 className="h-7 w-7 animate-spin text-purple-600" />
      </div>
    }>
      <TaskLiveContent />
    </Suspense>
  )
}

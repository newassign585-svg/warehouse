"use client"

import { useState, useEffect, useCallback, useMemo } from "react"
import Link from "next/link"
import {
  Warehouse,
  Clock,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Pencil,
  MessageSquarePlus,
  RefreshCw,
  Calendar,
  Truck,
  ExternalLink,
  ShieldCheck,
  PauseCircle,
  Activity,
} from "lucide-react"
import Sidebar from "@/components/sidebar"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { getCurrentOperationalDate } from "@/lib/utils"
import {
  INCHARGE_DELAY_REASON_CATEGORIES,
  BAY_IDLE_REASONS,
} from "@/lib/reason-masters"

interface BayTaskSummary {
  taskId: number
  vehicleNo: string
  doNumbers: string[]
  status: string
  taskType: string
  supervisorName: string
  startedAt: string | null
  completedAt: string | null
  heldAt: string | null
  holdReason: string | null
  currentProduct: {
    name: string
    startedAt: string | null
    etcMin: number
    elapsedMin: number
  } | null
  totalProducts: number
  completedProducts: number
}

interface InchargeLogItem {
  id: number
  inchargeType: "delay_review" | "bay_idle" | "runtime_note"
  taskId: number
  productLogId: number | null
  bayNumber: string | null
  vehicleNo: string | null
  title: string
  detail: string
  note: string | null
  idleMinutes: number | null
  loggedBy: string
  createdAt: string
}

interface BayStatusItem {
  bayNumber: string
  activeTask: BayTaskSummary | null
  completedCount: number
  pendingCount: number
  totalTasksCount: number
  lastActivityAt: string | null
  idleMinutes: number
  isIdleOver10Min: boolean
  needsIdleReason: boolean
  latestIdleLog: InchargeLogItem | null
  bayNotesCount: number
  tasks: BayTaskSummary[]
}

interface DelayReviewItem {
  taskId: number
  productLogId: number
  vehicleNo: string
  doNumbers: string[]
  bayNumber: string
  supervisorName: string
  productName: string
  productCode: string | null
  weightT: number
  etcMin: number
  actualMin: number
  excessMin: number
  delayReason: string | null
  reviewStatus: "pending" | "approved" | "disapproved" | "edited"
  reviewedBy: string | null
  reviewedAt: string | null
  reviewNote: string | null
  previousReason: string | null
}

interface VehicleOption {
  taskId: number
  vehicleNo: string
  doNumbers: string[]
  bayNumber: string
  status: string
  supervisorName: string
}

type ActiveTab = "bays" | "delays" | "notes"
type BayFilter = "all" | "active" | "idle_alert" | "held"
type DelayFilter = "all" | "pending" | "approved" | "disapproved" | "edited"

function formatDurationMin(mins: number): string {
  const m = Math.max(0, Math.round(mins))
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  const rem = m % 60
  return rem > 0 ? `${h}h ${rem}m` : `${h}h`
}

function formatTimeIST(iso: string | null | undefined): string {
  if (!iso) return "—"
  const norm = iso.includes("+") || iso.endsWith("Z") ? iso : `${iso}Z`
  const d = new Date(norm)
  if (Number.isNaN(d.getTime())) return "—"
  return d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  })
}

export default function BayInchargeDashboard() {
  const [date, setDate] = useState<string>(() => getCurrentOperationalDate())
  const [activeTab, setActiveTab] = useState<ActiveTab>("bays")
  const [bayFilter, setBayFilter] = useState<BayFilter>("all")
  const [delayFilter, setDelayFilter] = useState<DelayFilter>("all")

  const [bays, setBays] = useState<BayStatusItem[]>([])
  const [delayItems, setDelayItems] = useState<DelayReviewItem[]>([])
  const [vehicles, setVehicles] = useState<VehicleOption[]>([])
  const [inchargeLogs, setInchargeLogs] = useState<InchargeLogItem[]>([])
  const [loading, setLoading] = useState<boolean>(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [saving, setSaving] = useState<boolean>(false)

  // Modal: Delay Reason Review (Approve / Disapprove / Edit)
  const [reviewModalItem, setReviewModalItem] = useState<DelayReviewItem | null>(null)
  const [reviewAction, setReviewAction] = useState<"edited" | "disapproved">("edited")
  const [selectedCategory, setSelectedCategory] = useState<string>("")
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>("")
  const [reviewNote, setReviewNote] = useState<string>("")

  // Modal: Bay Idle > 10m Reason
  const [idleModalBay, setIdleModalBay] = useState<BayStatusItem | null>(null)
  const [idleReason, setIdleReason] = useState<string>(BAY_IDLE_REASONS[0])
  const [idleCustomDesc, setIdleCustomDesc] = useState<string>("")

  // Modal: Runtime Note (Bay or Vehicle)
  const [noteModalOpen, setNoteModalOpen] = useState<boolean>(false)
  const [noteTargetType, setNoteTargetType] = useState<"bay" | "vehicle">("bay")
  const [noteBayNumber, setNoteBayNumber] = useState<string>("1")
  const [noteTaskId, setNoteTaskId] = useState<string>("")
  const [noteDescription, setNoteDescription] = useState<string>("")

  // Modal: Bay Activity Detail
  const [selectedBayDetail, setSelectedBayDetail] = useState<BayStatusItem | null>(null)

  const fetchActivity = useCallback(async () => {
    try {
      setErrorMsg(null)
      const res = await fetch(`/api/incharge/bay-activity?date=${encodeURIComponent(date)}`, {
        cache: "no-store",
      })
      const json = await res.json()
      if (!res.ok) {
        setErrorMsg(json.error || "Failed to load Bay Incharge data")
        return
      }
      setBays(json.bays ?? [])
      setDelayItems(json.delayItems ?? [])
      setVehicles(json.vehicles ?? [])
      setInchargeLogs(json.inchargeLogs ?? [])
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Network error")
    } finally {
      setLoading(false)
    }
  }, [date])

  useEffect(() => {
    setLoading(true)
    fetchActivity()
    const timer = setInterval(fetchActivity, 30000)
    return () => clearInterval(timer)
  }, [fetchActivity])

  const stats = useMemo(() => {
    const activeBays = bays.filter((b) => b.activeTask && b.activeTask.status === "in_progress").length
    const heldBays = bays.filter((b) => b.activeTask && b.activeTask.status === "held").length
    const idleAlertBays = bays.filter((b) => b.needsIdleReason).length
    const pendingDelays = delayItems.filter((d) => d.reviewStatus === "pending").length
    return { activeBays, heldBays, idleAlertBays, pendingDelays }
  }, [bays, delayItems])

  const filteredBays = useMemo(() => {
    if (bayFilter === "active") return bays.filter((b) => b.activeTask !== null)
    if (bayFilter === "idle_alert") return bays.filter((b) => b.isIdleOver10Min)
    if (bayFilter === "held") return bays.filter((b) => b.activeTask?.status === "held")
    return bays
  }, [bays, bayFilter])

  const filteredDelays = useMemo(() => {
    if (delayFilter === "all") return delayItems
    return delayItems.filter((d) => d.reviewStatus === delayFilter)
  }, [delayItems, delayFilter])

  const selectedCategoryObj = useMemo(
    () => INCHARGE_DELAY_REASON_CATEGORIES.find((c) => c.label === selectedCategory) ?? null,
    [selectedCategory],
  )

  const handleQuickApprove = async (item: DelayReviewItem) => {
    setSaving(true)
    try {
      const res = await fetch("/api/incharge/bay-activity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "review_delay_reason",
          taskId: item.taskId,
          productLogId: item.productLogId,
          decision: "approved",
          operationalDate: date,
        }),
      })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        setErrorMsg(j.error || "Failed to approve reason")
        return
      }
      await fetchActivity()
    } finally {
      setSaving(false)
    }
  }

  const openReviewModal = (item: DelayReviewItem, mode: "edited" | "disapproved") => {
    setReviewModalItem(item)
    setReviewAction(mode)
    setReviewNote("")
    // Pre-populate category/subcategory if existing reason matches
    let matchedCat = ""
    let matchedSub = ""
    if (item.delayReason) {
      for (const cat of INCHARGE_DELAY_REASON_CATEGORIES) {
        for (const sub of cat.subcategories) {
          if (item.delayReason.toLowerCase().includes(sub.toLowerCase())) {
            matchedCat = cat.label
            matchedSub = sub
            break
          }
        }
        if (matchedCat) break
      }
    }
    setSelectedCategory(matchedCat)
    setSelectedSubcategory(matchedSub)
  }

  const handleSubmitReviewModal = async () => {
    if (!reviewModalItem) return
    setSaving(true)
    try {
      const payload: Record<string, unknown> = {
        action: "review_delay_reason",
        taskId: reviewModalItem.taskId,
        productLogId: reviewModalItem.productLogId,
        decision: reviewAction,
        note: reviewNote.trim(),
        operationalDate: date,
      }
      if (selectedCategory && selectedSubcategory) {
        payload.delayCategory = selectedCategory
        payload.delaySubcategory = selectedSubcategory
      }
      const res = await fetch("/api/incharge/bay-activity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) {
        setErrorMsg(j.error || "Failed to save review")
        return
      }
      setReviewModalItem(null)
      await fetchActivity()
    } finally {
      setSaving(false)
    }
  }

  const handleSubmitIdleReason = async () => {
    if (!idleModalBay) return
    setSaving(true)
    try {
      const res = await fetch("/api/incharge/bay-activity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "log_bay_idle",
          bayNumber: idleModalBay.bayNumber,
          idleMinutes: idleModalBay.idleMinutes,
          reason: idleReason,
          description: idleCustomDesc.trim(),
          operationalDate: date,
        }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) {
        setErrorMsg(j.error || "Failed to save idle reason")
        return
      }
      setIdleModalBay(null)
      setIdleCustomDesc("")
      await fetchActivity()
    } finally {
      setSaving(false)
    }
  }

  const openRuntimeNoteModal = (opts: {
    targetType: "bay" | "vehicle"
    bayNumber?: string
    taskId?: number
  }) => {
    setNoteTargetType(opts.targetType)
    setNoteBayNumber(opts.bayNumber || "1")
    setNoteTaskId(opts.taskId ? String(opts.taskId) : vehicles[0] ? String(vehicles[0].taskId) : "")
    setNoteDescription("")
    setNoteModalOpen(true)
  }

  const handleSubmitRuntimeNote = async () => {
    if (!noteDescription.trim()) return
    setSaving(true)
    try {
      const selectedVeh = vehicles.find((v) => String(v.taskId) === noteTaskId)
      const res = await fetch("/api/incharge/bay-activity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_runtime_note",
          targetType: noteTargetType,
          bayNumber: noteTargetType === "bay" ? noteBayNumber : selectedVeh?.bayNumber || "",
          taskId: noteTargetType === "vehicle" && selectedVeh ? selectedVeh.taskId : undefined,
          vehicleNo: noteTargetType === "vehicle" && selectedVeh ? selectedVeh.vehicleNo : undefined,
          description: noteDescription.trim(),
          operationalDate: date,
        }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) {
        setErrorMsg(j.error || "Failed to add runtime description")
        return
      }
      setNoteModalOpen(false)
      setNoteDescription("")
      await fetchActivity()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex">
      <div className="hidden md:block">
        <Sidebar />
      </div>

      <main className="flex-1 min-w-0 pb-20 md:pb-8">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 space-y-4">
          {/* Header */}
          <div className="bg-white border border-gray-100 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-purple-600 text-white flex items-center justify-center flex-shrink-0 shadow-sm">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-extrabold text-gray-900 leading-tight">
                  Bay Incharge Control Center
                </h1>
                <p className="text-xs text-gray-500">
                  Live bay activity, delay reason approvals &amp; idle/runtime logs
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 bg-gray-50 border border-gray-200 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-gray-700">
                <Calendar className="h-3.5 w-3.5 text-purple-600" />
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="bg-transparent outline-none text-xs font-bold text-gray-800"
                />
              </div>
              <button
                type="button"
                onClick={() => openRuntimeNoteModal({ targetType: "bay", bayNumber: "1" })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-sm transition-colors"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                <span>Add Runtime Note</span>
              </button>
              <button
                type="button"
                onClick={fetchActivity}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700"
                title="Refresh"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg(null)} className="underline">
                Dismiss
              </button>
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-gray-100 rounded-2xl p-3.5 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold text-gray-500">Active Bays</p>
                <p className="text-2xl font-black text-gray-900">
                  {stats.activeBays}
                  <span className="text-xs font-bold text-gray-400 ml-1">/ 12</span>
                </p>
              </div>
              <div className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <Activity className="h-4 w-4" />
              </div>
            </div>

            <div className="bg-white border border-gray-100 rounded-2xl p-3.5 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold text-gray-500">Idle &gt; 10m (Needs Reason)</p>
                <p className={`text-2xl font-black ${stats.idleAlertBays > 0 ? "text-amber-600" : "text-gray-900"}`}>
                  {stats.idleAlertBays}
                </p>
              </div>
              <div className={`h-9 w-9 rounded-xl flex items-center justify-center ${stats.idleAlertBays > 0 ? "bg-amber-50 text-amber-600" : "bg-gray-50 text-gray-500"}`}>
                <Clock className="h-4 w-4" />
              </div>
            </div>

            <div className="bg-white border border-gray-100 rounded-2xl p-3.5 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold text-gray-500">Pending Delay Reviews</p>
                <p className={`text-2xl font-black ${stats.pendingDelays > 0 ? "text-purple-700" : "text-gray-900"}`}>
                  {stats.pendingDelays}
                </p>
              </div>
              <div className="h-9 w-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
                <AlertTriangle className="h-4 w-4" />
              </div>
            </div>

            <div className="bg-white border border-gray-100 rounded-2xl p-3.5 shadow-sm flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold text-gray-500">Held / Notes Today</p>
                <p className="text-2xl font-black text-gray-900">
                  {stats.heldBays}
                  <span className="text-xs font-bold text-gray-400 ml-1">held · {inchargeLogs.length} logs</span>
                </p>
              </div>
              <div className="h-9 w-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <Warehouse className="h-4 w-4" />
              </div>
            </div>
          </div>

          {/* Desktop Tabs */}
          <div className="hidden md:flex items-center gap-2 bg-white border border-gray-100 rounded-2xl p-1.5 shadow-sm">
            <button
              type="button"
              onClick={() => setActiveTab("bays")}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-2 ${
                activeTab === "bays" ? "bg-purple-600 text-white shadow-sm" : "text-gray-600 hover:bg-gray-50"
              }`}
            >
              <Warehouse className="h-4 w-4" />
              <span>Live Bay Activity (12 Bays)</span>
              {stats.idleAlertBays > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${activeTab === "bays" ? "bg-white text-amber-700" : "bg-amber-100 text-amber-800"}`}>
                  {stats.idleAlertBays} idle
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("delays")}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-2 ${
                activeTab === "delays" ? "bg-purple-600 text-white shadow-sm" : "text-gray-600 hover:bg-gray-50"
              }`}
            >
              <AlertTriangle className="h-4 w-4" />
              <span>Delay Reason Approvals</span>
              {stats.pendingDelays > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${activeTab === "delays" ? "bg-white text-purple-700" : "bg-purple-100 text-purple-700"}`}>
                  {stats.pendingDelays}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("notes")}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-2 ${
                activeTab === "notes" ? "bg-purple-600 text-white shadow-sm" : "text-gray-600 hover:bg-gray-50"
              }`}
            >
              <MessageSquarePlus className="h-4 w-4" />
              <span>Runtime Notes &amp; Idle Logs ({inchargeLogs.length})</span>
            </button>
          </div>

          {/* TAB 1: LIVE BAY ACTIVITY */}
          {activeTab === "bays" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: "all", label: "All 12 Bays" },
                    { key: "active", label: "Active / Held" },
                    { key: "idle_alert", label: "Idle > 10m" },
                    { key: "held", label: "On Hold" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setBayFilter(f.key)}
                    className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors ${
                      bayFilter === f.key
                        ? "bg-gray-900 text-white border-gray-900"
                        : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {filteredBays.map((bay) => {
                  const active = bay.activeTask
                  const isHeld = active?.status === "held"
                  return (
                    <div
                      key={bay.bayNumber}
                      className={`bg-white rounded-2xl border p-4 shadow-sm flex flex-col justify-between space-y-3 ${
                        isHeld
                          ? "border-amber-300 bg-amber-50/20"
                          : active
                            ? "border-emerald-200"
                            : bay.needsIdleReason
                              ? "border-amber-300"
                              : "border-gray-100"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-1 rounded-lg bg-gray-900 text-white text-xs font-extrabold">
                            Bay {bay.bayNumber.padStart(2, "0")}
                          </span>
                          {active ? (
                            isHeld ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
                                <PauseCircle className="h-3 w-3" /> On Hold
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-bold">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-pulse" />
                                Active
                              </span>
                            )
                          ) : (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                bay.isIdleOver10Min
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-gray-100 text-gray-600"
                              }`}
                            >
                              <Clock className="h-3 w-3" />
                              {bay.idleMinutes > 0 ? `Idle ${formatDurationMin(bay.idleMinutes)}` : "Idle"}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedBayDetail(bay)}
                          className="text-[11px] font-bold text-purple-600 hover:text-purple-800"
                        >
                          {bay.totalTasksCount} tasks · View
                        </button>
                      </div>

                      {active ? (
                        <div className="space-y-1.5 bg-gray-50/80 rounded-xl p-2.5 border border-gray-100">
                          <div className="flex items-center justify-between gap-2">
                            <Link
                              href={`/simple-task-detail/${active.taskId}`}
                              className="text-sm font-extrabold text-gray-900 hover:text-purple-700 inline-flex items-center gap-1 truncate"
                            >
                              <Truck className="h-3.5 w-3.5 text-purple-600 flex-shrink-0" />
                              <span className="truncate">{active.vehicleNo}</span>
                              <ExternalLink className="h-3 w-3 text-gray-400 flex-shrink-0" />
                            </Link>
                            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">
                              {active.taskType}
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-600 truncate">
                            SV: <strong className="text-gray-800">{active.supervisorName}</strong> ·{" "}
                            DO: <strong className="text-gray-800">{active.doNumbers.join(", ") || "—"}</strong>
                          </p>
                          {active.currentProduct && (
                            <div className="flex items-center justify-between text-[11px] pt-1 border-t border-gray-200/70">
                              <span className="font-semibold text-gray-700 truncate pr-2">
                                {active.currentProduct.name}
                              </span>
                              <span
                                className={`font-extrabold tabular-nums flex-shrink-0 ${
                                  active.currentProduct.etcMin > 0 &&
                                  active.currentProduct.elapsedMin > active.currentProduct.etcMin
                                    ? "text-rose-600"
                                    : "text-emerald-700"
                                }`}
                              >
                                {active.currentProduct.elapsedMin.toFixed(0)}m / {active.currentProduct.etcMin.toFixed(0)}m ETC
                              </span>
                            </div>
                          )}
                          {isHeld && active.holdReason && (
                            <p className="text-[11px] text-amber-800 font-semibold">
                              Hold: {active.holdReason}
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-1.5 bg-gray-50/60 rounded-xl p-2.5 border border-dashed border-gray-200 text-xs">
                          <p className="text-gray-500">
                            Completed today: <strong className="text-gray-800">{bay.completedCount}</strong>
                            {bay.lastActivityAt && (
                              <span> · Last active {formatTimeIST(bay.lastActivityAt)}</span>
                            )}
                          </p>
                          {bay.latestIdleLog && (
                            <p className="text-[11px] text-purple-800 font-semibold truncate">
                              Idle Reason: {bay.latestIdleLog.detail}
                            </p>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openRuntimeNoteModal({ targetType: "bay", bayNumber: bay.bayNumber })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-[11px] font-bold text-gray-700"
                          >
                            <MessageSquarePlus className="h-3 w-3 text-purple-600" />
                            <span>Bay Note{bay.bayNotesCount > 0 ? ` (${bay.bayNotesCount})` : ""}</span>
                          </button>
                          {active && (
                            <button
                              type="button"
                              onClick={() =>
                                openRuntimeNoteModal({ targetType: "vehicle", taskId: active.taskId })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-[11px] font-bold text-gray-700"
                            >
                              <Truck className="h-3 w-3 text-blue-600" />
                              <span>Vehicle Note</span>
                            </button>
                          )}
                        </div>

                        {bay.isIdleOver10Min && (
                          <button
                            type="button"
                            onClick={() => {
                              setIdleModalBay(bay)
                              setIdleReason(BAY_IDLE_REASONS[0])
                              setIdleCustomDesc("")
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-colors ${
                              bay.needsIdleReason
                                ? "bg-amber-500 hover:bg-amber-600 text-white"
                                : "bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100"
                            }`}
                          >
                            <AlertTriangle className="h-3 w-3" />
                            <span>{bay.needsIdleReason ? "Enter Idle Reason" : "Update Idle Reason"}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* TAB 2: DELAY REASON APPROVALS */}
          {activeTab === "delays" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: "all", label: `All (${delayItems.length})` },
                    { key: "pending", label: "Pending" },
                    { key: "approved", label: "Approved" },
                    { key: "disapproved", label: "Disapproved" },
                    { key: "edited", label: "Edited" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setDelayFilter(f.key)}
                    className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors ${
                      delayFilter === f.key
                        ? "bg-gray-900 text-white border-gray-900"
                        : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {filteredDelays.length === 0 ? (
                <div className="bg-white border border-gray-100 rounded-2xl p-8 text-center text-xs text-gray-400">
                  No delayed product reasons found for this filter on {date}.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredDelays.map((item) => {
                    const badgeClass =
                      item.reviewStatus === "approved"
                        ? "bg-emerald-100 text-emerald-700"
                        : item.reviewStatus === "disapproved"
                          ? "bg-rose-100 text-rose-700"
                          : item.reviewStatus === "edited"
                            ? "bg-blue-100 text-blue-700"
                            : "bg-amber-100 text-amber-800"
                    return (
                      <div
                        key={item.productLogId}
                        className="bg-white border border-gray-100 rounded-2xl p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                      >
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold text-gray-900">
                              {item.vehicleNo}
                            </span>
                            {item.bayNumber && (
                              <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-700 text-[11px] font-bold">
                                Bay {item.bayNumber.padStart(2, "0")}
                              </span>
                            )}
                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold uppercase ${badgeClass}`}>
                              {item.reviewStatus}
                            </span>
                            <span className="text-xs text-gray-500">
                              SV: <strong className="text-gray-800">{item.supervisorName}</strong>
                            </span>
                          </div>

                          <p className="text-xs font-semibold text-gray-800">
                            {item.productName}
                            {item.productCode ? ` (${item.productCode})` : ""} · {item.weightT.toFixed(2)} T
                            <span className="text-gray-400 mx-1.5">|</span>
                            ETC: <strong>{item.etcMin.toFixed(1)}m</strong> → Actual:{" "}
                            <strong className="text-rose-600">{item.actualMin.toFixed(1)}m</strong>
                            {item.excessMin > 0 && (
                              <span className="text-rose-600 font-bold"> (+{item.excessMin.toFixed(1)}m)</span>
                            )}
                          </p>

                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="text-gray-500">Reason:</span>
                            <span className="px-2.5 py-0.5 rounded-lg bg-purple-50 border border-purple-200 text-purple-900 font-bold">
                              {item.delayReason || "No reason submitted"}
                            </span>
                            {item.reviewedBy && (
                              <span className="text-[11px] text-gray-500">
                                Reviewed by <strong>{item.reviewedBy}</strong> at {formatTimeIST(item.reviewedAt)}
                                {item.reviewNote ? ` — "${item.reviewNote}"` : ""}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleQuickApprove(item)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => openReviewModal(item, "disapproved")}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Disapprove</span>
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => openReviewModal(item, "edited")}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 border border-purple-200 text-purple-800 text-xs font-bold"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Edit Reason</span>
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: RUNTIME NOTES & IDLE LOGS */}
          {activeTab === "notes" && (
            <div className="space-y-3">
              <div className="bg-white border border-gray-100 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold text-gray-900">
                    Bay Idle Reasons &amp; Runtime Descriptions
                  </h2>
                  <p className="text-xs text-gray-500">
                    Add runtime notes for any bay or vehicle, or inspect idle &gt; 10m and delay review logs.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openRuntimeNoteModal({ targetType: "bay", bayNumber: "1" })}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold"
                  >
                    <Warehouse className="h-3.5 w-3.5" />
                    <span>Add Bay Note</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openRuntimeNoteModal({ targetType: "vehicle" })}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-purple-200 bg-purple-50 hover:bg-purple-100 text-purple-800 text-xs font-bold"
                  >
                    <Truck className="h-3.5 w-3.5" />
                    <span>Add Vehicle Note</span>
                  </button>
                </div>
              </div>

              {inchargeLogs.length === 0 ? (
                <div className="bg-white border border-gray-100 rounded-2xl p-8 text-center text-xs text-gray-400">
                  No Bay Incharge notes, idle reasons, or delay reviews logged on {date}.
                </div>
              ) : (
                <div className="bg-white border border-gray-100 rounded-2xl divide-y divide-gray-100 shadow-sm">
                  {inchargeLogs.map((log) => (
                    <div key={log.id} className="p-3.5 flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                              log.inchargeType === "bay_idle"
                                ? "bg-amber-100 text-amber-800"
                                : log.inchargeType === "delay_review"
                                  ? "bg-purple-100 text-purple-800"
                                  : "bg-blue-100 text-blue-800"
                            }`}
                          >
                            {log.title}
                          </span>
                          {log.bayNumber && (
                            <span className="text-xs font-bold text-gray-700">
                              Bay {log.bayNumber.padStart(2, "0")}
                            </span>
                          )}
                          {log.vehicleNo && (
                            <span className="text-xs font-bold text-gray-900">{log.vehicleNo}</span>
                          )}
                          {log.idleMinutes !== null && (
                            <span className="text-[11px] font-semibold text-amber-700">
                              ({formatDurationMin(log.idleMinutes)} idle)
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-semibold text-gray-800">{log.detail}</p>
                        {log.note && log.note !== log.detail && (
                          <p className="text-xs text-gray-600">{log.note}</p>
                        )}
                        <p className="text-[11px] text-gray-400">Logged by {log.loggedBy}</p>
                      </div>
                      <span className="text-[11px] font-mono text-gray-400 flex-shrink-0">
                        {formatTimeIST(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Mobile Sticky Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-gray-200 grid grid-cols-3 h-14">
        <button
          type="button"
          onClick={() => setActiveTab("bays")}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold ${
            activeTab === "bays" ? "text-purple-700" : "text-gray-500"
          }`}
        >
          <Warehouse className="h-4 w-4" />
          <span>Bays</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("delays")}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold relative ${
            activeTab === "delays" ? "text-purple-700" : "text-gray-500"
          }`}
        >
          <AlertTriangle className="h-4 w-4" />
          <span>Delays{stats.pendingDelays > 0 ? ` (${stats.pendingDelays})` : ""}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("notes")}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold ${
            activeTab === "notes" ? "text-purple-700" : "text-gray-500"
          }`}
        >
          <MessageSquarePlus className="h-4 w-4" />
          <span>Notes &amp; Idle</span>
        </button>
      </nav>

      {/* Modal: Edit / Disapprove Delay Reason */}
      <Dialog open={reviewModalItem !== null} onOpenChange={(o) => !o && setReviewModalItem(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold text-gray-900">
              {reviewAction === "edited" ? "Edit Delay Reason" : "Disapprove Delay Reason"}
            </DialogTitle>
          </DialogHeader>
          {reviewModalItem && (
            <div className="space-y-3 text-xs">
              <div className="bg-gray-50 border border-gray-100 rounded-xl p-3 space-y-1">
                <p className="font-extrabold text-gray-900">
                  {reviewModalItem.vehicleNo} · {reviewModalItem.productName}
                </p>
                <p className="text-gray-600">
                  Supervisor Reason: <strong>{reviewModalItem.delayReason || "None"}</strong>
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-gray-700 block">
                  {reviewAction === "edited"
                    ? "Select Corrected Delay Category *"
                    : "Optional Corrected Category"}
                </label>
                <select
                  value={selectedCategory}
                  onChange={(e) => {
                    setSelectedCategory(e.target.value)
                    setSelectedSubcategory("")
                  }}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white"
                >
                  <option value="">Select category...</option>
                  {INCHARGE_DELAY_REASON_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.label}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              {selectedCategoryObj && (
                <div className="space-y-1.5">
                  <label className="font-bold text-gray-700 block">Subcategory *</label>
                  <select
                    value={selectedSubcategory}
                    onChange={(e) => setSelectedSubcategory(e.target.value)}
                    className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white"
                  >
                    <option value="">Select subcategory...</option>
                    {selectedCategoryObj.subcategories.map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="font-bold text-gray-700 block">
                  Incharge Note {reviewAction === "disapproved" && !selectedSubcategory ? "*" : "(Optional)"}
                </label>
                <textarea
                  rows={3}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Enter reason / remarks..."
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReviewModalItem(null)}
                  className="px-3.5 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSubmitReviewModal}
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-xs font-bold"
                >
                  {saving ? "Saving..." : "Save Decision"}
                </button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal: Bay Idle > 10m Reason */}
      <Dialog open={idleModalBay !== null} onOpenChange={(o) => !o && setIdleModalBay(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold text-gray-900">
              Bay {idleModalBay?.bayNumber.padStart(2, "0")} Idle Reason ({formatDurationMin(idleModalBay?.idleMinutes ?? 0)})
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <label className="font-bold text-gray-700 block">Idle Reason *</label>
              <select
                value={idleReason}
                onChange={(e) => setIdleReason(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white"
              >
                {BAY_IDLE_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="font-bold text-gray-700 block">Additional Description (Optional)</label>
              <textarea
                rows={3}
                value={idleCustomDesc}
                onChange={(e) => setIdleCustomDesc(e.target.value)}
                placeholder="Explain why bay has been idle > 10 mins..."
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIdleModalBay(null)}
                className="px-3.5 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSubmitIdleReason}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-bold"
              >
                {saving ? "Saving..." : "Submit Idle Reason"}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal: Runtime Description (Bay or Vehicle) */}
      <Dialog open={noteModalOpen} onOpenChange={setNoteModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold text-gray-900">
              Add Runtime Description
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2 bg-gray-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setNoteTargetType("bay")}
                className={`py-1.5 rounded-lg font-bold ${
                  noteTargetType === "bay" ? "bg-white text-purple-700 shadow-sm" : "text-gray-600"
                }`}
              >
                Bay
              </button>
              <button
                type="button"
                onClick={() => setNoteTargetType("vehicle")}
                className={`py-1.5 rounded-lg font-bold ${
                  noteTargetType === "vehicle" ? "bg-white text-purple-700 shadow-sm" : "text-gray-600"
                }`}
              >
                Vehicle
              </button>
            </div>

            {noteTargetType === "bay" ? (
              <div className="space-y-1.5">
                <label className="font-bold text-gray-700 block">Select Bay *</label>
                <select
                  value={noteBayNumber}
                  onChange={(e) => setNoteBayNumber(e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white"
                >
                  {Array.from({ length: 12 }, (_, i) => String(i + 1)).map((b) => (
                    <option key={b} value={b}>
                      Bay {b.padStart(2, "0")}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="font-bold text-gray-700 block">Select Vehicle *</label>
                <select
                  value={noteTaskId}
                  onChange={(e) => setNoteTaskId(e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs font-semibold bg-white"
                >
                  <option value="">Select vehicle...</option>
                  {vehicles.map((v) => (
                    <option key={v.taskId} value={String(v.taskId)}>
                      {v.vehicleNo} {v.bayNumber ? `(Bay ${v.bayNumber.padStart(2, "0")})` : ""} · {v.status}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="font-bold text-gray-700 block">Runtime Description *</label>
              <textarea
                rows={3}
                value={noteDescription}
                onChange={(e) => setNoteDescription(e.target.value)}
                placeholder="Enter runtime observation, issue, or bay/vehicle note..."
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNoteModalOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || !noteDescription.trim()}
                onClick={handleSubmitRuntimeNote}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-xs font-bold"
              >
                {saving ? "Saving..." : "Save Note"}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal: Bay Task History */}
      <Dialog open={selectedBayDetail !== null} onOpenChange={(o) => !o && setSelectedBayDetail(null)}>
        <DialogContent className="sm:max-w-lg max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold text-gray-900">
              Bay {selectedBayDetail?.bayNumber.padStart(2, "0")} Activity ({selectedBayDetail?.tasks.length ?? 0} tasks)
            </DialogTitle>
          </DialogHeader>
          <div className="overflow-y-auto divide-y divide-gray-100 pr-1">
            {(selectedBayDetail?.tasks ?? []).length === 0 ? (
              <div className="py-8 text-center text-xs text-gray-400">
                No tasks scheduled on this bay for {date}.
              </div>
            ) : (
              (selectedBayDetail?.tasks ?? []).map((t) => (
                <Link
                  key={t.taskId}
                  href={`/simple-task-detail/${t.taskId}`}
                  className="py-2.5 flex items-center justify-between gap-2 hover:bg-gray-50 px-2 rounded-lg text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-extrabold text-gray-900 truncate">{t.vehicleNo}</p>
                    <p className="text-[11px] text-gray-500 truncate">
                      SV: {t.supervisorName} · DO: {t.doNumbers.join(", ") || "—"} · {t.completedProducts}/{t.totalProducts} products
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 text-[10px] font-bold uppercase flex-shrink-0">
                    {t.status}
                  </span>
                </Link>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

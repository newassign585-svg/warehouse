"use client"

import { useState, useEffect, useCallback, useMemo, useRef } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import {
  Warehouse,
  Clock,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  MessageSquarePlus,
  RefreshCw,
  Calendar,
  Truck,
  Bell,
  User,
  Home,
  ClipboardCheck,
  MoreHorizontal,
  FileText,
  Hourglass,
  PlayCircle,
  PackageOpen,
  Layers,
  ChevronRight,
  ArrowLeft,
  Info,
  BarChart3,
  ExternalLink,
  Search,
  Users,
  Weight,
  Filter,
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
  handoverPending?: boolean
  supervisorName: string
  loaderNames?: string[]
  boptNames?: string[]
  loadedT?: number
  totalEtcMin?: number
  elapsedMin?: number
  delayMin?: number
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

interface OverviewMetrics {
  dosCreated: number
  totalTrucks?: number
  trucksAssigned: number
  completedCount: number
  pendingCount: number
  currentlyLoading: number
  currentlyUnloading: number
  loadedYetToDispatchT: number
  dispatchedT: number
  activeBaysCount: number
  totalBaysCount: number
}

type ActiveTab = "dashboard" | "bays" | "approvals" | "more"
type ApprovalSubTab = "delays" | "inactivity"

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

function formatClockHm(mins: number): string {
  const m = Math.max(0, Math.round(mins))
  const h = Math.floor(m / 60)
  const rem = m % 60
  return `${String(h).padStart(2, "0")}h ${String(rem).padStart(2, "0")}m`
}

function formatShortPersonName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean)
  if (parts.length <= 1) return parts[0] ?? ""
  const first = parts[0]
  const lastInitial = parts[parts.length - 1].charAt(0).toUpperCase()
  return `${first} ${lastInitial}.`
}

function formatDateLabel(dateStr: string, todayStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number)
  const dt = new Date(y, (m || 1) - 1, d || 1)
  const short = dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short" })
  return dateStr === todayStr ? `Today, ${short}` : short
}

export default function BayInchargeDashboard() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const todayStr = useMemo(() => getCurrentOperationalDate(), [])

  const parseTab = (raw: string | null): ActiveTab =>
    raw === "bays" || raw === "approvals" || raw === "more" ? raw : "dashboard"
  const parseSubTab = (raw: string | null): ApprovalSubTab =>
    raw === "inactivity" ? "inactivity" : "delays"
  const parseBayFilter = (raw: string | null): "all" | "active" | "inactive" | "idle" =>
    raw === "active" || raw === "inactive" || raw === "idle" ? raw : "all"

  const [date, setDate] = useState<string>(() => searchParams.get("date") || getCurrentOperationalDate())
  const dateInputRef = useRef<HTMLInputElement | null>(null)

  const [activeTab, setActiveTab] = useState<ActiveTab>(() => parseTab(searchParams.get("tab")))
  const [approvalSubTab, setApprovalSubTab] = useState<ApprovalSubTab>(() => parseSubTab(searchParams.get("subTab")))
  const [baySearchOpen, setBaySearchOpen] = useState<boolean>(() => Boolean(searchParams.get("q")))
  const [baySearchQuery, setBaySearchQuery] = useState<string>(() => searchParams.get("q") || "")
  const [bayFilterMode, setBayFilterMode] = useState<"all" | "active" | "inactive" | "idle">(
    () => parseBayFilter(searchParams.get("bayFilter")),
  )
  const [idleBayParam, setIdleBayParam] = useState<string | null>(() => searchParams.get("idleBay"))

  // Sync local state when browser Back/Forward changes URL searchParams
  useEffect(() => {
    const nextDate = searchParams.get("date") || todayStr
    const nextTab = parseTab(searchParams.get("tab"))
    const nextSub = parseSubTab(searchParams.get("subTab"))
    const nextBayFilter = parseBayFilter(searchParams.get("bayFilter"))
    const nextQ = searchParams.get("q") || ""
    const nextIdleBay = searchParams.get("idleBay")

    setDate(nextDate)
    setActiveTab(nextTab)
    setApprovalSubTab(nextSub)
    setBayFilterMode(nextBayFilter)
    setBaySearchQuery(nextQ)
    if (nextQ) setBaySearchOpen(true)
    setIdleBayParam(nextIdleBay)
  }, [searchParams, todayStr])

  const updateUrlParams = useCallback(
    (
      updates: {
        date?: string
        tab?: ActiveTab
        subTab?: ApprovalSubTab
        bayFilter?: "all" | "active" | "inactive" | "idle"
        q?: string
        idleBay?: string | null
      },
      mode: "push" | "replace" = "push",
    ) => {
      const nextDate = updates.date !== undefined ? updates.date : date
      const nextTab = updates.tab !== undefined ? updates.tab : activeTab
      const nextSub = updates.subTab !== undefined ? updates.subTab : approvalSubTab
      const nextBayFilter = updates.bayFilter !== undefined ? updates.bayFilter : bayFilterMode
      const nextQ = updates.q !== undefined ? updates.q : baySearchQuery
      const nextIdleBay = updates.idleBay !== undefined ? updates.idleBay : idleBayParam

      const params = new URLSearchParams()
      if (nextDate) params.set("date", nextDate)
      if (nextTab !== "dashboard") params.set("tab", nextTab)
      if (nextTab === "approvals" && nextSub !== "delays") params.set("subTab", nextSub)
      if (nextTab === "bays" && nextBayFilter !== "all") params.set("bayFilter", nextBayFilter)
      if (nextTab === "bays" && nextQ.trim()) params.set("q", nextQ.trim())
      if (nextIdleBay) params.set("idleBay", nextIdleBay)

      const qs = params.toString()
      const href = qs ? `${pathname}?${qs}` : pathname
      if (mode === "replace") {
        router.replace(href, { scroll: false })
      } else {
        router.push(href, { scroll: false })
      }
    },
    [activeTab, approvalSubTab, bayFilterMode, baySearchQuery, date, idleBayParam, pathname, router],
  )

  const [overview, setOverview] = useState<OverviewMetrics>({
    dosCreated: 0,
    trucksAssigned: 0,
    completedCount: 0,
    pendingCount: 0,
    currentlyLoading: 0,
    currentlyUnloading: 0,
    loadedYetToDispatchT: 0,
    dispatchedT: 0,
    activeBaysCount: 0,
    totalBaysCount: 12,
  })
  const [bays, setBays] = useState<BayStatusItem[]>([])
  const [delayItems, setDelayItems] = useState<DelayReviewItem[]>([])
  const [vehicles, setVehicles] = useState<VehicleOption[]>([])
  const [inchargeLogs, setInchargeLogs] = useState<InchargeLogItem[]>([])
  const [loading, setLoading] = useState<boolean>(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [saving, setSaving] = useState<boolean>(false)

  // Screen 4: Dedicated Bay Inactivity View (synced with ?idleBay=)
  const [idleReason, setIdleReason] = useState<string>("")
  const [idleRemarks, setIdleRemarks] = useState<string>("")
  const inactivityBay = useMemo(
    () => (idleBayParam ? bays.find((b) => b.bayNumber === idleBayParam) ?? null : null),
    [bays, idleBayParam],
  )

  // Modal: Delay Reason Review (Disapprove / Edit)
  const [reviewModalItem, setReviewModalItem] = useState<DelayReviewItem | null>(null)
  const [reviewAction, setReviewAction] = useState<"edited" | "disapproved">("edited")
  const [selectedCategory, setSelectedCategory] = useState<string>("")
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>("")
  const [reviewNote, setReviewNote] = useState<string>("")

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
      if (json.overview) setOverview(json.overview)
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

  const pendingDelays = useMemo(
    () => delayItems.filter((d) => d.reviewStatus === "pending"),
    [delayItems],
  )
  const inactiveAlertBays = useMemo(
    () => bays.filter((b) => b.isIdleOver10Min),
    [bays],
  )
  const needsIdleCount = useMemo(
    () => bays.filter((b) => b.needsIdleReason).length,
    [bays],
  )
  const totalBadgeCount = pendingDelays.length + needsIdleCount

  const bayUtilPct =
    overview.totalBaysCount > 0
      ? Math.round((overview.activeBaysCount / overview.totalBaysCount) * 100)
      : 0

  const selectedCategoryObj = useMemo(
    () => INCHARGE_DELAY_REASON_CATEGORIES.find((c) => c.label === selectedCategory) ?? null,
    [selectedCategory],
  )

  const filteredBays = useMemo(() => {
    const q = baySearchQuery.trim().toLowerCase()
    return bays.filter((bay) => {
      if (bayFilterMode === "active" && !bay.activeTask) return false
      if (bayFilterMode === "inactive" && bay.activeTask) return false
      if (bayFilterMode === "idle" && !bay.isIdleOver10Min) return false
      if (!q) return true
      const bayLabel = `bay ${bay.bayNumber.padStart(2, "0")}`.toLowerCase()
      const veh = (bay.activeTask?.vehicleNo ?? "").toLowerCase()
      const sv = (bay.activeTask?.supervisorName ?? "").toLowerCase()
      const prod = (bay.activeTask?.currentProduct?.name ?? "").toLowerCase()
      return bayLabel.includes(q) || veh.includes(q) || sv.includes(q) || prod.includes(q)
    })
  }, [bays, bayFilterMode, baySearchQuery])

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

  const openInactivityScreen = (bay: BayStatusItem) => {
    setIdleReason(bay.latestIdleLog?.detail || "")
    setIdleRemarks(bay.latestIdleLog?.note || "")
    setIdleBayParam(bay.bayNumber)
    updateUrlParams({ idleBay: bay.bayNumber }, "push")
  }

  const closeInactivityScreen = () => {
    setIdleBayParam(null)
    updateUrlParams({ idleBay: null }, "push")
  }

  const handleSubmitInactivity = async () => {
    if (!inactivityBay || !idleReason) return
    setSaving(true)
    try {
      const res = await fetch("/api/incharge/bay-activity", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "log_bay_idle",
          bayNumber: inactivityBay.bayNumber,
          idleMinutes: inactivityBay.idleMinutes,
          reason: idleReason,
          description: idleRemarks.trim(),
          operationalDate: date,
        }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) {
        setErrorMsg(j.error || "Failed to save inactivity reason")
        return
      }
      setIdleBayParam(null)
      setIdleReason("")
      setIdleRemarks("")
      updateUrlParams({ idleBay: null }, "replace")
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

  // Screen 4: Dedicated Bay Inactivity View
  if (inactivityBay) {
    return (
      <div className="min-h-screen bg-gray-50 flex">
        <div className="hidden md:block">
          <Sidebar />
        </div>
        <main className="flex-1 min-w-0 flex flex-col bg-gray-50">
          {/* Purple Top Bar */}
          <div className="bg-gradient-to-r from-purple-700 to-violet-600 text-white px-4 py-3.5 flex items-center gap-3 shadow-sm">
            <button
              type="button"
              onClick={closeInactivityScreen}
              className="p-1 -ml-1 rounded-lg hover:bg-white/15"
              aria-label="Back"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <h1 className="text-base font-bold">Bay Inactivity</h1>
          </div>

          <div className="flex-1 max-w-xl w-full mx-auto p-4 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              {/* Bay Summary Card */}
              <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="h-11 w-11 rounded-xl bg-gray-100 text-gray-600 flex items-center justify-center flex-shrink-0">
                    <Warehouse className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-base font-extrabold text-gray-900">
                      BAY {inactivityBay.bayNumber.padStart(2, "0")}
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5">Inactive Since</p>
                    <p className="text-xs font-extrabold text-gray-900">
                      {inactivityBay.lastActivityAt ? formatTimeIST(inactivityBay.lastActivityAt) : "Shift Start"}{" "}
                      ({inactivityBay.idleMinutes} min)
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-gray-400 text-white text-[11px] font-bold">
                  Inactive
                </span>
              </div>

              {/* Info Banner */}
              <div className="bg-purple-50 border border-purple-200 rounded-xl px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-purple-900 font-medium">
                <Info className="h-4 w-4 text-purple-700 flex-shrink-0 mt-0.5" />
                <span>
                  This bay has been inactive for more than 10 minutes. Please update the reason.
                </span>
              </div>

              {/* Inactivity Reason Dropdown */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-900 block">
                  Inactivity Reason <span className="text-rose-600">*</span>
                </label>
                <select
                  value={idleReason}
                  onChange={(e) => setIdleReason(e.target.value)}
                  className="w-full bg-white border-2 border-purple-400 rounded-xl px-3 py-2.5 text-sm font-semibold text-gray-900 outline-none focus:border-purple-600"
                >
                  <option value="">Select Reason</option>
                  {BAY_IDLE_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              {/* Remarks */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-900 block">
                  Remarks{" "}
                  {idleReason === "Other - Please Specify" ? (
                    <span className="text-rose-600">*</span>
                  ) : (
                    <span className="font-normal text-gray-500">(Optional)</span>
                  )}
                </label>
                <textarea
                  rows={4}
                  maxLength={200}
                  value={idleRemarks}
                  onChange={(e) => setIdleRemarks(e.target.value)}
                  placeholder={
                    idleReason === "Other - Please Specify"
                      ? "Please specify the inactivity reason..."
                      : "Enter additional details..."
                  }
                  className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-purple-500"
                />
                <p className="text-right text-[11px] text-gray-400">{idleRemarks.length} / 200</p>
              </div>
            </div>

            {/* Footer Cancel / Submit */}
            <div className="grid grid-cols-2 gap-3 pt-2 pb-4">
              <button
                type="button"
                onClick={closeInactivityScreen}
                className="py-3 rounded-xl border border-purple-300 bg-white text-purple-700 font-bold text-sm hover:bg-purple-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || !idleReason || (idleReason === "Other - Please Specify" && !idleRemarks.trim())}
                onClick={handleSubmitInactivity}
                className="py-3 rounded-xl bg-gradient-to-r from-purple-700 to-violet-600 hover:from-purple-800 hover:to-violet-700 disabled:opacity-50 text-white font-bold text-sm shadow-sm"
              >
                {saving ? "Submitting..." : "Submit"}
              </button>
            </div>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-100/70 flex">
      <div className="hidden md:block">
        <Sidebar />
      </div>

      <main className="flex-1 min-w-0 flex flex-col">
        {/* Purple Brand Header + Top 4-Tab Bar */}
        <header className="sticky top-0 z-30 shadow-sm">
          <div className="bg-gradient-to-r from-purple-700 via-purple-700 to-violet-600 text-white px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-white/15 flex items-center justify-center">
                <BarChart3 className="h-5 w-5 text-white" />
              </div>
              <div>
                <p className="text-base font-extrabold leading-none">DockFlow</p>
                <p className="text-[11px] text-purple-100 mt-0.5">Warehouse Incharge</p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={fetchActivity}
                className="p-1.5 rounded-full hover:bg-white/15 text-white"
                title="Refresh"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextSub: ApprovalSubTab =
                    needsIdleCount > 0 && pendingDelays.length === 0 ? "inactivity" : "delays"
                  setActiveTab("approvals")
                  setApprovalSubTab(nextSub)
                  updateUrlParams({ tab: "approvals", subTab: nextSub }, "push")
                }}
                className="relative p-1.5 rounded-full hover:bg-white/15 text-white"
                aria-label="Alerts"
              >
                <Bell className="h-5 w-5" />
                {totalBadgeCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 h-4 min-w-[16px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold flex items-center justify-center">
                    {totalBadgeCount}
                  </span>
                )}
              </button>
              <Link
                href="/profile"
                className="h-8 w-8 rounded-full bg-white text-purple-700 flex items-center justify-center shadow-sm"
                aria-label="Profile"
              >
                <User className="h-4 w-4" />
              </Link>
            </div>
          </div>

          {/* 4-Tab Bar */}
          <div className="bg-white border-b border-gray-200 px-2 sm:px-4 py-1.5 grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setActiveTab("dashboard")
                updateUrlParams({ tab: "dashboard" }, "push")
              }}
              className={`py-2 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors ${
                activeTab === "dashboard"
                  ? "bg-gradient-to-r from-purple-700 to-violet-600 text-white shadow-sm"
                  : "text-gray-600 hover:bg-gray-50"
              }`}
            >
              <Home className="h-4 w-4" />
              <span>Dashboard</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("bays")
                updateUrlParams({ tab: "bays" }, "push")
              }}
              className={`py-2 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors ${
                activeTab === "bays"
                  ? "bg-gradient-to-r from-purple-700 to-violet-600 text-white shadow-sm"
                  : "text-gray-600 hover:bg-gray-50"
              }`}
            >
              <Warehouse className="h-4 w-4" />
              <span>Bays</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("approvals")
                updateUrlParams({ tab: "approvals" }, "push")
              }}
              className={`relative py-2 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors ${
                activeTab === "approvals"
                  ? "bg-gradient-to-r from-purple-700 to-violet-600 text-white shadow-sm"
                  : "text-gray-600 hover:bg-gray-50"
              }`}
            >
              <ClipboardCheck className="h-4 w-4" />
              <span>Approvals</span>
              {totalBadgeCount > 0 && (
                <span className="absolute top-1 right-2 sm:right-6 h-4 min-w-[16px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold flex items-center justify-center">
                  {totalBadgeCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("more")
                updateUrlParams({ tab: "more" }, "push")
              }}
              className={`py-2 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors ${
                activeTab === "more"
                  ? "bg-gradient-to-r from-purple-700 to-violet-600 text-white shadow-sm"
                  : "text-gray-600 hover:bg-gray-50"
              }`}
            >
              <MoreHorizontal className="h-4 w-4" />
              <span>More</span>
            </button>
          </div>
        </header>

        <div className="max-w-5xl w-full mx-auto px-3.5 sm:px-6 py-4 space-y-4">
          {errorMsg && (
            <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg(null)} className="underline">
                Dismiss
              </button>
            </div>
          )}

          {/* SCREEN 1: DASHBOARD TAB */}
          {activeTab === "dashboard" && (
            <div className="space-y-4">
              {/* Operations Overview Header + Date Picker */}
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-gray-900">Operations Overview</h2>
                <button
                  type="button"
                  onClick={() => dateInputRef.current?.showPicker?.() ?? dateInputRef.current?.click()}
                  className="relative inline-flex items-center gap-1.5 text-xs font-bold text-gray-700 bg-white border border-gray-200 rounded-lg px-2.5 py-1 shadow-sm"
                >
                  <span>{formatDateLabel(date, todayStr)}</span>
                  <Calendar className="h-3.5 w-3.5 text-gray-500" />
                  <input
                    ref={dateInputRef}
                    type="date"
                    value={date}
                    onChange={(e) => {
                      const next = e.target.value
                      setDate(next)
                      updateUrlParams({ date: next }, "push")
                    }}
                    className="sr-only"
                  />
                </button>
              </div>

              {/* 2x3 KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div className="bg-white border border-gray-100 rounded-2xl p-3.5 shadow-sm flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center flex-shrink-0">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xl font-black text-gray-900 leading-none">{overview.dosCreated}</p>
                    <p className="text-[11px] font-medium text-gray-500 mt-1 truncate">DOs Created</p>
                  </div>
                </div>

                <div className="bg-white border border-gray-100 rounded-2xl p-3.5 shadow-sm flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center flex-shrink-0">
                    <Truck className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xl font-black text-gray-900 leading-none">
                      {overview.totalTrucks ?? overview.trucksAssigned}
                    </p>
                    <p className="text-[11px] font-medium text-gray-500 mt-1 truncate">Total Trucks</p>
                  </div>
                </div>

                <div className="bg-white border border-gray-100 rounded-2xl p-3.5 shadow-sm flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0">
                    <CheckCircle2 className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xl font-black text-gray-900 leading-none">{overview.completedCount}</p>
                    <p className="text-[11px] font-medium text-gray-500 mt-1 truncate">Completed Trucks</p>
                  </div>
                </div>

                <div className="bg-white border border-gray-100 rounded-2xl p-3.5 shadow-sm flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0">
                    <Hourglass className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xl font-black text-gray-900 leading-none">{overview.pendingCount}</p>
                    <p className="text-[11px] font-medium text-gray-500 mt-1 truncate">Pending Trucks</p>
                  </div>
                </div>

                <div className="bg-white border border-gray-100 rounded-2xl p-3.5 shadow-sm flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-green-50 text-green-600 flex items-center justify-center flex-shrink-0">
                    <PlayCircle className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xl font-black text-gray-900 leading-none">{overview.currentlyLoading}</p>
                    <p className="text-[11px] font-medium text-gray-500 mt-1 leading-tight">Loading Trucks</p>
                  </div>
                </div>

                <div className="bg-white border border-gray-100 rounded-2xl p-3.5 shadow-sm flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center flex-shrink-0">
                    <PackageOpen className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xl font-black text-gray-900 leading-none">{overview.currentlyUnloading}</p>
                    <p className="text-[11px] font-medium text-gray-500 mt-1 leading-tight">Unloading Trucks</p>
                  </div>
                </div>
              </div>

              {/* Tonnage Overview */}
              <div className="space-y-2">
                <h3 className="text-sm font-extrabold text-gray-900">Tonnage Overview</h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="bg-white border border-gray-100 rounded-2xl p-3.5 shadow-sm flex items-start gap-2.5">
                    <div className="h-9 w-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0">
                      <Truck className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-lg font-black text-gray-900 leading-tight">
                        {overview.loadedYetToDispatchT.toFixed(2)} T
                      </p>
                      <p className="text-[11px] font-bold text-gray-700">Loaded</p>
                      <p className="text-[10px] text-gray-400">(Yet to Dispatch)</p>
                    </div>
                  </div>

                  <div className="bg-white border border-gray-100 rounded-2xl p-3.5 shadow-sm flex items-start gap-2.5">
                    <div className="h-9 w-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center flex-shrink-0">
                      <Layers className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-lg font-black text-gray-900 leading-tight">
                        {overview.dispatchedT.toFixed(2)} T
                      </p>
                      <p className="text-[11px] font-bold text-gray-700">Dispatched</p>
                      <p className="text-[10px] text-gray-400">(Sign-off Completed)</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bay Utilisation */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-extrabold text-gray-900">Bay Utilisation</h3>
                  <Info className="h-3.5 w-3.5 text-gray-400" />
                </div>
                <div className="bg-white border border-gray-100 rounded-2xl p-4 shadow-sm space-y-2">
                  <div className="h-2.5 w-full rounded-full bg-gray-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-purple-700 to-violet-500 transition-all duration-500"
                      style={{ width: `${Math.min(100, bayUtilPct)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs font-bold text-gray-800">
                    <span>
                      {overview.activeBaysCount} / {overview.totalBaysCount} Bays Utilised
                    </span>
                    <span className="text-gray-900">{bayUtilPct}%</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SCREEN 2: BAYS TAB */}
          {activeTab === "bays" && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-gray-900">
                  Bay Status ({filteredBays.length})
                </h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const nextOpen = !baySearchOpen
                      setBaySearchOpen(nextOpen)
                      if (!nextOpen) {
                        setBaySearchQuery("")
                        updateUrlParams({ q: "" }, "replace")
                      }
                    }}
                    className={`p-1.5 rounded-lg border ${
                      baySearchOpen
                        ? "bg-purple-50 border-purple-300 text-purple-700"
                        : "bg-white border-gray-200 text-gray-600"
                    }`}
                    aria-label="Search bays"
                  >
                    <Search className="h-3.5 w-3.5" />
                  </button>
                  <div className="inline-flex items-center gap-1 bg-white border border-gray-200 rounded-lg px-2 py-1 text-xs font-bold text-gray-700">
                    <Filter className="h-3 w-3 text-gray-500" />
                    <select
                      value={bayFilterMode}
                      onChange={(e) => {
                        const next = e.target.value as "all" | "active" | "inactive" | "idle"
                        setBayFilterMode(next)
                        updateUrlParams({ bayFilter: next }, "replace")
                      }}
                      className="bg-transparent outline-none text-xs font-bold text-gray-800"
                    >
                      <option value="all">All Bays</option>
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                      <option value="idle">Idle &gt; 10m</option>
                    </select>
                  </div>
                </div>
              </div>

              {baySearchOpen && (
                <div className="bg-white border border-purple-200 rounded-xl px-3 py-2 flex items-center gap-2">
                  <Search className="h-3.5 w-3.5 text-gray-400" />
                  <input
                    type="text"
                    autoFocus
                    value={baySearchQuery}
                    onChange={(e) => {
                      const next = e.target.value
                      setBaySearchQuery(next)
                      updateUrlParams({ q: next }, "replace")
                    }}
                    placeholder="Search bay, vehicle no, supervisor, or product..."
                    className="w-full text-xs outline-none bg-transparent text-gray-800"
                  />
                </div>
              )}

              <div className="space-y-2.5">
                {filteredBays.map((bay) => {
                  const active = bay.activeTask
                  const isHandover = active?.handoverPending || active?.status === "held"
                  const isUnload = active?.taskType === "unloading"
                  const isActiveLoading = active && !isHandover && !isUnload
                  const pct =
                    active && active.totalProducts > 0
                      ? Math.round((active.completedProducts / active.totalProducts) * 100)
                      : 0

                  const cardBgBorder = isActiveLoading
                    ? "bg-emerald-50/40 border-emerald-200"
                    : isUnload
                      ? "bg-fuchsia-50/40 border-fuchsia-200"
                      : isHandover
                        ? "bg-purple-50/40 border-purple-200"
                        : "bg-white border-gray-200"

                  const pillLabel = !active
                    ? "Inactive"
                    : isHandover
                      ? "Handover"
                      : isUnload
                        ? "Unloading"
                        : "Loading"

                  const pillClass = !active
                    ? "bg-gray-500 text-white"
                    : isHandover
                      ? "bg-purple-600 text-white"
                      : isUnload
                        ? "bg-fuchsia-600 text-white"
                        : "bg-emerald-600 text-white"

                  const pctColor = isUnload
                    ? "text-fuchsia-700"
                    : isHandover
                      ? "text-purple-700"
                      : "text-emerald-700"

                  const barClass = isUnload
                    ? "bg-fuchsia-600"
                    : isHandover
                      ? "bg-purple-600"
                      : "bg-emerald-600"

                  const loadersText =
                    active?.loaderNames && active.loaderNames.length > 0
                      ? active.loaderNames.map(formatShortPersonName).join(", ")
                      : "—"
                  const boptText =
                    active?.boptNames && active.boptNames.length > 0
                      ? active.boptNames.map(formatShortPersonName).join(", ")
                      : "—"
                  const delayMin = active?.delayMin ?? 0
                  const etcMin = active?.totalEtcMin ?? 0
                  const elapsedMin = active?.elapsedMin ?? 0

                  return (
                    <button
                      key={bay.bayNumber}
                      type="button"
                      onClick={() => setSelectedBayDetail(bay)}
                      className={`w-full text-left border ${cardBgBorder} rounded-2xl p-3.5 shadow-sm hover:shadow transition-all flex items-stretch gap-3`}
                    >
                      {/* Left Column: Bay No + Status + Loaded T / Delay or Idle */}
                      <div className="w-[88px] flex-shrink-0 flex flex-col items-start justify-center gap-1.5 pr-2.5 border-r border-gray-200/70">
                        <span className="text-sm font-black text-gray-900 leading-none">
                          BAY {bay.bayNumber.padStart(2, "0")}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${pillClass}`}>
                          {pillLabel}
                        </span>
                        {active ? (
                          <div className="space-y-1 pt-0.5 w-full">
                            <p className="inline-flex items-center gap-1 text-[10px] font-bold text-gray-800">
                              <Weight className="h-3 w-3 text-gray-400 flex-shrink-0" />
                              <span>{(active.loadedT ?? 0).toFixed(2)} T</span>
                            </p>
                            {delayMin > 0 && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-rose-700 text-[10px] font-extrabold">
                                <Clock className="h-2.5 w-2.5 flex-shrink-0" />
                                Delay {delayMin}m
                              </span>
                            )}
                          </div>
                        ) : (
                          bay.idleMinutes > 10 && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold">
                              <Clock className="h-2.5 w-2.5" />
                              Idle {bay.idleMinutes}m
                            </span>
                          )
                        )}
                      </div>

                      {/* Right Content */}
                      {active ? (
                        <div className="min-w-0 flex-1 space-y-2">
                          {/* Row 1: Truck No + Completion % + Bar + Chevron */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <Truck
                                className={`h-4 w-4 flex-shrink-0 ${
                                  isUnload
                                    ? "text-fuchsia-600"
                                    : isHandover
                                      ? "text-purple-600"
                                      : "text-emerald-600"
                                }`}
                              />
                              <span className="text-sm font-extrabold text-gray-900 truncate">
                                {active.vehicleNo}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 flex-shrink-0">
                              <span className={`text-sm font-black tabular-nums ${pctColor}`}>
                                {pct}%
                              </span>
                              <div className="w-12 h-2 bg-gray-200/80 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${barClass}`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <ChevronRight className="h-4 w-4 text-gray-400" />
                            </div>
                          </div>

                          {/* Row 2: Current Product */}
                          <div className="flex items-center gap-1.5 text-[11px] min-w-0">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold flex-shrink-0 ${
                                isHandover
                                  ? "bg-purple-100 text-purple-800"
                                  : isUnload
                                    ? "bg-fuchsia-100 text-fuchsia-800"
                                    : "bg-emerald-100 text-emerald-800"
                              }`}
                            >
                              Current
                            </span>
                            <span className="font-bold text-gray-800 truncate">
                              {active.currentProduct?.name || active.doNumbers.join(", ") || "Pending start"}{" "}
                              ({active.completedProducts}/{active.totalProducts})
                            </span>
                          </div>

                          {/* Row 3: Supervisor & BOPT */}
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-600">
                            <span className="inline-flex items-center gap-1 truncate">
                              <User className="h-3 w-3 text-gray-400 flex-shrink-0" />
                              Sup: <strong className="text-gray-800">{active.supervisorName}</strong>
                            </span>
                            <span className="inline-flex items-center gap-1 truncate">
                              BOPT: <strong className="text-gray-800">{boptText}</strong>
                            </span>
                          </div>

                          {/* Row 4: Loaders + Time */}
                          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-gray-600 pt-0.5 border-t border-gray-200/50">
                            <span className="inline-flex items-center gap-1 min-w-0 truncate">
                              <Users className="h-3 w-3 text-gray-400 flex-shrink-0" />
                              Ldr: <strong className="text-gray-800 truncate">{loadersText}</strong>
                            </span>
                            <div className="flex items-center gap-2.5 flex-shrink-0">
                              {etcMin > 0 && (
                                <span>
                                  ETC: <strong className="text-gray-900">{etcMin}m</strong>
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3 text-gray-400 flex-shrink-0" />
                                <strong className="text-gray-900">{formatClockHm(elapsedMin)}</strong>
                              </span>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="min-w-0 flex-1 flex items-center justify-between gap-2 text-xs text-gray-400">
                          <div className="flex items-center gap-2 min-w-0">
                            <Truck className="h-4 w-4 flex-shrink-0" />
                            <span className="truncate">
                              {bay.latestIdleLog
                                ? `Idle: ${bay.latestIdleLog.detail}`
                                : "No vehicle at bay"}
                            </span>
                          </div>
                          <ChevronRight className="h-4 w-4 text-gray-400 flex-shrink-0" />
                        </div>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* SCREEN 3: APPROVALS TAB */}
          {activeTab === "approvals" && (
            <div className="space-y-3">
              {/* Sub-pill Toggle */}
              <div className="bg-white border border-gray-200 rounded-full p-1 grid grid-cols-2 gap-1 shadow-sm">
                <button
                  type="button"
                  onClick={() => {
                    setApprovalSubTab("delays")
                    updateUrlParams({ subTab: "delays" }, "push")
                  }}
                  className={`py-2 px-3 rounded-full text-xs font-bold transition-colors ${
                    approvalSubTab === "delays"
                      ? "bg-gradient-to-r from-purple-700 to-violet-600 text-white shadow-sm"
                      : "text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  Delay Reasons ({delayItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setApprovalSubTab("inactivity")
                    updateUrlParams({ subTab: "inactivity" }, "push")
                  }}
                  className={`py-2 px-3 rounded-full text-xs font-bold transition-colors ${
                    approvalSubTab === "inactivity"
                      ? "bg-gradient-to-r from-purple-700 to-violet-600 text-white shadow-sm"
                      : "text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  Bay Inactivity ({inactiveAlertBays.length})
                </button>
              </div>

              {approvalSubTab === "delays" ? (
                delayItems.length === 0 ? (
                  <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center text-xs text-gray-400">
                    No delay reasons submitted for {date}.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {delayItems.map((item) => {
                      const isReviewed = item.reviewStatus !== "pending"
                      const rawDelayMin = item.excessMin > 0 ? item.excessMin : item.actualMin
                      const displayDelayMin = Math.max(1, Math.ceil(rawDelayMin))
                      return (
                        <div
                          key={item.productLogId}
                          className="bg-white border border-gray-200 rounded-2xl p-3.5 shadow-sm space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-rose-600">
                              <Clock className="h-3.5 w-3.5" />
                              <span>Delay by {displayDelayMin} min</span>
                            </div>
                            {isReviewed && (
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                                  item.reviewStatus === "approved"
                                    ? "bg-emerald-100 text-emerald-700"
                                    : item.reviewStatus === "disapproved"
                                      ? "bg-rose-100 text-rose-700"
                                      : "bg-blue-100 text-blue-700"
                                }`}
                              >
                                {item.reviewStatus}
                              </span>
                            )}
                          </div>

                          <div className="space-y-0.5 text-xs">
                            <p className="font-extrabold text-gray-900 text-sm">
                              {item.bayNumber ? `BAY ${item.bayNumber.padStart(2, "0")} | ` : ""}
                              {item.vehicleNo}
                            </p>
                            <p className="text-gray-600">
                              <span className="font-bold text-gray-800">Product:</span> {item.productName}
                            </p>
                            <p className="text-gray-600">
                              <span className="font-bold text-gray-800">Reason:</span>{" "}
                              {item.delayReason || "No reason submitted"}
                            </p>
                            <p className="text-gray-500">
                              By: <span className="font-semibold text-gray-800">{item.supervisorName}</span> (Loading Supervisor)
                            </p>
                          </div>

                          <div className="grid grid-cols-2 gap-2 pt-1">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => openReviewModal(item, "disapproved")}
                              className="py-2 rounded-xl border border-rose-300 bg-white hover:bg-rose-50 text-rose-600 text-xs font-bold inline-flex items-center justify-center gap-1"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>Disapprove</span>
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleQuickApprove(item)}
                              className="py-2 rounded-xl bg-gradient-to-r from-purple-700 to-violet-600 hover:from-purple-800 hover:to-violet-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Approve</span>
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )
              ) : inactiveAlertBays.length === 0 ? (
                <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center text-xs text-gray-400">
                  No bays are currently idle for more than 10 minutes.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {inactiveAlertBays.map((bay) => (
                    <button
                      key={bay.bayNumber}
                      type="button"
                      onClick={() => openInactivityScreen(bay)}
                      className="w-full text-left bg-white border border-gray-200 rounded-2xl p-4 shadow-sm hover:border-purple-300 transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="h-10 w-10 rounded-xl bg-gray-100 text-gray-600 flex items-center justify-center flex-shrink-0">
                          <Warehouse className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-extrabold text-gray-900">
                              BAY {bay.bayNumber.padStart(2, "0")}
                            </p>
                            <span className="px-2 py-0.5 rounded-full bg-gray-400 text-white text-[10px] font-bold">
                              Inactive
                            </span>
                          </div>
                          <p className="text-xs text-gray-500 mt-0.5">
                            Inactive Since {bay.lastActivityAt ? formatTimeIST(bay.lastActivityAt) : "Shift Start"} ({bay.idleMinutes} min)
                          </p>
                          {bay.latestIdleLog && (
                            <p className="text-[11px] font-semibold text-purple-700 mt-1 truncate">
                              Reason: {bay.latestIdleLog.detail}
                            </p>
                          )}
                        </div>
                      </div>
                      <span className="px-3 py-1.5 rounded-xl bg-purple-600 text-white text-xs font-bold flex-shrink-0">
                        {bay.needsIdleReason ? "Update" : "Edit"}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* MORE TAB: RUNTIME NOTES & IDLE LOGS */}
          {activeTab === "more" && (
            <div className="space-y-3">
              <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold text-gray-900">
                    Runtime Notes &amp; Incharge Logs
                  </h2>
                  <p className="text-xs text-gray-500">
                    Add runtime descriptions for any bay or vehicle, or inspect past logs.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openRuntimeNoteModal({ targetType: "bay", bayNumber: "1" })}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold"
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
                <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center text-xs text-gray-400">
                  No Bay Incharge notes, inactivity reasons, or delay reviews logged on {date}.
                </div>
              ) : (
                <div className="bg-white border border-gray-200 rounded-2xl divide-y divide-gray-100 shadow-sm">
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
                              BAY {log.bayNumber.padStart(2, "0")}
                            </span>
                          )}
                          {log.vehicleNo && (
                            <span className="text-xs font-bold text-gray-900">{log.vehicleNo}</span>
                          )}
                        </div>
                        <p className="text-xs font-semibold text-gray-800">{log.detail}</p>
                        {log.note && log.note !== log.detail && (
                          <p className="text-xs text-gray-600">{log.note}</p>
                        )}
                        <p className="text-[11px] text-gray-400">By {log.loggedBy}</p>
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

      {/* Modal: Edit / Disapprove Delay Reason (with Supervisor Inefficiency) */}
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
                  className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 disabled:opacity-50 text-white text-xs font-bold"
                >
                  {saving ? "Saving..." : "Save Decision"}
                </button>
              </div>
            </div>
          )}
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
                      BAY {b.padStart(2, "0")}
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
                      {v.vehicleNo} {v.bayNumber ? `(BAY ${v.bayNumber.padStart(2, "0")})` : ""} · {v.status}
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
                className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 disabled:opacity-50 text-white text-xs font-bold"
              >
                {saving ? "Saving..." : "Save Note"}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal: Bay Detail (Tasks + Quick Actions) */}
      <Dialog open={selectedBayDetail !== null} onOpenChange={(o) => !o && setSelectedBayDetail(null)}>
        <DialogContent className="sm:max-w-lg max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold text-gray-900">
              BAY {selectedBayDetail?.bayNumber.padStart(2, "0")} Activity ({selectedBayDetail?.tasks.length ?? 0} tasks)
            </DialogTitle>
          </DialogHeader>
          {selectedBayDetail && (
            <div className="space-y-3 overflow-y-auto pr-1">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const b = selectedBayDetail
                    setSelectedBayDetail(null)
                    openRuntimeNoteModal({ targetType: "bay", bayNumber: b.bayNumber })
                  }}
                  className="px-3 py-1.5 rounded-xl bg-purple-50 border border-purple-200 text-purple-800 text-xs font-bold inline-flex items-center gap-1"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                  <span>Add Bay Note</span>
                </button>
                {selectedBayDetail.activeTask && (
                  <button
                    type="button"
                    onClick={() => {
                      const tId = selectedBayDetail.activeTask!.taskId
                      setSelectedBayDetail(null)
                      openRuntimeNoteModal({ targetType: "vehicle", taskId: tId })
                    }}
                    className="px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-bold inline-flex items-center gap-1"
                  >
                    <Truck className="h-3.5 w-3.5" />
                    <span>Add Vehicle Note</span>
                  </button>
                )}
                {selectedBayDetail.isIdleOver10Min && (
                  <button
                    type="button"
                    onClick={() => {
                      const b = selectedBayDetail
                      setSelectedBayDetail(null)
                      openInactivityScreen(b)
                    }}
                    className="px-3 py-1.5 rounded-xl bg-amber-500 text-white text-xs font-bold inline-flex items-center gap-1"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>Log Inactivity ({selectedBayDetail.idleMinutes}m)</span>
                  </button>
                )}
              </div>

              {selectedBayDetail.tasks.length === 0 ? (
                <div className="py-8 text-center text-xs text-gray-400 border border-dashed border-gray-200 rounded-xl">
                  No tasks scheduled on this bay for {date}.
                </div>
              ) : (
                <div className="divide-y divide-gray-100 border border-gray-100 rounded-xl">
                  {selectedBayDetail.tasks.map((t) => {
                    const returnParams = new URLSearchParams(searchParams.toString())
                    returnParams.set("from", pathname)
                    return (
                    <Link
                      key={t.taskId}
                      href={`/simple-task-detail/${t.taskId}?${returnParams.toString()}`}
                      className="p-3 flex items-center justify-between gap-2 hover:bg-gray-50 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-extrabold text-gray-900 truncate flex items-center gap-1">
                          <span>{t.vehicleNo}</span>
                          <ExternalLink className="h-3 w-3 text-gray-400" />
                        </p>
                        <p className="text-[11px] text-gray-500 truncate">
                          SV: {t.supervisorName} · DO: {t.doNumbers.join(", ") || "—"} · {t.completedProducts}/{t.totalProducts} products
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 text-[10px] font-bold uppercase flex-shrink-0">
                        {t.status}
                      </span>
                    </Link>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

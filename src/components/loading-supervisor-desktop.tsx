"use client"

import Link from "next/link"
import { useState } from "react"
import { format } from "date-fns"
import {
  CalendarIcon,
  CheckCircle,
  ChevronRight,
  FileText,
  HardHat,
  Layers,
  MapPin,
  Pause,
  PlayCircle,
  Search,
  Truck,
  Users,
  Zap,
} from "lucide-react"
import { DoLookupPanel } from "@/components/do-lookup-panel"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Calendar as CalendarComponent } from "@/components/ui/calendar"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import LiveBaysBoard from "@/components/live-bays-board"
import { cn, dateUtils, getISTGreeting } from "@/lib/utils"
import type { SimpleLoadingTaskSummary } from "@/utils/loading-data-fetcher"
import {
  formatElapsedSince,
  getDoLiveStage,
  getDoStageStyle,
  getTaskDoNumbers,
  getTaskVehicleNo,
  taskMatchesSearch,
  type LiveDoTask,
} from "@/types/live-do-types"

function computeLiveTonnage(task: LiveDoTask) {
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
  return { totalT, loadedT, doneCount, totalCount, pct }
}

function fmtISTTime(iso: string | null | undefined, assumeUtc = false): string {
  if (!iso) return "N/A"
  const s =
    iso.includes("+") || iso.endsWith("Z") ? iso : assumeUtc ? `${iso}Z` : `${iso}+05:30`
  const d = new Date(s)
  if (Number.isNaN(d.getTime())) return "N/A"
  return d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  })
}

export default function LoadingSupervisorDesktop({
  userName,
  activeTab,
  onTabChange,
  searchQuery,
  onSearchChange,
  selectedDate,
  onDateChange,
  myLiveJobs,
  availablePoolDos,
  simpleTasks,
  nowMs,
}: {
  userName?: string | null
  activeTab: string
  onTabChange: (tab: string) => void
  searchQuery: string
  onSearchChange: (q: string) => void
  selectedDate: string
  onDateChange: (dateStr: string) => void
  myLiveJobs: LiveDoTask[]
  availablePoolDos: LiveDoTask[]
  simpleTasks: SimpleLoadingTaskSummary[]
  nowMs: number
}) {
  const [showLiveBayPanel, setShowLiveBayPanel] = useState(false)
  const [historyFilter, setHistoryFilter] = useState<"all" | "completed" | "partial" | "on_hold">("all")
  const q = searchQuery.trim().toLowerCase()

  const filteredLiveJobs = myLiveJobs.filter((j) => taskMatchesSearch(j, searchQuery))

  const allCompleted = simpleTasks.filter(
    (t) => t.hasLoadedContribution || (t.status === "completed" && !t.isHandedOver),
  )
  const historyBaseTasks = simpleTasks.filter(
    (t) => t.hasLoadedContribution || t.status === "on_hold" || (t.status === "completed" && !t.isHandedOver),
  )
  const searchFilteredHistory = q
    ? historyBaseTasks.filter(
        (t) =>
          (t.vehicle_no ?? "").toLowerCase().includes(q) ||
          (t.do_number ?? "").toLowerCase().includes(q) ||
          (t.bay_number ?? "").toLowerCase().includes(q),
      )
    : historyBaseTasks
  const completedTasks = searchFilteredHistory.filter((t) => {
    if (historyFilter === "partial") return t.isPartialContribution
    if (historyFilter === "completed") return t.status === "completed" && !t.isPartialContribution
    if (historyFilter === "on_hold") return t.status === "on_hold"
    return true
  })

  const inProgressCount = myLiveJobs.filter((j) => j.status === "in_progress").length
  const readyCount = myLiveJobs.filter((j) => j.status === "planned").length
  const activeBaySet = new Set(myLiveJobs.filter((j) => j.status === "in_progress" && j.bay_number).map((j) => j.bay_number))

  const totalDispatchedT = allCompleted
    .reduce((sum, t) => sum + (parseFloat((t.myWeight ?? t.weight) ?? "0") || 0), 0)

  const greeting = getISTGreeting(nowMs)

  const normalizedTab =
    activeTab === "dos" ? "dos" : activeTab === "completed" ? "completed" : "home"

  return (
    <div className="hidden md:block p-5 lg:p-6 space-y-5 max-w-[1600px] mx-auto">
      {/* ── Single Clean Header Matching 4-Screen Workflow ───────────────── */}
      <div className="bg-white border border-gray-200/80 rounded-2xl p-4 shadow-sm flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3.5">
        <div>
          <h2 className="text-lg lg:text-xl font-black text-gray-900 tracking-tight leading-tight">
            {greeting}, {userName || "Supervisor"}
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">Loading Supervisor</p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Tabs matching Mobile Bottom Nav: Home | DOs | History | Reports */}
          <div className="flex items-center bg-gray-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => onTabChange("all")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                normalizedTab === "home"
                  ? "bg-white text-purple-700 shadow-sm"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => onTabChange("dos")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                normalizedTab === "dos"
                  ? "bg-white text-purple-700 shadow-sm"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              DOs
              {myLiveJobs.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-purple-100 text-purple-700 text-[10px] font-bold">
                  {myLiveJobs.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => onTabChange("completed")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                normalizedTab === "completed"
                  ? "bg-white text-emerald-700 shadow-sm"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              History
              <span className="px-1.5 py-0.2 rounded-full bg-gray-200/80 text-gray-700 text-[10px] font-bold">
                {allCompleted.length}
              </span>
            </button>
            <Link
              href={`/supervisor-daily-report?date=${selectedDate}`}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-gray-600 hover:text-gray-900 flex items-center gap-1"
            >
              <FileText className="h-3.5 w-3.5" />
              Reports
            </Link>
          </div>

          {normalizedTab === "completed" && (
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
              <Input
                placeholder="Search history by DO number or vehicle..."
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                className="pl-8 h-9 w-56 lg:w-64 text-xs rounded-xl border-gray-200 bg-gray-50/70 focus:bg-white"
              />
            </div>
          )}

          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className={cn(
                  "h-9 px-3 justify-start text-left font-medium rounded-xl border-gray-200 bg-white hover:bg-gray-50",
                  !selectedDate && "text-muted-foreground",
                )}
              >
                <CalendarIcon className="mr-1.5 h-3.5 w-3.5 text-gray-500" />
                <span className="text-xs">
                  {selectedDate ? format(new Date(`${selectedDate}T12:00:00`), "MMM dd") : "Date"}
                </span>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="end">
              <CalendarComponent
                mode="single"
                selected={selectedDate ? new Date(`${selectedDate}T12:00:00`) : undefined}
                onSelect={(d) => {
                  if (d) onDateChange(dateUtils.dateToLocalString(d))
                }}
                disabled={(d) => d > new Date() || d < new Date("1900-01-01")}
                initialFocus
              />
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {/* ══ SCREEN 1 HOME (MATCHING SUPERVISOR APP MOCKUP) ══════════════ */}
      {normalizedTab === "home" && (
        <div className="space-y-5">
          {/* Today's Operations 4-Card Row */}
          <div>
            <p className="text-xs font-bold text-gray-700 mb-2.5">Today&apos;s Operations</p>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <button
                type="button"
                onClick={() => onTabChange("completed")}
                className="bg-white border border-gray-200 hover:border-green-300 rounded-2xl p-4 shadow-sm text-left transition-all flex items-center gap-3.5"
              >
                <div className="h-11 w-11 rounded-2xl bg-green-50 flex items-center justify-center flex-shrink-0">
                  <Truck className="h-5 w-5 text-green-600" />
                </div>
                <div>
                  <p className="text-2xl font-black text-gray-900 leading-none">{allCompleted.length}</p>
                  <p className="text-xs font-medium text-gray-500 mt-1">Trucks Completed</p>
                </div>
              </button>

              <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm flex items-center gap-3.5">
                <div className="h-11 w-11 rounded-2xl bg-purple-50 flex items-center justify-center flex-shrink-0">
                  <Layers className="h-5 w-5 text-purple-600" />
                </div>
                <div>
                  <p className="text-2xl font-black text-gray-900 leading-none">{totalDispatchedT.toFixed(1)} T</p>
                  <p className="text-xs font-medium text-gray-500 mt-1">Dispatched</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onTabChange("dos")}
                className="bg-white border border-gray-200 hover:border-amber-300 rounded-2xl p-4 shadow-sm text-left transition-all flex items-center gap-3.5"
              >
                <div className="h-11 w-11 rounded-2xl bg-amber-50 flex items-center justify-center flex-shrink-0">
                  <PlayCircle className="h-5 w-5 text-amber-600" />
                </div>
                <div>
                  <p className="text-2xl font-black text-gray-900 leading-none">{inProgressCount}</p>
                  <p className="text-xs font-medium text-gray-500 mt-1">DOs In Progress</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onTabChange("dos")}
                className="bg-white border border-gray-200 hover:border-blue-300 rounded-2xl p-4 shadow-sm text-left transition-all flex items-center gap-3.5"
              >
                <div className="h-11 w-11 rounded-2xl bg-blue-50 flex items-center justify-center flex-shrink-0">
                  <FileText className="h-5 w-5 text-blue-600" />
                </div>
                <div>
                  <p className="text-2xl font-black text-gray-900 leading-none">{readyCount}</p>
                  <p className="text-xs font-medium text-gray-500 mt-1">My Ready DOs</p>
                </div>
              </button>
            </div>
          </div>

          {/* Find & Start DO CTA (replaces open pool list) */}
          <button
            type="button"
            onClick={() => onTabChange("dos")}
            className="w-full bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-2xl p-4 shadow-md flex items-center justify-between text-left transition-all"
          >
            <div className="flex items-center gap-3.5">
              <div className="h-11 w-11 rounded-xl bg-white/15 flex items-center justify-center flex-shrink-0">
                <Search className="h-5 w-5 text-white" />
              </div>
              <div>
                <p className="text-base font-extrabold leading-tight">Find &amp; Start DO</p>
                <p className="text-xs text-purple-100 mt-0.5">
                  Open DOs tab and enter Truck Number or DO Number
                </p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 text-white/80 flex-shrink-0" />
          </button>

          {/* Active Jobs Quick Switcher (1-Click to Execution) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-gray-800 flex items-center gap-1.5">
                <Zap className="h-4 w-4 text-purple-600" />
                Active Jobs ({filteredLiveJobs.length})
              </span>
              <span className="text-xs text-gray-400">Click any job to open Loading Execution</span>
            </div>

            {filteredLiveJobs.length === 0 ? (
              <div className="bg-white border border-gray-200 rounded-2xl p-10 text-center space-y-3 shadow-sm">
                <Truck className="h-8 w-8 text-purple-500 mx-auto" />
                <div>
                  <p className="text-sm font-bold text-gray-800">No active DOs claimed yet</p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Pick an available DO above (or search by DO number or vehicle number) to choose your Bay &amp; Team and start loading.
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredLiveJobs.map((job) => {
                  const stage = getDoLiveStage(job)
                  const style = getDoStageStyle(stage, job.task_type)
                  const { totalT, loadedT, doneCount, totalCount, pct } = computeLiveTonnage(job)
                  const activeProd = job.loading_task_products.find((p) => p.status === "in_progress")
                  const nextPending = job.loading_task_products.find((p) => p.status === "pending")
                  const loaderNames = job.loading_task_assignments
                    .map((a) => a.loaders?.name)
                    .filter(Boolean)
                    .join(", ")
                  const boptNames = job.loading_task_bopt_assignments
                    .map((b) => b.bopts?.name)
                    .filter(Boolean)
                    .join(", ")

                  return (
                    <Link key={job.id} href={`/task-live/${job.id}`} className="block group">
                      <div
                        className={`h-full bg-white rounded-2xl border-2 p-4 flex flex-col justify-between gap-3 transition-all hover:shadow-md ${style.borderClass}`}
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="px-2.5 py-1 rounded-lg bg-gray-900 text-white text-xs font-black tracking-wide flex-shrink-0">
                                BAY {String(job.bay_number ?? "—").padStart(2, "0")}
                              </span>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="text-base font-black text-gray-900 truncate leading-tight">
                                    {getTaskVehicleNo(job)}
                                  </p>
                                  {getTaskDoNumbers(job).map((num) => (
                                    <span key={num} className="font-mono text-[10px] font-bold bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded">
                                      {num}
                                    </span>
                                  ))}
                                </div>
                                <p className="text-[11px] text-gray-500 truncate mt-0.5">
                                  {job.task_type === "unloading" ? "Unloading DO" : "Loading DO"}
                                </p>
                              </div>
                            </div>

                            <span
                              className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full flex-shrink-0 ${style.pillClass}`}
                            >
                              <span className="h-1.5 w-1.5 rounded-full bg-white" />
                              {stage === "active" ? "LIVE" : style.label}
                            </span>
                          </div>

                          {activeProd ? (
                            <div className={`border rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs ${style.cardBgClass} ${style.borderClass}`}>
                              <span className="font-bold text-gray-900 truncate">
                                {activeProd.product?.name || "Product"}
                              </span>
                              <span className="font-mono font-bold text-gray-900 flex-shrink-0">
                                {formatElapsedSince(activeProd.started_at, nowMs)}
                              </span>
                            </div>
                          ) : stage === "paused" ? (
                            <div className="bg-orange-50/80 border border-orange-200 rounded-xl px-3 py-2 flex items-center gap-2 text-xs text-orange-900">
                              <Pause className="h-3.5 w-3.5 text-orange-600 flex-shrink-0" />
                              <span className="font-semibold truncate">
                                {nextPending
                                  ? `Paused · Next: ${nextPending.product?.name || "Next product"}`
                                  : "All products stopped — Review DO"}
                              </span>
                            </div>
                          ) : (
                            <div className="bg-blue-50/80 border border-blue-200 rounded-xl px-3 py-2 text-xs text-blue-900 font-semibold truncate">
                              Ready · {totalCount} product{totalCount !== 1 ? "s" : ""}
                            </div>
                          )}

                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-bold text-gray-800">
                                {doneCount} of {totalCount} Completed
                              </span>
                              <span className="font-semibold text-gray-600 font-mono">
                                {loadedT.toFixed(2)} T / {totalT.toFixed(2)} T
                              </span>
                            </div>
                            <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all ${style.progressBarClass}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                          {(() => {
                            const delays = Array.from(
                              new Set(job.loading_task_products.map((p) => p.delay_reason).filter(Boolean)),
                            )
                            if (delays.length === 0) return null
                            return (
                              <p className="text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 truncate">
                                Delay: {delays.join(" · ")}
                              </p>
                            )
                          })()}
                        </div>

                        <div className="pt-2.5 border-t border-gray-100 flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2.5 text-[11px] text-gray-500 min-w-0">
                            {loaderNames && (
                              <span className="flex items-center gap-1 truncate">
                                <Users className="h-3 w-3 text-gray-400 flex-shrink-0" />
                                <span className="truncate">{loaderNames}</span>
                              </span>
                            )}
                            {boptNames && (
                              <span className="flex items-center gap-1 truncate text-amber-700">
                                <HardHat className="h-3 w-3 flex-shrink-0" />
                                <span className="truncate">{boptNames}</span>
                              </span>
                            )}
                          </div>
                          <span className="inline-flex items-center gap-1 font-bold text-purple-700 group-hover:underline flex-shrink-0">
                            Open <ChevronRight className="h-3.5 w-3.5" />
                          </span>
                        </div>
                      </div>
                    </Link>
                  )
                })}
              </div>
            )}
          </div>

          {/* Live Bay Status Accordion Bar (Matching Screen 1 bottom row) */}
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setShowLiveBayPanel((v) => !v)}
              className="w-full bg-white border border-gray-200 rounded-2xl px-4 py-3.5 flex items-center justify-between shadow-sm hover:bg-gray-50 transition-colors"
            >
              <span className="text-sm font-bold text-gray-800 flex items-center gap-2">
                <MapPin className="h-4 w-4 text-purple-600" />
                Live Bay Status
              </span>
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700">
                <span className={`h-2 w-2 rounded-full ${activeBaySet.size > 0 ? "bg-emerald-500 animate-pulse" : "bg-gray-300"}`} />
                {activeBaySet.size} / 12 Bays Active
                <ChevronRight className={`h-4 w-4 text-gray-400 transition-transform ${showLiveBayPanel ? "rotate-90" : ""}`} />
              </span>
            </button>
            {showLiveBayPanel && (
              <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm">
                <LiveBaysBoard linkToExecution searchQuery={searchQuery} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══ DOs TAB (CONTROLLED DO LOOKUP + THIS SUPERVISOR'S TASK CARDS) ═════ */}
      {normalizedTab === "dos" && (
        <div className="space-y-5">
          <DoLookupPanel
            availablePoolDos={availablePoolDos}
            gridColsClass="grid-cols-1 md:grid-cols-2 xl:grid-cols-3"
          />

          <div className="bg-white border border-gray-200/80 rounded-2xl shadow-sm p-5">
            <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
              <div>
                <h3 className="text-base font-bold text-gray-900">My Active &amp; Held DOs</h3>
                <p className="text-xs text-gray-500">
                  Your live, paused, and held DO task cards — click any card to load or resume
                </p>
              </div>
            </div>
            <LiveBaysBoard linkToExecution mineOnly tasksOnly searchQuery={searchQuery} />
          </div>
        </div>
      )}

      {/* ══ HISTORY TAB ═══════════════════════════════════════════════════ */}
      {normalizedTab === "completed" && (
        <div className="space-y-4">
          <div className="bg-white border border-gray-200/80 rounded-2xl px-4 py-3 flex items-center justify-between flex-wrap gap-3 shadow-sm">
            <div className="flex items-center gap-3 flex-wrap text-xs">
              <span className="font-bold text-gray-900 flex items-center gap-1.5">
                <CheckCircle className="h-4 w-4 text-emerald-600" />
                {searchFilteredHistory.length} DO{searchFilteredHistory.length !== 1 ? "s" : ""}
              </span>
              <span className="text-gray-300">|</span>
              <span className="font-semibold text-gray-700">
                Your Dispatched: <strong className="text-purple-700">{totalDispatchedT.toFixed(2)} T</strong>
              </span>
              <div className="flex items-center gap-1.5 ml-1">
                {[
                  { key: "all" as const, label: `All (${searchFilteredHistory.length})` },
                  {
                    key: "completed" as const,
                    label: `Completed (${searchFilteredHistory.filter((t) => t.status === "completed" && !t.isPartialContribution).length})`,
                  },
                  {
                    key: "partial" as const,
                    label: `Partial / Shared (${searchFilteredHistory.filter((t) => t.isPartialContribution).length})`,
                  },
                  {
                    key: "on_hold" as const,
                    label: `On Hold (${searchFilteredHistory.filter((t) => t.status === "on_hold").length})`,
                  },
                ].map((pill) => (
                  <button
                    key={pill.key}
                    type="button"
                    onClick={() => setHistoryFilter(pill.key)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                      historyFilter === pill.key
                        ? pill.key === "partial"
                          ? "bg-amber-600 text-white border-amber-600"
                          : pill.key === "on_hold"
                            ? "bg-rose-600 text-white border-rose-600"
                            : "bg-purple-600 text-white border-purple-600"
                        : "bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100"
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>
            <Link href={`/supervisor-daily-report?date=${selectedDate}`}>
              <Button variant="outline" size="sm" className="h-8 text-xs rounded-xl font-semibold">
                <FileText className="h-3.5 w-3.5 mr-1.5" /> Open Daily Report →
              </Button>
            </Link>
          </div>

          {completedTasks.length === 0 ? (
            <div className="bg-white border border-gray-200 rounded-2xl p-12 text-center">
              <CheckCircle className="h-10 w-10 text-gray-200 mx-auto mb-2" />
              <p className="text-sm font-bold text-gray-700">No matching DOs for this filter</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {completedTasks.map((task) => (
                <CompletedTaskCard key={task.id} task={task} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function CompletedTaskCard({ task }: { task: SimpleLoadingTaskSummary }) {
  const isUnloading = task.is_unloading
  const isOnHold = task.status === "on_hold"
  const isPartial = task.isPartialContribution
  const accentGradient = isOnHold
    ? "from-rose-400 to-red-500"
    : isPartial
      ? "from-amber-400 to-teal-500"
      : isUnloading
        ? "from-orange-400 to-amber-500"
        : "from-emerald-400 to-green-500"
  const cardSurface = isOnHold
    ? "bg-rose-50/30 border-rose-200"
    : isPartial
      ? "bg-amber-50/40 border-amber-200"
      : "bg-white border-gray-200/80"
  const badgeCls = isOnHold
    ? "bg-rose-100 text-rose-700 border-0 text-[11px]"
    : isPartial
      ? "bg-amber-100 text-amber-800 border-0 text-[11px]"
      : isUnloading
        ? "bg-orange-100 text-orange-700 border-0 text-[11px]"
        : "bg-emerald-100 text-emerald-700 border-0 text-[11px]"
  const cardHref =
    isOnHold || (!task.isHandedOver && task.status !== "completed")
      ? `/task-live/${task.id}`
      : `/simple-task-detail/${task.id}`

  return (
    <Link href={cardHref} className="block">
      <Card className={`${cardSurface} shadow-sm hover:shadow-md hover:border-purple-200 transition-all rounded-2xl overflow-hidden cursor-pointer group h-full`}>
        <CardContent className="p-0 h-full">
          <div className="relative h-full">
            <div className={`absolute top-0 left-0 w-1 h-full bg-gradient-to-b ${accentGradient}`} />
            <div className="p-4 pl-5 flex flex-col justify-between h-full gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 bg-gradient-to-br ${accentGradient} rounded-xl flex items-center justify-center shadow-sm flex-shrink-0`}
                  >
                    <Truck className="h-5 w-5 text-white" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {task.bay_number && (
                        <span className="text-[10px] font-bold bg-purple-50 text-purple-700 px-1.5 py-0.5 rounded">
                          Bay {String(task.bay_number).padStart(2, "0")}
                        </span>
                      )}
                      <p className="font-bold text-gray-900 text-sm truncate">
                        {task.vehicle_no || "N/A"}
                      </p>
                      {task.do_number && (
                        <span className="font-mono text-[10px] font-bold bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded">
                          {task.do_number}
                        </span>
                      )}
                      {task.isHandedOver && (
                        <span className="text-[10px] font-bold bg-indigo-100 text-indigo-800 px-1.5 py-0.5 rounded">
                          Transferred
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-600 mt-0.5 truncate">
                      {isPartial || isOnHold ? (
                        <>
                          {task.myQuantityByUnit.length > 0
                            ? task.myQuantityByUnit.map(({ qty, unit }) => `${qty} ${unit}`).join(" · ")
                            : "0 loaded"}
                          {" · "}
                          <strong className="text-amber-900">{task.myWeight ?? "0.00"} T</strong>
                        </>
                      ) : (
                        <>
                          {task.quantityByUnit.length > 0
                            ? task.quantityByUnit.map(({ qty, unit }) => `${qty} ${unit}`).join(" · ")
                            : ""}
                          {task.weight ? (
                            <>
                              {task.quantityByUnit.length > 0 ? " · " : ""}
                              <strong className="text-gray-800">{task.weight} T</strong>
                            </>
                          ) : null}
                        </>
                      )}
                    </p>
                    {isOnHold && task.holdReason && (
                      <p className="text-[11px] text-rose-700 font-medium mt-0.5 truncate">
                        Hold: {task.holdReason}
                      </p>
                    )}
                    {task.delayReasons && task.delayReasons.length > 0 && (
                      <p className="text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 mt-1 truncate">
                        Delay: {task.delayReasons.join(" · ")}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 flex-shrink-0">
                  <Badge className={badgeCls}>
                    <CheckCircle className="h-3 w-3 mr-1" />
                    {isOnHold
                      ? "On Hold"
                      : isPartial
                        ? task.isHandedOver
                          ? "Partial · Handed"
                          : "Partial · Shared"
                        : task.created_at
                          ? fmtISTTime(task.created_at, true)
                          : "Done"}
                  </Badge>
                  <ChevronRight className="h-4 w-4 text-gray-300 group-hover:text-gray-500 transition-colors" />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs text-gray-500 bg-gray-50/80 rounded-xl px-3 py-2">
                <div>
                  <span className="block text-[10px] text-gray-400">Start</span>
                  <span className="font-semibold text-gray-700">{fmtISTTime(task.start_time)}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-gray-400">End</span>
                  <span className="font-semibold text-gray-700">{fmtISTTime(task.end_time)}</span>
                </div>
                <div>
                  <span className="block text-[10px] text-gray-400">Duration</span>
                  <span className="font-semibold text-gray-700">{task.duration}</span>
                </div>
              </div>

              {task.loaders.length > 0 && (
                <div className="flex items-center gap-1.5 text-xs text-gray-500 truncate">
                  <Users className="h-3.5 w-3.5 text-gray-400 flex-shrink-0" />
                  <span className="truncate">{task.loaders.map((l) => l.name).join(", ")}</span>
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </Link>
  )
}

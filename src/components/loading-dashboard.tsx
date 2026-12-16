"use client"

import DashboardHeader from "@/components/dashboard-header"
import LoadingTable from "@/components/loading-table"
import SupervisorTable from "@/components/supervisor-table"
import BayTable from "@/components/bay-table"
// import LoaderTable from "@/components/loader-table"
import CompactLoaderTable from "@/components/compact-loader-table"
import ComprehensiveStatsDashboard from "@/components/comprehensive-stats-dashboard"
import WarehouseLayoutSpectator from "@/components/warehouse-layout-spectator"
import PWAInstallPrompt from "@/components/pwa-install-prompt"
import Sidebar from "@/components/sidebar"
import LoadingSupervisorNav from "@/components/loading-supervisor-nav"
import LiveBaysBoard from "@/components/live-bays-board"
import LoadingSupervisorDesktop from "@/components/loading-supervisor-desktop"
import { DoLookupPanel } from "@/components/do-lookup-panel"
import { useUser } from "@/lib/user-context"
import Link from "next/link"
import { useSearchParams, useRouter } from "next/navigation"
import {
  CalendarIcon,
  CheckCircle,
  Clock,
  Package,
  Plus,
  AlertCircle,
  Users,
  FileText,
  PlayCircle,
  Search,
  UserX,
  UserPlus,
  MapPin,
  Truck,
  ChevronRight,
  Zap,
  Layers,
} from "lucide-react"
import { useState, useEffect, useCallback, Suspense } from "react"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { format } from "date-fns"
import { cn, dateUtils, getCurrentOperationalDate, getISTGreeting } from "@/lib/utils"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Calendar as CalendarComponent } from "@/components/ui/calendar"
import { dataSyncEmitter, DATA_REFRESH_EVENTS, fetchSimpleLoadingTasks } from "@/utils/loading-data-fetcher"
import type { SimpleLoadingTaskSummary } from "@/utils/loading-data-fetcher"
import {
  getDoLiveStage,
  getDoStageStyle,
  getTaskVehicleNo,
  getTaskDoNumbers,
  taskMatchesSearch,
  normalizeLiveDoTask,
  type LiveDoTask,
} from "@/types/live-do-types"
import type { DatabaseRecord } from "@/types/database-schema"

type Notification = {
  id: string
  user_id: bigint
  do_id: bigint
  is_read: boolean
  created_at: string
  do_master?: {
    id: number
    do_number: string
    vehicle_no: string
    client: { name: string } | { name: string }[] | null
    do_date: string
    is_assigned: boolean
  }
}

type DashboardStats = {
  totalDOs: number
  assignedDOs: number
  unassignedDOs: number
  newTasks: number
  inProgressLoading: number
  completedLoading: number
  pendingLoading: number
}

type LoadingTaskAssignment = {
  status: "active" | "inactive"
}

const extractClientName = (client: { name: string } | { name: string }[] | null | undefined): string => {
  if (!client) return "N/A"
  if (Array.isArray(client)) {
    return client.length > 0 && client[0]?.name ? client[0].name : "N/A"
  }
  if (typeof client === "object" && "name" in client && client.name) {
    return client.name
  }
  return "N/A"
}

function LoadingDashboardContent() {
  const { user, isWareHouseIncharge, isViewer } = useUser()
  const router = useRouter()
  const searchParams = useSearchParams()

  // Initialize state from URL params or defaults
  const [activeTab, setActiveTab] = useState(() => searchParams.get('tab') || "all")
  const [showLiveBaysOnHome, setShowLiveBaysOnHome] = useState(false)
  const [historyFilter, setHistoryFilter] = useState<"all" | "completed" | "partial" | "on_hold">("all")

  useEffect(() => {
    const urlTab = searchParams.get('tab') || "all"
    setActiveTab(urlTab)
  }, [searchParams])
  const [activeBottomTab, setActiveBottomTab] = useState(() => searchParams.get('bottomTab') || "do")
  const [assignedSubFilter, setAssignedSubFilter] = useState<"all" | "not-picked" | "progress" | "completed">(() =>
    (searchParams.get('subFilter') as "all" | "not-picked" | "progress" | "completed") || "all"
  )
  const [searchQuery, setSearchQuery] = useState("")
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [simpleTasks, setSimpleTasks] = useState<SimpleLoadingTaskSummary[]>([])
  const [myLiveJobs, setMyLiveJobs] = useState<LiveDoTask[]>([])
  const [availablePoolDos, setAvailablePoolDos] = useState<LiveDoTask[]>([])
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [dashboardStats, setDashboardStats] = useState<DashboardStats>({
    totalDOs: 0,
    assignedDOs: 0,
    unassignedDOs: 0,
    newTasks: 0,
    inProgressLoading: 0,
    completedLoading: 0,
    pendingLoading: 0,
  })

  const supabase = createClientComponentClient()
  const [date, setDate] = useState<Date>(() => {
    const opDate = getCurrentOperationalDate()
    const [y, m, d] = opDate.split("-").map(Number)
    return new Date(y, m - 1, d)
  })
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const urlDate = searchParams.get('date')
    if (urlDate) return urlDate

    // Use operational date (accounts for midnight–4 AM IST belonging to previous date)
    return getCurrentOperationalDate()
  })

  const fetchMyLiveJobs = useCallback(async () => {
    if (isWareHouseIncharge || isViewer) return
    try {
      const [mineRes, poolRes] = await Promise.all([
        fetch("/api/do-tasks?status=planned,in_progress,on_hold&mine=true", { cache: "no-store" }),
        fetch("/api/do-tasks?status=planned&unassigned=true", { cache: "no-store" }),
      ])
      if (mineRes.ok) {
        const data = await mineRes.json()
        setMyLiveJobs(((data.tasks as Record<string, unknown>[]) ?? []).map(normalizeLiveDoTask))
      }
      if (poolRes.ok) {
        const poolData = await poolRes.json()
        setAvailablePoolDos(((poolData.tasks as Record<string, unknown>[]) ?? []).map(normalizeLiveDoTask))
      }
    } catch (err) {
      console.error("Error fetching live supervisor DO jobs:", err)
    }
  }, [isWareHouseIncharge, isViewer])

  // Fetch simple loading tasks for loading supervisors
  const fetchSimple = useCallback(async () => {
    if (isWareHouseIncharge || isViewer || !user?.id) return
    const { data: publicUser } = await supabase
      .from("users")
      .select("id")
      .eq("auth_id", user.id)
      .single()
    if (!publicUser) return
    const tasks = await fetchSimpleLoadingTasks(publicUser.id, selectedDate)
    setSimpleTasks(tasks)
  }, [user?.id, isWareHouseIncharge, isViewer, selectedDate, supabase])

  // Tick timer + live DO job sync for loading supervisors
  useEffect(() => {
    if (isWareHouseIncharge || isViewer) return
    const timer = setInterval(() => setNowMs(Date.now()), 1000)
    fetchMyLiveJobs()
    const poll = setInterval(fetchMyLiveJobs, 20000)
    const refreshBoth = () => {
      fetchMyLiveJobs()
      fetchSimple()
    }
    const channel = supabase
      .channel("supervisor-dashboard-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "loading_tasks" }, refreshBoth)
      .on("postgres_changes", { event: "*", schema: "public", table: "loading_task_dos" }, refreshBoth)
      .on("postgres_changes", { event: "*", schema: "public", table: "loading_task_products" }, refreshBoth)
      .on("postgres_changes", { event: "*", schema: "public", table: "loading_task_product_runs" }, refreshBoth)
      .subscribe()

    return () => {
      clearInterval(timer)
      clearInterval(poll)
      supabase.removeChannel(channel)
    }
  }, [isWareHouseIncharge, isViewer, fetchMyLiveJobs, fetchSimple, supabase])

  useEffect(() => {
    fetchSimple()
  }, [fetchSimple])

  // Function to update URL params
  const updateUrlParams = (updates: { tab?: string; bottomTab?: string; date?: string; subFilter?: string }) => {
    const newParams = new URLSearchParams(searchParams)

    if (updates.tab !== undefined) newParams.set('tab', updates.tab)
    if (updates.bottomTab !== undefined) newParams.set('bottomTab', updates.bottomTab)
    if (updates.date !== undefined) newParams.set('date', updates.date)
    if (updates.subFilter !== undefined) newParams.set('subFilter', updates.subFilter)

    router.replace(`?${newParams.toString()}`, { scroll: false })
  }

  // Enhanced setters that update URL
  const setActiveTabWithUrl = (tab: string) => {
    setActiveTab(tab)
    updateUrlParams({ tab })
  }

  const setActiveBottomTabWithUrl = (bottomTab: string) => {
    setActiveBottomTab(bottomTab)
    updateUrlParams({ bottomTab })
  }

  const setSelectedDateWithUrl = (date: string) => {
    setSelectedDate(date)
    updateUrlParams({ date })
  }

  const setAssignedSubFilterWithUrl = (subFilter: "all" | "not-picked" | "progress" | "completed") => {
    setAssignedSubFilter(subFilter)
    updateUrlParams({ subFilter })
  }

  useEffect(() => {
    const fetchNotifications = async () => {
      if (!user?.id) return

      const { data: publicUser, error: userError } = await supabase
        .from("users")
        .select("id")
        .eq("auth_id", user.id)
        .single()

      if (userError) {
        console.error("Error fetching user from public.users:", userError.message)
        return
      }

      const publicUserId = publicUser.id

      const { data: notifications, error: notifError } = await supabase
        .from("notifications")
        .select(`
          id,
          user_id,
          do_id,
          is_read,
          created_at,
          do_master:do_master (
            id,
            do_number,
            vehicle_no,
            do_date,
            is_assigned,
            client (name)
          )
        `)
        .eq("user_id", publicUserId)
        .eq("is_read", false)
        .not("do_id", "is", null)
        .order("created_at", { ascending: false })

      if (notifError) {
        console.error("Error fetching notifications:", notifError.message)
      } else {
        console.log("Raw notifications data:", notifications)
        // Transform the data to match our Notification type
        const transformedNotifications = (notifications || []).map((notif: DatabaseRecord) => ({
          ...notif,
          do_master: Array.isArray(notif.do_master) ? notif.do_master[0] : notif.do_master
        })) as Notification[]
        console.log("Transformed notifications:", transformedNotifications)
        setNotifications(transformedNotifications)
      }
    }

    fetchNotifications()

    // Listen for data synchronization events
    const handleDataRefresh = (event: Event) => {
      console.log('Data refresh event received:', event.type, (event as CustomEvent).detail)
      fetchNotifications() // Refresh notifications when any relevant data changes
    }

    // Add listeners for various data change events
    dataSyncEmitter.addEventListener(DATA_REFRESH_EVENTS.DO_ASSIGNED, handleDataRefresh)
    dataSyncEmitter.addEventListener(DATA_REFRESH_EVENTS.LOADING_TASK_CREATED, handleDataRefresh)
    dataSyncEmitter.addEventListener(DATA_REFRESH_EVENTS.NOTIFICATION_READ, handleDataRefresh)
    dataSyncEmitter.addEventListener(DATA_REFRESH_EVENTS.LOADING_PROGRESS_UPDATED, handleDataRefresh)

    return () => {
      // Cleanup event listeners
      dataSyncEmitter.removeEventListener(DATA_REFRESH_EVENTS.DO_ASSIGNED, handleDataRefresh)
      dataSyncEmitter.removeEventListener(DATA_REFRESH_EVENTS.LOADING_TASK_CREATED, handleDataRefresh)
      dataSyncEmitter.removeEventListener(DATA_REFRESH_EVENTS.NOTIFICATION_READ, handleDataRefresh)
      dataSyncEmitter.removeEventListener(DATA_REFRESH_EVENTS.LOADING_PROGRESS_UPDATED, handleDataRefresh)
    }
  }, [user?.id, supabase])

  useEffect(() => {
    const fetchDashboardStats = async () => {
      if (!isWareHouseIncharge && !isViewer) return

      try {
        // Fetch DO data with loading task information for the selected date
        let query = supabase.from("do_master").select(`
            id, 
            is_assigned,
            created_at,
            do_date,
            loading_tasks (
              id,
              is_active,
              loading_task_submissions (id),
              loading_task_assignments (status)
            )
          `)

        // Filter by selected date - use UTC conversion like DO supervisor dashboard
        const startUTC = new Date(`${selectedDate}T00:00:00+05:30`).toISOString()
        const endUTC = new Date(`${selectedDate}T23:59:59.999+05:30`).toISOString()
        query = query.or(
          "and(do_date.gte." + startUTC + ",do_date.lte." + endUTC + "),and(do_date.is.null,created_at.gte." + startUTC + ",created_at.lte." + endUTC + ")"
        )

        const { data: doData, error: doError } = await query

        if (doError) {
          console.error("Error fetching DO stats:", doError)
          return
        }

        // Fetch loading tasks for the selected date
        const { error: loadingError } = await supabase
          .from("loading_tasks")
          .select(`
            id,
            is_active,
            loading_date,
            loading_task_submissions (id),
            loading_task_assignments (status)
          `)
          .eq("loading_date", selectedDate)

        if (loadingError) {
          console.error("Error fetching loading stats:", loadingError)
          return
        }

        const totalDOs = doData?.length || 0
        const assignedDOs = doData?.filter((item) => item.is_assigned).length || 0
        const unassignedDOs = totalDOs - assignedDOs

        let newTasks = 0
        let inProgressLoading = 0
        let completedLoading = 0
        let pendingLoading = 0

        // Count assigned DOs with different statuses
        doData?.forEach((doItem: {
          is_assigned: boolean
          loading_tasks?: {
            loading_task_submissions?: { id: string }[]
            loading_task_assignments?: { status: "active" | "inactive" }[]
          }[]
        }) => {
          if (doItem.is_assigned && doItem.loading_tasks && doItem.loading_tasks.length > 0) {
            const loadingTask = doItem.loading_tasks[0]

            if (loadingTask.loading_task_submissions && loadingTask.loading_task_submissions.length > 0) {
              completedLoading++
            } else if (
              loadingTask.loading_task_assignments &&
              loadingTask.loading_task_assignments.some(
                (assignment: LoadingTaskAssignment) => assignment.status === "active",
              )
            ) {
              inProgressLoading++
            } else {
              newTasks++
            }
          } else if (doItem.is_assigned && (!doItem.loading_tasks || doItem.loading_tasks.length === 0)) {
            newTasks++
          }
        })

        // Count unassigned DOs as pending
        pendingLoading = unassignedDOs

        setDashboardStats({
          totalDOs,
          assignedDOs,
          unassignedDOs,
          newTasks,
          inProgressLoading,
          completedLoading,
          pendingLoading,
        })
      } catch (error) {
        console.error("Error fetching dashboard stats:", error)
      }
    }

    fetchDashboardStats()

    // Add refresh listener for dashboard stats
    const handleStatsRefresh = (event: Event) => {
      if (isWareHouseIncharge || isViewer) {
        console.log('Dashboard stats refresh event:', event.type, (event as CustomEvent).detail)
        fetchDashboardStats()
      }
    }

    // Listen for events that should trigger stats refresh
    dataSyncEmitter.addEventListener(DATA_REFRESH_EVENTS.DO_ASSIGNED, handleStatsRefresh)
    dataSyncEmitter.addEventListener(DATA_REFRESH_EVENTS.LOADING_TASK_CREATED, handleStatsRefresh)
    dataSyncEmitter.addEventListener(DATA_REFRESH_EVENTS.LOADING_PROGRESS_UPDATED, handleStatsRefresh)

    return () => {
      dataSyncEmitter.removeEventListener(DATA_REFRESH_EVENTS.DO_ASSIGNED, handleStatsRefresh)
      dataSyncEmitter.removeEventListener(DATA_REFRESH_EVENTS.LOADING_TASK_CREATED, handleStatsRefresh)
      dataSyncEmitter.removeEventListener(DATA_REFRESH_EVENTS.LOADING_PROGRESS_UPDATED, handleStatsRefresh)
    }
  }, [isWareHouseIncharge, isViewer, supabase, selectedDate])

  const renderPendingContent = () => (
    <div className="space-y-4 p-4 bg-gradient-to-b from-amber-50/30 to-white min-h-screen">
      {notifications.length === 0 ? (
        <div className="text-center py-16">
          <div className="w-24 h-24 mx-auto mb-6 bg-gradient-to-br from-amber-100 to-yellow-200 rounded-full flex items-center justify-center">
            <Package className="h-12 w-12 text-amber-600" />
          </div>
          <h3 className="text-lg font-semibold text-gray-800 mb-2">All Caught Up!</h3>
          <p className="text-gray-500 text-sm">No pending tasks at the moment</p>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-gray-800">Pending Tasks</h2>
            <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">{notifications.length} New</Badge>
          </div>
          {notifications.map((note: Notification) => (
            <Card
              key={note.id}
              className="bg-white border-0 shadow-lg hover:shadow-xl transition-all duration-300 rounded-2xl overflow-hidden"
            >
              <CardContent className="p-0">
                <div className="relative">
                  <div className="absolute top-0 left-0 w-1 h-full bg-gradient-to-b from-amber-400 to-yellow-500"></div>
                  <div className="p-5 pl-6">
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex items-center space-x-4">
                        <div className="w-14 h-14 bg-gradient-to-br from-amber-400 to-yellow-500 rounded-2xl flex items-center justify-center shadow-lg">
                          <Package className="h-7 w-7 text-white" />
                        </div>
                        <div>
                          <h3 className="font-bold text-gray-900 text-base">
                            {note.do_master?.do_number ? `DO: ${note.do_master.do_number}` : "New Loading Task"}
                          </h3>
                          <p className="text-gray-500 text-sm">Loading assignment available</p>
                        </div>
                      </div>
                      <Badge className="bg-gradient-to-r from-red-100 to-pink-100 text-red-700 border-0 shadow-sm">
                        <AlertCircle className="h-3 w-3 mr-1" />
                        Urgent
                      </Badge>
                    </div>
                    {note.do_master && (
                      <div className="bg-gradient-to-r from-gray-50 to-blue-50/50 rounded-2xl p-4 mb-4 border border-gray-100">
                        <div className="grid grid-cols-2 gap-3 text-sm">
                          <div className="space-y-1">
                            <span className="text-gray-500 text-xs font-medium">DO Number</span>
                            <p className="font-bold text-gray-900">{note.do_master.do_number}</p>
                          </div>
                          <div className="space-y-1">
                            <span className="text-gray-500 text-xs font-medium">Vehicle</span>
                            <p className="font-bold text-blue-700">{note.do_master.vehicle_no}</p>
                          </div>
                          <div className="space-y-1">
                            <span className="text-gray-500 text-xs font-medium">Client</span>
                            <p className="font-semibold text-gray-900 truncate">
                              {extractClientName(note.do_master.client)}
                            </p>
                          </div>
                          <div className="space-y-1">
                            <span className="text-gray-500 text-xs font-medium">Date</span>
                            <p className="font-semibold text-gray-900">
                              {note.do_master.do_date
                                ? (() => {
                                  // Extract just the date part to avoid timezone issues
                                  const dateStr = note.do_master.do_date.split('T')[0]
                                  return format(new Date(dateStr + 'T12:00:00'), "MMM dd, yyyy")
                                })()
                                : "N/A"}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                    <Link href={`/loading-form?do_id=${note.do_master?.id}`}>
                      <Button className="w-full bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 text-white rounded-2xl py-3 font-semibold shadow-lg hover:shadow-xl transition-all duration-300">
                        <Plus className="h-5 w-5 mr-2" />
                        Start Loading Process
                      </Button>
                    </Link>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </>
      )}
    </div>
  )

  const renderSupervisorHomeAndLists = (tasks: SimpleLoadingTaskSummary[]) => {
    const q = searchQuery.trim().toLowerCase()
    const filtered = q
      ? tasks.filter(
          (t) =>
            (t.vehicle_no ?? "").toLowerCase().includes(q) ||
            (t.do_number ?? "").toLowerCase().includes(q) ||
            (t.bay_number ?? "").toLowerCase().includes(q),
        )
      : tasks

    const historyBaseTasks = filtered.filter(
      (t) => t.hasLoadedContribution || t.status === "on_hold" || (t.status === "completed" && !t.isHandedOver),
    )
    const completedTasks = historyBaseTasks.filter((t) => {
      if (historyFilter === "partial") return t.isPartialContribution
      if (historyFilter === "completed") return t.status === "completed" && !t.isPartialContribution
      if (historyFilter === "on_hold") return t.status === "on_hold"
      return true
    })

    const totalDispatchedT = tasks
      .filter((t) => t.hasLoadedContribution || (t.status === "completed" && !t.isHandedOver))
      .reduce((sum, t) => sum + (parseFloat((t.myWeight ?? t.weight) ?? "0") || 0), 0)

    const liveJobsFiltered = myLiveJobs.filter((j) => taskMatchesSearch(j, searchQuery))

    const activeBaySet = new Set(myLiveJobs.filter((j) => j.status === "in_progress" && j.bay_number).map((j) => j.bay_number))
    const inProgressCount = myLiveJobs.filter((j) => j.status === "in_progress").length
    const readyCount = myLiveJobs.filter((j) => j.status === "planned").length
    const firstInProgress = myLiveJobs.find((j) => j.status === "in_progress")
    const firstReady = myLiveJobs.find((j) => j.status === "planned")

    const greeting = getISTGreeting(nowMs)

    const showHero = activeTab !== "completed" && activeTab !== "dos"
    const showCompleted = activeTab === "completed"

    return (
      <div className="p-4 space-y-4 max-w-2xl mx-auto">
        {showHero && (
          <div className="space-y-4">
            {/* Greeting */}
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-extrabold text-gray-900 leading-tight">
                  {greeting}, {user?.name || "Supervisor"}
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">Loading Supervisor</p>
              </div>
              <span className="text-[11px] font-semibold bg-white border border-gray-200 text-gray-600 px-2.5 py-1 rounded-full flex-shrink-0">
                {selectedDate ? format(new Date(`${selectedDate}T12:00:00`), "dd MMM") : "Today"}
              </span>
            </div>

            {/* 1-Tap Active Jobs Quick Toggle Strip (for multi-truck loading) */}
            {liveJobsFiltered.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-700 flex items-center gap-1">
                    <Zap className="h-3.5 w-3.5 text-purple-600" />
                    Active Jobs ({liveJobsFiltered.length})
                  </span>
                  <span className="text-[10px] text-gray-400">1-tap switch</span>
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {liveJobsFiltered.map((job) => {
                    const stage = getDoLiveStage(job)
                    const style = getDoStageStyle(stage, job.task_type)
                    const doneProds = job.loading_task_products.filter((p) => p.status === "completed").length
                    const totalProds = job.loading_task_products.length
                    return (
                      <Link
                        key={job.id}
                        href={`/task-live/${job.id}`}
                        className={`flex-shrink-0 min-w-[150px] rounded-xl px-3 py-2 border transition-all ${style.cardBgClass} ${style.borderClass} hover:shadow-sm`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-gray-900">
                            Bay {String(job.bay_number ?? "—").padStart(2, "0")}
                          </span>
                          <span className={`inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded-full border ${style.softBadgeClass}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${style.dotClass}`} />
                            {style.label}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-1">
                          <p className="text-[11px] font-semibold text-gray-800 truncate">
                            {getTaskVehicleNo(job)}
                          </p>
                          <span className="text-[10px] text-gray-500 font-semibold flex-shrink-0">
                            {doneProds}/{totalProds}
                          </span>
                        </div>
                        {getTaskDoNumbers(job).length > 0 && (
                          <p className="text-[9px] font-mono text-blue-700 truncate mt-0.5">
                            {getTaskDoNumbers(job)[0]}
                            {getTaskDoNumbers(job).length > 1 ? ` +${getTaskDoNumbers(job).length - 1}` : ""}
                          </p>
                        )}
                        {(() => {
                          const delays = Array.from(
                            new Set(job.loading_task_products.map((p) => p.delay_reason).filter(Boolean)),
                          )
                          if (delays.length === 0) return null
                          return (
                            <p className="text-[9px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 mt-1 truncate">
                              Delay: {delays.join(" · ")}
                            </p>
                          )
                        })()}
                      </Link>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Find & Start DO CTA (replaces open list of all DOs) */}
            <button
              type="button"
              onClick={() => setActiveTabWithUrl("dos")}
              className="w-full bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-2xl p-4 shadow-md flex items-center justify-between text-left transition-all"
            >
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-white/15 flex items-center justify-center flex-shrink-0">
                  <Search className="h-5 w-5 text-white" />
                </div>
                <div>
                  <p className="text-sm font-extrabold leading-tight">Find &amp; Start DO</p>
                  <p className="text-[11px] text-purple-100 mt-0.5">
                    Enter Truck Number or DO Number
                  </p>
                </div>
              </div>
              <ChevronRight className="h-5 w-5 text-white/80 flex-shrink-0" />
            </button>

            {/* Today's Operations 2x2 KPI Grid */}
            <div>
              <p className="text-xs font-bold text-gray-700 mb-2">Today&apos;s Operations</p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveTabWithUrl("completed")}
                  className="bg-white border border-gray-200 rounded-2xl p-3 text-left shadow-sm hover:border-green-300 transition-colors flex items-center gap-2.5"
                >
                  <div className="h-9 w-9 rounded-xl bg-green-50 flex items-center justify-center flex-shrink-0">
                    <Truck className="h-4 w-4 text-green-600" />
                  </div>
                  <div>
                    <p className="text-lg font-black text-gray-900 leading-none">{completedTasks.length}</p>
                    <p className="text-[11px] text-gray-500 mt-1 leading-tight">Trucks Completed</p>
                  </div>
                </button>

                <div className="bg-white border border-gray-200 rounded-2xl p-3 shadow-sm flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl bg-purple-50 flex items-center justify-center flex-shrink-0">
                    <Layers className="h-4 w-4 text-purple-600" />
                  </div>
                  <div>
                    <p className="text-lg font-black text-gray-900 leading-none">{totalDispatchedT.toFixed(1)} T</p>
                    <p className="text-[11px] text-gray-500 mt-1 leading-tight">Dispatched</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    firstInProgress
                      ? router.push(`/task-live/${firstInProgress.id}`)
                      : setActiveTabWithUrl("dos")
                  }
                  className="bg-white border border-gray-200 rounded-2xl p-3 text-left shadow-sm hover:border-amber-300 transition-colors flex items-center gap-2.5"
                >
                  <div className="h-9 w-9 rounded-xl bg-amber-50 flex items-center justify-center flex-shrink-0">
                    <PlayCircle className="h-4 w-4 text-amber-600" />
                  </div>
                  <div>
                    <p className="text-lg font-black text-gray-900 leading-none">{inProgressCount}</p>
                    <p className="text-[11px] text-gray-500 mt-1 leading-tight">DOs In Progress</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    firstReady
                      ? router.push(`/task-live/${firstReady.id}`)
                      : setActiveTabWithUrl("dos")
                  }
                  className="bg-white border border-gray-200 rounded-2xl p-3 text-left shadow-sm hover:border-blue-300 transition-colors flex items-center gap-2.5"
                >
                  <div className="h-9 w-9 rounded-xl bg-blue-50 flex items-center justify-center flex-shrink-0">
                    <FileText className="h-4 w-4 text-blue-600" />
                  </div>
                  <div>
                    <p className="text-lg font-black text-gray-900 leading-none">{readyCount}</p>
                    <p className="text-[11px] text-gray-500 mt-1 leading-tight">DOs Ready</p>
                  </div>
                </button>
              </div>
            </div>

            {/* Live Bay Status Bar */}
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => setShowLiveBaysOnHome((v) => !v)}
                className="w-full bg-white border border-gray-200 rounded-2xl px-4 py-3 flex items-center justify-between shadow-sm hover:bg-gray-50 transition-colors"
              >
                <span className="text-xs font-bold text-gray-800">Live Bay Status</span>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-700">
                  <span className={`h-2 w-2 rounded-full ${activeBaySet.size > 0 ? "bg-emerald-500 animate-pulse" : "bg-gray-300"}`} />
                  {activeBaySet.size} / 12 Bays Active
                  <ChevronRight className={`h-4 w-4 text-gray-400 transition-transform ${showLiveBaysOnHome ? "rotate-90" : ""}`} />
                </span>
              </button>
              {showLiveBaysOnHome && <LiveBaysBoard compact linkToExecution />}
            </div>
          </div>
        )}

        {activeTab === "dos" && (
          <div className="space-y-4">
            <DoLookupPanel availablePoolDos={availablePoolDos} />

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-gray-900">My Active &amp; Held DOs</h3>
              </div>
              <LiveBaysBoard compact linkToExecution mineOnly tasksOnly searchQuery={searchQuery} />
            </div>
          </div>
        )}

        {showCompleted && (
          <div className="space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle className="h-4 w-4 text-green-600" />
                <h3 className="text-sm font-semibold text-gray-700">DO History &amp; Contributions</h3>
                <Badge className="bg-green-100 text-green-800 hover:bg-green-100 text-xs">{historyBaseTasks.length}</Badge>
              </div>
              <span className="text-xs font-semibold text-purple-700">
                Your Dispatched: {totalDispatchedT.toFixed(2)} T
              </span>
            </div>

            {/* Filter Pills: All | Completed | Partial | On Hold */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {[
                { key: "all" as const, label: `All (${historyBaseTasks.length})` },
                {
                  key: "completed" as const,
                  label: `Completed (${historyBaseTasks.filter((t) => t.status === "completed" && !t.isPartialContribution).length})`,
                },
                {
                  key: "partial" as const,
                  label: `Partial / Shared (${historyBaseTasks.filter((t) => t.isPartialContribution).length})`,
                },
                {
                  key: "on_hold" as const,
                  label: `On Hold (${historyBaseTasks.filter((t) => t.status === "on_hold").length})`,
                },
              ].map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setHistoryFilter(pill.key)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold border whitespace-nowrap transition-colors ${
                    historyFilter === pill.key
                      ? pill.key === "partial"
                        ? "bg-amber-600 text-white border-amber-600"
                        : pill.key === "on_hold"
                          ? "bg-rose-600 text-white border-rose-600"
                          : "bg-purple-600 text-white border-purple-600"
                      : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {completedTasks.map((task) => {
              const isUnloading = task.is_unloading
              const isOnHold = task.status === "on_hold"
              const isPartial = task.isPartialContribution
              const accentGradient = isOnHold
                ? "from-rose-400 to-red-500"
                : isPartial
                  ? "from-amber-400 to-teal-500"
                  : isUnloading
                    ? "from-orange-400 to-amber-500"
                    : "from-green-400 to-emerald-500"
              const cardBg = isPartial && !isOnHold ? "bg-amber-50/40 ring-1 ring-amber-200" : isOnHold ? "bg-rose-50/30 ring-1 ring-rose-200" : "bg-white"
              const badgeCls = isOnHold
                ? "bg-rose-100 text-rose-700 border-0 text-xs"
                : isPartial
                  ? "bg-amber-100 text-amber-800 border-0 text-xs"
                  : isUnloading
                    ? "bg-orange-100 text-orange-700 border-0 text-xs"
                    : "bg-green-100 text-green-700 border-0 text-xs"
              const cardHref =
                isOnHold || (!task.isHandedOver && task.status !== "completed")
                  ? `/task-live/${task.id}`
                  : `/simple-task-detail/${task.id}`
              return (
                <Link key={task.id} href={cardHref} className="block">
                  <Card className={`${cardBg} border-0 shadow-sm hover:shadow-md transition-all rounded-2xl overflow-hidden cursor-pointer group`}>
                    <CardContent className="p-0">
                      <div className="relative">
                        <div className={`absolute top-0 left-0 w-1 h-full bg-gradient-to-b ${accentGradient}`} />
                        <div className="p-4 pl-5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className={`w-10 h-10 bg-gradient-to-br ${accentGradient} rounded-xl flex items-center justify-center shadow flex-shrink-0`}>
                                <Truck className="h-5 w-5 text-white" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="font-bold text-gray-900 text-sm truncate">{task.vehicle_no || "N/A"}</p>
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
                                <p className="text-xs text-gray-600 mt-0.5">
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
                                        <>{task.quantityByUnit.length > 0 ? " · " : ""}<strong>{task.weight} T</strong></>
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
                            <div className="flex items-center gap-1.5 flex-shrink-0">
                              <Badge className={badgeCls}>
                                <CheckCircle className="h-3 w-3 mr-1" />
                                {isOnHold
                                  ? "On Hold"
                                  : isPartial
                                    ? task.isHandedOver
                                      ? "Partial · Handed Over"
                                      : "Partial / Shared"
                                    : task.created_at
                                      ? `Done ${(() => {
                                          const iso = task.created_at!.includes("+") || task.created_at!.endsWith("Z")
                                            ? task.created_at! : task.created_at! + "Z"
                                          return new Date(iso).toLocaleTimeString("en-IN", {
                                            hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata"
                                          })
                                        })()}`
                                      : "Submitted"}
                              </Badge>
                              <ChevronRight className="h-4 w-4 text-gray-300 group-hover:text-gray-500 transition-colors flex-shrink-0" />
                            </div>
                          </div>
                          <div className="mt-3 grid grid-cols-3 gap-2 text-xs text-gray-500">
                            <div>
                              <span className="block text-gray-400">Start</span>
                              <span className="font-medium text-gray-700">
                                {task.start_time
                                  ? (() => {
                                      const iso = (task.start_time.includes('+') || task.start_time.endsWith('Z'))
                                        ? task.start_time : task.start_time + '+05:30'
                                      return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })
                                    })()
                                  : 'N/A'}
                              </span>
                            </div>
                            <div>
                              <span className="block text-gray-400">End</span>
                              <span className="font-medium text-gray-700">
                                {task.end_time
                                  ? (() => {
                                      const iso = (task.end_time.includes('+') || task.end_time.endsWith('Z'))
                                        ? task.end_time : task.end_time + '+05:30'
                                      return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })
                                    })()
                                  : 'N/A'}
                              </span>
                            </div>
                            <div>
                              <span className="block text-gray-400">Duration</span>
                              <span className="font-medium text-gray-700">{task.duration}</span>
                            </div>
                          </div>
                          {task.loaders.length > 0 && (
                            <div className="mt-2 flex items-center gap-1 flex-wrap">
                              <Users className="h-3 w-3 text-gray-400" />
                              <span className="text-xs text-gray-500">
                                {task.loaders.map((l) => l.name).join(", ")}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              )
            })}
          </div>
        )}

        {activeTab === "completed" && completedTasks.length === 0 && (
          <div className="bg-white border border-gray-100 rounded-2xl p-10 text-center">
            <CheckCircle className="h-8 w-8 text-gray-200 mx-auto mb-2" />
            <p className="text-sm font-semibold text-gray-700">No matching DOs for this filter</p>
          </div>
        )}
      </div>
    )
  }

  const renderTabContent = () => {
    // Only show content when bottom tab is "do", otherwise show empty states
    if (activeBottomTab === "do") {
      // Original DO functionality with top tabs
      if (isWareHouseIncharge || isViewer) {
        switch (activeTab) {
          case "all":
            return <LoadingTable filterStatus="all" searchQuery={searchQuery} assignedSubFilter={assignedSubFilter} dateFilter={selectedDate} />
          case "unassigned":
            return <LoadingTable filterStatus="unassigned" searchQuery={searchQuery} dateFilter={selectedDate} />
          case "assigned":
            return <LoadingTable filterStatus="assigned" searchQuery={searchQuery} dateFilter={selectedDate} />
          case "new":
            return <LoadingTable filterStatus="new" searchQuery={searchQuery} dateFilter={selectedDate} />
          case "active":
            return <LoadingTable filterStatus="in-progress" searchQuery={searchQuery} dateFilter={selectedDate} />
          case "completed":
            return <LoadingTable filterStatus="completed" searchQuery={searchQuery} dateFilter={selectedDate} />
          default:
            return <LoadingTable filterStatus="all" searchQuery={searchQuery} assignedSubFilter={assignedSubFilter} dateFilter={selectedDate} />
        }
      } else {
        // Loading Supervisor view – Screen 1 Home + DOs + History
        return renderSupervisorHomeAndLists(simpleTasks)
      }
    } else if (activeBottomTab === "supervisor") {
      return <SupervisorTable searchQuery={searchQuery} dateFilter={selectedDate} />
    } else if (activeBottomTab === "bay") {
      return <BayTable searchQuery={searchQuery} dateFilter={selectedDate} />
    } else if (activeBottomTab === "loader") {
      return <CompactLoaderTable searchQuery={searchQuery} dateFilter={selectedDate} />
    } else if (activeBottomTab === "stats") {
      // Show warehouse layout for spectators, regular stats for others
      if (isViewer) {
        return <WarehouseLayoutSpectator selectedDate={selectedDate} />
      } else {
        return <ComprehensiveStatsDashboard selectedDate={selectedDate} />
      }
    }

    // Fallback to DO content
    if (isWareHouseIncharge || isViewer) {
      return <LoadingTable filterStatus="all" searchQuery={searchQuery} assignedSubFilter={assignedSubFilter} dateFilter={selectedDate} />
    } else {
      return <LoadingTable filterStatus="all" searchQuery={searchQuery} dateFilter={selectedDate} />
    }
  }


  const renderStatsCards = () => {
    if (!isWareHouseIncharge && !isViewer) return null

    const statsData = [
      {
        title: "Total DOs",
        value: dashboardStats.totalDOs,
        icon: FileText,
        color: "from-slate-500 to-gray-600",
        bgColor: "from-slate-50 to-gray-100",
      },
      {
        title: "Unassigned DOs",
        value: dashboardStats.unassignedDOs,
        icon: AlertCircle,
        color: "from-amber-500 to-orange-600",
        bgColor: "from-amber-50 to-orange-100",
      },
      {
        title: "Assigned DOs",
        value: dashboardStats.assignedDOs,
        icon: Users,
        color: "from-blue-500 to-indigo-600",
        bgColor: "from-blue-50 to-indigo-100",
      },
      {
        title: "New Tasks",
        value: dashboardStats.newTasks,
        icon: Clock,
        color: "from-red-500 to-red-600",
        bgColor: "from-red-50 to-red-100",
      },
      {
        title: "In Progress",
        value: dashboardStats.inProgressLoading,
        icon: PlayCircle,
        color: "from-blue-500 to-blue-600",
        bgColor: "from-blue-50 to-blue-100",
      },
      {
        title: "Completed",
        value: dashboardStats.completedLoading,
        icon: CheckCircle,
        color: "from-emerald-500 to-green-600",
        bgColor: "from-emerald-50 to-green-100",
      },
    ]

    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mb-6">
        {statsData.map((stat, index) => (
          <Card
            key={index}
            className="border-0 shadow-lg hover:shadow-xl transition-all duration-300 rounded-2xl overflow-hidden"
          >
            <CardContent className="p-0">
              <div className={`bg-gradient-to-br ${stat.bgColor} p-4`}>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-gray-600 mb-1">{stat.title}</p>
                    <p className="text-2xl font-bold text-gray-900">{stat.value}</p>
                  </div>
                  <div
                    className={`w-12 h-12 bg-gradient-to-br ${stat.color} rounded-xl flex items-center justify-center shadow-lg`}
                  >
                    <stat.icon className="h-6 w-6 text-white" />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    )
  }

  const renderTopLevelTabs = () => {
    // Only show top tabs when bottom tab is "do"
    if (activeBottomTab !== "do") return null

    if (isWareHouseIncharge || isViewer) {
      return (
        <div className="bg-gray-100 p-1 rounded-xl mb-6">
          <div className="flex items-center gap-1">
            <button
              onClick={() => setActiveTabWithUrl("all")}
              className={`flex flex-col items-center justify-center py-2 px-3 text-xs font-medium rounded-lg transition-all min-w-[70px] ${activeTab === "all" ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:bg-gray-50"
                }`}
            >
              <Package className="h-4 w-4 mb-1" />
              <span className="text-[10px] font-medium">All</span>
              <Badge variant="secondary" className="mt-1 h-4 px-1.5 text-[8px] bg-gray-100 text-gray-800 border-gray-200">
                {dashboardStats.totalDOs}
              </Badge>
            </button>
            <button
              onClick={() => setActiveTabWithUrl("unassigned")}
              className={`flex flex-col items-center justify-center py-2 px-3 text-xs font-medium rounded-lg transition-all min-w-[70px] relative ${activeTab === "unassigned" ? "bg-amber-100 text-amber-700 shadow-sm" : "text-gray-600 hover:bg-gray-50"
                }`}
            >
              <UserX className="h-4 w-4 mb-1" />
              <span className="text-[10px] font-medium">Unassigned</span>
              {dashboardStats.unassignedDOs > 0 && (
                <Badge variant="secondary" className="mt-1 h-4 px-1.5 text-[8px] bg-amber-100 text-amber-800 border-amber-200">
                  {dashboardStats.unassignedDOs}
                </Badge>
              )}
            </button>
            <button
              onClick={() => setActiveTabWithUrl("assigned")}
              className={`flex flex-col items-center justify-center py-2 px-3 text-xs font-medium rounded-lg transition-all min-w-[70px] relative ${activeTab === "assigned" ? "bg-blue-100 text-blue-700 shadow-sm" : "text-gray-600 hover:bg-gray-50"
                }`}
            >
              <Users className="h-4 w-4 mb-1" />
              <span className="text-[10px] font-medium">Assigned</span>
              {dashboardStats.assignedDOs > 0 && (
                <Badge variant="secondary" className="mt-1 h-4 px-1.5 text-[8px] bg-blue-100 text-blue-800 border-blue-200">
                  {dashboardStats.assignedDOs}
                </Badge>
              )}
            </button>
            <button
              onClick={() => setActiveTabWithUrl("active")}
              className={`flex flex-col items-center justify-center py-2 px-3 text-xs font-medium rounded-lg transition-all min-w-[70px] relative ${activeTab === "active" ? "bg-blue-100 text-blue-700 shadow-sm" : "text-gray-600 hover:bg-gray-50"
                }`}
            >
              <PlayCircle className="h-4 w-4 mb-1" />
              <span className="text-[10px] font-medium">Active</span>
              {dashboardStats.inProgressLoading > 0 && (
                <Badge variant="secondary" className="mt-1 h-4 px-1.5 text-[8px] bg-blue-100 text-blue-800 border-blue-200">
                  {dashboardStats.inProgressLoading}
                </Badge>
              )}
            </button>
            <button
              onClick={() => setActiveTabWithUrl("completed")}
              className={`flex flex-col items-center justify-center py-2 px-3 text-xs font-medium rounded-lg transition-all min-w-[70px] relative ${activeTab === "completed" ? "bg-green-100 text-green-700 shadow-sm" : "text-gray-600 hover:bg-gray-50"
                }`}
            >
              <CheckCircle className="h-4 w-4 mb-1" />
              <span className="text-[10px] font-medium">Completed</span>
              {dashboardStats.completedLoading > 0 && (
                <Badge variant="secondary" className="mt-1 h-4 px-1.5 text-[8px] bg-green-100 text-green-800 border-green-200">
                  {dashboardStats.completedLoading}
                </Badge>
              )}
            </button>
          </div>
        </div>
      )
    } else {
      // Loading Supervisor: 2 tabs – Available DOs + History
      return (
        <div className="bg-gray-100 p-1 rounded-xl mb-6">
          <div className="flex items-center gap-1">
            <button
              onClick={() => setActiveTabWithUrl("dos")}
              className={`flex-1 flex flex-col items-center justify-center py-2 px-3 text-xs font-medium rounded-lg transition-all ${
                activeTab === "dos" ? "bg-purple-600 text-white shadow-sm" : "text-gray-600 hover:bg-gray-50"
              }`}
            >
              <Package className="h-4 w-4 mb-1" />
              <span className="text-[10px] font-medium">Available DOs</span>
            </button>
            <button
              onClick={() => setActiveTabWithUrl("completed")}
              className={`flex-1 flex flex-col items-center justify-center py-2 px-3 text-xs font-medium rounded-lg transition-all ${
                activeTab === "completed" ? "bg-green-100 text-green-700 shadow-sm" : "text-gray-600 hover:bg-gray-50"
                }`}
            >
              <CheckCircle className="h-4 w-4 mb-1" />
              <span className="text-[10px] font-medium">History</span>
            </button>
          </div>
        </div>
      )
    }
  }



  const renderMobileBottomNav = () => {
    // For Loading Supervisors — use the shared nav
    if (!isWareHouseIncharge && !isViewer) {
      return (
        <LoadingSupervisorNav
          activeTab={activeTab === "completed" ? "history" : activeTab === "dos" ? "dos" : "home"}
          onHistoryClick={() => setActiveTabWithUrl("completed")}
        />
      )
    }

    // For Warehouse Incharge, show the original bottom navigation
    return (
      <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-lg border-t border-gray-200/50 px-1 py-2 shadow-2xl z-50">
        <div className="flex justify-around items-center max-w-full mx-auto gap-1">
          <button
            onClick={() => setActiveBottomTabWithUrl("do")}
            className={`flex flex-col items-center py-2 px-1 rounded-2xl transition-all duration-300 min-w-[60px] max-w-[70px] relative ${activeBottomTab === "do"
              ? "bg-gradient-to-t from-slate-500 to-gray-600 text-white shadow-lg scale-105"
              : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
              }`}
          >
            <Package className="h-4 w-4 mb-1" />
            <span className="text-[9px] font-medium leading-tight">DO</span>
            {dashboardStats.totalDOs > 0 && (
              <div className="absolute -top-1 -right-1 w-4 h-4 bg-gradient-to-r from-red-500 to-pink-600 rounded-full flex items-center justify-center shadow-lg">
                <span className="text-[8px] font-bold text-white">
                  {dashboardStats.totalDOs > 99 ? "99+" : dashboardStats.totalDOs}
                </span>
              </div>
            )}
          </button>

          <button
            onClick={() => setActiveBottomTabWithUrl("supervisor")}
            className={`flex flex-col items-center py-2 px-1 rounded-2xl transition-all duration-300 min-w-[60px] max-w-[70px] relative ${activeBottomTab === "supervisor"
              ? "bg-gradient-to-t from-blue-500 to-blue-600 text-white shadow-lg scale-105"
              : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
              }`}
          >
            <UserPlus className="h-4 w-4 mb-1" />
            <span className="text-[9px] font-medium leading-tight text-center">Supervisor</span>
          </button>

          <button
            onClick={() => setActiveBottomTabWithUrl("bay")}
            className={`flex flex-col items-center py-2 px-1 rounded-2xl transition-all duration-300 min-w-[60px] max-w-[70px] relative ${activeBottomTab === "bay"
              ? "bg-gradient-to-t from-green-500 to-green-600 text-white shadow-lg scale-105"
              : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
              }`}
          >
            <MapPin className="h-4 w-4 mb-1" />
            <span className="text-[9px] font-medium leading-tight">Bay</span>
          </button>

          <button
            onClick={() => setActiveBottomTabWithUrl("loader")}
            className={`flex flex-col items-center py-2 px-1 rounded-2xl transition-all duration-300 min-w-[60px] max-w-[70px] relative ${activeBottomTab === "loader"
              ? "bg-gradient-to-t from-purple-500 to-purple-600 text-white shadow-lg scale-105"
              : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
              }`}
          >
            <Users className="h-4 w-4 mb-1" />
            <span className="text-[9px] font-medium leading-tight">Loader</span>
          </button>

          <button
            onClick={() => setActiveBottomTabWithUrl("stats")}
            className={`flex flex-col items-center py-2 px-1 rounded-2xl transition-all duration-300 min-w-[60px] max-w-[70px] relative ${activeBottomTab === "stats"
              ? "bg-gradient-to-t from-amber-500 to-amber-600 text-white shadow-lg scale-105"
              : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
              }`}
          >
            <FileText className="h-4 w-4 mb-1" />
            <span className="text-[9px] font-medium leading-tight">Stats</span>
          </button>
        </div>
      </div>
    )
  }

  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false)

  // Special layout for warehouse spectator view - DESKTOP ONLY
  if (isViewer && activeBottomTab === "stats") {
    return (
      <>
        {/* Desktop: Full warehouse layout */}
        <div className="hidden md:flex min-h-screen bg-gray-50">
          <main className="flex-1 min-w-0">
            <WarehouseLayoutSpectator selectedDate={selectedDate} />
          </main>
        </div>

        {/* Mobile: Regular warehouse view */}
        <div className="md:hidden flex min-h-screen bg-gradient-to-br from-gray-50 to-blue-50/30">
          <Sidebar />
          <main className="flex-1 min-w-0">
            <div className="relative h-full">
              <div className="h-full overflow-auto">
                <div className="max-w-full mx-auto">
                  <div className="sticky top-0 z-40 bg-white border-b border-gray-200 shadow-sm">
                    <DashboardHeader
                      title="Spectator Dashboard"
                      notificationCount={notifications.length}
                    />
                  </div>
                  <div className="p-4">
                    <ComprehensiveStatsDashboard selectedDate={selectedDate} />
                  </div>
                </div>
              </div>
            </div>
          </main>
        </div>
      </>
    )
  }

  return (
    <div className="flex min-h-screen bg-gradient-to-br from-gray-50 to-blue-50/30">
      <Sidebar />
      <main className="flex-1 min-w-0">
        <div className="relative h-full">
          <div className="h-full overflow-auto">
            <div className="max-w-full mx-auto">
              <div className="sticky top-0 z-40 bg-white border-b border-gray-200 shadow-sm">
                <DashboardHeader
                  title={isWareHouseIncharge ? "Warehouse Dashboard" : "Loading Dashboard"}
                  notificationCount={notifications.length}
                  mobileRightContent={
                    !isWareHouseIncharge && !isViewer ? (
                      <Popover open={isDatePickerOpen} onOpenChange={setIsDatePickerOpen}>
                        <PopoverTrigger asChild>
                          <Button
                            variant="outline"
                            size="sm"
                            className={cn(
                              "h-8 px-2.5 justify-start text-left font-medium rounded-lg border border-gray-200 bg-gray-50/70 hover:bg-gray-100 text-gray-700",
                              !selectedDate && "text-muted-foreground"
                            )}
                          >
                            <CalendarIcon className="mr-1.5 h-3.5 w-3.5 text-gray-500" />
                            <span className="text-xs whitespace-nowrap">
                              {selectedDate ? format(new Date(selectedDate), "MMM dd") : "Date"}
                            </span>
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="end">
                          <CalendarComponent
                            mode="single"
                            selected={selectedDate ? new Date(selectedDate) : undefined}
                            onSelect={(date) => {
                              if (date) {
                                const dateStr = dateUtils.dateToLocalString(date)
                                setSelectedDateWithUrl(dateStr)
                                setIsDatePickerOpen(false)
                              }
                            }}
                            disabled={(date) =>
                              date > new Date() || date < new Date("1900-01-01")
                            }
                            initialFocus
                          />
                        </PopoverContent>
                      </Popover>
                    ) : undefined
                  }
                />
              </div>

              {/* Desktop View */}
              {!isWareHouseIncharge && !isViewer ? (
                <LoadingSupervisorDesktop
                  userName={user?.name}
                  activeTab={activeTab}
                  onTabChange={setActiveTabWithUrl}
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                  selectedDate={selectedDate}
                  onDateChange={setSelectedDateWithUrl}
                  myLiveJobs={myLiveJobs}
                  availablePoolDos={availablePoolDos}
                  simpleTasks={simpleTasks}
                  nowMs={nowMs}
                />
              ) : (
              <div className="hidden md:block p-6">
                {/* Top Level Tabs */}
                {renderTopLevelTabs()}

                <div className="bg-white border border-gray-200 rounded-2xl shadow-lg">
                  <div className="bg-gradient-to-r from-blue-600 to-indigo-700 p-6 text-white">
                    <div className="flex items-start justify-between">
                      <div>
                        <h2 className="text-2xl font-bold mb-2">
                          {(isWareHouseIncharge || isViewer) ? "Warehouse Overview" : "Dashboard Overview"}
                        </h2>
                        <p className="text-blue-100">
                          {(isWareHouseIncharge || isViewer)
                            ? "Manage delivery orders and loading operations"
                            : "Manage your loading operations efficiently"}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="p-0">
                    <div className="space-y-6">
                      {/* Sticky Controls for each bottomTab, matching bay behavior */}
                      <div className="sticky top-[56px] z-30 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80 border-b border-gray-200 p-6">
                        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
                          <div className="flex items-center gap-3">
                            <div className="relative">
                              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                              <Input
                                placeholder={activeBottomTab === "loader" ? "Search by loader..." : "Search by vehicle number or supervisor..."}
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="pl-10 w-80 rounded-xl border-2 border-gray-200 bg-white"
                              />
                            </div>
                            <Popover>
                              <PopoverTrigger asChild>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className={cn(
                                    "h-9 px-3 justify-start text-left font-normal rounded-lg border border-gray-300 bg-white hover:bg-gray-50",
                                    !selectedDate && "text-muted-foreground"
                                  )}
                                >
                                  <CalendarIcon className="mr-1 h-3 w-3" />
                                  <span className="text-xs">
                                    {selectedDate ? format(new Date(selectedDate), "MMM dd") : "Date"}
                                  </span>
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent className="w-auto p-0" align="start">
                                <CalendarComponent
                                  mode="single"
                                  selected={selectedDate ? new Date(selectedDate) : undefined}
                                  onSelect={(date) => {
                                    if (date) {
                                      const dateStr = dateUtils.dateToLocalString(date)
                                      setSelectedDateWithUrl(dateStr)
                                    }
                                  }}
                                  disabled={(date) =>
                                    date > new Date() || date < new Date("1900-01-01")
                                  }
                                  initialFocus
                                />
                              </PopoverContent>
                            </Popover>
                          </div>
                          {/* Subfilters only on DO/all */}
                          {(isWareHouseIncharge || isViewer) && activeBottomTab === "do" && activeTab === "all" && (
                            <div className="flex items-center gap-2 bg-gray-100 p-1 rounded-xl">
                              <button
                                onClick={() => setAssignedSubFilterWithUrl("all")}
                                className={`px-3 py-1 text-xs font-medium rounded-lg transition-all ${assignedSubFilter === "all"
                                  ? "bg-white text-gray-900 shadow-sm"
                                  : "text-gray-600 hover:text-gray-900"
                                  }`}
                              >
                                All
                              </button>
                              <button
                                onClick={() => setAssignedSubFilterWithUrl("not-picked")}
                                className={`px-3 py-1 text-xs font-medium rounded-lg transition-all ${assignedSubFilter === "not-picked"
                                  ? "bg-red-100 text-red-700 shadow-sm"
                                  : "text-gray-600 hover:text-gray-900"
                                  }`}
                              >
                                New ({dashboardStats.newTasks})
                              </button>
                              <button
                                onClick={() => setAssignedSubFilterWithUrl("progress")}
                                className={`px-3 py-1 text-xs font-medium rounded-lg transition-all ${assignedSubFilter === "progress"
                                  ? "bg-blue-100 text-blue-700 shadow-sm"
                                  : "text-gray-600 hover:text-gray-900"
                                  }`}
                              >
                                Active ({dashboardStats.inProgressLoading})
                              </button>
                              <button
                                onClick={() => setAssignedSubFilterWithUrl("completed")}
                                className={`px-3 py-1 text-xs font-medium rounded-lg transition-all ${assignedSubFilter === "completed"
                                  ? "bg-green-100 text-green-700 shadow-sm"
                                  : "text-gray-600 hover:text-gray-900"
                                  }`}
                              >
                                Completed ({dashboardStats.completedLoading})
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                      {renderStatsCards()}
                      {/* Duplicate sticky controls removed - unified controls are rendered above */}
                      {false && (
                        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 sticky top-[56px] z-30 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80 border-b border-gray-200 py-3 px-4 -mx-4">
                          <div className="flex items-center gap-3">
                            {/* Search Bar */}
                            <div className="relative">
                              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                              <Input
                                placeholder="Search by vehicle number or supervisor..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="pl-10 w-80 rounded-xl border-2 border-gray-200 bg-white"
                              />
                            </div>

                            {/* Compact Date Picker - Available for all users */}
                            <Popover>
                              <PopoverTrigger asChild>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className={cn(
                                    "h-9 px-3 justify-start text-left font-normal rounded-lg border border-gray-300 bg-white hover:bg-gray-50",
                                    !selectedDate && "text-muted-foreground"
                                  )}
                                >
                                  <CalendarIcon className="mr-1 h-3 w-3" />
                                  <span className="text-xs">
                                    {selectedDate ? format(new Date(selectedDate), "MMM dd") : "Date"}
                                  </span>
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent className="w-auto p-0" align="start">
                                <CalendarComponent
                                  mode="single"
                                  selected={selectedDate ? new Date(selectedDate) : undefined}
                                  onSelect={(date) => {
                                    if (date) {
                                      // Fix timezone issue using utility function
                                      const dateStr = dateUtils.dateToLocalString(date)
                                      setSelectedDateWithUrl(dateStr)
                                    }
                                  }}
                                  disabled={(date) =>
                                    date > new Date() || date < new Date("1900-01-01")
                                  }
                                  initialFocus
                                />
                              </PopoverContent>
                            </Popover>

                            {/* Assigned Sub-filters for All tab in Warehouse Incharge */}
                            {(isWareHouseIncharge || isViewer) && activeBottomTab === "do" && activeTab === "all" && (
                              <div className="flex items-center gap-2 bg-gray-100 p-1 rounded-xl">
                                <button
                                  onClick={() => setAssignedSubFilterWithUrl("all")}
                                  className={`px-3 py-1 text-xs font-medium rounded-lg transition-all ${assignedSubFilter === "all"
                                    ? "bg-white text-gray-900 shadow-sm"
                                    : "text-gray-600 hover:text-gray-900"
                                    }`}
                                >
                                  All
                                </button>
                                <button
                                  onClick={() => setAssignedSubFilterWithUrl("not-picked")}
                                  className={`px-3 py-1 text-xs font-medium rounded-lg transition-all ${assignedSubFilter === "not-picked"
                                    ? "bg-red-100 text-red-700 shadow-sm"
                                    : "text-gray-600 hover:text-gray-900"
                                    }`}
                                >
                                  New ({dashboardStats.newTasks})
                                </button>
                                <button
                                  onClick={() => setAssignedSubFilterWithUrl("progress")}
                                  className={`px-3 py-1 text-xs font-medium rounded-lg transition-all ${assignedSubFilter === "progress"
                                    ? "bg-blue-100 text-blue-700 shadow-sm"
                                    : "text-gray-600 hover:text-gray-900"
                                    }`}
                                >
                                  Active ({dashboardStats.inProgressLoading})
                                </button>
                                <button
                                  onClick={() => setAssignedSubFilterWithUrl("completed")}
                                  className={`px-3 py-1 text-xs font-medium rounded-lg transition-all ${assignedSubFilter === "completed"
                                    ? "bg-green-100 text-green-700 shadow-sm"
                                    : "text-gray-600 hover:text-gray-900"
                                    }`}
                                >
                                  Completed ({dashboardStats.completedLoading})
                                </button>
                              </div>
                            )}

                            <Popover>
                              <PopoverTrigger asChild>
                                <Button
                                  variant="outline"
                                  className={cn(
                                    "w-[240px] justify-start text-left font-normal bg-white border border-gray-300 rounded-xl px-4 py-2 shadow-sm hover:bg-gray-50",
                                    !date && "text-muted-foreground",
                                  )}
                                >
                                  <CalendarIcon className="mr-2 h-4 w-4 text-gray-500" />
                                  {date ? format(date, "PPP") : <span>Pick a date</span>}
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent className="w-auto p-0" align="start">
                                <CalendarComponent
                                  mode="single"
                                  selected={date}
                                  onSelect={(newDate) => {
                                    if (newDate) {
                                      // Create date in local timezone using utility to avoid timezone shifts
                                      const localDate = dateUtils.createLocalDate(newDate.getFullYear(), newDate.getMonth(), newDate.getDate())
                                      setDate(localDate)
                                    }
                                  }}
                                  initialFocus
                                />
                              </PopoverContent>
                            </Popover>
                          </div>
                        </div>
                      )}
                      {renderTabContent()}
                    </div>
                  </div>
                </div>
              </div>
              )}

              {/* Mobile View */}
              <div className="md:hidden bg-gradient-to-b from-white to-gray-50/50 flex flex-col" style={{ height: 'calc(100dvh - 56px)' }}>
                {/* Sticky Sub-Header Section - Search (where needed) + Date Picker (Warehouse/Viewer only) */}
                {(isWareHouseIncharge || isViewer || activeTab === "completed") && (
                  <div className="sticky top-0 z-40 p-3 bg-white border-b border-gray-200">
                    <div className="flex flex-row gap-3 items-center justify-between">
                      <div className="relative flex-1">
                        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                        <Input
                          placeholder={
                            isWareHouseIncharge || isViewer
                              ? activeBottomTab === "loader"
                                ? "Search by loader..."
                                : "Search by vehicle or supervisor..."
                              : "Search history by DO or vehicle..."
                          }
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="pl-10 rounded-xl border-2 border-gray-200 bg-white"
                        />
                      </div>

                      {(isWareHouseIncharge || isViewer) && (
                        <div className="flex-shrink-0">
                          <Popover open={isDatePickerOpen} onOpenChange={setIsDatePickerOpen}>
                            <PopoverTrigger asChild>
                              <Button
                                variant="outline"
                                size="sm"
                                className={cn(
                                  "h-10 justify-start text-left font-normal rounded-xl border-2 border-gray-200 bg-white hover:bg-gray-50 min-w-[120px]",
                                  !selectedDate && "text-muted-foreground"
                                )}
                              >
                                <CalendarIcon className="mr-2 h-4 w-4" />
                                <span className="text-sm">
                                  {selectedDate ? format(new Date(selectedDate), "MMM dd") : "Date"}
                                </span>
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                              <CalendarComponent
                                mode="single"
                                selected={selectedDate ? new Date(selectedDate) : undefined}
                                onSelect={(date) => {
                                  if (date) {
                                    // Fix timezone issue using utility function
                                    const dateStr = dateUtils.dateToLocalString(date)
                                    setSelectedDateWithUrl(dateStr)
                                    setIsDatePickerOpen(false) // Close popover after selection
                                  }
                                }}
                                disabled={(date) =>
                                  date > new Date() || date < new Date("1900-01-01")
                                }
                                initialFocus
                              />
                            </PopoverContent>
                          </Popover>
                        </div>
                      )}
                    </div>

                    {/* Mobile Main Tabs - Only show for Warehouse Incharge when bottom tab is DO */}
                    {(isWareHouseIncharge || isViewer) && activeBottomTab === "do" && (
                      <div className="flex items-center gap-1 mt-3 bg-gray-100 p-1 rounded-xl">
                        <button
                          onClick={() => setActiveTabWithUrl("all")}
                          className={`flex flex-col items-center justify-center py-2 px-1 text-xs font-medium rounded-lg transition-all flex-1 relative ${activeTab === "all" ? "bg-white text-gray-900 shadow-sm" : "text-gray-600"
                            }`}
                        >
                          <Package className="h-3 w-3 mb-1" />
                          <span className="text-[9px] font-medium">All</span>
                          {dashboardStats.totalDOs > 0 && (
                            <div className="absolute -top-1 -right-1 w-3 h-3 bg-gray-500 text-white rounded-full flex items-center justify-center">
                              <span className="text-[7px] font-bold">
                                {dashboardStats.totalDOs > 9 ? "9+" : dashboardStats.totalDOs}
                              </span>
                            </div>
                          )}
                        </button>
                        <button
                          onClick={() => setActiveTabWithUrl("unassigned")}
                          className={`flex flex-col items-center justify-center py-2 px-1 text-xs font-medium rounded-lg transition-all flex-1 relative ${activeTab === "unassigned" ? "bg-amber-100 text-amber-700 shadow-sm" : "text-gray-600"
                            }`}
                        >
                          <UserX className="h-3 w-3 mb-1" />
                          <span className="text-[9px] font-medium">Unassigned</span>
                          {dashboardStats.unassignedDOs > 0 && (
                            <div className="absolute -top-1 -right-1 w-3 h-3 bg-red-500 text-white rounded-full flex items-center justify-center">
                              <span className="text-[7px] font-bold">
                                {dashboardStats.unassignedDOs > 9 ? "9+" : dashboardStats.unassignedDOs}
                              </span>
                            </div>
                          )}
                        </button>
                        <button
                          onClick={() => setActiveTabWithUrl("assigned")}
                          className={`flex flex-col items-center justify-center py-2 px-1 text-xs font-medium rounded-lg transition-all flex-1 relative ${activeTab === "assigned" ? "bg-blue-100 text-blue-700 shadow-sm" : "text-gray-600"
                            }`}
                        >
                          <Users className="h-3 w-3 mb-1" />
                          <span className="text-[9px] font-medium">Assigned</span>
                          {dashboardStats.newTasks > 0 && (
                            <div className="absolute -top-1 -right-1 w-3 h-3 bg-blue-500 text-white rounded-full flex items-center justify-center">
                              <span className="text-[7px] font-bold">
                                {dashboardStats.newTasks > 9 ? "9+" : dashboardStats.newTasks}
                              </span>
                            </div>
                          )}
                        </button>
                        <button
                          onClick={() => setActiveTabWithUrl("active")}
                          className={`flex flex-col items-center justify-center py-2 px-1 text-xs font-medium rounded-lg transition-all flex-1 relative ${activeTab === "active" ? "bg-blue-100 text-blue-700 shadow-sm" : "text-gray-600"
                            }`}
                        >
                          <PlayCircle className="h-3 w-3 mb-1" />
                          <span className="text-[9px] font-medium">Active</span>
                          {dashboardStats.inProgressLoading > 0 && (
                            <div className="absolute -top-1 -right-1 w-3 h-3 bg-blue-500 text-white rounded-full flex items-center justify-center">
                              <span className="text-[7px] font-bold">
                                {dashboardStats.inProgressLoading > 9 ? "9+" : dashboardStats.inProgressLoading}
                              </span>
                            </div>
                          )}
                        </button>
                        <button
                          onClick={() => setActiveTabWithUrl("completed")}
                          className={`flex flex-col items-center justify-center py-2 px-1 text-xs font-medium rounded-lg transition-all flex-1 relative ${activeTab === "completed" ? "bg-green-100 text-green-700 shadow-sm" : "text-gray-600"
                            }`}
                        >
                          <CheckCircle className="h-3 w-3 mb-1" />
                          <span className="text-[9px] font-medium">Completed</span>
                          {dashboardStats.completedLoading > 0 && (
                            <div className="absolute -top-1 -right-1 w-3 h-3 bg-green-500 text-white rounded-full flex items-center justify-center">
                              <span className="text-[7px] font-bold">
                                {dashboardStats.completedLoading > 9 ? "9+" : dashboardStats.completedLoading}
                              </span>
                            </div>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Scrollable Content Area */}
                <div className="overflow-y-auto pb-24 flex-1">
                  {renderTabContent()}
                </div>
              </div>
            </div>
          </div>

          {/* Mobile Bottom Navigation */}
          {renderMobileBottomNav()}

          {/* PWA Install Prompt */}
          <PWAInstallPrompt />
        </div>
      </main>
    </div>
  )
}

export default function LoadingDashboard() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <LoadingDashboardContent />
    </Suspense>
  )
}





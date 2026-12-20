"use client"

import { useState, useEffect, Suspense } from "react"
import { useParams, useSearchParams, useRouter } from "next/navigation"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
// import { Progress } from "@/components/ui/progress"
import { Button } from "@/components/ui/button"
import { ArrowLeft, MapPin, TrendingUp, Activity, Package, BarChart3, UserPlus, UserX, FileText } from 'lucide-react'
import { fetchBayDetails, fetchBayStatsOverview } from "@/utils/bay-data-fetcher"
import type { BayDODetails, BayStatsOverview, TaskStatus } from "@/types/bay-types"
import { format, intervalToDuration, formatDuration } from "date-fns"
import { cn } from "@/lib/utils" // Assuming cn utility is available

function BayDetailsContent() {
  const params = useParams()
  const router = useRouter()
  const searchParams = useSearchParams()
  const bayNumber = params.bay as string
  const [activeTab, setActiveTab] = useState("all")
  const [bayDODetails, setBayDODetails] = useState<BayDODetails[]>([])
  const [bayStats, setBayStats] = useState<BayStatsOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [selectedDate] = useState<string>(() => {
    const urlDate = searchParams.get("date")
    if (urlDate) return urlDate
    return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
  })

  useEffect(() => {
    if (!bayNumber) return

    const fetchBayData = async () => {
      setLoading(true)
      try {
        console.log("🔍 Fetching bay details for:", bayNumber, "Date:", selectedDate)
        const [details, stats] = await Promise.all([
          fetchBayDetails(bayNumber, selectedDate),
          fetchBayStatsOverview(bayNumber, selectedDate),
        ])
        console.log("✅ Bay details loaded:", details.length, "tasks")
        setBayDODetails(details)
        setBayStats(stats)
      } catch (error) {
        console.error("❌ Error fetching bay details:", error)
      } finally {
        setLoading(false)
      }
    }
    fetchBayData()
  }, [bayNumber, selectedDate])

  const getStatusColor = (status: TaskStatus) => {
    switch (status) {
      case "in_progress":
        return "text-orange-700 bg-orange-100" // Active (orange/yellow in image)
      case "completed":
        return "text-green-700 bg-green-100" // Done (green in image)
      case "pending":
        return "text-blue-700 bg-blue-100" // Pending/Assigned (light blue/purple in image)
      default:
        return "text-gray-600 bg-gray-50"
    }
  }

  const getDotColorClass = (status: TaskStatus) => {
    switch (status) {
      case "in_progress":
      case "pending": // As per image for pending/active
        return "bg-orange-500"
      case "completed":
        return "bg-green-500"
      default:
        return "bg-gray-400"
    }
  }

  const renderTaskCard = (doDetail: BayDODetails) => {
    // Calculate late/on-time status
    let lateByDuration: string | null = null;
    let onTimeStatus: "On time" | "Late" | "N/A" = "N/A";
    if (doDetail.status === "in_progress" && doDetail.estimated_completion) {
      const plannedEndTime = new Date(doDetail.estimated_completion); // Assuming estimated_completion is a full date string
      const currentTime = new Date();
      if (currentTime > plannedEndTime) {
        onTimeStatus = "Late";
        const duration = intervalToDuration({ start: plannedEndTime, end: currentTime });
        lateByDuration = formatDuration(duration, { format: ['hours', 'minutes'] });
      } else {
        onTimeStatus = "On time";
      }
    } else if (doDetail.status === "completed") {
      onTimeStatus = "On time"; // Assuming completed tasks are "on time" for this display
    }

    return (
      <div key={doDetail.id} className="flex items-start px-3 py-2 hover:bg-gray-50 active:bg-gray-100">
        {/* Status Dot at the very start */}
        <div className={cn("w-3 h-3 rounded-full flex-shrink-0 mr-3 mt-1 shadow-sm", getDotColorClass(doDetail.status))}></div>
        
        {/* Main Content */}
        <div className="flex-1 min-w-0">
          <div className="space-y-2">
            {/* Row 1: DO Number | Vehicle Number | Status */}
            <div className="grid grid-cols-3 gap-2 items-center">
              <div className="min-w-0">
                <button
                  onClick={() => router.push(`/loading-progress?id=${doDetail.id}`)}
                  className="text-blue-600 hover:text-blue-800 font-semibold text-sm truncate block w-full text-left hover:underline"
                >
                  {doDetail.do_number}
                </button>
              </div>
              <div className="min-w-0">
                <p className="text-xs text-gray-600 truncate">{doDetail.vehicle_no || "No vehicle"}</p>
              </div>
              <div className="flex justify-end">
                <Badge className={cn("text-xs px-2 py-0.5", getStatusColor(doDetail.status))}>
                  {doDetail.status === "in_progress" ? "Active" : doDetail.status === "completed" ? "Done" : "Assigned"}
                </Badge>
              </div>
            </div>

            {/* Row 2: Client | Supervisor | Tonnage */}
            <div className="grid grid-cols-3 gap-2 items-center">
              <div className="min-w-0">
                <p className="text-xs text-gray-600 truncate">{doDetail.client_name || "No client"}</p>
              </div>
              <div className="min-w-0">
                <p className="text-xs text-purple-700 truncate">
                  {doDetail.supervisor_name || "Not assigned"}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-indigo-600 truncate">
                  {Math.round(doDetail.tonnage_completed * 100) / 100}T / {Math.round(doDetail.tonnage_planned * 100) / 100}T
                </p>
              </div>
            </div>

            {/* Row 3: Loaders | Time Status | ETC */}
            <div className="grid grid-cols-3 gap-2 items-start">
              <div className="min-w-0">
                <p className="text-xs text-gray-600 truncate">
                  Loaders={doDetail.loader_names ? doDetail.loader_names.length : 0}
                </p>
              </div>
              <div className="min-w-0">
                <p className={cn("text-xs truncate", {
                  "text-red-600": onTimeStatus === "Late",
                  "text-gray-500": onTimeStatus === "On time" || onTimeStatus === "N/A",
                })}>
                  {onTimeStatus === "Late" ? `Late by ${lateByDuration?.replace(/hours?/, 'h').replace(/minutes?/, 'm')}` : onTimeStatus}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs">
                  {doDetail.status === "in_progress" && doDetail.estimated_completion ? (
                    <span className="text-orange-600">ETC: {new Date(doDetail.estimated_completion).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })}</span>
                  ) : (
                    <span className="text-gray-400">ETC: N/A</span>
                  )}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const renderStatsTab = () => {
    if (!bayStats)
      return (
        <div className="text-center py-8">
          <Activity className="h-8 w-8 text-gray-400 mx-auto mb-2" />
          <p className="text-sm text-gray-600">No bay statistics available</p>
        </div>
      )
    return (
      <div className="p-3">
        {/* Stats Cards - 2x2 grid responsive */}
        <div className="grid grid-cols-2 gap-2 sm:gap-3 mb-4">
          <Card className="p-2 sm:p-3">
            <div className="flex items-center space-x-1 sm:space-x-2">
              <BarChart3 className="h-4 w-4 sm:h-5 sm:w-5 text-blue-600 flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-gray-500">Total Tasks</p>
                <p className="text-sm sm:text-lg font-bold text-gray-900">{bayStats.total_tasks_today}</p>
              </div>
            </div>
          </Card>
          <Card className="p-2 sm:p-3">
            <div className="flex items-center space-x-1 sm:space-x-2">
              <Package className="h-4 w-4 sm:h-5 sm:w-5 text-green-600 flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-gray-500">Tonnage</p>
                <p className="text-xs sm:text-sm font-bold text-green-700 truncate">
                  {Math.round(bayStats.total_tonnage_completed * 100) / 100}T/{Math.round(bayStats.total_tonnage_planned * 100) / 100}T
                </p>
              </div>
            </div>
          </Card>
          <Card className="p-2 sm:p-3">
            <div className="flex items-center space-x-1 sm:space-x-2">
              <TrendingUp className="h-4 w-4 sm:h-5 sm:w-5 text-emerald-600 flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-gray-500">Efficiency</p>
                <p className="text-sm sm:text-lg font-bold text-emerald-700">{bayStats.overall_efficiency}%</p>
              </div>
            </div>
          </Card>
          <Card className="p-2 sm:p-3">
            <div className="flex items-center space-x-1 sm:space-x-2">
              <Activity className="h-4 w-4 sm:h-5 sm:w-5 text-amber-600 flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-gray-500">Utilization</p>
                <p className="text-sm sm:text-lg font-bold text-amber-700">{bayStats.current_utilization}%</p>
              </div>
            </div>
          </Card>
        </div>
        {/* Status Summary */}
        <div className="grid grid-cols-3 gap-2">
          <div className="bg-amber-50 p-2 sm:p-3 rounded-lg">
            <p className="text-xs text-amber-600 mb-1">Active</p>
            <p className="text-lg sm:text-xl font-bold text-amber-700">{bayStats.active_tasks_now}</p>
          </div>
          <div className="bg-green-50 p-2 sm:p-3 rounded-lg">
            <p className="text-xs text-green-600 mb-1">Completed</p>
            <p className="text-lg sm:text-xl font-bold text-green-700">{bayStats.completed_tasks_today}</p>
          </div>
          <div className="bg-blue-50 p-2 sm:p-3 rounded-lg">
            <p className="text-xs text-blue-600 mb-1">Avg. Time</p>
            <p className="text-sm sm:text-lg font-bold text-blue-700">
              {bayStats.avg_task_completion_time ? `${bayStats.avg_task_completion_time}h` : "N/A"}
            </p>
          </div>
        </div>
      </div>
    )
  }

  const renderTabContent = () => {
    const { allTasks, pendingTasks, activeTasks, completedTasks } = {
      allTasks: bayDODetails,
      pendingTasks: bayDODetails.filter((d) => d.status === "pending"),
      activeTasks: bayDODetails.filter((d) => d.status === "in_progress"),
      completedTasks: bayDODetails.filter((d) => d.status === "completed"),
    }

    const renderEmptyState = (icon: React.ReactNode, title: string, subtitle: string) => (
      <div className="text-center py-12 text-gray-500 border border-gray-200 rounded-xl bg-gray-50">
        {icon}
        <p className="text-lg font-medium mb-2">{title}</p>
        <p className="text-sm text-gray-400">{subtitle}</p>
      </div>
    )

    switch (activeTab) {
      case "all":
        return (
          <div className="block lg:hidden divide-y divide-gray-100 px-0">
            {allTasks.length === 0 ? (
              renderEmptyState(
                <Package className="h-16 w-16 mx-auto mb-4 text-gray-300" />,
                "No all orders",
                "All DOs will be shown here"
              )
            ) : (
              allTasks.map(renderTaskCard)
            )}
          </div>
        )
      case "pending":
        return (
          <div className="block lg:hidden divide-y divide-gray-100 px-0">
            {pendingTasks.length === 0 ? (
              renderEmptyState(
                <Package className="h-16 w-16 mx-auto mb-4 text-gray-300" />,
                "No pending orders",
                "New DOs will appear here when created"
              )
            ) : (
              pendingTasks.map(renderTaskCard)
            )}
          </div>
        )
      case "active":
        return (
          <div className="block lg:hidden divide-y divide-gray-100 px-0">
            {activeTasks.length === 0 ? (
              renderEmptyState(
                <Package className="h-16 w-16 mx-auto mb-4 text-gray-300" />,
                "No in-progress orders",
                "Active loading operations will be shown here"
              )
            ) : (
              activeTasks.map(renderTaskCard)
            )}
          </div>
        )
      case "completed":
        return (
          <div className="block lg:hidden divide-y divide-gray-100 px-0">
            {completedTasks.length === 0 ? (
              renderEmptyState(
                <Package className="h-16 w-16 mx-auto mb-4 text-gray-300" />,
                "No completed orders",
                "Finished loading operations will be listed here"
              )
            ) : (
              completedTasks.map(renderTaskCard)
            )}
          </div>
        )
      case "stats":
        return renderStatsTab()
      default:
        return null
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-500">Loading bay details...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Responsive Header - Made Sticky */}
      <div className="bg-white border-b border-gray-200 px-3 sm:px-4 py-3 sticky top-0 z-20">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2 sm:space-x-3 min-w-0 flex-1">
            <Button onClick={() => router.back()} variant="ghost" size="sm" className="p-2 flex-shrink-0">
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="flex items-center space-x-2 min-w-0">
              <MapPin className="h-4 w-4 sm:h-5 sm:w-5 text-blue-600 flex-shrink-0" />
              <h1 className="text-sm sm:text-lg font-bold text-gray-900 truncate">Bay {bayNumber}</h1>
            </div>
          </div>
          <Badge variant="secondary" className="bg-blue-100 text-blue-800 text-xs flex-shrink-0 ml-2">
            <span className="hidden sm:inline">
              {bayDODetails.length} Task{bayDODetails.length !== 1 ? "s" : ""} ({format(new Date(selectedDate), "MMM dd, yyyy")})
            </span>
            <span className="sm:hidden">{bayDODetails.length} Tasks</span>
          </Badge>
        </div>
      </div>
      {/* Tabs - Compact and responsive - Made Sticky */}
      <div className="bg-white border-b border-gray-200 px-2 sm:px-4 sticky top-[64px] z-10">
        <div className="flex justify-between py-2 gap-1">
          {[
            { key: "all", label: "All", count: bayDODetails.length },
            { key: "pending", label: "Pending", count: bayDODetails.filter((d) => d.status === "pending").length },
            { key: "active", label: "Active", count: bayDODetails.filter((d) => d.status === "in_progress").length },
            {
              key: "completed",
              label: "Completed",
              count: bayDODetails.filter((d) => d.status === "completed").length,
            },
            { key: "stats", label: "Stats", count: null },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex-1 px-1 sm:px-2 py-1 text-xs font-medium rounded transition-all text-center ${activeTab === tab.key
                ? "bg-blue-100 text-blue-700 shadow-sm"
                : "text-gray-600 hover:text-gray-900 hover:bg-gray-50"}`}
            >
              <span className="block truncate">
                {tab.label}
                {tab.count !== null && <span className="ml-0.5 text-xs">({tab.count})</span>}
              </span>
            </button>
          ))}
        </div>
      </div>
      {/* Content */}
      <div className="pt-2 pb-20">{renderTabContent()}</div>
      {/* Mobile Bottom Navigation */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-lg border-t border-gray-200/50 px-2 py-3 shadow-2xl z-50">
        <div className="flex justify-around items-center max-w-full mx-auto overflow-x-auto scrollbar-hide">
          <button
            onClick={() => {
              const currentDate = selectedDate || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
              router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=do`)
            }}
            className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          >
            <Package className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">DO</span>
          </button>
          <button
            onClick={() => {
              const currentDate = selectedDate || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
              router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=supervisor`)
            }}
            className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          >
            <UserPlus className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">Supervisor</span>
          </button>
          <button
            onClick={() => {
              const currentDate = selectedDate || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
              router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=bay`)
            }}
            className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative bg-gradient-to-t from-blue-500 to-blue-600 text-white shadow-lg scale-105"
          >
            <MapPin className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">Bay</span>
          </button>
          <button
            onClick={() => {
              const currentDate = selectedDate || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
              router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=loader`)
            }}
            className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          >
            <UserX className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">Loader</span>
          </button>
          <button
            onClick={() => {
              const currentDate = selectedDate || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
              router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=stats`)
            }}
            className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          >
            <FileText className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">Stats</span>
          </button>
        </div>
      </div>
    </div>
  )
}

function BayDetailsLoading() {
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="text-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4" />
        <p className="text-gray-600">Loading bay details...</p>
      </div>
    </div>
  )
}

export default function BayDetailsPage() {
  return (
    <Suspense fallback={<BayDetailsLoading />}>
      <BayDetailsContent />
    </Suspense>
  )
}

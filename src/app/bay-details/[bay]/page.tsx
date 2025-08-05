"use client"

import { useState, useEffect } from "react"
import { useParams, useSearchParams, useRouter } from "next/navigation"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { Button } from "@/components/ui/button"
import {
  ArrowLeft,
  MapPin,
  TrendingUp,
  Activity,
  Package,
  BarChart3,
  CheckCircle,
  PlayCircle,
  AlertCircle,
  UserPlus,
  UserX,
  FileText,
} from "lucide-react"
import { fetchBayDetails, fetchBayStatsOverview } from "@/utils/bay-data-fetcher"
import type { BayDODetails, BayStatsOverview } from "@/types/bay-types"
import { format } from "date-fns"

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
    return new Date().toISOString().split("T")[0]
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

  const getStatusColor = (status: string) => {
    switch (status) {
      case "in_progress":
        return "text-blue-600 bg-blue-50"
      case "completed":
        return "text-green-600 bg-green-50"
      case "pending":
        return "text-amber-600 bg-amber-50"
      default:
        return "text-gray-600 bg-gray-50"
    }
  }

  const renderTaskCard = (doDetail: BayDODetails) => (
    <Card
      key={doDetail.id}
      className="bg-white border border-gray-200 rounded-lg p-3 hover:shadow-md transition-shadow mb-2"
    >
      <CardContent className="p-0">
        {/* Row 1: DO Number | Bay | Status | Tonnage */}
        <div className="grid grid-cols-12 gap-1 sm:gap-2 mb-2">
          <div className="col-span-4 sm:col-span-3">
            <p className="text-xs sm:text-sm font-medium text-gray-900 truncate">{doDetail.do_number}</p>
            <p className="text-xs text-gray-600 truncate">{doDetail.vehicle_no || "No vehicle"}</p>
          </div>
          <div className="col-span-3 sm:col-span-3">
            <p className="text-xs sm:text-sm font-medium text-blue-700">Bay {bayNumber}</p>
            <p className="text-xs text-gray-600 truncate">{doDetail.client_name || "No client"}</p>
          </div>
          <div className="col-span-2 sm:col-span-3">
            <Badge className={`${getStatusColor(doDetail.status)} border-0 text-xs px-1 sm:px-2 py-1`}>
              {doDetail.status === "in_progress" ? "ACTIVE" : doDetail.status.toUpperCase()}
            </Badge>
            <p className="text-xs text-gray-600 mt-1">{doDetail.progress}%</p>
          </div>
          <div className="col-span-3 sm:col-span-3">
            <p className="text-xs sm:text-sm font-medium text-green-700 truncate">
              {Math.round(doDetail.tonnage_completed * 100) / 100}T / {Math.round(doDetail.tonnage_planned * 100) / 100}
              T
            </p>
            <p className="text-xs text-gray-600 truncate">
              {doDetail.estimated_completion ? `ETC: ${doDetail.estimated_completion}` : "No ETC"}
            </p>
          </div>
        </div>

        {/* Row 2: Progress Bar */}
        <div className="mb-2">
          <Progress value={doDetail.progress} className="h-1.5 w-full" />
        </div>

        {/* Row 3: Loaders Info */}
        {(doDetail.assigned_loaders > 0 || doDetail.active_loaders > 0) && (
          <div className="bg-gray-50 rounded p-2">
            <p className="text-xs text-gray-500 mb-1">
              Loaders ({doDetail.active_loaders} active / {doDetail.assigned_loaders} total)
            </p>
            <div className="text-xs text-gray-600">Supervisor: {doDetail.supervisor_name || "Not assigned"}</div>
          </div>
        )}
      </CardContent>
    </Card>
  )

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
                  {Math.round(bayStats.total_tonnage_completed * 100) / 100}T/
                  {Math.round(bayStats.total_tonnage_planned * 100) / 100}T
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

    switch (activeTab) {
      case "all":
        return <div className="p-3">{allTasks.map(renderTaskCard)}</div>
      case "pending":
        return (
          <div className="p-3">
            {pendingTasks.length === 0 ? (
              <div className="text-center py-8">
                <AlertCircle className="h-8 w-8 text-amber-600 mx-auto mb-2" />
                <p className="text-sm text-gray-600">No pending tasks</p>
              </div>
            ) : (
              pendingTasks.map(renderTaskCard)
            )}
          </div>
        )
      case "active":
        return (
          <div className="p-3">
            {activeTasks.length === 0 ? (
              <div className="text-center py-8">
                <PlayCircle className="h-8 w-8 text-blue-600 mx-auto mb-2" />
                <p className="text-sm text-gray-600">No active tasks</p>
              </div>
            ) : (
              activeTasks.map(renderTaskCard)
            )}
          </div>
        )
      case "completed":
        return (
          <div className="p-3">
            {completedTasks.length === 0 ? (
              <div className="text-center py-8">
                <CheckCircle className="h-8 w-8 text-green-600 mx-auto mb-2" />
                <p className="text-sm text-gray-600">No completed tasks</p>
              </div>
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
              <h1 className="text-sm sm:text-lg font-bold text-gray-900">Bay {bayNumber}</h1>
            </div>
          </div>
          <Badge variant="secondary" className="bg-blue-100 text-blue-800 text-xs flex-shrink-0 ml-2">
            <span className="hidden sm:inline">
              {bayDODetails.length} Task{bayDODetails.length !== 1 ? "s" : ""} (
              {format(new Date(selectedDate), "MMM dd, yyyy")})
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
              className={`flex-1 px-1 sm:px-2 py-1 text-xs font-medium rounded transition-all text-center ${
                activeTab === tab.key
                  ? "bg-blue-100 text-blue-700 shadow-sm"
                  : "text-gray-600 hover:text-gray-900 hover:bg-gray-50"
              }`}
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
      <div className="pb-20">{renderTabContent()}</div>

      {/* Mobile Bottom Navigation */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-lg border-t border-gray-200/50 px-2 py-3 shadow-2xl z-50">
        <div className="flex justify-around items-center max-w-full mx-auto overflow-x-auto scrollbar-hide">
          <button
            onClick={() => {
              const currentDate = selectedDate || new Date().toISOString().split("T")[0]
              router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=do`)
            }}
            className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          >
            <Package className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">DO</span>
          </button>

          <button
            onClick={() => {
              const currentDate = selectedDate || new Date().toISOString().split("T")[0]
              router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=supervisor`)
            }}
            className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          >
            <UserPlus className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">Supervisor</span>
          </button>

          <button
            onClick={() => {
              const currentDate = selectedDate || new Date().toISOString().split("T")[0]
              router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=bay`)
            }}
            className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative bg-gradient-to-t from-blue-500 to-blue-600 text-white shadow-lg scale-105"
          >
            <Package className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">Bay</span>
          </button>

          <button
            onClick={() => {
              const currentDate = selectedDate || new Date().toISOString().split("T")[0]
              router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=loader`)
            }}
            className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          >
            <UserX className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">Loader</span>
          </button>

          <button
            onClick={() => {
              const currentDate = selectedDate || new Date().toISOString().split("T")[0]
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

export default function BayDetailsPage() {
  return <BayDetailsContent />
}
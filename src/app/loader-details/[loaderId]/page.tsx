"use client"

import React, { useState, useEffect } from "react"
import { useParams, useSearchParams, useRouter } from "next/navigation"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
// import { Progress } from "@/components/ui/progress"
import { Button } from "@/components/ui/button"
import { 
  ArrowLeft, 
  User, 
  Truck, 
  // Clock, 
  MapPin,
  TrendingUp, 
  Activity, 
  Package,
  BarChart3,
  CheckCircle,
  // PlayCircle,
  AlertCircle,
  // Users,
  // MapPin,
  // Calendar
  UserPlus,
  UserX,
  FileText,
} from "lucide-react"
import { fetchLoaderDetails } from "@/utils/loader-data-fetcher"
import type { LoaderDetailedInfo, LoaderContribution, LoaderTaskHistory } from "@/types/loader-types"
import { format } from "date-fns"

function LoaderDetailsContent() {
  const params = useParams()
  const router = useRouter()
  const searchParams = useSearchParams()
  const loaderId = params.loaderId as string
  const [activeTab, setActiveTab] = useState("all")
  const [loaderDetails, setLoaderDetails] = useState<LoaderDetailedInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [selectedDate] = useState<string>(() => {
    const urlDate = searchParams.get("date")
    if (urlDate) return urlDate
    return new Date().toISOString().split('T')[0]
  })

  useEffect(() => {
    if (!loaderId) return

    const fetchLoaderData = async () => {
      setLoading(true)
      try {
        console.log("🔍 Fetching loader details for:", loaderId, "Date:", selectedDate)

        const details = await fetchLoaderDetails(loaderId, selectedDate)

        console.log("✅ Loader details loaded:", details)
        setLoaderDetails(details)
      } catch (error) {
        console.error("❌ Error fetching loader details:", error)
      } finally {
        setLoading(false)
      }
    }

    fetchLoaderData()
  }, [loaderId, selectedDate])

  const getStatusColor = (status: string) => {
    const statusColors = {
      'available': 'text-green-600 bg-green-50',
      'busy': 'text-blue-600 bg-blue-50',
      'on_break': 'text-amber-600 bg-amber-50',
      'offline': 'text-gray-600 bg-gray-50'
    }
    return statusColors[status as keyof typeof statusColors] || 'text-gray-600 bg-gray-50'
  }

  const getTaskStatusColor = (status: string) => {
    switch (status) {
      case 'in_progress':
        return 'text-blue-600 bg-blue-50'
      case 'completed':
        return 'text-green-600 bg-green-50'
      case 'pending':
        return 'text-amber-600 bg-amber-50'
      case 'cancelled':
        return 'text-red-600 bg-red-50'
      default:
        return 'text-gray-600 bg-gray-50'
    }
  }

  // const formatDate = (dateString: string | null) => {
  //   if (!dateString) return "N/A"
  //   return new Date(dateString).toLocaleDateString("en-US", {
  //     month: "short",
  //     day: "numeric",
  //     year: "numeric",
  //   })
  // }

  const formatDateTime = (dateString: string | null) => {
    if (!dateString) return "N/A"
    return new Date(dateString).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
  }

  const renderContributionCard = (contribution: LoaderContribution, index: number) => (
    <Card
      key={index}
      className="bg-white border border-gray-200 rounded-lg p-3 hover:shadow-md transition-shadow mb-2"
    >
      <CardContent className="p-0">
        <div className="grid grid-cols-4 gap-2 mb-2">
          <div>
            <p className="text-sm font-medium text-gray-900">{contribution.product}</p>
            <p className="text-xs text-gray-600">{contribution.date}</p>
          </div>
          <div>
            <p className="text-sm font-medium text-blue-700">{contribution.shift}</p>
            <p className="text-xs text-gray-600">Task #{contribution.task_id}</p>
          </div>
          <div>
            <p className="text-sm font-medium text-green-700">{contribution.quantity} units</p>
            <p className="text-xs text-gray-600">{contribution.weight.toFixed(1)} kg</p>
          </div>
          <div>
            {contribution.bay && (
              <>
                <p className="text-sm font-medium text-purple-700">Bay {contribution.bay}</p>
                <p className="text-xs text-gray-600">{contribution.supervisor || "No supervisor"}</p>
              </>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )

  const renderTaskCard = (task: LoaderTaskHistory) => (
    <Card
      key={task.task_id}
      className="bg-white border border-gray-200 rounded-lg p-3 hover:shadow-md transition-shadow mb-2"
    >
      <CardContent className="p-0">
        <div className="grid grid-cols-4 gap-2 mb-2">
          <div>
            <p className="text-sm font-medium text-gray-900">{task.do_number || "No DO"}</p>
            <p className="text-xs text-gray-600">{task.vehicle_no || "No vehicle"}</p>
          </div>
          <div>
            <p className="text-sm font-medium text-blue-700">Bay {task.bay_number || "N/A"}</p>
            <p className="text-xs text-gray-600">{task.client_name || "No client"}</p>
          </div>
          <div>
            <Badge className={`${getTaskStatusColor(task.status)} border-0 text-xs px-1.5 py-0.5 mb-1`}>
              {task.status.toUpperCase().replace('_', ' ')}
            </Badge>
            <p className="text-xs text-gray-600">
              {task.duration_hours ? `${task.duration_hours}h` : "N/A"}
            </p>
          </div>
          <div>
            <p className="text-sm font-medium text-green-700">
              {task.total_weight.toFixed(1)}kg
            </p>
            <p className="text-xs text-gray-600">
              {formatDateTime(task.assigned_at)}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  )

  const renderStatsTab = () => {
    if (!loaderDetails) return null

    const { stats } = loaderDetails

    return (
      <div className="p-3">
        <div className="grid grid-cols-2 gap-3 mb-4">
          <Card className="p-3">
            <div className="flex items-center space-x-2">
              <BarChart3 className="h-5 w-5 text-blue-600" />
              <div>
                <p className="text-xs text-gray-500">Total Contributions</p>
                <p className="text-lg font-bold text-gray-900">{stats.total_contributions}</p>
              </div>
            </div>
          </Card>
          <Card className="p-3">
            <div className="flex items-center space-x-2">
              <Package className="h-5 w-5 text-green-600" />
              <div>
                <p className="text-xs text-gray-500">Total Weight</p>
                <p className="text-lg font-bold text-green-700">
                  {stats.total_weight.toFixed(1)} kg
                </p>
              </div>
            </div>
          </Card>
          <Card className="p-3">
            <div className="flex items-center space-x-2">
              <TrendingUp className="h-5 w-5 text-emerald-600" />
              <div>
                <p className="text-xs text-gray-500">Performance</p>
                <p className="text-lg font-bold text-emerald-700">{stats.performance_score}%</p>
              </div>
            </div>
          </Card>
          <Card className="p-3">
            <div className="flex items-center space-x-2">
              <Activity className="h-5 w-5 text-amber-600" />
              <div>
                <p className="text-xs text-gray-500">Days Worked</p>
                <p className="text-lg font-bold text-amber-700">{stats.days_worked}</p>
              </div>
            </div>
          </Card>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="bg-blue-50 p-3 rounded-lg">
            <p className="text-xs text-blue-600 mb-1">Total Tasks</p>
            <p className="text-xl font-bold text-blue-700">{stats.total_tasks}</p>
          </div>
          <div className="bg-green-50 p-3 rounded-lg">
            <p className="text-xs text-green-600 mb-1">Avg/Day</p>
            <p className="text-xl font-bold text-green-700">{stats.avg_contribution.toFixed(1)}</p>
          </div>
          <div className="bg-purple-50 p-3 rounded-lg">
            <p className="text-xs text-purple-600 mb-1">Rating</p>
            <p className="text-lg font-bold text-purple-700 capitalize">{stats.efficiency_rating.replace('_', ' ')}</p>
          </div>
        </div>
      </div>
    )
  }

  const renderTabContent = () => {
    if (!loaderDetails) return null

    const { recent_contributions, task_history } = loaderDetails

    switch (activeTab) {
      case "all":
        return <div className="p-3">{recent_contributions.map(renderContributionCard)}</div>
      case "today":
        const todayContributions = recent_contributions.filter(contrib => 
          contrib.date === selectedDate
        )
        return (
          <div className="p-3">
            {todayContributions.length === 0 ? (
              <div className="text-center py-8">
                <AlertCircle className="h-8 w-8 text-amber-600 mx-auto mb-2" />
                <p className="text-sm text-gray-600">No contributions today</p>
              </div>
            ) : (
              todayContributions.map(renderContributionCard)
            )}
          </div>
        )
      case "tasks":
        return (
          <div className="p-3">
            {task_history.length === 0 ? (
              <div className="text-center py-8">
                <CheckCircle className="h-8 w-8 text-green-600 mx-auto mb-2" />
                <p className="text-sm text-gray-600">No task history</p>
              </div>
            ) : (
              task_history.map(renderTaskCard)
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
          <p className="text-gray-500">Loading loader details...</p>
        </div>
      </div>
    )
  }

  if (!loaderDetails) {
    return (
      <div className="text-center py-16">
        <AlertCircle className="h-12 w-12 text-red-600 mx-auto mb-4" />
        <h3 className="text-lg font-semibold text-gray-800 mb-2">Loader Not Found</h3>
        <p className="text-gray-500 text-sm mb-4">Could not load loader details</p>
        <Button
          onClick={() => router.back()}
          variant="outline"
        >
          <ArrowLeft className="h-4 w-4 mr-2" />
          Go Back
        </Button>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Responsive Header */}
      <div className="bg-white border-b border-gray-200 px-4 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <Button
              onClick={() => router.back()}
              variant="ghost"
              size="sm"
              className="p-2"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="flex items-center space-x-2">
              <User className="h-5 w-5 text-blue-600" />
              <h1 className="text-lg font-bold text-gray-900">{loaderDetails.loader_name}</h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge className={getStatusColor(loaderDetails.current_status)}>
              {loaderDetails.current_status.toUpperCase().replace('_', ' ')}
            </Badge>
            <Badge variant="secondary" className="bg-blue-100 text-blue-800">
              {loaderDetails.recent_contributions.length} Contributions ({format(new Date(selectedDate), "MMM dd, yyyy")})
            </Badge>
          </div>
        </div>
      </div>

      {/* Current Task Info */}
      {loaderDetails.current_task && (
        <div className="bg-blue-50 border-b border-blue-200 px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <Truck className="h-4 w-4 text-blue-600" />
              <div className="text-sm">
                <span className="font-medium text-blue-900">
                  Currently loading: {loaderDetails.current_task.vehicle_no}
                </span>
                <span className="text-blue-700 ml-2">
                  ({loaderDetails.current_task.do_number}) • Bay {loaderDetails.current_task.bay_number}
                </span>
              </div>
            </div>
            <div className="text-xs text-blue-600">
              Client: {loaderDetails.current_task.client_name || "N/A"}
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="bg-white border-b border-gray-200 px-4">
        <div className="flex space-x-1 py-2">
          {[
            { key: "all", label: "All", count: loaderDetails.recent_contributions.length },
            { key: "today", label: "Today", count: loaderDetails.recent_contributions.filter(c => c.date === selectedDate).length },
            { key: "tasks", label: "Tasks", count: loaderDetails.task_history.length },
            { key: "stats", label: "Stats", count: null },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
                activeTab === tab.key
                  ? "bg-blue-100 text-blue-700 shadow-sm"
                  : "text-gray-600 hover:text-gray-900 hover:bg-gray-50"
              }`}
            >
              {tab.label}
              {tab.count !== null && <span className="ml-1 text-xs">({tab.count})</span>}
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
            className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          >
            <MapPin className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">Bay</span>
          </button>

          <button
            onClick={() => {
              const currentDate = selectedDate || new Date().toISOString().split("T")[0]
              router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=loader`)
            }}
            className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative bg-gradient-to-t from-blue-500 to-blue-600 text-white shadow-lg scale-105"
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

export default function LoaderDetailsPage() {
  return <LoaderDetailsContent />
}
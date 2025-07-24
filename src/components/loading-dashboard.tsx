"use client"

import DashboardHeader from "@/components/dashboard-header"
import LoadingTable from "@/components/loading-table"
import Sidebar from "@/components/sidebar"
import { useUser } from "@/lib/user-context"
import Link from "next/link"
import {
  CalendarIcon,
  CheckCircle,
  Clock,
  Package,
  Plus,
  BarChart3,
  AlertCircle,
  Users,
  FileText,
  PlayCircle,
  Search,
} from "lucide-react"
import { useState, useEffect } from "react"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { format } from "date-fns"
import { cn } from "@/lib/utils"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Calendar as CalendarComponent } from "@/components/ui/calendar"

type Notification = {
  id: string
  title: string
  createdAt: string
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
  inProgressLoading: number
  completedLoading: number
  pendingLoading: number
}

// Add proper types for loading task data
type LoadingTaskSubmission = {
  id: string
}

type LoadingTaskAssignment = {
  status: "active" | "inactive"
}

type LoadingTaskData = {
  id: number
  is_active: boolean
  loading_task_submissions: LoadingTaskSubmission[]
  loading_task_assignments: LoadingTaskAssignment[]
}

// Helper function to safely extract client name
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

export default function LoadingDashboard() {
  const { user, isWareHouseIncharge } = useUser()
  const [activeTab, setActiveTab] = useState("all")
  const [assignedSubFilter, setAssignedSubFilter] = useState<"all" | "not-picked" | "progress" | "completed">("all")
  const [searchQuery, setSearchQuery] = useState("")
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [dashboardStats, setDashboardStats] = useState<DashboardStats>({
    totalDOs: 0,
    assignedDOs: 0,
    unassignedDOs: 0,
    inProgressLoading: 0,
    completedLoading: 0,
    pendingLoading: 0,
  })

  const supabase = createClientComponentClient()
  const [date, setDate] = useState<Date>(new Date())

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
          *,
          do_master (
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
        .order("created_at", { ascending: false })

      if (notifError) {
        console.error("Error fetching notifications:", notifError.message)
      } else {
        setNotifications(notifications || [])
      }
    }

    fetchNotifications()
  }, [user?.id, supabase])

  useEffect(() => {
    const fetchDashboardStats = async () => {
      if (!isWareHouseIncharge) return

      try {
        // Fetch DO statistics
        const { data: doData, error: doError } = await supabase.from("do_master").select("id, is_assigned")

        if (doError) {
          console.error("Error fetching DO stats:", doError)
          return
        }

        // Fetch loading task statistics with related data
        const { data: loadingData, error: loadingError } = await supabase.from("loading_tasks").select(`
          id,
          is_active,
          loading_task_submissions (id),
          loading_task_assignments (status)
        `)

        if (loadingError) {
          console.error("Error fetching loading stats:", loadingError)
          return
        }

        const totalDOs = doData?.length || 0
        const assignedDOs = doData?.filter((item) => item.is_assigned).length || 0
        const unassignedDOs = totalDOs - assignedDOs

        // Calculate loading task stats based on your schema
        let inProgressLoading = 0
        let completedLoading = 0
        let pendingLoading = 0

        // Cast to proper type
        const typedLoadingData = loadingData as LoadingTaskData[]

        typedLoadingData?.forEach((task: LoadingTaskData) => {
          // Check if task has submissions (completed)
          if (task.loading_task_submissions && task.loading_task_submissions.length > 0) {
            completedLoading++
          }
          // Check if task has active assignments (in-progress)
          else if (
            task.loading_task_assignments &&
            task.loading_task_assignments.some((assignment: LoadingTaskAssignment) => assignment.status === "active")
          ) {
            inProgressLoading++
          }
          // Otherwise it's pending
          else if (task.is_active) {
            pendingLoading++
          }
        })

        setDashboardStats({
          totalDOs,
          assignedDOs,
          unassignedDOs,
          inProgressLoading,
          completedLoading,
          pendingLoading,
        })
      } catch (error) {
        console.error("Error fetching dashboard stats:", error)
      }
    }

    fetchDashboardStats()
  }, [isWareHouseIncharge, supabase])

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
                          <h3 className="font-bold text-gray-900 text-base">{note.title}</h3>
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
                                ? new Date(note.do_master.do_date).toLocaleDateString("en-US", {
                                    month: "short",
                                    day: "numeric",
                                    year: "numeric",
                                  })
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

  const renderTabContent = () => {
    if (isWareHouseIncharge) {
      switch (activeTab) {
        case "all":
          return <LoadingTable filterStatus="all" searchQuery={searchQuery} />
        case "unassigned":
          return <LoadingTable filterStatus="unassigned" searchQuery={searchQuery} />
        case "assigned":
          return (
            <LoadingTable filterStatus="assigned" searchQuery={searchQuery} assignedSubFilter={assignedSubFilter} />
          )
        case "stats":
          return renderStatsContent()
        default:
          return <LoadingTable filterStatus="all" searchQuery={searchQuery} />
      }
    } else {
      switch (activeTab) {
        case "all":
          return <LoadingTable filterStatus="all" searchQuery={searchQuery} />
        case "pending":
          return renderPendingContent()
        case "progress":
          return <LoadingTable filterStatus="in-progress" searchQuery={searchQuery} />
        case "completed":
          return <LoadingTable filterStatus="completed" searchQuery={searchQuery} />
        default:
          return <LoadingTable filterStatus="all" searchQuery={searchQuery} />
      }
    }
  }

  const renderStatsContent = () => (
    <div className="p-4 space-y-6 bg-gradient-to-b from-gray-50/30 to-white min-h-screen">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-lg font-bold text-gray-800">Dashboard Statistics</h2>
        <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100">Overview</Badge>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="bg-white border-0 shadow-lg hover:shadow-xl transition-all duration-300 rounded-2xl overflow-hidden">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600 mb-1">Total DOs</p>
                <p className="text-3xl font-bold text-gray-900">{dashboardStats.totalDOs}</p>
              </div>
              <div className="w-12 h-12 bg-gradient-to-br from-slate-500 to-gray-600 rounded-xl flex items-center justify-center shadow-lg">
                <FileText className="h-6 w-6 text-white" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border-0 shadow-lg hover:shadow-xl transition-all duration-300 rounded-2xl overflow-hidden">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600 mb-1">Assigned DOs</p>
                <p className="text-3xl font-bold text-gray-900">{dashboardStats.assignedDOs}</p>
              </div>
              <div className="w-12 h-12 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-xl flex items-center justify-center shadow-lg">
                <Users className="h-6 w-6 text-white" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border-0 shadow-lg hover:shadow-xl transition-all duration-300 rounded-2xl overflow-hidden">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600 mb-1">Unassigned DOs</p>
                <p className="text-3xl font-bold text-gray-900">{dashboardStats.unassignedDOs}</p>
              </div>
              <div className="w-12 h-12 bg-gradient-to-br from-amber-500 to-orange-600 rounded-xl flex items-center justify-center shadow-lg">
                <AlertCircle className="h-6 w-6 text-white" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border-0 shadow-lg hover:shadow-xl transition-all duration-300 rounded-2xl overflow-hidden">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600 mb-1">In Progress</p>
                <p className="text-3xl font-bold text-gray-900">{dashboardStats.inProgressLoading}</p>
              </div>
              <div className="w-12 h-12 bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl flex items-center justify-center shadow-lg">
                <PlayCircle className="h-6 w-6 text-white" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border-0 shadow-lg hover:shadow-xl transition-all duration-300 rounded-2xl overflow-hidden">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600 mb-1">Completed</p>
                <p className="text-3xl font-bold text-gray-900">{dashboardStats.completedLoading}</p>
              </div>
              <div className="w-12 h-12 bg-gradient-to-br from-emerald-500 to-green-600 rounded-xl flex items-center justify-center shadow-lg">
                <CheckCircle className="h-6 w-6 text-white" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border-0 shadow-lg hover:shadow-xl transition-all duration-300 rounded-2xl overflow-hidden">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600 mb-1">Pending Loading</p>
                <p className="text-3xl font-bold text-gray-900">{dashboardStats.pendingLoading}</p>
              </div>
              <div className="w-12 h-12 bg-gradient-to-br from-yellow-500 to-amber-600 rounded-xl flex items-center justify-center shadow-lg">
                <Clock className="h-6 w-6 text-white" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )

  const renderStatsCards = () => {
    if (!isWareHouseIncharge) return null

    const statsData = [
      {
        title: "Total DOs",
        value: dashboardStats.totalDOs,
        icon: FileText,
        color: "from-slate-500 to-gray-600",
        bgColor: "from-slate-50 to-gray-100",
      },
      {
        title: "Assigned DOs",
        value: dashboardStats.assignedDOs,
        icon: Users,
        color: "from-blue-500 to-indigo-600",
        bgColor: "from-blue-50 to-indigo-100",
      },
      {
        title: "Unassigned DOs",
        value: dashboardStats.unassignedDOs,
        icon: AlertCircle,
        color: "from-amber-500 to-orange-600",
        bgColor: "from-amber-50 to-orange-100",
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
      {
        title: "Pending Loading",
        value: dashboardStats.pendingLoading,
        icon: Clock,
        color: "from-yellow-500 to-amber-600",
        bgColor: "from-yellow-50 to-amber-100",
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

  const renderMobileBottomNav = () => {
    if (isWareHouseIncharge) {
      return (
        <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-lg border-t border-gray-200/50 px-2 py-3 shadow-2xl">
          <div className="flex justify-around items-center max-w-full mx-auto overflow-x-auto">
            <button
              onClick={() => setActiveTab("all")}
              className={`flex flex-col items-center py-3 px-3 rounded-2xl transition-all duration-300 min-w-0 relative ${
                activeTab === "all"
                  ? "bg-gradient-to-t from-slate-500 to-gray-600 text-white shadow-lg scale-105"
                  : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
              }`}
            >
              <BarChart3 className="h-4 w-4 mb-1" />
              <span className="text-xs font-medium">All</span>
              {dashboardStats.totalDOs > 0 && (
                <div className="absolute -top-1 -right-1 w-5 h-5 bg-gradient-to-r from-red-500 to-pink-600 rounded-full flex items-center justify-center shadow-lg">
                  <span className="text-[10px] font-bold text-white">
                    {dashboardStats.totalDOs > 99 ? "99+" : dashboardStats.totalDOs}
                  </span>
                </div>
              )}
            </button>

            <button
              onClick={() => setActiveTab("unassigned")}
              className={`flex flex-col items-center py-3 px-3 rounded-2xl transition-all duration-300 min-w-0 relative ${
                activeTab === "unassigned"
                  ? "bg-gradient-to-t from-amber-500 to-orange-600 text-white shadow-lg scale-105"
                  : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
              }`}
            >
              <Clock className="h-4 w-4 mb-1" />
              <span className="text-xs font-medium">Unassigned</span>
              {dashboardStats.unassignedDOs > 0 && (
                <div className="absolute -top-1 -right-1 w-5 h-5 bg-gradient-to-r from-red-500 to-pink-600 rounded-full flex items-center justify-center shadow-lg">
                  <span className="text-[10px] font-bold text-white">
                    {dashboardStats.unassignedDOs > 99 ? "99+" : dashboardStats.unassignedDOs}
                  </span>
                </div>
              )}
            </button>

            <button
              onClick={() => setActiveTab("assigned")}
              className={`flex flex-col items-center py-3 px-3 rounded-2xl transition-all duration-300 min-w-0 relative ${
                activeTab === "assigned"
                  ? "bg-gradient-to-t from-blue-500 to-indigo-600 text-white shadow-lg scale-105"
                  : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
              }`}
            >
              <Users className="h-4 w-4 mb-1" />
              <span className="text-xs font-medium">Assigned</span>
              {dashboardStats.assignedDOs > 0 && (
                <div className="absolute -top-1 -right-1 w-5 h-5 bg-gradient-to-r from-green-500 to-emerald-600 rounded-full flex items-center justify-center shadow-lg">
                  <span className="text-[10px] font-bold text-white">
                    {dashboardStats.assignedDOs > 99 ? "99+" : dashboardStats.assignedDOs}
                  </span>
                </div>
              )}
            </button>

            <button
              onClick={() => setActiveTab("stats")}
              className={`flex flex-col items-center py-3 px-3 rounded-2xl transition-all duration-300 min-w-0 relative ${
                activeTab === "stats"
                  ? "bg-gradient-to-t from-purple-500 to-indigo-600 text-white shadow-lg scale-105"
                  : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
              }`}
            >
              <BarChart3 className="h-4 w-4 mb-1" />
              <span className="text-xs font-medium">Stats</span>
            </button>
          </div>
        </div>
      )
    } else {
      return (
        <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-lg border-t border-gray-200/50 px-2 py-2 shadow-2xl">
          <div className="flex justify-around items-center max-w-md mx-auto">
            <button
              onClick={() => setActiveTab("all")}
              className={`flex flex-col items-center py-3 px-4 rounded-2xl transition-all duration-300 ${
                activeTab === "all"
                  ? "bg-gradient-to-t from-blue-500 to-blue-600 text-white shadow-lg scale-105"
                  : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
              }`}
            >
              <BarChart3 className="h-5 w-5 mb-1" />
              <span className="text-xs font-medium">All</span>
            </button>

            <button
              onClick={() => setActiveTab("pending")}
              className={`flex flex-col items-center py-3 px-4 rounded-2xl transition-all duration-300 relative ${
                activeTab === "pending"
                  ? "bg-gradient-to-t from-amber-400 to-yellow-500 text-white shadow-lg scale-105"
                  : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
              }`}
            >
              <div className="relative">
                <Clock className="h-5 w-5 mb-1" />
                {notifications.length > 0 && (
                  <div className="absolute -top-2 -right-2 w-5 h-5 bg-gradient-to-r from-red-500 to-pink-600 rounded-full flex items-center justify-center shadow-lg">
                    <span className="text-[10px] font-bold text-white">
                      {notifications.length > 9 ? "9+" : notifications.length}
                    </span>
                  </div>
                )}
              </div>
              <span className="text-xs font-medium">Pending</span>
            </button>

            <button
              onClick={() => setActiveTab("progress")}
              className={`flex flex-col items-center py-3 px-4 rounded-2xl transition-all duration-300 ${
                activeTab === "progress"
                  ? "bg-gradient-to-t from-orange-400 to-amber-500 text-white shadow-lg scale-105"
                  : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
              }`}
            >
              <Package className="h-5 w-5 mb-1" />
              <span className="text-xs font-medium">Progress</span>
            </button>

            <button
              onClick={() => setActiveTab("completed")}
              className={`flex flex-col items-center py-3 px-4 rounded-2xl transition-all duration-300 ${
                activeTab === "completed"
                  ? "bg-gradient-to-t from-green-500 to-emerald-600 text-white shadow-lg scale-105"
                  : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
              }`}
            >
              <CheckCircle className="h-5 w-5 mb-1" />
              <span className="text-xs font-medium">Completed</span>
            </button>
          </div>
        </div>
      )
    }
  }

  return (
    <div className="flex min-h-screen bg-gradient-to-br from-gray-50 to-blue-50/30">
      <Sidebar />
      <main className="flex-1 min-w-0">
        <div className="relative h-full">
          <div className="h-full overflow-auto pb-20 md:pb-0">
            <div className="max-w-full mx-auto">
              <div className="bg-white border-b border-gray-200 shadow-sm">
                <DashboardHeader
                  title={isWareHouseIncharge ? "Warehouse Dashboard" : "Loading Dashboard"}
                  notificationCount={notifications.length}
                />
              </div>

              {/* Desktop View */}
              <div className="hidden md:block p-6">
                <div className="bg-white border border-gray-200 rounded-2xl shadow-lg overflow-hidden">
                  <div className="bg-gradient-to-r from-blue-600 to-indigo-700 p-6 text-white">
                    <h2 className="text-2xl font-bold mb-2">
                      {isWareHouseIncharge ? "Warehouse Overview" : "Dashboard Overview"}
                    </h2>
                    <p className="text-blue-100">
                      {isWareHouseIncharge
                        ? "Manage delivery orders and loading operations"
                        : "Manage your loading operations efficiently"}
                    </p>
                  </div>

                  <div className="p-6">
                    <div className="space-y-6">
                      {renderStatsCards()}

                      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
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

                          {/* Assigned Sub-filters for Warehouse Incharge */}
                          {isWareHouseIncharge && activeTab === "assigned" && (
                            <div className="flex items-center gap-2 bg-gray-100 p-1 rounded-xl">
                              <button
                                onClick={() => setAssignedSubFilter("all")}
                                className={`px-3 py-1 text-xs font-medium rounded-lg transition-all ${
                                  assignedSubFilter === "all"
                                    ? "bg-white text-gray-900 shadow-sm"
                                    : "text-gray-600 hover:text-gray-900"
                                }`}
                              >
                                All
                              </button>
                              <button
                                onClick={() => setAssignedSubFilter("not-picked")}
                                className={`px-3 py-1 text-xs font-medium rounded-lg transition-all ${
                                  assignedSubFilter === "not-picked"
                                    ? "bg-red-100 text-red-700 shadow-sm"
                                    : "text-gray-600 hover:text-gray-900"
                                }`}
                              >
                                Not Picked
                              </button>
                              <button
                                onClick={() => setAssignedSubFilter("progress")}
                                className={`px-3 py-1 text-xs font-medium rounded-lg transition-all ${
                                  assignedSubFilter === "progress"
                                    ? "bg-blue-100 text-blue-700 shadow-sm"
                                    : "text-gray-600 hover:text-gray-900"
                                }`}
                              >
                                Progress
                              </button>
                              <button
                                onClick={() => setAssignedSubFilter("completed")}
                                className={`px-3 py-1 text-xs font-medium rounded-lg transition-all ${
                                  assignedSubFilter === "completed"
                                    ? "bg-green-100 text-green-700 shadow-sm"
                                    : "text-gray-600 hover:text-gray-900"
                                }`}
                              >
                                Completed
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
                                onSelect={(newDate) => newDate && setDate(newDate)}
                                initialFocus
                              />
                            </PopoverContent>
                          </Popover>
                        </div>
                      </div>

                      <LoadingTable
                        filterStatus={activeTab as any}
                        searchQuery={searchQuery}
                        assignedSubFilter={assignedSubFilter}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Mobile View */}
              <div className="md:hidden bg-gradient-to-b from-white to-gray-50/50 min-h-screen">
                {/* Search Bar for Mobile */}
                <div className="p-4 bg-white border-b border-gray-200">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                    <Input
                      placeholder="Search by vehicle or supervisor..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-10 rounded-xl border-2 border-gray-200 bg-white"
                    />
                  </div>

                  {/* Mobile Assigned Sub-filters */}
                  {isWareHouseIncharge && activeTab === "assigned" && (
                    <div className="flex items-center gap-2 mt-3 bg-gray-100 p-1 rounded-xl">
                      <button
                        onClick={() => setAssignedSubFilter("all")}
                        className={`px-3 py-1 text-xs font-medium rounded-lg transition-all flex-1 ${
                          assignedSubFilter === "all" ? "bg-white text-gray-900 shadow-sm" : "text-gray-600"
                        }`}
                      >
                        All
                      </button>
                      <button
                        onClick={() => setAssignedSubFilter("not-picked")}
                        className={`px-3 py-1 text-xs font-medium rounded-lg transition-all flex-1 ${
                          assignedSubFilter === "not-picked" ? "bg-red-100 text-red-700 shadow-sm" : "text-gray-600"
                        }`}
                      >
                        Not Picked
                      </button>
                      <button
                        onClick={() => setAssignedSubFilter("progress")}
                        className={`px-3 py-1 text-xs font-medium rounded-lg transition-all flex-1 ${
                          assignedSubFilter === "progress" ? "bg-blue-100 text-blue-700 shadow-sm" : "text-gray-600"
                        }`}
                      >
                        Progress
                      </button>
                      <button
                        onClick={() => setAssignedSubFilter("completed")}
                        className={`px-3 py-1 text-xs font-medium rounded-lg transition-all flex-1 ${
                          assignedSubFilter === "completed" ? "bg-green-100 text-green-700 shadow-sm" : "text-gray-600"
                        }`}
                      >
                        Completed
                      </button>
                    </div>
                  )}
                </div>

                {renderTabContent()}
              </div>
            </div>
          </div>

          {/* Mobile Bottom Navigation */}
          {renderMobileBottomNav()}
        </div>
      </main>
    </div>
  )
}

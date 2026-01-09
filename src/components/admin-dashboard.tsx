"use client"

import type React from "react"
import { useState, useEffect, useCallback, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import DashboardHeader from "@/components/dashboard-header"
import LoadingTable from "@/components/loading-table"
import SupervisorTable from "@/components/supervisor-table"
import BayTable from "@/components/bay-table"
import CompactLoaderTable from "@/components/compact-loader-table"
import ComprehensiveStatsDashboard from "@/components/comprehensive-stats-dashboard"
import Sidebar from "@/components/sidebar"
import Link from "next/link"
import { Calendar, RotateCcw, Users, MapPin, FileText, AlertCircle, PlayCircle, CheckCircle, Package } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"

type DashboardStats = {
  totalDOs: number
  assignedDOs: number
  unassignedDOs: number
  newTasks: number
  inProgressLoading: number
  completedLoading: number
}

function AdminDashboardContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const supabase = createClientComponentClient()

  const [dateFilter, setDateFilter] = useState<string>("")
  const [isInitialized, setIsInitialized] = useState(false)
  const [activeTab, setActiveTab] = useState(() => searchParams.get("tab") || "dos")
  const [doFilter, setDoFilter] = useState<"all" | "unassigned" | "assigned" | "active" | "completed">(
    () => (searchParams.get("filter") as "all" | "unassigned" | "assigned" | "active" | "completed") || "all"
  )
  const [dashboardStats, setDashboardStats] = useState<DashboardStats>({
    totalDOs: 0,
    assignedDOs: 0,
    unassignedDOs: 0,
    newTasks: 0,
    inProgressLoading: 0,
    completedLoading: 0,
  })

  // Get today's date in YYYY-MM-DD format
  const getTodayDate = useCallback(() => {
    const today = new Date()
    const yyyy = today.getFullYear()
    const mm = String(today.getMonth() + 1).padStart(2, "0")
    const dd = String(today.getDate()).padStart(2, "0")
    return `${yyyy}-${mm}-${dd}`
  }, [])

  // Initialize date from URL params only once
  useEffect(() => {
    if (!isInitialized) {
      const dateFromParams = searchParams.get("date")
      if (dateFromParams) {
        setDateFilter(dateFromParams)
      } else {
        // Set today's date as default
        const today = getTodayDate()
        setDateFilter(today)
        const params = new URLSearchParams(searchParams.toString())
        params.set("date", today)
        router.replace(`?${params.toString()}`, { scroll: false })
      }
      setIsInitialized(true)
    }
  }, [searchParams, router, getTodayDate, isInitialized])

  // Stats will be calculated by LoadingTable component based on filtered data
  // No need for separate stats fetching - simplifies the code and prevents sync issues

  // Fetch dashboard stats
  useEffect(() => {
    const fetchDashboardStats = async () => {
      if (!isInitialized) return

      try {
        let query = supabase
          .from("do_master")
          .select(`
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

        // Only apply date filter if dateFilter is provided (like DO supervisor)
        if (dateFilter) {
          const startUTC = new Date(`${dateFilter}T00:00:00+05:30`).toISOString()
          const endUTC = new Date(`${dateFilter}T23:59:59.999+05:30`).toISOString()
          query = query.or(
            "and(do_date.gte." + startUTC + ",do_date.lte." + endUTC + "),and(do_date.is.null,created_at.gte." + startUTC + ",created_at.lte." + endUTC + ")"
          )
        }

        const { data: doData, error: doError } = await query

        if (doError) {
          console.error("Error fetching DO stats:", doError)
          return
        }

        const totalDOs = doData?.length || 0
        const assignedDOs = doData?.filter((item) => item.is_assigned).length || 0
        const unassignedDOs = totalDOs - assignedDOs

        let newTasks = 0
        let inProgressLoading = 0
        let completedLoading = 0

        doData?.forEach((doItem: any) => {
          if (doItem.is_assigned && doItem.loading_tasks && doItem.loading_tasks.length > 0) {
            const loadingTask = doItem.loading_tasks[0]

            if (loadingTask.loading_task_submissions && loadingTask.loading_task_submissions.length > 0) {
              completedLoading++
            } else if (
              loadingTask.loading_task_assignments &&
              loadingTask.loading_task_assignments.some((assignment: any) => assignment.status === "active")
            ) {
              inProgressLoading++
            } else {
              newTasks++
            }
          } else if (doItem.is_assigned && (!doItem.loading_tasks || doItem.loading_tasks.length === 0)) {
            newTasks++
          }
        })

        setDashboardStats({
          totalDOs,
          assignedDOs,
          unassignedDOs,
          newTasks,
          inProgressLoading,
          completedLoading,
        })
      } catch (error) {
        console.error("Error fetching dashboard stats:", error)
      }
    }

    fetchDashboardStats()
  }, [dateFilter, supabase, isInitialized])

  // Handle date changes
  const handleDateChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const newDate = event.target.value
      setDateFilter(newDate)

      const params = new URLSearchParams(searchParams.toString())
      if (newDate) {
        params.set("date", newDate)
      } else {
        params.delete("date")
      }
      router.push(`?${params.toString()}`, { scroll: false })
    },
    [router, searchParams],
  )

  // Show all data (remove date filter)
  const showAllData = useCallback(() => {
    setDateFilter("")
    const params = new URLSearchParams(searchParams.toString())
    params.delete("date")
    router.push(`?${params.toString()}`, { scroll: false })
  }, [router, searchParams])

  // Go to today's date
  const goToToday = useCallback(() => {
    const today = getTodayDate()
    setDateFilter(today)
    const params = new URLSearchParams(searchParams.toString())
    params.set("date", today)
    router.push(`?${params.toString()}`, { scroll: false })
  }, [router, searchParams, getTodayDate])

  // Format date for display (DD/MM/YYYY)
  const formatDateForDisplay = useCallback((dateString: string) => {
    if (!dateString) return ""
    const date = new Date(dateString)
    return date.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    })
  }, [])

  // Handle tab changes
  const handleTabChange = (newTab: string) => {
    setActiveTab(newTab)
    const params = new URLSearchParams(searchParams.toString())
    params.set("tab", newTab)
    router.replace(`?${params.toString()}`, { scroll: false })
  }

  // Handle DO filter changes
  const handleDoFilterChange = (newFilter: "all" | "unassigned" | "assigned" | "active" | "completed") => {
    setDoFilter(newFilter)
    const params = new URLSearchParams(searchParams.toString())
    params.set("filter", newFilter)
    router.replace(`?${params.toString()}`, { scroll: false })
  }

  if (!isInitialized) {
    return (
      <div className="flex min-h-screen bg-gray-50">
        <Sidebar />
        <main className="flex-1 min-w-0 flex items-center justify-center">
          <div className="text-gray-500">Loading...</div>
        </main>
      </div>
    )
  }

  // Simplified tab configuration
  const adminTabs = [
    { id: "dos", label: "Delivery Orders", icon: Package },
    { id: "supervisors", label: "Supervisors", icon: Users },
    { id: "bays", label: "Bays", icon: MapPin },
    { id: "loaders", label: "Loaders", icon: Users },
    { id: "statistics", label: "Statistics", icon: FileText },
  ]

  // Stats cards data
  const statsData = [
    {
      title: "Total DOs",
      value: dashboardStats.totalDOs,
      icon: FileText,
      color: "from-slate-500 to-gray-600",
      bgColor: "from-slate-50 to-gray-100",
    },
    {
      title: "Unassigned",
      value: dashboardStats.unassignedDOs,
      icon: AlertCircle,
      color: "from-amber-500 to-orange-600",
      bgColor: "from-amber-50 to-orange-100",
    },
    {
      title: "Assigned",
      value: dashboardStats.assignedDOs,
      icon: Users,
      color: "from-blue-500 to-indigo-600",
      bgColor: "from-blue-50 to-indigo-100",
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
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar />
      <main className="flex-1 min-w-0">
        <div className="w-full max-w-7xl mx-auto p-2 sm:p-4">
          <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
            <DashboardHeader title="Admin Dashboard" />
            <div className="p-4 sm:p-6">
              <div className="flex flex-col space-y-6">
                {/* Top Actions */}
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
                  <Link href="/create-do" className="w-full sm:w-auto">
                    <button className="w-full sm:w-auto bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 text-white px-6 py-3 rounded-lg font-semibold shadow-sm hover:shadow-md transition-all duration-200 text-sm sm:text-base">
                      + Create New DO
                    </button>
                  </Link>

                  {/* Date Filter */}
                  <div className="flex items-center gap-3 flex-wrap">
                    <div className="relative">
                      <input
                        type="date"
                        value={dateFilter}
                        onChange={handleDateChange}
                        className="border border-gray-300 rounded-lg px-3 py-2 w-40 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white shadow-sm"
                        style={{
                          colorScheme: "light",
                          direction: "ltr",
                        }}
                      />
                      <Calendar className="absolute right-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                    </div>

                    <div className="flex items-center gap-2">
                      {dateFilter ? (
                        <>
                          <span className="text-sm text-blue-600 font-medium bg-blue-50 px-3 py-1 rounded-full border border-blue-200">
                            📅 {formatDateForDisplay(dateFilter)}
                          </span>
                          <button
                            onClick={showAllData}
                            className="text-gray-600 hover:text-gray-800 text-sm font-medium px-3 py-2 rounded-lg hover:bg-gray-100 transition-colors flex items-center gap-1"
                            title="Show all data"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Show All</span>
                          </button>
                          {dateFilter !== getTodayDate() && (
                            <button
                              onClick={goToToday}
                              className="text-blue-600 hover:text-blue-800 text-sm font-medium px-3 py-2 rounded-lg hover:bg-blue-50 transition-colors"
                            >
                              Today
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          <span className="text-sm text-green-600 font-medium bg-green-50 px-3 py-1 rounded-full border border-green-200">
                            📊 All Data
                          </span>
                          <button
                            onClick={goToToday}
                            className="text-blue-600 hover:text-blue-800 text-sm font-medium px-3 py-2 rounded-lg hover:bg-blue-50 transition-colors"
                          >
                            Today
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Stats Cards */}
                {activeTab === "dos" && (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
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
                )}

                {/* Main Tabs */}
                <div className="border-b border-gray-200">
                  <div className="flex flex-wrap gap-2 sm:gap-0 -mb-px overflow-x-auto">
                    {adminTabs.map((tab) => {
                      const Icon = tab.icon
                      const isActive = activeTab === tab.id
                      return (
                        <button
                          key={tab.id}
                          onClick={() => handleTabChange(tab.id)}
                          className={`flex items-center gap-2 px-3 sm:px-6 py-3 text-sm sm:text-base font-medium transition-colors whitespace-nowrap ${isActive
                            ? "text-blue-600 border-b-2 border-blue-600"
                            : "text-gray-600 hover:text-gray-800 hover:border-b-2 hover:border-gray-300"
                            }`}
                        >
                          <Icon className="h-4 w-4" />
                          <span className="hidden sm:inline">{tab.label}</span>
                          <span className="sm:hidden text-xs">{tab.label.split(" ")[0]}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* DO Filter Buttons (only show for DOs tab) */}
                {activeTab === "dos" && (
                  <div className="flex flex-wrap gap-2">
                    {(["all", "unassigned", "assigned", "active", "completed"] as const).map((filter) => (
                      <button
                        key={filter}
                        onClick={() => handleDoFilterChange(filter)}
                        className={`px-4 py-2 rounded-lg font-medium text-sm transition-colors ${doFilter === filter
                          ? "bg-blue-600 text-white"
                          : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                          }`}
                      >
                        {filter === "all"
                          ? "All DOs"
                          : filter === "unassigned"
                            ? "Unassigned"
                            : filter === "assigned"
                              ? "Assigned"
                              : filter === "active"
                                ? "In Progress"
                                : "Completed"}
                        {filter === "unassigned" && dashboardStats.unassignedDOs > 0 && (
                          <Badge className="ml-2 bg-amber-100 text-amber-800 hover:bg-amber-100">
                            {dashboardStats.unassignedDOs}
                          </Badge>
                        )}
                      </button>
                    ))}
                  </div>
                )}

                {/* Content area */}
                <div className="w-full min-w-0">
                  {activeTab === "dos" && (
                    <div key="dos">
                      <LoadingTable
                        filterStatus={doFilter === "active" ? "in-progress" : doFilter}
                        dateFilter={dateFilter}
                        searchQuery=""
                        assignedSubFilter="all"
                      />
                    </div>
                  )}

                  {activeTab === "supervisors" && (
                    <div key="supervisors">
                      <SupervisorTable dateFilter={dateFilter} searchQuery="" />
                    </div>
                  )}

                  {activeTab === "bays" && (
                    <div key="bays">
                      <BayTable dateFilter={dateFilter} searchQuery="" />
                    </div>
                  )}

                  {activeTab === "loaders" && (
                    <div key="loaders">
                      <CompactLoaderTable dateFilter={dateFilter} searchQuery="" />
                    </div>
                  )}

                  {activeTab === "statistics" && (
                    <div key="statistics">
                      <ComprehensiveStatsDashboard selectedDate={dateFilter} />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

export default function AdminDashboard() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <AdminDashboardContent />
    </Suspense>
  )
}

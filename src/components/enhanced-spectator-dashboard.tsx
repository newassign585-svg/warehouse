"use client"

import React, { useState, useEffect, useCallback } from "react"
import { useRouter, useSearchParams } from "next/navigation"
// import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Calendar } from "@/components/ui/calendar"
import {
  Search,
  Calendar as CalendarIcon,
  Eye,
  Activity,
  Users,
  // MapPin,
  Package,
  // Truck,
  // Clock,
  // CheckCircle,
  AlertCircle,
  PlayCircle,
  BarChart3,
  Target,
  Weight,
  Award,
  // Filter,
  RefreshCw,
  // TrendingUp,
  Zap,
  PieChart,
  LineChart,
  Camera,
  // Coffee,
  UserCheck,
  Building2,
  // Factory,
  Boxes,
  // Timer,
  // TrendingDown,
  Gauge,
  // Layers,
  ArrowUp,
  ArrowDown,
  Minus
} from "lucide-react"
import { format } from "date-fns"
import { dateUtils, cn } from "@/lib/utils"

// Import comprehensive data fetcher and types
import { fetchSpectatorDashboardData } from "@/utils/spectator-data-fetcher"
import type { 
  SpectatorDashboardStats, 
  DetailedOperation, 
  SpectatorViewMode, 
  SpectatorFilterStatus
} from "@/types/spectator-types"
import { SimpleBarChart, SimplePieChart, SimpleLineChart, SimpleGauge } from "@/components/simple-charts"

export default function EnhancedSpectatorDashboard() {
  // Add custom scrollbar styles
  React.useEffect(() => {
    const style = document.createElement('style')
    style.textContent = `
      .scrollbar-hide {
        -ms-overflow-style: none;
        scrollbar-width: none;
      }
      .scrollbar-hide::-webkit-scrollbar {
        display: none;
      }
    `
    document.head.appendChild(style)
    return () => {
      document.head.removeChild(style)
    }
  }, [])
  const router = useRouter()
  const searchParams = useSearchParams()

  // State management
  const [viewMode, setViewMode] = useState<SpectatorViewMode>("overview")
  const [filterStatus, setFilterStatus] = useState<SpectatorFilterStatus>("all")
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const urlDate = searchParams.get("date")
    if (urlDate) return urlDate
    return dateUtils.getCurrentLocalDate()
  })
  const [date, setDate] = useState<Date>(new Date(selectedDate))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [autoRefresh, setAutoRefresh] = useState(false)

  // Data states
  const [dashboardStats, setDashboardStats] = useState<SpectatorDashboardStats | null>(null)
  const [operations, setOperations] = useState<DetailedOperation[]>([])

  // URL parameter management
  const updateUrlParams = (updates: { viewMode?: SpectatorViewMode; filter?: SpectatorFilterStatus; date?: string }) => {
    const newParams = new URLSearchParams(searchParams)
    
    if (updates.viewMode !== undefined) newParams.set('view', updates.viewMode)
    if (updates.filter !== undefined) newParams.set('filter', updates.filter)
    if (updates.date !== undefined) newParams.set('date', updates.date)
    
    router.replace(`?${newParams.toString()}`, { scroll: false })
  }

  // Data fetching
  const fetchAllData = useCallback(async () => {
    setLoading(true)
    setError(null)

    try {
      console.log("🔍 [Enhanced Spectator] Loading comprehensive data for:", selectedDate)

      const { stats, operations: fetchedOperations } = await fetchSpectatorDashboardData(selectedDate)
      
      setDashboardStats(stats)
      setOperations(fetchedOperations)

      console.log("✅ [Enhanced Spectator] All data loaded successfully")
      console.log("📊 Stats:", stats)
      console.log("🔄 Operations:", fetchedOperations.length)
    } catch (err) {
      console.error("❌ [Enhanced Spectator] Error loading data:", err)
      setError("Failed to load spectator data. Please try again.")
    } finally {
      setLoading(false)
    }
  }, [selectedDate])

  // Effects
  useEffect(() => {
    fetchAllData()
  }, [fetchAllData])

  useEffect(() => {
    // Initialize from URL params
    const urlView = searchParams.get('view') as SpectatorViewMode
    const urlFilter = searchParams.get('filter') as SpectatorFilterStatus
    
    if (urlView && ['overview', 'operations', 'analytics', 'realtime', 'resources', 'activities'].includes(urlView)) {
      setViewMode(urlView)
    }
    if (urlFilter && ['all', 'active', 'completed', 'delayed', 'pending'].includes(urlFilter)) {
      setFilterStatus(urlFilter)
    }
  }, [searchParams])

  // Auto-refresh effect
  useEffect(() => {
    if (!autoRefresh) return

    const interval = setInterval(() => {
      fetchAllData()
    }, 30000) // Refresh every 30 seconds

    return () => clearInterval(interval)
  }, [autoRefresh, fetchAllData])

  // Date change handler
  const handleDateChange = (newDate: Date | undefined) => {
    if (!newDate) return
    
    const dateString = format(newDate, "yyyy-MM-dd")
    setDate(newDate)
    setSelectedDate(dateString)
    updateUrlParams({ date: dateString })
  }

  // Filter operations
  const getFilteredOperations = () => {
    let filtered = operations

    // Apply status filter
    switch (filterStatus) {
      case "active":
        filtered = filtered.filter(op => op.status === "in-progress")
        break
      case "completed":
        filtered = filtered.filter(op => op.status === "completed")
        break
      case "delayed":
        filtered = filtered.filter(op => op.status === "delayed")
        break
      case "pending":
        filtered = filtered.filter(op => op.status === "not-picked")
        break
    }

    // Apply search filter
    if (searchQuery) {
      filtered = filtered.filter(op =>
        op.doNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
        op.vehicle.toLowerCase().includes(searchQuery.toLowerCase()) ||
        op.client.toLowerCase().includes(searchQuery.toLowerCase()) ||
        op.supervisor.toLowerCase().includes(searchQuery.toLowerCase())
      )
    }

    return filtered
  }

  // Render comprehensive overview stats
  const renderOverviewStats = () => {
    if (!dashboardStats) return null

    const primaryStats = [
      {
        title: "Total Operations",
        value: dashboardStats.totalOperations,
        subtitle: `${dashboardStats.activeOperations} active`,
        icon: Activity,
        color: "text-blue-600",
        bgColor: "bg-blue-50",
        change: "+12%",
        trend: "up"
      },
      {
        title: "Efficiency Rate",
        value: `${dashboardStats.efficiency}%`,
        subtitle: "Overall completion",
        icon: Target,
        color: "text-green-600",
        bgColor: "bg-green-50",
        change: "+5%",
        trend: "up"
      },
      {
        title: "Total Tonnage",
        value: `${dashboardStats.totalCompletedTonnage}T`,
        subtitle: `of ${dashboardStats.totalExpectedTonnage}T`,
        icon: Weight,
        color: "text-purple-600",
        bgColor: "bg-purple-50",
        change: "+8%",
        trend: "up"
      },
      {
        title: "Active Resources",
        value: dashboardStats.activeSupervisors + dashboardStats.activeBays + dashboardStats.activeLoaders,
        subtitle: `${dashboardStats.activeSupervisors}S • ${dashboardStats.activeBays}B • ${dashboardStats.activeLoaders}L`,
        icon: Users,
        color: "text-amber-600",
        bgColor: "bg-amber-50",
        change: "+3%",
        trend: "up"
      }
    ]

    const secondaryStats = [
      {
        title: "Loaders Status",
        icon: UserCheck,
        stats: [
          { label: "Busy", value: dashboardStats.busyLoaders, color: "text-red-600" },
          { label: "Available", value: dashboardStats.availableLoaders, color: "text-green-600" },
          { label: "On Break", value: dashboardStats.onBreakLoaders, color: "text-yellow-600" },
          { label: "Offline", value: dashboardStats.offlineLoaders, color: "text-gray-600" }
        ]
      },
      {
        title: "Activities Today",
        icon: Camera,
        stats: [
          { label: "Screenshots", value: dashboardStats.screenshotsTaken, color: "text-blue-600" },
          { label: "Breaks", value: dashboardStats.breaksToday, color: "text-orange-600" },
          { label: "Completions", value: dashboardStats.taskCompletions, color: "text-green-600" },
          { label: "Total", value: dashboardStats.totalActivities, color: "text-purple-600" }
        ]
      },
      {
        title: "Client & Transport",
        icon: Building2,
        stats: [
          { label: "Active Clients", value: dashboardStats.activeClients, color: "text-indigo-600" },
          { label: "Total Clients", value: dashboardStats.totalClients, color: "text-gray-600" },
          { label: "Active Transporters", value: dashboardStats.activeTransporters, color: "text-cyan-600" },
          { label: "Total Transporters", value: dashboardStats.totalTransporters, color: "text-gray-600" }
        ]
      },
      {
        title: "Products & Shifts",
        icon: Boxes,
        stats: [
          { label: "Products in Progress", value: dashboardStats.productsInProgress, color: "text-emerald-600" },
          { label: "Total Products", value: dashboardStats.totalProducts, color: "text-gray-600" },
          { label: "Avg Task Duration", value: `${dashboardStats.avgTaskDuration.toFixed(1)}h`, color: "text-teal-600" },
          { label: "On Time Deliveries", value: dashboardStats.onTimeDeliveries, color: "text-green-600" }
        ]
      }
    ]

    return (
      <div className="space-y-4">
        {/* Primary Stats - Warehouse Style Mobile Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {primaryStats.map((stat, index) => (
            <div key={index} className="bg-white rounded-2xl shadow-lg p-3 hover:shadow-xl transition-all duration-200">
              <div className="flex flex-col space-y-2">
                <div className="flex items-center justify-between">
                  <div className={cn("p-2 rounded-xl", stat.bgColor)}>
                    <stat.icon className={cn("h-4 w-4 lg:h-5 lg:w-5", stat.color)} />
                  </div>
                  <div className="flex items-center space-x-1">
                    {stat.trend === "up" ? (
                      <ArrowUp className="h-3 w-3 text-green-500" />
                    ) : stat.trend === "down" ? (
                      <ArrowDown className="h-3 w-3 text-red-500" />
                    ) : (
                      <Minus className="h-3 w-3 text-gray-500" />
                    )}
                    <Badge variant="secondary" className="text-xs bg-green-100 text-green-700 px-1 py-0">
                      {stat.change}
                    </Badge>
                  </div>
                </div>
                <div>
                  <p className="text-xs text-gray-500 font-medium">{stat.title}</p>
                  <p className="text-lg lg:text-xl font-bold text-gray-900">{stat.value}</p>
                  <p className="text-xs text-gray-400 truncate">{stat.subtitle}</p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Secondary Stats - Warehouse Style with Pie Charts */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {secondaryStats.map((section, index) => (
            <div key={index} className="bg-white rounded-2xl shadow-lg p-4">
              <div className="flex items-center space-x-2 mb-3">
                <section.icon className="h-4 w-4 text-gray-600" />
                <span className="text-sm font-semibold text-gray-900">{section.title}</span>
              </div>
              
              <div className="flex items-center justify-between">
                {/* Stats Grid */}
                <div className="grid grid-cols-2 gap-2 flex-1">
                  {section.stats.map((stat, statIndex) => (
                    <div key={statIndex} className="text-center p-2 bg-gray-50 rounded-lg">
                      <p className={cn("text-sm font-bold", stat.color)}>{stat.value}</p>
                      <p className="text-xs text-gray-500">{stat.label}</p>
                    </div>
                  ))}
                </div>
                
                {/* Pie Chart - Responsive */}
                {index === 0 && ( // Loader Status Pie Chart
                  <div className="ml-2 sm:ml-4 hidden sm:block">
                    <SimplePieChart
                      data={[
                        { label: "Busy", value: dashboardStats.busyLoaders, color: "#dc2626" },
                        { label: "Available", value: dashboardStats.availableLoaders, color: "#16a34a" },
                        { label: "Break", value: dashboardStats.onBreakLoaders, color: "#ca8a04" },
                        { label: "Offline", value: dashboardStats.offlineLoaders, color: "#6b7280" }
                      ]}
                      size={60}
                    />
                  </div>
                )}
                
                {index === 2 && ( // Client & Transport Pie Chart
                  <div className="ml-2 sm:ml-4 hidden sm:block">
                    <SimplePieChart
                      data={[
                        { label: "Active Clients", value: dashboardStats.activeClients, color: "#4f46e5" },
                        { label: "Inactive", value: dashboardStats.totalClients - dashboardStats.activeClients, color: "#e5e7eb" },
                        { label: "Active Transport", value: dashboardStats.activeTransporters, color: "#0891b2" },
                        { label: "Inactive", value: dashboardStats.totalTransporters - dashboardStats.activeTransporters, color: "#f3f4f6" }
                      ]}
                      size={60}
                    />
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Top Performers - Responsive Warehouse Style */}
        {dashboardStats.topLoaders.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            <div className="bg-white rounded-2xl shadow-lg p-3 sm:p-4">
              <div className="flex items-center space-x-2 mb-3">
                <Award className="h-4 w-4 text-yellow-600" />
                <span className="text-xs sm:text-sm font-semibold text-gray-900">Top Loaders</span>
              </div>
              <div className="space-y-2">
                {dashboardStats.topLoaders.slice(0, 3).map((loader, index) => (
                  <div key={loader.id} className="flex items-center justify-between p-2 bg-gray-50 rounded-lg">
                    <div className="flex items-center space-x-2">
                      <div className={cn("w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold text-white", 
                        index === 0 ? "bg-yellow-500" : index === 1 ? "bg-gray-400" : "bg-amber-600"
                      )}>
                        {index + 1}
                      </div>
                      <span className="text-sm font-medium truncate">{loader.name}</span>
                    </div>
                    <span className="text-sm font-bold text-blue-600">{loader.metric}{loader.unit}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl shadow-lg p-3 sm:p-4">
              <div className="flex items-center space-x-2 mb-3">
                <Users className="h-4 w-4 text-blue-600" />
                <span className="text-xs sm:text-sm font-semibold text-gray-900">Top Supervisors</span>
              </div>
              <div className="space-y-2">
                {dashboardStats.topSupervisors.slice(0, 3).map((supervisor, index) => (
                  <div key={supervisor.id} className="flex items-center justify-between p-2 bg-gray-50 rounded-lg">
                    <div className="flex items-center space-x-2">
                      <div className={cn("w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold text-white", 
                        index === 0 ? "bg-yellow-500" : index === 1 ? "bg-gray-400" : "bg-amber-600"
                      )}>
                        {index + 1}
                      </div>
                      <span className="text-sm font-medium truncate">{supervisor.name}</span>
                    </div>
                    <span className="text-sm font-bold text-purple-600">{supervisor.metric} {supervisor.unit}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl shadow-lg p-3 sm:p-4 sm:col-span-2 lg:col-span-1">
              <div className="flex items-center space-x-2 mb-3">
                <Building2 className="h-4 w-4 text-green-600" />
                <span className="text-xs sm:text-sm font-semibold text-gray-900">Top Clients</span>
              </div>
              <div className="space-y-2">
                {dashboardStats.topClients.slice(0, 3).map((client, index) => (
                  <div key={client.id} className="flex items-center justify-between p-2 bg-gray-50 rounded-lg">
                    <div className="flex items-center space-x-2">
                      <div className={cn("w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold text-white", 
                        index === 0 ? "bg-yellow-500" : index === 1 ? "bg-gray-400" : "bg-amber-600"
                      )}>
                        {index + 1}
                      </div>
                      <span className="text-sm font-medium truncate">{client.name}</span>
                    </div>
                    <span className="text-sm font-bold text-green-600">{client.metric}{client.unit}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }

  // Render operations with warehouse incharge style mobile UI
  const renderOperationsView = () => {
    const filteredOps = getFilteredOperations()

    return (
      <div className="space-y-4">
        {filteredOps.length === 0 ? (
          <div className="bg-white rounded-2xl shadow-lg p-8">
            <div className="text-center text-gray-500">
              <Package className="h-12 w-12 mx-auto mb-4 text-gray-300" />
              <p className="text-lg font-medium mb-2">No operations found</p>
              <p className="text-sm">Try adjusting your filters or search query</p>
            </div>
          </div>
        ) : (
          <div className="space-y-0 divide-y divide-gray-100 bg-white rounded-2xl shadow-lg overflow-hidden">
            {filteredOps.map((operation) => (
              <div key={operation.id} className="px-3 sm:px-4 py-3 hover:bg-gray-50 transition-colors">
                <div className="space-y-2">
                  {/* Row 1: DO Number | Vehicle | Status */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                      <div className={cn("w-2 h-2 rounded-full", 
                        operation.status === "in-progress" ? "bg-orange-500" :
                        operation.status === "completed" ? "bg-green-500" :
                        operation.status === "delayed" ? "bg-red-500" : "bg-gray-400"
                      )}></div>
                      <span className="text-xs sm:text-sm font-semibold text-blue-600 truncate">{operation.doNumber}</span>
                      <Badge className={cn("text-xs px-2 py-0.5 hidden sm:inline-flex", 
                        operation.priority === "high" ? "bg-red-100 text-red-700" :
                        operation.priority === "medium" ? "bg-yellow-100 text-yellow-700" :
                        "bg-blue-100 text-blue-700"
                      )}>
                        {operation.priority}
                      </Badge>
                    </div>
                    <div className="flex items-center space-x-1 sm:space-x-2">
                      <span className="text-xs text-gray-600 truncate">{operation.vehicle}</span>
                      <Badge className={cn("text-xs px-2 py-0.5",
                        operation.status === "in-progress" ? "bg-orange-100 text-orange-700" :
                        operation.status === "completed" ? "bg-green-100 text-green-700" :
                        operation.status === "delayed" ? "bg-red-100 text-red-700" :
                        "bg-gray-100 text-gray-600"
                      )}>
                        {operation.status === "in-progress" ? "Active" : 
                         operation.status === "completed" ? "Done" : 
                         operation.status === "delayed" ? "Delayed" : "Pending"}
                      </Badge>
                    </div>
                  </div>

                  {/* Row 2: Client | Bay | Progress */}
                  <div className="grid grid-cols-3 gap-2 items-center text-xs">
                    <div className="min-w-0">
                      <p className="text-xs text-gray-600 truncate">{operation.client}</p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs text-purple-700 truncate">
                        Bay: {operation.bay || "N/A"}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-indigo-600 truncate">
                        {operation.completedTonnage}T / {operation.expectedTonnage}T
                      </p>
                    </div>
                  </div>

                  {/* Row 3: Supervisor | Loaders | ETC */}
                  <div className="grid grid-cols-3 gap-2 items-center text-xs">
                    <div className="min-w-0">
                      <p className="text-xs text-gray-600 truncate">{operation.supervisor}</p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs text-gray-600 truncate">
                        Loaders: {operation.activeLoaders}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs">
                        {operation.eta ? (
                          <span className="text-orange-600">ETC: {operation.eta}</span>
                        ) : (
                          <span className="text-gray-400">ETC: N/A</span>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Progress Bar */}
                  <div className="w-full bg-gray-200 rounded-full h-1.5">
                    <div 
                      className="bg-blue-500 h-1.5 rounded-full transition-all duration-300" 
                      style={{ width: `${operation.progress}%` }}
                    ></div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  // Render analytics with charts and pie charts
  const renderAnalyticsView = () => {
    if (!dashboardStats) return null

    return (
      <div className="space-y-6">
        {/* Performance Metrics and Charts - Responsive */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4 lg:gap-6">
          {/* Efficiency Chart */}
          <div className="bg-white rounded-2xl shadow-lg p-3 sm:p-4">
            <div className="flex items-center space-x-2 mb-3 sm:mb-4">
              <BarChart3 className="h-4 w-4 text-blue-600" />
              <span className="text-xs sm:text-sm font-semibold text-gray-900">Performance Metrics</span>
            </div>
            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-sm mb-1">
                  <span>Overall Efficiency</span>
                  <span className="font-medium">{dashboardStats.efficiency}%</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div 
                    className="bg-blue-600 h-2 rounded-full transition-all duration-500" 
                    style={{ width: `${dashboardStats.efficiency}%` }}
                  ></div>
                </div>
              </div>
              
              <div>
                <div className="flex justify-between text-sm mb-1">
                  <span>Tonnage Progress</span>
                  <span className="font-medium">
                    {dashboardStats.totalCompletedTonnage}T / {dashboardStats.totalExpectedTonnage}T
                  </span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div 
                    className="bg-green-600 h-2 rounded-full transition-all duration-500" 
                    style={{ 
                      width: `${dashboardStats.totalExpectedTonnage > 0 ? 
                        (dashboardStats.totalCompletedTonnage / dashboardStats.totalExpectedTonnage) * 100 : 0}%` 
                    }}
                  ></div>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-sm mb-1">
                  <span>Operations Completed</span>
                  <span className="font-medium">
                    {dashboardStats.completedOperations} / {dashboardStats.totalOperations}
                  </span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div 
                    className="bg-purple-600 h-2 rounded-full transition-all duration-500" 
                    style={{ 
                      width: `${dashboardStats.totalOperations > 0 ? 
                        (dashboardStats.completedOperations / dashboardStats.totalOperations) * 100 : 0}%` 
                    }}
                  ></div>
                </div>
              </div>
            </div>
          </div>

          {/* Operations Status Pie Chart */}
          <div className="bg-white rounded-2xl shadow-lg p-3 sm:p-4">
            <div className="flex items-center space-x-2 mb-3 sm:mb-4">
              <PieChart className="h-4 w-4 text-green-600" />
              <span className="text-xs sm:text-sm font-semibold text-gray-900">Operations Status</span>
            </div>
            <div className="flex items-center justify-center">
              <SimplePieChart
                data={[
                  { label: "Completed", value: dashboardStats.completedOperations, color: "#16a34a" },
                  { label: "Active", value: dashboardStats.activeOperations, color: "#ea580c" },
                  { label: "Pending", value: dashboardStats.pendingOperations, color: "#6b7280" }
                ]}
                size={120}
              />
            </div>
          </div>
        </div>

        {/* Resource Utilization with Pie Charts - Responsive */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 lg:gap-6">
          {/* Loader Status Pie Chart */}
          <div className="bg-white rounded-2xl shadow-lg p-3 sm:p-4">
            <div className="flex items-center space-x-2 mb-3 sm:mb-4">
              <UserCheck className="h-4 w-4 text-purple-600" />
              <span className="text-xs sm:text-sm font-semibold text-gray-900">Loader Status</span>
            </div>
            <div className="flex items-center justify-center">
              <SimplePieChart
                data={[
                  { label: "Busy", value: dashboardStats.busyLoaders, color: "#dc2626" },
                  { label: "Available", value: dashboardStats.availableLoaders, color: "#16a34a" },
                  { label: "Break", value: dashboardStats.onBreakLoaders, color: "#ca8a04" },
                  { label: "Offline", value: dashboardStats.offlineLoaders, color: "#6b7280" }
                ]}
                size={100}
              />
            </div>
          </div>

          {/* Resource Gauges */}
          <div className="bg-white rounded-2xl shadow-lg p-3 sm:p-4">
            <div className="flex items-center space-x-2 mb-3 sm:mb-4">
              <Gauge className="h-4 w-4 text-blue-600" />
              <span className="text-xs sm:text-sm font-semibold text-gray-900">Resource Gauges</span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:gap-4">
              <SimpleGauge
                value={dashboardStats.activeSupervisors}
                max={dashboardStats.totalSupervisors}
                label="Supervisors"
                color="#3b82f6"
                size={60}
              />
              <SimpleGauge
                value={dashboardStats.activeBays}
                max={dashboardStats.totalBays}
                label="Bays"
                color="#10b981"
                size={60}
              />
            </div>
          </div>

          {/* Activity Bar Chart */}
          <div className="bg-white rounded-2xl shadow-lg p-3 sm:p-4 sm:col-span-2 lg:col-span-1">
            <div className="flex items-center space-x-2 mb-3 sm:mb-4">
              <Camera className="h-4 w-4 text-amber-600" />
              <span className="text-xs sm:text-sm font-semibold text-gray-900">Daily Activities</span>
            </div>
            <SimpleBarChart
              data={[
                { label: "Screenshots", value: dashboardStats.screenshotsTaken, color: "bg-blue-500" },
                { label: "Breaks", value: dashboardStats.breaksToday, color: "bg-orange-500" },
                { label: "Completions", value: dashboardStats.taskCompletions, color: "bg-green-500" }
              ]}
              height={100}
            />
          </div>
        </div>

        {/* Performance Trends - Responsive */}
        <div className="bg-white rounded-2xl shadow-lg p-3 sm:p-4">
          <div className="flex items-center space-x-2 mb-3 sm:mb-4">
            <LineChart className="h-4 w-4 text-indigo-600" />
            <span className="text-xs sm:text-sm font-semibold text-gray-900">Performance Trends</span>
          </div>
          <SimpleLineChart
            data={[
              { label: "6AM", value: 85 },
              { label: "9AM", value: 92 },
              { label: "12PM", value: 88 },
              { label: "3PM", value: 95 },
              { label: "6PM", value: 90 }
            ]}
            height={120}
            color="#6366f1"
          />
        </div>
      </div>
    )
  }

  // Render realtime view
  const renderRealtimeView = () => {
    const activeOps = operations.filter(op => op.status === "in-progress")
    
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-gray-900">
            Live Operations ({activeOps.length})
          </h3>
          <div className="flex items-center space-x-2">
            <div className={cn("w-2 h-2 rounded-full", autoRefresh ? "bg-green-500 animate-pulse" : "bg-gray-400")}></div>
            <span className="text-xs text-gray-500">
              {autoRefresh ? "Live" : "Paused"}
            </span>
          </div>
        </div>

        {activeOps.length === 0 ? (
          <div className="bg-white rounded-2xl shadow-lg p-8">
            <div className="text-center text-gray-500">
              <PlayCircle className="h-12 w-12 mx-auto mb-4 text-gray-300" />
              <p className="text-lg font-medium mb-2">No active operations</p>
              <p className="text-sm">All operations are completed or pending</p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {activeOps.map((operation) => (
              <div key={operation.id} className="bg-white rounded-2xl shadow-lg border-l-4 border-l-orange-500 p-3 sm:p-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between space-y-3 sm:space-y-0">
                  <div className="flex items-center space-x-2 sm:space-x-4">
                    <div className="flex items-center space-x-2">
                      <div className="w-2 h-2 bg-orange-500 rounded-full animate-pulse"></div>
                      <span className="text-sm sm:text-base font-semibold text-blue-600 truncate">{operation.doNumber}</span>
                    </div>
                    <Badge variant="secondary" className="text-xs">
                      {operation.vehicle}
                    </Badge>
                    <span className="text-xs sm:text-sm text-gray-600 truncate hidden sm:inline">{operation.client}</span>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end space-x-3 sm:space-x-4 text-xs sm:text-sm">
                    <div className="text-center">
                      <p className="text-xs text-gray-500">Progress</p>
                      <p className="font-medium text-green-600">{operation.progress}%</p>
                    </div>
                    <div className="text-center">
                      <p className="text-xs text-gray-500">ETC</p>
                      <p className="font-medium text-orange-600 truncate">{operation.eta || "N/A"}</p>
                    </div>
                    <div className="text-center">
                      <p className="text-xs text-gray-500">Loaders</p>
                      <p className="font-medium">{operation.activeLoaders}</p>
                    </div>
                  </div>
                </div>
                
                <div className="mt-3">
                  <div className="w-full bg-gray-200 rounded-full h-1.5">
                    <div 
                      className="bg-gradient-to-r from-green-500 to-blue-500 h-1.5 rounded-full transition-all duration-300" 
                      style={{ width: `${operation.progress}%` }}
                    ></div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  const renderViewContent = () => {
    switch (viewMode) {
      case "overview":
        return renderOverviewStats()
      case "operations":
        return renderOperationsView()
      case "analytics":
        return renderAnalyticsView()
      case "realtime":
        return renderRealtimeView()
      case "resources":
        return renderAnalyticsView() // Reuse analytics for now
      case "activities":
        return renderRealtimeView() // Reuse realtime for now
      default:
        return renderOverviewStats()
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-screen bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-500">Loading comprehensive spectator dashboard...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex justify-center items-center min-h-screen bg-gray-50">
        <div className="bg-white rounded-2xl shadow-lg p-8 max-w-md">
          <div className="text-center">
            <AlertCircle className="h-12 w-12 text-red-600 mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-gray-800 mb-2">Error Loading Data</h3>
            <p className="text-gray-500 text-sm mb-4">{error}</p>
            <Button onClick={fetchAllData} variant="outline" className="rounded-xl">
              <RefreshCw className="h-4 w-4 mr-2" />
              Retry
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header - Responsive Warehouse Style */}
      <div className="bg-white border-b border-gray-200 px-3 sm:px-4 py-3 sm:py-4 sticky top-0 z-20 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between space-y-3 sm:space-y-0">
          <div className="flex items-center space-x-2 sm:space-x-3">
            <Eye className="h-5 w-5 sm:h-6 sm:w-6 text-blue-600 flex-shrink-0" />
            <h1 className="text-lg sm:text-xl font-bold text-gray-900 truncate">Spectator Dashboard</h1>
            <Badge variant="secondary" className="bg-blue-100 text-blue-800 text-xs sm:text-sm hidden sm:inline-flex">
              {format(new Date(selectedDate), "MMM dd, yyyy")}
            </Badge>
          </div>
          
          <div className="flex items-center justify-between sm:justify-end space-x-2 sm:space-x-3">
            {/* Mobile date badge */}
            <Badge variant="secondary" className="bg-blue-100 text-blue-800 text-xs sm:hidden">
              {format(new Date(selectedDate), "MMM dd")}
            </Badge>
            
            {/* Auto-refresh toggle */}
            <Button
              onClick={() => setAutoRefresh(!autoRefresh)}
              variant={autoRefresh ? "default" : "outline"}
              size="sm"
              className="hidden lg:flex"
            >
              <Zap className="h-4 w-4 mr-2" />
              {autoRefresh ? "Live" : "Paused"}
            </Button>
            
            {/* Mobile auto-refresh */}
            <Button
              onClick={() => setAutoRefresh(!autoRefresh)}
              variant={autoRefresh ? "default" : "outline"}
              size="sm"
              className="lg:hidden p-2"
            >
              <Zap className="h-4 w-4" />
            </Button>
            
            {/* Manual refresh */}
            <Button onClick={fetchAllData} variant="outline" size="sm" className="p-2">
              <RefreshCw className="h-4 w-4" />
            </Button>

            {/* Date picker */}
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="hidden sm:flex">
                  <CalendarIcon className="h-4 w-4 mr-2" />
                  {format(date, "MMM dd")}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end">
                <Calendar
                  mode="single"
                  selected={date}
                  onSelect={handleDateChange}
                  initialFocus
                />
              </PopoverContent>
            </Popover>

            {/* Mobile date picker */}
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="sm:hidden p-2">
                  <CalendarIcon className="h-4 w-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end">
                <Calendar
                  mode="single"
                  selected={date}
                  onSelect={handleDateChange}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {/* View Mode Tabs - Fully Responsive */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mt-3 sm:mt-4 space-y-3 sm:space-y-0">
          <div className="flex space-x-1 bg-gray-100 rounded-lg p-1 overflow-x-auto scrollbar-hide">
            {[
              { key: "overview", label: "Overview", icon: BarChart3 },
              { key: "operations", label: "Operations", icon: Package },
              { key: "analytics", label: "Analytics", icon: PieChart },
              { key: "realtime", label: "Live", icon: Activity }
            ].map((tab) => (
              <button
                key={tab.key}
                onClick={() => {
                  setViewMode(tab.key as SpectatorViewMode)
                  updateUrlParams({ viewMode: tab.key as SpectatorViewMode })
                }}
                className={cn(
                  "flex items-center space-x-1 sm:space-x-2 px-2 sm:px-3 py-2 rounded-md text-xs sm:text-sm font-medium transition-all whitespace-nowrap flex-shrink-0",
                  viewMode === tab.key
                    ? "bg-white text-blue-600 shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                )}
              >
                <tab.icon className="h-3 w-3 sm:h-4 sm:w-4" />
                <span className="hidden xs:inline sm:inline">{tab.label}</span>
              </button>
            ))}
          </div>

          {/* Filters and Search - Responsive */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center space-y-2 sm:space-y-0 sm:space-x-3 w-full sm:w-auto">
            {(viewMode === "operations" || viewMode === "realtime") && (
              <>
                {/* Status Filter */}
                <select
                  value={filterStatus}
                  onChange={(e) => {
                    const newFilter = e.target.value as SpectatorFilterStatus
                    setFilterStatus(newFilter)
                    updateUrlParams({ filter: newFilter })
                  }}
                  className="text-xs sm:text-sm border border-gray-300 rounded-lg px-2 sm:px-3 py-2 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 w-full sm:w-auto"
                >
                  <option value="all">All Status</option>
                  <option value="active">Active</option>
                  <option value="completed">Completed</option>
                  <option value="delayed">Delayed</option>
                  <option value="pending">Pending</option>
                </select>

                {/* Search */}
                <div className="relative w-full sm:w-auto">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-3 w-3 sm:h-4 sm:w-4 text-gray-400" />
                  <Input
                    placeholder="Search operations..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-8 sm:pl-10 w-full sm:w-48 lg:w-64 rounded-lg border-gray-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-xs sm:text-sm"
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Content - Responsive Padding */}
      <div className="p-3 sm:p-4 lg:p-6 pb-20 sm:pb-6">
        {renderViewContent()}
      </div>

      {/* Mobile Bottom Navigation - Warehouse Incharge Style */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-lg border-t border-gray-200/50 px-2 py-3 shadow-2xl z-50">
        <div className="flex justify-around items-center max-w-full mx-auto">
          {[
            { key: "overview", label: "Overview", icon: BarChart3 },
            { key: "operations", label: "Operations", icon: Package },
            { key: "analytics", label: "Analytics", icon: PieChart },
            { key: "realtime", label: "Live", icon: Activity }
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => {
                setViewMode(tab.key as SpectatorViewMode)
                updateUrlParams({ viewMode: tab.key as SpectatorViewMode })
              }}
              className={cn(
                "flex flex-col items-center py-2 px-3 rounded-2xl transition-all duration-300 min-w-[60px]",
                viewMode === tab.key
                  ? "bg-gradient-to-t from-blue-500 to-blue-600 text-white shadow-lg scale-105"
                  : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
              )}
            >
              <tab.icon className="h-4 w-4 mb-1" />
              <span className="text-[10px] font-medium">{tab.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
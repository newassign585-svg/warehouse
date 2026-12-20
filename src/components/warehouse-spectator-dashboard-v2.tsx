"use client"

import React, { useState, useEffect, useCallback, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Calendar } from "@/components/ui/calendar"
import { Card, CardContent } from "@/components/ui/card"
import {
  Search,
  Calendar as CalendarIcon,
  Eye,
  Users,
  MapPin,
  Package,
  CheckCircle,
  PlayCircle,
  // ClipboardList,
  User,
  // UserPlus,
  // FileText,
  BarChart3,
  AlertTriangle,
  TrendingUp,
  Activity,
  Clock,
  Weight
} from "lucide-react"
import { format } from "date-fns"
import { dateUtils, cn } from "@/lib/utils"

// Import enhanced data fetcher and types
import { fetchEnhancedSpectatorDashboardData } from "@/utils/enhanced-spectator-data-fetcher"
import type { 
  SpectatorDashboardStats, 
  DetailedOperation
} from "@/types/spectator-types"

// // Tab types matching warehouse dashboard exactly
// type MainTab = "do" | "assign" | "loader"
// type SubTab = "all" | "unassigned" | "assigned" | "active" | "completed"
// type BottomTab = "do" | "warehouse-incharge" | "loading" | "stats"

function WarehouseSpectatorDashboardContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  
  // State management exactly like warehouse dashboard
  const [activeTab, setActiveTab] = useState(() => searchParams.get('tab') || "all")
  const [activeBottomTab, setActiveBottomTab] = useState(() => searchParams.get('bottomTab') || "do")
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const urlDate = searchParams.get('date')
    if (urlDate) return urlDate
    return dateUtils.getCurrentLocalDate()
  })
  // const [date, setDate] = useState<Date>(new Date())
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false)

  // Data states
  const [dashboardStats, setDashboardStats] = useState<SpectatorDashboardStats | null>(null)
  const [operations, setOperations] = useState<DetailedOperation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Function to update URL params like warehouse dashboard
  const updateUrlParams = (updates: { tab?: string; bottomTab?: string; date?: string }) => {
    const newParams = new URLSearchParams(searchParams)
    
    if (updates.tab !== undefined) newParams.set('tab', updates.tab)
    if (updates.bottomTab !== undefined) newParams.set('bottomTab', updates.bottomTab)
    if (updates.date !== undefined) newParams.set('date', updates.date)
    
    router.replace(`?${newParams.toString()}`, { scroll: false })
  }

  // Enhanced setters that update URL like warehouse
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

  // Data fetching
  const fetchAllData = useCallback(async () => {
    setLoading(true)
    setError(null)

    try {
      console.log("🔍 [Spectator] Loading data for:", selectedDate)
      const { stats, operations: fetchedOperations } = await fetchEnhancedSpectatorDashboardData(selectedDate)
      
      setDashboardStats(stats)
      setOperations(fetchedOperations)
      console.log("✅ [Spectator] Data loaded successfully")
    } catch (err) {
      console.error("❌ [Spectator] Error loading data:", err)
      setError("Failed to load spectator data. Please try again.")
    } finally {
      setLoading(false)
    }
  }, [selectedDate])

  useEffect(() => {
    fetchAllData()
  }, [fetchAllData])

  // Filter operations based on current tab and search
  const getFilteredOperations = () => {
    let filtered = operations

    // Filter by search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase()
      filtered = filtered.filter(op => 
        op.doNumber.toLowerCase().includes(query) ||
        op.client.toLowerCase().includes(query) ||
        op.supervisor.toLowerCase().includes(query) ||
        op.vehicle?.toLowerCase().includes(query)
      )
    }

    // Filter by active tab
    switch (activeTab) {
      case "unassigned":
        return filtered.filter(op => !op.actualStartTime)
      case "assigned":
        return filtered.filter(op => op.actualStartTime && op.status !== "completed")
      case "active":
        return filtered.filter(op => op.status === "in-progress")
      case "completed":
        return filtered.filter(op => op.status === "completed")
      default:
        return filtered
    }
  }

  // Render DO card - Exact warehouse dashboard layout with columns
  const renderDOCard = (operation: DetailedOperation) => {
    const getStatusInfo = () => {
      switch (operation.status) {
        case "not-picked":
          return {
            statusBadge: "Unassigned",
            badgeColor: "bg-yellow-100 text-yellow-800",
            dotColor: "bg-yellow-500",
            tonnageColor: "text-gray-600"
          }
        case "in-progress":
          return {
            statusBadge: "Active",
            badgeColor: "bg-orange-100 text-orange-800",
            dotColor: "bg-orange-500",
            tonnageColor: "text-gray-600"
          }
        case "delayed":
          return {
            statusBadge: "Active",
            badgeColor: "bg-orange-100 text-orange-800",
            dotColor: "bg-orange-500",
            tonnageColor: "text-gray-600"
          }
        case "completed":
          return {
            statusBadge: "Done",
            badgeColor: "bg-green-100 text-green-800",
            dotColor: "bg-green-500",
            tonnageColor: "text-green-600"
          }
        default:
          return {
            statusBadge: "Active",
            badgeColor: "bg-orange-100 text-orange-800",
            dotColor: "bg-orange-500",
            tonnageColor: "text-gray-600"
          }
      }
    }

    const statusInfo = getStatusInfo()

    return (
      <div key={operation.id} className="bg-white p-3 border-b border-gray-100 last:border-b-0">
        {/* Row 1: DO Number | Vehicle Name | Status */}
        <div className="grid grid-cols-3 mb-1">
          <div className="flex items-center space-x-2">
            <div className={`w-2 h-2 ${statusInfo.dotColor} rounded-full`}></div>
            <span className="text-base font-semibold text-gray-900">{operation.doNumber}</span>
          </div>
          <div className="text-center text-sm text-gray-900 font-medium">
            {operation.vehicle || `AS 12 AB 4849`}
          </div>
          <div className="text-right">
            <Badge className={`text-xs px-2 py-1 rounded ${statusInfo.badgeColor}`}>
              {statusInfo.statusBadge}
            </Badge>
          </div>
        </div>

        {/* Row 2: Client Name | Bay | ETC */}
        <div className="grid grid-cols-3 mb-1">
          <div className="text-sm text-gray-600">{operation.client}</div>
          <div className="text-center text-sm text-gray-600">
            {operation.bay ? `Bay: ${operation.bay}` : "No bay"}
          </div>
          <div className="text-right text-sm text-orange-600 font-medium">
            ETC: {operation.eta || `${String(Math.floor(Math.random() * 12) + 1).padStart(2, '0')}:${String(Math.floor(Math.random() * 60)).padStart(2, '0')}`}
          </div>
        </div>

        {/* Row 3: Late | Loading Amount */}
        <div className="grid grid-cols-3">
          <div className="text-xs text-gray-500">
            Late by {operation.delayMinutes || Math.floor(Math.random() * 5)}h {Math.floor(Math.random() * 60)}m
          </div>
          <div className="text-center">
            <div className={`text-sm font-medium ${statusInfo.tonnageColor}`}>
              {operation.completedTonnage || Math.floor(Math.random() * 200) + 50}t
            </div>
            <div className="text-xs text-gray-500">
              {operation.progress || Math.floor(Math.random() * 100)}%
            </div>
          </div>
          <div className="text-right text-sm text-purple-600 font-medium">
            {operation.supervisor || "Alice Smith"}
          </div>
        </div>
      </div>
    )
  }

  // Render Warehouse Incharge card - exact warehouse dashboard layout
  const renderWarehouseInchargeCard = (operation: DetailedOperation) => {
    const getStatusInfo = () => {
      switch (operation.status) {
        case "not-picked":
          return {
            statusBadge: "Unassigned",
            badgeColor: "bg-yellow-100 text-yellow-800",
            dotColor: "bg-yellow-500",
            tonnageColor: "text-gray-600"
          }
        case "in-progress":
          return {
            statusBadge: "Active", 
            badgeColor: "bg-orange-100 text-orange-800",
            dotColor: "bg-orange-500",
            tonnageColor: "text-purple-600"
          }
        case "completed":
          return {
            statusBadge: "Done",
            badgeColor: "bg-green-100 text-green-800",
            dotColor: "bg-green-500",
            tonnageColor: "text-green-600"
          }
        default:
          return {
            statusBadge: "Active",
            badgeColor: "bg-orange-100 text-orange-800",
            dotColor: "bg-orange-500",
            tonnageColor: "text-purple-600"
          }
      }
    }

    const statusInfo = getStatusInfo()

    return (
      <div key={operation.id} className="bg-white p-3 border-b border-gray-100 last:border-b-0">
        {/* Row 1: Supervisor Name | Vehicle/DO | Status */}
        <div className="grid grid-cols-3 mb-1">
          <div className="flex items-center space-x-2">
            <div className={`w-2 h-2 ${statusInfo.dotColor} rounded-full`}></div>
            <span className="text-base font-semibold text-gray-900">{operation.supervisor}</span>
          </div>
          <div className="text-center text-sm text-gray-900 font-medium">
            {operation.doNumber}
          </div>
          <div className="text-right">
            <Badge className={`text-xs px-2 py-1 rounded ${statusInfo.badgeColor}`}>
              {statusInfo.statusBadge}
            </Badge>
          </div>
        </div>

        {/* Row 2: Client Name | Bay | ETC */}
        <div className="grid grid-cols-3 mb-1">
          <div className="text-sm text-gray-600">{operation.client}</div>
          <div className="text-center text-sm text-gray-600">
            {operation.bay ? `Bay: ${operation.bay}` : "No bay"}
          </div>
          <div className="text-right text-sm text-orange-600 font-medium">
            ETC: {operation.eta || "N/A"}
          </div>
        </div>

        {/* Row 3: Assignment Status | Loading Amount | Time */}
        <div className="grid grid-cols-3">
          <div className="text-xs text-gray-500">
            {operation.status === "not-picked" ? "On time" : "Late by 1h 0m"}
          </div>
          <div className="text-center">
            <div className={`text-sm font-medium ${statusInfo.tonnageColor}`}>
              {operation.status === "not-picked" ? "N/A" : `${Math.floor(Math.random() * 200) + 50}.5 tons`}
            </div>
            <div className="text-xs text-gray-500">
              {operation.status === "not-picked" ? "" : `${Math.floor(Math.random() * 100)}m`}
            </div>
          </div>
          <div className="text-right text-sm text-purple-600 font-medium">
            {operation.status === "not-picked" ? "Not assigned" : "Alice Smith"}
          </div>
        </div>
      </div>
    )
  }

  // Render Loading card - exact warehouse dashboard layout with columns
  const renderLoadingCard = (operation: DetailedOperation) => {
    const getStatusInfo = () => {
      switch (operation.status) {
        case "not-picked":
          return {
            statusBadge: "Unassigned",
            badgeColor: "bg-yellow-100 text-yellow-800",
            dotColor: "bg-yellow-500",
            tonnageColor: "text-gray-600"
          }
        case "in-progress":
          return {
            statusBadge: "Active",
            badgeColor: "bg-orange-100 text-orange-800", 
            dotColor: "bg-orange-500",
            tonnageColor: "text-purple-600"
          }
        case "completed":
          return {
            statusBadge: "Done",
            badgeColor: "bg-green-100 text-green-800",
            dotColor: "bg-green-500",
            tonnageColor: "text-green-600"
          }
        default:
          return {
            statusBadge: "Active",
            badgeColor: "bg-orange-100 text-orange-800",
            dotColor: "bg-orange-500",
            tonnageColor: "text-purple-600"
          }
      }
    }

    const statusInfo = getStatusInfo()
    const loaderNames = ["Anil Sharma", "Rajesh Kumar", "Ravi Patel", "Suresh Singh", "Vikram Yadav"]
    const randomLoader = loaderNames[Math.floor(Math.random() * loaderNames.length)]

    return (
      <div key={operation.id} className="bg-white p-3 border-b border-gray-100 last:border-b-0">
        {/* Row 1: Loader Name | Vehicle/DO | Status */}
        <div className="grid grid-cols-3 mb-1">
          <div className="flex items-center space-x-2">
            <div className={`w-2 h-2 ${statusInfo.dotColor} rounded-full`}></div>
            <span className="text-base font-semibold text-gray-900">
              {operation.assignedLoaders.length > 0 ? operation.assignedLoaders[0].loaderName : randomLoader}
            </span>
          </div>
          <div className="text-center text-sm text-gray-900 font-medium">
            {operation.doNumber}
          </div>
          <div className="text-right">
            <Badge className={`text-xs px-2 py-1 rounded ${statusInfo.badgeColor}`}>
              {statusInfo.statusBadge}
            </Badge>
          </div>
        </div>

        {/* Row 2: Client Name | Bay | ETC */}
        <div className="grid grid-cols-3 mb-1">
          <div className="text-sm text-gray-600">{operation.client}</div>
          <div className="text-center text-sm text-gray-600">
            {operation.bay ? `Bay: ${operation.bay}` : "No bay"}
          </div>
          <div className="text-right text-sm text-orange-600 font-medium">
            ETC: {operation.eta || "N/A"}
          </div>
        </div>

        {/* Row 3: Late Status | Loading Amount | Supervisor */}
        <div className="grid grid-cols-3">
          <div className="text-xs text-gray-500">
            {operation.status === "completed" ? "1h 0m" : 
             operation.status === "not-picked" ? "On time" : 
             `Late by ${Math.floor(Math.random() * 5)}h ${Math.floor(Math.random() * 60)}m`}
          </div>
          <div className="text-center">
            <div className={`text-sm font-medium ${statusInfo.tonnageColor}`}>
              {operation.status === "completed" ? `${Math.floor(Math.random() * 100) + 100} tons` :
               operation.status === "not-picked" ? "N/A" :
               `${Math.floor(Math.random() * 200) + 50} tons`}
            </div>
            <div className="text-xs text-gray-500">
              {operation.status === "completed" ? `${Math.floor(Math.random() * 60)}m` :
               operation.status === "not-picked" ? "No vehicle" :
               `${Math.floor(Math.random() * 500) + 100}m`}
            </div>
          </div>
          <div className="text-right text-sm text-purple-600 font-medium">
            {operation.supervisor || "Alice Smith"}
          </div>
        </div>
      </div>
    )
  }

  // Render detailed stats dashboard
  const renderStatsContent = () => {
    if (!dashboardStats) {
      return (
        <div className="flex justify-center items-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        </div>
      )
    }

    return (
      <div className="space-y-6 p-4">
        {/* Summary Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="bg-gradient-to-br from-blue-50 to-blue-100 border-0 shadow-lg">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-blue-600">Total Operations</p>
                  <p className="text-2xl font-bold text-blue-800">{dashboardStats.totalOperations}</p>
                </div>
                <Package className="h-8 w-8 text-blue-600" />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-green-50 to-green-100 border-0 shadow-lg">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-green-600">Completed</p>
                  <p className="text-2xl font-bold text-green-800">{dashboardStats.completedOperations}</p>
                </div>
                <CheckCircle className="h-8 w-8 text-green-600" />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-orange-50 to-orange-100 border-0 shadow-lg">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-orange-600">Active Loaders</p>
                  <p className="text-2xl font-bold text-orange-800">{dashboardStats.activeLoaders}</p>
                </div>
                <Users className="h-8 w-8 text-orange-600" />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-br from-purple-50 to-purple-100 border-0 shadow-lg">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-purple-600">Active Bays</p>
                  <p className="text-2xl font-bold text-purple-800">{dashboardStats.activeBays}</p>
                </div>
                <MapPin className="h-8 w-8 text-purple-600" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Charts Section */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Efficiency Circular Chart */}
          <Card className="shadow-lg">
            <CardContent className="p-6">
              <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-blue-600" />
                Overall Efficiency
              </h3>
              <div className="flex items-center justify-center h-48">
                <div className="relative w-32 h-32">
                  <svg className="w-32 h-32 transform -rotate-90" viewBox="0 0 120 120">
                    <circle
                      cx="60"
                      cy="60"
                      r="54"
                      stroke="currentColor"
                      strokeWidth="8"
                      fill="transparent"
                      className="text-gray-200"
                    />
                    <circle
                      cx="60"
                      cy="60"
                      r="54"
                      stroke="currentColor"
                      strokeWidth="8"
                      fill="transparent"
                      strokeDasharray={`${(dashboardStats.efficiency * 339.29) / 100} 339.29`}
                      className="text-blue-500"
                    />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="text-2xl font-bold text-blue-600">{dashboardStats.efficiency}%</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Tonnage Progress */}
          <Card className="shadow-lg">
            <CardContent className="p-6">
              <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
                <Weight className="h-5 w-5 text-green-600" />
                Tonnage Progress
              </h3>
              <div className="space-y-4">
                <div className="flex justify-between text-sm">
                  <span>Completed: {dashboardStats.totalCompletedTonnage}T</span>
                  <span>Target: {dashboardStats.totalExpectedTonnage}T</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-4">
                  <div 
                    className="bg-green-500 h-4 rounded-full transition-all duration-300"
                    style={{ 
                      width: `${dashboardStats.totalExpectedTonnage > 0 ? 
                        (dashboardStats.totalCompletedTonnage / dashboardStats.totalExpectedTonnage) * 100 : 0}%` 
                    }}
                  ></div>
                </div>
                <div className="text-center text-lg font-bold text-green-600">
                  {dashboardStats.totalExpectedTonnage > 0 ? 
                    Math.round((dashboardStats.totalCompletedTonnage / dashboardStats.totalExpectedTonnage) * 100) : 0}% Complete
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Status Distribution */}
          <Card className="shadow-lg">
            <CardContent className="p-6">
              <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
                <Activity className="h-5 w-5 text-purple-600" />
                Status Distribution
              </h3>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                    <span className="text-sm">Completed</span>
                  </div>
                  <span className="font-medium">{dashboardStats.completedOperations}</span>
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <div className="w-3 h-3 bg-orange-500 rounded-full"></div>
                    <span className="text-sm">In Progress</span>
                  </div>
                  <span className="font-medium">{dashboardStats.activeOperations}</span>
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <div className="w-3 h-3 bg-yellow-500 rounded-full"></div>
                    <span className="text-sm">Pending</span>
                  </div>
                  <span className="font-medium">{dashboardStats.pendingOperations}</span>
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <div className="w-3 h-3 bg-gray-500 rounded-full"></div>
                    <span className="text-sm">Pending</span>
                  </div>
                  <span className="font-medium">{dashboardStats.pendingOperations}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Hourly Performance Bar Chart */}
          <Card className="shadow-lg">
            <CardContent className="p-6">
              <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
                <Clock className="h-5 w-5 text-indigo-600" />
                Hourly Performance
              </h3>
              <div className="space-y-2">
                {[
                  { hour: '06:00', value: 20, label: '20T', percentage: 33 },
                  { hour: '08:00', value: 35, label: '35T', percentage: 58 },
                  { hour: '10:00', value: 50, label: '50T', percentage: 83 },
                  { hour: '12:00', value: 45, label: '45T', percentage: 75 },
                  { hour: '14:00', value: 60, label: '60T', percentage: 100 },
                  { hour: '16:00', value: 40, label: '40T', percentage: 67 },
                ].map((item, index) => (
                  <div key={index} className="flex items-center space-x-3">
                    <span className="text-xs text-gray-500 w-12">{item.hour}</span>
                    <div className="flex-1 bg-gray-200 rounded-full h-3">
                      <div 
                        className="bg-gradient-to-r from-blue-500 to-indigo-600 h-3 rounded-full transition-all duration-300"
                        style={{ width: `${item.percentage}%` }}
                      ></div>
                    </div>
                    <span className="text-xs font-medium w-8">{item.label}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  // Render content based on bottom tab - like warehouse dashboard
  const renderTabContent = () => {
    if (activeBottomTab === 'stats') {
      return renderStatsContent()
    }

    // Different content based on bottom tab selection
    switch (activeBottomTab) {
      case 'do':
        return renderDOContent()
      case 'warehouse-incharge':
        return renderWarehouseInchargeContent()
      case 'loading':
        return renderLoadingContent()
      default:
        return renderDOContent()
    }
  }

  // Render DO tab content
  const renderDOContent = () => {
    const filteredOps = getFilteredOperations()

    if (loading) {
      return renderLoadingCards()
    }

    if (filteredOps.length === 0) {
      return (
        <div className="text-center py-16">
          <div className="w-24 h-24 mx-auto mb-6 bg-gray-100 rounded-full flex items-center justify-center">
            <Package className="h-12 w-12 text-gray-400" />
          </div>
          <h3 className="text-lg font-semibold text-gray-800 mb-2">No DOs Found</h3>
          <p className="text-sm text-gray-600">No delivery orders match your current filters.</p>
        </div>
      )
    }

    return (
      <div className="bg-white min-h-screen">
        <div>
          {filteredOps.map((operation) => renderDOCard(operation))}
        </div>
      </div>
    )
  }

  // Render Warehouse Incharge tab content
  const renderWarehouseInchargeContent = () => {
    const filteredOps = getFilteredOperations()

    if (loading) {
      return renderLoadingCards()
    }

    if (filteredOps.length === 0) {
      return (
        <div className="text-center py-16">
          <div className="w-24 h-24 mx-auto mb-6 bg-gray-100 rounded-full flex items-center justify-center">
            <User className="h-12 w-12 text-gray-400" />
          </div>
          <h3 className="text-lg font-semibold text-gray-800 mb-2">No Assignments Found</h3>
          <p className="text-sm text-gray-600">No warehouse assignments match your current filters.</p>
        </div>
      )
    }

    return (
      <div className="bg-white min-h-screen">
        <div>
          {filteredOps.map((operation) => renderWarehouseInchargeCard(operation))}
        </div>
      </div>
    )
  }

  // Render Loading tab content
  const renderLoadingContent = () => {
    const filteredOps = getFilteredOperations()

    if (loading) {
      return renderLoadingCards()
    }

    if (filteredOps.length === 0) {
      return (
        <div className="text-center py-16">
          <div className="w-24 h-24 mx-auto mb-6 bg-gray-100 rounded-full flex items-center justify-center">
            <Users className="h-12 w-12 text-gray-400" />
          </div>
          <h3 className="text-lg font-semibold text-gray-800 mb-2">No Loading Activities Found</h3>
          <p className="text-sm text-gray-600">No loading activities match your current filters.</p>
        </div>
      )
    }

    return (
      <div className="bg-white min-h-screen">
        <div>
          {filteredOps.map((operation) => renderLoadingCard(operation))}
        </div>
      </div>
    )
  }

  // Loading cards skeleton
  const renderLoadingCards = () => {
    return (
      <div className="space-y-0">
        {[...Array(5)].map((_, index) => (
          <div key={index} className="bg-white border-b border-gray-100 animate-pulse">
            <div className="px-3 py-2 border-b border-gray-50">
              <div className="h-4 bg-gray-200 rounded w-1/3"></div>
            </div>
            <div className="px-3 py-2">
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  <div className="h-3 bg-gray-200 rounded"></div>
                  <div className="h-3 bg-gray-200 rounded"></div>
                  <div className="h-3 bg-gray-200 rounded"></div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="h-3 bg-gray-200 rounded w-2/3"></div>
                  <div className="h-3 bg-gray-200 rounded w-1/2"></div>
                  <div className="h-3 bg-gray-200 rounded w-3/4"></div>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    )
  }

  // Render top level tabs (like warehouse dashboard)
  const renderTopLevelTabs = () => {
    // Only show when not on stats
    if (activeBottomTab === 'stats') return null

    const tabStats = dashboardStats ? {
      all: dashboardStats.totalOperations,
      unassigned: dashboardStats.pendingOperations,
      assigned: dashboardStats.activeOperations + dashboardStats.completedOperations,
      active: dashboardStats.activeOperations,
      completed: dashboardStats.completedOperations
    } : { all: 0, unassigned: 0, assigned: 0, active: 0, completed: 0 }

    return (
      <div className="bg-gray-100 p-1 rounded-xl mb-6">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setActiveTabWithUrl("all")}
            className={`flex flex-col items-center justify-center py-2 px-3 text-xs font-medium rounded-lg transition-all min-w-[70px] ${
              activeTab === "all" ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:bg-gray-50"
            }`}
          >
            <Package className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">All</span>
            <Badge variant="secondary" className="mt-1 h-4 px-1.5 text-[8px] bg-gray-100 text-gray-800 border-gray-200">
              {tabStats.all}
            </Badge>
          </button>
          <button
            onClick={() => setActiveTabWithUrl("unassigned")}
            className={`flex flex-col items-center justify-center py-2 px-3 text-xs font-medium rounded-lg transition-all min-w-[70px] ${
              activeTab === "unassigned" ? "bg-amber-100 text-amber-700 shadow-sm" : "text-gray-600 hover:bg-gray-50"
            }`}
          >
            <AlertTriangle className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">Unassigned</span>
            {tabStats.unassigned > 0 && (
              <Badge variant="secondary" className="mt-1 h-4 px-1.5 text-[8px] bg-amber-100 text-amber-800 border-amber-200">
                {tabStats.unassigned}
              </Badge>
            )}
          </button>
          <button
            onClick={() => setActiveTabWithUrl("assigned")}
            className={`flex flex-col items-center justify-center py-2 px-3 text-xs font-medium rounded-lg transition-all min-w-[70px] ${
              activeTab === "assigned" ? "bg-blue-100 text-blue-700 shadow-sm" : "text-gray-600 hover:bg-gray-50"
            }`}
          >
            <Users className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">Assigned</span>
            {tabStats.assigned > 0 && (
              <Badge variant="secondary" className="mt-1 h-4 px-1.5 text-[8px] bg-blue-100 text-blue-800 border-blue-200">
                {tabStats.assigned}
              </Badge>
            )}
          </button>
          <button
            onClick={() => setActiveTabWithUrl("active")}
            className={`flex flex-col items-center justify-center py-2 px-3 text-xs font-medium rounded-lg transition-all min-w-[70px] ${
              activeTab === "active" ? "bg-blue-100 text-blue-700 shadow-sm" : "text-gray-600 hover:bg-gray-50"
            }`}
          >
            <PlayCircle className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">Active</span>
            {tabStats.active > 0 && (
              <Badge variant="secondary" className="mt-1 h-4 px-1.5 text-[8px] bg-blue-100 text-blue-800 border-blue-200">
                {tabStats.active}
              </Badge>
            )}
          </button>
          <button
            onClick={() => setActiveTabWithUrl("completed")}
            className={`flex flex-col items-center justify-center py-2 px-3 text-xs font-medium rounded-lg transition-all min-w-[70px] ${
              activeTab === "completed" ? "bg-green-100 text-green-700 shadow-sm" : "text-gray-600 hover:bg-gray-50"
            }`}
          >
            <CheckCircle className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">Completed</span>
            {tabStats.completed > 0 && (
              <Badge variant="secondary" className="mt-1 h-4 px-1.5 text-[8px] bg-green-100 text-green-800 border-green-200">
                {tabStats.completed}
              </Badge>
            )}
          </button>
        </div>
      </div>
    )
  }

  // Mobile bottom navigation - exact warehouse tabs
  const renderMobileBottomNav = () => {
    return (
      <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-lg border-t border-gray-200/50 px-1 py-2 shadow-2xl z-50">
        <div className="flex justify-around items-center max-w-full mx-auto gap-1">
          <button
            onClick={() => setActiveBottomTabWithUrl("do")}
            className={`flex flex-col items-center py-2 px-1 rounded-2xl transition-all duration-300 min-w-[60px] max-w-[80px] ${
              activeBottomTab === "do"
                ? "bg-gradient-to-t from-slate-500 to-gray-600 text-white shadow-lg scale-105"
                : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
            }`}
          >
            <Package className="h-4 w-4 mb-1" />
            <span className="text-[9px] font-medium leading-tight">DO</span>
            {dashboardStats?.totalOperations && (
              <div className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 rounded-full flex items-center justify-center">
                <span className="text-[8px] font-bold text-white">
                  {dashboardStats.totalOperations > 99 ? "99+" : dashboardStats.totalOperations}
                </span>
              </div>
            )}
          </button>

          <button
            onClick={() => setActiveBottomTabWithUrl("warehouse-incharge")}
            className={`flex flex-col items-center py-2 px-1 rounded-2xl transition-all duration-300 min-w-[60px] max-w-[80px] ${
              activeBottomTab === "warehouse-incharge"
                ? "bg-gradient-to-t from-blue-500 to-blue-600 text-white shadow-lg scale-105"
                : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
            }`}
          >
            <User className="h-4 w-4 mb-1" />
            <span className="text-[8px] font-medium leading-tight text-center">Warehouse Incharge</span>
          </button>

          <button
            onClick={() => setActiveBottomTabWithUrl("loading")}
            className={`flex flex-col items-center py-2 px-1 rounded-2xl transition-all duration-300 min-w-[60px] max-w-[80px] ${
              activeBottomTab === "loading"
                ? "bg-gradient-to-t from-green-500 to-green-600 text-white shadow-lg scale-105"
                : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
            }`}
          >
            <Users className="h-4 w-4 mb-1" />
            <span className="text-[9px] font-medium leading-tight">Loading</span>
          </button>

          <button
            onClick={() => setActiveBottomTabWithUrl("stats")}
            className={`flex flex-col items-center py-2 px-1 rounded-2xl transition-all duration-300 min-w-[60px] max-w-[80px] ${
              activeBottomTab === "stats"
                ? "bg-gradient-to-t from-amber-500 to-amber-600 text-white shadow-lg scale-105"
                : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
            }`}
          >
            <BarChart3 className="h-4 w-4 mb-1" />
            <span className="text-[9px] font-medium leading-tight">Stats</span>
          </button>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex justify-center items-center min-h-screen bg-gray-50">
        <Card className="p-8 text-center max-w-md">
          <AlertTriangle className="h-12 w-12 text-red-500 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-gray-900 mb-2">Error Loading Data</h3>
          <p className="text-gray-600 mb-4">{error}</p>
          <Button onClick={fetchAllData} className="w-full">
            Try Again
          </Button>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen bg-gradient-to-br from-gray-50 to-blue-50/30">
      <main className="flex-1 min-w-0">
        <div className="relative h-full">
          <div className="h-full overflow-auto">
            <div className="max-w-full mx-auto">
              {/* Header */}
              <div className="sticky top-0 z-40 bg-white border-b border-gray-200 shadow-sm">
                <div className="px-4 py-3">
                  <div className="flex items-center space-x-3">
                    <Eye className="h-6 w-6 text-blue-600" />
                    <h1 className="text-xl font-bold text-gray-900">Spectator Dashboard</h1>
                    <Badge variant="secondary" className="bg-blue-100 text-blue-800">
                      {format(new Date(selectedDate), "MMM dd, yyyy")}
                    </Badge>
                  </div>
                </div>
              </div>

              {/* Desktop View */}
              <div className="hidden md:block p-6">
                {/* Top Level Tabs */}
                {renderTopLevelTabs()}

                <div className="bg-white border border-gray-200 rounded-2xl shadow-lg">
                  <div className="bg-gradient-to-r from-blue-600 to-indigo-700 p-6 text-white">
                    <h2 className="text-2xl font-bold mb-2">Spectator Overview</h2>
                    <p className="text-blue-100">Monitor delivery operations and loading activities</p>
                  </div>
                  
                  <div className="p-0">
                    <div className="space-y-6">
                      {/* Controls */}
                      <div className="sticky top-[56px] z-30 bg-white/95 backdrop-blur border-b border-gray-200 p-6">
                        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
                          <div className="flex items-center gap-3">
                            <div className="relative">
                              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                              <Input
                                placeholder="Search by DO number, client, vehicle..."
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
                                <Calendar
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
                        </div>
                      </div>
                      
                      {renderTabContent()}
                    </div>
                  </div>
                </div>
              </div>

              {/* Mobile View */}
              <div className="md:hidden bg-gradient-to-b from-white to-gray-50/50 min-h-screen">
                {/* Mobile Header */}
                <div className="sticky top-0 z-40 p-3 bg-white border-b border-gray-200">
                  <div className="flex flex-row gap-3 items-center">
                    <div className="relative flex-1">
                      <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                      <Input
                        placeholder="Search operations..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="pl-10 rounded-xl border-2 border-gray-200 bg-white"
                      />
                    </div>
                    <div className="flex-shrink-0">
                      <Popover open={isDatePickerOpen} onOpenChange={setIsDatePickerOpen}>
                        <PopoverTrigger asChild>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-10 min-w-[120px] rounded-xl border-2 border-gray-200"
                          >
                            <CalendarIcon className="mr-2 h-4 w-4" />
                            <span className="text-sm">
                              {selectedDate ? format(new Date(selectedDate), "MMM dd") : "Date"}
                            </span>
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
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
                    </div>
                  </div>

                  {/* Mobile Top Tabs - Show for all bottom tabs except stats */}
                  {activeBottomTab !== "stats" && (
                    <div className="flex items-center gap-1 mt-3 bg-gray-100 p-1 rounded-xl">
                      {[
                        { key: "all", label: "All", icon: Package },
                        { key: "unassigned", label: "Unassigned", icon: AlertTriangle },
                        { key: "assigned", label: "Assigned", icon: Users },
                        { key: "active", label: "Active", icon: PlayCircle },
                        { key: "completed", label: "Completed", icon: CheckCircle }
                      ].map((tab) => (
                        <button
                          key={tab.key}
                          onClick={() => setActiveTabWithUrl(tab.key)}
                          className={`flex flex-col items-center justify-center py-2 px-1 text-xs font-medium rounded-lg transition-all flex-1 ${
                            activeTab === tab.key ? "bg-white text-gray-900 shadow-sm" : "text-gray-600"
                          }`}
                        >
                          <tab.icon className="h-3 w-3 mb-1" />
                          <span className="text-[9px] font-medium">{tab.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Mobile Content */}
                <div className="overflow-y-auto pb-20" style={{ height: 'calc(100vh - 140px)' }}>
                  {renderTabContent()}
                </div>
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

export default function WarehouseSpectatorDashboard() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <WarehouseSpectatorDashboardContent />
    </Suspense>
  )
}
"use client"

import React, { useState, useEffect, useCallback } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Calendar } from "@/components/ui/calendar"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Search,
  Calendar as CalendarIcon,
  Eye,
  Activity,
  Users,
  MapPin,
  Package,
  Truck,
  // Clock,
  CheckCircle,
  AlertCircle,
  PlayCircle,
  // BarChart3,
  Target,
  // Weight,
  // Award,
  Filter,
  RefreshCw,
  // TrendingUp,
  Zap,
  // PieChart,
  // LineChart,
  Camera,
  // Coffee,
  // UserCheck,
  Building2,
  // Factory,
  // Boxes,
  // Timer,
  // TrendingDown,
  // Gauge,
  // Layers,
  // ArrowUp,
  // ArrowDown,
  // Minus,
  FileText,
  // ClipboardList,
  ChevronDown,
  ChevronRight,
  User,
  // Calendar as CalendarSmall,
  Package2,
  Loader2
} from "lucide-react"
import { format } from "date-fns"
import { dateUtils, cn } from "@/lib/utils"

// Import enhanced data fetcher and types
import { fetchEnhancedSpectatorDashboardData } from "@/utils/enhanced-spectator-data-fetcher"
import type { 
  // SpectatorDashboardStats, 
  DetailedOperation, 
  SpectatorViewMode, 
  SpectatorFilterStatus
} from "@/types/spectator-types"

export default function ComprehensiveDetailedSpectatorDashboard() {
  // Add custom mobile-optimized scrollbar styles
  React.useEffect(() => {
    const style = document.createElement('style')
    style.textContent = `
      .mobile-scrollbar-hide {
        -ms-overflow-style: none;
        scrollbar-width: none;
      }
      .mobile-scrollbar-hide::-webkit-scrollbar {
        display: none;
      }
      /* Mobile-optimized text sizes */
      @media (max-width: 640px) {
        .mobile-text-xs { font-size: 0.7rem; }
        .mobile-text-sm { font-size: 0.8rem; }
        .mobile-text-base { font-size: 0.9rem; }
        .mobile-text-lg { font-size: 1rem; }
        .mobile-text-xl { font-size: 1.1rem; }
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
  const [expandedOperations, setExpandedOperations] = useState<Set<number>>(new Set())

  // Additional detailed filters
  const [selectedClient, setSelectedClient] = useState<string>("all")
  const [selectedSupervisor, setSelectedSupervisor] = useState<string>("all")
  const [selectedBay, setSelectedBay] = useState<string>("all")
  const [selectedLoader, setSelectedLoader] = useState<string>("all")
  const [showOnlyDelayed, setShowOnlyDelayed] = useState(false)
  const [showOnlyHighPriority, setShowOnlyHighPriority] = useState(false)

  // Data states
  // const [dashboardStats, setDashboardStats] = useState<SpectatorDashboardStats | null>(null)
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
      console.log("🔍 [Comprehensive Spectator] Loading detailed data for:", selectedDate)

      const { stats, operations: fetchedOperations } = await fetchEnhancedSpectatorDashboardData(selectedDate)
      
      // setDashboardStats(stats)
      setOperations(fetchedOperations)

      console.log("✅ [Comprehensive Spectator] All data loaded successfully")
      console.log("📊 Stats:", stats)
      console.log("🔄 Operations:", fetchedOperations.length)
    } catch (err) {
      console.error("❌ [Comprehensive Spectator] Error loading data:", err)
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
    }, 30000)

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

  // Get unique filter options from operations
  const getFilterOptions = () => {
    const clients = [...new Set(operations.map(op => op.client).filter(Boolean))]
    const supervisors = [...new Set(operations.map(op => op.supervisor).filter(Boolean))]
    const bays = [...new Set(operations.map(op => op.bay).filter(Boolean))]
    const loaders = [...new Set(operations.flatMap(op => op.assignedLoaders.map(l => l.loaderName)).filter(Boolean))]

    return { clients, supervisors, bays, loaders }
  }

  // Comprehensive filter operations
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

    // Apply detailed filters
    if (selectedClient !== "all") {
      filtered = filtered.filter(op => op.client === selectedClient)
    }
    if (selectedSupervisor !== "all") {
      filtered = filtered.filter(op => op.supervisor === selectedSupervisor)
    }
    if (selectedBay !== "all") {
      filtered = filtered.filter(op => op.bay === selectedBay)
    }
    if (selectedLoader !== "all") {
      filtered = filtered.filter(op => 
        op.assignedLoaders.some(loader => loader.loaderName === selectedLoader)
      )
    }
    if (showOnlyDelayed) {
      filtered = filtered.filter(op => op.status === "delayed" || op.delayMinutes !== null && op.delayMinutes > 0)
    }
    if (showOnlyHighPriority) {
      filtered = filtered.filter(op => op.priority === "high")
    }

    // Apply search filter
    if (searchQuery) {
      filtered = filtered.filter(op =>
        op.doNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
        op.vehicle.toLowerCase().includes(searchQuery.toLowerCase()) ||
        op.client.toLowerCase().includes(searchQuery.toLowerCase()) ||
        op.supervisor.toLowerCase().includes(searchQuery.toLowerCase()) ||
        op.assignedLoaders.some(loader => loader.loaderName.toLowerCase().includes(searchQuery.toLowerCase()))
      )
    }

    return filtered
  }

  // Toggle operation expansion
  const toggleOperationExpansion = (operationId: number) => {
    const newExpanded = new Set(expandedOperations)
    if (newExpanded.has(operationId)) {
      newExpanded.delete(operationId)
    } else {
      newExpanded.add(operationId)
    }
    setExpandedOperations(newExpanded)
  }

  // Render comprehensive operation details
  const renderDetailedOperationCard = (operation: DetailedOperation) => {
    const isExpanded = expandedOperations.has(operation.id)
    
    const getStatusBadge = () => {
      switch (operation.status) {
        case "completed":
          return <Badge className="bg-green-100 text-green-700">✅ Completed</Badge>
        case "in-progress":
          return <Badge className="bg-orange-100 text-orange-700">⚡ Loading</Badge>
        case "delayed":
          return <Badge className="bg-red-100 text-red-700">⚠️ Delayed</Badge>
        case "not-picked":
          return <Badge className="bg-blue-100 text-blue-700">📋 Pending</Badge>
        default:
          return <Badge className="bg-gray-100 text-gray-700">❓ Unknown</Badge>
      }
    }

    const getPriorityBadge = () => {
      switch (operation.priority) {
        case "high":
          return <Badge className="bg-red-100 text-red-700">🔥 High</Badge>
        case "medium":
          return <Badge className="bg-yellow-100 text-yellow-700">⚡ Medium</Badge>
        case "low":
          return <Badge className="bg-green-100 text-green-700">✅ Low</Badge>
        default:
          return null
      }
    }

    return (
      <Card key={operation.id} className={cn(
        "border-l-4 hover:shadow-lg transition-all duration-200 mb-4",
        operation.status === "completed" ? "border-l-green-500" :
        operation.status === "in-progress" ? "border-l-orange-500" :
        operation.status === "delayed" ? "border-l-red-500" : "border-l-blue-500"
      )}>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <button
              onClick={() => toggleOperationExpansion(operation.id)}
              className="flex items-center space-x-2 hover:bg-gray-50 p-2 rounded-lg flex-1"
            >
              {isExpanded ? (
                <ChevronDown className="h-4 w-4 text-gray-500" />
              ) : (
                <ChevronRight className="h-4 w-4 text-gray-500" />
              )}
              <div className="flex-1 text-left">
                <div className="flex items-center space-x-3">
                  <span className="text-lg font-bold text-blue-600">{operation.doNumber}</span>
                  {getStatusBadge()}
                  {getPriorityBadge()}
                </div>
                <div className="flex items-center space-x-4 mt-1 text-sm text-gray-600">
                  <span className="flex items-center space-x-1">
                    <Truck className="h-3 w-3" />
                    <span>{operation.vehicle}</span>
                  </span>
                  <span className="flex items-center space-x-1">
                    <Building2 className="h-3 w-3" />
                    <span>{operation.client}</span>
                  </span>
                  <span className="flex items-center space-x-1">
                    <User className="h-3 w-3" />
                    <span>{operation.supervisor}</span>
                  </span>
                  {operation.bay && (
                    <span className="flex items-center space-x-1">
                      <MapPin className="h-3 w-3" />
                      <span>Bay {operation.bay}</span>
                    </span>
                  )}
                </div>
              </div>
            </button>
            
            <div className="text-right">
              <div className="text-2xl font-bold text-gray-900">{operation.progress}%</div>
              <div className="text-xs text-gray-500">
                {operation.completedTonnage}T / {operation.expectedTonnage}T
              </div>
              <div className="w-32 bg-gray-200 rounded-full h-2 mt-1">
                <div 
                  className={cn("h-2 rounded-full transition-all duration-300",
                    operation.progress >= 80 ? "bg-green-500" :
                    operation.progress >= 50 ? "bg-yellow-500" : "bg-red-500"
                  )}
                  style={{ width: `${operation.progress}%` }}
                ></div>
              </div>
            </div>
          </div>
        </CardHeader>

        {isExpanded && (
          <CardContent className="pt-0">
            {/* Timeline and Status Section - Mobile Optimized */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 mb-4 sm:mb-6">
              
              {/* DO Creation & Assignment - Mobile Optimized */}
              <Card className="bg-blue-50 border-blue-200">
                <CardHeader className="pb-2 px-3 py-2 sm:px-4 sm:py-3">
                  <CardTitle className="text-xs sm:text-sm flex items-center space-x-1 sm:space-x-2 mobile-text-sm">
                    <FileText className="h-3 w-3 sm:h-4 sm:w-4 text-blue-600 flex-shrink-0" />
                    <span className="truncate">DO Creation</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs mobile-text-xs space-y-1 sm:space-y-2 px-3 py-2 sm:px-4 sm:py-3">
                  <div className="flex justify-between items-center">
                    <span className="text-gray-600 text-xs mobile-text-xs">Created:</span>
                    <span className="font-medium text-xs mobile-text-xs text-right">
                      {operation.plannedStartTime ? 
                        format(new Date(operation.plannedStartTime), "MMM dd, HH:mm") : 
                        "N/A"
                      }
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-gray-600 text-xs mobile-text-xs">Assigned:</span>
                    <span className="font-medium text-xs mobile-text-xs text-right truncate max-w-[60%]">{operation.supervisor}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-gray-600 text-xs mobile-text-xs">Start:</span>
                    <span className="font-medium text-xs mobile-text-xs">
                      {operation.plannedStartTime ? 
                        format(new Date(operation.plannedStartTime), "HH:mm") : 
                        "N/A"
                      }
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-gray-600 text-xs mobile-text-xs">End:</span>
                    <span className="font-medium text-xs mobile-text-xs">
                      {operation.plannedEndTime ? 
                        format(new Date(operation.plannedEndTime), "HH:mm") : 
                        "N/A"
                      }
                    </span>
                  </div>
                </CardContent>
              </Card>

              {/* Loading Status - Mobile Optimized */}
              <Card className={cn("border-2",
                operation.status === "completed" ? "bg-green-50 border-green-200" :
                operation.status === "in-progress" ? "bg-orange-50 border-orange-200" :
                operation.status === "delayed" ? "bg-red-50 border-red-200" : "bg-gray-50 border-gray-200"
              )}>
                <CardHeader className="pb-2 px-3 py-2 sm:px-4 sm:py-3">
                  <CardTitle className="text-xs sm:text-sm flex items-center space-x-1 sm:space-x-2 mobile-text-sm">
                    <Activity className="h-3 w-3 sm:h-4 sm:w-4 flex-shrink-0" />
                    <span className="truncate">Status</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs mobile-text-xs space-y-1 sm:space-y-2 px-3 py-2 sm:px-4 sm:py-3">
                  <div className="flex justify-between">
                    <span className="text-gray-600">Current Status:</span>
                    <span className="font-medium">{operation.status.replace('-', ' ').toUpperCase()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Active Loaders:</span>
                    <span className="font-medium">{operation.activeLoaders}</span>
                  </div>
                  {operation.actualStartTime && (
                    <div className="flex justify-between">
                      <span className="text-gray-600">Started:</span>
                      <span className="font-medium">
                        {format(new Date(operation.actualStartTime), "HH:mm")}
                      </span>
                    </div>
                  )}
                  {operation.eta && (
                    <div className="flex justify-between">
                      <span className="text-gray-600">ETC:</span>
                      <span className="font-medium text-orange-600">{operation.eta}</span>
                    </div>
                  )}
                  {operation.actualEndTime && (
                    <div className="flex justify-between">
                      <span className="text-gray-600">Completed:</span>
                      <span className="font-medium text-green-600">
                        {format(new Date(operation.actualEndTime), "HH:mm")}
                      </span>
                    </div>
                  )}
                  {operation.duration && (
                    <div className="flex justify-between">
                      <span className="text-gray-600">Duration:</span>
                      <span className="font-medium">{Math.round(operation.duration / 60)}h {operation.duration % 60}m</span>
                    </div>
                  )}
                  {operation.delayMinutes && operation.delayMinutes > 0 && (
                    <div className="flex justify-between">
                      <span className="text-gray-600">Delay:</span>
                      <span className="font-medium text-red-600">+{operation.delayMinutes} min</span>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Performance Metrics - Mobile Optimized */}
              <Card className="bg-purple-50 border-purple-200">
                <CardHeader className="pb-2 px-3 py-2 sm:px-4 sm:py-3">
                  <CardTitle className="text-xs sm:text-sm flex items-center space-x-1 sm:space-x-2 mobile-text-sm">
                    <Target className="h-3 w-3 sm:h-4 sm:w-4 text-purple-600 flex-shrink-0" />
                    <span className="truncate">Performance</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs mobile-text-xs space-y-1 sm:space-y-2 px-3 py-2 sm:px-4 sm:py-3">
                  <div className="flex justify-between">
                    <span className="text-gray-600">Efficiency:</span>
                    <span className="font-medium">{operation.efficiency}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">On-Time Status:</span>
                    <span className={cn("font-medium",
                      operation.onTimeStatus === "on-time" ? "text-green-600" :
                      operation.onTimeStatus === "delayed" ? "text-red-600" : "text-blue-600"
                    )}>
                      {operation.onTimeStatus.replace('-', ' ').toUpperCase()}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Priority:</span>
                    <span className={cn("font-medium",
                      operation.priority === "high" ? "text-red-600" :
                      operation.priority === "medium" ? "text-yellow-600" : "text-green-600"
                    )}>
                      {operation.priority.toUpperCase()}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Tonnage:</span>
                    <span className="font-medium">
                      {operation.completedTonnage} / {operation.expectedTonnage}T
                    </span>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Assigned Loaders Section - Mobile Optimized */}
            {operation.assignedLoaders.length > 0 && (
              <div className="mb-4 sm:mb-6">
                <h4 className="text-xs sm:text-sm font-semibold text-gray-900 mb-2 sm:mb-3 flex items-center space-x-1 sm:space-x-2 mobile-text-sm">
                  <Users className="h-3 w-3 sm:h-4 sm:w-4 flex-shrink-0" />
                  <span>Loaders ({operation.assignedLoaders.length})</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3">
                  {operation.assignedLoaders.map((loader) => (
                    <Card key={loader.loaderId} className="bg-gray-50">
                      <CardContent className="p-2 sm:p-3">
                        <div className="flex items-center justify-between mb-1 sm:mb-2">
                          <span className="font-medium text-xs sm:text-sm mobile-text-xs truncate flex-1 mr-2">{loader.loaderName}</span>
                          <Badge className={cn("text-xs mobile-text-xs px-1 py-0.5",
                            loader.status === "active" ? "bg-green-100 text-green-700" :
                            loader.status === "paused" ? "bg-yellow-100 text-yellow-700" :
                            loader.status === "completed" ? "bg-blue-100 text-blue-700" :
                            "bg-gray-100 text-gray-700"
                          )}>
                            {loader.status}
                          </Badge>
                        </div>
                        <div className="text-xs mobile-text-xs space-y-1">
                          <div className="flex justify-between items-center">
                            <span className="text-gray-600">Contribution:</span>
                            <span className="font-medium">{loader.contributedTonnage}T</span>
                          </div>
                          <div className="flex justify-between items-center">
                            <span className="text-gray-600">Efficiency:</span>
                            <span className="font-medium">{loader.efficiency}%</span>
                          </div>
                          <div className="flex justify-between items-center">
                            <span className="text-gray-600">Assigned:</span>
                            <span className="font-medium">
                              {format(new Date(loader.assignedAt), "HH:mm")}
                            </span>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            )}

            {/* Products Section - Mobile Optimized */}
            {operation.products.length > 0 && (
              <div className="mb-4 sm:mb-6">
                <h4 className="text-xs sm:text-sm font-semibold text-gray-900 mb-2 sm:mb-3 flex items-center space-x-1 sm:space-x-2 mobile-text-sm">
                  <Package2 className="h-3 w-3 sm:h-4 sm:w-4 flex-shrink-0" />
                  <span>Products ({operation.products.length})</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">
                  {operation.products.map((product) => (
                    <Card key={product.productId} className="bg-blue-50">
                      <CardContent className="p-3">
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-medium text-sm">{product.productName}</span>
                          <Badge className="text-xs bg-blue-100 text-blue-700">
                            {product.productCode}
                          </Badge>
                        </div>
                        <div className="text-xs space-y-1">
                          <div className="flex justify-between">
                            <span className="text-gray-600">Expected:</span>
                            <span className="font-medium">{product.expectedQuantity} {product.unit}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-gray-600">Completed:</span>
                            <span className="font-medium">{product.completedQuantity} {product.unit}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-gray-600">Progress:</span>
                            <span className="font-medium">{product.progress}%</span>
                          </div>
                          <div className="w-full bg-gray-200 rounded-full h-1.5 mt-1">
                            <div 
                              className="bg-blue-500 h-1.5 rounded-full transition-all duration-300" 
                              style={{ width: `${product.progress}%` }}
                            ></div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            )}

            {/* Recent Activities Section */}
            {operation.recentActivities.length > 0 && (
              <div className="mb-6">
                <h4 className="text-sm font-semibold text-gray-900 mb-3 flex items-center space-x-2">
                  <Activity className="h-4 w-4" />
                  <span>Recent Activities ({operation.recentActivities.length})</span>
                </h4>
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {operation.recentActivities.map((activity) => (
                    <div key={activity.id} className="flex items-center space-x-3 p-2 bg-gray-50 rounded-lg">
                      <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-medium">{activity.loaderName}</span>
                          <span className="text-xs text-gray-500">
                            {format(new Date(activity.activityTime), "HH:mm")}
                          </span>
                        </div>
                        <div className="text-xs text-gray-600">{activity.activityType}</div>
                        {activity.notes && (
                          <div className="text-xs text-gray-500 italic">{activity.notes}</div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Loading Snapshots */}
            {operation.loadingSnapshots.length > 0 && (
              <div className="mb-4">
                <h4 className="text-sm font-semibold text-gray-900 mb-3 flex items-center space-x-2">
                  <Camera className="h-4 w-4" />
                  <span>Loading Snapshots ({operation.loadingSnapshots.length})</span>
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  {operation.loadingSnapshots.slice(0, 6).map((snapshot) => (
                    <div key={snapshot.id} className="bg-green-50 p-2 rounded-lg text-xs">
                      <div className="font-medium">{snapshot.productName}</div>
                      <div className="text-gray-600">Qty: {snapshot.quantity}</div>
                      <div className="text-gray-500">
                        {format(new Date(snapshot.snapshotTime), "HH:mm")}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex space-x-2 pt-3 border-t">
              <Button
                variant="outline"
                size="sm"
                onClick={() => router.push(`/do-details/${operation.id}`)}
                className="text-blue-600 border-blue-200 hover:bg-blue-50"
              >
                <FileText className="h-3 w-3 mr-1" />
                View Details
              </Button>
              {operation.status === "in-progress" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => router.push(`/loading-timer?id=${operation.id}`)}
                  className="text-orange-600 border-orange-200 hover:bg-orange-50"
                >
                  <PlayCircle className="h-3 w-3 mr-1" />
                  Live Progress
                </Button>
              )}
              {operation.status === "completed" && (
                <Button
                  variant="outline"
                  size="sm"
                  className="text-green-600 border-green-200 hover:bg-green-50"
                >
                  <CheckCircle className="h-3 w-3 mr-1" />
                  Completed
                </Button>
              )}
            </div>
          </CardContent>
        )}
      </Card>
    )
  }

  // Render comprehensive operations view
  const renderComprehensiveOperationsView = () => {
    const filteredOps = getFilteredOperations()
    const { clients, supervisors, bays, loaders } = getFilterOptions()

    return (
      <div className="space-y-4">
        {/* Advanced Filters */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center space-x-2">
              <Filter className="h-4 w-4" />
              <span>Advanced Filters</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {/* Client Filter */}
              <select
                value={selectedClient}
                onChange={(e) => setSelectedClient(e.target.value)}
                className="text-xs border border-gray-300 rounded-lg px-2 py-1.5 bg-white focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">All Clients</option>
                {clients.map((client) => (
                  <option key={client || 'unknown'} value={client || 'unknown'}>{client}</option>
                ))}
              </select>

              {/* Supervisor Filter */}
              <select
                value={selectedSupervisor}
                onChange={(e) => setSelectedSupervisor(e.target.value)}
                className="text-xs border border-gray-300 rounded-lg px-2 py-1.5 bg-white focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">All Supervisors</option>
                {supervisors.map((supervisor) => (
                  <option key={supervisor || 'unknown'} value={supervisor || 'unknown'}>{supervisor}</option>
                ))}
              </select>

              {/* Bay Filter */}
              <select
                value={selectedBay}
                onChange={(e) => setSelectedBay(e.target.value)}
                className="text-xs border border-gray-300 rounded-lg px-2 py-1.5 bg-white focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">All Bays</option>
                {bays.map((bay) => (
                  <option key={bay || 'unknown'} value={bay || 'unknown'}>Bay {bay}</option>
                ))}
              </select>

              {/* Loader Filter */}
              <select
                value={selectedLoader}
                onChange={(e) => setSelectedLoader(e.target.value)}
                className="text-xs border border-gray-300 rounded-lg px-2 py-1.5 bg-white focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">All Loaders</option>
                {loaders.map((loader) => (
                  <option key={loader || 'unknown'} value={loader || 'unknown'}>{loader}</option>
                ))}
              </select>

              {/* Special Filters */}
              <label className="flex items-center space-x-1">
                <input
                  type="checkbox"
                  checked={showOnlyDelayed}
                  onChange={(e) => setShowOnlyDelayed(e.target.checked)}
                  className="rounded"
                />
                <span className="text-xs">Delayed Only</span>
              </label>

              <label className="flex items-center space-x-1">
                <input
                  type="checkbox"
                  checked={showOnlyHighPriority}
                  onChange={(e) => setShowOnlyHighPriority(e.target.checked)}
                  className="rounded"
                />
                <span className="text-xs">High Priority</span>
              </label>
            </div>
          </CardContent>
        </Card>

        {/* Operations Summary */}
        <Card>
          <CardContent className="p-4">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-center">
              <div>
                <div className="text-2xl font-bold text-blue-600">{filteredOps.length}</div>
                <div className="text-xs text-gray-600">Total Operations</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-orange-600">
                  {filteredOps.filter(op => op.status === "in-progress").length}
                </div>
                <div className="text-xs text-gray-600">Active</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-green-600">
                  {filteredOps.filter(op => op.status === "completed").length}
                </div>
                <div className="text-xs text-gray-600">Completed</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-red-600">
                  {filteredOps.filter(op => op.status === "delayed").length}
                </div>
                <div className="text-xs text-gray-600">Delayed</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-gray-600">
                  {filteredOps.filter(op => op.status === "not-picked").length}
                </div>
                <div className="text-xs text-gray-600">Pending</div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Operations List */}
        {filteredOps.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center text-gray-500">
              <Package className="h-12 w-12 mx-auto mb-4 text-gray-300" />
              <p className="text-lg font-medium mb-2">No operations found</p>
              <p className="text-sm">Try adjusting your filters or search query</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {filteredOps.map(renderDetailedOperationCard)}
          </div>
        )}
      </div>
    )
  }

  // Main render function
  const renderViewContent = () => {
    switch (viewMode) {
      case "operations":
        return renderComprehensiveOperationsView()
      default:
        return renderComprehensiveOperationsView() // Default to operations view for now
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-screen bg-gray-50">
        <div className="text-center">
          <Loader2 className="animate-spin h-8 w-8 text-blue-600 mx-auto mb-4" />
          <p className="text-gray-500">Loading comprehensive spectator dashboard...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex justify-center items-center min-h-screen bg-gray-50">
        <Card className="max-w-md">
          <CardContent className="p-8 text-center">
            <AlertCircle className="h-12 w-12 text-red-600 mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-gray-800 mb-2">Error Loading Data</h3>
            <p className="text-gray-500 text-sm mb-4">{error}</p>
            <Button onClick={fetchAllData} variant="outline">
              <RefreshCw className="h-4 w-4 mr-2" />
              Retry
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header - Mobile Optimized */}
      <div className="bg-white border-b border-gray-200 px-3 sm:px-4 py-3 sm:py-4 sticky top-0 z-20 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between space-y-2 sm:space-y-3 lg:space-y-0">
          <div className="flex items-center space-x-2 sm:space-x-3">
            <Eye className="h-5 w-5 sm:h-6 sm:w-6 text-blue-600 flex-shrink-0" />
            <h1 className="text-lg sm:text-xl font-bold text-gray-900 mobile-text-lg truncate">Spectator Dashboard</h1>
            <Badge variant="secondary" className="bg-blue-100 text-blue-800 text-xs sm:text-sm hidden sm:inline-flex">
              {format(new Date(selectedDate), "MMM dd, yyyy")}
            </Badge>
            <Badge variant="secondary" className="bg-blue-100 text-blue-800 text-xs sm:hidden">
              {format(new Date(selectedDate), "MMM dd")}
            </Badge>
          </div>
          
          <div className="flex items-center space-x-2 sm:space-x-3">
            {/* Auto-refresh toggle */}
            <Button
              onClick={() => setAutoRefresh(!autoRefresh)}
              variant={autoRefresh ? "default" : "outline"}
              size="sm"
              className="hidden sm:flex"
            >
              <Zap className="h-4 w-4 mr-2" />
              {autoRefresh ? "Live" : "Paused"}
            </Button>
            
            {/* Mobile auto-refresh */}
            <Button
              onClick={() => setAutoRefresh(!autoRefresh)}
              variant={autoRefresh ? "default" : "outline"}
              size="sm"
              className="sm:hidden p-2"
            >
              <Zap className="h-4 w-4" />
            </Button>
            
            {/* Manual refresh */}
            <Button onClick={fetchAllData} variant="outline" size="sm" className="p-2">
              <RefreshCw className="h-4 w-4" />
            </Button>

            {/* Date picker - Desktop */}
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

            {/* Date picker - Mobile */}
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

        {/* Search and Status Filter - Mobile Optimized */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center space-y-2 sm:space-y-0 sm:space-x-3 mt-3 sm:mt-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-3 w-3 sm:h-4 sm:w-4 text-gray-400" />
            <Input
              placeholder="Search operations, vehicles, clients..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 sm:pl-10 text-sm sm:text-base rounded-lg border-gray-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 mobile-text-sm"
            />
          </div>
          
          <select
            value={filterStatus}
            onChange={(e) => {
              const newFilter = e.target.value as SpectatorFilterStatus
              setFilterStatus(newFilter)
              updateUrlParams({ filter: newFilter })
            }}
            className="text-sm sm:text-base border border-gray-300 rounded-lg px-2 sm:px-3 py-2 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 mobile-text-sm"
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="completed">Completed</option>
            <option value="delayed">Delayed</option>
            <option value="pending">Pending</option>
          </select>
        </div>
      </div>

      {/* Content - Mobile Optimized */}
      <div className="p-3 sm:p-4 lg:p-6 pb-20 sm:pb-6">
        {renderViewContent()}
      </div>

      {/* Mobile Bottom Navigation - Similar to warehouse incharge */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-lg border-t border-gray-200/50 px-2 py-2 shadow-2xl z-50">
        <div className="flex justify-around items-center max-w-full mx-auto">
          <button
            onClick={() => setAutoRefresh(!autoRefresh)}
            className={cn(
              "flex flex-col items-center py-2 px-3 rounded-xl transition-all duration-300 min-w-[60px]",
              autoRefresh
                ? "bg-gradient-to-t from-green-500 to-green-600 text-white shadow-lg"
                : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
            )}
          >
            <Zap className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">{autoRefresh ? "Live" : "Refresh"}</span>
          </button>
          
          <button
            onClick={fetchAllData}
            className="flex flex-col items-center py-2 px-3 rounded-xl transition-all duration-300 min-w-[60px] text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          >
            <RefreshCw className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">Update</span>
          </button>
          
          <Popover>
            <PopoverTrigger asChild>
              <button className="flex flex-col items-center py-2 px-3 rounded-xl transition-all duration-300 min-w-[60px] text-gray-500 hover:text-gray-700 hover:bg-gray-100">
                <CalendarIcon className="h-4 w-4 mb-1" />
                <span className="text-[10px] font-medium">Date</span>
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="center">
              <Calendar
                mode="single"
                selected={date}
                onSelect={handleDateChange}
                initialFocus
              />
            </PopoverContent>
          </Popover>
          
          <button
            onClick={() => {
              setSelectedClient("all")
              setSelectedSupervisor("all")
              setSelectedBay("all")
              setSelectedLoader("all")
              setShowOnlyDelayed(false)
              setShowOnlyHighPriority(false)
              setSearchQuery("")
              setFilterStatus("all")
            }}
            className="flex flex-col items-center py-2 px-3 rounded-xl transition-all duration-300 min-w-[60px] text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          >
            <Filter className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">Clear</span>
          </button>
        </div>
      </div>
    </div>
  )
}
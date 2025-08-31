"use client"

import type React from "react"

import { useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Calendar } from "@/components/ui/calendar"
import {
  Truck,
  Users,
  User,
  Package,
  Activity,
  MapPin,
  AlertCircle,
  Timer,
  TrendingUp,
  Gauge,
  Weight,
  Clock,
  FileText,
  CheckCircle,
  CalendarIcon,
  RefreshCw,
} from "lucide-react"
import { warehouseRealtimeFetcher } from "@/utils/warehouse-realtime-fetcher"
import type { BayTaskData } from "@/types/bay-types"
import { format } from "date-fns"
import { dateUtils, cn } from "@/lib/utils"

interface WarehouseLayoutSpectatorProps {
  selectedDate?: string // Make it optional since we'll handle it internally
}

interface OverallStats {
  totalBays: number
  activeBays: number
  totalVehicles: number
  totalDO: number
  unassignedDO: number
  pendingDO: number
  activeDO: number
  completedDO: number
  totalTonnage: number
  completedTonnage: number
  efficiency: number
  avgLoadingTime: number
}

function FitToViewport({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-screen w-screen overflow-x-hidden overflow-y-auto">
      <div className="h-full w-full">{children}</div>
    </div>
  )
}

export default function WarehouseLayoutSpectator({ selectedDate: propSelectedDate }: WarehouseLayoutSpectatorProps) {
  const router = useRouter()
  const searchParams = useSearchParams()

  // State management with URL parameter integration
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    // Priority: prop > URL param > today's date
    if (propSelectedDate) return propSelectedDate
    const urlDate = searchParams.get('date')
    if (urlDate) return urlDate
    return dateUtils.getCurrentLocalDate()
  })
  const [date, setDate] = useState<Date>(new Date(selectedDate))
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false)

  const [bayData, setBayData] = useState<BayTaskData[]>([])
  const [overallStats, setOverallStats] = useState<OverallStats>({
    totalBays: 0,
    activeBays: 0,
    totalVehicles: 0,
    totalDO: 0,
    unassignedDO: 0,
    pendingDO: 0,
    activeDO: 0,
    completedDO: 0,
    totalTonnage: 0,
    completedTonnage: 0,
    efficiency: 0,
    avgLoadingTime: 0,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [compact, setCompact] = useState(false)
  const [ultraCompact, setUltraCompact] = useState(false)

  // URL parameter management
  const updateUrlParams = (updates: { date?: string }) => {
    const newParams = new URLSearchParams(searchParams)
    
    if (updates.date !== undefined) newParams.set('date', updates.date)
    
    router.replace(`?${newParams.toString()}`, { scroll: false })
  }

  // Date change handler
  const handleDateChange = (newDate: Date | undefined) => {
    if (!newDate) return
    
    const dateString = dateUtils.dateToLocalString(newDate)
    console.log("📅 Date changed to:", dateString)
    setDate(newDate)
    setSelectedDate(dateString)
    setIsDatePickerOpen(false)
    updateUrlParams({ date: dateString })
  }

  // Manual refresh function
  const handleRefresh = () => {
    warehouseRealtimeFetcher.setDate(selectedDate)
  }

  // Create array of 10 bays (Bay 1 to Bay 10)
  const allBays = Array.from({ length: 10 }, (_, i) => `Bay ${i + 1}`)

  // Initialize URL parameters if no date is set
  useEffect(() => {
    const urlDate = searchParams.get('date')
    if (!urlDate && !propSelectedDate) {
      // Set today's date in URL if not already set
      updateUrlParams({ date: selectedDate })
    }
  }, []) // Run only once on mount

  useEffect(() => {
    setLoading(true)
    setError(null)

    console.log("🔍 Setting up real-time warehouse data for date:", selectedDate)

    // Subscribe to real-time updates with the selected date
    const unsubscribe = warehouseRealtimeFetcher.addListener((realtimeData) => {
      console.log("✅ Real-time warehouse data received for date:", selectedDate, realtimeData)

      setBayData(realtimeData.activeBays)

      // Calculate DO statistics from bay data
      const activeBays = realtimeData.activeBays.filter((bay) => bay.is_active)
      const totalDO = activeBays.length
      const activeDO = activeBays.filter((bay) => bay.current_task?.status === "in_progress").length
      const completedDO = activeBays.filter((bay) => bay.current_task?.status === "completed").length
      const pendingDO = activeBays.filter((bay) => bay.current_task?.status === "pending").length
      const unassignedDO = Math.max(0, totalDO - activeDO - completedDO - pendingDO)

      // Update overall statistics from real-time data
      setOverallStats({
        totalBays: realtimeData.totalBays,
        activeBays: activeBays.length,
        totalVehicles: realtimeData.totalActiveVehicles,
        totalDO,
        unassignedDO,
        pendingDO,
        activeDO,
        completedDO,
        totalTonnage: realtimeData.totalTonnagePlanned,
        completedTonnage: realtimeData.totalTonnageCompleted,
        efficiency: realtimeData.overallProgress,
        avgLoadingTime:
          activeBays.reduce((sum, bay) => sum + (bay.avg_loading_time || 0), 0) / Math.max(activeBays.length, 1),
      })

      setLoading(false)
    }, selectedDate) // Pass the selected date to the addListener method

    // Cleanup subscription on unmount or date change
    return () => {
      unsubscribe()
    }
  }, [selectedDate])

  useEffect(() => {
    const computeCompact = () => {
      const h = typeof window !== "undefined" ? window.innerHeight : 0
      const w = typeof window !== "undefined" ? window.innerWidth : 0
      setCompact(h < 950 || w < 1500)
      setUltraCompact(h < 820 || w < 1280)
    }
    computeCompact()
    window.addEventListener("resize", computeCompact)
    return () => window.removeEventListener("resize", computeCompact)
  }, [])

  // Add cleanup on component unmount
  useEffect(() => {
    return () => {
      // Cleanup the entire realtime fetcher if this is the last component using it
      console.log("🧹 Cleaning up warehouse realtime subscriptions")
    }
  }, [])

  const getBayData = (bayNumber: string): BayTaskData | null => {
    // Try exact match first
    let foundBay = bayData.find((bay) => bay.bay_number === bayNumber)

    // If not found, try matching just the number part
    if (!foundBay) {
      const bayNum = bayNumber.replace(/\D/g, "") // Extract just the number
      foundBay = bayData.find((bay) => {
        const dbBayNum = bay.bay_number?.replace(/\D/g, "")
        return dbBayNum === bayNum
      })
    }

    // If still not found, try case-insensitive match
    if (!foundBay) {
      foundBay = bayData.find((bay) => bay.bay_number?.toLowerCase() === bayNumber.toLowerCase())
    }

    console.log(`🔍 Looking for bay ${bayNumber}, found:`, foundBay?.bay_number || "None")
    return foundBay || null
  }

  const getBayStatus = (bay: BayTaskData | null) => {
    if (!bay || !bay.current_task) {
      return { status: "empty", color: "bg-gray-100 border-gray-300", textColor: "text-gray-500" }
    }

    // Calculate timing status for color coding
    const now = new Date()
    const startTime = bay.current_task.loading_start_time
      ? new Date(`2000-01-01T${bay.current_task.loading_start_time}`)
      : null
    const plannedEndTime = bay.current_task.planned_end_time
      ? new Date(`2000-01-01T${bay.current_task.planned_end_time}`)
      : null
    const currentTime = new Date(
      `2000-01-01T${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}:${now.getSeconds().toString().padStart(2, "0")}`,
    )

    let timingStatus = "on_time" // default
    if (plannedEndTime && currentTime) {
      // const timeDiff = plannedEndTime.getTime() - currentTime.getTime()
      const progress = bay.current_task.progress || 0
      const expectedProgress =
        startTime && currentTime
          ? Math.min(
              100,
              ((currentTime.getTime() - startTime.getTime()) / (plannedEndTime.getTime() - startTime.getTime())) * 100,
            )
          : 0

      if (progress < expectedProgress - 10) {
        timingStatus = "late"
      } else if (progress < expectedProgress - 5) {
        timingStatus = "slow"
      } else {
        timingStatus = "on_time"
      }
    }

    // Base status on task status
    let baseStatus = "empty"
    switch (bay.current_task.status) {
      case "in_progress":
        baseStatus = "active"
        break
      case "completed":
        baseStatus = "completed"
        break
      case "pending":
        baseStatus = "pending"
        break
      default:
        baseStatus = "empty"
    }

    // Apply color coding based on timing status
    let color, textColor
    if (baseStatus === "empty") {
      color = "bg-gray-100 border-gray-300"
      textColor = "text-gray-500"
    } else if (timingStatus === "late") {
      color = "bg-red-50 border-red-300"
      textColor = "text-red-700"
    } else if (timingStatus === "slow") {
      color = "bg-orange-50 border-orange-300"
      textColor = "text-orange-700"
    } else {
      // on_time
      color = "bg-green-50 border-green-300"
      textColor = "text-green-700"
    }

    return { status: baseStatus, color, textColor, timingStatus }
  }

  const formatTime = (timeString: string | null) => {
    if (!timeString) return "N/A"
    try {
      const time = new Date(`2000-01-01T${timeString}`)
      return format(time, "HH:mm")
    } catch {
      return timeString
    }
  }

  const calculateETC = (bay: BayTaskData | null) => {
    if (!bay?.current_task) return "N/A"

    const progress = bay.current_task.progress || 0
    if (progress >= 100) return "Completed"

    const startTime = bay.current_task.loading_start_time
    const plannedEndTime = bay.current_task.planned_end_time

    if (!startTime || !plannedEndTime) return "N/A"

    try {
      const start = new Date(`2000-01-01T${startTime}`)
      const plannedEnd = new Date(`2000-01-01T${plannedEndTime}`)
      const now = new Date()
      const currentTime = new Date(
        `2000-01-01T${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}:${now.getSeconds().toString().padStart(2, "0")}`,
      )

      if (progress === 0) {
        return format(plannedEnd, "HH:mm")
      }

      const elapsed = currentTime.getTime() - start.getTime()
      const totalTime = plannedEnd.getTime() - start.getTime()
      const remainingTime = totalTime - elapsed

      if (remainingTime <= 0) return "Overdue"

      const etcTime = new Date(start.getTime() + totalTime)
      return format(etcTime, "HH:mm")
    } catch {
      return "N/A"
    }
  }

  const renderBayBox = (bayNumber: string) => {
    const bay = getBayData(bayNumber)
    const { status, color, textColor } = getBayStatus(bay)
    const etc = calculateETC(bay)

    return (
      <Card
        key={bayNumber}
        className={`${color} border-2 transition-all duration-200 hover:shadow-md h-auto flex flex-col`}
      >
        <CardHeader className={`${compact ? "pb-1" : "pb-2"} p-2`}>
          <CardTitle
            className={`${compact ? "text-xs" : "text-sm"} font-bold ${textColor} flex items-center justify-between`}
          >
            <span className="flex items-center gap-1">
              <MapPin className={`${compact ? "h-3 w-3" : "h-4 w-4"}`} />
              {bayNumber}
            </span>
            {bay?.current_task && (
              <Badge
                variant={status === "active" ? "default" : status === "completed" ? "secondary" : "outline"}
                className={`${compact ? "text-xs" : "text-xs"} px-1 py-0.5`}
              >
                {status}
              </Badge>
            )}
          </CardTitle>
        </CardHeader>

        <CardContent className="p-2 pt-0 flex-1 min-h-0 flex flex-col leading-tight">
          {bay?.current_task ? (
            <>
              <div className={`${textColor} grid grid-cols-1 md:grid-cols-2 gap-2 overflow-visible min-h-0 pr-1`}>
                {/* Vehicle, DO, Client + Timing in left column */}
                <div className="space-y-1.5">
                  {/* Vehicle & DO Info */}
                  <div>
                    <div className="flex items-center gap-1 mb-1">
                      <Truck className="h-3 w-3" />
                      <span className="text-xs font-medium truncate">{bay.current_task.vehicle_no || "N/A"}</span>
                    </div>
                    <div className="text-xs opacity-75 break-words">DO: {bay.current_task.do_number || "N/A"}</div>
                    <div className="text-xs opacity-75 break-words">
                      Client: {bay.current_task.client_name || "N/A"}
                    </div>
                  </div>

                  {/* Timing Information */}
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      <span className="text-xs">Start: {formatTime(bay.current_task.loading_start_time)}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Timer className="h-3 w-3" />
                      <span className="text-xs">ETC: {etc}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Activity className="h-3 w-3" />
                      <span className="text-xs">Active: {bay.current_task.active_loaders_count || 0}h</span>
                    </div>
                  </div>
                </div>

                {/* Supervisor + Loaders in right column */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1">
                    <User className="h-3 w-3" />
                    <span className="text-xs truncate">{bay.current_task.supervisor_name || "Unassigned"}</span>
                  </div>

                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1">
                      <Users className="h-3 w-3" />
                      <span className="text-xs">{bay.current_task.active_loaders_count || 0} Loaders Active</span>
                    </div>

                    {bay.current_task.assigned_loaders && bay.current_task.assigned_loaders.length > 0 && (
                      <div className="text-xs opacity-75 space-y-0.5 max-h-24 overflow-auto pr-1">
                        {bay.current_task.assigned_loaders.map((loader, idx) => (
                          <div key={idx} className="flex items-center justify-between">
                            <span className="truncate">{loader.name}</span>
                            <Badge
                              variant={loader.status === "busy" ? "default" : "outline"}
                              className="text-xs h-3 px-1"
                            >
                              {loader.status}
                            </Badge>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Progress pinned at bottom of card */}
              <div className="pt-2 mt-2">
                <div className={`${textColor} text-xs flex items-center justify-between mb-1`}>
                  <span>Progress</span>
                  <span className="font-medium">{Math.round(bay.current_task.progress || 0)}%</span>
                </div>
                <Progress value={bay.current_task.progress || 0} className="h-2 mb-1" />
                <div className={`${textColor} text-xs opacity-75 flex justify-between`}>
                  <span>{bay.current_task.completed_tonnage?.toFixed(1) || 0}T</span>
                  <span>{bay.current_task.total_tonnage?.toFixed(1) || 0}T</span>
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-gray-400">
              <Package className="h-5 w-5 mb-1 opacity-50" />
              <span className="text-xs font-medium">Empty Bay</span>
              <span className="text-xs opacity-75">No active loading</span>
            </div>
          )}
        </CardContent>
      </Card>
    )
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center h-96">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-500 font-medium">Loading warehouse layout...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <Card className="p-8 text-center">
        <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
        <h3 className={`${compact ? "text-sm" : "text-base"} font-semibold text-gray-900 mb-2`}>
          Error Loading Warehouse Data
        </h3>
        <p className={`${compact ? "text-xs" : "text-sm"} text-gray-600`}>{error}</p>
      </Card>
    )
  }

  return (
    <FitToViewport>
      <div className="bg-gray-50 w-full">
        {/* Header with Date Picker */}
        <div className="bg-white border-b border-gray-200 px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <h1 className="text-lg font-semibold text-gray-900">Warehouse Layout Spectator</h1>
              <div className="flex items-center space-x-2">
                <span className="inline-flex items-center gap-1.5 text-green-700 text-sm font-medium bg-green-50 px-2 py-1 rounded-md">
                  <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                  Live Data
                </span>
              </div>
            </div>
            
            <div className="flex items-center space-x-3">
              {/* Manual Refresh Button */}
              <Button
                onClick={handleRefresh}
                variant="outline"
                size="sm"
                className="h-9"
              >
                <RefreshCw className="h-4 w-4 mr-2" />
                Refresh
              </Button>

              {/* Date Picker */}
              <Popover open={isDatePickerOpen} onOpenChange={setIsDatePickerOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      "h-9 min-w-[140px] justify-start text-left font-normal",
                      !date && "text-muted-foreground"
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {date ? format(date, "MMM dd, yyyy") : <span>Pick a date</span>}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="end">
                  <Calendar
                    mode="single"
                    selected={date}
                    onSelect={handleDateChange}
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

        {/* Main layout container */}
        <div className="flex w-full">
          {/* Left Dashboard Panel - now denser and narrower in ultraCompact */}
          <div
            className={`shrink-0 bg-gradient-to-br from-slate-50 to-blue-50 border-r border-gray-200 flex flex-col min-h-0 overflow-y-auto overflow-x-hidden
              ${
                ultraCompact
                  ? "w-36 sm:w-40 md:w-44 lg:w-48 xl:w-52 p-1.5"
                  : compact
                    ? "w-40 sm:w-44 md:w-48 lg:w-52 xl:w-56 p-1.5"
                    : "w-44 sm:w-48 md:w-52 lg:w-56 xl:w-60 p-2"
              }`}
          >
            <div className="bg-white rounded-md border border-gray-100 px-2 py-1 mb-1.5 flex items-center justify-between">
              <div className="inline-flex items-center gap-1 text-green-700 text-xs font-medium">
                <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" />
                Live
              </div>
              <div className="text-xs text-gray-700">{format(new Date(selectedDate), "MMM dd, yyyy")}</div>
            </div>

            {/* DO Statistics - Compact */}
            <div className={`bg-white rounded-lg shadow-sm border border-gray-100 p-2 ${compact ? "mb-1.5" : "mb-2"}`}>
              <div className="flex items-center gap-2 mb-2">
                <div className="p-1 bg-blue-50 rounded">
                  <FileText className={`${compact ? "h-3 w-3" : "h-4 w-4"} text-blue-600`} />
                </div>
                <div>
                  <h3 className={`${compact ? "text-xs" : "text-sm"} font-semibold text-gray-900`}>Delivery Orders</h3>
                  <p className={`${compact ? "text-xs" : "text-xs"} text-gray-500`}>Status overview</p>
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between items-center py-1 border-b border-gray-100">
                  <div className="flex items-center gap-1">
                    <FileText className={`${compact ? "h-3 w-3" : "h-3 w-3"} text-gray-400`} />
                    <span className={`${compact ? "text-xs" : "text-sm"} text-gray-600`}>Total DO</span>
                  </div>
                  <span className={`${compact ? "text-sm" : "text-base"} font-bold text-blue-900`}>
                    {overallStats.totalDO}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-gray-100">
                  <div className="flex items-center gap-1">
                    <AlertCircle className={`${compact ? "h-3 w-3" : "h-3 w-3"} text-gray-400`} />
                    <span className={`${compact ? "text-xs" : "text-sm"} text-gray-600`}>Unassigned</span>
                  </div>
                  <span className={`${compact ? "text-xs" : "text-sm"} font-medium text-gray-900`}>
                    {overallStats.unassignedDO}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-gray-100">
                  <div className="flex items-center gap-1">
                    <Clock className={`${compact ? "h-3 w-3" : "h-3 w-3"} text-orange-400`} />
                    <span className={`${compact ? "text-xs" : "text-sm"} text-gray-600`}>Pending</span>
                  </div>
                  <span className={`${compact ? "text-xs" : "text-sm"} font-medium text-orange-600`}>
                    {overallStats.pendingDO}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-gray-100">
                  <div className="flex items-center gap-1">
                    <Activity className={`${compact ? "h-3 w-3" : "h-3 w-3"} text-blue-400`} />
                    <span className={`${compact ? "text-xs" : "text-sm"} text-gray-600`}>Active</span>
                  </div>
                  <span className={`${compact ? "text-xs" : "text-sm"} font-medium text-blue-600`}>
                    {overallStats.activeDO}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1">
                  <div className="flex items-center gap-1">
                    <CheckCircle className={`${compact ? "h-3 w-3" : "h-3 w-3"} text-green-400`} />
                    <span className={`${compact ? "text-xs" : "text-sm"} text-gray-600`}>Completed</span>
                  </div>
                  <span className={`${compact ? "text-xs" : "text-sm"} font-medium text-green-600`}>
                    {overallStats.completedDO}
                  </span>
                </div>
              </div>
            </div>

            {/* Tonnage Progress - Compact */}
            <div className={`bg-white rounded-lg shadow-sm border border-gray-100 p-2 ${compact ? "mb-1.5" : "mb-2"}`}>
              <div className="flex items-center gap-2 mb-2">
                <div className="p-1 bg-indigo-50 rounded">
                  <Weight className={`${compact ? "h-3 w-3" : "h-4 w-4"} text-indigo-600`} />
                </div>
                <div>
                  <h3 className={`${compact ? "text-xs" : "text-sm"} font-semibold text-gray-900`}>Tonnage Progress</h3>
                  <p className={`${compact ? "text-xs" : "text-xs"} text-gray-500`}>Loading status</p>
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <span className={`${compact ? "text-xs" : "text-sm"} text-gray-600`}>Completed</span>
                  <span className={`${compact ? "text-sm" : "text-base"} font-bold text-indigo-900 mb-0.5`}>
                    {overallStats.completedTonnage.toFixed(1)}T
                  </span>
                </div>
                <div className="space-y-1">
                  <Progress value={overallStats.efficiency} className="h-1.5" />
                  <div className="flex justify-between text-xs text-gray-500">
                    <span>{overallStats.efficiency.toFixed(1)}%</span>
                    <span>{overallStats.totalTonnage.toFixed(1)}T</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Key Metrics Grid - Compact */}
            <div className={`grid grid-cols-2 gap-2 ${compact ? "mb-1.5" : "mb-2"}`}>
              <div className="bg-white rounded-lg p-2 shadow-sm border border-gray-100">
                <div className="flex items-center justify-between mb-2">
                  <div className="p-1 bg-blue-50 rounded">
                    <MapPin className={`${compact ? "h-3 w-3" : "h-4 w-4"} text-blue-600`} />
                  </div>
                  <span className={`${compact ? "text-xs" : "text-xs"} text-gray-500`}>Active</span>
                </div>
                <p className={`${compact ? "text-lg" : "text-xl"} font-bold text-blue-900 mb-0.5`}>
                  {overallStats.activeBays}
                </p>
                <p className={`${compact ? "text-xs" : "text-sm"} text-gray-600`}>Bays</p>
                <p className={`${compact ? "text-xs" : "text-xs"} text-gray-500`}>of {overallStats.totalBays}</p>
              </div>

              <div className="bg-white rounded-lg p-2 shadow-sm border border-gray-100">
                <div className="flex items-center justify-between mb-2">
                  <div className="p-1 bg-green-50 rounded">
                    <Truck className={`${compact ? "h-3 w-3" : "h-4 w-4"} text-green-600`} />
                  </div>
                  <span className={`${compact ? "text-xs" : "text-xs"} text-gray-500`}>Loading</span>
                </div>
                <p className={`${compact ? "text-lg" : "text-xl"} font-bold text-green-900 mb-0.5`}>
                  {overallStats.totalVehicles}
                </p>
                <p className={`${compact ? "text-xs" : "text-sm"} text-gray-600`}>Vehicles</p>
                <p className={`${compact ? "text-xs" : "text-xs"} text-gray-500`}>in progress</p>
              </div>
            </div>

            {/* Performance Metrics - Compact */}
            <div className={`bg-white rounded-lg shadow-sm border border-gray-100 p-2 ${compact ? "mb-1.5" : "mb-2"}`}>
              <div className="flex items-center gap-2 mb-2">
                <div className="p-1 bg-emerald-50 rounded">
                  <Activity className={`${compact ? "h-3 w-3" : "h-4 w-4"} text-emerald-600`} />
                </div>
                <div>
                  <h3 className={`${compact ? "text-xs" : "text-sm"} font-semibold text-gray-900`}>Performance</h3>
                  <p className={`${compact ? "text-xs" : "text-xs"} text-gray-500`}>Metrics</p>
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex justify-between items-center py-1 border-b border-gray-100">
                  <div className="flex items-center gap-1">
                    <Timer className={`${compact ? "h-3 w-3" : "h-3 w-3"} text-gray-400`} />
                    <span className={`${compact ? "text-xs" : "text-xs"} text-gray-600`}>Avg Time</span>
                  </div>
                  <span className={`${compact ? "text-xs" : "text-xs"} font-medium text-gray-900`}>
                    {overallStats.avgLoadingTime > 0 ? `${(overallStats.avgLoadingTime / 60).toFixed(1)}h` : "N/A"}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-gray-100">
                  <div className="flex items-center gap-1">
                    <Gauge className={`${compact ? "h-3 w-3" : "h-3 w-3"} text-gray-400`} />
                    <span className={`${compact ? "text-xs" : "text-xs"} text-gray-600`}>Utilization</span>
                  </div>
                  <span className={`${compact ? "text-xs" : "text-xs"} font-medium text-gray-900`}>
                    {((overallStats.activeBays / overallStats.totalBays) * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="flex justify-between items-center py-1">
                  <div className="flex items-center gap-1">
                    <TrendingUp className={`${compact ? "h-3 w-3" : "h-3 w-3"} text-gray-400`} />
                    <span className={`${compact ? "text-xs" : "text-xs"} text-gray-600`}>Efficiency</span>
                  </div>
                  <span className={`${compact ? "text-xs" : "text-xs"} font-medium text-gray-900`}>
                    {overallStats.efficiency.toFixed(1)}%
                  </span>
                </div>
              </div>
            </div>

            {/* Live Status Footer - Compact */}
            <div className="bg-gradient-to-r from-green-500 to-emerald-500 rounded-lg text-white p-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="p-1 bg-white/20 rounded">
                    <Activity className={`${compact ? "h-3 w-3" : "h-4 w-4"} text-white`} />
                  </div>
                  <div>
                    <h3 className={`${compact ? "text-xs" : "text-sm"} font-semibold text-white`}>System Status</h3>
                    <p className={`${compact ? "text-xs" : "text-xs"} text-green-100`}>Real-time active</p>
                  </div>
                </div>
                <div className="text-right">
                  <div className={`${compact ? "text-sm" : "text-base"} font-bold text-white`}>
                    {format(new Date(), "HH:mm")}
                  </div>
                  <div className={`${compact ? "text-xs" : "text-xs"} text-green-100`}>
                    {format(new Date(), "MMM dd")}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Warehouse Layout */}
          <div className="flex-1 flex flex-col p-2 lg:p-3 xl:p-4 bg-gradient-to-br from-gray-50 to-blue-50/30 min-w-0">
            {/* Tighten header to a single line to save vertical space */}
            <div className="text-center mb-2">
              <h1 className={`${compact ? "text-base" : "text-lg"} font-bold text-gray-900`}>Live Bay Status</h1>
            </div>

            {/* Bay Grid - Responsive */}
            <div className="min-h-0">
              <div
                className={`
                  grid gap-2 xl:gap-3 auto-rows-auto
                `}
                style={{
                  gridTemplateColumns: `repeat(auto-fit, minmax(${ultraCompact ? 320 : compact ? 360 : 420}px, 1fr))`,
                }}
              >
                {allBays.map((bayNumber) => (
                  <div key={bayNumber} className="min-h-0">
                    {renderBayBox(bayNumber)}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </FitToViewport>
  )
}

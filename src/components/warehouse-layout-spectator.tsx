"use client"

import React, { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { 
  Truck, 
  Users, 
  User, 
  // Clock, 
  Package, 
  Activity, 
  MapPin,
  AlertCircle,
  // CheckCircle,
  // PlayCircle,
  Timer,
  Target,
  TrendingUp,
  BarChart3,
  Gauge,
  // Calendar,
  Weight
} from "lucide-react"
import { fetchBayDashboardData } from "@/utils/bay-data-fetcher"
import { fetchSupervisorDashboardData } from "@/utils/supervisor-data-fetcher"
import { fetchLoaderDashboardData } from "@/utils/loader-data-fetcher"
import type { BayTaskData } from "@/types/bay-types"
import { format } from "date-fns"

interface WarehouseLayoutSpectatorProps {
  selectedDate: string
}

interface OverallStats {
  totalBays: number
  activeBays: number
  totalVehicles: number
  // activeLoaders: number
  totalTonnage: number
  completedTonnage: number
  efficiency: number
  avgLoadingTime: number
}

export default function WarehouseLayoutSpectator({ selectedDate }: WarehouseLayoutSpectatorProps) {
  const [bayData, setBayData] = useState<BayTaskData[]>([])
  const [overallStats, setOverallStats] = useState<OverallStats>({
    totalBays: 0,
    activeBays: 0,
    totalVehicles: 0,
    // activeLoaders: 0,
    totalTonnage: 0,
    completedTonnage: 0,
    efficiency: 0,
    avgLoadingTime: 0
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Create array of 10 bays (Bay 1 to Bay 10)
  const allBays = Array.from({ length: 10 }, (_, i) => `Bay ${i + 1}`)

  // Sample data creation function for demonstration
  const createSampleBayData = (): BayTaskData[] => {
    const sampleBays: BayTaskData[] = [
      {
        id: "Bay 1",
        bay_number: "Bay 1",
        is_active: true,
        current_task: {
          id: 1,
          loading_date: selectedDate,
          planned_start_time: "09:00:00",
          planned_end_time: "15:00:00",
          is_active: true,
          supervisor_id: 1,
          supervisor_name: "Rajesh Kumar",
          do_id: 101,
          do_number: "DO-2025-001",
          vehicle_no: "MH-12-AB-1234",
          client_name: "Tata Steel Ltd",
          total_tonnage: 25.5,
          completed_tonnage: 18.2,
          progress: 71.4,
          status: "in_progress" as const,
          assigned_loaders: [
            { id: 1, name: "Suresh Patil", status: "busy" as const, current_task_id: 1, is_active: true },
            { id: 2, name: "Ramesh Singh", status: "busy" as const, current_task_id: 1, is_active: true }
          ],
          active_loaders_count: 2,
          loading_start_time: "09:30:00",
          last_activity: new Date().toISOString(),
          eta: "14:30:00"
        },
        total_tasks: 1,
        active_tasks: 1,
        completed_tasks: 0,
        pending_tasks: 0,
        total_tonnage_planned: 25.5,
        total_tonnage_completed: 18.2,
        overall_progress: 71.4,
        trucks_in_queue: 0,
        next_truck: null,
        next_do_number: null,
        last_activity: new Date().toISOString(),
        all_tasks: [],
        utilization_rate: 85.3,
        avg_loading_time: 5.5
      },
      {
        id: "Bay 3",
        bay_number: "Bay 3",
        is_active: true,
        current_task: {
          id: 3,
          loading_date: selectedDate,
          planned_start_time: "10:00:00",
          planned_end_time: "16:00:00",
          is_active: true,
          supervisor_id: 2,
          supervisor_name: "Priya Sharma",
          do_id: 103,
          do_number: "DO-2025-003",
          vehicle_no: "GJ-05-CD-5678",
          client_name: "Reliance Industries",
          total_tonnage: 32.0,
          completed_tonnage: 8.5,
          progress: 26.6,
          status: "in_progress" as const,
          assigned_loaders: [
            { id: 3, name: "Vikash Yadav", status: "busy" as const, current_task_id: 3, is_active: true },
            { id: 4, name: "Amit Kumar", status: "busy" as const, current_task_id: 3, is_active: true },
            { id: 5, name: "Ravi Gupta", status: "busy" as const, current_task_id: 3, is_active: true }
          ],
          active_loaders_count: 3,
          loading_start_time: "10:15:00",
          last_activity: new Date().toISOString(),
          eta: "15:45:00"
        },
        total_tasks: 1,
        active_tasks: 1,
        completed_tasks: 0,
        pending_tasks: 0,
        total_tonnage_planned: 32.0,
        total_tonnage_completed: 8.5,
        overall_progress: 26.6,
        trucks_in_queue: 1,
        next_truck: "MH-14-EF-9012",
        next_do_number: "DO-2025-004",
        last_activity: new Date().toISOString(),
        all_tasks: [],
        utilization_rate: 92.1,
        avg_loading_time: 6.2
      },
      {
        id: "Bay 7",
        bay_number: "Bay 7",
        is_active: true,
        current_task: {
          id: 7,
          loading_date: selectedDate,
          planned_start_time: "08:00:00",
          planned_end_time: "14:00:00",
          is_active: true,
          supervisor_id: 3,
          supervisor_name: "Mohan Lal",
          do_id: 107,
          do_number: "DO-2025-007",
          vehicle_no: "UP-32-GH-3456",
          client_name: "JSW Steel",
          total_tonnage: 28.8,
          completed_tonnage: 26.1,
          progress: 90.6,
          status: "in_progress" as const,
          assigned_loaders: [
            { id: 6, name: "Deepak Verma", status: "busy" as const, current_task_id: 7, is_active: true }
          ],
          active_loaders_count: 1,
          loading_start_time: "08:20:00",
          last_activity: new Date().toISOString(),
          eta: "13:30:00"
        },
        total_tasks: 1,
        active_tasks: 1,
        completed_tasks: 0,
        pending_tasks: 0,
        total_tonnage_planned: 28.8,
        total_tonnage_completed: 26.1,
        overall_progress: 90.6,
        trucks_in_queue: 0,
        next_truck: null,
        next_do_number: null,
        last_activity: new Date().toISOString(),
        all_tasks: [],
        utilization_rate: 78.4,
        avg_loading_time: 5.8
      }
    ]
    return sampleBays
  }

  useEffect(() => {
    const loadWarehouseData = async () => {
      setLoading(true)
      setError(null)
      
      try {
        console.log("🔍 Loading warehouse layout data for date:", selectedDate)
        
        // Load bay data and other statistics
        const [bayStats, supervisorData, loaderData] = await Promise.all([
          fetchBayDashboardData(selectedDate),
          fetchSupervisorDashboardData(selectedDate),
          fetchLoaderDashboardData(selectedDate)
        ])
        
        console.log("✅ Warehouse data loaded:", { bayStats, supervisorData, loaderData })
        console.log("🔍 Bay numbers found:", bayStats.map(bay => bay.bay_number))
        
        // Always show sample data for demonstration (set to false to use real data only)
        const showSampleData = true
        
        let finalBayData = bayStats
        if (bayStats.length === 0 || showSampleData) {
          if (showSampleData) {
            console.log("📝 Using sample data for demonstration")
          } else {
            console.log("📝 No real bay data found, creating sample data for demonstration")
          }
          finalBayData = createSampleBayData()
        }
        
        setBayData(finalBayData)
        
        // Calculate overall statistics using final bay data
        const totalBays = 10
        const activeBays = finalBayData.filter(bay => bay.is_active && bay.current_task).length
        const totalVehicles = finalBayData.reduce((sum, bay) => sum + (bay.current_task ? 1 : 0), 0)
        // const activeLoaders = loaderData.filter(loader => (loader).status === 'busy').length
        const totalTonnage = finalBayData.reduce((sum, bay) => sum + (bay.total_tonnage_planned || 0), 0)
        const completedTonnage = finalBayData.reduce((sum, bay) => sum + (bay.total_tonnage_completed || 0), 0)
        const efficiency = totalTonnage > 0 ? (completedTonnage / totalTonnage) * 100 : 0
        const avgLoadingTime = finalBayData.reduce((sum, bay) => sum + (bay.avg_loading_time || 0), 0) / finalBayData.length || 0
        
        setOverallStats({
          totalBays,
          activeBays,
          totalVehicles,
          // activeLoaders,
          totalTonnage,
          completedTonnage,
          efficiency,
          avgLoadingTime
        })
        
      } catch (err) {
        console.error("❌ Error loading warehouse data:", err)
        setError("Failed to load warehouse data")
      } finally {
        setLoading(false)
      }
    }

    loadWarehouseData()
  }, [selectedDate])

  const getBayData = (bayNumber: string): BayTaskData | null => {
    // Try exact match first
    let foundBay = bayData.find(bay => bay.bay_number === bayNumber)
    
    // If not found, try matching just the number part
    if (!foundBay) {
      const bayNum = bayNumber.replace(/\D/g, '') // Extract just the number
      foundBay = bayData.find(bay => {
        const dbBayNum = bay.bay_number?.replace(/\D/g, '')
        return dbBayNum === bayNum
      })
    }
    
    // If still not found, try case-insensitive match
    if (!foundBay) {
      foundBay = bayData.find(bay => 
        bay.bay_number?.toLowerCase() === bayNumber.toLowerCase()
      )
    }
    
    console.log(`🔍 Looking for bay ${bayNumber}, found:`, foundBay?.bay_number || 'None')
    return foundBay || null
  }

  const getBayStatus = (bay: BayTaskData | null) => {
    if (!bay || !bay.current_task) {
      return { status: "empty", color: "bg-gray-100 border-gray-300", textColor: "text-gray-500" }
    }
    
    switch (bay.current_task.status) {
      case "in_progress":
        return { status: "active", color: "bg-blue-50 border-blue-300", textColor: "text-blue-700" }
      case "completed":
        return { status: "completed", color: "bg-green-50 border-green-300", textColor: "text-green-700" }
      case "pending":
        return { status: "pending", color: "bg-amber-50 border-amber-300", textColor: "text-amber-700" }
      default:
        return { status: "empty", color: "bg-gray-100 border-gray-300", textColor: "text-gray-500" }
    }
  }

  const renderBayBox = (bayNumber: string) => {
    const bay = getBayData(bayNumber)
    const { status, color, textColor } = getBayStatus(bay)
    
    return (
      <Card key={bayNumber} className={`${color} border-2 transition-all duration-200 hover:shadow-md h-full min-h-[160px] flex flex-col`}>
        <CardHeader className="pb-2 lg:pb-3">
          <CardTitle className={`text-sm lg:text-base xl:text-lg font-bold ${textColor} flex items-center justify-between`}>
            <span className="flex items-center gap-1">
              <MapPin className="h-3 w-3 lg:h-4 lg:w-4" />
              {bayNumber}
            </span>
            {bay?.current_task && (
              <Badge variant={status === "active" ? "default" : status === "completed" ? "secondary" : "outline"} className="text-xs">
                {status}
              </Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0 space-y-1 lg:space-y-2 flex-1 flex flex-col justify-between">
          {bay?.current_task ? (
            <div className="space-y-2">
              {/* Vehicle & DO Info */}
              <div className={`${textColor}`}>
                <div className="flex items-center gap-1 mb-1">
                  <Truck className="h-3 w-3 lg:h-4 lg:w-4" />
                  <span className="font-medium text-xs lg:text-sm truncate">
                    {bay.current_task.vehicle_no || "N/A"}
                  </span>
                </div>
                <div className="text-[10px] lg:text-xs opacity-75 truncate">
                  DO: {bay.current_task.do_number || "N/A"}
                </div>
                <div className="text-[10px] lg:text-xs opacity-75 truncate">
                  Client: {bay.current_task.client_name || "N/A"}
                </div>
              </div>
              
              {/* Supervisor & Loaders */}
              <div className={`${textColor} space-y-1`}>
                <div className="flex items-center gap-1">
                  <User className="h-3 w-3" />
                  <span className="text-xs truncate">{bay.current_task.supervisor_name || "Unassigned"}</span>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-1">
                    <Users className="h-3 w-3" />
                    <span className="text-xs">
                      {bay.current_task.active_loaders_count || 0} Loaders Active
                    </span>
                  </div>
                  {/* Show loader names */}
                  {bay.current_task.assigned_loaders && bay.current_task.assigned_loaders.length > 0 && (
                    <div className="text-[10px] opacity-75 space-y-0.5 max-h-12 overflow-y-auto">
                      {bay.current_task.assigned_loaders.slice(0, 3).map((loader, idx) => (
                        <div key={idx} className="flex items-center justify-between">
                          <span className="truncate">{loader.name}</span>
                          <Badge 
                            variant={loader.status === "busy" ? "default" : "outline"}
                            className="text-[8px] h-3 px-1"
                          >
                            {loader.status}
                          </Badge>
                        </div>
                      ))}
                      {bay.current_task.assigned_loaders.length > 3 && (
                        <div className="text-[9px] opacity-60 text-center">
                          +{bay.current_task.assigned_loaders.length - 3} more
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
              
              {/* Progress Section */}
              <div className="mt-auto">
                <div className={`${textColor} text-xs flex items-center justify-between mb-1`}>
                  <span>Progress</span>
                  <span className="font-medium">{Math.round(bay.current_task.progress || 0)}%</span>
                </div>
                <Progress 
                  value={bay.current_task.progress || 0} 
                  className="h-2 mb-1"
                />
                <div className={`${textColor} text-[10px] opacity-75 flex justify-between`}>
                  <span>{bay.current_task.completed_tonnage?.toFixed(1) || 0}T</span>
                  <span>{bay.current_task.total_tonnage?.toFixed(1) || 0}T</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-gray-400">
              <Package className="h-6 w-6 lg:h-8 lg:w-8 mb-2 opacity-50" />
              <span className="text-xs lg:text-sm font-medium">Empty Bay</span>
              <span className="text-[10px] lg:text-xs opacity-75">No active loading</span>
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
        <h3 className="text-lg font-semibold text-gray-900 mb-2">Error Loading Warehouse Data</h3>
        <p className="text-gray-600">{error}</p>
      </Card>
    )
  }

  return (
    <div className="h-screen bg-gray-50 overflow-hidden">
      <div className="flex h-full">
        {/* Left Dashboard Panel - Enhanced Design */}
        <div className="w-80 lg:w-96 xl:w-[420px] 2xl:w-[480px] bg-gradient-to-br from-slate-50 to-blue-50 border-r border-gray-200 p-4 lg:p-6 overflow-y-auto">
          <div className="h-full space-y-6">
            {/* Header */}
            <div className="text-center bg-white rounded-xl p-6 shadow-sm border border-gray-100">
              <div className="flex items-center justify-center mb-3">
                <div className="p-3 bg-blue-100 rounded-full">
                  <BarChart3 className="h-8 w-8 text-blue-600" />
                </div>
              </div>
              <h1 className="text-xl lg:text-2xl font-bold text-gray-900 mb-2">
                Warehouse Control Center
              </h1>
              <p className="text-gray-600 text-sm lg:text-base">
                {format(new Date(selectedDate), "EEEE, MMMM dd, yyyy")}
              </p>
              <div className="mt-3 inline-flex items-center gap-2 bg-green-50 text-green-700 px-3 py-1 rounded-full text-xs font-medium">
                <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
                Live Monitoring
              </div>
            </div>

            {/* Key Metrics Grid */}
            <div className="grid grid-cols-2 gap-3 lg:gap-4">
              <div className="bg-white rounded-xl p-4 lg:p-5 shadow-sm border border-gray-100 hover:shadow-md transition-shadow">
                <div className="flex items-center justify-between mb-3">
                  <div className="p-2 bg-blue-50 rounded-lg">
                    <MapPin className="h-5 w-5 lg:h-6 lg:w-6 text-blue-600" />
                  </div>
                  <span className="text-xs lg:text-sm text-gray-500">Active</span>
                </div>
                <p className="text-2xl lg:text-3xl font-bold text-blue-900 mb-1">{overallStats.activeBays}</p>
                <p className="text-sm lg:text-base text-gray-600">Bays</p>
                <p className="text-xs text-gray-500">of {overallStats.totalBays} total</p>
              </div>

              <div className="bg-white rounded-xl p-4 lg:p-5 shadow-sm border border-gray-100 hover:shadow-md transition-shadow">
                <div className="flex items-center justify-between mb-3">
                  <div className="p-2 bg-green-50 rounded-lg">
                    <Truck className="h-5 w-5 lg:h-6 lg:w-6 text-green-600" />
                  </div>
                  <span className="text-xs lg:text-sm text-gray-500">Loading</span>
                </div>
                <p className="text-2xl lg:text-3xl font-bold text-green-900 mb-1">{overallStats.totalVehicles}</p>
                <p className="text-sm lg:text-base text-gray-600">Vehicles</p>
                <p className="text-xs text-gray-500">in progress</p>
              </div>

              <div className="bg-white rounded-xl p-4 lg:p-5 shadow-sm border border-gray-100 hover:shadow-md transition-shadow">
                <div className="flex items-center justify-between mb-3">
                  <div className="p-2 bg-purple-50 rounded-lg">
                    <Users className="h-5 w-5 lg:h-6 lg:w-6 text-purple-600" />
                  </div>
                  <span className="text-xs lg:text-sm text-gray-500">Working</span>
                </div>
                {/* <p className="text-2xl lg:text-3xl font-bold text-purple-900 mb-1">{overallStats.activeLoaders}</p> */}
                <p className="text-sm lg:text-base text-gray-600">Loaders</p>
                <p className="text-xs text-gray-500">active now</p>
              </div>

              <div className="bg-white rounded-xl p-4 lg:p-5 shadow-sm border border-gray-100 hover:shadow-md transition-shadow">
                <div className="flex items-center justify-between mb-3">
                  <div className="p-2 bg-orange-50 rounded-lg">
                    <Target className="h-5 w-5 lg:h-6 lg:w-6 text-orange-600" />
                  </div>
                  <span className="text-xs lg:text-sm text-gray-500">Overall</span>
                </div>
                <p className="text-2xl lg:text-3xl font-bold text-orange-900 mb-1">{overallStats.efficiency.toFixed(1)}%</p>
                <p className="text-sm lg:text-base text-gray-600">Efficiency</p>
                <p className="text-xs text-gray-500">progress</p>
              </div>
            </div>

            {/* Tonnage Progress */}
            <div className="bg-white rounded-xl p-5 lg:p-6 shadow-sm border border-gray-100">
              <div className="flex items-center gap-3 mb-4">
                <div className="p-2 bg-indigo-50 rounded-lg">
                  <Weight className="h-5 w-5 text-indigo-600" />
                </div>
                <div>
                  <h3 className="font-semibold text-gray-900 text-base lg:text-lg">Tonnage Progress</h3>
                  <p className="text-xs lg:text-sm text-gray-500">Material loading status</p>
                </div>
              </div>
              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <span className="text-gray-600 text-sm lg:text-base">Completed</span>
                  <span className="font-bold text-lg lg:text-xl text-indigo-900">
                    {overallStats.completedTonnage.toFixed(1)}T
                  </span>
                </div>
                <div className="space-y-2">
                  <Progress value={overallStats.efficiency} className="h-2 lg:h-3" />
                  <div className="flex justify-between text-xs lg:text-sm text-gray-500">
                    <span>{overallStats.efficiency.toFixed(1)}% Complete</span>
                    <span>{overallStats.totalTonnage.toFixed(1)}T Total</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Performance Metrics */}
            <div className="bg-white rounded-xl p-5 lg:p-6 shadow-sm border border-gray-100">
              <div className="flex items-center gap-3 mb-4">
                <div className="p-2 bg-emerald-50 rounded-lg">
                  <Activity className="h-5 w-5 text-emerald-600" />
                </div>
                <div>
                  <h3 className="font-semibold text-gray-900 text-base lg:text-lg">Performance</h3>
                  <p className="text-xs lg:text-sm text-gray-500">Operational metrics</p>
                </div>
              </div>
              <div className="space-y-4">
                <div className="flex justify-between items-center py-2 border-b border-gray-100 last:border-b-0">
                  <div className="flex items-center gap-2">
                    <Timer className="h-4 w-4 text-gray-400" />
                    <span className="text-gray-600 text-sm lg:text-base">Avg Loading Time</span>
                  </div>
                  <span className="font-medium text-gray-900">
                    {overallStats.avgLoadingTime > 0 
                      ? `${(overallStats.avgLoadingTime / 60).toFixed(1)}h`
                      : "N/A"
                    }
                  </span>
                </div>
                <div className="flex justify-between items-center py-2 border-b border-gray-100 last:border-b-0">
                  <div className="flex items-center gap-2">
                    <Gauge className="h-4 w-4 text-gray-400" />
                    <span className="text-gray-600 text-sm lg:text-base">Bay Utilization</span>
                  </div>
                  <span className="font-medium text-gray-900">
                    {((overallStats.activeBays / overallStats.totalBays) * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="flex justify-between items-center py-2">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-gray-400" />
                    <span className="text-gray-600 text-sm lg:text-base">Loader Efficiency</span>
                  </div>
                  {/* <span className="font-medium text-gray-900">
                    {overallStats.totalVehicles > 0 
                      // ? (overallStats.activeLoaders / overallStats.totalVehicles).toFixed(1)
                      : "0"
                    } avg/vehicle
                  </span> */}
                </div>
              </div>
            </div>

            {/* Live Status Footer */}
            <div className="bg-gradient-to-r from-green-500 to-emerald-500 rounded-xl p-4 lg:p-5 text-white">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-white/20 rounded-lg">
                    <Activity className="h-5 w-5 text-white" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-white text-sm lg:text-base">System Status</h3>
                    <p className="text-green-100 text-xs lg:text-sm">Real-time monitoring active</p>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-lg lg:text-xl font-bold text-white">
                    {format(new Date(), "HH:mm")}
                  </div>
                  <div className="text-xs lg:text-sm text-green-100">
                    {format(new Date(), "MMM dd")}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Warehouse Layout - Fully Responsive */}
        <div className="flex-1 flex flex-col p-3 lg:p-4 xl:p-6 bg-gradient-to-br from-gray-50 to-blue-50/30">
          {/* Header */}
          <div className="text-center mb-3 lg:mb-4">
            <h1 className="text-lg lg:text-xl xl:text-2xl font-bold text-gray-900 mb-1">Live Bay Status</h1>
            <p className="text-xs lg:text-sm text-gray-600">Real-time warehouse floor monitoring</p>
          </div>
          
          {/* Bay Grid - Responsive without scrolling */}
          <div className="flex-1 min-h-0">
            <div className="h-full grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-5 gap-2 lg:gap-3 xl:gap-4">
              {allBays.map(bayNumber => renderBayBox(bayNumber))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
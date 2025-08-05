"use client"

import React, { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { Truck, Clock } from "lucide-react"
import { fetchBayDashboardData } from "@/utils/bay-data-fetcher"
import type { BayTaskData, BayTableProps } from "@/types/bay-types"

export default function BayTable({ searchQuery = "", dateFilter }: BayTableProps) {
  const [bayData, setBayData] = useState<BayTaskData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  useEffect(() => {
    const loadBayData = async () => {
      setLoading(true)
      setError(null)
      
      try {
        const selectedDate = dateFilter || new Date().toISOString().split('T')[0]
        console.log("🔍 Loading bay data for date:", selectedDate)
        const data = await fetchBayDashboardData(selectedDate)
        console.log("✅ Bay data loaded:", data)
        setBayData(data)
        
        if (data.length === 0) {
          setError("No loading tasks with bay assignments found for this date. Please ensure bay numbers are assigned to loading tasks.")
        }
      } catch (err) {
        console.error("❌ Error loading bay data:", err)
        setError("Failed to load bay data")
      } finally {
        setLoading(false)
      }
    }

    loadBayData()
  }, [dateFilter])

  // Filter data based on search query
  const filteredData = bayData.filter(bay => 
    bay.bay_number.toLowerCase().includes(searchQuery.toLowerCase()) ||
    bay.current_task?.vehicle_no?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    bay.current_task?.do_number?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    bay.current_task?.client_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    bay.current_task?.supervisor_name?.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'in_progress':
        return 'bg-orange-100 text-orange-700'
      case 'completed':
        return 'bg-green-100 text-green-700'
      case 'pending':
        return 'bg-amber-100 text-amber-700'
      default:
        return 'bg-blue-100 text-blue-700'
    }
  }

  const getStatusDotColor = (status: string) => {
    switch (status) {
      case 'in_progress':
        return 'bg-orange-500'
      case 'completed':
        return 'bg-green-500'
      case 'pending':
        return 'bg-amber-500'
      default:
        return 'bg-blue-500'
    }
  }

  const getBayStatusColor = (isActive: boolean) => {
    return isActive 
      ? 'bg-orange-100 text-orange-700' 
      : 'bg-green-100 text-green-700'
  }

  // const formatTime = (timeString: string | null) => {
  //   if (!timeString) return "N/A"
  //   return new Date(timeString).toLocaleTimeString("en-US", {
  //     hour: "2-digit",
  //     minute: "2-digit",
  //     hour12: true,
  //   })
  // }

  const handleCardClick = (bayNumber: string) => {
    const currentDate = dateFilter || new Date().toISOString().split('T')[0]
    router.push(`/bay-details/${encodeURIComponent(bayNumber)}?date=${currentDate}`)
  }

  if (loading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {[...Array(6)].map((_, index) => (
          <Card key={index} className="animate-pulse">
            <CardContent className="p-4">
              <div className="h-4 bg-gray-200 rounded mb-2"></div>
              <div className="h-3 bg-gray-200 rounded mb-2 w-3/4"></div>
              <div className="h-3 bg-gray-200 rounded mb-2 w-1/2"></div>
              <div className="h-2 bg-gray-200 rounded mb-2"></div>
              <div className="h-3 bg-gray-200 rounded w-1/3"></div>
            </CardContent>
          </Card>
        ))}
      </div>
    )
  }

  if (error) {
    return (
      <Card className="p-8 text-center">
        <div className="text-red-500 mb-2">⚠️ Error</div>
        <div className="text-gray-600">{error}</div>
      </Card>
    )
  }

  if (filteredData.length === 0) {
    return (
      <Card className="p-8 text-center">
        <div className="text-gray-500 mb-2">🏭 No Bay Data</div>
        <div className="text-gray-600">
          {searchQuery 
            ? `No bays found matching "${searchQuery}"`
            : "No bay activities found for the selected date."
          }
        </div>
      </Card>
    )
  }

  return (
    <div className="bg-white min-h-screen">
      <div className="divide-y divide-gray-100">
        {filteredData.map((bay) => {
          // Get active tasks for this bay
          const activeTasks = bay.all_tasks?.filter(task => 
            task.status === 'in_progress' || task.status === 'pending'
          ) || []
          
          // Use current task or first active task
          const primaryTask = bay.current_task || (activeTasks.length > 0 ? activeTasks[0] : null)
          
          return (
            <div 
              key={bay.id} 
              className="bg-white hover:bg-gray-50 transition-all cursor-pointer"
              onClick={() => handleCardClick(bay.bay_number)}
            >
              {/* Bay Number Header with Status Dot */}
              <div className="flex items-center px-3 py-2 border-b border-gray-50">
                <div className={`w-3 h-3 ${getStatusDotColor(primaryTask?.status || 'pending')} rounded-full flex-shrink-0 mr-3 shadow-sm`}></div>
                <p className="text-sm font-semibold text-gray-900  flex-1">Bay {bay.bay_number}</p>
                <Badge className={`text-xs px-2 py-0.5 ${getBayStatusColor(bay.is_active)}`}>
                  {bay.is_active ? "ACTIVE" : "COMPLETED"}
                </Badge>
              </div>

              {/* Vehicle entries */}
              {activeTasks.length > 0 ? (
                activeTasks.map((task, taskIndex) => (
                  <div key={taskIndex} className="px-3 py-2 hover:bg-gray-50 active:bg-gray-100">
                    <div className="space-y-2">
                      {/* Row 1: Vehicle Number | Progress Bar | ETA */}
                      <div className="grid grid-cols-3 gap-2 items-center">
                        <p className="text-sm font-semibold text-gray-900 truncate">{task.vehicle_no || "N/A"}</p>
                        <div className="flex flex-col items-center gap-0.5">
                          <div className="flex items-center gap-1 w-full">
                            <div className="flex-1 bg-gray-200 rounded-full h-1.5">
                              <div 
                                className="bg-blue-500 h-1.5 rounded-full transition-all duration-300" 
                                style={{ width: `${task.progress}%` }}
                              ></div>
                            </div>
                            <span className="text-xs text-indigo-600 font-medium">{task.progress}%</span>
                          </div>
                          <span className="text-xs text-gray-500">{task.completed_tonnage}t</span>
                        </div>
                        <p className="text-xs text-orange-600 truncate text-right">
                          {task.eta ? `ETA: ${task.eta}` : "ETA: N/A"}
                        </p>
                      </div>
                      
                      {/* Row 2: DO Number | Supervisor Name | Loader Names */}
                      <div className="grid grid-cols-3 gap-2 items-center">
                        <p className="text-xs text-purple-600 truncate">
                          {task.do_number || "N/A"}
                        </p>
                        <p className="text-xs text-purple-600 truncate text-center">
                          {task.supervisor_name || "N/A"}
                        </p>
                        <p className="text-xs text-gray-500 truncate text-right">
                          {task.assigned_loaders?.slice(0, 2).map(loader => loader.name).join(", ") || "No loaders"}
                          {task.assigned_loaders && task.assigned_loaders.length > 2 && ` +${task.assigned_loaders.length - 2}`}
                        </p>
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="px-3 py-2">
                  <div className="space-y-2">
                    {/* Row 1: Vehicle Number | Progress Bar | ETA */}
                    <div className="grid grid-cols-3 gap-2 items-center">
                      <p className="text-sm font-semibold text-gray-900 truncate">
                        {primaryTask?.vehicle_no || "No vehicle"}
                      </p>
                      <div className="flex flex-col items-center gap-0.5">
                        <div className="flex items-center gap-1 w-full">
                          <div className="flex-1 bg-gray-200 rounded-full h-1.5">
                            <div className="bg-gray-400 h-1.5 rounded-full w-0"></div>
                          </div>
                          <span className="text-xs text-gray-400 font-medium">0%</span>
                        </div>
                        <span className="text-xs text-gray-400">0t</span>
                      </div>
                      <p className="text-xs text-gray-400 truncate text-right">
                        ETA: N/A
                      </p>
                    </div>
                    
                    {/* Row 2: DO Number | Supervisor Name | Loader Names */}
                    <div className="grid grid-cols-3 gap-2 items-center">
                      <p className="text-xs text-gray-400 truncate">
                        {primaryTask?.do_number || "No DO"}
                      </p>
                      <p className="text-xs text-gray-400 truncate text-center">
                        No supervisor
                      </p>
                      <p className="text-xs text-gray-400 truncate text-right">
                        No loaders
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Next Truck Section - Always show */}
              <div className="px-3 py-2 bg-purple-50 border-t border-gray-100">
                <div className="flex items-center gap-2">
                  <Truck className="h-3 w-3 text-purple-600" />
                  <p className="text-xs text-purple-600 font-medium">
                    {bay.next_truck 
                      ? `Next: ${bay.next_truck}` 
                      : bay.trucks_in_queue > 0 
                        ? `${bay.trucks_in_queue} truck(s) in queue`
                        : "Nothing to schedule"
                    }
                  </p>
                  {bay.next_do_number && (
                    <span className="text-xs text-gray-500">({bay.next_do_number})</span>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
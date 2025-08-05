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
        return 'text-blue-600 bg-blue-50'
      case 'completed':
        return 'text-green-600 bg-green-50'
      case 'pending':
        return 'text-amber-600 bg-amber-50'
      default:
        return 'text-gray-600 bg-gray-50'
    }
  }

  const getBayStatusColor = (isActive: boolean) => {
    return isActive 
      ? 'text-green-600 bg-green-50' 
      : 'text-gray-600 bg-gray-50'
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
    <div className="p-2 sm:p-3">
      <div className="space-y-2">
        {filteredData.map((bay) => (
          <div 
            key={bay.id} 
            className="bg-white border border-gray-200 rounded-lg p-2.5 hover:shadow-md transition-all cursor-pointer hover:border-blue-300"
            onClick={() => handleCardClick(bay.bay_number)}
          >
            {/* Row 1: Bay Name | Utilization | Status */}
            <div className="grid grid-cols-12 gap-2 mb-1.5">
              <div className="col-span-5 sm:col-span-4">
                <p className="text-sm font-bold text-green-800">Bay {bay.bay_number}</p>
                <p className="text-xs text-gray-600">{bay.total_tasks} task{bay.total_tasks !== 1 ? 's' : ''}</p>
              </div>
              <div className="col-span-4 sm:col-span-4">
                <p className="text-sm font-medium text-blue-700">{bay.completed_tasks}/{bay.total_tasks}</p>
                <p className="text-xs text-gray-600">tasks</p>
              </div>
              <div className="col-span-3 sm:col-span-4 flex justify-end">
                <Badge className={`${getBayStatusColor(bay.is_active)} border-0 text-xs px-1.5 py-0.5`}>
                  {bay.is_active ? "ACTIVE" : "Completed"}
                </Badge>
              </div>
            </div>

            {/* Row 2: Current Vehicle(s) | Progress | Status & ETA */}
            {bay.all_tasks && bay.all_tasks.length > 0 ? (
              bay.all_tasks
                .filter(task => task.status === 'in_progress' || task.status === 'pending')
                .map((task, index) => (
                <div key={index} className="grid grid-cols-12 gap-2 mb-1.5">
                  <div className="col-span-4 sm:col-span-3">
                    <p className="text-sm font-semibold text-gray-900 truncate">{task.vehicle_no || "N/A"}</p>
                    <p className="text-xs text-gray-500 truncate">{task.do_number || "N/A"}</p>
                  </div>
                  <div className="col-span-3 sm:col-span-3">
                    <div className="flex items-center space-x-1 mb-1">
                      <span className="text-xs font-medium text-gray-700">{task.progress}%</span>
                    </div>
                    <Progress value={task.progress} className="h-1.5 w-full" />
                  </div>
                  <div className="col-span-3 sm:col-span-3 flex items-center justify-center">
                    <Badge className={`${getStatusColor(task.status)} border-0 text-xs px-1.5 py-0.5`}>
                      {task.status.toUpperCase().replace('_', ' ')}
                    </Badge>
                  </div>
                  <div className="col-span-2 sm:col-span-3 flex items-center justify-end gap-1">
                    <Clock className="h-3 w-3 text-amber-600" />
                    <p className="text-xs font-medium text-amber-700 truncate">
                      {task.eta || "N/A"}
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <div className="grid grid-cols-12 gap-2 mb-1.5">
                <div className="col-span-4 sm:col-span-3">
                  <p className="text-sm font-semibold text-gray-900 truncate">
                    {bay.current_task?.vehicle_no || "No vehicle assigned"}
                  </p>
                  <p className="text-xs text-gray-500 truncate">
                    {bay.current_task?.do_number || "No DO"}
                  </p>
                </div>
                <div className="col-span-4 sm:col-span-4">
                  <div className="flex items-center space-x-1 mb-1">
                    <span className="text-xs font-medium text-gray-700">
                      {bay.current_task ? `${bay.current_task.progress}%` : "0%"}
                    </span>
                  </div>
                  <Progress value={bay.current_task?.progress || 0} className="h-1.5 w-full" />
                </div>
                <div className="col-span-4 sm:col-span-5 flex items-center justify-end gap-1">
                  <Clock className="h-3 w-3 text-amber-600" />
                  <p className="text-sm font-medium text-amber-700 truncate">
                    {bay.current_task?.eta || "N/A"}
                  </p>
                </div>
              </div>
            )}

            {/* Overall progress for multiple tasks */}
            {bay.all_tasks && bay.all_tasks.filter(task => task.status === 'in_progress' || task.status === 'pending').length > 1 && (
              <div className="grid grid-cols-12 gap-2 mb-1.5 bg-blue-50 rounded px-2 py-1">
                <div className="col-span-8 sm:col-span-8 flex items-center gap-1">
                  <Clock className="h-3 w-3 text-blue-600" />
                  <span className="text-xs font-medium text-blue-700">Bay Progress:</span>
                </div>
                <div className="col-span-4 sm:col-span-4 flex items-center justify-end">
                  <p className="text-sm font-semibold text-blue-800">{bay.overall_progress}%</p>
                </div>
              </div>
            )}

            {/* Row 3: Next Truck | Queue Info */}
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-1 flex items-center">
                <Truck className="h-3 w-3 text-purple-600" />
              </div>
              <div className="col-span-8 flex items-center">
                <p className="text-sm font-medium text-purple-700 truncate">
                  {bay.next_truck || "No truck scheduled"}
                </p>
                {bay.next_do_number && (
                  <span className="text-xs text-gray-600 ml-2 truncate">({bay.next_do_number})</span>
                )}
              </div>
              <div className="col-span-3 flex items-center justify-end">
                {bay.trucks_in_queue > 0 && (
                  <p className="text-xs text-amber-600">
                    {bay.trucks_in_queue} in queue
                  </p>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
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

  // const getStatusColor = (status: string) => {
  //   switch (status) {
  //     case 'in_progress':
  //       return 'text-blue-600 bg-blue-50'
  //     case 'completed':
  //       return 'text-green-600 bg-green-50'
  //     case 'pending':
  //       return 'text-amber-600 bg-amber-50'
  //     default:
  //       return 'text-gray-600 bg-gray-50'
  //   }
  // }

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
    <div className="p-3">
      <div className="grid gap-1.5">
        {filteredData.map((bay) => (
          <div 
            key={bay.id} 
            className="bg-white border border-gray-200 rounded-lg p-2.5 hover:shadow-md transition-all cursor-pointer hover:border-blue-300"
            onClick={() => handleCardClick(bay.bay_number)}
          >
            {/* Row 1: Bay Name | Utilization | Status */}
            <div className="grid grid-cols-3 gap-2 mb-1.5">
              <div>
                <p className="text-sm font-medium text-gray-900">Bay {bay.bay_number}</p>
                <p className="text-xs text-gray-600">{bay.total_tasks} task{bay.total_tasks !== 1 ? 's' : ''}</p>
              </div>
              <div>
                <p className="text-sm font-medium text-blue-700">{bay.completed_tasks}/{bay.total_tasks}</p>
                <p className="text-xs text-gray-600">tasks</p>
              </div>
              <div>
                <Badge className={`${getBayStatusColor(bay.is_active)} border-0 text-xs px-1.5 py-0.5`}>
                  {bay.is_active ? "ACTIVE" : "IDLE"}
                </Badge>
              </div>
            </div>

            {/* Row 2: Current Vehicle | Progress | ETA */}
            <div className="grid grid-cols-3 gap-2 mb-1.5">
              <div>
                <p className="text-sm font-medium text-gray-900">
                  {bay.current_task?.vehicle_no || "No vehicle assigned"}
                </p>
                <p className="text-xs text-gray-600">
                  {bay.current_task?.do_number || "No DO"}
                </p>
              </div>
              <div>
                <div className="flex items-center space-x-1 mb-1">
                  <span className="text-xs font-medium text-gray-700">
                    {bay.current_task ? `${bay.current_task.progress}%` : "0%"}
                  </span>
                </div>
                <Progress value={bay.current_task?.progress || 0} className="h-1" />
              </div>
              <div className="flex items-center space-x-1">
                <Clock className="h-3 w-3 text-amber-600" />
                <p className="text-sm font-medium text-amber-700">
                  {bay.current_task?.eta || "N/A"}
                </p>
              </div>
            </div>

            {/* Row 3: Next Truck | Queue Info */}
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-1">
                <Truck className="h-3 w-3 text-purple-600" />
                <p className="text-sm font-medium text-purple-700">
                  {bay.next_truck || "No truck scheduled"}
                </p>
                {bay.next_do_number && (
                  <span className="text-xs text-gray-600">({bay.next_do_number})</span>
                )}
              </div>
              {bay.trucks_in_queue > 0 && (
                <p className="text-xs text-amber-600">
                  {bay.trucks_in_queue} in queue
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
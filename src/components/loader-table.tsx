"use client"

import React, { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { Truck, Activity } from "lucide-react"
import { fetchLoaderDashboardData } from "@/utils/loader-data-fetcher"
import type { LoaderCardData, LoaderTableProps } from "@/types/loader-types"

export default function LoaderTable({ searchQuery = "", dateFilter }: LoaderTableProps) {
  const [loaderData, setLoaderData] = useState<LoaderCardData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  useEffect(() => {
    const loadLoaderData = async () => {
      setLoading(true)
      setError(null)
      
      try {
        const selectedDate = dateFilter || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
        console.log("🔍 Loading loader data for date:", selectedDate)
        const data = await fetchLoaderDashboardData(selectedDate)
        console.log("✅ Loader data loaded:", data)
        setLoaderData(data)
        
        if (data.length === 0) {
          setError("No loaders found for this date. Please ensure there are active loaders with contributions.")
        }
      } catch (err) {
        console.error("❌ Error loading loader data:", err)
        setError("Failed to load loader data")
      } finally {
        setLoading(false)
      }
    }

    loadLoaderData()
  }, [dateFilter])

  // Filter data based on search query
  const filteredData = loaderData.filter(loader => 
    loader.loader_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    loader.current_task_info?.vehicle_no?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    loader.current_task_info?.do_number?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    loader.current_task_info?.client_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    loader.current_task_info?.supervisor_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    loader.current_task_info?.bay_number?.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const getStatusColor = (status: string) => {
    const statusColors = {
      'available': 'text-green-600 bg-green-50',
      'busy': 'text-blue-600 bg-blue-50',
      'on_break': 'text-amber-600 bg-amber-50',
      'offline': 'text-gray-600 bg-gray-50'
    }
    return statusColors[status as keyof typeof statusColors] || 'text-gray-600 bg-gray-50'
  }

  // const getPerformanceColor = (score: number) => {
  //   if (score >= 80) return 'text-green-600 bg-green-50'
  //   if (score >= 60) return 'text-blue-600 bg-blue-50'
  //   if (score >= 40) return 'text-amber-600 bg-amber-50'
  //   return 'text-red-600 bg-red-50'
  // }

  const formatTime = (timeString: string | null) => {
    if (!timeString) return "N/A"
    return new Date(timeString).toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
  }

  const handleCardClick = (loaderId: number) => {
    const currentDate = dateFilter || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
    router.push(`/loader-details/${loaderId}?date=${currentDate}`)
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center py-8">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-500">Loading loader data...</p>
        </div>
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
        <div className="text-gray-500 mb-2">👥 No Loader Data</div>
        <div className="text-gray-600">
          {searchQuery 
            ? `No loaders found matching "${searchQuery}"`
            : "No loader activities found for the selected date."
          }
        </div>
      </Card>
    )
  }

  return (
    <div className="p-3">
      <div className="grid gap-1.5">
        {filteredData.map((loader) => (
          <div 
            key={loader.loader_id} 
            className="bg-white border border-gray-200 rounded-lg p-2.5 hover:shadow-md transition-all cursor-pointer hover:border-blue-300"
            onClick={() => handleCardClick(loader.loader_id)}
          >
            {/* Row 1: Loader Name | Performance Score | Status */}
            <div className="grid grid-cols-3 gap-2 mb-1.5">
              <div>
                <p className="text-sm font-medium text-gray-900">{loader.loader_name}</p>
                <p className="text-xs text-gray-600">
                  {loader.today_performance.contributions} contributions today
                </p>
              </div>
              <div>
                <p className="text-sm font-medium text-blue-700">
                  {loader.recent_performance.performance_score}% Score
                </p>
                <p className="text-xs text-gray-600">
                  {loader.recent_performance.days_active} days active
                </p>
              </div>
              <div>
                <Badge className={`${getStatusColor(loader.current_status)} border-0 text-xs px-1.5 py-0.5`}>
                  {loader.current_status.toUpperCase().replace('_', ' ')}
                </Badge>
              </div>
            </div>

            {/* Row 2: Current Task | Weight/Tasks | Performance */}
            <div className="grid grid-cols-3 gap-2 mb-1.5">
              <div>
                {loader.current_task_info ? (
                  <>
                    <p className="text-sm font-medium text-gray-900">
                      {loader.current_task_info.vehicle_no || "Loading..."}
                    </p>
                    <p className="text-xs text-gray-600">
                      Bay {loader.current_task_info.bay_number || "N/A"}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-medium text-gray-500">Available</p>
                    <p className="text-xs text-gray-600">No active task</p>
                  </>
                )}
              </div>
              <div>
                <div className="flex items-center space-x-1 mb-1">
                  <span className="text-xs font-medium text-gray-700">
                    {loader.today_performance.weight_loaded}T / {loader.today_performance.tasks_completed}T
                  </span>
                </div>
                <div className="text-xs text-gray-600">
                  Avg: {loader.recent_performance.avg_daily_weight}T/day
                </div>
              </div>
              <div>
                <div className="flex items-center space-x-1 mb-1">
                  <span className="text-xs font-medium text-gray-700">
                    {loader.recent_performance.performance_score}%
                  </span>
                </div>
                <Progress value={loader.recent_performance.performance_score} className="h-1" />
              </div>
            </div>

            {/* Row 3: Current DO/Client | Last Activity */}
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-1">
                {loader.current_task_info ? (
                  <>
                    <Truck className="h-3 w-3 text-purple-600" />
                    <p className="text-sm font-medium text-purple-700">
                      {loader.current_task_info.do_number || "No DO"}
                    </p>
                    {loader.current_task_info.client_name && (
                      <span className="text-xs text-gray-600">
                        ({loader.current_task_info.client_name})
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <Activity className="h-3 w-3 text-gray-400" />
                    <p className="text-sm text-gray-500">Waiting for assignment</p>
                  </>
                )}
              </div>
              
              {loader.last_activity && (
                <div className="text-xs text-gray-500">
                  {formatTime(loader.last_activity)}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
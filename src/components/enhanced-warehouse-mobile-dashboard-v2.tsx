"use client"

import { useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { 
  Package, 
  // Clock, 
  CheckCircle, 
  Users, 
  Truck, 
  MapPin, 
  PlayCircle,
  AlertCircle,
  Activity,
  Calendar,
  Timer,
  Weight
} from "lucide-react"
import { cn } from "@/lib/utils"
import { fetchDODataWithSupervisors } from "@/utils/loading-data-fetcher"
import dayjs from "dayjs"
import { useRouter } from "next/navigation"

// Types based on the actual DO data structure from fetchDODataWithSupervisors
interface DOEntryWithProgress {
  id: number
  do_number: string
  do_date: string
  vehicle_no: string
  is_assigned: boolean
  client_name: string
  supervisor_name?: string
  supervisor_id?: number
  loading_task_id?: number
  task_status: "not-picked" | "in-progress" | "completed"
  bay_no?: string
  estimated_completion?: string
  time_remaining?: string
  actual_weight?: number
  actual_duration?: string
}

interface EnhancedWarehouseMobileDashboardProps {
  selectedDate: string
  activeTab: string
  searchQuery: string
}

export default function EnhancedWarehouseMobileDashboard({
  selectedDate,
  activeTab,
  searchQuery
}: EnhancedWarehouseMobileDashboardProps) {
  const router = useRouter()
  const [allDOs, setAllDOs] = useState<DOEntryWithProgress[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  // Fetch dashboard data using the same function as warehouse incharge
  const fetchDashboardData = async () => {
    try {
      setRefreshing(true)
      console.log("Fetching DO data for date:", selectedDate)
      
      const doData = await fetchDODataWithSupervisors(selectedDate)
      console.log("Fetched DO data:", doData)
      
      setAllDOs(doData as DOEntryWithProgress[])
      
    } catch (error) {
      console.error("Error fetching dashboard data:", error)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    fetchDashboardData()
  }, [selectedDate])

  // Filter data based on search query
  const filterData = (data: DOEntryWithProgress[]) => {
    if (!searchQuery.trim()) return data
    
    const query = searchQuery.toLowerCase()
    return data.filter(item => 
      item.do_number?.toLowerCase().includes(query) ||
      item.vehicle_no?.toLowerCase().includes(query) ||
      item.client_name?.toLowerCase().includes(query) ||
      item.supervisor_name?.toLowerCase().includes(query)
    )
  }

  // Get filtered data based on active tab - specifically for CREATE tab focus
  const getFilteredData = () => {
    const filteredData = filterData(allDOs)
    
    // For CREATE tab focus, we want to show DOs created today with their current status
    switch (activeTab) {
      case "create":
      case "all":
        // Show all DOs created today, grouped by their current status
        return filteredData
      case "unassigned":
        // DOs created but not yet assigned by warehouse incharge
        return filteredData.filter(item => !item.is_assigned)
      case "assigned":
        // DOs assigned to supervisors but not yet picked
        return filteredData.filter(item => item.is_assigned && item.task_status === "not-picked")
      case "active":
        // DOs currently being loaded
        return filteredData.filter(item => item.task_status === "in-progress")
      case "completed":
        // DOs completed by supervisors
        return filteredData.filter(item => item.task_status === "completed")
      default:
        return filteredData
    }
  }

  // Render individual DO card with creation status focus
  const renderDOCard = (item: DOEntryWithProgress) => {
    const getStatusInfo = () => {
      if (!item.is_assigned) {
        return { 
          status: "Created - Not Assigned", 
          color: "bg-red-100 text-red-700 hover:bg-red-100",
          borderColor: "border-l-red-500",
          description: "Waiting for warehouse incharge to assign"
        }
      }
      
      switch (item.task_status) {
        case "completed":
          return { 
            status: "Completed ✅", 
            color: "bg-green-100 text-green-700 hover:bg-green-100",
            borderColor: "border-l-green-500",
            description: "Loading completed by supervisor"
          }
        case "in-progress":
          return { 
            status: "Loading in Progress", 
            color: "bg-orange-100 text-orange-700 hover:bg-orange-100",
            borderColor: "border-l-orange-500",
            description: "Currently being loaded"
          }
        case "not-picked":
          return { 
            status: "Assigned - Not Picked", 
            color: "bg-blue-100 text-blue-700 hover:bg-blue-100",
            borderColor: "border-l-blue-500",
            description: "Assigned to supervisor, waiting to be picked"
          }
        default:
          return { 
            status: "Unknown Status", 
            color: "bg-gray-100 text-gray-700 hover:bg-gray-100",
            borderColor: "border-l-gray-400",
            description: "Status unclear"
          }
      }
    }

    const statusInfo = getStatusInfo()

    return (
      <Card key={item.id} className={cn("border-l-4 hover:shadow-md transition-all", statusInfo.borderColor)}>
        <CardContent className="p-4">
          <div className="flex items-start justify-between mb-3">
            <div className="flex-1 min-w-0">
              <button
                onClick={() => router.push(`/do-details/${item.id}`)}
                className="text-blue-600 hover:text-blue-800 font-semibold text-lg truncate block hover:underline transition-colors"
              >
                {item.do_number}
              </button>
              <p className="text-gray-600 text-sm flex items-center gap-1 mt-1">
                <Calendar className="h-3 w-3" />
                Created: {dayjs(item.do_date || new Date()).format('MMM DD, HH:mm')}
              </p>
              <p className="text-gray-500 text-xs mt-1">{statusInfo.description}</p>
            </div>
            <div className="flex flex-col items-end gap-1">
              <Badge className={cn("text-xs", statusInfo.color)}>
                {statusInfo.status}
              </Badge>
              {!item.is_assigned && (
                <span className="text-xs text-red-600 font-medium">⚠️ Needs Assignment</span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="space-y-2">
              <div>
                <span className="text-gray-500 text-xs font-medium block">Vehicle</span>
                <span className="font-medium flex items-center gap-1">
                  <Truck className="h-3 w-3 text-gray-400" />
                  {item.vehicle_no || "N/A"}
                </span>
              </div>
              <div>
                <span className="text-gray-500 text-xs font-medium block">Client</span>
                <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 text-xs">
                  {item.client_name || "N/A"}
                </Badge>
              </div>
            </div>

            <div className="space-y-2">
              {item.actual_weight !== undefined && (
                <div>
                  <span className="text-gray-500 text-xs font-medium block">
                    {item.task_status === "completed" ? "Final Weight" : "Current Weight"}
                  </span>
                  <span className="font-medium flex items-center gap-1">
                    <Weight className="h-3 w-3 text-gray-400" />
                    {item.actual_weight} tons
                  </span>
                </div>
              )}
              
              {item.supervisor_name ? (
                <div>
                  <span className="text-gray-500 text-xs font-medium block">Assigned To</span>
                  <Badge variant="outline" className="bg-purple-50 text-purple-700 border-purple-200 text-xs">
                    {item.supervisor_name}
                  </Badge>
                </div>
              ) : item.is_assigned ? (
                <div>
                  <span className="text-gray-500 text-xs font-medium block">Status</span>
                  <span className="text-xs text-amber-600">Assigned (supervisor not visible)</span>
                </div>
              ) : (
                <div>
                  <span className="text-gray-500 text-xs font-medium block">Status</span>
                  <span className="text-xs text-red-600 font-medium">Awaiting Assignment</span>
                </div>
              )}
            </div>
          </div>

          {/* Additional details for in-progress and completed tasks */}
          {(item.bay_no || item.estimated_completion || item.time_remaining || item.actual_duration) && (
            <div className="mt-4 pt-3 border-t border-gray-100 grid grid-cols-2 gap-3 text-sm">
              {item.bay_no && (
                <div>
                  <span className="text-gray-500 text-xs font-medium block">Bay</span>
                  <Badge variant="outline" className="bg-purple-50 text-purple-700 border-purple-200 text-xs flex items-center gap-1 w-fit">
                    <MapPin className="h-3 w-3" />
                    {item.bay_no}
                  </Badge>
                </div>
              )}
              
              {item.task_status === "in-progress" && (item.estimated_completion || item.time_remaining) && (
                <div>
                  <span className="text-gray-500 text-xs font-medium block">ETC</span>
                  <div className="flex items-center gap-1 text-xs">
                    <Timer className="h-3 w-3 text-orange-500" />
                    <span className={cn(
                      "font-medium",
                      item.time_remaining?.includes("Late") ? "text-red-600" : "text-orange-600"
                    )}>
                      {item.estimated_completion || item.time_remaining || "N/A"}
                    </span>
                  </div>
                </div>
              )}
              
              {item.task_status === "completed" && item.actual_duration && (
                <div>
                  <span className="text-gray-500 text-xs font-medium block">Duration</span>
                  <span className="font-medium text-green-600">{item.actual_duration}</span>
                </div>
              )}
            </div>
          )}

          {/* Action buttons */}
          {item.task_status === "in-progress" && item.loading_task_id && (
            <div className="mt-3 pt-3 border-t border-gray-100">
              <Button
                variant="outline"
                size="sm"
                onClick={() => router.push(`/loading-timer?id=${item.loading_task_id}`)}
                className="text-green-600 border-green-200 hover:bg-green-50 w-full"
              >
                <PlayCircle className="h-3 w-3 mr-1" />
                View Loading Progress
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    )
  }

  // Render content based on active tab
  const renderContent = () => {
    if (loading) {
      return (
        <div className="flex justify-center items-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        </div>
      )
    }

    const filteredData = getFilteredData()

    if (filteredData.length === 0) {
      const getEmptyState = () => {
        switch (activeTab) {
          case "unassigned":
            return {
              icon: AlertCircle,
              title: "No unassigned DOs",
              description: "All DOs created today have been assigned"
            }
          case "assigned":
            return {
              icon: Users,
              title: "No assigned DOs waiting",
              description: "No DOs are waiting to be picked by supervisors"
            }
          case "active":
            return {
              icon: Activity,
              title: "No active loading",
              description: "No DOs are currently being loaded"
            }
          case "completed":
            return {
              icon: CheckCircle,
              title: "No completed DOs",
              description: "No DOs have been completed today"
            }
          case "create":
          case "all":
          default:
            return {
              icon: Package,
              title: "No DOs created today",
              description: "No delivery orders were created on this date"
            }
        }
      }

      const emptyState = getEmptyState()

      return (
        <div className="text-center py-8 text-gray-500">
          <emptyState.icon className="h-12 w-12 mx-auto mb-4 text-gray-300" />
          <p className="text-lg font-medium mb-2">{emptyState.title}</p>
          <p className="text-sm">{emptyState.description}</p>
        </div>
      )
    }

    return (
      <div className="space-y-3">
        {/* Section Header */}
        <div className="flex items-center gap-2 mb-4">
          {(activeTab === "unassigned") && <AlertCircle className="h-5 w-5 text-red-600" />}
          {(activeTab === "assigned") && <Users className="h-5 w-5 text-blue-600" />}
          {(activeTab === "active") && <PlayCircle className="h-5 w-5 text-orange-600" />}
          {(activeTab === "completed") && <CheckCircle className="h-5 w-5 text-green-600" />}
          {(activeTab === "all" || activeTab === "create") && <Package className="h-5 w-5 text-gray-600" />}
          
          <h3 className="text-lg font-semibold text-gray-900">
            {activeTab === "all" || activeTab === "create" ? "DOs Created Today" : 
             activeTab === "unassigned" ? "Unassigned DOs" :
             activeTab === "assigned" ? "Assigned DOs" :
             activeTab === "active" ? "Loading in Progress" :
             activeTab === "completed" ? "Completed DOs" : "DOs"}
          </h3>
          <Badge className="bg-gray-100 text-gray-800 hover:bg-gray-100">
            {filteredData.length}
          </Badge>
        </div>

        {/* DO Cards */}
        {filteredData.map(renderDOCard)}
      </div>
    )
  }

  return (
    <div className="pb-4">
      {refreshing && (
        <div className="fixed top-4 right-4 z-50 bg-blue-500 text-white px-3 py-2 rounded-lg shadow-lg flex items-center gap-2">
          <div className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent"></div>
          <span className="text-sm">Refreshing...</span>
        </div>
      )}
      
      <div className="px-1">
        {renderContent()}
      </div>
    </div>
  )
}

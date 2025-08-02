"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { 
  Users, 
  Truck, 
  Clock,
  AlertCircle
} from "lucide-react"
import { fetchSupervisorDashboardData, SupervisorTaskData } from "@/utils/supervisor-data-fetcher"

interface SupervisorTableProps {
  searchQuery?: string
  dateFilter?: string
}

export default function SupervisorTable({ searchQuery = "", dateFilter }: SupervisorTableProps) {
  const [supervisorData, setSupervisorData] = useState<SupervisorTaskData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  useEffect(() => {
    const loadSupervisorData = async () => {
      setLoading(true)
      setError(null)
      
      try {
        const selectedDate = dateFilter || new Date().toISOString().split('T')[0]
        const data = await fetchSupervisorDashboardData(selectedDate)
        setSupervisorData(data)
      } catch (err) {
        console.error("Error loading supervisor data:", err)
        setError("Failed to load supervisor data")
      } finally {
        setLoading(false)
      }
    }

    loadSupervisorData()
  }, [dateFilter])

  // Filter data based on search query
  const filteredData = supervisorData.filter(supervisor => 
    supervisor.supervisorName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    supervisor.bay.toLowerCase().includes(searchQuery.toLowerCase()) ||
    supervisor.currentVehicle.toLowerCase().includes(searchQuery.toLowerCase()) ||
    supervisor.currentDoNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
    supervisor.clientName.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return 'text-blue-600 bg-blue-50'
      case 'completed':
        return 'text-green-600 bg-green-50'
      case 'pending':
        return 'text-amber-600 bg-amber-50'
      default:
        return 'text-gray-600 bg-gray-50'
    }
  }

  const handleCardClick = (supervisorId: number) => {
    const currentDate = dateFilter || new Date().toISOString().split('T')[0]
    router.push(`/supervisor-details/${supervisorId}?date=${currentDate}`)
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center py-8">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-500">Loading supervisor data...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="text-center py-8">
        <AlertCircle className="h-8 w-8 text-red-600 mx-auto mb-4" />
        <p className="text-red-600 font-medium">{error}</p>
      </div>
    )
  }

  if (filteredData.length === 0) {
    return (
      <div className="text-center py-16">
        <Users className="h-12 w-12 text-gray-400 mx-auto mb-4" />
        <h3 className="text-lg font-semibold text-gray-800 mb-2">No Supervisor Tasks</h3>
        <p className="text-gray-500 text-sm">No supervisor activities found for the selected date</p>
      </div>
    )
  }

  return (
    <div className="p-3">
      <div className="grid gap-1.5">
        {filteredData.map((supervisor) => (
          <div 
            key={supervisor.supervisorId} 
            className="bg-white border border-gray-200 rounded-lg p-2.5 hover:shadow-md transition-all cursor-pointer hover:border-blue-300"
            onClick={() => handleCardClick(supervisor.supervisorId)}
          >
            {/* Row 1: Supervisor Name | Bay | Status */}
            <div className="grid grid-cols-3 gap-2 mb-1.5">
              <div>
                <p className="text-sm font-medium text-gray-900">{supervisor.supervisorName}</p>
                <p className="text-xs text-gray-600">{supervisor.totalTasks} task{supervisor.totalTasks !== 1 ? 's' : ''}</p>
              </div>
              <div>
                <p className="text-sm font-medium text-blue-700">Bay {supervisor.bay}</p>
              </div>
              <div>
                <Badge className={`${getStatusColor(supervisor.status)} border-0 text-xs px-1.5 py-0.5`}>
                  {supervisor.status.toUpperCase()}
                </Badge>
              </div>
            </div>

            {/* Row 2: Current Vehicle | Progress | ETA */}
            <div className="grid grid-cols-3 gap-2 mb-1.5">
              <div>
                <p className="text-sm font-medium text-gray-900">{supervisor.currentVehicle}</p>
                <p className="text-xs text-gray-600">{supervisor.currentDoNumber}</p>
              </div>
              <div>
                <div className="flex items-center space-x-1 mb-1">
                  <span className="text-xs font-medium text-gray-700">{supervisor.progress}%</span>
                </div>
                <Progress value={supervisor.progress} className="h-1" />
              </div>
              <div className="flex items-center space-x-1">
                <Clock className="h-3 w-3 text-amber-600" />
                <p className="text-sm font-medium text-amber-700">
                  {supervisor.eta || "N/A"}
                </p>
              </div>
            </div>

            {/* Row 3: Next Truck */}
            <div className="flex items-center space-x-1">
              <Truck className="h-3 w-3 text-purple-600" />
              <p className="text-sm font-medium text-purple-700">
                {supervisor.nextTruck || "No truck scheduled"}
              </p>
              {supervisor.nextDoNumber && (
                <span className="text-xs text-gray-600">({supervisor.nextDoNumber})</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
} 
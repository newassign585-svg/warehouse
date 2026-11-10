"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Badge } from "@/components/ui/badge"
import { 
  Users, 
  Truck, 
  AlertCircle,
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
        const selectedDate = dateFilter || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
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
      case 'active':
        return 'bg-orange-500'
      case 'completed':
        return 'bg-green-500'
      case 'pending':
        return 'bg-amber-500'
      default:
        return 'bg-blue-500'
    }
  }

  const handleCardClick = (supervisorId: number) => {
    const currentDate = dateFilter || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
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
    <div className="bg-white min-h-screen">
      <div className="divide-y divide-gray-100">
        {filteredData.map((supervisor) => {
        // Handle multiple vehicles display with strict typing
        type VehicleItem = SupervisorTaskData["allActiveVehicles"][number]
        const vehicles: VehicleItem[] = supervisor.allActiveVehicles && supervisor.allActiveVehicles.length > 0 
          ? supervisor.allActiveVehicles 
          : [{
              vehicleNo: supervisor.currentVehicle,
              doNumber: supervisor.currentDoNumber,
              status: supervisor.status,
              progress: supervisor.progress,
              clientName: supervisor.clientName,
              eta: supervisor.eta,
              bayNo: supervisor.bay,
              loaderNames: [] as string[],
            }]

        return (
          <div
            key={supervisor.supervisorId}
            className="bg-white hover:bg-gray-50 transition-all cursor-pointer"
            onClick={() => handleCardClick(supervisor.supervisorId)}
          >
            {/* Single Status Dot and Supervisor Name Header */}
            <div className="flex items-center px-3 py-2 border-b border-gray-100">
              <div className={`w-3 h-3 ${getStatusDotColor(supervisor.status)} rounded-full flex-shrink-0 mr-3 shadow-sm`}></div>
              <p className="text-sm font-semibold text-gray-900 flex-1">{supervisor.supervisorName}</p>
              <Badge className={`text-xs px-2 py-0.5 ${getStatusColor(supervisor.status)}`}>
                {supervisor.status.toUpperCase()}
              </Badge>
            </div>

            {/* Vehicle entries */}
            {vehicles.map((vehicle, vehicleIndex) => (
              <div key={vehicleIndex} className="px-3 py-2 hover:bg-gray-50 active:bg-gray-100">
                {/* Main Content */}
                <div className="space-y-2">
                  {/* Row 1: Vehicle Number | Progress Bar | ETA */}
                  <div className="grid grid-cols-3 gap-2 items-center">
                    <p className="text-sm font-semibold text-gray-900 truncate">{vehicle.vehicleNo}</p>
                    <div className="flex flex-col items-center gap-1">
                      <div className="flex items-center gap-1 w-full">
                        <div className="flex-1 bg-gray-200 rounded-full h-1.5">
                          <div 
                            className="bg-blue-500 h-1.5 rounded-full transition-all duration-300" 
                            style={{ width: `${vehicle.progress}%` }}
                          ></div>
                        </div>
                        <span className="text-xs text-indigo-600 font-medium">{vehicle.progress}%</span>
                      </div>
                    </div>
                    <p className="text-xs text-orange-600 truncate text-right">
                      {vehicle.eta ? `ETA: ${vehicle.eta}` : "ETA: N/A"}
                    </p>
                  </div>
                  
                  {/* Row 2: Bay Number | DO Number | Loader count */}
                  <div className="grid grid-cols-3 gap-2 items-center">
                    <p className="text-xs text-gray-500 truncate">
                      {vehicle.bayNo ? `Bay: ${vehicle.bayNo}` : `Bay: ${supervisor.bay}`}
                    </p>
                    <p className="text-xs text-purple-600 truncate text-center">
                      {vehicle.doNumber || "N/A"}
                    </p>
                    <p className="text-xs text-gray-500 truncate text-right">
                      {vehicle.loaderNames && vehicle.loaderNames.length > 0
                        ? `Loaders=${vehicle.loaderNames.length}`
                        : "Loaders=0"}
                    </p>
                  </div>
                </div>
              </div>
            ))}

            {/* Next Truck Section - Only show once per supervisor */}
            {supervisor.nextTruck && (
              <div className="px-3 py-2 bg-purple-50 border-t border-gray-100">
                <div className="flex items-center gap-2">
                  <Truck className="h-3 w-3 text-purple-600" />
                  <p className="text-xs text-purple-600 font-medium">
                    Next: {supervisor.nextTruck}
                  </p>
                  {supervisor.nextDoNumber && (
                    <span className="text-xs text-gray-500">({supervisor.nextDoNumber})</span>
                  )}
                </div>
              </div>
            )}
          </div>
        )
      })}
      </div>
    </div>
  )
} 
"use client"

import React, { useState, useEffect } from "react"
// import { useRouter } from "next/navigation"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { User, AlertCircle } from "lucide-react"
import Link from "next/link"
import { fetchCompactLoaderData, CompactLoaderData } from "@/utils/loader-data-fetcher"

interface CompactLoaderTableProps {
  searchQuery?: string
  dateFilter?: string
}

/**
 * Compact Loader Table Component
 * 
 * Displays loader data in a simplified 2-row format:
 * Row 1: Name | Bay | Status (Active/Inactive)  
 * Row 2: Supervisor Name | Vehicle Name | ETC (Expected Time of Completion)
 * 
 * ETC shows planned end time for active loading tasks, "Loading..." if no planned time,
 * or "Standby" for inactive loaders.
 * 
 * Uses same styling as DO warehouse view with orange status colors
 */

export default function CompactLoaderTable({ searchQuery = "", dateFilter }: CompactLoaderTableProps) {
  const [loaderData, setLoaderData] = useState<CompactLoaderData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // const router = useRouter()

  useEffect(() => {
    const loadLoaderData = async () => {
      setLoading(true)
      setError(null)
      
      try {
        const selectedDate = dateFilter || new Date().toISOString().split('T')[0]
        console.log("🔍 Loading compact loader data for date:", selectedDate)
        const data = await fetchCompactLoaderData(selectedDate)
        console.log("✅ Compact loader data loaded:", data)
        setLoaderData(data)
        
        if (data.length === 0) {
          setError("No loaders found for this date.")
        }
      } catch (err) {
        console.error("❌ Error loading compact loader data:", err)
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
    loader.vehicle_no?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    loader.do_number?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    loader.client_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    loader.supervisor_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    loader.bay_number?.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const getStatusColor = (status: string, isActive: boolean) => {
    // Simple active/inactive color scheme
    return isActive ? 'bg-orange-100 text-orange-700' : 'bg-gray-100 text-gray-700'
  }

  const getDotColor = (status: string, isActive: boolean) => {
    // Simple active/inactive dot colors
    return isActive ? 'bg-orange-500' : 'bg-gray-500'
  }



  // const handleRowClick = (loaderId: number) => {
  //   const currentDate = dateFilter || new Date().toISOString().split('T')[0]
  //   router.push(`/loader-details/${loaderId}?date=${currentDate}`)
  // }

  if (loading) {
    return (
      <div className="flex justify-center items-center py-8">
        <div className="text-center">
          <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600 mx-auto mb-3"></div>
          <p className="text-sm text-gray-500">Loading loader data...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <Card className="p-6 text-center">
        <AlertCircle className="h-8 w-8 text-red-500 mx-auto mb-2" />
        <div className="text-sm text-red-600 mb-1">Error</div>
        <div className="text-xs text-gray-600">{error}</div>
      </Card>
    )
  }

  if (filteredData.length === 0) {
    return (
      <Card className="p-6 text-center">
        <User className="h-8 w-8 text-gray-400 mx-auto mb-2" />
        <div className="text-sm text-gray-500 mb-1">No Loaders Found</div>
        <div className="text-xs text-gray-600">
          {searchQuery 
            ? `No loaders found matching "${searchQuery}"`
            : "No loader activities found for the selected date."
          }
        </div>
      </Card>
    )
  }

  return (
    <div className="bg-white min-h-screen">
      <div className="divide-y divide-gray-100">
        {filteredData.map((loader) => (
        <Link
          key={loader.loader_id}
          href={`/loader-details/${loader.loader_id}?date=${dateFilter || new Date().toISOString().split('T')[0]}`}
        >
          <div className="flex items-start px-3 py-2 hover:bg-gray-50 active:bg-gray-100">
            {/* Status Dot at the very start */}
            <div className={`w-3 h-3 ${getDotColor(loader.status, loader.is_active)} rounded-full flex-shrink-0 mr-3 mt-1 shadow-sm`}></div>
            
            {/* Main Content */}
            <div className="flex-1 min-w-0">
              <div className="space-y-2">
                {/* Row 1: Loader Name | Bay | Status */}
                <div className="grid grid-cols-3 gap-2 items-center">
                  <p className="text-sm font-semibold text-gray-900 truncate">{loader.loader_name}</p>
                  <p className="text-xs text-gray-600 truncate text-center">
                    {loader.bay_number ? `Bay ${loader.bay_number}` : "No bay"}
                  </p>
                  <div className="flex justify-end">
                    <Badge className={`text-xs px-2 py-0.5 ${getStatusColor(loader.status, loader.is_active)}`}>
                      {loader.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                  </div>
                </div>
                
                {/* Row 2: Supervisor Name | Vehicle Name | ETC of Vehicle */}
                <div className="grid grid-cols-3 gap-2 items-center">
                  <p className="text-xs text-purple-600 truncate">
                    {loader.supervisor_name || "No supervisor"}
                  </p>
                  <p className="text-xs text-gray-600 truncate text-center">
                    {loader.vehicle_no || "No vehicle"}
                  </p>
                  <p className="text-xs text-gray-500 truncate text-right">
                    {loader.is_active && loader.planned_end_time ? (
                      <span className="text-orange-600">
                        ETC: {new Date(loader.planned_end_time).toLocaleTimeString("en-US", {
                          hour: "2-digit",
                          minute: "2-digit",
                          hour12: true,
                        })}
                      </span>
                    ) : loader.is_active ? (
                      <span className="text-orange-600">Loading...</span>
                    ) : (
                      <span className="text-gray-400">Standby</span>
                    )}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </Link>
        ))}
      </div>
    </div>
  )
}
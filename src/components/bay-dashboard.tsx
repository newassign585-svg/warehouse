"use client"

import React, { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
// import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Badge } from "@/components/ui/badge"
import { Search, Calendar, MapPin, Truck, TrendingUp, Activity } from "lucide-react"
import BayTable from "./bay-table"
import { fetchBayDashboardData } from "@/utils/bay-data-fetcher"
import type { BayTaskData } from "@/types/bay-types"

function BayDashboardContent() {
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedDate, setSelectedDate] = useState(() => {
    return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
  })
  const [activeTab, setActiveTab] = useState("all")
  const [bayData, setBayData] = useState<BayTaskData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    loadBayData()
  }, [selectedDate])

  const loadBayData = async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await fetchBayDashboardData(selectedDate)
      setBayData(data)
      if (data.length === 0) {
        setError("No bay data found for the selected date. Please check if there are any loading tasks assigned to bays for this date.")
      }
    } catch (error) {
      console.error("Error loading bay data:", error)
      setError("Failed to load bay data. Please try again.")
    } finally {
      setLoading(false)
    }
  }

  // Filter data based on active tab
  const getFilteredData = () => {
    switch (activeTab) {
      case "active":
        return bayData.filter(bay => bay.is_active)
      case "idle":
        return bayData.filter(bay => !bay.is_active)
      case "high-util":
        return bayData.filter(bay => bay.utilization_rate >= 70)
      default:
        return bayData
    }
  }

  const filteredData = getFilteredData()

  // Calculate summary statistics
  const summaryStats = {
    totalBays: bayData.length,
    activeBays: bayData.filter(bay => bay.is_active).length,
    idleBays: bayData.filter(bay => !bay.is_active).length,
    totalTasks: bayData.reduce((sum, bay) => sum + bay.total_tasks, 0),
    completedTasks: bayData.reduce((sum, bay) => sum + bay.completed_tasks, 0),
    activeTasks: bayData.reduce((sum, bay) => sum + bay.active_tasks, 0),
    totalTonnage: bayData.reduce((sum, bay) => sum + bay.total_tonnage_planned, 0),
    completedTonnage: bayData.reduce((sum, bay) => sum + bay.total_tonnage_completed, 0),
    avgUtilization: bayData.length > 0 ? Math.round(bayData.reduce((sum, bay) => sum + bay.utilization_rate, 0) / bayData.length) : 0,
    trucksInQueue: bayData.reduce((sum, bay) => sum + bay.trucks_in_queue, 0)
  }

  if (loading) {
    return (
      <div className="p-6 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[...Array(4)].map((_, index) => (
            <Card key={index} className="animate-pulse">
              <CardContent className="p-4">
                <div className="h-4 bg-gray-200 rounded mb-2"></div>
                <div className="h-8 bg-gray-200 rounded mb-2"></div>
                <div className="h-3 bg-gray-200 rounded w-2/3"></div>
              </CardContent>
            </Card>
          ))}
        </div>
        <Card className="animate-pulse">
          <CardContent className="p-4">
            <div className="h-8 bg-gray-200 rounded mb-4"></div>
            <div className="h-40 bg-gray-200 rounded"></div>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header with Date Selector */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Bay Operations Dashboard</h1>
          <p className="text-gray-500">Monitor loading activities across all warehouse bays</p>
        </div>
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-gray-500" />
          <Input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="w-auto"
          />
        </div>
      </div>

      {/* Summary Statistics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-l-4 border-l-blue-500">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Total Bays</p>
                <p className="text-2xl font-bold text-blue-600">{summaryStats.totalBays}</p>
                <p className="text-xs text-gray-500">
                  {summaryStats.activeBays} active, {summaryStats.idleBays} idle
                </p>
              </div>
              <MapPin className="h-8 w-8 text-blue-500 opacity-80" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-green-500">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Tasks Today</p>
                <p className="text-2xl font-bold text-green-600">{summaryStats.totalTasks}</p>
                <p className="text-xs text-gray-500">
                  {summaryStats.completedTasks} completed, {summaryStats.activeTasks} active
                </p>
              </div>
              <Activity className="h-8 w-8 text-green-500 opacity-80" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-purple-500">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Tonnage</p>
                <p className="text-2xl font-bold text-purple-600">
                  {Math.round(summaryStats.completedTonnage * 100) / 100}T
                </p>
                <p className="text-xs text-gray-500">
                  of {Math.round(summaryStats.totalTonnage * 100) / 100}T planned
                </p>
              </div>
              <TrendingUp className="h-8 w-8 text-purple-500 opacity-80" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-amber-500">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Queue Status</p>
                <p className="text-2xl font-bold text-amber-600">{summaryStats.trucksInQueue}</p>
                <p className="text-xs text-gray-500">
                  trucks waiting • {summaryStats.avgUtilization}% avg utilization
                </p>
              </div>
              <Truck className="h-8 w-8 text-amber-500 opacity-80" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Search and Filter Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MapPin className="h-5 w-5" />
            Bay Activities
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col md:flex-row gap-4 mb-6">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
              <Input
                placeholder="Search by bay number, vehicle, DO number, client, or supervisor..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
            
            {/* Quick Filter Buttons */}
            <div className="flex gap-2">
              <Button
                variant={activeTab === "all" ? "default" : "outline"}
                size="sm"
                onClick={() => setActiveTab("all")}
              >
                All Bays ({bayData.length})
              </Button>
              <Button
                variant={activeTab === "active" ? "default" : "outline"}
                size="sm"
                onClick={() => setActiveTab("active")}
              >
                Active ({summaryStats.activeBays})
              </Button>
              <Button
                variant={activeTab === "idle" ? "default" : "outline"}
                size="sm"
                onClick={() => setActiveTab("idle")}
              >
                Idle ({summaryStats.idleBays})
              </Button>
              <Button
                variant={activeTab === "high-util" ? "default" : "outline"}
                size="sm"
                onClick={() => setActiveTab("high-util")}
              >
                High Utilization
              </Button>
            </div>
          </div>

          {/* Error Display */}
          {error && (
            <Card className="mb-6 border-red-200 bg-red-50">
              <CardContent className="p-4">
                <div className="flex items-center gap-2 text-red-600">
                  <Activity className="h-4 w-4" />
                  <span className="font-medium">No Data Available</span>
                </div>
                <p className="text-red-600 text-sm mt-1">{error}</p>
              </CardContent>
            </Card>
          )}

          {/* Filter Summary */}
          {filteredData.length !== bayData.length && (
            <div className="mb-4 flex items-center gap-2 text-sm text-gray-600">
              <span>Showing {filteredData.length} of {bayData.length} bays</span>
              {searchQuery && (
                <Badge variant="outline">
                   Search: &quot;{searchQuery}&quot;
                </Badge>
              )}
              {activeTab !== "all" && (
                <Badge variant="outline">
                  Filter: {activeTab.replace('-', ' ')}
                </Badge>
              )}
            </div>
          )}

          {/* Bay Table */}
          <BayTable 
            searchQuery={searchQuery}
            dateFilter={selectedDate}
          />
        </CardContent>
      </Card>
    </div>
  )
}

export default function BayDashboard() {
  return <BayDashboardContent />
}
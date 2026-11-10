"use client"

import React, { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { 
  MapPin, 
  Truck, 
  Users, 
  Clock, 
  // TrendingUp, 
  Activity, 
  Package,
  // BarChart3,
  Calendar,
  Search,
  User,
  // Phone
} from "lucide-react"
import { fetchBayDashboardData } from "@/utils/bay-data-fetcher"
import type { BayTaskData } from "@/types/bay-types"

interface BayStatsCardProps {
  bay: BayTaskData
  onClick: () => void
}

function BayStatsCard({ bay, onClick }: BayStatsCardProps) {
  const getStatusColor = (isActive: boolean) => {
    return isActive 
      ? 'text-green-600 bg-green-50' 
      : 'text-gray-600 bg-gray-50'
  }

  const formatTime = (timeString: string | null) => {
    if (!timeString) return "N/A"
    return new Date(timeString).toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
  }

  return (
    <Card 
      className="hover:shadow-lg transition-all duration-200 cursor-pointer border-l-4 border-l-blue-500"
      onClick={onClick}
    >
      <CardContent className="p-4">
        {/* Bay Header */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <MapPin className="h-5 w-5 text-blue-600" />
            <h3 className="font-bold text-lg">Bay {bay.bay_number}</h3>
          </div>
          <Badge className={getStatusColor(bay.is_active)}>
            {bay.is_active ? "Active" : "Idle"}
          </Badge>
        </div>

        {/* Bay Statistics */}
        <div className="grid grid-cols-3 gap-2 mb-3">
          <div className="text-center">
            <div className="text-lg font-bold text-blue-600">{bay.total_tasks}</div>
            <div className="text-xs text-gray-500">Total Tasks</div>
          </div>
          <div className="text-center">
            <div className="text-lg font-bold text-green-600">{bay.completed_tasks}</div>
            <div className="text-xs text-gray-500">Completed</div>
          </div>
          <div className="text-center">
            <div className="text-lg font-bold text-amber-600">{bay.utilization_rate}%</div>
            <div className="text-xs text-gray-500">Utilization</div>
          </div>
        </div>

        {/* Current Task Info */}
        {bay.current_task ? (
          <div className="space-y-2 mb-3">
            <div className="text-sm">
              <div className="flex items-center gap-2 mb-1">
                <Truck className="h-4 w-4 text-gray-500" />
                <span className="font-medium">{bay.current_task.vehicle_no || "N/A"}</span>
                <Badge className="bg-blue-100 text-blue-800">
                  {bay.current_task.status.replace('_', ' ')}
                </Badge>
              </div>
              <div className="text-gray-600">
                DO: {bay.current_task.do_number} • {bay.current_task.client_name || "N/A"}
              </div>
            </div>
            
            {/* Progress */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span>Progress</span>
                <span>{bay.current_task.progress}%</span>
              </div>
              <Progress value={bay.current_task.progress} className="h-2" />
              <div className="flex justify-between text-xs text-gray-500 mt-1">
                <span>{bay.current_task.completed_tonnage}T</span>
                <span>{bay.current_task.total_tonnage}T</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-3 text-gray-500">
            <Activity className="h-6 w-6 mx-auto mb-1 opacity-50" />
            <div className="text-sm">No active task</div>
          </div>
        )}

        {/* Overall Progress */}
        <div className="border-t pt-3">
          <div className="flex justify-between text-xs mb-1">
            <span>Daily Progress</span>
            <span>{bay.overall_progress}%</span>
          </div>
          <Progress value={bay.overall_progress} className="h-1" />
          <div className="flex justify-between text-xs text-gray-500 mt-1">
            <span>{bay.total_tonnage_completed}T completed</span>
            <span>{bay.total_tonnage_planned}T planned</span>
          </div>
        </div>

        {/* Additional Info */}
        <div className="flex justify-between text-xs text-gray-500 mt-2">
          {bay.trucks_in_queue > 0 && (
            <span>{bay.trucks_in_queue} in queue</span>
          )}
          {bay.last_activity && (
            <span>Last: {formatTime(bay.last_activity)}</span>
          )}
          {bay.avg_loading_time && (
            <span>Avg: {bay.avg_loading_time}h</span>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

export default function BayStatsDashboard() {
  const [bayStats, setBayStats] = useState<BayTaskData[]>([])
  const [selectedBay, setSelectedBay] = useState<BayTaskData | null>(null)
  const [selectedDate, setSelectedDate] = useState(() => {
    return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
  })
  const [activeTab, setActiveTab] = useState("overview")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")

  useEffect(() => {
    loadBayStats()
  }, [selectedDate])

  const loadBayStats = async () => {
    setLoading(true)
    setError(null)
    console.log("🔍 Loading bay stats for date:", selectedDate)
    try {
      const stats = await fetchBayDashboardData(selectedDate)
      console.log("✅ Received bay stats:", stats)
      setBayStats(stats)
      if (stats.length > 0 && !selectedBay) {
        setSelectedBay(stats[0])
      }
      if (stats.length === 0) {
        setError(
          "No bay data found for the selected date. Please check if there are any loading tasks assigned to bays for this date.",
        )
      }
    } catch (error) {
      console.error("❌ Error loading bay stats:", error)
      setError("Failed to load bay statistics. Please try again.")
    } finally {
      setLoading(false)
    }
  }

  // Filter bays based on search query
  const filteredBayStats = bayStats.filter(bay =>
    bay.bay_number.toLowerCase().includes(searchQuery.toLowerCase()) ||
    bay.current_task?.vehicle_no?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    bay.current_task?.do_number?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    bay.current_task?.client_name?.toLowerCase().includes(searchQuery.toLowerCase())
  )

  if (loading) {
    return (
      <div className="p-6 space-y-6">
        <div className="animate-pulse">
          <div className="h-8 bg-gray-200 rounded w-1/3 mb-4"></div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-1 space-y-4">
              {[...Array(3)].map((_, index) => (
                <div key={index} className="h-32 bg-gray-200 rounded"></div>
              ))}
            </div>
            <div className="lg:col-span-2">
              <div className="h-96 bg-gray-200 rounded"></div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="p-6">
        <Card>
          <CardContent className="text-center py-12">
            <Activity className="h-12 w-12 mx-auto text-gray-400 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No Data Available</h3>
            <p className="text-gray-500 mb-4">{error}</p>
            <Button onClick={loadBayStats}>Try Again</Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Bay Statistics Dashboard</h1>
          <p className="text-gray-500">Comprehensive analytics for warehouse bay operations</p>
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Bay List */}
        <div className="lg:col-span-1">
          <Card className="border-0 shadow-sm h-full">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="h-5 w-5 text-blue-600" />
                Bays ({filteredBayStats.length})
              </CardTitle>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                <Input
                  placeholder="Search bays, vehicles, DOs..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10"
                />
              </div>
            </CardHeader>
            <CardContent className="space-y-3 max-h-[600px] overflow-y-auto">
              {filteredBayStats.length === 0 ? (
                <div className="text-center py-8 text-gray-500">
                  <MapPin className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  <div>No bays found</div>
                </div>
              ) : (
                filteredBayStats.map((bay) => (
                  <BayStatsCard
                    key={bay.id}
                    bay={bay}
                    onClick={() => setSelectedBay(bay)}
                  />
                ))
              )}
            </CardContent>
          </Card>
        </div>

        {/* Detailed Stats */}
        <div className="lg:col-span-2">
          {selectedBay ? (
            <Tabs value={activeTab} onValueChange={setActiveTab}>
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="tasks">Task Details</TabsTrigger>
                <TabsTrigger value="breakdown">Breakdown</TabsTrigger>
              </TabsList>

              <TabsContent value="overview" className="space-y-4">
                {/* Bay Header */}
                <Card className="border-0 shadow-sm">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-xl flex items-center justify-center">
                        <MapPin className="h-6 w-6 text-white" />
                      </div>
                      <div>
                        <h3 className="text-lg font-bold text-gray-900">Bay {selectedBay.bay_number}</h3>
                        <p className="text-sm text-gray-500">Loading Bay</p>
                        <Badge className={selectedBay.is_active ? "bg-green-100 text-green-800" : "bg-gray-100 text-gray-800"}>
                          {selectedBay.is_active ? "Active" : "Idle"}
                        </Badge>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Performance Metrics */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <Card className="border-0 shadow-sm">
                    <CardContent className="p-4 text-center">
                      <div className="text-2xl font-bold text-blue-600">{selectedBay.total_tasks}</div>
                      <div className="text-sm text-gray-600">Total Tasks</div>
                    </CardContent>
                  </Card>
                  <Card className="border-0 shadow-sm">
                    <CardContent className="p-4 text-center">
                      <div className="text-2xl font-bold text-green-600">{selectedBay.completed_tasks}</div>
                      <div className="text-sm text-gray-600">Completed</div>
                    </CardContent>
                  </Card>
                  <Card className="border-0 shadow-sm">
                    <CardContent className="p-4 text-center">
                      <div className="text-2xl font-bold text-amber-600">{selectedBay.active_tasks}</div>
                      <div className="text-sm text-gray-600">Active</div>
                    </CardContent>
                  </Card>
                  <Card className="border-0 shadow-sm">
                    <CardContent className="p-4 text-center">
                      <div className="text-2xl font-bold text-purple-600">{selectedBay.utilization_rate}%</div>
                      <div className="text-sm text-gray-600">Utilization</div>
                    </CardContent>
                  </Card>
                </div>

                {/* Tonnage Progress */}
                <Card className="border-0 shadow-sm">
                  <CardHeader>
                    <CardTitle className="text-lg">Tonnage Progress</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      <div className="flex justify-between">
                        <span>Completed</span>
                        <span className="font-medium">{selectedBay.total_tonnage_completed}T</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Planned</span>
                        <span className="font-medium">{selectedBay.total_tonnage_planned}T</span>
                      </div>
                      <Progress value={selectedBay.overall_progress} className="h-3" />
                      <div className="text-center text-sm text-gray-600">
                        {selectedBay.overall_progress}% Complete
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Current Task Info */}
                {selectedBay.current_task && (
                  <Card className="border-0 shadow-sm">
                    <CardHeader>
                      <CardTitle className="text-lg">Current Loading Task</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <div className="flex items-center gap-2">
                            <Truck className="h-4 w-4 text-gray-500" />
                            <span>Vehicle: <strong>{selectedBay.current_task.vehicle_no || "N/A"}</strong></span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Package className="h-4 w-4 text-gray-500" />
                            <span>DO: <strong>{selectedBay.current_task.do_number}</strong></span>
                          </div>
                          <div className="flex items-center gap-2">
                            <User className="h-4 w-4 text-gray-500" />
                            <span>Client: <strong>{selectedBay.current_task.client_name || "N/A"}</strong></span>
                          </div>
                        </div>
                        <div className="space-y-2">
                          <div className="flex items-center gap-2">
                            <Users className="h-4 w-4 text-gray-500" />
                            <span>Supervisor: <strong>{selectedBay.current_task.supervisor_name || "N/A"}</strong></span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Users className="h-4 w-4 text-gray-500" />
                            <span>Active Loaders: <strong>{selectedBay.current_task.active_loaders_count}/{selectedBay.current_task.assigned_loaders.length}</strong></span>
                          </div>
                          {selectedBay.current_task.eta && (
                            <div className="flex items-center gap-2">
                              <Clock className="h-4 w-4 text-gray-500" />
                              <span>ETC: <strong>{selectedBay.current_task.eta}</strong></span>
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="mt-4">
                        <div className="flex justify-between text-sm mb-2">
                          <span>Task Progress</span>
                          <span>{selectedBay.current_task.progress}%</span>
                        </div>
                        <Progress value={selectedBay.current_task.progress} className="h-2" />
                        <div className="flex justify-between text-xs text-gray-500 mt-1">
                          <span>{selectedBay.current_task.completed_tonnage}T completed</span>
                          <span>{selectedBay.current_task.total_tonnage}T planned</span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}
              </TabsContent>

              <TabsContent value="tasks" className="space-y-4">
                <Card className="border-0 shadow-sm">
                  <CardHeader>
                    <CardTitle>All Tasks for Bay {selectedBay.bay_number}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {selectedBay.all_tasks.length === 0 ? (
                      <div className="text-center py-8 text-gray-500">
                        <Activity className="h-8 w-8 mx-auto mb-2 opacity-50" />
                        <div>No tasks found for this bay</div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {selectedBay.all_tasks.map((task) => (
                          <Card key={task.id} className="border-l-4 border-l-blue-400">
                            <CardContent className="p-4">
                              <div className="flex items-start justify-between mb-2">
                                <div>
                                  <h4 className="font-medium">DO: {task.do_number}</h4>
                                  <p className="text-sm text-gray-600">{task.vehicle_no} • {task.client_name}</p>
                                </div>
                                <Badge className={
                                  task.status === 'completed' ? 'bg-green-100 text-green-800' :
                                  task.status === 'in_progress' ? 'bg-blue-100 text-blue-800' :
                                  'bg-amber-100 text-amber-800'
                                }>
                                  {task.status.replace('_', ' ')}
                                </Badge>
                              </div>
                              <div className="grid grid-cols-2 gap-4 text-sm">
                                <div>
                                  <span className="text-gray-500">Supervisor: </span>
                                  <span className="font-medium">{task.supervisor_name || "N/A"}</span>
                                </div>
                                <div>
                                  <span className="text-gray-500">Loaders: </span>
                                  <span className="font-medium">{task.active_loaders_count}/{task.assigned_loaders.length}</span>
                                </div>
                              </div>
                              <div className="mt-3">
                                <div className="flex justify-between text-xs mb-1">
                                  <span>Progress</span>
                                  <span>{task.progress}%</span>
                                </div>
                                <Progress value={task.progress} className="h-1" />
                                <div className="flex justify-between text-xs text-gray-500 mt-1">
                                  <span>{task.completed_tonnage}T</span>
                                  <span>{task.total_tonnage}T</span>
                                </div>
                              </div>
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="breakdown" className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Task Status Breakdown */}
                  <Card className="border-0 shadow-sm">
                    <CardHeader>
                      <CardTitle className="text-lg">Task Status</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-3">
                        <div className="flex justify-between items-center">
                          <span className="text-sm">Completed</span>
                          <div className="flex items-center gap-2">
                            <div className="w-16 bg-gray-200 rounded-full h-2">
                              <div 
                                className="bg-green-500 h-2 rounded-full" 
                                style={{ width: `${selectedBay.total_tasks > 0 ? (selectedBay.completed_tasks / selectedBay.total_tasks) * 100 : 0}%` }}
                              ></div>
                            </div>
                            <span className="text-sm font-medium">{selectedBay.completed_tasks}</span>
                          </div>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-sm">Active</span>
                          <div className="flex items-center gap-2">
                            <div className="w-16 bg-gray-200 rounded-full h-2">
                              <div 
                                className="bg-blue-500 h-2 rounded-full" 
                                style={{ width: `${selectedBay.total_tasks > 0 ? (selectedBay.active_tasks / selectedBay.total_tasks) * 100 : 0}%` }}
                              ></div>
                            </div>
                            <span className="text-sm font-medium">{selectedBay.active_tasks}</span>
                          </div>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-sm">Pending</span>
                          <div className="flex items-center gap-2">
                            <div className="w-16 bg-gray-200 rounded-full h-2">
                              <div 
                                className="bg-amber-500 h-2 rounded-full" 
                                style={{ width: `${selectedBay.total_tasks > 0 ? (selectedBay.pending_tasks / selectedBay.total_tasks) * 100 : 0}%` }}
                              ></div>
                            </div>
                            <span className="text-sm font-medium">{selectedBay.pending_tasks}</span>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Performance Metrics */}
                  <Card className="border-0 shadow-sm">
                    <CardHeader>
                      <CardTitle className="text-lg">Performance</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-3">
                        <div className="flex justify-between">
                          <span className="text-sm">Utilization Rate</span>
                          <span className="font-medium">{selectedBay.utilization_rate}%</span>
                        </div>
                        {selectedBay.avg_loading_time && (
                          <div className="flex justify-between">
                            <span className="text-sm">Avg. Loading Time</span>
                            <span className="font-medium">{selectedBay.avg_loading_time}h</span>
                          </div>
                        )}
                        <div className="flex justify-between">
                          <span className="text-sm">Trucks in Queue</span>
                          <span className="font-medium">{selectedBay.trucks_in_queue}</span>
                        </div>
                        {selectedBay.next_truck && (
                          <div className="flex justify-between">
                            <span className="text-sm">Next Vehicle</span>
                            <span className="font-medium">{selectedBay.next_truck}</span>
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </TabsContent>
            </Tabs>
          ) : (
            <Card className="border-0 shadow-sm">
              <CardContent className="text-center py-12">
                <MapPin className="h-12 w-12 mx-auto text-gray-400 mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">Select a Bay</h3>
                <p className="text-gray-500">Choose a bay from the list to view detailed statistics</p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
"use client"

import React from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  User,
  Phone,
  TrendingUp,
  Clock,
  Package,
  CheckCircle,
  AlertCircle,
  PlayCircle,
  Calendar,
  Truck,
  Building2,
  BarChart3,
  Target,
  Timer,
  Users,
} from "lucide-react"
import {
  fetchSupervisorStats,
  fetchSupervisorDODetails,
  type SupervisorStats,
  type DOStatsDetail,
} from "../utils/supervisor-stats-fetcher"
import dayjs from "dayjs"

// Helper function to format duration
const formatDuration = (minutes: number): string => {
  if (minutes < 0) return "N/A"
  if (minutes < 60) {
    return `${minutes}m`
  } else {
    const hours = Math.floor(minutes / 60)
    const remainingMinutes = minutes % 60
    return `${hours}h ${remainingMinutes}m`
  }
}

const SupervisorStatsDashboard: React.FC = () => {
  const [supervisorStats, setSupervisorStats] = React.useState<SupervisorStats[]>([])
  const [selectedSupervisor, setSelectedSupervisor] = React.useState<SupervisorStats | null>(null)
  const [supervisorDODetails, setSupervisorDODetails] = React.useState<DOStatsDetail[]>([])
  const [loading, setLoading] = React.useState(true)
  const [selectedDate, setSelectedDate] = React.useState(dayjs().format("YYYY-MM-DD"))
  const [activeTab, setActiveTab] = React.useState("overview")
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    loadSupervisorStats()
  }, [selectedDate])

  const loadSupervisorStats = async () => {
    setLoading(true)
    setError(null)
    console.log("🔍 Loading supervisor stats for date:", selectedDate)
    try {
      const stats = await fetchSupervisorStats(selectedDate)
      console.log("✅ Received supervisor stats:", stats)
      setSupervisorStats(stats)
      if (stats.length > 0 && !selectedSupervisor) {
        setSelectedSupervisor(stats[0])
      }
      if (stats.length === 0) {
        setError(
          "No supervisor data found for the selected date. Please check if there are any loading tasks or assigned DOs for this date.",
        )
      }
    } catch (error) {
      console.error("❌ Error loading supervisor stats:", error)
      setError("Failed to load supervisor statistics. Please try again.")
    } finally {
      setLoading(false)
    }
  }

  const loadSupervisorDODetails = async (supervisorId: number) => {
    try {
      const details = await fetchSupervisorDODetails(supervisorId, selectedDate)
      setSupervisorDODetails(details)
    } catch (error) {
      console.error("Error loading supervisor DO details:", error)
    }
  }

  React.useEffect(() => {
    if (selectedSupervisor) {
      loadSupervisorDODetails(selectedSupervisor.supervisor_id)
    }
  }, [selectedSupervisor, selectedDate])

  // Add error display in the render section
  if (error) {
    return (
      <div className="space-y-6">
        <Card className="border-0 shadow-sm">
          <CardContent className="p-8 text-center">
            <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <AlertCircle className="h-8 w-8 text-red-600" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900 mb-2">No Data Found</h3>
            <p className="text-gray-500 mb-4">{error}</p>
            <Button onClick={loadSupervisorStats}>Try Again</Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading supervisor statistics...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Date Selector */}
      <Card className="border-0 shadow-sm">
        <CardContent className="p-4">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-gray-500" />
              <Label htmlFor="date">Select Date:</Label>
            </div>
            <Input
              id="date"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-auto"
            />
            <Button onClick={loadSupervisorStats} size="sm">
              Refresh Stats
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-0 shadow-sm">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Total Supervisors</p>
                <p className="text-2xl font-bold text-gray-900">{supervisorStats.length}</p>
              </div>
              <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-lg flex items-center justify-center">
                <Users className="h-5 w-5 text-white" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Total DOs</p>
                <p className="text-2xl font-bold text-gray-900">
                  {supervisorStats.reduce((sum, s) => sum + s.total_dos, 0)}
                </p>
              </div>
              <div className="w-10 h-10 bg-gradient-to-br from-green-500 to-emerald-600 rounded-lg flex items-center justify-center">
                <Package className="h-5 w-5 text-white" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Completed DOs</p>
                <p className="text-2xl font-bold text-green-700">
                  {supervisorStats.reduce((sum, s) => sum + s.completed_dos, 0)}
                </p>
              </div>
              <div className="w-10 h-10 bg-gradient-to-br from-green-500 to-emerald-600 rounded-lg flex items-center justify-center">
                <CheckCircle className="h-5 w-5 text-white" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Total Tonnage</p>
                <p className="text-2xl font-bold text-blue-700">
                  {supervisorStats
                    .reduce((sum, s) => sum + s.total_tonnage_completed + s.total_tonnage_in_progress, 0)
                    .toFixed(1)}{" "}
                  kg
                </p>
                <p className="text-xs text-gray-500 mt-1">
                  Completed: {supervisorStats.reduce((sum, s) => sum + s.total_tonnage_completed, 0).toFixed(1)} kg | In
                  Progress: {supervisorStats.reduce((sum, s) => sum + s.total_tonnage_in_progress, 0).toFixed(1)} kg
                </p>
              </div>
              <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-lg flex items-center justify-center">
                <TrendingUp className="h-5 w-5 text-white" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Supervisors List */}
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">Supervisors Performance</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <ScrollArea className="h-96">
              <div className="space-y-3">
                {supervisorStats.map((supervisor) => (
                  <div
                    key={supervisor.supervisor_id}
                    onClick={() => setSelectedSupervisor(supervisor)}
                    className={`p-4 rounded-lg border cursor-pointer transition-all ${
                      selectedSupervisor?.supervisor_id === supervisor.supervisor_id
                        ? "border-blue-500 bg-blue-50"
                        : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"
                    }`}
                  >
                    <div className="flex items-start justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-lg flex items-center justify-center">
                          <User className="h-4 w-4 text-white" />
                        </div>
                        <div>
                          <p className="font-medium text-gray-900">{supervisor.supervisor_name}</p>
                          {supervisor.supervisor_phone && (
                            <p className="text-xs text-gray-500 flex items-center gap-1">
                              <Phone className="h-3 w-3" />
                              {supervisor.supervisor_phone}
                            </p>
                          )}
                        </div>
                      </div>
                      <Badge className="bg-blue-100 text-blue-700">{supervisor.total_dos} DOs</Badge>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="text-center">
                        <div className="text-green-600 font-bold">{supervisor.completed_dos}</div>
                        <div className="text-gray-500">Completed</div>
                      </div>
                      <div className="text-center">
                        <div className="text-blue-600 font-bold">{supervisor.in_progress_dos}</div>
                        <div className="text-gray-500">Progress</div>
                      </div>
                      <div className="text-center">
                        <div className="text-orange-600 font-bold">{supervisor.not_picked_dos}</div>
                        <div className="text-gray-500">Not Picked</div>
                      </div>
                    </div>
                    <div className="mt-2 pt-2 border-t border-gray-200">
                      <div className="flex justify-between text-xs">
                        <span className="text-gray-500">Efficiency:</span>
                        <span className="font-bold text-purple-600">{supervisor.efficiency_percentage}%</span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span className="text-gray-500">Avg Time:</span>
                        <span className="font-bold text-gray-700">
                          {formatDuration(supervisor.avg_completion_time)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>

        {/* Detailed Stats */}
        <div className="lg:col-span-2">
          {selectedSupervisor ? (
            <Tabs value={activeTab} onValueChange={setActiveTab}>
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="dos">DO Details</TabsTrigger>
                <TabsTrigger value="breakdown">Breakdown</TabsTrigger>
              </TabsList>

              <TabsContent value="overview" className="space-y-4">
                {/* Supervisor Header */}
                <Card className="border-0 shadow-sm">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-xl flex items-center justify-center">
                        <User className="h-6 w-6 text-white" />
                      </div>
                      <div>
                        <h3 className="text-lg font-bold text-gray-900">{selectedSupervisor.supervisor_name}</h3>
                        <p className="text-sm text-gray-500">Loading Supervisor</p>
                        {selectedSupervisor.supervisor_phone && (
                          <p className="text-sm text-gray-500 flex items-center gap-1">
                            <Phone className="h-3 w-3" />
                            {selectedSupervisor.supervisor_phone}
                          </p>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Performance Metrics */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <Card className="border-0 shadow-sm">
                    <CardContent className="p-4 text-center">
                      <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-lg flex items-center justify-center mx-auto mb-2">
                        <Package className="h-5 w-5 text-white" />
                      </div>
                      <p className="text-2xl font-bold text-gray-900">{selectedSupervisor.total_dos}</p>
                      <p className="text-sm text-gray-500">Total DOs</p>
                    </CardContent>
                  </Card>

                  <Card className="border-0 shadow-sm">
                    <CardContent className="p-4 text-center">
                      <div className="w-10 h-10 bg-gradient-to-br from-green-500 to-emerald-600 rounded-lg flex items-center justify-center mx-auto mb-2">
                        <CheckCircle className="h-5 w-5 text-white" />
                      </div>
                      <p className="text-2xl font-bold text-green-700">{selectedSupervisor.completed_dos}</p>
                      <p className="text-sm text-gray-500">Completed</p>
                    </CardContent>
                  </Card>

                  <Card className="border-0 shadow-sm">
                    <CardContent className="p-4 text-center">
                      <div className="w-10 h-10 bg-gradient-to-br from-purple-500 to-indigo-600 rounded-lg flex items-center justify-center mx-auto mb-2">
                        <Target className="h-5 w-5 text-white" />
                      </div>
                      <p className="text-2xl font-bold text-purple-700">{selectedSupervisor.efficiency_percentage}%</p>
                      <p className="text-sm text-gray-500">Efficiency</p>
                    </CardContent>
                  </Card>

                  <Card className="border-0 shadow-sm">
                    <CardContent className="p-4 text-center">
                      <div className="w-10 h-10 bg-gradient-to-br from-orange-500 to-red-600 rounded-lg flex items-center justify-center mx-auto mb-2">
                        <Timer className="h-5 w-5 text-white" />
                      </div>
                      <p className="text-2xl font-bold text-orange-700">
                        {formatDuration(selectedSupervisor.avg_completion_time)}
                      </p>
                      <p className="text-sm text-gray-500">Avg Time</p>
                    </CardContent>
                  </Card>
                </div>

                {/* Tonnage Stats */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <Card className="border-0 shadow-sm">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm font-medium text-gray-600">Planned Tonnage</p>
                          <p className="text-xl font-bold text-blue-700">
                            {selectedSupervisor.total_tonnage_planned} kg
                          </p>
                        </div>
                        <TrendingUp className="h-8 w-8 text-blue-500" />
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="border-0 shadow-sm">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm font-medium text-gray-600">Completed Tonnage</p>
                          <p className="text-xl font-bold text-green-700">
                            {selectedSupervisor.total_tonnage_completed} kg
                          </p>
                        </div>
                        <CheckCircle className="h-8 w-8 text-green-500" />
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="border-0 shadow-sm">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm font-medium text-gray-600">In Progress Tonnage</p>
                          <p className="text-xl font-bold text-orange-700">
                            {selectedSupervisor.total_tonnage_in_progress} kg
                          </p>
                        </div>
                        <PlayCircle className="h-8 w-8 text-orange-500" />
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="border-0 shadow-sm">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm font-medium text-gray-600">Total Active</p>
                          <p className="text-xl font-bold text-blue-700">
                            {(
                              selectedSupervisor.total_tonnage_completed + selectedSupervisor.total_tonnage_in_progress
                            ).toFixed(1)}{" "}
                            kg
                          </p>
                        </div>
                        <BarChart3 className="h-8 w-8 text-blue-500" />
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </TabsContent>

              <TabsContent value="dos" className="space-y-4">
                <Card className="border-0 shadow-sm">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-lg">DO Details - {selectedSupervisor.supervisor_name}</CardTitle>
                  </CardHeader>
                  <CardContent className="pt-0">
                    <ScrollArea className="h-96">
                      <div className="space-y-3">
                        {supervisorDODetails.map((doDetail) => (
                          <div key={doDetail.do_id} className="border rounded-lg p-4">
                            <div className="flex items-start justify-between mb-3">
                              <div className="flex items-center gap-3">
                                <div
                                  className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                                    doDetail.status === "completed"
                                      ? "bg-green-100"
                                      : doDetail.status === "in-progress"
                                        ? "bg-blue-100"
                                        : "bg-orange-100"
                                  }`}
                                >
                                  {doDetail.status === "completed" ? (
                                    <CheckCircle className="h-5 w-5 text-green-600" />
                                  ) : doDetail.status === "in-progress" ? (
                                    <PlayCircle className="h-5 w-5 text-blue-600" />
                                  ) : (
                                    <AlertCircle className="h-5 w-5 text-orange-600" />
                                  )}
                                </div>
                                <div>
                                  <h4 className="font-bold text-gray-900">{doDetail.do_number}</h4>
                                  <p className="text-sm text-gray-500 flex items-center gap-1">
                                    <Truck className="h-3 w-3" />
                                    {doDetail.vehicle_no}
                                  </p>
                                </div>
                              </div>
                              <Badge
                                className={`${
                                  doDetail.status === "completed"
                                    ? "bg-green-100 text-green-700"
                                    : doDetail.status === "in-progress"
                                      ? "bg-blue-100 text-blue-700"
                                      : "bg-orange-100 text-orange-700"
                                }`}
                              >
                                {doDetail.status === "completed"
                                  ? "Completed"
                                  : doDetail.status === "in-progress"
                                    ? "In Progress"
                                    : "Not Picked"}
                              </Badge>
                            </div>
                            <div className="grid grid-cols-2 gap-4 text-sm">
                              <div>
                                <p className="text-gray-500">Client:</p>
                                <p className="font-medium flex items-center gap-1">
                                  <Building2 className="h-3 w-3" />
                                  {doDetail.client_name}
                                </p>
                              </div>
                              <div>
                                <p className="text-gray-500">Bay:</p>
                                <p className="font-medium">{doDetail.bay_number || "N/A"}</p>
                              </div>
                              <div>
                                <p className="text-gray-500">Planned Tonnage:</p>
                                <p className="font-bold text-blue-600">{doDetail.planned_tonnage} kg</p>
                              </div>
                              <div>
                                <p className="text-gray-500">Actual Tonnage:</p>
                                <p className="font-bold text-green-600">{doDetail.actual_tonnage} kg</p>
                              </div>
                              {doDetail.duration_minutes && (
                                <>
                                  <div>
                                    <p className="text-gray-500">Duration:</p>
                                    <p className="font-medium flex items-center gap-1">
                                      <Clock className="h-3 w-3" />
                                      {formatDuration(doDetail.duration_minutes)}
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-gray-500">Efficiency:</p>
                                    <p className="font-bold text-purple-600">{doDetail.efficiency}%</p>
                                  </div>
                                </>
                              )}
                            </div>
                            {doDetail.products.length > 0 && (
                              <div className="mt-3 pt-3 border-t border-gray-200">
                                <p className="text-sm font-medium text-gray-700 mb-2">Products:</p>
                                <div className="space-y-1">
                                  {doDetail.products.map((product, idx) => (
                                    <div key={idx} className="flex justify-between text-xs">
                                      <span className="text-gray-600">{product.name}</span>
                                      <span className="font-medium">
                                        {product.actual_quantity || product.planned_quantity} {product.unit}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </ScrollArea>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="breakdown" className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* By Client */}
                  <Card className="border-0 shadow-sm">
                    <CardHeader className="pb-3">
                      <CardTitle className="text-lg flex items-center gap-2">
                        <Building2 className="h-5 w-5" />
                        DOs by Client
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="pt-0">
                      <div className="space-y-2">
                        {Object.entries(selectedSupervisor.dos_by_client).map(([client, count]) => (
                          <div key={client} className="flex justify-between items-center">
                            <span className="text-sm text-gray-600 truncate">{client}</span>
                            <Badge className="bg-blue-100 text-blue-700">{count}</Badge>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>

                  {/* By Bay */}
                  <Card className="border-0 shadow-sm">
                    <CardHeader className="pb-3">
                      <CardTitle className="text-lg flex items-center gap-2">
                        <BarChart3 className="h-5 w-5" />
                        DOs by Bay
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="pt-0">
                      <div className="space-y-2">
                        {Object.entries(selectedSupervisor.dos_by_bay).map(([bay, count]) => (
                          <div key={bay} className="flex justify-between items-center">
                            <span className="text-sm text-gray-600">Bay {bay}</span>
                            <Badge className="bg-green-100 text-green-700">{count}</Badge>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </TabsContent>
            </Tabs>
          ) : (
            <Card className="border-0 shadow-sm">
              <CardContent className="p-8 text-center">
                <User className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                <p className="text-gray-500">Select a supervisor to view detailed statistics</p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}

export default SupervisorStatsDashboard

"use client"

import React, { useState, useEffect } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  FileText,
  Users,
  MapPin,
  User,
  Package,
  Clock,
  CheckCircle,
  AlertCircle,
  PlayCircle,
  Activity,
  BarChart3,
  Target,
  Weight,
  Award
} from "lucide-react"
import { fetchSupervisorDashboardData, type SupervisorTaskData } from "@/utils/supervisor-data-fetcher"
import { fetchBayDashboardData } from "@/utils/bay-data-fetcher"
import { fetchLoaderDashboardData } from "@/utils/loader-data-fetcher"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import type { BayTaskData } from "@/types/bay-types"
import type { LoaderCardData } from "@/types/loader-types"
import { format } from "date-fns"

interface ComprehensiveStatsProps {
  selectedDate: string
}

interface DOStatsData {
  total_dos: number
  assigned_dos: number
  unassigned_dos: number
  completed_dos: number
  in_progress_dos: number
  pending_dos: number
  total_tonnage: number
  completed_tonnage: number
  avg_completion_rate: number
  do_details: DODetails[]
}

interface DODetails {
  id: number
  do_number: string
  is_assigned: boolean
  created_at: string
  do_date: string
}

interface DOStatsResponse {
  id: number
  do_number: string
  is_assigned: boolean
  do_date: string
  created_at: string
  loading_tasks: LoadingTaskResponse[]
  do_master_products: DOProductResponse[]
}

interface LoadingTaskResponse {
  id: number
  is_active: boolean
  loading_date: string
  loading_task_submissions: SubmissionResponse[]
  loading_snapshots: SnapshotResponse[]
}

interface SubmissionResponse {
  id: number
  submit_time: string
}

interface SnapshotResponse {
  quantity: number
  product: ProductResponse
}

interface DOProductResponse {
  quantity: number
  product: ProductResponse
}

interface ProductResponse {
  unit_weight: number
}

type StatsSection = "overview" | "do" | "supervisor" | "bay" | "loader"

export default function ComprehensiveStatsDashboard({ selectedDate }: ComprehensiveStatsProps) {
  const [activeSection, setActiveSection] = useState<StatsSection>("overview")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Data states
  const [doStats, setDOStats] = useState<DOStatsData | null>(null)
  const [supervisorData, setSupervisorData] = useState<SupervisorTaskData[]>([])
  const [bayData, setBayData] = useState<BayTaskData[]>([])
  const [loaderData, setLoaderData] = useState<LoaderCardData[]>([])

  const supabase = createClientComponentClient()

  const loadAllStats = React.useCallback(async () => {
    setLoading(true)
    setError(null)

    try {
      console.log("📊 Loading comprehensive stats for:", selectedDate)

      // Load all data in parallel
      const [doData, supervisorStats, bayStats, loaderStats] = await Promise.all([
        fetchDOStats(),
        fetchSupervisorDashboardData(selectedDate),
        fetchBayDashboardData(selectedDate),
        fetchLoaderDashboardData(selectedDate)
      ])

      setDOStats(doData)
      setSupervisorData(supervisorStats)
      setBayData(bayStats)
      setLoaderData(loaderStats)

      console.log("✅ All stats loaded successfully")
    } catch (err) {
      console.error("❌ Error loading stats:", err)
      setError("Failed to load statistics. Please try again.")
    } finally {
      setLoading(false)
    }
  }, [selectedDate])

  useEffect(() => {
    loadAllStats()
  }, [loadAllStats])

  const fetchDOStats = async (): Promise<DOStatsData> => {
    const dateStart = `${selectedDate}T00:00:00`
    const dateEnd = `${selectedDate}T23:59:59`

    console.log("🔍 Fetching DOs created between:", dateStart, "and", dateEnd)

    const { data: doData, error } = await supabase
      .from("do_master")
      .select(`
        id,
        do_number,
        is_assigned,
        do_date,
        created_at,
        loading_tasks (
          id,
          is_active,
          loading_date,
          loading_task_submissions (
            id,
            submit_time
          ),
          loading_snapshots (
            quantity,
            product:product_id (unit_weight)
          )
        ),
        do_master_products (
          quantity,
          product:product_id (unit_weight)
        )
      `)
      .gte("created_at", dateStart)
      .lte("created_at", dateEnd)

    if (error) {
      console.error("Error fetching DO stats:", error)
      throw error
    }

    const dos = (doData as unknown as DOStatsResponse[]) || []
    
    console.log(`📋 Found ${dos.length} DOs created on ${selectedDate}:`, dos.map(d => ({ 
      do_number: d.do_number, 
      created_at: d.created_at,
      is_assigned: d.is_assigned 
    })))
    
    let totalTonnage = 0
    let completedTonnage = 0
    let assignedDOs = 0
    let completedDOs = 0
    let inProgressDOs = 0
    let pendingDOs = 0

    dos.forEach((doItem: DOStatsResponse) => {
      // Calculate planned tonnage for this DO
      const plannedTonnage = (doItem.do_master_products || []).reduce((sum: number, product: DOProductResponse) => {
        const unitWeight = product.product?.unit_weight || 0
        return sum + (product.quantity * unitWeight)
      }, 0)
      totalTonnage += plannedTonnage

      if (doItem.is_assigned) {
        assignedDOs++
        
        const loadingTasks = doItem.loading_tasks || []
        let hasCompletedTask = false
        let hasActiveTask = false
        
        loadingTasks.forEach((task: LoadingTaskResponse) => {
          if (task.loading_task_submissions && task.loading_task_submissions.length > 0) {
            hasCompletedTask = true
            
            // Calculate completed tonnage from snapshots
            const taskTonnage = (task.loading_snapshots || []).reduce((sum: number, snapshot: SnapshotResponse) => {
              const unitWeight = snapshot.product?.unit_weight || 0
              return sum + (snapshot.quantity * unitWeight)
            }, 0)
            completedTonnage += taskTonnage
          } else if (task.is_active) {
            hasActiveTask = true
          }
        })

        if (hasCompletedTask) {
          completedDOs++
        } else if (hasActiveTask) {
          inProgressDOs++
        } else {
          pendingDOs++
        }
      } else {
        pendingDOs++
      }
    })

    const avgCompletionRate = totalTonnage > 0 ? (completedTonnage / totalTonnage) * 100 : 0

    // Prepare DO details for display
    const doDetails: DODetails[] = dos.map((doItem: DOStatsResponse) => ({
      id: doItem.id,
      do_number: doItem.do_number,
      is_assigned: doItem.is_assigned,
      created_at: doItem.created_at,
      do_date: doItem.do_date
    }))

    return {
      total_dos: dos.length,
      assigned_dos: assignedDOs,
      unassigned_dos: dos.length - assignedDOs,
      completed_dos: completedDOs,
      in_progress_dos: inProgressDOs,
      pending_dos: pendingDOs,
      total_tonnage: Math.round(totalTonnage * 100) / 100,
      completed_tonnage: Math.round(completedTonnage * 100) / 100,
      avg_completion_rate: Math.round(avgCompletionRate * 100) / 100,
      do_details: doDetails,
    }
  }

  const renderOverview = () => {
    if (!doStats) return null

    const overviewStats = [
      {
        title: "DOs Created Today",
        value: doStats.total_dos,
        subtitle: `${doStats.assigned_dos} assigned`,
        icon: FileText,
        color: "text-blue-600",
        bgColor: "bg-blue-50"
      },
      {
        title: "Supervisors",
        value: supervisorData.length,
        subtitle: `${supervisorData.filter(s => s.status === "active").length} active`,
        icon: Users,
        color: "text-purple-600",
        bgColor: "bg-purple-50"
      },
      {
        title: "Bays",
        value: bayData.length,
        subtitle: `${bayData.filter(b => b.is_active).length} active`,
        icon: MapPin,
        color: "text-green-600",
        bgColor: "bg-green-50"
      },
      {
        title: "Loaders",
        value: loaderData.length,
        subtitle: `${loaderData.filter(l => l.current_status === "busy").length} busy`,
        icon: User,
        color: "text-amber-600",
        bgColor: "bg-amber-50"
      },
      {
        title: "Total Tonnage",
        value: `${doStats.total_tonnage}kg`,
        subtitle: `${doStats.completed_tonnage}kg completed`,
        icon: Weight,
        color: "text-emerald-600",
        bgColor: "bg-emerald-50"
      },
      {
        title: "Completion Rate",
        value: `${doStats.avg_completion_rate}%`,
        subtitle: "Overall progress",
        icon: Target,
        color: "text-indigo-600",
        bgColor: "bg-indigo-50"
      }
    ]

    return (
      <div className="p-3">
        <div className="grid grid-cols-2 gap-2 mb-4">
          {overviewStats.map((stat, index) => (
            <Card key={index} className="p-3">
              <CardContent className="p-0">
                <div className="flex items-center space-x-2">
                  <div className={`p-2 rounded-lg ${stat.bgColor}`}>
                    <stat.icon className={`h-4 w-4 ${stat.color}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-gray-600 mb-1">{stat.title}</p>
                    <p className="text-sm font-bold text-gray-900 truncate">{stat.value}</p>
                    <p className="text-xs text-gray-500 truncate">{stat.subtitle}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Quick insights */}
        <Card className="p-3">
          <CardContent className="p-0">
            <h4 className="text-sm font-medium text-gray-900 mb-2">Quick Insights</h4>
            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-gray-600">DO Completion Rate</span>
                <span className="font-medium">{Math.round((doStats.completed_dos / doStats.total_dos) * 100)}%</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-gray-600">Bay Utilization</span>
                <span className="font-medium">{Math.round((bayData.filter(b => b.is_active).length / bayData.length) * 100)}%</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-gray-600">Loader Efficiency</span>
                <span className="font-medium">
                  {loaderData.length > 0 
                    ? Math.round(loaderData.reduce((sum, l) => sum + l.recent_performance.performance_score, 0) / loaderData.length)
                    : 0
                  }%
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  const renderDOStats = () => {
    if (!doStats) return null

    const doStatItems = [
      { label: "Total DOs Created", value: doStats.total_dos, icon: FileText, color: "text-blue-600" },
      { label: "Assigned", value: doStats.assigned_dos, icon: CheckCircle, color: "text-green-600" },
      { label: "Unassigned", value: doStats.unassigned_dos, icon: AlertCircle, color: "text-amber-600" },
      { label: "Completed", value: doStats.completed_dos, icon: CheckCircle, color: "text-emerald-600" },
      { label: "In Progress", value: doStats.in_progress_dos, icon: PlayCircle, color: "text-blue-600" },
      { label: "Pending", value: doStats.pending_dos, icon: Clock, color: "text-red-600" }
    ]

    return (
      <div className="p-3">
        {/* Header showing the date context */}
        <div className="mb-3 p-2 bg-blue-50 rounded-lg">
          <p className="text-xs text-blue-800 font-medium">
            DOs Created on {format(new Date(selectedDate), "MMM dd, yyyy")}
          </p>
          <p className="text-xs text-blue-600">
            Showing delivery orders that were created on this date
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 mb-4">
          {doStatItems.map((item, index) => (
            <Card key={index} className="p-2">
              <CardContent className="p-0">
                <div className="flex items-center space-x-2">
                  <item.icon className={`h-4 w-4 ${item.color}`} />
                  <div>
                    <p className="text-xs text-gray-600">{item.label}</p>
                    <p className="text-lg font-bold text-gray-900">{item.value}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card className="p-3">
          <CardContent className="p-0">
            <h4 className="text-sm font-medium text-gray-900 mb-2">Tonnage Overview</h4>
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-gray-600">Total Planned</span>
                <span className="font-medium">{doStats.total_tonnage} kg</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-600">Completed</span>
                <span className="font-medium text-green-600">{doStats.completed_tonnage} kg</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-600">Progress</span>
                <span className="font-medium">{doStats.avg_completion_rate}%</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* List of DOs created on this date */}
        {doStats.do_details && doStats.do_details.length > 0 && (
          <Card className="p-3 mt-3">
            <CardContent className="p-0">
              <h4 className="text-sm font-medium text-gray-900 mb-2">
                DOs Created ({doStats.do_details.length})
              </h4>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {doStats.do_details.map((doItem) => (
                  <div key={doItem.id} className="flex items-center justify-between py-1 px-2 bg-gray-50 rounded">
                    <div className="flex items-center space-x-2">
                      <FileText className="h-3 w-3 text-gray-500" />
                      <span className="text-xs font-medium text-gray-900">{doItem.do_number}</span>
                    </div>
                    <div className="flex items-center space-x-1">
                      <Badge 
                        variant={doItem.is_assigned ? "default" : "secondary"}
                        className="text-xs"
                      >
                        {doItem.is_assigned ? "Assigned" : "Unassigned"}
                      </Badge>
                      <span className="text-xs text-gray-500">
                        {format(new Date(doItem.created_at), "HH:mm")}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    )
  }

  const renderSupervisorStats = () => {
    const totalTasks = supervisorData.reduce((sum, s) => sum + s.totalTasks, 0)
    const totalTonnage = supervisorData.reduce((sum, s) => sum + s.expectedTonnage, 0)
    const activeSupervisors = supervisorData.filter(s => s.status === "active").length

    return (
      <div className="p-3">
        <div className="grid grid-cols-2 gap-2 mb-4">
          <Card className="p-2">
            <CardContent className="p-0">
              <div className="flex items-center space-x-2">
                <Users className="h-4 w-4 text-purple-600" />
                <div>
                  <p className="text-xs text-gray-600">Total Supervisors</p>
                  <p className="text-lg font-bold text-gray-900">{supervisorData.length}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="p-2">
            <CardContent className="p-0">
              <div className="flex items-center space-x-2">
                <Activity className="h-4 w-4 text-blue-600" />
                <div>
                  <p className="text-xs text-gray-600">Active Today</p>
                  <p className="text-lg font-bold text-blue-600">{activeSupervisors}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="p-2">
            <CardContent className="p-0">
              <div className="flex items-center space-x-2">
                <Package className="h-4 w-4 text-green-600" />
                <div>
                  <p className="text-xs text-gray-600">Tasks Handled</p>
                  <p className="text-lg font-bold text-green-600">{totalTasks}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="p-2">
            <CardContent className="p-0">
              <div className="flex items-center space-x-2">
                <Weight className="h-4 w-4 text-emerald-600" />
                <div>
                  <p className="text-xs text-gray-600">Total Tonnage</p>
                  <p className="text-lg font-bold text-emerald-600">{Math.round(totalTonnage)} kg</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="p-3">
          <CardContent className="p-0">
            <h4 className="text-sm font-medium text-gray-900 mb-2">Top Performers</h4>
            <div className="space-y-2">
              {supervisorData
                .sort((a, b) => b.completedTonnage - a.completedTonnage)
                .slice(0, 3)
                .map((supervisor, index) => (
                  <div key={supervisor.supervisorId} className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                        index === 0 ? 'bg-yellow-100 text-yellow-600' : 
                        index === 1 ? 'bg-gray-100 text-gray-600' : 
                        'bg-orange-100 text-orange-600'
                      }`}>
                        {index + 1}
                      </div>
                      <span className="text-sm font-medium">{supervisor.supervisorName}</span>
                    </div>
                    <span className="text-sm text-green-600 font-medium">{supervisor.progress}%</span>
                  </div>
                ))}
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  const renderBayStats = () => {
    const activeBays = bayData.filter(b => b.is_active).length
    const totalTasks = bayData.reduce((sum, b) => sum + b.total_tasks, 0)
    const completedTasks = bayData.reduce((sum, b) => sum + b.completed_tasks, 0)
    const utilizationRate = bayData.length > 0 ? (activeBays / bayData.length) * 100 : 0

    return (
      <div className="p-3">
        <div className="grid grid-cols-2 gap-2 mb-4">
          <Card className="p-2">
            <CardContent className="p-0">
              <div className="flex items-center space-x-2">
                <MapPin className="h-4 w-4 text-green-600" />
                <div>
                  <p className="text-xs text-gray-600">Total Bays</p>
                  <p className="text-lg font-bold text-gray-900">{bayData.length}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="p-2">
            <CardContent className="p-0">
              <div className="flex items-center space-x-2">
                <Activity className="h-4 w-4 text-blue-600" />
                <div>
                  <p className="text-xs text-gray-600">Active Bays</p>
                  <p className="text-lg font-bold text-blue-600">{activeBays}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="p-2">
            <CardContent className="p-0">
              <div className="flex items-center space-x-2">
                <Package className="h-4 w-4 text-purple-600" />
                <div>
                  <p className="text-xs text-gray-600">Total Tasks</p>
                  <p className="text-lg font-bold text-purple-600">{totalTasks}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="p-2">
            <CardContent className="p-0">
              <div className="flex items-center space-x-2">
                <CheckCircle className="h-4 w-4 text-green-600" />
                <div>
                  <p className="text-xs text-gray-600">Completed</p>
                  <p className="text-lg font-bold text-green-600">{completedTasks}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="p-3">
          <CardContent className="p-0">
            <h4 className="text-sm font-medium text-gray-900 mb-2">Bay Performance</h4>
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-gray-600">Utilization Rate</span>
                <span className="font-medium">{Math.round(utilizationRate)}%</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-600">Task Completion</span>
                <span className="font-medium">{totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0}%</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-600">Avg Tasks/Bay</span>
                <span className="font-medium">{bayData.length > 0 ? Math.round(totalTasks / bayData.length) : 0}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  const renderLoaderStats = () => {
    const busyLoaders = loaderData.filter(l => l.current_status === "busy").length
    const totalWeight = loaderData.reduce((sum, l) => sum + l.today_performance.weight_loaded, 0)
    const totalContributions = loaderData.reduce((sum, l) => sum + l.today_performance.contributions, 0)

    return (
      <div className="p-3">
        <div className="grid grid-cols-2 gap-2 mb-4">
          <Card className="p-2">
            <CardContent className="p-0">
              <div className="flex items-center space-x-2">
                <User className="h-4 w-4 text-amber-600" />
                <div>
                  <p className="text-xs text-gray-600">Total Loaders</p>
                  <p className="text-lg font-bold text-gray-900">{loaderData.length}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="p-2">
            <CardContent className="p-0">
              <div className="flex items-center space-x-2">
                <Activity className="h-4 w-4 text-blue-600" />
                <div>
                  <p className="text-xs text-gray-600">Currently Busy</p>
                  <p className="text-lg font-bold text-blue-600">{busyLoaders}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="p-2">
            <CardContent className="p-0">
              <div className="flex items-center space-x-2">
                <Weight className="h-4 w-4 text-green-600" />
                <div>
                  <p className="text-xs text-gray-600">Weight Loaded</p>
                  <p className="text-lg font-bold text-green-600">{Math.round(totalWeight)} kg</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="p-2">
            <CardContent className="p-0">
              <div className="flex items-center space-x-2">
                <Award className="h-4 w-4 text-purple-600" />
                <div>
                  <p className="text-xs text-gray-600">Contributions</p>
                  <p className="text-lg font-bold text-purple-600">{totalContributions}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="p-3">
          <CardContent className="p-0">
            <h4 className="text-sm font-medium text-gray-900 mb-2">Top Performers</h4>
            <div className="space-y-2">
              {loaderData
                .sort((a, b) => b.recent_performance.performance_score - a.recent_performance.performance_score)
                .slice(0, 3)
                .map((loader, index) => (
                  <div key={loader.loader_id} className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                        index === 0 ? 'bg-yellow-100 text-yellow-600' : 
                        index === 1 ? 'bg-gray-100 text-gray-600' : 
                        'bg-orange-100 text-orange-600'
                      }`}>
                        {index + 1}
                      </div>
                      <span className="text-sm font-medium">{loader.loader_name}</span>
                    </div>
                    <span className="text-sm text-green-600 font-medium">{loader.recent_performance.performance_score}%</span>
                  </div>
                ))}
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  const renderContent = () => {
    switch (activeSection) {
      case "overview":
        return renderOverview()
      case "do":
        return renderDOStats()
      case "supervisor":
        return renderSupervisorStats()
      case "bay":
        return renderBayStats()
      case "loader":
        return renderLoaderStats()
      default:
        return renderOverview()
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center py-8">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-500">Loading comprehensive stats...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <Card className="p-8 text-center">
        <div className="text-red-500 mb-2">⚠️ Error</div>
        <div className="text-gray-600">{error}</div>
        <Button onClick={loadAllStats} className="mt-4" variant="outline">
          Retry
        </Button>
      </Card>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-4 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <BarChart3 className="h-5 w-5 text-blue-600" />
            <h1 className="text-lg font-bold text-gray-900">Statistics Dashboard</h1>
          </div>
          <Badge variant="secondary" className="bg-blue-100 text-blue-800">
            {format(new Date(selectedDate), "MMM dd, yyyy")}
          </Badge>
        </div>
      </div>

      {/* Navigation Buttons */}
      <div className="bg-white border-b border-gray-200 px-4">
        <div className="flex space-x-1 py-2 overflow-x-auto">
          {[
            { key: "overview", label: "Overview", icon: BarChart3 },
            { key: "do", label: "DOs", icon: FileText },
            { key: "supervisor", label: "Supervisors", icon: Users },
            { key: "bay", label: "Bays", icon: MapPin },
            { key: "loader", label: "Loaders", icon: User },
          ].map((section) => (
            <button
              key={section.key}
              onClick={() => setActiveSection(section.key as StatsSection)}
              className={`flex items-center space-x-1 px-3 py-1.5 text-xs font-medium rounded-lg transition-all whitespace-nowrap ${
                activeSection === section.key
                  ? "bg-blue-100 text-blue-700 shadow-sm"
                  : "text-gray-600 hover:text-gray-900 hover:bg-gray-50"
              }`}
            >
              <section.icon className="h-3 w-3" />
              <span>{section.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="pb-20">{renderContent()}</div>
    </div>
  )
}
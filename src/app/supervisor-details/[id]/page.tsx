"use client"

import { useParams, useRouter, useSearchParams } from "next/navigation"
import { useState, useEffect, Suspense } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
// import { Progress } from "@/components/ui/progress"
import { ArrowLeft, Users, Package, Clock, CheckCircle, AlertCircle, MapPin, BarChart3, UserPlus, UserX, FileText } from 'lucide-react'
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { dateUtils, cn } from "@/lib/utils"
import { format, intervalToDuration, formatDuration } from "date-fns"
import type { DatabaseRecord } from "@/types/database-schema"

type SupervisorDetailData = {
  supervisorName: string
  supervisorId: number
  allTasks: TaskDetail[]
  pendingTasks: TaskDetail[]
  activeTasks: TaskDetail[]
  completedTasks: TaskDetail[]
  stats: SupervisorStats
}

type TaskDetail = {
  id: number
  doNumber: string
  vehicle: string
  client: string
  bay: string
  expectedTonnage: number
  completedTonnage: number
  progress: number
  status: "active" | "completed" | "pending"
  loaders: LoaderDetail[]
  startTime: string | null
  endTime: string | null
  eta: string | null
}

type LoaderDetail = {
  id: number
  name: string
  status: string
  contributedTonnage: number
  lastActivity: string | null
}

type SupervisorStats = {
  totalExpectedTonnage: number
  totalCompletedTonnage: number
  totalTasks: number
  completedTasks: number
  activeTasks: number
  pendingTasks: number
  averageEfficiency: number
  todayStartTime: string | null
}

function SupervisorDetailsContent() {
  const params = useParams()
  const router = useRouter()
  const searchParams = useSearchParams()
  const supervisorId = params.id as string
  const [activeTab, setActiveTab] = useState("all")
  const [supervisorData, setSupervisorData] = useState<SupervisorDetailData | null>(null)
  const [loading, setLoading] = useState(true)
  const [selectedDate] = useState<string>(() => {
    const urlDate = searchParams.get("date")
    if (urlDate) return urlDate
    return dateUtils.getCurrentLocalDate()
  })
  const supabase = createClientComponentClient()

  useEffect(() => {
    if (!supervisorId) return

    const fetchSupervisorDetails = async () => {
      setLoading(true)
      try {
        console.log("🔍 Fetching supervisor details for ID:", supervisorId, "Date:", selectedDate)
        // Fetch supervisor basic info
        const { data: supervisor, error: supervisorError } = await supabase
          .from("users")
          .select("id, name")
          .eq("id", supervisorId)
          .single()

        if (supervisorError || !supervisor) {
          console.error("❌ Error fetching supervisor:", supervisorError)
          return
        }
        console.log("✅ Found supervisor:", supervisor)

        // Fetch pending tasks from notifications
        const { data: pendingNotifications, error: pendingError } = await supabase
          .from("notifications")
          .select(
            `
        id,
        user_id,
        do_id,
        is_read,
        created_at,
        do_master:do_id (
          id,
          do_number,
          vehicle_no,
          client:client_id (name),
          do_master_products (
            quantity,
            product:product_id (unit_weight)
          )
        )
      `,
          )
          .eq("user_id", supervisorId)
          .eq("is_read", false)
          .gte("created_at", `${selectedDate}T00:00:00.000Z`)
          .lt("created_at", `${selectedDate}T23:59:59.999Z`)

        if (pendingError) {
          console.error("❌ Error fetching pending notifications:", pendingError)
        }

        // Fetch all loading tasks
        const { data: loadingTasks, error: tasksError } = await supabase
          .from("loading_tasks")
          .select(
            `
        id,
        bay_number,
        planned_start_time,
        planned_end_time,
        created_at,
        is_active,
        do_master:do_id (
          id,
          do_number,
          vehicle_no,
          client:client_id (name),
          do_master_products (
            quantity,
            product:product_id (unit_weight)
          )
        ),
        loading_task_assignments (
          id,
          status,
          assigned_at,
          unassigned_at,
          loaders:loader_id (
            id,
            name,
            status
          )
        ),
        loading_task_submissions (
          id,
          submit_time,
          loading_task_submission_products (
            quantity,
            product:product_id (unit_weight)
          )
        ),
        loader_contributions (
          quantity_loaded,
          recorded_at,
          loader_id,
          product:product_id (unit_weight),
          loaders:loader_id (name)
        )
      `,
          )
          .eq("supervisor_id", supervisorId)
          .eq("loading_date", selectedDate)

        if (tasksError) {
          console.error("❌ Error fetching loading tasks:", tasksError)
          return
        }

        // Process pending tasks with proper typing
        const pendingTasks: TaskDetail[] = (pendingNotifications || []).map((notification) => {
          const doMaster = Array.isArray(notification.do_master) ? notification.do_master[0] : notification.do_master
          const doProducts = Array.isArray(doMaster?.do_master_products) ? doMaster.do_master_products : []
          const expectedTonnage = doProducts.reduce((total: number, product: DatabaseRecord) => {
            const productData = Array.isArray(product.product) ? product.product[0] : product.product
            const unitWeight = (productData?.unit_weight as number) || 0
            const quantity = (product.quantity as number) || 0
            return total + quantity * unitWeight / 1000
          }, 0)
          const clientData = Array.isArray(doMaster?.client) ? doMaster.client[0] : doMaster?.client
          const clientName = (clientData?.name as string) || "N/A"

          return {
            id: notification.do_id as number,
            doNumber: (doMaster?.do_number as string) || "N/A",
            vehicle: (doMaster?.vehicle_no as string) || "N/A",
            client: clientName,
            bay: "N/A",
            expectedTonnage: Math.round(expectedTonnage * 100) / 100,
            completedTonnage: 0,
            progress: 0,
            status: "pending" as const,
            loaders: [],
            startTime: null,
            endTime: null,
            eta: null,
          }
        })

        // Process loading tasks with proper typing
        const processedTasks: TaskDetail[] = (loadingTasks || []).map((task) => {
          const doMaster = Array.isArray(task.do_master) ? task.do_master[0] : task.do_master
          const assignments = Array.isArray(task.loading_task_assignments) ? task.loading_task_assignments : []
          const submissions = Array.isArray(task.loading_task_submissions) ? task.loading_task_submissions : []
          const contributions = Array.isArray(task.loader_contributions) ? task.loader_contributions : []

          // Calculate expected tonnage
          const doProducts = Array.isArray(doMaster?.do_master_products) ? doMaster.do_master_products : []
          const expectedTonnage = doProducts.reduce((total: number, product: DatabaseRecord) => {
            const productData = Array.isArray(product.product) ? product.product[0] : product.product
            const unitWeight = (productData?.unit_weight as number) || 0
            const quantity = (product.quantity as number) || 0
            return total + quantity * unitWeight / 1000
          }, 0)

          // Calculate completed tonnage
          let completedTonnage = 0
          if (submissions.length > 0) {
            completedTonnage = submissions.reduce((total: number, submission: DatabaseRecord) => {
              const submissionProducts = Array.isArray(submission.loading_task_submission_products)
                ? submission.loading_task_submission_products
                : []
              return (
                total +
                submissionProducts.reduce((subTotal: number, product: DatabaseRecord) => {
                  const productData = Array.isArray(product.product) ? product.product[0] : product.product
                  const unitWeight = (productData?.unit_weight as number) || 0
                  const quantity = (product.quantity as number) || 0
                  return subTotal + quantity * unitWeight / 1000
                }, 0)
              )
            }, 0)
          } else {
            completedTonnage = contributions.reduce((total: number, contribution: DatabaseRecord) => {
              const productData = Array.isArray(contribution.product) ? contribution.product[0] : contribution.product
              const unitWeight = (productData?.unit_weight as number) || 0
              const quantityLoaded = (contribution.quantity_loaded as number) || 0
              return total + quantityLoaded * unitWeight / 1000
            }, 0)
          }
          const progress = expectedTonnage > 0 ? Math.round((completedTonnage / expectedTonnage) * 100) : 0

          // Determine status
          let status: "active" | "completed" | "pending" = "pending"
          if (submissions.length > 0) {
            status = "completed"
          } else if (assignments.some((a: DatabaseRecord) => a.status === "active")) {
            status = "active"
          }

          // Process loaders with proper typing
          const loaders: LoaderDetail[] = assignments.map((assignment: DatabaseRecord) => {
            const loaderData = Array.isArray(assignment.loaders) ? assignment.loaders[0] : assignment.loaders
            const loaderId = (loaderData?.id as number) || 0
            const loaderContributions = contributions.filter(
              (c: DatabaseRecord) => (c.loader_id as number) === loaderId,
            )
            const contributedTonnage = loaderContributions.reduce((total: number, contrib: DatabaseRecord) => {
              const productData = Array.isArray(contrib.product) ? contrib.product[0] : contrib.product
              const unitWeight = (productData?.unit_weight as number) || 0
              const quantityLoaded = (contrib.quantity_loaded as number) || 0
              return total + quantityLoaded * unitWeight / 1000
            }, 0)
            const lastActivity =
              loaderContributions.length > 0
                ? (loaderContributions.sort(
                  (a: DatabaseRecord, b: DatabaseRecord) =>
                    new Date(b.recorded_at as string).getTime() - new Date(a.recorded_at as string).getTime(),
                )[0].recorded_at as string)
                : null

            return {
              id: loaderId,
              name: (loaderData?.name as string) || "Unknown",
              status: String(loaderData?.status || "inactive"), // Use loader's status
              contributedTonnage: Math.round(contributedTonnage * 100) / 100,
              lastActivity,
            }
          })

          // Calculate ETC
          let eta: string | null = null
          if (status === "active" && progress > 0 && progress < 100) {
            const startTime = task.planned_start_time ? new Date(task.planned_start_time) : new Date(task.created_at)
            const currentTime = new Date()
            const elapsedHours = (currentTime.getTime() - startTime.getTime()) / (1000 * 60 * 60)
            if (elapsedHours > 0) {
              const remainingProgress = 100 - progress
              const estimatedRemainingHours = (elapsedHours * remainingProgress) / progress
              const etaTime = new Date(currentTime.getTime() + estimatedRemainingHours * 60 * 60 * 1000)
              eta = etaTime.toLocaleTimeString("en-US", {
                hour: "2-digit",
                minute: "2-digit",
                hour12: true,
              })
            }
          }

          const clientData = Array.isArray(doMaster?.client) ? doMaster.client[0] : doMaster?.client
          const clientName = (clientData?.name as string) || "N/A"

          return {
            id: task.id as number,
            doNumber: (doMaster?.do_number as string) || "N/A",
            vehicle: (doMaster?.vehicle_no as string) || "N/A",
            client: clientName,
            bay: (task.bay_number as string) || "N/A",
            expectedTonnage: Math.round(expectedTonnage * 100) / 100,
            completedTonnage: Math.round(completedTonnage * 100) / 100,
            progress,
            status,
            loaders,
            startTime: (task.planned_start_time as string) || (task.created_at as string),
            endTime: submissions.length > 0 ? (submissions[0].submit_time as string) : null,
            eta,
          }
        })

        // Combine and categorize tasks
        const allTasks = [...pendingTasks, ...processedTasks]
        const pendingTasksCombined = allTasks.filter((t) => t.status === "pending")
        const activeTasks = allTasks.filter((t) => t.status === "active")
        const completedTasks = allTasks.filter((t) => t.status === "completed")

        // Calculate stats
        const totalExpectedTonnage = allTasks.reduce((sum, task) => sum + task.expectedTonnage, 0)
        const totalCompletedTonnage = allTasks.reduce((sum, task) => sum + task.completedTonnage, 0)
        const averageEfficiency =
          allTasks.length > 0 ? Math.round(allTasks.reduce((sum, task) => sum + task.progress, 0) / allTasks.length) : 0

        const stats: SupervisorStats = {
          totalExpectedTonnage: Math.round(totalExpectedTonnage * 100) / 100,
          totalCompletedTonnage: Math.round(totalCompletedTonnage * 100) / 100,
          totalTasks: allTasks.length,
          completedTasks: completedTasks.length,
          activeTasks: activeTasks.length,
          pendingTasks: pendingTasksCombined.length,
          averageEfficiency,
          todayStartTime: allTasks.length > 0 ? allTasks[0].startTime : null,
        }

        setSupervisorData({
          supervisorName: supervisor.name || "Unknown Supervisor",
          supervisorId: supervisor.id,
          allTasks,
          pendingTasks: pendingTasksCombined,
          activeTasks,
          completedTasks,
          stats,
        })
      } catch (error) {
        console.error("Error fetching supervisor details:", error)
      } finally {
        setLoading(false)
      }
    }
    fetchSupervisorDetails()
  }, [supervisorId, selectedDate, supabase])

  const getDotColorClass = (status: string) => {
    switch (status) {
      case "active":
        return "bg-orange-500"
      case "completed":
        return "bg-green-500"
      case "pending": // Changed from orange to blue
        return "bg-blue-500"
      default:
        return "bg-gray-400"
    }
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case "active":
        return "bg-orange-100 text-orange-700" // Consistent with other components
      case "completed":
        return "bg-green-100 text-green-700" // Consistent with other components
      case "pending":
        return "bg-blue-100 text-blue-700" // Consistent with other components
      default:
        return "bg-gray-100 text-gray-600"
    }
  }

  const formatTime = (timeString: string | null) => {
    if (!timeString) return "N/A"
    return new Date(timeString).toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
  }

  const renderTaskCard = (task: TaskDetail) => {
    // Calculate late/on-time status
    let lateByDuration: string | null = null;
    let onTimeStatus: "On time" | "Late" | "N/A" = "N/A";
    if (task.status === "active" && task.eta) {
      // Assuming task.eta is a time string, we need a full date for comparison
      // For simplicity, let's assume ETA is for today
      const today = new Date(selectedDate);
      const [hours, minutes, ampm] = task.eta.match(/(\d+):(\d+)\s(AM|PM)/i)?.slice(1) || [];
      if (hours && minutes && ampm) {
        let etaHours = parseInt(hours);
        if (ampm.toUpperCase() === 'PM' && etaHours < 12) etaHours += 12;
        if (ampm.toUpperCase() === 'AM' && etaHours === 12) etaHours = 0; // Midnight

        const plannedEndTime = new Date(today.getFullYear(), today.getMonth(), today.getDate(), etaHours, parseInt(minutes));
        const currentTime = new Date();

        if (currentTime > plannedEndTime) {
          onTimeStatus = "Late";
          const duration = intervalToDuration({ start: plannedEndTime, end: currentTime });
          lateByDuration = formatDuration(duration, { format: ['hours', 'minutes'] });
        } else {
          onTimeStatus = "On time";
        }
      }
    } else if (task.status === "completed") {
      onTimeStatus = "On time"; // Assuming completed tasks are "on time" for this display
    }

    return (
      <div key={task.id} className="flex items-start px-3 py-2 hover:bg-gray-50 active:bg-gray-100">
        {/* Status Dot at the very start */}
        <div className={cn("w-3 h-3 rounded-full flex-shrink-0 mr-3 mt-1 shadow-sm", getDotColorClass(task.status))}></div>

        {/* Main Content */}
        <div className="flex-1 min-w-0">
          <div className="space-y-2">
            {/* Row 1: DO Number | Vehicle Number | Status */}
            <div className="grid grid-cols-3 gap-2 items-center">
              <div className="min-w-0">
                <button
                  onClick={() => router.push(`/loading-progress?id=${task.id}`)}
                  className="text-blue-600 hover:text-blue-800 font-semibold text-sm truncate block w-full text-left hover:underline"
                >
                  {task.doNumber}
                </button>
              </div>
              <div className="min-w-0">
                <p className="text-xs text-gray-600 truncate">{task.vehicle}</p>
              </div>
              <div className="flex justify-end">
                <Badge className={cn("text-xs px-2 py-0.5", getStatusColor(task.status))}>
                  {task.status === "active" ? "Active" : task.status === "completed" ? "Done" : "Assigned"}
                </Badge>
              </div>
            </div>

            {/* Row 2: Client | Bay | Tonnage */}
            <div className="grid grid-cols-3 gap-2 items-center">
              <div className="min-w-0">
                <p className="text-xs text-gray-600 truncate">{task.client}</p>
              </div>
              <div className="min-w-0">
                <p className="text-xs text-purple-700 truncate">
                  Bay: {task.bay || "N/A"}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-indigo-600 truncate">
                  {task.completedTonnage}T / {task.expectedTonnage}T
                </p>
              </div>
            </div>

            {/* Row 3: Loaders | Time Status | ETC */}
            <div className="grid grid-cols-3 gap-2 items-start">
              <div className="min-w-0">
                <p className="text-xs text-gray-600 truncate">
                  Loaders={task.loaders.length}
                </p>
              </div>
              <div className="min-w-0">
                <p className={cn("text-xs truncate", {
                  "text-red-600": onTimeStatus === "Late",
                  "text-gray-500": onTimeStatus === "On time" || onTimeStatus === "N/A",
                })}>
                  {onTimeStatus === "Late" ? `Late by ${lateByDuration?.replace(/hours?/, 'h').replace(/minutes?/, 'm')}` : onTimeStatus}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs">
                  {task.eta ? (
                    <span className="text-orange-600">ETC: {task.eta}</span>
                  ) : (
                    <span className="text-gray-400">ETC: N/A</span>
                  )}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const renderStatsTab = () => {
    if (!supervisorData) return null
    const { stats } = supervisorData
    return (
      <div className="p-3">
        {/* Stats Cards - Keep 2x2 grid but responsive */}
        <div className="grid grid-cols-2 gap-2 sm:gap-3 mb-4">
          <Card className="p-2 sm:p-3">
            <div className="flex items-center space-x-1 sm:space-x-2">
              <BarChart3 className="h-4 w-4 sm:h-5 sm:w-5 text-blue-600 flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-gray-500">Total Tasks</p>
                <p className="text-sm sm:text-lg font-bold text-gray-900">{stats.totalTasks}</p>
              </div>
            </div>
          </Card>
          <Card className="p-2 sm:p-3">
            <div className="flex items-center space-x-1 sm:space-x-2">
              <Package className="h-4 w-4 sm:h-5 sm:w-5 text-green-600 flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-gray-500">Tonnage</p>
                <p className="text-xs sm:text-sm font-bold text-green-700 truncate">
                  {stats.totalCompletedTonnage}T/{stats.totalExpectedTonnage}T
                </p>
              </div>
            </div>
          </Card>
          <Card className="p-2 sm:p-3">
            <div className="flex items-center space-x-1 sm:space-x-2">
              <CheckCircle className="h-4 w-4 sm:h-5 sm:w-5 text-emerald-600 flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-gray-500">Efficiency</p>
                <p className="text-sm sm:text-lg font-bold text-emerald-700">{stats.averageEfficiency}%</p>
              </div>
            </div>
          </Card>
          <Card className="p-2 sm:p-3">
            <div className="flex items-center space-x-1 sm:space-x-2">
              <Clock className="h-4 w-4 sm:h-5 sm:w-5 text-amber-600 flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-gray-500">Started</p>
                <p className="text-xs sm:text-sm font-bold text-amber-700 truncate">{formatTime(stats.todayStartTime)}</p>
              </div>
            </div>
          </Card>
        </div>
        {/* Status Summary */}
        <div className="grid grid-cols-3 gap-2">
          <div className="bg-amber-50 p-2 sm:p-3 rounded-lg">
            <p className="text-xs text-amber-600 mb-1">Pending</p>
            <p className="text-lg sm:text-xl font-bold text-amber-700">{stats.pendingTasks}</p>
          </div>
          <div className="bg-blue-50 p-2 sm:p-3 rounded-lg">
            <p className="text-xs text-blue-600 mb-1">Active</p>
            <p className="text-lg sm:text-xl font-bold text-blue-700">{stats.activeTasks}</p>
          </div>
          <div className="bg-green-50 p-2 sm:p-3 rounded-lg">
            <p className="text-xs text-green-600 mb-1">Completed</p>
            <p className="text-lg sm:text-xl font-bold text-green-700">{stats.completedTasks}</p>
          </div>
        </div>
      </div>
    )
  }

  const renderTabContent = () => {
    if (!supervisorData) return null
    const { allTasks, pendingTasks, activeTasks, completedTasks } = supervisorData

    const renderEmptyState = (icon: React.ReactNode, title: string, subtitle: string) => (
      <div className="text-center py-12 text-gray-500 border border-gray-200 rounded-xl bg-gray-50">
        {icon}
        <p className="text-lg font-medium mb-2">{title}</p>
        <p className="text-sm text-gray-400">{subtitle}</p>
      </div>
    )

    switch (activeTab) {
      case "all":
        return (
          <div className="block lg:hidden divide-y divide-gray-100 px-0">
            {allTasks.length === 0 ? (
              renderEmptyState(
                <Package className="h-16 w-16 mx-auto mb-4 text-gray-300" />,
                "No all orders",
                "All DOs will be shown here"
              )
            ) : (
              allTasks.map(renderTaskCard)
            )}
          </div>
        )
      case "pending":
        return (
          <div className="block lg:hidden divide-y divide-gray-100 px-0">
            {pendingTasks.length === 0 ? (
              renderEmptyState(
                <Package className="h-16 w-16 mx-auto mb-4 text-gray-300" />,
                "No pending orders",
                "New DOs will appear here when created"
              )
            ) : (
              pendingTasks.map(renderTaskCard)
            )}
          </div>
        )
      case "active":
        return (
          <div className="block lg:hidden divide-y divide-gray-100 px-0">
            {activeTasks.length === 0 ? (
              renderEmptyState(
                <Package className="h-16 w-16 mx-auto mb-4 text-gray-300" />,
                "No in-progress orders",
                "Active loading operations will be shown here"
              )
            ) : (
              activeTasks.map(renderTaskCard)
            )}
          </div>
        )
      case "completed":
        return (
          <div className="block lg:hidden divide-y divide-gray-100 px-0">
            {completedTasks.length === 0 ? (
              renderEmptyState(
                <Package className="h-16 w-16 mx-auto mb-4 text-gray-300" />,
                "No completed orders",
                "Finished loading operations will be listed here"
              )
            ) : (
              completedTasks.map(renderTaskCard)
            )}
          </div>
        )
      case "stats":
        return renderStatsTab()
      default:
        return null
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-500">Loading supervisor details...</p>
        </div>
      </div>
    )
  }

  if (!supervisorData) {
    return (
      <div className="text-center py-16 px-4">
        <AlertCircle className="h-12 w-12 text-red-600 mx-auto mb-4" />
        <h3 className="text-lg font-semibold text-gray-800 mb-2">Supervisor Not Found</h3>
        <p className="text-gray-500 text-sm mb-4">Could not load supervisor details</p>
        <Button
          onClick={() => {
            const currentDate = selectedDate || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
            router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=supervisor`)
          }}
          variant="outline"
        >
          <ArrowLeft className="h-4 w-4 mr-2" />
          Go Back
        </Button>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Responsive Header - Made Sticky */}
      <div className="bg-white border-b border-gray-200 px-3 sm:px-4 py-3 sticky top-0 z-20">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2 sm:space-x-3 min-w-0 flex-1">
            <Button
              onClick={() => {
                const currentDate = selectedDate || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
                router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=supervisor`)
              }}
              variant="ghost"
              size="sm"
              className="p-2 flex-shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="flex items-center space-x-2 min-w-0">
              <Users className="h-4 w-4 sm:h-5 sm:w-5 text-blue-600 flex-shrink-0" />
              <h1 className="text-sm sm:text-lg font-bold text-gray-900 truncate">{supervisorData.supervisorName}</h1>
            </div>
          </div>
          <Badge variant="secondary" className="bg-blue-100 text-blue-800 text-xs flex-shrink-0 ml-2">
            <span className="hidden sm:inline">
              {supervisorData.stats.totalTasks} Tasks ({format(new Date(selectedDate), "MMM dd, yyyy")})
            </span>
            <span className="sm:hidden">{supervisorData.stats.totalTasks} Tasks</span>
          </Badge>
        </div>
      </div>
      {/* Tabs - Compact and responsive - Made Sticky */}
      <div className="bg-white border-b border-gray-200 px-2 sm:px-4 sticky top-[64px] z-10">
        <div className="flex justify-between py-2 gap-1">
          {[
            { key: "all", label: "All", count: supervisorData.allTasks.length },
            { key: "pending", label: "Pending", count: supervisorData.pendingTasks.length },
            { key: "active", label: "Active", count: supervisorData.activeTasks.length },
            { key: "completed", label: "Completed", count: supervisorData.completedTasks.length },
            { key: "stats", label: "Stats", count: null },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex-1 px-1 sm:px-2 py-1 text-xs font-medium rounded transition-all text-center ${activeTab === tab.key
                ? "bg-blue-100 text-blue-700 shadow-sm"
                : "text-gray-600 hover:text-gray-900 hover:bg-gray-50"}`}
            >
              <span className="block truncate">
                {tab.label}
                {tab.count !== null && <span className="ml-0.5 text-xs">({tab.count})</span>}
              </span>
            </button>
          ))}
        </div>
      </div>
      {/* Content */}
      <div className="pt-2 pb-20">{renderTabContent()}</div>
      {/* Mobile Bottom Navigation */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-lg border-t border-gray-200/50 px-2 py-3 shadow-2xl z-50">
        <div className="flex justify-around items-center max-w-full mx-auto overflow-x-auto scrollbar-hide">
          <button
            onClick={() => {
              const currentDate = selectedDate || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
              router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=do`)
            }}
            className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          >
            <Package className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">DO</span>
          </button>
          <button
            onClick={() => {
              const currentDate = selectedDate || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
              router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=supervisor`)
            }}
            className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative bg-gradient-to-t from-blue-500 to-blue-600 text-white shadow-lg scale-105"
          >
            <UserPlus className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">Supervisor</span>
          </button>
          <button
            onClick={() => {
              const currentDate = selectedDate || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
              router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=bay`)
            }}
            className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          >
            <MapPin className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">Bay</span>
          </button>
          <button
            onClick={() => {
              const currentDate = selectedDate || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
              router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=loader`)
            }}
            className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          >
            <UserX className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">Loader</span>
          </button>
          <button
            onClick={() => {
              const currentDate = selectedDate || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
              router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=stats`)
            }}
            className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          >
            <FileText className="h-4 w-4 mb-1" />
            <span className="text-[10px] font-medium">Stats</span>
          </button>
        </div>
      </div>
    </div>
  )
}

export default function SupervisorDetailsPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <SupervisorDetailsContent />
    </Suspense>
  )
}
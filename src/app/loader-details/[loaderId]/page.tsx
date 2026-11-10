"use client"

import { useParams, useRouter, useSearchParams } from "next/navigation"
import { useState, useEffect, Suspense } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { ArrowLeft, Users, Package, CheckCircle, AlertCircle, MapPin, BarChart3, UserPlus, FileText, User, Truck } from 'lucide-react'
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { dateUtils, cn } from "@/lib/utils"
import { format, intervalToDuration, formatDuration } from "date-fns"
import type { DatabaseRecord } from "@/types/database-schema"

type LoaderDetailData = {
  loaderName: string
  loaderId: number
  allTasks: TaskDetail[]
  activeTasks: TaskDetail[]
  completedTasks: TaskDetail[]
  stats: LoaderStats
}

type TaskDetail = {
  id: number
  doNumber: string
  vehicle: string
  client: string
  bay: string
  supervisor: string
  expectedTonnage: number
  completedTonnage: number
  progress: number
  status: "active" | "completed"
  startTime: string | null
  endTime: string | null
  eta: string | null
  contributedTonnage: number
}

type LoaderStats = {
  totalExpectedTonnage: number
  totalCompletedTonnage: number
  totalTasks: number
  completedTasks: number
  activeTasks: number
  averageEfficiency: number
  todayStartTime: string | null
  vehiclesWorkedOn: string[]
}

function LoaderDetailsContent() {
  const params = useParams()
  const router = useRouter()
  const searchParams = useSearchParams()
  const loaderId = params.loaderId as string
  const [activeTab, setActiveTab] = useState("all")
  const [loaderData, setLoaderData] = useState<LoaderDetailData | null>(null)
  const [loading, setLoading] = useState(true)
  const [selectedDate] = useState<string>(() => {
    const urlDate = searchParams.get("date")
    if (urlDate) return urlDate
    return dateUtils.getCurrentLocalDate()
  })
  const supabase = createClientComponentClient()

  useEffect(() => {
    if (!loaderId) return

    const fetchLoaderDetails = async () => {
      setLoading(true)
      try {
        console.log("🔍 Fetching loader details for ID:", loaderId, "Date:", selectedDate)
        // Fetch loader basic info
        const { data: loader, error: loaderError } = await supabase
          .from("loaders")
          .select("id, name")
          .eq("id", loaderId)
          .single()

        if (loaderError || !loader) {
          console.error("❌ Error fetching loader:", loaderError)
          return
        }
        console.log("✅ Found loader:", loader)

        // Fetch all loading task assignments for this loader on the selected date
        const { data: taskAssignments, error: tasksError } = await supabase
          .from("loading_task_assignments")
          .select(
            `
        id,
        loading_task_id,
        assigned_at,
        unassigned_at,
        status,
        loading_tasks!inner (
          id,
          bay_number,
          loading_date,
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
        users!loading_tasks_supervisor_id_fkey (
          id,
          name
        ),
          loading_task_submissions (
            id,
            submit_time,
            loading_task_submission_products (
              quantity,
              product:product_id (unit_weight)
            )
          )
        )
      `,
          )
          .eq("loader_id", loaderId)
          .eq("loading_tasks.loading_date", selectedDate)

        if (tasksError) {
          console.error("❌ Error fetching loading tasks:", tasksError)
          return
        }

        // Fetch loader contributions for the selected date to calculate contributed tonnage
        const { data: contributions, error: contributionsError } = await supabase
          .from("loader_contributions")
          .select(`
        loading_task_id,
        quantity_loaded,
        recorded_at,
        product:product_id (unit_weight)
      `)
          .eq("loader_id", loaderId)
          .gte("recorded_at", `${selectedDate}T00:00:00.000Z`)
          .lt("recorded_at", `${selectedDate}T23:59:59.999Z`)

        if (contributionsError) {
          console.error("❌ Error fetching contributions:", contributionsError)
        }

        // Process task assignments with proper typing
        const processedTasks: TaskDetail[] = (taskAssignments || []).map((assignment) => {
          const task = Array.isArray(assignment.loading_tasks) ? assignment.loading_tasks[0] : assignment.loading_tasks
          const doMaster = Array.isArray(task?.do_master) ? task.do_master[0] : task?.do_master
          const supervisor = Array.isArray(task?.users) ? task.users[0] : task?.users
          const submissions = Array.isArray(task?.loading_task_submissions) ? task.loading_task_submissions : []

          // Calculate expected tonnage
          const doProducts = Array.isArray(doMaster?.do_master_products) ? doMaster.do_master_products : []
          const expectedTonnage = doProducts.reduce((total: number, product: DatabaseRecord) => {
            const productData = Array.isArray(product.product) ? product.product[0] : product.product
            const unitWeight = (productData?.unit_weight as number) || 0
            const quantity = (product.quantity as number) || 0
            return total + quantity * unitWeight / 1000
          }, 0)

          // Calculate completed tonnage from submissions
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
          }

          // Calculate loader's contributed tonnage for this specific task
          const taskContributions = (contributions || []).filter(
            (contrib: DatabaseRecord) => (contrib.loading_task_id as number) === (task?.id as number)
          )
          const contributedTonnage = taskContributions.reduce((total: number, contrib: DatabaseRecord) => {
            const productData = Array.isArray(contrib.product) ? contrib.product[0] : contrib.product
            const unitWeight = (productData?.unit_weight as number) || 0
            const quantityLoaded = (contrib.quantity_loaded as number) || 0
            return total + quantityLoaded * unitWeight / 1000
          }, 0)

          const progress = expectedTonnage > 0 ? Math.round((completedTonnage / expectedTonnage) * 100) : 0

          // Determine status
          let status: "active" | "completed" = "active"
          if (submissions.length > 0 || assignment.status === "completed") {
            status = "completed"
          }

          // Calculate ETC - match dashboard logic
          let eta: string | null = null
          if (status === "active") {
            if (task?.planned_end_time) {
              eta = new Date(task.planned_end_time).toLocaleTimeString("en-US", {
                hour: "2-digit",
                minute: "2-digit",
                hour12: true,
              })
            } else {
              eta = "Loading..."
            }
          }

          const clientData = Array.isArray(doMaster?.client) ? doMaster.client[0] : doMaster?.client
          const clientName = (clientData?.name as string) || "N/A"
          const supervisorName = (supervisor?.name as string) || "N/A"

          return {
            id: task?.id as number,
            doNumber: (doMaster?.do_number as string) || "N/A",
            vehicle: (doMaster?.vehicle_no as string) || "N/A",
            client: clientName,
            bay: (task?.bay_number as string) || "N/A",
            supervisor: supervisorName,
            expectedTonnage: Math.round(expectedTonnage * 100) / 100,
            completedTonnage: Math.round(completedTonnage * 100) / 100,
            progress,
            status,
            startTime: (task?.planned_start_time as string) || (assignment.assigned_at as string),
            endTime: submissions.length > 0 ? (submissions[0].submit_time as string) : null,
            eta,
            contributedTonnage: Math.round(contributedTonnage * 100) / 100,
          }
        })

        // Categorize tasks
        const allTasks = processedTasks
        const activeTasks = allTasks.filter((t) => t.status === "active")
        const completedTasks = allTasks.filter((t) => t.status === "completed")

        // Get unique vehicles worked on
        const vehiclesWorkedOn = [...new Set(allTasks.map(task => task.vehicle).filter(v => v !== "N/A"))]

        // Calculate stats
        const totalExpectedTonnage = allTasks.reduce((sum, task) => sum + task.expectedTonnage, 0)
        // const totalCompletedTonnage = allTasks.reduce((sum, task) => sum + task.completedTonnage, 0)
        const totalContributedTonnage = allTasks.reduce((sum, task) => sum + task.contributedTonnage, 0)
        const averageEfficiency =
          allTasks.length > 0 ? Math.round(allTasks.reduce((sum, task) => sum + task.progress, 0) / allTasks.length) : 0

        const stats: LoaderStats = {
          totalExpectedTonnage: Math.round(totalExpectedTonnage * 100) / 100,
          totalCompletedTonnage: Math.round(totalContributedTonnage * 100) / 100, // Use contributed tonnage for loader
          totalTasks: allTasks.length,
          completedTasks: completedTasks.length,
          activeTasks: activeTasks.length,
          averageEfficiency,
          todayStartTime: allTasks.length > 0 ? allTasks[0].startTime : null,
          vehiclesWorkedOn,
        }

        setLoaderData({
          loaderName: loader.name || "Unknown Loader",
          loaderId: loader.id,
          allTasks,
          activeTasks,
          completedTasks,
          stats,
        })
      } catch (error) {
        console.error("Error fetching loader details:", error)
      } finally {
        setLoading(false)
      }
    }
    fetchLoaderDetails()
  }, [loaderId, selectedDate, supabase])

  const getDotColorClass = (status: string) => {
    switch (status) {
      case "active":
        return "bg-orange-500"
      case "completed":
        return "bg-green-500"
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
      default:
        return "bg-gray-100 text-gray-600"
    }
  }

  // const formatTime = (timeString: string | null) => {
  // if (!timeString) return "N/A"
  // return new Date(timeString).toLocaleTimeString("en-US", {
  //   hour: "2-digit",
  //   minute: "2-digit",
  //   hour12: true,
  // })
  // }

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
                  {task.status === "active" ? "Active" : "Done"}
                </Badge>
              </div>
            </div>

            {/* Row 2: Client | Bay | Output */}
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
                <p className="text-xs text-indigo-600 truncate">Output: {task.contributedTonnage}T</p>
              </div>
            </div>

            {/* Row 3: Supervisor | Time Status | ETC */}
            <div className="grid grid-cols-3 gap-2 items-start">
              <div className="min-w-0">
                <p className="text-xs text-gray-600 truncate">
                  {task.supervisor}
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
    if (!loaderData) return null
    const { stats } = loaderData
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
                <p className="text-xs text-gray-500">Output</p>
                <p className="text-xs sm:text-sm font-bold text-green-700 truncate">
                  {stats.totalCompletedTonnage}T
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
              <Truck className="h-4 w-4 sm:h-5 sm:w-5 text-amber-600 flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-gray-500">Vehicles</p>
                <p className="text-xs sm:text-sm font-bold text-amber-700 truncate">{stats.vehiclesWorkedOn.length}</p>
              </div>
            </div>
          </Card>
        </div>

        {/* Vehicle List */}
        {stats.vehiclesWorkedOn.length > 0 && (
          <div className="mb-4">
            <p className="text-sm font-medium text-gray-700 mb-2">Vehicles Worked On:</p>
            <div className="flex flex-wrap gap-1">
              {stats.vehiclesWorkedOn.map((vehicle, index) => (
                <Badge key={index} variant="secondary" className="text-xs">
                  {vehicle}
                </Badge>
              ))}
            </div>
          </div>
        )}

        {/* Status Summary */}
        <div className="grid grid-cols-2 gap-2">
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
    if (!loaderData) return null
    const { allTasks, activeTasks, completedTasks } = loaderData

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
                "No tasks assigned",
                "Loading tasks will be shown here"
              )
            ) : (
              allTasks.map(renderTaskCard)
            )}
          </div>
        )
      case "active":
        return (
          <div className="block lg:hidden divide-y divide-gray-100 px-0">
            {activeTasks.length === 0 ? (
              renderEmptyState(
                <Package className="h-16 w-16 mx-auto mb-4 text-gray-300" />,
                "No active tasks",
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
                "No completed tasks",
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
          <p className="text-gray-500">Loading loader details...</p>
        </div>
      </div>
    )
  }

  if (!loaderData) {
    return (
      <div className="text-center py-16 px-4">
        <AlertCircle className="h-12 w-12 text-red-600 mx-auto mb-4" />
        <h3 className="text-lg font-semibold text-gray-800 mb-2">Loader Not Found</h3>
        <p className="text-gray-500 text-sm mb-4">Could not load loader details</p>
        <Button
          onClick={() => {
            const currentDate = selectedDate || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
            router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=loader`)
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
                router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=loader`)
              }}
              variant="ghost"
              size="sm"
              className="p-2 flex-shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="flex items-center space-x-2 min-w-0">
              <User className="h-4 w-4 sm:h-5 sm:w-5 text-blue-600 flex-shrink-0" />
              <h1 className="text-sm sm:text-lg font-bold text-gray-900 truncate">{loaderData.loaderName}</h1>
            </div>
          </div>
          <Badge variant="secondary" className="bg-blue-100 text-blue-800 text-xs flex-shrink-0 ml-2">
            <span className="hidden sm:inline">
              {loaderData.stats.totalTasks} Tasks ({format(new Date(selectedDate), "MMM dd, yyyy")})
            </span>
            <span className="sm:hidden">{loaderData.stats.totalTasks} Tasks</span>
          </Badge>
        </div>
      </div>
      {/* Tabs - Compact and responsive - Made Sticky */}
      <div className="bg-white border-b border-gray-200 px-2 sm:px-4 sticky top-[64px] z-10">
        <div className="flex justify-between py-2 gap-1">
          {[
            { key: "all", label: "All", count: loaderData.allTasks.length },
            { key: "active", label: "Active", count: loaderData.activeTasks.length },
            { key: "completed", label: "Completed", count: loaderData.completedTasks.length },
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
            className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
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
            className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative bg-gradient-to-t from-purple-500 to-purple-600 text-white shadow-lg scale-105"
          >
            <Users className="h-4 w-4 mb-1" />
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

export default function LoaderDetailsPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <LoaderDetailsContent />
    </Suspense>
  )
}
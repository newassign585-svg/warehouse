"use client"

import { useEffect, useState, useCallback, Suspense } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { Users, ArrowLeft, History, Package, Building2, User, UserPlus, UserX,MapPin, FileText } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { supabase } from "@/lib/supabaseClient"
import Sidebar from "@/components/sidebar"
import { useUser } from "@/lib/user-context"
// import { SupabaseDoMasterResponse, SupabaseNotificationResponse, User as DatabaseUser } from "@/types/database-schema"

// Database interfaces with proper typing


interface TaskData {
  id: number
  loading_date: string
  planned_start_time: string
  planned_end_time: string
  is_active: boolean
  supervisor_id: number
  do_master: {
    id: number
    do_number: string
    vehicle_no: string | null
    client: {
      name: string
    } | null
  }
  supervisor: {
    id: number
    name: string | null
    phone_number: string | null // Changed from email to phone_number
  } | null
}

interface ProductDetail {
  id: number
  name: string
  unit_weight: number
  unit: string
}

interface ProductState {
  id: string
  product_id: number
  originalQuantity: number
  cumulativeLoaded: number
  product: ProductDetail
}

interface Loader {
  id: number
  name: string
  is_active: boolean
  status: "available" | "busy" | "on_break" | "offline"
  current_task_id: number | null
}

interface AssignedLoader {
  id: number
  loader_id: number
  assigned_at: string
  unassigned_at: string | null
  status: "active" | "paused" | "completed" | "removed"
  loader: Loader
  totalTonnageLoaded?: number
}

interface Shift {
  id: number
  name: string
  start_time: string
  end_time: string
}

interface SnapshotProduct {
  product_id: number
  quantity: number
  snapshot_date: string
  product: ProductDetail
}

interface Snapshot {
  id: number
  snapshot_time: string
  shift_id: number
  shift?: Shift
  products: SnapshotProduct[]
}

function LoadingProgressPageContent() {
  const { isWareHouseIncharge ,isViewer } = useUser()
  const router = useRouter()
  const [taskData, setTaskData] = useState<TaskData | null>(null)
  const [products, setProducts] = useState<ProductState[]>([])
  const [elapsedTime, setElapsedTime] = useState("00:00:00")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [assignedLoaders, setAssignedLoaders] = useState<AssignedLoader[]>([])
  // const [shifts, setShifts] = useState<Shift[]>([])
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [showSnapshots, setShowSnapshots] = useState(false)

  const params = useSearchParams()
  const taskId = params.get("id")

  // Debug logging
  useEffect(() => {
    console.log("Loading Progress Page - Task ID from URL:", taskId)
    console.log("Current URL params:", params.toString())
  }, [taskId, params])

  // Helper function to normalize Supabase relations
  const normalizeRelation = <T,>(data: T | T[] | null): T | null => {
    if (Array.isArray(data)) {
      return data.length > 0 ? data[0] : null
    }
    return data
  }

  // Fetch shifts
  const fetchShifts = useCallback(async () => {
    const {  error } = await supabase.from("shifts").select("*").order("start_time")
    if (error) {
      console.error("Error fetching shifts:", error)
    } else {
      // setShifts(data || [])
    }
  }, [])

  // Fetch cumulative loaded amounts from database
  const fetchCumulativeLoaded = useCallback(async () => {
    if (!taskId) return {}

    console.log("Fetching cumulative loaded for task ID:", taskId)

    const { data, error } = await supabase
      .from("loading_snapshots")
      .select("product_id, quantity")
      .eq("loading_task_id", taskId)

    if (error) {
      console.error("Error fetching cumulative loaded:", error)
      return {}
    }

    console.log("Cumulative loaded data:", data)

    const productCumulatives: Record<number, number> = {}
    data?.forEach((snapshot) => {
      const current = productCumulatives[snapshot.product_id] || 0
      productCumulatives[snapshot.product_id] = current + snapshot.quantity
    })

    return productCumulatives
  }, [taskId])

  // Fetch snapshots
  const fetchSnapshots = useCallback(async () => {
    if (!taskId) return

    console.log("Fetching snapshots for task ID:", taskId)

    const { data, error } = await supabase
      .from("loading_snapshots")
      .select(`
        id,
        snapshot_time,
        shift_id,
        quantity,
        product_id,
        snapshot_date,
        product:product_id (id, name, unit_weight, unit),
        shifts (id, name, start_time, end_time)
      `)
      .eq("loading_task_id", taskId)
      .order("snapshot_time", { ascending: false })

    if (error) {
      console.error("Error fetching snapshots:", error)
      return
    }

    console.log("Snapshots data:", data)

    // Group snapshots by snapshot_time and shift_id
    const groupedSnapshots: Record<string, Snapshot> = {}

    data?.forEach((item) => {
      const key = `${item.snapshot_time}_${item.shift_id}`
      const normalizedProduct = normalizeRelation(item.product)
      const normalizedShift = normalizeRelation(item.shifts)

      if (!normalizedProduct) return

      if (!groupedSnapshots[key]) {
        groupedSnapshots[key] = {
          id: item.id,
          snapshot_time: item.snapshot_time,
          shift_id: item.shift_id,
          shift: normalizedShift || undefined,
          products: [],
        }
      }

      groupedSnapshots[key].products.push({
        product_id: item.product_id,
        quantity: item.quantity,
        snapshot_date: item.snapshot_date,
        product: normalizedProduct,
      })
    })

    setSnapshots(Object.values(groupedSnapshots))
  }, [taskId])

  // Fetch loading details with better error handling - UPDATED to work like loading-timer
  const fetchLoadingDetails = useCallback(async () => {
    if (!taskId) {
      setError("No task ID provided")
      setLoading(false)
      return
    }

    console.log("Fetching loading task details for ID:", taskId)
    setLoading(true)
    setError(null)

    try {
      // Try to fetch from loading_tasks table first
      const { data: loadingTask, error: loadingTaskError } = await supabase
        .from("loading_tasks")
        .select(`
          id,
          loading_date,
          planned_start_time,
          planned_end_time,
          is_active,
          supervisor_id,
          bay_number,
          do_master:do_id (
            id,
            do_number,
            do_date,
            vehicle_no,
            client:client_id (name)
          ),
          users:supervisor_id (id, name, phone_number)
        `)
        .eq("id", taskId)
        .single()

      if (!loadingTaskError && loadingTask) {
        // Loading task found - process normally
        console.log("Found loading task:", loadingTask)

        const doMaster = normalizeRelation(loadingTask.do_master)
        const supervisor = normalizeRelation(loadingTask.users)
        const client = normalizeRelation(doMaster?.client)

        if (!doMaster) {
          setError("DO Master not found for this task")
          setLoading(false)
          return
        }

        setTaskData({
          ...loadingTask,
          do_master: {
            ...doMaster,
            client: client,
          },
          supervisor: supervisor,
        } as TaskData)

        // Fetch products for this DO
        const { data: productRows, error: prodError } = await supabase
          .from("do_master_products")
          .select(`
            product_id,
            quantity,
            product:product_id (id, name, unit_weight, unit)
          `)
          .eq("do_master_id", doMaster.id)

        if (prodError) {
          console.error("Products fetch error", prodError)
          setError(`Error fetching products: ${prodError.message}`)
          setLoading(false)
          return
        }

        // Fetch cumulative loaded from snapshots
        const productCumulatives = await fetchCumulativeLoaded()
        const initialProducts: ProductState[] = []

        productRows?.forEach((row) => {
          const normalizedProduct = normalizeRelation(row.product)
          if (!normalizedProduct) return

          initialProducts.push({
            id: String(row.product_id),
            product_id: row.product_id,
            originalQuantity: row.quantity,
            cumulativeLoaded: productCumulatives[row.product_id] || 0,
            product: normalizedProduct,
          })
        })

        console.log("Final products with cumulative loaded:", initialProducts)
        setProducts(initialProducts)
        setLoading(false)
        return
      }

      // If loading task not found, try to find associated DO and create/initialize
      console.log("Loading task not found, checking if this is a DO master ID...")
      
      // Check if taskId might be a DO master ID instead
      const { data: doMasterCheck, error: doMasterError } = await supabase
        .from("do_master")
        .select(`
          id,
          do_number,
          do_date,
          vehicle_no,
          is_assigned,
          client:client_id (name),
          notifications (
            user_id,
            users:user_id (id, name, phone_number)
          ),
          loading_tasks!do_id (
            id,
            supervisor_id,
            planned_start_time,
            planned_end_time,
            is_active,
            bay_number,
            users:supervisor_id (id, name, phone_number)
          )
        `)
        .eq("id", taskId)
        .single()

      if (!doMasterError && doMasterCheck) {
        console.log("Found DO master, checking for existing loading tasks:", doMasterCheck)
        
        const client = normalizeRelation(doMasterCheck.client)
        const loadingTasks = doMasterCheck.loading_tasks || []
        
        // If there are loading tasks, use the first one
        if (loadingTasks.length > 0) {
          type LoadingTaskType = {
            id: number
            planned_start_time?: string
            planned_end_time?: string
            is_active?: boolean
            supervisor_id?: number
            users?: { name: string } | { name: string }[]
            bay_number?: string
            created_at?: string
            loading_task_submissions?: {
              id: string
              submit_time: string
              loading_task_submission_products?: {
                quantity: number
                product: { id: number; unit_weight: number }[] | { id: number; unit_weight: number }
              }[]
            }[]
            loading_task_assignments?: {
              status: "active" | "inactive"
              assigned_at: string
            }[]
            loading_snapshots?: {
              quantity: number
              product: { id: number; unit_weight: number }[] | { id: number; unit_weight: number }
              snapshot_time: string
            }[]
          }

          const task = loadingTasks[0] as LoadingTaskType
          const supervisor = normalizeRelation(task.users)
          
          setTaskData({
            id: task.id,
            loading_date: task.planned_start_time || doMasterCheck.do_date || new Date().toISOString(),
            planned_start_time: task.planned_start_time || new Date().toISOString(),
            planned_end_time: task.planned_end_time || new Date().toISOString(),
            is_active: task.is_active || false,
            supervisor_id: task.supervisor_id || 0,
            do_master: {
              id: doMasterCheck.id,
              do_number: doMasterCheck.do_number,
              vehicle_no: doMasterCheck.vehicle_no,
              client: client,
            },
            supervisor: supervisor,
          } as TaskData)
          
          // Note: We'll use the loading task ID for snapshot fetching
          console.log("Found existing loading task ID", task.id, "for DO master ID", taskId)
          
        } else {
          // No loading task exists - check notifications for supervisor info
          let supervisorInfo: { id: number; name: string | null; phone_number: string | null } | null = null
          // Check if notifications exist and extract supervisor info safely
          if ('notifications' in doMasterCheck && Array.isArray(doMasterCheck.notifications) && doMasterCheck.notifications.length > 0) {
            const notification = doMasterCheck.notifications[0]
            if ('users' in notification && notification.users) {
              const users = notification.users
              const supervisorData = Array.isArray(users) ? users[0] : users
              if (supervisorData && 'id' in supervisorData && 'name' in supervisorData && 'phone_number' in supervisorData) {
                supervisorInfo = {
                  id: supervisorData.id as number,
                  name: supervisorData.name as string | null,
                  phone_number: supervisorData.phone_number as string | null
                }
              }
            }
          }

          // Create a minimal task data structure
          setTaskData({
            id: doMasterCheck.id,
            loading_date: doMasterCheck.do_date || new Date().toISOString(),
            planned_start_time: new Date().toISOString(),
            planned_end_time: new Date().toISOString(),
            is_active: false,
            supervisor_id: supervisorInfo?.id || 0,
            do_master: {
              id: doMasterCheck.id,
              do_number: doMasterCheck.do_number,
              vehicle_no: doMasterCheck.vehicle_no,
              client: client,
            },
            supervisor: supervisorInfo,
          } as TaskData)
        }

        // Fetch products for this DO
        const { data: productRows, error: prodError } = await supabase
          .from("do_master_products")
          .select(`
            product_id,
            quantity,
            product:product_id (id, name, unit_weight, unit)
          `)
          .eq("do_master_id", doMasterCheck.id)

        if (prodError) {
          console.error("Products fetch error", prodError)
          setError(`Error fetching products: ${prodError.message}`)
          setLoading(false)
          return
        }

        // Fetch cumulative loaded from snapshots (if loading task exists)
        const productCumulatives: Record<string, number> = {}
        if (loadingTasks.length > 0) {
          const loadingTaskId = String(loadingTasks[0].id)
          const { data, error } = await supabase
            .from("loading_snapshots")
            .select("product_id, quantity")
            .eq("loading_task_id", loadingTaskId)
          
          if (!error && data) {
            data.forEach((snapshot) => {
              const current = productCumulatives[snapshot.product_id] || 0
              productCumulatives[snapshot.product_id] = current + snapshot.quantity
            })
          }
          console.log("Fetched cumulative loaded for loading task", loadingTaskId, ":", productCumulatives)
        }
        const initialProducts: ProductState[] = []

        productRows?.forEach((row) => {
          const normalizedProduct = normalizeRelation(row.product)
          if (!normalizedProduct) return

          initialProducts.push({
            id: String(row.product_id),
            product_id: row.product_id,
            originalQuantity: row.quantity,
            cumulativeLoaded: productCumulatives[row.product_id] || 0,
            product: normalizedProduct,
          })
        })

        console.log("Final products with cumulative loaded (DO master fallback):", initialProducts)
        setProducts(initialProducts)
        setLoading(false)
        return
      }

      // If nothing found, show error
      console.error("Neither loading task nor DO master found for ID:", taskId)
      setError(`No loading task or DO found with ID ${taskId}`)
      setLoading(false)

    } catch (err) {
      console.error("Unexpected error:", err)
      setError("An unexpected error occurred")
      setLoading(false)
    }
  }, [taskId, fetchCumulativeLoaded])

  // Fetch assigned loaders
  const fetchAssignedLoaders = useCallback(async () => {
    if (!taskId) return

    console.log("Fetching assigned loaders for task ID:", taskId)

    // First try to find assignments using the taskId as loading_task_id
    let assignmentsResult = await supabase
      .from("loading_task_assignments")
      .select(`
        id,
        loader_id,
        assigned_at,
        unassigned_at,
        status,
        loaders:loader_id (
          id,
          name,
          is_active,
          status,
          current_task_id
        )
      `)
      .eq("loading_task_id", taskId)
      .order("assigned_at", { ascending: true })

    let assignmentsData = assignmentsResult.data
    let assignmentsError = assignmentsResult.error

    // If no assignments found and this might be a DO master ID, try to find the loading task
    if (assignmentsError || !assignmentsData?.length) {
      const { data: loadingTaskCheck } = await supabase
        .from("loading_tasks")
        .select("id")
        .eq("do_id", taskId)
        .single()

      if (loadingTaskCheck?.id) {
        // Try fetching assignments again with the loading task ID
        assignmentsResult = await supabase
          .from("loading_task_assignments")
          .select(`
            id,
            loader_id,
            assigned_at,
            unassigned_at,
            status,
            loaders:loader_id (
              id,
              name,
              is_active,
              status,
              current_task_id
            )
          `)
          .eq("loading_task_id", loadingTaskCheck.id)
          .order("assigned_at", { ascending: true })

        assignmentsData = assignmentsResult.data
        assignmentsError = assignmentsResult.error
      }
    }

    if (assignmentsError) {
      console.error("Error fetching assigned loaders:", assignmentsError)
      return
    }

    console.log("Assignments data:", assignmentsData)

    // Fetch loader contributions using the same logic
    let actualTaskId = taskId
    if (assignmentsError || !assignmentsData?.length) {
      const { data: loadingTaskCheck } = await supabase
        .from("loading_tasks")
        .select("id")
        .eq("do_id", taskId)
        .single()
      
      if (loadingTaskCheck?.id) {
        actualTaskId = String(loadingTaskCheck.id)
      }
    }

    const { data: contributionsData, error: contributionsError } = await supabase
      .from("loader_contributions")
      .select(`
        loader_id,
        quantity_loaded,
        product:product_id (unit_weight)
      `)
      .eq("loading_task_id", actualTaskId)

    if (contributionsError) {
      console.error("Error fetching loader contributions:", contributionsError)
      return
    }

    console.log("Contributions data:", contributionsData)

    const loaderTonnageMap: Record<number, number> = {}
    contributionsData?.forEach((contribution) => {
      const normalizedProduct = normalizeRelation(contribution.product)
      if (!normalizedProduct || !normalizedProduct.unit_weight) return

      const current = loaderTonnageMap[contribution.loader_id] || 0
      loaderTonnageMap[contribution.loader_id] = current + contribution.quantity_loaded * normalizedProduct.unit_weight
    })

    const loaders = assignmentsData?.map((row) => {
      const normalizedLoader = normalizeRelation(row.loaders)
      return {
        ...row,
        loader: normalizedLoader as Loader,
        totalTonnageLoaded: loaderTonnageMap[row.loader_id] || 0,
      }
    }) || []

    // Sort loaders: active first, then by assigned_at
    loaders.sort((a, b) => {
      if (a.status === "active" && b.status !== "active") return -1
      if (a.status !== "active" && b.status === "active") return 1
      return new Date(a.assigned_at).getTime() - new Date(b.assigned_at).getTime()
    })

    console.log("Final loaders data:", loaders)
    setAssignedLoaders(loaders as AssignedLoader[])
  }, [taskId])

  useEffect(() => {
    fetchLoadingDetails()
    fetchShifts()
    fetchSnapshots()
    fetchAssignedLoaders()
  }, [fetchLoadingDetails, fetchShifts, fetchSnapshots, fetchAssignedLoaders])

  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2)
  }

  // Timer effect - UPDATED to handle not-picked DOs properly
  useEffect(() => {
    if (!taskData) {
      setElapsedTime("00:00:00")
      return
    }

    // For pending tasks (no assigned loaders), don't show timer
    if (assignedLoaders.length === 0) {
      setElapsedTime("00:00:00")
      return
    }

    // For not-picked DOs (no supervisor), don't show timer
    if (!taskData.supervisor) {
      setElapsedTime("00:00:00")
      return
    }

    // For in-progress tasks, show actual timer
    if (!taskData.planned_start_time) {
      setElapsedTime("00:00:00")
      return
    }

    const timer = setInterval(() => {
      const startTime = new Date(taskData.planned_start_time)
      const currentTime = new Date()
      const diffMs = currentTime.getTime() - startTime.getTime()

      if (diffMs > 0) {
        const hours = Math.floor(diffMs / (1000 * 60 * 60))
        const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60))
        const seconds = Math.floor((diffMs % (1000 * 60)) / 1000)

        setElapsedTime(
          `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${seconds
            .toString()
            .padStart(2, "0")}`,
        )
      } else {
        setElapsedTime("00:00:00")
      }
    }, 1000)

    return () => clearInterval(timer)
  }, [taskData, assignedLoaders.length])

  // Calculate total tonnage
  const totalTonnage = products.reduce((total, product) => {
    return total + product.cumulativeLoaded * product.product.unit_weight
  }, 0)

  const requiredTonnage = products.reduce((total, product) => {
    return total + product.originalQuantity * product.product.unit_weight
  }, 0)

  if (loading) {
    return (
      <div className="flex min-h-screen bg-gradient-to-br from-gray-50 to-blue-50/30">
        <Sidebar />
        <div className="flex-1 md:ml-0 flex items-center justify-center">
          <div className="text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
            <p className="text-gray-600">Loading task details...</p>
            <p className="text-sm text-gray-500 mt-2">Task ID: {taskId}</p>
          </div>
        </div>
      </div>
    )
  }

  if (error || !taskData) {
    return (
      <div className="flex min-h-screen bg-gradient-to-br from-gray-50 to-blue-50/30">
        <Sidebar />
        <div className="flex-1 md:ml-0 flex items-center justify-center">
          <div className="text-center">
            <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <Package className="h-8 w-8 text-red-600" />
            </div>
            <h2 className="text-xl font-semibold text-gray-900 mb-2">Task Not Found</h2>
            <p className="text-gray-600 mb-2">{error || `Loading task with ID ${taskId} could not be found.`}</p>
            <p className="text-sm text-gray-500 mb-4">Requested Task ID: {taskId}</p>
            <Link href="/dashboard" className="text-blue-600 hover:underline">
              <Button variant="outline">
                <ArrowLeft className="h-4 w-4 mr-2" />
                Return to Dashboard
              </Button>
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const { loading_date, do_master, supervisor } = taskData

  return (
    <div className="flex min-h-screen bg-gradient-to-br from-gray-50 to-blue-50/30">
      <Sidebar />
      <div className="flex-1 md:ml-0">
        {/* MOBILE LAYOUT */}
        <div className="md:hidden">
          {/* Enhanced Sticky Header */}
          <div className="sticky top-0 z-10 bg-gradient-to-r from-blue-600 via-purple-600 to-indigo-700 shadow-lg">
            <div className="pl-16 pr-3 py-3">
              <div className="flex items-center justify-between">
                <div className="min-w-0 flex-1">
                  <h1 className="text-sm font-bold text-white truncate">{do_master?.do_number}</h1>
                  <div className="text-xs text-blue-100 mt-0.5">Loading Progress - Warehouse View</div>
                </div>
                <div className="bg-white/20 backdrop-blur-sm px-3 py-2 rounded-xl border border-white/30">
                  <div className="text-xs font-mono text-white font-bold">{elapsedTime}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Enhanced Sub-header */}
          <div className="bg-white/80 backdrop-blur-md border-b border-gray-200/50 px-3 py-3">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1">
                  <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
                  <span className="text-gray-700 font-medium">{new Date(loading_date).toLocaleDateString()}</span>
                </div>
                <span className="text-gray-300">•</span>
                <div className="flex items-center gap-1">
                  <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                  <span className="text-gray-700 font-medium">{do_master?.vehicle_no || "N/A"}</span>
                </div>
              </div>
              <div
                className={`text-white text-xs px-3 py-1.5 rounded-full font-medium shadow-lg ${
                  taskData?.supervisor
                    ? "bg-gradient-to-r from-yellow-400 to-orange-500"
                    : "bg-gradient-to-r from-red-400 to-pink-500"
                }`}
              >
                {assignedLoaders.length>0 ? "🚛 In Progress" : "📋 Pending"}
              </div>
            </div>
          </div>

          {/* Client Info */}
          {do_master?.client && (
            <div className="bg-white/70 backdrop-blur-xl border-b border-gray-200/50 px-3 py-3">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-gradient-to-r from-green-500 to-teal-600 rounded-xl flex items-center justify-center">
                  <Building2 className="h-4 w-4 text-white" />
                </div>
                <div>
                  <span className="font-bold text-gray-800 text-sm">Client: {do_master.client.name}</span>
                  <div className="text-xs text-gray-500">Customer Information</div>
                </div>
              </div>
            </div>
          )}

          {/* Supervisor Info */}
          {supervisor && (
            <div className="bg-white/70 backdrop-blur-xl border-b border-gray-200/50 px-3 py-3">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-gradient-to-r from-indigo-500 to-purple-600 rounded-xl flex items-center justify-center">
                  <User className="h-4 w-4 text-white" />
                </div>
                <div>
                  <span className="font-bold text-gray-800 text-sm">Supervisor: {supervisor.name}</span>
                  <div className="text-xs text-gray-500">Loading Supervisor</div>
                  {supervisor.phone_number && <div className="text-xs text-gray-500">📞 {supervisor.phone_number}</div>}
                </div>
              </div>
            </div>
          )}

          {/* Team Members */}
          <div className="bg-white/70 backdrop-blur-xl border-b border-gray-200/50 px-3 py-3">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 bg-gradient-to-r from-purple-500 to-pink-600 rounded-xl flex items-center justify-center">
                  <Users className="h-4 w-4 text-white" />
                </div>
                <span className="font-bold text-gray-800">
                  Team ({assignedLoaders.filter((al) => al.status === "active").length})
                </span>
              </div>
            </div>

            {assignedLoaders.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {assignedLoaders.map((assignment) => (
                  <div
                    key={assignment.loader_id}
                    className={`flex items-center gap-2 rounded-xl px-3 py-2 border shadow-sm ${
                      assignment.status === "removed"
                        ? "bg-gray-50 border-gray-200 opacity-70"
                        : assignment.status === "active"
                          ? "bg-gradient-to-r from-green-100 to-emerald-50 border-green-200"
                          : "bg-gradient-to-r from-gray-100 to-gray-50 border-gray-200"
                    }`}
                  >
                    <Avatar className="h-8 w-8 ring-2 ring-white">
                      <AvatarFallback className="text-xs bg-gradient-to-r from-blue-500 to-purple-600 text-white">
                        {getInitials(assignment.loader.name)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex flex-col">
                      <span className="text-sm font-medium text-gray-700">{assignment.loader.name}</span>
                      <span className="text-xs text-gray-500">
                        {new Date(assignment.assigned_at).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      {assignment.totalTonnageLoaded && assignment.totalTonnageLoaded > 0 && (
                        <span className="text-xs text-green-600 font-medium">
                          {assignment.totalTonnageLoaded.toFixed(1)} T loaded
                        </span>
                      )}
                    </div>
                    <Badge
                      className={`text-xs ${
                        assignment.status === "active"
                          ? "bg-green-100 text-green-700"
                          : assignment.status === "completed"
                            ? "bg-blue-100 text-blue-700"
                            : "bg-red-100 text-red-700"
                      }`}
                    >
                      {assignment.status === "active"
                        ? "Active"
                        : assignment.status === "completed"
                          ? "Completed"
                          : "Inactive"}
                    </Badge>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-2">
                <p className="text-sm text-gray-500">No team members assigned</p>
              </div>
            )}
          </div>

          {/* Main Content */}
          <div className="p-4 space-y-4 pb-24 bg-gradient-to-br from-gray-50 via-blue-50/30 to-purple-50/20 min-h-screen">
            {/* Quick Stats */}
            <div className="bg-white/70 backdrop-blur-xl rounded-2xl p-4 shadow-xl border border-white/50">
              <div className="space-y-2">
                <div className="flex justify-between items-center text-sm">
                  <span className="text-gray-600">Loaded / Required:</span>
                  <span className="font-bold text-gray-900">
                    <span className="text-green-700">{totalTonnage.toFixed(2)} T</span> /{" "}
                    <span className="text-blue-700">{requiredTonnage.toFixed(2)} T</span>
                  </span>
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="text-gray-600">Progress:</span>
                  <span className="font-bold text-purple-700">
                    {requiredTonnage > 0 ? ((totalTonnage / requiredTonnage) * 100).toFixed(1) : 0}%
                  </span>
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="text-gray-600">Status:</span>
                  <Badge className="bg-yellow-100 text-yellow-700">In Progress</Badge>
                </div>
                {Math.abs(totalTonnage - requiredTonnage) > 0.1 && (
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-gray-600">Variance:</span>
                    <span
                      className={`font-bold ${totalTonnage > requiredTonnage ? "text-orange-700" : "text-red-700"}`}
                    >
                      {totalTonnage > requiredTonnage ? "+" : ""}
                      {(totalTonnage - requiredTonnage).toFixed(2)} T
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Products List */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 bg-gradient-to-r from-green-500 to-teal-600 rounded-xl flex items-center justify-center">
                    <Package className="h-4 w-4 text-white" />
                  </div>
                  <h3 className="font-bold text-gray-800">Products ({products.length})</h3>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowSnapshots(!showSnapshots)}
                  className="h-8 text-xs bg-white/50 backdrop-blur-sm border border-white/50 hover:bg-white/70"
                >
                  <History className="h-3 w-3 mr-1" />
                  History
                </Button>
              </div>

              {products.map((product) => {
                const quantityDifference = product.originalQuantity - product.cumulativeLoaded

                return (
                  <div
                    key={product.id}
                    className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-xl border border-white/50 p-4"
                  >
                    <h4 className="text-sm font-bold text-gray-900 mb-3">{product.product.name}</h4>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl p-3 border border-blue-100">
                        <div className="text-xs text-blue-600 font-medium mb-1">📋 Required</div>
                        <div className="font-bold text-blue-800 text-sm">
                          {product.originalQuantity} {product.product.unit}
                        </div>
                        <div className="text-xs text-blue-600">
                          {(product.originalQuantity * product.product.unit_weight).toFixed(1)} T
                        </div>
                      </div>

                      <div className="bg-gradient-to-r from-purple-50 to-indigo-50 rounded-xl p-3 border border-purple-100">
                        <div className="text-xs text-purple-600 font-medium mb-1">✅ Loaded</div>
                        <div className="font-bold text-purple-800 text-sm">
                          {product.cumulativeLoaded} {product.product.unit}
                        </div>
                        <div className="text-xs text-purple-600">
                          {(product.cumulativeLoaded * product.product.unit_weight).toFixed(1)} T
                        </div>
                      </div>
                    </div>

                    {/* Variance Display */}
                    <div
                      className={`mt-3 rounded-xl p-2 border ${
                        quantityDifference > 0
                          ? "text-orange-700 bg-orange-50 border-orange-100"
                          : quantityDifference < 0
                            ? "text-red-700 bg-red-50 border-red-100"
                            : "text-green-700 bg-green-50 border-green-100"
                      }`}
                    >
                      <div className="text-xs font-medium mb-1">Status</div>
                      <div className="font-bold text-sm">
                        {quantityDifference > 0
                          ? `Remaining: ${quantityDifference} ${product.product.unit}`
                          : quantityDifference < 0
                            ? `Excess: ${Math.abs(quantityDifference)} ${product.product.unit}`
                            : `On Target: 0 ${product.product.unit}`}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Snapshots History */}
            {showSnapshots && snapshots.length > 0 && (
              <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-xl border border-white/50">
                <div className="p-4 border-b border-gray-200/50">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 bg-gradient-to-r from-indigo-500 to-purple-600 rounded-xl flex items-center justify-center">
                      <History className="h-4 w-4 text-white" />
                    </div>
                    <h3 className="font-bold text-gray-800">Snapshot History</h3>
                  </div>
                </div>
                <div className="p-4">
                  <ScrollArea className="h-64">
                    <div className="space-y-3">
                      {snapshots.slice(0, 5).map((snapshot, idx) => (
                        <div
                          key={snapshot.id}
                          className="bg-gradient-to-r from-gray-50 to-blue-50/50 rounded-xl p-4 border border-gray-200/50"
                        >
                          <div className="flex justify-between items-center mb-3">
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 bg-gradient-to-r from-blue-500 to-purple-600 rounded-lg flex items-center justify-center">
                                <span className="text-white text-xs font-bold">#{snapshots.length - idx}</span>
                              </div>
                              <span className="text-sm font-bold text-gray-900">
                                Snapshot #{snapshots.length - idx}
                              </span>
                            </div>
                            <span className="text-xs text-gray-500 bg-white/80 px-2 py-1 rounded-full">
                              {new Date(snapshot.snapshot_time).toLocaleString()}
                            </span>
                          </div>

                          {snapshot.shift && (
                            <div className="mb-3">
                              <div className="inline-flex items-center gap-1 bg-blue-100 text-blue-700 px-2 py-1 rounded-lg text-xs font-medium">
                                🕐 {snapshot.shift.name}
                              </div>
                            </div>
                          )}

                          <div className="space-y-2">
                            {snapshot.products.map((product) => (
                              <div
                                key={product.product_id}
                                className="bg-white/80 rounded-lg p-3 border border-gray-100"
                              >
                                <div className="flex justify-between items-start">
                                  <div className="flex-1 min-w-0">
                                    <div className="text-sm font-bold text-gray-900 truncate">
                                      {product.product.name}
                                    </div>
                                    <div className="text-xs text-gray-500 mt-1 bg-gray-100 px-2 py-1 rounded-full inline-block">
                                      📅 {new Date(product.snapshot_date).toLocaleDateString()}
                                    </div>
                                  </div>
                                  <div className="text-right ml-3">
                                    <div className="text-sm font-bold text-gray-900">
                                      {product.quantity} {product.product.unit}
                                    </div>
                                    <div className="text-sm font-bold text-blue-600">
                                      {(product.quantity * product.product.unit_weight).toFixed(1)} T
                                    </div>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>

                          {/* Total Summary */}
                          <div className="mt-3 pt-3 border-t border-gray-200">
                            <div className="bg-gradient-to-r from-blue-100 to-purple-100 rounded-lg p-3">
                              <div className="flex justify-between items-center">
                                <span className="text-sm font-bold text-gray-700">📊 Total Snapshot:</span>
                                <div className="text-right">
                                  <div className="text-lg font-bold text-blue-600">
                                    {snapshot.products
                                      .reduce((sum, p) => sum + p.quantity * p.product.unit_weight, 0)
                                      .toFixed(1)}{" "}
                                    T
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* DESKTOP LAYOUT */}
        <div className="hidden md:block p-4 lg:p-6">
          <div className="bg-white border border-gray-200 rounded-2xl shadow-lg overflow-hidden">
            <div className="bg-gradient-to-r from-blue-600 to-indigo-700 p-6 text-white">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-bold mb-2">Loading Progress - Warehouse View</h2>
                  <p className="text-blue-100">Monitor real-time loading operations and team performance</p>
                </div>
                <div className="bg-white/20 backdrop-blur-sm px-4 py-3 rounded-xl">
                  <div className="text-center">
                    <p className="text-xs text-blue-100 font-medium">Duration</p>
                    <p className="text-lg font-bold text-white">{elapsedTime}</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-6 space-y-6">
              {/* Desktop Info Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
                <Card className="border-0 shadow-sm">
                  <CardContent className="p-4">
                    <Label className="text-sm text-gray-500">Date</Label>
                    <p className="text-lg font-semibold text-gray-900">
                      {new Date(loading_date).toLocaleDateString("en-US", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </p>
                  </CardContent>
                </Card>

                <Card className="border-0 shadow-sm">
                  <CardContent className="p-4">
                    <Label className="text-sm text-gray-500">Vehicle</Label>
                    <p className="text-lg font-semibold text-gray-900">{do_master?.vehicle_no || "N/A"}</p>
                  </CardContent>
                </Card>

                <Card className="border-0 shadow-sm">
                  <CardContent className="p-4">
                    <Label className="text-sm text-gray-500">DO Number</Label>
                    <p className="text-lg font-semibold text-gray-900">{do_master?.do_number}</p>
                  </CardContent>
                </Card>

                <Card className="border-0 shadow-sm">
                  <CardContent className="p-4">
                    <Label className="text-sm text-gray-500">Client</Label>
                    <p className="text-lg font-semibold text-gray-900">{do_master?.client?.name || "N/A"}</p>
                  </CardContent>
                </Card>

                <Card className="border-0 shadow-sm">
                  <CardContent className="p-4">
                    <Label className="text-sm text-gray-500">Progress</Label>
                    <p className="text-lg font-semibold text-purple-700">
                      {requiredTonnage > 0 ? ((totalTonnage / requiredTonnage) * 100).toFixed(1) : 0}%
                    </p>
                  </CardContent>
                </Card>

                <Card className="border-0 shadow-sm">
                  <CardContent className="p-4">
                    <Label className="text-sm text-gray-500">Status</Label>
                    <Badge className="mt-1 bg-yellow-100 text-yellow-700">In Progress</Badge>
                  </CardContent>
                </Card>
              </div>

              {/* Supervisor Info */}
              {supervisor && (
                <Card className="border-0 shadow-sm">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-lg flex items-center gap-2">
                      <User className="h-5 w-5 text-gray-600" />
                      Supervisor
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="pt-0">
                    <div className="flex items-center gap-3">
                      <Avatar className="h-10 w-10">
                        <AvatarFallback className="bg-gradient-to-r from-indigo-500 to-purple-600 text-white">
                          {getInitials(supervisor.name || "U")}
                        </AvatarFallback>
                      </Avatar>
                      <div>
                        <p className="font-medium text-gray-900">{supervisor.name}</p>
                        <p className="text-sm text-gray-500">Loading Supervisor</p>
                        {supervisor.phone_number && (
                          <p className="text-sm text-gray-500">📞 {supervisor.phone_number}</p>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Team Members */}
              <Card className="border-0 shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-lg flex items-center gap-2">
                    <Users className="h-5 w-5 text-gray-600" />
                    Team Members ({assignedLoaders.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0">
                  {assignedLoaders.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {assignedLoaders.map((assignment) => (
                        <div
                          key={assignment.loader_id}
                          className={`flex items-center gap-3 p-3 rounded-lg border ${
                            assignment.status === "active"
                              ? "bg-green-50 border-green-200"
                              : assignment.status === "completed"
                                ? "bg-blue-50 border-blue-200"
                                : "bg-gray-50 border-gray-200"
                          }`}
                        >
                          <Avatar className="h-10 w-10">
                            <AvatarFallback className="bg-gradient-to-r from-blue-500 to-purple-600 text-white">
                              {getInitials(assignment.loader.name)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-gray-900 truncate">{assignment.loader.name}</p>
                            <p className="text-xs text-gray-500">{new Date(assignment.assigned_at).toLocaleString()}</p>
                            {assignment.totalTonnageLoaded && assignment.totalTonnageLoaded > 0 && (
                              <p className="text-xs text-green-600 font-medium">
                                {assignment.totalTonnageLoaded.toFixed(1)} T loaded
                              </p>
                            )}
                          </div>
                          <Badge
                            className={`text-xs ${
                              assignment.status === "active"
                                ? "bg-green-100 text-green-700"
                                : assignment.status === "completed"
                                  ? "bg-blue-100 text-blue-700"
                                  : "bg-red-100 text-red-700"
                            }`}
                          >
                            {assignment.status === "active"
                              ? "Active"
                              : assignment.status === "completed"
                                ? "Completed"
                                : "Inactive"}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-gray-500 italic">No team members assigned</p>
                  )}
                </CardContent>
              </Card>

              {/* Products Details */}
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                <div className="xl:col-span-2">
                  <Card className="border-0 shadow-sm">
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-lg">Product Details</CardTitle>
                        <Button variant="ghost" size="sm" onClick={() => setShowSnapshots(!showSnapshots)}>
                          <History className="h-4 w-4 mr-2" />
                          History
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent className="pt-0">
                      <div className="border rounded-lg overflow-hidden">
                        <div className="overflow-x-auto">
                          <table className="w-full">
                            <thead>
                              <tr className="bg-gradient-to-r from-gray-50 to-blue-50 border-b">
                                <th className="px-4 py-3 text-left font-medium text-gray-700">Product</th>
                                <th className="px-4 py-3 text-left font-medium text-gray-700">Required</th>
                                <th className="px-4 py-3 text-left font-medium text-gray-700">Loaded</th>
                                <th className="px-4 py-3 text-left font-medium text-gray-700">Weight</th>
                                <th className="px-4 py-3 text-left font-medium text-gray-700">Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {products.map((product, idx) => {
                                const quantityDifference = product.originalQuantity - product.cumulativeLoaded

                                return (
                                  <tr key={product.id} className={idx < products.length - 1 ? "border-b" : ""}>
                                    <td className="px-4 py-3">
                                      <div className="font-medium text-gray-900">{product.product.name}</div>
                                      <div className="text-sm text-gray-500">
                                        {product.product.unit_weight} T per {product.product.unit}
                                      </div>
                                    </td>
                                    <td className="px-4 py-3">
                                      <div className="text-gray-600 bg-gray-50 px-3 py-2 rounded text-center">
                                        {product.originalQuantity} {product.product.unit}
                                      </div>
                                      <div className="text-xs text-gray-500 text-center mt-1">
                                        {(product.originalQuantity * product.product.unit_weight).toFixed(1)} T
                                      </div>
                                    </td>
                                    <td className="px-4 py-3">
                                      <div className="text-green-700 bg-green-50 px-3 py-2 rounded text-center font-medium">
                                        {product.cumulativeLoaded} {product.product.unit}
                                      </div>
                                      <div className="text-xs text-green-600 text-center mt-1">
                                        {(product.cumulativeLoaded * product.product.unit_weight).toFixed(1)} T
                                      </div>
                                    </td>
                                    <td className="px-4 py-3">
                                      <div className="text-sm font-medium text-gray-900">
                                        {(product.cumulativeLoaded * product.product.unit_weight).toFixed(1)} T
                                      </div>
                                    </td>
                                    <td className="px-4 py-3">
                                      <Badge
                                        className={`${
                                          quantityDifference > 0
                                            ? "bg-orange-100 text-orange-700"
                                            : quantityDifference < 0
                                              ? "bg-red-100 text-red-700"
                                              : "bg-green-100 text-green-700"
                                        }`}
                                      >
                                        {quantityDifference > 0
                                          ? `Short: ${quantityDifference}`
                                          : quantityDifference < 0
                                            ? `Excess: ${Math.abs(quantityDifference)}`
                                            : "On Target"}
                                      </Badge>
                                    </td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </div>

                {/* Desktop Sidebar */}
                <div className="space-y-6">
                  {/* Snapshots History */}
                  {showSnapshots && snapshots.length > 0 && (
                    <Card className="border-0 shadow-sm">
                      <CardHeader className="pb-3">
                        <CardTitle className="text-lg flex items-center gap-2">
                          <History className="h-5 w-5" />
                          Snapshot History
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="pt-0">
                        <ScrollArea className="h-80">
                          <div className="space-y-4">
                            {snapshots.map((snapshot, idx) => (
                              <div key={snapshot.id} className="border rounded-lg p-4 bg-gray-50">
                                <div className="flex items-center justify-between mb-3">
                                  <div className="font-medium text-gray-900">Snapshot #{snapshots.length - idx}</div>
                                  <div className="text-xs text-gray-500">
                                    {new Date(snapshot.snapshot_time).toLocaleString()}
                                  </div>
                                </div>

                                {snapshot.shift && (
                                  <div className="text-sm text-blue-600 mb-3">Shift: {snapshot.shift.name}</div>
                                )}

                                <div className="space-y-2">
                                  {snapshot.products.map((product) => (
                                    <div key={product.product_id} className="flex justify-between text-sm">
                                      <span className="text-gray-700">{product.product.name}</span>
                                      <div className="text-right">
                                        <span className="font-medium">
                                          {product.quantity} {product.product.unit}
                                        </span>
                                        <div className="text-xs text-gray-500">
                                          {(product.quantity * product.product.unit_weight).toFixed(1)} T
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>

                                <div className="text-sm text-gray-600 mt-3 pt-3 border-t">
                                  Total:{" "}
                                  {snapshot.products
                                    .reduce((sum, p) => sum + p.quantity * p.product.unit_weight, 0)
                                    .toFixed(1)}{" "}
                                  T
                                </div>
                              </div>
                            ))}
                          </div>
                        </ScrollArea>
                      </CardContent>
                    </Card>
                  )}

                  {/* Action Buttons */}
                  <div className="space-y-3">
                    <Link href="/dashboard" className="w-full block">
                      <Button className="w-full bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700">
                        <ArrowLeft className="h-4 w-4 mr-2" />
                        Back to Dashboard
                      </Button>
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Bottom Navigation - Only for Warehouse Incharge */}
      {(isWareHouseIncharge || isViewer) && (
        <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-lg border-t border-gray-200/50 px-1 py-2 shadow-2xl z-50">
          <div className="flex justify-around items-center max-w-full mx-auto gap-1">
            <button
              onClick={() => {
                const currentDate = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
                router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=do`)
              }}
              className="flex flex-col items-center py-2 px-1 rounded-2xl transition-all duration-300 min-w-[60px] max-w-[70px] relative bg-gradient-to-t from-blue-500 to-blue-600 text-white shadow-lg scale-105"
            >
              <Package className="h-4 w-4 mb-1" />
              <span className="text-[9px] font-medium leading-tight">DO</span>
            </button>

            <button
              onClick={() => {
                const currentDate = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
                router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=supervisor`)
              }}
              className="flex flex-col items-center py-2 px-1 rounded-2xl transition-all duration-300 min-w-[60px] max-w-[70px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
            >
              <UserPlus className="h-4 w-4 mb-1" />
              <span className="text-[9px] font-medium leading-tight text-center">Supervisor</span>
            </button>

            <button
              onClick={() => {
                const currentDate = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
                router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=bay`)
              }}
              className="flex flex-col items-center py-2 px-1 rounded-2xl transition-all duration-300 min-w-[60px] max-w-[70px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
            >
              <MapPin className="h-4 w-4 mb-1" />
              <span className="text-[9px] font-medium leading-tight">Bay</span>
            </button>

            <button
              onClick={() => {
                const currentDate = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
                router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=loader`)
              }}
              className="flex flex-col items-center py-2 px-1 rounded-2xl transition-all duration-300 min-w-[60px] max-w-[70px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
            >
              <UserX className="h-4 w-4 mb-1" />
              <span className="text-[9px] font-medium leading-tight">Loader</span>
            </button>

            <button
              onClick={() => {
                const currentDate = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
                router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=stats`)
              }}
              className="flex flex-col items-center py-2 px-1 rounded-2xl transition-all duration-300 min-w-[60px] max-w-[70px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
            >
              <FileText className="h-4 w-4 mb-1" />
              <span className="text-[9px] font-medium leading-tight">Stats</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default function LoadingProgressPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <LoadingProgressPageContent />
    </Suspense>
  )
}

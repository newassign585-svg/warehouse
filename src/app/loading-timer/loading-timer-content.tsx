"use client"

import { useEffect, useState, useCallback } from "react"
import { useSearchParams } from "next/navigation"
import { Plus, Users, X, Camera, History, ChevronDown, Package, Clock, PlayCircle, CheckCircle } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { supabase } from "@/lib/supabaseClient"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import Sidebar from "@/components/sidebar"
import SubmissionReportModal from "@/components/submission-report-modal"
import { dataSyncEmitter, DATA_REFRESH_EVENTS } from "@/utils/loading-data-fetcher"

// Database interfaces
interface LoadingSnapshot {
  id: number
  loading_task_id: number
  product_id: number
  quantity: number
  snapshot_time: string
  shift_id: number | null
  snapshot_date: string | null
}

interface TaskData {
  id: number
  loading_date: string
  planned_start_time: string
  planned_end_time: string
  do_master: {
    id: number
    do_number: string
    vehicle_no: string | null
  }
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
  currentInput: number
  cumulativeLoaded: number
  selectedShift: string | null
  selectedDate: string | null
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

// interface LoaderContribution {
//   loader_id: number
//   quantity_loaded: number
//   product: ProductDetail | null
// }

export default function LoadingTimerContent() {
  const [taskData, setTaskData] = useState<TaskData | null>(null)
  const [products, setProducts] = useState<ProductState[]>([])
  const [remainingTime, setRemainingTime] = useState("00:00:00")
  const [isOvertime, setIsOvertime] = useState(false)
  const [loading, setLoading] = useState(true)
  const params = useSearchParams()
  const taskId = params.get("id")

  // Team members state
  const [assignedLoaders, setAssignedLoaders] = useState<AssignedLoader[]>([])
  const [availableLoaders, setAvailableLoaders] = useState<Loader[]>([])
  const [showLoaderSelector, setShowLoaderSelector] = useState(false)
  const [loadersLoading, setLoadersLoading] = useState(false)

  // Shift and snapshot states
  const [shifts, setShifts] = useState<Shift[]>([])
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [showSnapshots, setShowSnapshots] = useState(false)
  const [remark, setRemark] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [showSubmissionModal, setShowSubmissionModal] = useState(false)

  // Individual product snapshot states
  const [productSnapshotStates, setProductSnapshotStates] = useState<Record<string, {
    showConfirm: boolean
    isTaking: boolean
  }>>({})

  // Mobile UI state
  const [expandedProduct, setExpandedProduct] = useState<string | null>(null)
  const router = useRouter()

  // Helper function to normalize Supabase relations
  const normalizeRelation = <T,>(data: T | T[] | null): T | null => {
    if (Array.isArray(data)) {
      return data.length > 0 ? data[0] : null
    }
    return data
  }

  // Fetch shifts
  const fetchShifts = useCallback(async () => {
    const { data, error } = await supabase.from("shifts").select("*").order("start_time")
    if (error) {
      console.error("Error fetching shifts:", error)
    } else {
      setShifts(data || [])
    }
  }, [])

  // Fetch cumulative loaded amounts from database
  const fetchCumulativeLoaded = useCallback(async () => {
    if (!taskId) return {}

    const { data, error } = await supabase
      .from("loading_snapshots")
      .select("product_id, quantity")
      .eq("loading_task_id", taskId)

    if (error) {
      console.error("Error fetching cumulative loaded:", error)
      return {}
    }

    const productCumulatives: Record<number, number> = {}
    data?.forEach((snapshot) => {
      const current = productCumulatives[snapshot.product_id] || 0
      productCumulatives[snapshot.product_id] = current + snapshot.quantity
    })
    return productCumulatives
  }, [taskId])

  // Fetch snapshots and calculate cumulative loaded amounts
  const fetchSnapshots = useCallback(async () => {
    if (!taskId) return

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
          products: []
        }
      }

      groupedSnapshots[key].products.push({
        product_id: item.product_id,
        quantity: item.quantity,
        snapshot_date: item.snapshot_date,
        product: normalizedProduct
      })
    })

    setSnapshots(Object.values(groupedSnapshots))
    const productCumulatives = await fetchCumulativeLoaded()

    setProducts(prevProducts =>
      prevProducts.map(product => ({
        ...product,
        cumulativeLoaded: productCumulatives[product.product_id] || 0
      }))
    )
  }, [taskId, fetchCumulativeLoaded])

  // Fetch loading details
  const fetchLoadingDetails = useCallback(async () => {
    if (!taskId) return
    setLoading(true)

    const { data: task, error } = await supabase
      .from("loading_tasks")
      .select(`
        id,
        loading_date,
        planned_start_time,
        planned_end_time,
        do_master:do_id (id, do_number, vehicle_no)
      `)
      .eq("id", taskId)
      .single()

    if (error) {
      console.error("Task fetch error", error)
      setLoading(false)
      return
    }

    const doMaster = normalizeRelation(task.do_master)
    if (!doMaster) {
      console.error("DO Master not found")
      setLoading(false)
      return
    }

    setTaskData({
      ...task,
      do_master: doMaster
    } as TaskData)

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
      setLoading(false)
      return
    }

    const productCumulatives = await fetchCumulativeLoaded()
    const initialProducts: ProductState[] = []

    productRows?.forEach((row) => {
      const normalizedProduct = normalizeRelation(row.product)
      if (!normalizedProduct) return

      initialProducts.push({
        id: String(row.product_id),
        product_id: row.product_id,
        originalQuantity: row.quantity,
        currentInput: 0,
        cumulativeLoaded: productCumulatives[row.product_id] || 0,
        selectedShift: null,
        selectedDate: null,
        product: normalizedProduct
      })
    })

    setProducts(initialProducts)
    setLoading(false)
  }, [taskId, fetchCumulativeLoaded])

  // Fetch assigned loaders and their contributions
  const fetchAssignedLoaders = useCallback(async () => {
    if (!taskId) return

    const { data: assignmentsData, error: assignmentsError } = await supabase
      .from("loading_task_assignments")
      .select(`
        id,
        loader_id,
        assigned_at,
        unassigned_at,
        status,
        loader:loaders (id, name, is_active, status, current_task_id)
      `)
      .eq("loading_task_id", taskId)

    if (assignmentsError) {
      console.error("Error fetching assigned loaders:", assignmentsError)
      return
    }

    const { data: contributionsData, error: contributionsError } = await supabase
      .from("loader_contributions")
      .select(`
        loader_id,
        quantity_loaded,
        product:product_id (unit_weight)
      `)
      .eq("loading_task_id", taskId)

    if (contributionsError) {
      console.error("Error fetching loader contributions:", contributionsError)
      return
    }

    const loaderTonnageMap: Record<number, number> = {}

    contributionsData?.forEach((contribution) => {
      const normalizedProduct = normalizeRelation(contribution.product)
      if (!normalizedProduct || !normalizedProduct.unit_weight) return

      const current = loaderTonnageMap[contribution.loader_id] || 0
      loaderTonnageMap[contribution.loader_id] =
        current + contribution.quantity_loaded * normalizedProduct.unit_weight
    })

    const loaders = assignmentsData.map(row => {
      const normalizedLoader = normalizeRelation(row.loader)
      return {
        ...row,
        loader: normalizedLoader as Loader,
        totalTonnageLoaded: loaderTonnageMap[row.loader_id] || 0
      }
    })

    // Sort loaders: active first, then by assigned_at
    loaders.sort((a, b) => {
      if (a.status === "active" && b.status !== "active") return -1
      if (a.status !== "active" && b.status === "active") return 1
      return new Date(a.assigned_at).getTime() - new Date(b.assigned_at).getTime()
    })

    setAssignedLoaders(loaders as AssignedLoader[])
  }, [taskId])

  useEffect(() => {
    fetchLoadingDetails()
    fetchShifts()
    fetchSnapshots()
    fetchAssignedLoaders()
  }, [fetchLoadingDetails, fetchShifts, fetchSnapshots, fetchAssignedLoaders])

  // Fetch available loaders when selector is opened
  const fetchAvailableLoaders = async () => {
    setLoadersLoading(true)

    try {
      // Only fetch loaders that are active, available, and not assigned to any task
      const { data: allLoaders, error } = await supabase
        .from("loaders")
        .select("*")
        .eq("is_active", true)
        .eq("status", "available")
        .is("current_task_id", null) // Not assigned to any current task
        .order("name")

      if (error) {
        console.error("Error fetching available loaders:", error)
        toast.error("Failed to load available team members")
        setLoadersLoading(false)
        return
      }

      // Additional filter to exclude loaders already assigned to this task
      const assignedActiveLoaderIds = assignedLoaders
        .filter(al => al.status === "active")
        .map(al => al.loader_id)

      const available = (allLoaders || []).filter(
        loader => !assignedActiveLoaderIds.includes(loader.id)
      )

      console.log(`Available loaders for task: ${available.length}`)
      setAvailableLoaders(available)
    } catch (error) {
      console.error("Error in fetchAvailableLoaders:", error)
      toast.error("Failed to load available team members")
    } finally {
      setLoadersLoading(false)
    }
  }

  // Handle opening loader selector
  const handleOpenLoaderSelector = () => {
    setShowLoaderSelector(true)
    fetchAvailableLoaders()
  }

  // Add loader to task
  const addLoaderToTask = async (loader: Loader) => {
    try {
      // Start transaction-like operations
      const { error: assignmentError } = await supabase
        .from("loading_task_assignments")
        .insert({
          loading_task_id: Number(taskId),
          loader_id: loader.id,
          status: "active",
        })

      if (assignmentError) {
        console.error("Error adding loader assignment:", assignmentError)
        toast.error("Failed to add team member")
        return
      }

      // Update loader status to busy
      const { error: statusError } = await supabase
        .from("loaders")
        .update({
          status: "busy",
          current_task_id: Number(taskId),
        })
        .eq("id", loader.id)

      if (statusError) {
        console.error("Error updating loader status:", statusError)
      }

      // Log the activity
      const { error: logError } = await supabase
        .from("loader_activity_logs")
        .insert({
          loader_id: loader.id,
          loading_task_id: Number(taskId),
          activity_type: "assigned",
          notes: `Assigned to loading task ${taskId}`,
        })

      if (logError) {
        console.error("Error logging activity:", logError)
      }

      toast.success(`${loader.name} added to the team`)
      setShowLoaderSelector(false)
      fetchAssignedLoaders()

      // Emit loader assignment event for real-time updates
      dataSyncEmitter.emit(DATA_REFRESH_EVENTS.LOADING_PROGRESS_UPDATED, {
        action: 'loader_assigned',
        loaderId: loader.id,
        taskId: Number(taskId)
      })
    } catch (error) {
      console.error("Unexpected error adding loader:", error)
      toast.error("Failed to add team member")
    }
  }

  // Remove loader from task
  const removeLoaderFromTask = async (loaderId: number) => {
    try {
      // Update assignment status to removed
      const { error: assignmentError } = await supabase
        .from("loading_task_assignments")
        .update({
          status: "removed",
          unassigned_at: new Date().toISOString(),
          notes: "Manually removed from task",
        })
        .eq("loading_task_id", Number(taskId))
        .eq("loader_id", loaderId)
        .eq("status", "active")

      if (assignmentError) {
        console.error("Error removing loader assignment:", assignmentError)
        toast.error("Failed to remove team member")
        return
      }

      // Update loader status to available
      const { error: statusError } = await supabase
        .from("loaders")
        .update({
          status: "available",
          current_task_id: null,
        })
        .eq("id", loaderId)

      if (statusError) {
        console.error("Error updating loader status:", statusError)
      }

      // Log the activity
      const { error: logError } = await supabase
        .from("loader_activity_logs")
        .insert({
          loader_id: loaderId,
          loading_task_id: Number(taskId),
          activity_type: "unassigned",
          notes: `Removed from loading task ${taskId}`,
        })

      if (logError) {
        console.error("Error logging activity:", logError)
      }

      const removedLoader = assignedLoaders.find(al => al.loader_id === loaderId)
      if (removedLoader) {
        toast.success(`${removedLoader.loader.name} removed from the team`)
      }
      fetchAssignedLoaders()

      // Emit loader removal event for real-time updates
      dataSyncEmitter.emit(DATA_REFRESH_EVENTS.LOADING_PROGRESS_UPDATED, {
        action: 'loader_removed',
        loaderId: loaderId,
        taskId: Number(taskId)
      })
    } catch (error) {
      console.error("Unexpected error removing loader:", error)
      toast.error("Failed to remove team member")
    }
  }

  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map(n => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2)
  }

  // Countdown timer effect — counts down to planned_end_time; shows overtime when past
  useEffect(() => {
    if (!taskData?.planned_end_time) return

    const tick = () => {
      const endTime = new Date(taskData.planned_end_time).getTime()
      const now = Date.now()
      const diffMs = endTime - now
      const absDiff = Math.abs(diffMs)

      const hours = Math.floor(absDiff / (1000 * 60 * 60))
      const minutes = Math.floor((absDiff % (1000 * 60 * 60)) / (1000 * 60))
      const seconds = Math.floor((absDiff % (1000 * 60)) / 1000)

      const formatted = `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`

      if (diffMs <= 0) {
        setIsOvertime(true)
        setRemainingTime(`+${formatted}`)
      } else {
        setIsOvertime(false)
        setRemainingTime(formatted)
      }
    }

    tick() // run immediately to avoid 1-second blank
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [taskData?.planned_end_time])

  // Handle current input change
  const handleCurrentInputChange = (productId: string, newInput: number) => {
    setProducts(prevProducts =>
      prevProducts.map(product =>
        product.id === productId ? { ...product, currentInput: Math.max(0, newInput) } : product
      )
    )
  }

  // Handle shift change for individual product
  const handleProductShiftChange = (productId: string, shiftId: string) => {
    setProducts(prevProducts =>
      prevProducts.map(product =>
        product.id === productId ? { ...product, selectedShift: shiftId } : product
      )
    )
  }

  // Handle date change for individual product
  const handleProductDateChange = (productId: string, date: string) => {
    setProducts(prevProducts =>
      prevProducts.map(product =>
        product.id === productId ? { ...product, selectedDate: date } : product
      )
    )
  }

  // Calculate total tonnage (cumulative + current inputs)
  const totalTonnage = products.reduce((total, product) => {
    return total + (product.cumulativeLoaded + product.currentInput) * product.product.unit_weight / 1000
  }, 0)

  // Check if individual product can take snapshot
  const canTakeProductSnapshot = (product: ProductState) => {
    return product.currentInput > 0 &&
      !!product.selectedShift &&
      !!product.selectedDate &&
      assignedLoaders.length > 0
  }

  // Handle taking snapshot for individual product
  const handleTakeProductSnapshot = async (productId: string) => {
    const product = products.find(p => p.id === productId)
    if (!product || !taskData?.id) {
      toast.error("Product or task data not available")
      return
    }

    if (!canTakeProductSnapshot(product)) {
      toast.error("Please enter quantity, select shift and date, and ensure team members are assigned")
      return
    }

    const activeLoaders = assignedLoaders.filter(al => al.status === "active")
    if (activeLoaders.length === 0) {
      toast.error("No active team members assigned to this task")
      return
    }

    setProductSnapshotStates(prev => ({
      ...prev,
      [productId]: { ...prev[productId], isTaking: true },
    }))

    try {
      // Create snapshot record
      const snapshotData: Omit<LoadingSnapshot, "id"> = {
        loading_task_id: taskData.id,
        product_id: product.product_id,
        quantity: product.currentInput,
        snapshot_time: new Date().toISOString(),
        shift_id: Number(product.selectedShift),
        snapshot_date: product.selectedDate,
      }

      const { error: snapshotError } = await supabase
        .from("loading_snapshots")
        .insert([snapshotData])

      if (snapshotError) {
        console.error("Snapshot error:", snapshotError)
        toast.error("Snapshot Failed", {
          description: snapshotError.message || "Failed to take snapshot",
        })
        return
      }

      // Calculate individual loader contributions
      const contributionPerLoader = Math.floor(product.currentInput / activeLoaders.length)
      const remainder = product.currentInput % activeLoaders.length

      // Create loader contributions
      const loaderContributions = activeLoaders.map((assignment, index) => ({
        loading_task_id: taskData.id,
        loader_id: assignment.loader_id,
        product_id: product.product_id,
        quantity_loaded: contributionPerLoader + (index < remainder ? 1 : 0),
        shift_id: Number(product.selectedShift),
        notes: `Snapshot contribution - equally divided among ${activeLoaders.length} active loaders`,
      }))

      const { error: contributionsError } = await supabase
        .from("loader_contributions")
        .insert(loaderContributions)

      if (contributionsError) {
        console.error("Contributions error:", contributionsError)
        toast.error("Failed to record loader contributions")
        return
      }

      // Log screenshot activity for all active assigned loaders
      const activityLogs = activeLoaders.map(assignment => ({
        loader_id: assignment.loader_id,
        loading_task_id: taskData.id,
        activity_type: "screenshot_taken",
        notes: `Snapshot taken for ${product.product.name} - ${contributionPerLoader + (activeLoaders.indexOf(assignment) < remainder ? 1 : 0)} ${product.product.unit} contributed`,
      }))

      const { error: activityError } = await supabase
        .from("loader_activity_logs")
        .insert(activityLogs)

      if (activityError) {
        console.error("Activity log error:", activityError)
      }

      toast.success("Snapshot Taken Successfully!", {
        description: `Captured ${product.currentInput} ${product.product.unit} of ${product.product.name}. Contributions recorded for ${activeLoaders.length} team members.`,
      })

      // Update product state
      const newCumulativeLoaded = product.cumulativeLoaded + product.currentInput
      setProducts(prevProducts =>
        prevProducts.map(p =>
          p.id === productId
            ? {
              ...p,
              cumulativeLoaded: newCumulativeLoaded,
              currentInput: 0,
              selectedShift: null,
              selectedDate: null,
            }
            : p
        )
      )

      // Refresh data
      fetchSnapshots()
      fetchAssignedLoaders()

      // Close confirmation dialog
      setProductSnapshotStates(prev => ({
        ...prev,
        [productId]: { showConfirm: false, isTaking: false },
      }))
    } catch (error) {
      console.error("Unexpected snapshot error:", error)
      toast.error("Unexpected Error", {
        description: "An unexpected error occurred while taking snapshot",
      })
    } finally {
      setProductSnapshotStates(prev => ({
        ...prev,
        [productId]: { ...prev[productId], isTaking: false },
      }))
    }
  }

  // Handle submission
  const handleOpenSubmissionModal = () => {
    setShowSubmissionModal(true)
  }

  // Confirm submission
  const handleConfirmSubmission = async () => {
    if (!taskData?.id) {
      toast.error("No task data available")
      return
    }

    setIsSubmitting(true)

    try {
      // Create submission record
      const { data: submission, error: submissionError } = await supabase
        .from("loading_task_submissions")
        .insert([{
          loading_task_id: taskData.id,
          submit_time: new Date().toISOString(),
          remark: remark || null,
        }])
        .select()
        .single()

      if (submissionError) {
        console.error("Submission error:", submissionError)
        toast.error("Submission Failed", {
          description: submissionError.message || "Failed to submit loading task",
        })
        setIsSubmitting(false)
        return
      }

      // Create product submissions
      const productSubmissions = products.map(product => ({
        loading_task_submission_id: submission.id,
        product_id: product.product_id,
        quantity: product.cumulativeLoaded + product.currentInput,
      }))

      const { error: productsError } = await supabase
        .from("loading_task_submission_products")
        .insert(productSubmissions)

      if (productsError) {
        console.error("Products submission error:", productsError)
        toast.error("Products Submission Failed", {
          description: productsError.message || "Failed to submit product quantities",
        })
        setIsSubmitting(false)
        return
      }

      // Update task status
      const { error: updateError } = await supabase
        .from("loading_tasks")
        .update({ is_active: false })
        .eq("id", taskData.id)

      if (updateError) {
        console.error("Failed to update task status:", updateError)
        toast.error("Task Status Update Failed", {
          description: updateError.message || "Failed to deactivate the loading task",
        })
        setIsSubmitting(false)
        return
      }

      // Release all active assigned loaders
      const activeLoaderIds = assignedLoaders
        .filter(al => al.status === "active")
        .map(al => al.loader_id)

      if (activeLoaderIds.length > 0) {
        const { error: releaseError } = await supabase
          .from("loaders")
          .update({
            status: "available",
            current_task_id: null
          })
          .in("id", activeLoaderIds)

        if (releaseError) {
          console.error("Failed to release loaders:", releaseError)
        }

        // Update assignments to completed
        const { error: assignmentUpdateError } = await supabase
          .from("loading_task_assignments")
          .update({
            status: "completed",
            unassigned_at: new Date().toISOString(),
            notes: "Task completed and submitted",
          })
          .eq("loading_task_id", taskData.id)
          .eq("status", "active")

        if (assignmentUpdateError) {
          console.error("Failed to update assignments:", assignmentUpdateError)
        }

        // Log completion activity
        const completionLogs = activeLoaderIds.map(loaderId => ({
          loader_id: loaderId,
          loading_task_id: taskData.id,
          activity_type: "task_completed",
          notes: `Loading task ${taskData.id} completed and submitted`,
        }))

        const { error: completionLogError } = await supabase
          .from("loader_activity_logs")
          .insert(completionLogs)

        if (completionLogError) {
          console.error("Completion log error:", completionLogError)
        }

        // Emit task completion event for real-time updates
        dataSyncEmitter.emit(DATA_REFRESH_EVENTS.LOADING_PROGRESS_UPDATED, {
          action: 'task_completed',
          taskId: taskData.id,
          loadersReleased: activeLoaderIds.length
        })
      }

      toast.success("Loading Task Submitted Successfully!", {
        description: `Submitted ${products.length} products with total tonnage: ${totalTonnage.toFixed(2)} T. All active team members released.`,
      })

      setTimeout(() => {
        router.push("/dashboard")
      }, 1500)
    } catch (error) {
      console.error("Unexpected submission error:", error)
      toast.error("Unexpected Error", {
        description: "An unexpected error occurred during submission",
      })
    } finally {
      setIsSubmitting(false)
      setShowSubmissionModal(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen bg-gradient-to-br from-gray-50 to-blue-50/30">
        <Sidebar />
        <div className="flex-1 md:ml-0 flex items-center justify-center">
          <div className="text-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
            <p className="text-gray-600">Loading task data...</p>
          </div>
        </div>
      </div>
    )
  }

  if (!taskData) {
    return (
      <div className="flex min-h-screen bg-gradient-to-br from-gray-50 to-blue-50/30">
        <Sidebar />
        <div className="flex-1 md:ml-0 flex items-center justify-center">
          <div className="text-center">
            <p className="text-gray-600">Task not found</p>
            <Link href="/dashboard" className="text-blue-600 hover:underline mt-2 inline-block">
              Return to Dashboard
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const { loading_date, do_master } = taskData

  return (
    <div className="flex min-h-screen bg-gradient-to-br from-gray-50 to-blue-50/30">
      <Sidebar />
      <div className="flex-1 md:ml-0">
        {/* MOBILE LAYOUT */}
        <div className="md:hidden">
          {/* Enhanced Sticky Header with Gradient */}
          <div className="sticky top-0 z-10 bg-gradient-to-r from-blue-600 via-purple-600 to-indigo-700 shadow-lg">
            <div className="pl-16 pr-3 py-3">
              <div className="flex items-center justify-between">
                <div className="min-w-0 flex-1">
                  <h1 className="text-sm font-bold text-white truncate">{do_master?.do_number}</h1>
                  <div className="text-xs text-blue-100 mt-0.5">Loading Task</div>
                </div>
<div className={`backdrop-blur-sm px-3 py-2 rounded-xl border ${isOvertime ? "bg-red-500/40 border-red-300/50" : "bg-white/20 border-white/30"}`}>
                  <div className="text-[9px] text-white/80 mb-0.5 font-medium">{isOvertime ? "Overtime" : "Time Remaining"}</div>
                  <div className={`text-xs font-mono font-bold ${isOvertime ? "text-red-100" : "text-white"}`}>{remainingTime}</div>
                </div>
              </div>
            </div>
          </div>
          {/* Enhanced Sub-header with Glass Effect */}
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
              <div className="bg-gradient-to-r from-yellow-400 to-orange-500 text-white text-xs px-3 py-1.5 rounded-full font-medium shadow-lg">
                🚛 In Progress
              </div>
            </div>
          </div>
          {/* Team Members - Always Visible at Top */}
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
              <Button
                variant="ghost"
                size="sm"
                onClick={handleOpenLoaderSelector}
                className="h-8 text-xs bg-white/50 backdrop-blur-sm border border-white/50 hover:bg-white/70"
              >
                <Plus className="h-3 w-3 mr-1" />
                Add
              </Button>
            </div>
            {assignedLoaders.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {assignedLoaders.map((assignment) => (
                  <div
                    key={assignment.loader_id}
                    className={`flex items-center gap-2 rounded-xl px-3 py-2 border shadow-sm ${assignment.status === "removed"
                      ? "bg-gray-50 border-gray-200 opacity-70"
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
                      {assignment.status === "removed" ? (
                        <>
                          <span className="text-xs text-gray-500">
                            {new Date(assignment.assigned_at).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                          <span className="text-xs text-gray-500">
                            {new Date(assignment.unassigned_at || "").toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </>
                      ) : (
                        <span className="text-xs text-gray-500">
                          {new Date(assignment.assigned_at).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      )}
                    </div>
                    {assignment.status === "removed" ? (
                      <span className="text-xs text-red-600 bg-red-100 px-2 py-1 rounded-full">Inactive</span>
                    ) : (
                      <button
                        onClick={() => removeLoaderFromTask(assignment.loader_id)}
                        className="hover:bg-red-100 rounded-full p-1 transition-colors duration-200"
                      >
                        <X className="h-3 w-3 text-red-500" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-2">
                <p className="text-sm text-gray-500">No team members assigned</p>
                <p className="text-xs text-orange-600 mt-1">⚠️ Assign team members to take snapshots</p>
              </div>
            )}
          </div>
          {/* Main Content with Enhanced Styling */}
          <div className="p-4 space-y-4 pb-44 bg-gradient-to-br from-gray-50 via-blue-50/30 to-purple-50/20 min-h-screen">
            {/* Optimized Quick Stats for Mobile */}
            <div className="bg-white/70 backdrop-blur-xl rounded-2xl p-4 shadow-xl border border-white/50">
              <div className="space-y-2">
                <div className="flex justify-between items-center text-sm">
                  <span className="text-gray-600">Loaded / Required:</span>
                  <span className="font-bold text-gray-900">
                    <span className="text-green-700">{totalTonnage.toFixed(2)} T</span> /{" "}
                    <span className="text-blue-700">
                      {products.reduce((sum, p) => sum + p.originalQuantity * p.product.unit_weight / 1000, 0).toFixed(2)} T
                    </span>
                  </span>
                </div>
                {Math.abs(
                  totalTonnage - products.reduce((sum, p) => sum + p.originalQuantity * p.product.unit_weight / 1000, 0),
                ) > 0.1 && (
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-gray-600">Variance:</span>
                      <span
                        className={`font-bold ${totalTonnage > products.reduce((sum, p) => sum + p.originalQuantity * p.product.unit_weight / 1000, 0)
                          ? "text-orange-700"
                          : "text-red-700"
                          }`}
                      >
                        {totalTonnage > products.reduce((sum, p) => sum + p.originalQuantity * p.product.unit_weight / 1000, 0)
                          ? "+"
                          : ""}
                        {(
                          totalTonnage - products.reduce((sum, p) => sum + p.originalQuantity * p.product.unit_weight / 1000, 0)
                        ).toFixed(2)}{" "}
                        T
                      </span>
                    </div>
                  )}
              </div>
            </div>
            {/* Enhanced Products List */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 bg-gradient-to-r from-green-500 to-teal-600 rounded-xl flex items-center justify-center">
                    <span className="text-white text-sm font-bold">📦</span>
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
                const currentTotalQuantity = product.cumulativeLoaded + product.currentInput
                const quantityDifference = product.originalQuantity - currentTotalQuantity
                let quantityStatusText = ""
                let quantityStatusValue = ""
                let quantityStatusClass = ""
                if (quantityDifference > 0) {
                  quantityStatusText = "Remaining"
                  quantityStatusValue = `${quantityDifference} ${product.product.unit}`
                  quantityStatusClass = "text-orange-700 bg-orange-50 border-orange-100"
                } else if (quantityDifference < 0) {
                  quantityStatusText = "Excess"
                  quantityStatusValue = `${Math.abs(quantityDifference)} ${product.product.unit}`
                  quantityStatusClass = "text-red-700 bg-red-50 border-red-100"
                } else {
                  quantityStatusText = "On Target"
                  quantityStatusValue = `0 ${product.product.unit}`
                  quantityStatusClass = "text-green-700 bg-green-50 border-green-100"
                }
                return (
                  <div
                    key={product.id}
                    className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-xl border border-white/50 overflow-hidden"
                  >
                    <button
                      className="w-full p-4 text-left hover:bg-white/50 transition-all duration-200"
                      onClick={() => setExpandedProduct(expandedProduct === product.id ? null : product.id)}
                    >
                      <div className="flex items-center justify-between">
                        <div className="min-w-0 flex-1">
                          <h4 className="text-sm font-bold text-gray-900 truncate mb-2">{product.product.name}</h4>
                          <div className="grid grid-cols-2 gap-2">
                            <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl p-2 border border-blue-100">
                              <div className="text-xs text-blue-600 font-medium mb-1">📋 Required</div>
                              <div className="font-bold text-blue-800 text-sm">
                                {product.originalQuantity} {product.product.unit}
                              </div>
                              <div className="text-xs text-blue-600">
                                {(product.originalQuantity * product.product.unit_weight / 1000).toFixed(1)} T
                              </div>
                            </div>
                            <div className="bg-gradient-to-r from-purple-50 to-indigo-50 rounded-xl p-2 border border-purple-100">
                              <div className="text-xs text-purple-600 font-medium mb-1">✅ Loaded</div>
                              <div className="font-bold text-purple-800 text-sm">
                                {product.cumulativeLoaded} {product.product.unit}
                              </div>
                              <div className="text-xs text-purple-600">
                                {(product.cumulativeLoaded * product.product.unit_weight / 1000).toFixed(1)} T
                              </div>
                            </div>
                          </div>
                          {/* New: Quantity Status */}
                          <div className={`mt-3 rounded-xl p-2 border ${quantityStatusClass}`}>
                            <div className="text-xs text-gray-600 font-medium mb-1">Quantity Status</div>
                            <div className="font-bold text-sm">
                              {quantityStatusText}: {quantityStatusValue}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 ml-3">
                          <div
                            className={`px-2 py-1 rounded-xl text-xs font-bold shadow-sm ${currentTotalQuantity === product.originalQuantity
                              ? "bg-gradient-to-r from-green-400 to-emerald-500 text-white"
                              : currentTotalQuantity > product.originalQuantity
                                ? "bg-gradient-to-r from-orange-400 to-amber-500 text-white"
                                : "bg-gradient-to-r from-blue-400 to-indigo-500 text-white"
                              }`}
                          >
                            {currentTotalQuantity === product.originalQuantity
                              ? "✓ Complete"
                              : currentTotalQuantity > product.originalQuantity
                                ? "↗ Over"
                                : "⏳ Loading"}
                          </div>
                          <ChevronDown
                            className={`h-5 w-5 text-gray-400 transition-transform duration-200 ${expandedProduct === product.id ? "rotate-180" : ""}`}
                          />
                        </div>
                      </div>
                    </button>
                    {expandedProduct === product.id && (
                      <div className="px-4 pb-4 space-y-4 border-t border-gray-200/50 bg-white/30">
                        {/* Enhanced Current Input */}
                        <div>
                          <Label className="text-xs text-gray-600 font-medium mb-2 block">New Loading Quantity</Label>
                          <div className="relative">
                            <Input
                              type="number"
                              inputMode="numeric"
                              value={product.currentInput === 0 ? "" : product.currentInput}
                              onChange={(e) =>
                                handleCurrentInputChange(product.id, Number.parseInt(e.target.value) || 0)
                              }
                              className="h-12 text-center font-bold text-lg rounded-xl border-2 border-green-300 bg-gradient-to-r from-green-50 to-emerald-50 text-green-800 transition-all duration-200"
                              min="0"
                              step="1"
                              placeholder="Enter quantity to load"
                            />
                            <div className="absolute -bottom-6 left-0 right-0 text-center">
                              <span className="text-xs text-gray-500 bg-white/80 px-2 py-1 rounded-full">
                                Unit Weight: {(product.product.unit_weight / 1000).toFixed(2)} T each
                              </span>
                            </div>
                          </div>
                        </div>
                        {/* Enhanced Shift and Date */}
                        <div className="grid grid-cols-2 gap-3 mt-8">
                          <div>
                            <Label className="text-xs text-gray-600 font-medium mb-2 block">Date</Label>
                            <Input
                              type="date"
                              value={product.selectedDate || ""}
                              onChange={(e) => handleProductDateChange(product.id, e.target.value)}
                              className="h-10 text-xs rounded-xl border-2 border-gray-200 bg-white/80"
                              max={new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}
                            />
                          </div>
                          <div>
                            <Label className="text-xs text-gray-600 font-medium mb-2 block">Shift</Label>
                            <Select
                              value={product.selectedShift || ""}
                              onValueChange={(value) => handleProductShiftChange(product.id, value)}
                            >
                              <SelectTrigger className="h-10 text-xs rounded-xl border-2 border-gray-200 bg-white/80">
                                <SelectValue placeholder="Select Shift" />
                              </SelectTrigger>
                              <SelectContent>
                                {shifts.map((shift) => (
                                  <SelectItem key={shift.id} value={shift.id.toString()}>
                                    {shift.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        {/* Individual Product Snapshot Button */}
                        <div className="mt-4">
                          <Dialog
                            open={productSnapshotStates[product.id]?.showConfirm || false}
                            onOpenChange={(open) =>
                              setProductSnapshotStates((prev) => ({
                                ...prev,
                                [product.id]: { ...prev[product.id], showConfirm: open },
                              }))
                            }
                          >
                            <DialogTrigger asChild>
                              <Button
                                className={`w-full h-10 rounded-xl font-bold text-sm transition-all duration-200 ${canTakeProductSnapshot(product)
                                  ? "bg-gradient-to-r from-amber-400 via-orange-500 to-yellow-500 hover:from-amber-500 hover:via-orange-600 hover:to-yellow-600 text-white shadow-lg hover:shadow-xl"
                                  : "bg-gray-200 text-gray-400 cursor-not-allowed"
                                  }`}
                                disabled={!canTakeProductSnapshot(product)}
                              >
                                <Camera className="h-4 w-4 mr-2" />📸 Take Snapshot ({product.currentInput}{" "}
                                {product.product.unit})
                              </Button>
                            </DialogTrigger>
                            <DialogContent className="w-[90vw] max-w-sm mx-auto rounded-2xl">
                              <DialogHeader>
                                <DialogTitle className="flex items-center gap-2">
                                  <Camera className="h-5 w-5 text-amber-600" />
                                  Confirm Snapshot
                                </DialogTitle>
                              </DialogHeader>
                              <div className="space-y-4">
                                <p className="text-sm text-gray-600">
                                  Taking snapshot for <strong>{product.product.name}</strong>
                                </p>
                                <div className="bg-gradient-to-r from-gray-50 to-blue-50 rounded-xl p-4">
                                  <div className="text-sm font-medium mb-2">
                                    Loaded: {product.currentInput} {product.product.unit} (
                                    {(product.currentInput * product.product.unit_weight / 1000).toFixed(1)} T)
                                  </div>
                                  {/* Add Old Quantity */}
                                  <div className="text-sm text-gray-600 mb-2">
                                    Old Quantity: {product.cumulativeLoaded} {product.product.unit}
                                  </div>
                                  {/* Add Updated Quantity */}
                                  <div className="text-sm font-medium text-gray-800 mb-2">
                                    New Quantity: {product.cumulativeLoaded + product.currentInput}{" "}
                                    {product.product.unit}
                                  </div>
                                  <div className="text-sm text-gray-600 mb-2">
                                    Shift: {shifts.find((s) => s.id.toString() === product.selectedShift)?.name}
                                  </div>
                                  <div className="text-sm text-gray-600 mb-2">Date: {product.selectedDate}</div>
                                  <div className="text-sm text-blue-600 font-medium">
                                    👥 {assignedLoaders.filter((al) => al.status === "active").length} team members will
                                    get equal contribution
                                  </div>
                                </div>
                                <div className="flex gap-2">
                                  <Button
                                    variant="outline"
                                    onClick={() =>
                                      setProductSnapshotStates((prev) => ({
                                        ...prev,
                                        [product.id]: { ...prev[product.id], showConfirm: false },
                                      }))
                                    }
                                    className="flex-1 rounded-xl"
                                  >
                                    Cancel
                                  </Button>
                                  <Button
                                    onClick={() => handleTakeProductSnapshot(product.id)}
                                    disabled={productSnapshotStates[product.id]?.isTaking || false}
                                    className="flex-1 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 rounded-xl"
                                  >
                                    {productSnapshotStates[product.id]?.isTaking ? "Taking..." : "Confirm"}
                                  </Button>
                                </div>
                              </div>
                            </DialogContent>
                          </Dialog>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            {/* Enhanced Snapshots History */}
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
                          {/* Enhanced Product Details */}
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
                                      {(product.quantity * product.product.unit_weight / 1000).toFixed(1)} T
                                    </div>
                                    <div className="text-xs text-gray-500">
                                      @{(product.product.unit_weight / 1000).toFixed(2)}T/{product.product.unit}
                                    </div>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                          {/* Enhanced Total Summary */}
                          <div className="mt-3 pt-3 border-t border-gray-200">
                            <div className="bg-gradient-to-r from-blue-100 to-purple-100 rounded-lg p-3">
                              <div className="flex justify-between items-center">
                                <span className="text-sm font-bold text-gray-700">📊 Total Snapshot:</span>
                                <div className="text-right">
                                  <div className="text-sm font-bold text-gray-900">
                                    {snapshot.products.reduce((sum, p) => sum + p.quantity, 0)}{" "}
                                    {snapshot.products[0]?.product.unit || "units"}
                                  </div>
                                  <div className="text-lg font-bold text-blue-600">
                                    {snapshot.products
                                      .reduce((sum, p) => sum + p.quantity * p.product.unit_weight / 1000, 0)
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
            {/* Enhanced Remarks */}
            <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-xl border border-white/50 p-4">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-8 h-8 bg-gradient-to-r from-yellow-500 to-orange-600 rounded-xl flex items-center justify-center">
                  <span className="text-white text-sm">📝</span>
                </div>
                <Label className="text-sm font-bold text-gray-800">Remarks</Label>
              </div>
              <Textarea
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder="Add any remarks or notes..."
                className="min-h-[80px] text-sm rounded-xl border-2 border-gray-200 bg-white/80 backdrop-blur-sm resize-none"
              />
            </div>
          </div>
          {/* Enhanced Fixed Bottom Actions + Supervisor Nav */}
          <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-xl border-t border-gray-200/50 shadow-2xl">
            {/* Submit button row */}
            <div className="px-4 pt-3 pb-1 flex gap-3">
              <Button
                variant="outline"
                onClick={handleOpenSubmissionModal}
                disabled={isSubmitting}
                className="flex-1 h-12 bg-white/80 backdrop-blur-sm border-2 border-gray-300 rounded-xl font-bold hover:bg-white hover:border-gray-400 transition-all duration-200"
              >
                {isSubmitting ? "Submitting..." : "📤 Submit Task"}
              </Button>
            </div>
            {/* Supervisor quick-nav tabs — same style as dashboard */}
            <div className="flex justify-around items-center px-1 pb-2 gap-1">
              <Link
                href="/dashboard?tab=all"
                className="flex flex-col items-center py-1.5 px-2 rounded-2xl transition-all duration-300 min-w-[60px] text-gray-500 hover:text-gray-700 hover:bg-gray-100"
              >
                <Package className="h-4 w-4 mb-1" />
                <span className="text-[9px] font-medium leading-tight">All</span>
              </Link>
              <Link
                href="/dashboard?tab=pending"
                className="flex flex-col items-center py-1.5 px-2 rounded-2xl transition-all duration-300 min-w-[60px] text-gray-500 hover:text-gray-700 hover:bg-gray-100"
              >
                <Clock className="h-4 w-4 mb-1" />
                <span className="text-[9px] font-medium leading-tight">Pending</span>
              </Link>
              <Link
                href="/dashboard?tab=active"
                className="flex flex-col items-center py-1.5 px-2 rounded-2xl transition-all duration-300 min-w-[60px] bg-gradient-to-t from-blue-500 to-blue-600 text-white shadow-lg scale-105"
              >
                <PlayCircle className="h-4 w-4 mb-1" />
                <span className="text-[9px] font-medium leading-tight">Active</span>
              </Link>
              <Link
                href="/dashboard?tab=completed"
                className="flex flex-col items-center py-1.5 px-2 rounded-2xl transition-all duration-300 min-w-[60px] text-gray-500 hover:text-gray-700 hover:bg-gray-100"
              >
                <CheckCircle className="h-4 w-4 mb-1" />
                <span className="text-[9px] font-medium leading-tight">Done</span>
              </Link>
            </div>
          </div>
          {/* Enhanced Loader Selector Modal */}
          {showLoaderSelector && (
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-end">
              <div className="bg-white/95 backdrop-blur-xl w-full rounded-t-3xl max-h-[70vh] flex flex-col border-t border-gray-200">
                <div className="p-4 border-b border-gray-200/50 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 bg-gradient-to-r from-purple-500 to-pink-600 rounded-xl flex items-center justify-center">
                      <Users className="h-4 w-4 text-white" />
                    </div>
                    <h3 className="font-bold text-gray-800">Add Team Member</h3>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowLoaderSelector(false)}
                    className="h-8 w-8 p-0 rounded-full hover:bg-gray-100"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
                <ScrollArea className="flex-1 p-4">
                  {loadersLoading ? (
                    <div className="flex items-center justify-center p-8">
                      <div className="animate-spin rounded-full h-8 w-8 border-4 border-blue-600 border-t-transparent"></div>
                      <span className="ml-3 text-sm text-gray-600 font-medium">Loading team members...</span>
                    </div>
                  ) : availableLoaders.length === 0 ? (
                    <div className="text-center p-8">
                      <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-3">
                        <Users className="h-8 w-8 text-gray-400" />
                      </div>
                      <p className="text-sm text-gray-500">No additional members available</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {availableLoaders.map((loader) => (
                        <button
                          key={loader.id}
                          onClick={() => addLoaderToTask(loader)}
                          className="w-full flex items-center gap-3 p-4 hover:bg-white/80 rounded-xl transition-all duration-200 border border-gray-200/50 bg-white/50"
                        >
                          <Avatar className="h-10 w-10 ring-2 ring-white shadow-sm">
                            <AvatarFallback className="bg-gradient-to-r from-blue-500 to-purple-600 text-white font-bold">
                              {getInitials(loader.name)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex-1 text-left">
                            <span className="font-medium text-gray-800">{loader.name}</span>
                            <div className="text-xs text-green-600 mt-1">✅ Available</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </ScrollArea>
              </div>
            </div>
          )}
        </div>
        {/* DESKTOP LAYOUT */}
        <div className="hidden md:block p-4 lg:p-6">
          <div className="bg-white border border-gray-200 rounded-2xl shadow-lg overflow-hidden">
            <div className="bg-gradient-to-r from-blue-600 to-indigo-700 p-6 text-white">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-bold mb-2">Loading Task Details</h2>
                  <p className="text-blue-100">Track and manage your loading operations with team contributions</p>
                </div>
<div className={`backdrop-blur-sm px-4 py-3 rounded-xl ${isOvertime ? "bg-red-500/30 border border-red-300/50" : "bg-white/20"}`}>
                  <div className="text-center">
                    <p className="text-xs font-medium" style={{color: isOvertime ? "#fecaca" : "#bfdbfe"}}>{isOvertime ? "⚠️ Overtime" : "Time Remaining"}</p>
                    <p className={`text-lg font-bold ${isOvertime ? "text-red-200" : "text-white"}`}>{remainingTime}</p>
                  </div>
                </div>
              </div>
            </div>
            <div className="p-6 space-y-6">
              {/* Desktop Info Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border-0 shadow-sm rounded-xl p-4">
                  <Label className="text-sm text-gray-500">Date</Label>
                  <p className="text-lg font-semibold text-gray-900">
                    {new Date(loading_date).toLocaleDateString("en-US", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </p>
                </div>
                <div className="bg-white border-0 shadow-sm rounded-xl p-4">
                  <Label className="text-sm text-gray-500">Vehicle</Label>
                  <p className="text-lg font-semibold text-gray-900">{do_master?.vehicle_no || "N/A"}</p>
                </div>
                <div className="bg-white border-0 shadow-sm rounded-xl p-4">
                  <Label className="text-sm text-gray-500">DO Number</Label>
                  <p className="text-lg font-semibold text-gray-900">{do_master?.do_number}</p>
                </div>
                <div className="bg-white border-0 shadow-sm rounded-xl p-4">
                  <Label className="text-sm text-gray-500">Status</Label>
                  <div className="bg-gradient-to-r from-yellow-100 to-amber-100 text-yellow-700 border-0 mt-1 px-2 py-1 rounded-lg text-sm font-medium">
                    In Progress
                  </div>
                </div>
              </div>
              {/* Desktop Team Section - Always Visible */}
              <div className="bg-white border-0 shadow-sm rounded-xl">
                <div className="p-4 pb-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg flex items-center gap-2 font-semibold">
                      <Users className="h-5 w-5 text-gray-600" />
                      Team Members ({assignedLoaders.filter((al) => al.status === "active").length})
                    </h3>
                    <Button variant="outline" size="sm" className="bg-transparent" onClick={handleOpenLoaderSelector}>
                      <Plus className="h-4 w-4 mr-2" /> Add Member
                    </Button>
                  </div>
                </div>
                <div className="px-4 pb-4">
                  {assignedLoaders.length > 0 ? (
                    <div className="flex flex-wrap gap-3">
                      {assignedLoaders.map((assignment) => (
                        <div
                          key={assignment.loader_id}
                          className={`flex items-center gap-3 px-3 py-2 text-sm rounded-lg border ${assignment.status === "removed"
                            ? "bg-gray-50 border-gray-200 opacity-70"
                            : "bg-gray-100 border"
                            }`}
                        >
                          <Avatar className="h-8 w-8">
                            <AvatarFallback className="text-sm bg-gradient-to-r from-blue-500 to-purple-600 text-white">
                              {getInitials(assignment.loader.name)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex flex-col">
                            <span className="font-medium">{assignment.loader.name}</span>
                            {assignment.status === "removed" ? (
                              <>
                                <span className="text-xs text-gray-500">
                                  {new Date(assignment.assigned_at).toLocaleTimeString([], {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </span>
                                <span className="text-xs text-gray-500">
                                  {new Date(assignment.unassigned_at || "").toLocaleTimeString([], {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </span>
                              </>
                            ) : (
                              <span className="text-xs text-gray-500">
                                {new Date(assignment.assigned_at).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            )}
                          </div>
                          {assignment.status === "removed" ? (
                            <div className="text-xs text-red-600 bg-red-100 px-2 py-1 rounded-full">Inactive</div>
                          ) : (
                            <button
                              onClick={() => removeLoaderFromTask(assignment.loader_id)}
                              className="ml-2 hover:bg-gray-200 rounded-full p-1"
                              title="Remove from team"
                            >
                              <X className="h-4 w-4 text-red-500" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-4">
                      <p className="text-gray-500 italic">No team members assigned</p>
                      <p className="text-sm text-orange-600 mt-1">⚠️ Assign team members to take snapshots</p>
                    </div>
                  )}
                </div>
              </div>
              {/* Desktop Loader Selector Modal */}
              {showLoaderSelector && (
                <div className="border-2 border-blue-200 rounded-xl bg-white">
                  <div className="p-4 pb-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-lg font-semibold">Add Team Member</h3>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowLoaderSelector(false)}
                        className="h-8 w-8 p-0"
                      >
                        <X className="h-5 w-5" />
                      </Button>
                    </div>
                  </div>
                  <div className="px-4 pb-4">
                    <ScrollArea className="h-60">
                      {loadersLoading ? (
                        <div className="flex items-center justify-center p-8">
                          <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600"></div>
                          <span className="ml-3 text-gray-600">Loading...</span>
                        </div>
                      ) : availableLoaders.length === 0 ? (
                        <p className="text-gray-500 text-center p-8">No additional members available</p>
                      ) : (
                        <div className="grid grid-cols-2 gap-3">
                          {availableLoaders.map((loader) => (
                            <button
                              key={loader.id}
                              onClick={() => addLoaderToTask(loader)}
                              className="flex items-center gap-3 p-3 hover:bg-gray-50 rounded-lg transition-colors border"
                            >
                              <Avatar className="h-8 w-8">
                                <AvatarFallback className="bg-gradient-to-r from-blue-500 to-purple-600 text-white">
                                  {getInitials(loader.name)}
                                </AvatarFallback>
                              </Avatar>
                              <div className="flex-1 text-left">
                                <p className="font-medium">{loader.name}</p>
                                <div className="text-xs text-green-600">✅ Available</div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </ScrollArea>
                  </div>
                </div>
              )}
              {/* Desktop Dispatch Details */}
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                <div className="xl:col-span-2">
                  <div className="bg-white border-0 shadow-sm rounded-xl">
                    <div className="p-4 pb-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-lg font-semibold">Dispatch Details</h3>
                        <Button variant="ghost" size="sm" onClick={() => setShowSnapshots(!showSnapshots)}>
                          <History className="h-4 w-4 mr-2" />
                          History
                        </Button>
                      </div>
                    </div>
                    <div className="px-4 pb-4">
                      {/* Desktop Products Table */}
                      <div className="border rounded-lg overflow-hidden">
                        <div className="overflow-x-auto">
                          <table className="w-full">
                            <thead>
                              <tr className="bg-gradient-to-r from-gray-50 to-blue-50 border-b">
                                <th className="px-3 py-3 text-left font-medium text-gray-700 w-[15%]">Product</th>
                                <th className="px-3 py-3 text-left font-medium text-gray-700 w-[8%]">Required</th>
                                <th className="px-3 py-3 text-left font-medium text-gray-700 w-[8%]">Loaded</th>
                                <th className="px-3 py-3 text-left font-medium text-gray-700 w-[10%]">
                                  Status/Variance
                                </th>
                                <th className="px-3 py-3 text-left font-medium text-gray-700 w-[12%]">Current Input</th>
                                <th className="px-3 py-3 text-left font-medium text-gray-700 w-[15%]">Date</th>
                                <th className="px-3 py-3 text-left font-medium text-gray-700 w-[12%]">Shift</th>
                                <th className="px-3 py-3 text-left font-medium text-gray-700 w=[10%]">Weight</th>
                                <th className="px-3 py-3 text-left font-medium text-gray-700 w-[20%]">Action</th>
                              </tr>
                            </thead>
                            <tbody>
                              {products.length > 0 ? (
                                products.map((product, idx) => {
                                  const currentTotalQuantity = product.cumulativeLoaded + product.currentInput
                                  const quantityDifference = product.originalQuantity - currentTotalQuantity
                                  let quantityStatusText = ""
                                  let quantityStatusValue = ""
                                  let quantityTextColorClass = ""
                                  if (quantityDifference > 0) {
                                    quantityStatusText = "Remaining"
                                    quantityStatusValue = `${quantityDifference} ${product.product.unit}`
                                    quantityTextColorClass = "text-orange-700"
                                  } else if (quantityDifference < 0) {
                                    quantityStatusText = "Excess"
                                    quantityStatusValue = `${Math.abs(quantityDifference)} ${product.product.unit}`
                                    quantityTextColorClass = "text-red-700"
                                  } else {
                                    quantityStatusText = "On Target"
                                    quantityStatusValue = `0 ${product.product.unit}`
                                    quantityTextColorClass = "text-green-700"
                                  }
                                  return (
                                    <tr key={product.id} className={idx < products.length - 1 ? "border-b" : ""}>
                                      <td className="px-3 py-3">
                                        <div className="font-medium text-gray-900 text-sm">{product.product.name}</div>
                                        {assignedLoaders.filter((al) => al.status === "active").length > 0 &&
                                          product.currentInput > 0 && (
                                            <div className="text-xs text-blue-600 mt-1">
                                              Each member: ~
                                              {Math.floor(
                                                product.currentInput /
                                                assignedLoaders.filter((al) => al.status === "active").length,
                                              )}{" "}
                                              {product.product.unit}
                                            </div>
                                          )}
                                      </td>
                                      <td className="px-3 py-3">
                                        <div className="text-gray-600 bg-gray-50 px-2 py-2 rounded text-center text-sm">
                                          {product.originalQuantity} {product.product.unit}
                                        </div>
                                      </td>
                                      <td className="px-3 py-3">
                                        <div className="text-purple-700 bg-purple-50 px-2 py-2 rounded text-center text-sm font-medium">
                                          {product.cumulativeLoaded} {product.product.unit}
                                        </div>
                                      </td>
                                      <td className="px-3 py-3">
                                        <div className={`text-center text-sm font-medium ${quantityTextColorClass}`}>
                                          {quantityStatusText}
                                        </div>
                                        <div className={`text-center text-xs ${quantityTextColorClass}`}>
                                          {quantityStatusValue}
                                        </div>
                                      </td>
                                      <td className="px-3 py-3">
                                        <Input
                                          type="number"
                                          value={product.currentInput === 0 ? "" : product.currentInput}
                                          onChange={(e) =>
                                            handleCurrentInputChange(product.id, Number.parseInt(e.target.value) || 0)
                                          }
                                          className="w-full max-w-[100px] text-center text-sm border-2 border-green-300 bg-green-50 text-green-800"
                                          min="0"
                                          placeholder="0"
                                        />
                                      </td>
                                      <td className="px-3 py-3">
                                        <Input
                                          type="date"
                                          value={product.selectedDate || ""}
                                          onChange={(e) => handleProductDateChange(product.id, e.target.value)}
                                          className="w-full max-w-[140px] text-sm"
                                          max={new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}
                                        />
                                      </td>
                                      <td className="px-3 py-3">
                                        <Select
                                          value={product.selectedShift || ""}
                                          onValueChange={(value) => handleProductShiftChange(product.id, value)}
                                        >
                                          <SelectTrigger className="w-full max-w-[120px] text-sm">
                                            <SelectValue placeholder="Shift" />
                                          </SelectTrigger>
                                          <SelectContent>
                                            {shifts.map((shift) => (
                                              <SelectItem key={shift.id} value={shift.id.toString()}>
                                                {shift.name}
                                              </SelectItem>
                                            ))}
                                          </SelectContent>
                                        </Select>
                                      </td>
                                      <td className="px-3 py-3">
                                        <div className="text-sm space-y-1">
                                          <div className="font-medium text-gray-900">
                                            {(
                                              (product.cumulativeLoaded + product.currentInput) *
                                              product.product.unit_weight
                                            ).toFixed(1)}{" "}
                                            T
                                          </div>
                                          <div className="text-xs text-purple-600">
                                            Loaded:{" "}
                                            {(product.cumulativeLoaded * product.product.unit_weight / 1000).toFixed(1)} T
                                          </div>
                                        </div>
                                      </td>
                                      <td className="px-3 py-3">
                                        <Dialog
                                          open={productSnapshotStates[product.id]?.showConfirm || false}
                                          onOpenChange={(open) =>
                                            setProductSnapshotStates((prev) => ({
                                              ...prev,
                                              [product.id]: { ...prev[product.id], showConfirm: open },
                                            }))
                                          }
                                        >
                                          <DialogTrigger asChild>
                                            <Button
                                              size="sm"
                                              className={`text-xs ${canTakeProductSnapshot(product)
                                                ? "bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-500 hover:to-orange-600 text-white"
                                                : "bg-gray-200 text-gray-400 cursor-not-allowed"
                                                }`}
                                              disabled={!canTakeProductSnapshot(product)}
                                            >
                                              <Camera className="h-3 w-3 mr-1" />
                                              Snapshot
                                            </Button>
                                          </DialogTrigger>
                                          <DialogContent className="max-w-md">
                                            <DialogHeader>
                                              <DialogTitle className="flex items-center gap-2">
                                                <Camera className="h-5 w-5 text-amber-600" />
                                                Confirm Snapshot
                                              </DialogTitle>
                                            </DialogHeader>
                                            <div className="space-y-4">
                                              <div className="text-sm text-gray-600">
                                                <p>
                                                  Taking snapshot for <strong>{product.product.name}</strong>
                                                </p>
                                              </div>
                                              <div className="bg-gray-50 rounded-lg p-3">
                                                <div className="text-sm font-medium mb-2">
                                                  Loaded Now: {product.currentInput} {product.product.unit} (
                                                  {(product.currentInput * product.product.unit_weight / 1000).toFixed(1)} T)
                                                </div>
                                                <div className="text-sm text-gray-600 mb-2">
                                                  Shift:{" "}
                                                  {shifts.find((s) => s.id.toString() === product.selectedShift)?.name}
                                                </div>
                                                <div className="text-sm text-gray-600 mb-2">
                                                  Date: {product.selectedDate}
                                                </div>
                                                <div className="text-sm text-gray-600 mb-2">
                                                  Old Quantity: {product.cumulativeLoaded} {product.product.unit}
                                                </div>
                                                <div className="text-sm font-medium text-gray-800 mb-2">
                                                  New Quantity: {product.cumulativeLoaded + product.currentInput}{" "}
                                                  {product.product.unit}
                                                </div>
                                              </div>
                                              <div className="flex gap-2">
                                                <Button
                                                  variant="outline"
                                                  onClick={() =>
                                                    setProductSnapshotStates((prev) => ({
                                                      ...prev,
                                                      [product.id]: { ...prev[product.id], showConfirm: false },
                                                    }))
                                                  }
                                                  className="flex-1"
                                                >
                                                  Cancel
                                                </Button>
                                                <Button
                                                  onClick={() => handleTakeProductSnapshot(product.id)}
                                                  disabled={productSnapshotStates[product.id]?.isTaking || false}
                                                  className="flex-1 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700"
                                                >
                                                  {productSnapshotStates[product.id]?.isTaking
                                                    ? "Taking..."
                                                    : "Confirm"}
                                                </Button>
                                              </div>
                                            </div>
                                          </DialogContent>
                                        </Dialog>
                                      </td>
                                    </tr>
                                  )
                                })
                              ) : (
                                <tr>
                                  <td colSpan={8} className="px-3 py-8 text-center text-gray-500">
                                    No products found
                                  </td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                        {/* Desktop Legend */}
                        <div className="mt-4 flex items-center gap-6 text-sm text-gray-500">
                          <div className="flex items-center gap-2">
                            <div className="w-4 h-4 bg-purple-50 border border-purple-300 rounded"></div>
                            <span>Cumulative Loaded</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="w-4 h-4 bg-green-50 border border-green-300 rounded"></div>
                            <span>Current Input</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="w-4 h-4 bg-gray-50 border border-gray-300 rounded"></div>
                            <span>Required</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                {/* Desktop Sidebar */}
                <div className="space-y-6">
                  {/* Desktop Snapshots History */}
                  {showSnapshots && snapshots.length > 0 && (
                    <div className="bg-white border-0 shadow-sm rounded-xl">
                      <div className="p-4 pb-4">
                        <h3 className="text-lg flex items-center gap-2 font-semibold">
                          <History className="h-5 w-5" />
                          Snapshot History
                        </h3>
                      </div>
                      <div className="px-4 pb-4">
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
                                          {product.quantity} ({product.product.unit}) (
                                          {(product.quantity * product.product.unit_weight / 1000).toFixed(1)}
                                          T)
                                        </span>
                                        <div className="text-xs text-gray-500">
                                          {new Date(product.snapshot_date).toLocaleDateString()}
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                                <div className="text-sm text-gray-600 mt-3 pt-3 border-t">
                                  Total:{" "}
                                  {snapshot.products
                                    .reduce((sum, p) => sum + p.quantity * p.product.unit_weight / 1000, 0)
                                    .toFixed(1)}{" "}
                                  T
                                </div>
                              </div>
                            ))}
                          </div>
                        </ScrollArea>
                      </div>
                    </div>
                  )}
                  {/* Desktop Remark */}
                  <div className="bg-white border-0 shadow-sm rounded-xl">
                    <div className="p-4 pb-4">
                      <h3 className="text-lg font-semibold">Remarks</h3>
                    </div>
                    <div className="px-4 pb-4">
                      <Textarea
                        id="remark"
                        value={remark}
                        onChange={(e) => setRemark(e.target.value)}
                        placeholder="Add any remarks here..."
                        className="min-h-[100px]"
                      />
                    </div>
                  </div>
                  {/* Desktop Action Buttons */}
                  <div className="space-y-3">
                    <Button
                      variant="outline"
                      className="w-full bg-transparent"
                      onClick={handleOpenSubmissionModal}
                      disabled={isSubmitting}
                    >
                      {isSubmitting ? "Submitting..." : "Submit Task"}
                    </Button>
                    <Link href="/dashboard" className="w-full block">
                      <Button className="w-full bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700">
                        Complete & Return
                      </Button>
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        {/* Submission Report Modal */}
        <SubmissionReportModal
          isOpen={showSubmissionModal}
          onClose={() => setShowSubmissionModal(false)}
          onConfirm={handleConfirmSubmission}
          taskData={taskData}
          products={products}
          assignedLoaders={assignedLoaders}
          totalTonnage={totalTonnage}
          remark={remark}
          snapshots={snapshots}
          isSubmitting={isSubmitting}
        />
      </div>
    </div>
  )
}
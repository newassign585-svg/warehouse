"use client"

import { useEffect, useState, useCallback } from "react"
import { useSearchParams } from "next/navigation"
import { Plus, Users, X, Camera, History, ChevronDown } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { supabase } from "@/lib/supabaseClient"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import Sidebar from "@/components/sidebar"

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

interface Product {
  id: string
  product_id: number
  originalQuantity: number
  actualQuantity: number
  selectedShift: string | null
  selectedDate: string | null
  product: {
    name: string
    unit_weight: number
  }
}

interface Loader {
  id: number
  name: string
  is_active: boolean
}

interface AssignedLoader {
  loader_id: number
  assigned_at: string
  loader: Loader
}

interface Shift {
  id: number
  name: string
  start_time: string
  end_time: string
}

interface Snapshot {
  id: number
  snapshot_time: string
  shift_id: number
  shift?: Shift
  products: {
    product_id: number
    quantity: number
    snapshot_date: string
    product: {
      name: string
      unit_weight: number
    }
  }[]
}

export default function LoadingTimerContent() {
  const [taskData, setTaskData] = useState<TaskData | null>(null)
  const [products, setProducts] = useState<Product[]>([])
  const [elapsedTime, setElapsedTime] = useState("00:00:00")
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
  const [showSnapshotConfirm, setShowSnapshotConfirm] = useState(false)
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [showSnapshots, setShowSnapshots] = useState(false)
  const [remark, setRemark] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isTakingSnapshot, setIsTakingSnapshot] = useState(false)

  // Mobile UI state
  const [expandedProduct, setExpandedProduct] = useState<string | null>(null)
  const [showTeamSection, setShowTeamSection] = useState(false)

  const router = useRouter()

  // Fetch shifts
  const fetchShifts = useCallback(async () => {
    const { data, error } = await supabase.from("shifts").select("*").order("start_time")
    if (error) {
      console.error("Error fetching shifts:", error)
    } else {
      setShifts(data || [])
    }
  }, [])

  // Fetch snapshots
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
        product (name, unit_weight),
        shifts (id, name, start_time, end_time)
      `)
      .eq("loading_task_id", taskId)
      .order("snapshot_time", { ascending: false })

    if (error) {
      console.error("Error fetching snapshots:", error)
    } else {
      // Group snapshots by snapshot_time and shift_id
      const groupedSnapshots: { [key: string]: Snapshot } = {}
      data?.forEach((item) => {
        const key = `${item.snapshot_time}_${item.shift_id}`
        if (!groupedSnapshots[key]) {
          groupedSnapshots[key] = {
            id: item.id,
            snapshot_time: item.snapshot_time,
            shift_id: item.shift_id,
            shift: Array.isArray(item.shifts) ? item.shifts[0] : item.shifts,
            products: [],
          }
        }
        groupedSnapshots[key].products.push({
          product_id: item.product_id,
          quantity: item.quantity,
          snapshot_date: item.snapshot_date,
          product: Array.isArray(item.product) ? item.product[0] : item.product,
        })
      })
      setSnapshots(Object.values(groupedSnapshots))
    }
  }, [taskId])

  // Define fetchLoadingDetails as a useCallback to avoid dependency issues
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

    const doMaster = Array.isArray(task.do_master) ? task.do_master[0] : task.do_master
    setTaskData({
      ...task,
      do_master: doMaster,
    })

    const { data: productRows, error: prodError } = await supabase
      .from("do_master_products")
      .select(`
        product_id,
        quantity,
        product (name, unit_weight)
      `)
      .eq("do_master_id", doMaster.id)

    if (prodError) {
      console.error("Products fetch error", prodError)
    } else {
      const initialProducts = (productRows || []).map((row, index) => ({
        id: String(row.product_id) || `product-${index}`,
        product_id: row.product_id,
        originalQuantity: row.quantity,
        actualQuantity: row.quantity,
        selectedShift: null,
        selectedDate: null,
        product: Array.isArray(row.product) ? row.product[0] : row.product,
      }))
      setProducts(initialProducts)
    }
    setLoading(false)
  }, [taskId])

  useEffect(() => {
    fetchLoadingDetails()
    fetchShifts()
    fetchSnapshots()
  }, [fetchLoadingDetails, fetchShifts, fetchSnapshots])

  // Fetch assigned loaders
  const fetchAssignedLoaders = useCallback(async () => {
    if (!taskId) return
    const { data, error } = await supabase
      .from("loading_task_loaders")
      .select(`
        loader_id,
        assigned_at,
        loader:loaders (id, name, is_active)
      `)
      .eq("loading_task_id", taskId)

    if (error) {
      console.error("Error fetching assigned loaders:", error)
    } else {
      const loaders = (data || []).map((row) => ({
        ...row,
        loader: Array.isArray(row.loader) ? row.loader[0] : row.loader,
      }))
      setAssignedLoaders(loaders)
    }
  }, [taskId])

  useEffect(() => {
    fetchAssignedLoaders()
  }, [fetchAssignedLoaders])

  // Fetch available loaders when selector is opened
  const fetchAvailableLoaders = async () => {
    setLoadersLoading(true)
    const { data: allLoaders, error } = await supabase.from("loaders").select("*").eq("is_active", true).order("name")

    if (error) {
      console.error("Error fetching loaders:", error)
      toast.error("Failed to load available team members")
    } else {
      // Filter out already assigned loaders
      const assignedLoaderIds = assignedLoaders.map((al) => al.loader_id)
      const available = (allLoaders || []).filter((loader) => !assignedLoaderIds.includes(loader.id))
      setAvailableLoaders(available)
    }
    setLoadersLoading(false)
  }

  // Handle opening loader selector
  const handleOpenLoaderSelector = () => {
    setShowLoaderSelector(true)
    fetchAvailableLoaders()
  }

  // Add loader to task
  const addLoaderToTask = async (loader: Loader) => {
    try {
      const { error } = await supabase.from("loading_task_loaders").insert({
        loading_task_id: Number(taskId),
        loader_id: loader.id,
      })

      if (error) {
        console.error("Error adding loader:", error)
        toast.error("Failed to add team member")
        return
      }

      // Update local state
      const newAssignment: AssignedLoader = {
        loader_id: loader.id,
        assigned_at: new Date().toISOString(),
        loader: loader,
      }
      setAssignedLoaders((prev) => [...prev, newAssignment])
      setAvailableLoaders((prev) => prev.filter((l) => l.id !== loader.id))
      setShowLoaderSelector(false)
      toast.success(`${loader.name} added to the team`)
    } catch (error) {
      console.error("Unexpected error adding loader:", error)
      toast.error("Failed to add team member")
    }
  }

  // Remove loader from task
  const removeLoaderFromTask = async (loaderId: number) => {
    try {
      const { error } = await supabase
        .from("loading_task_loaders")
        .delete()
        .eq("loading_task_id", Number(taskId))
        .eq("loader_id", loaderId)

      if (error) {
        console.error("Error removing loader:", error)
        toast.error("Failed to remove team member")
        return
      }

      // Update local state
      const removedLoader = assignedLoaders.find((al) => al.loader_id === loaderId)
      setAssignedLoaders((prev) => prev.filter((al) => al.loader_id !== loaderId))
      if (removedLoader) {
        toast.success(`${removedLoader.loader.name} removed from the team`)
      }
    } catch (error) {
      console.error("Unexpected error removing loader:", error)
      toast.error("Failed to remove team member")
    }
  }

  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2)
  }

  // Timer effect
  useEffect(() => {
    if (!taskData?.planned_start_time) return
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
  }, [taskData?.planned_start_time])

  // Handle quantity change
  const handleQuantityChange = (productId: string, newQuantity: number) => {
    setProducts((prevProducts) =>
      prevProducts.map((product) =>
        product.id === productId ? { ...product, actualQuantity: Math.max(0, newQuantity) } : product,
      ),
    )
  }

  // Handle shift change for individual product
  const handleProductShiftChange = (productId: string, shiftId: string) => {
    setProducts((prevProducts) =>
      prevProducts.map((product) => (product.id === productId ? { ...product, selectedShift: shiftId } : product)),
    )
  }

  // Handle date change for individual product
  const handleProductDateChange = (productId: string, date: string) => {
    setProducts((prevProducts) =>
      prevProducts.map((product) => (product.id === productId ? { ...product, selectedDate: date } : product)),
    )
  }

  // Calculate total tonnage
  const totalTonnage = products.reduce((total, product) => {
    return total + product.actualQuantity * product.product.unit_weight
  }, 0)

  // Check if all products have shift and date selected
  const canTakeSnapshot = products.every((product) => product.selectedShift && product.selectedDate)

  // Handle taking snapshot
  const handleTakeSnapshot = async () => {
    if (!taskData?.id) {
      toast.error("No task data available")
      return
    }
    if (!canTakeSnapshot) {
      toast.error("Please select shift and date for all products before taking snapshot")
      return
    }

    setIsTakingSnapshot(true)
    try {
      const snapshotData = products.map((product) => ({
        loading_task_id: taskData.id,
        product_id: Number(product.id),
        quantity: product.actualQuantity,
        snapshot_time: new Date().toISOString(),
        shift_id: Number(product.selectedShift),
        snapshot_date: product.selectedDate,
      }))

      const { error: snapshotError } = await supabase.from("loading_snapshots").insert(snapshotData)

      if (snapshotError) {
        console.error("Snapshot error:", snapshotError)
        toast.error("Snapshot Failed", {
          description: snapshotError.message || "Failed to take snapshot",
        })
        return
      }

      toast.success("Snapshot Taken Successfully!", {
        description: `Captured ${products.length} products at ${new Date().toLocaleTimeString()}`,
      })

      // Reset shift and date selections for all products
      setProducts((prevProducts) =>
        prevProducts.map((product) => ({
          ...product,
          selectedShift: null,
          selectedDate: null,
        })),
      )

      // Refresh snapshots
      fetchSnapshots()
      setShowSnapshotConfirm(false)
    } catch (error) {
      console.error("Unexpected snapshot error:", error)
      toast.error("Unexpected Error", {
        description: "An unexpected error occurred while taking snapshot",
      })
    } finally {
      setIsTakingSnapshot(false)
    }
  }

  // Handle submission
  const handleSubmit = async () => {
    if (!taskData?.id) {
      toast.error("No task data available")
      return
    }

    setIsSubmitting(true)
    try {
      const { data: submission, error: submissionError } = await supabase
        .from("loading_task_submissions")
        .insert([
          {
            loading_task_id: taskData.id,
            submit_time: new Date().toISOString(),
            remark: remark || null,
          },
        ])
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

      const productSubmissions = products.map((product) => ({
        loading_task_submission_id: submission.id,
        product_id: Number(product.id),
        quantity: product.actualQuantity,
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

      toast.success("Loading Task Submitted Successfully!", {
        description: `Submitted ${products.length} products with total tonnage: ${totalTonnage.toFixed(2)} tons`,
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
                <div className="bg-white/20 backdrop-blur-sm px-3 py-2 rounded-xl border border-white/30">
                  <div className="text-xs font-mono text-white font-bold">{elapsedTime}</div>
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

          {/* Main Content with Enhanced Styling */}
          <div className="p-4 space-y-4 pb-24 bg-gradient-to-br from-gray-50 via-blue-50/30 to-purple-50/20 min-h-screen">
            {/* Enhanced Quick Stats with Glass Morphism */}
            <div className="bg-white/70 backdrop-blur-xl rounded-2xl p-4 shadow-xl border border-white/50">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-8 h-8 bg-gradient-to-r from-blue-500 to-purple-600 rounded-xl flex items-center justify-center">
                  <span className="text-white text-sm font-bold">📊</span>
                </div>
                <h3 className="font-bold text-gray-800">Loading Summary</h3>
              </div>
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-gray-600 text-sm">Required Weight:</span>
                  <div className="bg-blue-50 px-3 py-1 rounded-lg">
                    <span className="font-bold text-blue-700">
                      {products.reduce((sum, p) => sum + p.originalQuantity * p.product.unit_weight, 0).toFixed(2)} kg
                    </span>
                  </div>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-gray-600 text-sm">Loading Weight:</span>
                  <div className="bg-gradient-to-r from-green-50 to-emerald-50 px-3 py-1 rounded-lg border border-green-200">
                    <span className="font-bold text-green-700">{totalTonnage.toFixed(2)} kg</span>
                  </div>
                </div>
                {Math.abs(
                  totalTonnage - products.reduce((sum, p) => sum + p.originalQuantity * p.product.unit_weight, 0),
                ) > 0.1 && (
                  <div className="flex justify-between items-center">
                    <span className="text-gray-600 text-sm">Variance:</span>
                    <div
                      className={`px-3 py-1 rounded-lg ${
                        totalTonnage > products.reduce((sum, p) => sum + p.originalQuantity * p.product.unit_weight, 0)
                          ? "bg-gradient-to-r from-orange-50 to-amber-50 border border-orange-200"
                          : "bg-gradient-to-r from-red-50 to-pink-50 border border-red-200"
                      }`}
                    >
                      <span
                        className={`font-bold ${
                          totalTonnage >
                          products.reduce((sum, p) => sum + p.originalQuantity * p.product.unit_weight, 0)
                            ? "text-orange-700"
                            : "text-red-700"
                        }`}
                      >
                        {totalTonnage > products.reduce((sum, p) => sum + p.originalQuantity * p.product.unit_weight, 0)
                          ? "+"
                          : ""}
                        {(
                          totalTonnage -
                          products.reduce((sum, p) => sum + p.originalQuantity * p.product.unit_weight, 0)
                        ).toFixed(2)}{" "}
                        kg
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Enhanced Team Section */}
            <Collapsible open={showTeamSection} onOpenChange={setShowTeamSection}>
              <div className="bg-white/70 backdrop-blur-xl rounded-2xl shadow-xl border border-white/50 overflow-hidden">
                <CollapsibleTrigger asChild>
                  <button className="w-full p-4 flex items-center justify-between text-left hover:bg-white/50 transition-all duration-200">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-gradient-to-r from-purple-500 to-pink-600 rounded-xl flex items-center justify-center">
                        <Users className="h-5 w-5 text-white" />
                      </div>
                      <div>
                        <span className="font-bold text-gray-800">Team Members</span>
                        <div className="text-xs text-gray-500">{assignedLoaders.length} assigned</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="bg-purple-100 text-purple-700 px-2 py-1 rounded-lg text-xs font-medium">
                        {assignedLoaders.length}
                      </div>
                      <ChevronDown
                        className={`h-5 w-5 text-gray-400 transition-transform duration-200 ${showTeamSection ? "rotate-180" : ""}`}
                      />
                    </div>
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className="px-4 pb-4 space-y-3">
                    {assignedLoaders.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {assignedLoaders.map((assignment) => (
                          <div
                            key={assignment.loader_id}
                            className="flex items-center gap-2 bg-gradient-to-r from-gray-100 to-gray-50 rounded-full px-3 py-2 border border-gray-200 shadow-sm"
                          >
                            <Avatar className="h-6 w-6 ring-2 ring-white">
                              <AvatarFallback className="text-xs bg-gradient-to-r from-blue-500 to-purple-600 text-white">
                                {getInitials(assignment.loader.name)}
                              </AvatarFallback>
                            </Avatar>
                            <span className="text-sm font-medium text-gray-700">{assignment.loader.name}</span>
                            <button
                              onClick={() => removeLoaderFromTask(assignment.loader_id)}
                              className="hover:bg-red-100 rounded-full p-1 transition-colors duration-200"
                            >
                              <X className="h-3 w-3 text-red-500" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-4">
                        <div className="w-12 h-12 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-2">
                          <Users className="h-6 w-6 text-gray-400" />
                        </div>
                        <p className="text-sm text-gray-500">No team members assigned</p>
                      </div>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full h-10 bg-gradient-to-r from-blue-50 to-purple-50 border-blue-200 text-blue-700 hover:from-blue-100 hover:to-purple-100 transition-all duration-200"
                      onClick={handleOpenLoaderSelector}
                    >
                      <Plus className="h-4 w-4 mr-2" /> Add Team Member
                    </Button>
                  </div>
                </CollapsibleContent>
              </div>
            </Collapsible>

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

              {products.map((product) => (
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
                        <div className="grid grid-cols-2 gap-3">
                          <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl p-3 border border-blue-100">
                            <div className="text-xs text-blue-600 font-medium mb-1">📋 Required</div>
                            <div className="font-bold text-blue-800">{product.originalQuantity} units</div>
                            <div className="text-xs text-blue-600 mt-1">
                              {(product.originalQuantity * product.product.unit_weight).toFixed(1)} kg
                            </div>
                          </div>
                          <div
                            className={`rounded-xl p-3 border ${
                              product.actualQuantity === product.originalQuantity
                                ? "bg-gradient-to-r from-green-50 to-emerald-50 border-green-100"
                                : product.actualQuantity > product.originalQuantity
                                  ? "bg-gradient-to-r from-orange-50 to-amber-50 border-orange-100"
                                  : "bg-gradient-to-r from-red-50 to-pink-50 border-red-100"
                            }`}
                          >
                            <div
                              className={`text-xs font-medium mb-1 ${
                                product.actualQuantity === product.originalQuantity
                                  ? "text-green-600"
                                  : product.actualQuantity > product.originalQuantity
                                    ? "text-orange-600"
                                    : "text-red-600"
                              }`}
                            >
                              🚛 Loading
                            </div>
                            <div
                              className={`font-bold ${
                                product.actualQuantity === product.originalQuantity
                                  ? "text-green-800"
                                  : product.actualQuantity > product.originalQuantity
                                    ? "text-orange-800"
                                    : "text-red-800"
                              }`}
                            >
                              {product.actualQuantity} units
                            </div>
                            <div
                              className={`text-xs mt-1 ${
                                product.actualQuantity === product.originalQuantity
                                  ? "text-green-600"
                                  : product.actualQuantity > product.originalQuantity
                                    ? "text-orange-600"
                                    : "text-red-600"
                              }`}
                            >
                              {(product.actualQuantity * product.product.unit_weight).toFixed(1)} kg
                            </div>
                          </div>
                        </div>
                        {/* Enhanced Difference indicator */}
                        {product.actualQuantity !== product.originalQuantity && (
                          <div className="mt-3 p-2 rounded-lg bg-white/50 border border-gray-200">
                            <div className="flex items-center gap-2">
                              <div
                                className={`w-2 h-2 rounded-full ${
                                  product.actualQuantity > product.originalQuantity ? "bg-orange-500" : "bg-red-500"
                                }`}
                              ></div>
                              <span
                                className={`text-xs font-bold ${
                                  product.actualQuantity > product.originalQuantity ? "text-orange-700" : "text-red-700"
                                }`}
                              >
                                {product.actualQuantity > product.originalQuantity ? "+" : ""}
                                {product.actualQuantity - product.originalQuantity} units (
                                {product.actualQuantity > product.originalQuantity ? "+" : ""}
                                {(
                                  (product.actualQuantity - product.originalQuantity) *
                                  product.product.unit_weight
                                ).toFixed(1)}{" "}
                                kg)
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-3 ml-3">
                        <div
                          className={`px-3 py-2 rounded-xl text-xs font-bold shadow-sm ${
                            product.actualQuantity === product.originalQuantity
                              ? "bg-gradient-to-r from-green-400 to-emerald-500 text-white"
                              : product.actualQuantity > product.originalQuantity
                                ? "bg-gradient-to-r from-orange-400 to-amber-500 text-white"
                                : "bg-gradient-to-r from-red-400 to-pink-500 text-white"
                          }`}
                        >
                          {product.actualQuantity === product.originalQuantity
                            ? "✓ Match"
                            : product.actualQuantity > product.originalQuantity
                              ? "↗ Over"
                              : "↘ Under"}
                        </div>
                        <ChevronDown
                          className={`h-5 w-5 text-gray-400 transition-transform duration-200 ${expandedProduct === product.id ? "rotate-180" : ""}`}
                        />
                      </div>
                    </div>
                  </button>

                  {expandedProduct === product.id && (
                    <div className="px-4 pb-4 space-y-4 border-t border-gray-200/50 bg-white/30">
                      {/* Enhanced Quantity Input */}
                      <div>
                        <Label className="text-xs text-gray-600 font-medium mb-2 block">Loading Quantity</Label>
                        <div className="relative">
                          <Input
                            type="number"
                            inputMode="numeric"
                            value={product.actualQuantity}
                            onChange={(e) => handleQuantityChange(product.id, Number.parseInt(e.target.value) || 0)}
                            className={`h-12 text-center font-bold text-lg rounded-xl border-2 transition-all duration-200 ${
                              product.actualQuantity !== product.originalQuantity
                                ? product.actualQuantity > product.originalQuantity
                                  ? "border-orange-300 bg-gradient-to-r from-orange-50 to-amber-50 text-orange-800"
                                  : "border-red-300 bg-gradient-to-r from-red-50 to-pink-50 text-red-800"
                                : "border-green-300 bg-gradient-to-r from-green-50 to-emerald-50 text-green-800"
                            }`}
                            min="0"
                            step="1"
                          />
                          <div className="absolute -bottom-6 left-0 right-0 text-center">
                            <span className="text-xs text-gray-500 bg-white/80 px-2 py-1 rounded-full">
                              Unit Weight: {product.product.unit_weight} kg each
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Enhanced Shift and Date */}
                      <div className="grid grid-cols-2 gap-3 mt-8">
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

                        <div>
                          <Label className="text-xs text-gray-600 font-medium mb-2 block">Date</Label>
                          <Input
                            type="date"
                            value={product.selectedDate || ""}
                            onChange={(e) => handleProductDateChange(product.id, e.target.value)}
                            className="h-10 text-xs rounded-xl border-2 border-gray-200 bg-white/80"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ))}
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
                                    <div className="text-sm font-bold text-gray-900">{product.quantity} units</div>
                                    <div className="text-sm font-bold text-blue-600">
                                      {(product.quantity * product.product.unit_weight).toFixed(1)} kg
                                    </div>
                                    <div className="text-xs text-gray-500">@{product.product.unit_weight}kg/unit</div>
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
                                    {snapshot.products.reduce((sum, p) => sum + p.quantity, 0)} units
                                  </div>
                                  <div className="text-lg font-bold text-blue-600">
                                    {snapshot.products
                                      .reduce((sum, p) => sum + p.quantity * p.product.unit_weight, 0)
                                      .toFixed(1)}{" "}
                                    kg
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

          {/* Enhanced Fixed Bottom Actions */}
          <div className="fixed bottom-0 left-0 right-0 bg-white/90 backdrop-blur-xl border-t border-gray-200/50 p-4 space-y-3">
            <Dialog open={showSnapshotConfirm} onOpenChange={setShowSnapshotConfirm}>
              <DialogTrigger asChild>
                <Button
                  className={`w-full h-12 rounded-xl font-bold text-sm transition-all duration-200 ${
                    canTakeSnapshot
                      ? "bg-gradient-to-r from-amber-400 via-orange-500 to-yellow-500 hover:from-amber-500 hover:via-orange-600 hover:to-yellow-600 text-white shadow-lg hover:shadow-xl transform hover:scale-[1.02]"
                      : "bg-gray-200 text-gray-400 cursor-not-allowed"
                  }`}
                  disabled={!canTakeSnapshot}
                >
                  <Camera className="h-5 w-5 mr-2" />📸 Take Snapshot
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
                  <p className="text-sm text-gray-600">Taking snapshot with current quantities and settings</p>
                  <div className="bg-gradient-to-r from-gray-50 to-blue-50 rounded-xl p-4">
                    <div className="text-sm font-medium mb-2">Total: {totalTonnage.toFixed(2)} kg</div>
                    <div className="text-xs text-gray-500">
                      {products.length} products • {new Date().toLocaleTimeString()}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      onClick={() => setShowSnapshotConfirm(false)}
                      className="flex-1 rounded-xl"
                    >
                      Cancel
                    </Button>
                    <Button
                      onClick={handleTakeSnapshot}
                      disabled={isTakingSnapshot}
                      className="flex-1 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 rounded-xl"
                    >
                      {isTakingSnapshot ? "Taking..." : "Confirm"}
                    </Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>

            <div className="flex gap-3">
              <Button
                variant="outline"
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="flex-1 h-12 bg-white/80 backdrop-blur-sm border-2 border-gray-300 rounded-xl font-bold hover:bg-white hover:border-gray-400 transition-all duration-200"
              >
                {isSubmitting ? "Submitting..." : "📤 Submit Task"}
              </Button>
              <Link href="/dashboard" className="flex-1">
                <Button className="w-full h-12 bg-gradient-to-r from-green-500 via-emerald-600 to-teal-600 hover:from-green-600 hover:via-emerald-700 hover:to-teal-700 rounded-xl font-bold text-white shadow-lg hover:shadow-xl transform hover:scale-[1.02] transition-all duration-200">
                  ✅ Complete
                </Button>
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
                          <span className="font-medium text-gray-800">{loader.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </ScrollArea>
              </div>
            </div>
          )}
        </div>

        {/* DESKTOP LAYOUT - Keep existing desktop layout unchanged */}
        <div className="hidden md:block p-4 lg:p-6">
          <div className="bg-white border border-gray-200 rounded-2xl shadow-lg overflow-hidden">
            <div className="bg-gradient-to-r from-blue-600 to-indigo-700 p-6 text-white">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-bold mb-2">Loading Task Details</h2>
                  <p className="text-blue-100">Track and manage your loading operations</p>
                </div>
                <div className="bg-white/20 backdrop-blur-sm px-4 py-3 rounded-xl">
                  <div className="text-center">
                    <p className="text-xs text-blue-100 font-medium">Elapsed Time</p>
                    <p className="text-lg font-bold text-white">{elapsedTime}</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-6 space-y-6">
              {/* Desktop Info Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <Card className="bg-white border-0 shadow-sm rounded-xl">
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
                <Card className="bg-white border-0 shadow-sm rounded-xl">
                  <CardContent className="p-4">
                    <Label className="text-sm text-gray-500">Vehicle</Label>
                    <p className="text-lg font-semibold text-gray-900">{do_master?.vehicle_no || "N/A"}</p>
                  </CardContent>
                </Card>
                <Card className="bg-white border-0 shadow-sm rounded-xl">
                  <CardContent className="p-4">
                    <Label className="text-sm text-gray-500">DO Number</Label>
                    <p className="text-lg font-semibold text-gray-900">{do_master?.do_number}</p>
                  </CardContent>
                </Card>
                <Card className="bg-white border-0 shadow-sm rounded-xl">
                  <CardContent className="p-4">
                    <Label className="text-sm text-gray-500">Status</Label>
                    <Badge className="bg-gradient-to-r from-yellow-100 to-amber-100 text-yellow-700 border-0 mt-1">
                      In Progress
                    </Badge>
                  </CardContent>
                </Card>
              </div>

              {/* Desktop Team Section */}
              <Card className="bg-white border-0 shadow-sm rounded-xl">
                <CardHeader className="pb-4">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-lg flex items-center gap-2">
                      <Users className="h-5 w-5 text-gray-600" />
                      Team Members ({assignedLoaders.length})
                    </CardTitle>
                    <Button variant="outline" size="sm" className="bg-transparent" onClick={handleOpenLoaderSelector}>
                      <Plus className="h-4 w-4 mr-2" /> Add Member
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  {assignedLoaders.length > 0 ? (
                    <div className="flex flex-wrap gap-3">
                      {assignedLoaders.map((assignment) => (
                        <Badge
                          key={assignment.loader_id}
                          variant="secondary"
                          className="flex items-center gap-3 px-3 py-2 text-sm"
                        >
                          <Avatar className="h-6 w-6">
                            <AvatarFallback className="text-sm">{getInitials(assignment.loader.name)}</AvatarFallback>
                          </Avatar>
                          <span>{assignment.loader.name}</span>
                          <button
                            onClick={() => removeLoaderFromTask(assignment.loader_id)}
                            className="ml-2 hover:bg-gray-200 rounded-full p-1"
                            title="Remove from team"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <p className="text-gray-500 italic">No team members assigned</p>
                  )}
                </CardContent>
              </Card>

              {/* Desktop Loader Selector Modal */}
              {showLoaderSelector && (
                <Card className="border-2 border-blue-200 rounded-xl">
                  <CardHeader className="pb-4">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-lg">Add Team Member</CardTitle>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowLoaderSelector(false)}
                        className="h-8 w-8 p-0"
                      >
                        <X className="h-5 w-5" />
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="pt-0">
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
                                <AvatarFallback>{getInitials(loader.name)}</AvatarFallback>
                              </Avatar>
                              <div className="flex-1 text-left">
                                <p className="font-medium">{loader.name}</p>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </ScrollArea>
                  </CardContent>
                </Card>
              )}

              {/* Desktop Dispatch Details */}
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                <div className="xl:col-span-2">
                  <Card className="bg-white border-0 shadow-sm rounded-xl">
                    <CardHeader className="pb-4">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-lg">Dispatch Details</CardTitle>
                        <Button variant="ghost" size="sm" onClick={() => setShowSnapshots(!showSnapshots)}>
                          <History className="h-4 w-4 mr-2" />
                          History
                        </Button>
                      </div>
                      <div className="text-lg text-gray-600 mt-4">
                        Total Tonnage: <span className="font-bold text-gray-900">{totalTonnage.toFixed(2)} tons</span>
                      </div>
                    </CardHeader>
                    <CardContent className="pt-0">
                      {/* Desktop Products Table */}
                      <div className="border rounded-lg overflow-hidden">
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[800px]">
                            <thead>
                              <tr className="bg-gradient-to-r from-gray-50 to-blue-50 border-b">
                                <th className="px-3 py-3 text-left font-medium text-gray-700 w-[20%]">Product</th>
                                <th className="px-3 py-3 text-left font-medium text-gray-700 w-[10%]">DO Qty</th>
                                <th className="px-3 py-3 text-left font-medium text-gray-700 w-[15%]">Loading Qty</th>
                                <th className="px-3 py-3 text-left font-medium text-gray-700 w-[15%]">Shift</th>
                                <th className="px-3 py-3 text-left font-medium text-gray-700 w-[20%]">Date</th>
                                <th className="px-3 py-3 text-left font-medium text-gray-700 w-[20%]">Tonnage</th>
                              </tr>
                            </thead>
                            <tbody>
                              {products.length > 0 ? (
                                products.map((product, idx) => (
                                  <tr key={product.id} className={idx < products.length - 1 ? "border-b" : ""}>
                                    <td className="px-3 py-3">
                                      <div className="font-medium text-gray-900 text-sm">{product.product.name}</div>
                                    </td>
                                    <td className="px-3 py-3">
                                      <div className="text-gray-600 bg-gray-50 px-2 py-2 rounded text-center text-sm">
                                        {product.originalQuantity}
                                      </div>
                                    </td>
                                    <td className="px-3 py-3">
                                      <Input
                                        type="number"
                                        value={product.actualQuantity}
                                        onChange={(e) =>
                                          handleQuantityChange(product.id, Number.parseInt(e.target.value) || 0)
                                        }
                                        className={`w-full max-w-[100px] text-center text-sm ${
                                          product.actualQuantity !== product.originalQuantity
                                            ? product.actualQuantity > product.originalQuantity
                                              ? "border-orange-300 bg-orange-50"
                                              : "border-red-300 bg-red-50"
                                            : "border-green-300 bg-green-50"
                                        }`}
                                        min="0"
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
                                      <Input
                                        type="date"
                                        value={product.selectedDate || ""}
                                        onChange={(e) => handleProductDateChange(product.id, e.target.value)}
                                        className="w-full max-w-[140px] text-sm"
                                      />
                                    </td>
                                    <td className="px-3 py-3">
                                      <div className="font-medium text-gray-900 text-sm">
                                        {(product.actualQuantity * product.product.unit_weight).toFixed(1)}
                                      </div>
                                    </td>
                                  </tr>
                                ))
                              ) : (
                                <tr>
                                  <td colSpan={6} className="px-3 py-8 text-center text-gray-500">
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
                            <div className="w-4 h-4 bg-green-50 border border-green-300 rounded"></div>
                            <span>Match</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="w-4 h-4 bg-red-50 border border-red-300 rounded"></div>
                            <span>Less</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="w-4 h-4 bg-orange-50 border border-orange-300 rounded"></div>
                            <span>More</span>
                          </div>
                        </div>

                        {/* Validation Message */}
                        {!canTakeSnapshot && (
                          <div className="mt-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
                            <p className="text-sm text-yellow-700">
                              Please select shift and date for all products before taking a snapshot.
                            </p>
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </div>

                {/* Desktop Sidebar */}
                <div className="space-y-6">
                  {/* Desktop Snapshots History */}
                  {showSnapshots && snapshots.length > 0 && (
                    <Card className="bg-white border-0 shadow-sm rounded-xl">
                      <CardHeader className="pb-4">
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
                                          {product.quantity} (
                                          {(product.quantity * product.product.unit_weight).toFixed(1)}t)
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
                                    .reduce((sum, p) => sum + p.quantity * p.product.unit_weight, 0)
                                    .toFixed(1)}{" "}
                                  tons
                                </div>
                              </div>
                            ))}
                          </div>
                        </ScrollArea>
                      </CardContent>
                    </Card>
                  )}

                  {/* Desktop Remark */}
                  <Card className="bg-white border-0 shadow-sm rounded-xl">
                    <CardHeader className="pb-4">
                      <CardTitle className="text-lg">Remarks</CardTitle>
                    </CardHeader>
                    <CardContent className="pt-0">
                      <Textarea
                        id="remark"
                        value={remark}
                        onChange={(e) => setRemark(e.target.value)}
                        placeholder="Add any remarks here..."
                        className="min-h-[100px]"
                      />
                    </CardContent>
                  </Card>

                  {/* Desktop Action Buttons */}
                  <div className="space-y-3">
                    <Dialog open={showSnapshotConfirm} onOpenChange={setShowSnapshotConfirm}>
                      <DialogTrigger asChild>
                        <Button
                          variant="secondary"
                          className={`w-full ${
                            canTakeSnapshot
                              ? "bg-gradient-to-r from-amber-100 to-yellow-100 text-amber-700 hover:from-amber-200 hover:to-yellow-200"
                              : "bg-gray-100 text-gray-400 cursor-not-allowed"
                          }`}
                          disabled={!canTakeSnapshot}
                        >
                          <Camera className="h-4 w-4 mr-2" />
                          Take Snapshot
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
                            <p>Taking snapshot at present time with individual product settings</p>
                          </div>
                          <div className="bg-gray-50 rounded-lg p-3">
                            <div className="text-sm font-medium mb-2">Current Quantities:</div>
                            <div className="space-y-1 max-h-40 overflow-y-auto">
                              {products.map((product) => (
                                <div key={product.id} className="flex justify-between text-sm">
                                  <span>{product.product.name}</span>
                                  <div className="text-right">
                                    <span className="font-medium">{product.actualQuantity}</span>
                                    <div className="text-xs text-gray-500">
                                      {shifts.find((s) => s.id.toString() === product.selectedShift)?.name} |{" "}
                                      {product.selectedDate}
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                            <div className="text-sm font-medium mt-2 pt-2 border-t">
                              Total: {totalTonnage.toFixed(2)} tons
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <Button variant="outline" onClick={() => setShowSnapshotConfirm(false)} className="flex-1">
                              Cancel
                            </Button>
                            <Button
                              onClick={handleTakeSnapshot}
                              disabled={isTakingSnapshot}
                              className="flex-1 bg-gradient-to-r from-amber-500 to-yellow-600 hover:from-amber-600 hover:to-yellow-700"
                            >
                              {isTakingSnapshot ? "Taking..." : "Confirm"}
                            </Button>
                          </div>
                        </div>
                      </DialogContent>
                    </Dialog>

                    <Button
                      variant="outline"
                      className="w-full bg-transparent"
                      onClick={handleSubmit}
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
      </div>
    </div>
  )
}

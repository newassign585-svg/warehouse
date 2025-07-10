"use client"

import { useEffect, useState, useCallback } from "react"
import { useSearchParams } from "next/navigation"
import { Plus, Users, X, Camera, History } from "lucide-react"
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
        {/* Mobile Header with Timer */}
        <div className="bg-white border-b border-gray-200 shadow-sm md:hidden">
          <div className="flex items-center justify-between px-2 sm:px-4 py-3 ml-12 sm:ml-16">
            <div className="flex items-center gap-3">
              <div>
                <h1 className="text-lg font-bold text-gray-900">Loading Task</h1>
                <p className="text-xs text-gray-500">{do_master?.do_number}</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {/* Timer Display in Header */}
              <div className="bg-gradient-to-r from-blue-100 to-indigo-100 px-3 py-2 rounded-xl">
                <div className="text-center">
                  <p className="text-xs text-blue-700 font-medium">Elapsed</p>
                  <p className="text-sm font-bold text-blue-800">{elapsedTime}</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* MOBILE LAYOUT */}
        <div className="md:hidden p-2 sm:p-3 space-y-3 sm:space-y-4">
          {/* Compact Info Cards */}
          <div className="grid grid-cols-2 gap-2 sm:gap-3">
            <Card className="bg-white border-0 shadow-sm rounded-xl">
              <CardContent className="p-3">
                <Label className="text-xs text-gray-500">Date</Label>
                <p className="text-sm font-semibold text-gray-900">
                  {new Date(loading_date).toLocaleDateString("en-US", {
                    day: "numeric",
                    month: "short",
                  })}
                </p>
              </CardContent>
            </Card>
            <Card className="bg-white border-0 shadow-sm rounded-xl">
              <CardContent className="p-3">
                <Label className="text-xs text-gray-500">Vehicle</Label>
                <p className="text-sm font-semibold text-gray-900">{do_master?.vehicle_no || "N/A"}</p>
              </CardContent>
            </Card>
          </div>

          {/* Status and Team Section */}
          <Card className="bg-white border-0 shadow-sm rounded-xl">
            <CardContent className="p-3 space-y-3">
              <div className="flex items-center justify-between">
                <Badge className="bg-gradient-to-r from-yellow-100 to-amber-100 text-yellow-700 border-0">
                  In Progress
                </Badge>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs bg-transparent"
                  onClick={handleOpenLoaderSelector}
                >
                  <Plus className="h-3 w-3 mr-1" /> Add Member
                </Button>
              </div>

              {/* Team Members */}
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <Users className="h-4 w-4 text-gray-600" />
                  <Label className="text-sm font-medium">Team ({assignedLoaders.length})</Label>
                </div>
                {assignedLoaders.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {assignedLoaders.map((assignment) => (
                      <Badge
                        key={assignment.loader_id}
                        variant="secondary"
                        className="flex items-center gap-2 px-2 py-1"
                      >
                        <Avatar className="h-4 w-4">
                          <AvatarFallback className="text-xs">{getInitials(assignment.loader.name)}</AvatarFallback>
                        </Avatar>
                        <span className="text-xs">{assignment.loader.name}</span>
                        <button
                          onClick={() => removeLoaderFromTask(assignment.loader_id)}
                          className="ml-1 hover:bg-gray-200 rounded-full p-0.5"
                          title="Remove from team"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-gray-500 italic">No team members assigned</p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Loader Selector Modal */}
          {showLoaderSelector && (
            <Card className="border-2 border-blue-200 rounded-xl">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm">Add Team Member</CardTitle>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowLoaderSelector(false)}
                    className="h-6 w-6 p-0"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                <ScrollArea className="h-40">
                  {loadersLoading ? (
                    <div className="flex items-center justify-center p-4">
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
                      <span className="ml-2 text-sm text-gray-600">Loading...</span>
                    </div>
                  ) : availableLoaders.length === 0 ? (
                    <p className="text-sm text-gray-500 text-center p-4">No additional members available</p>
                  ) : (
                    <div className="space-y-2">
                      {availableLoaders.map((loader) => (
                        <button
                          key={loader.id}
                          onClick={() => addLoaderToTask(loader)}
                          className="w-full flex items-center gap-3 p-2 hover:bg-gray-50 rounded-lg transition-colors"
                        >
                          <Avatar className="h-6 w-6">
                            <AvatarFallback className="text-xs">{getInitials(loader.name)}</AvatarFallback>
                          </Avatar>
                          <div className="flex-1 text-left">
                            <p className="text-sm font-medium">{loader.name}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </ScrollArea>
              </CardContent>
            </Card>
          )}

          {/* Dispatch Details */}
          <Card className="bg-white border-0 shadow-sm rounded-xl">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Dispatch Details</CardTitle>
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowSnapshots(!showSnapshots)}
                    className="h-7 text-xs"
                  >
                    <History className="h-3 w-3 mr-1" />
                    History
                  </Button>
                </div>
              </div>
              <div className="text-sm text-gray-600 mt-2">
                Total Tonnage: <span className="font-semibold text-gray-900">{totalTonnage.toFixed(2)} tons</span>
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              {/* Products Table */}
              <div className="border rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm min-w-[500px]">
                    <thead>
                      <tr className="bg-gradient-to-r from-gray-50 to-blue-50 border-b">
                        <th className="px-2 py-2 text-left font-medium text-gray-700 text-xs w-[30%]">Product</th>
                        <th className="px-1 py-2 text-left font-medium text-gray-700 text-xs w-[12%]">DO</th>
                        <th className="px-1 py-2 text-left font-medium text-gray-700 text-xs w-[15%]">Qty</th>
                        <th className="px-1 py-2 text-left font-medium text-gray-700 text-xs w-[20%]">Shift</th>
                        <th className="px-1 py-2 text-left font-medium text-gray-700 text-xs w-[23%]">Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {products.length > 0 ? (
                        products.map((product, idx) => (
                          <tr key={product.id} className={idx < products.length - 1 ? "border-b" : ""}>
                            <td className="px-2 py-3">
                              <div className="text-xs font-medium text-gray-900 leading-tight">
                                {product.product.name}
                              </div>
                            </td>
                            <td className="px-1 py-3">
                              <div className="text-xs text-gray-600 bg-gray-50 px-1 py-1 rounded text-center">
                                {product.originalQuantity}
                              </div>
                            </td>
                            <td className="px-1 py-3">
                              <Input
                                type="number"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                value={product.actualQuantity}
                                onChange={(e) => handleQuantityChange(product.id, Number.parseInt(e.target.value) || 0)}
                                className={`h-7 text-xs w-12 text-center rounded ${
                                  product.actualQuantity !== product.originalQuantity
                                    ? product.actualQuantity > product.originalQuantity
                                      ? "border-orange-300 bg-orange-50"
                                      : "border-red-300 bg-red-50"
                                    : "border-green-300 bg-green-50"
                                }`}
                                min="0"
                                step="1"
                                autoComplete="off"
                                onFocus={(e) => e.target.select()}
                              />
                            </td>
                            <td className="px-1 py-3">
                              <Select
                                value={product.selectedShift || ""}
                                onValueChange={(value) => handleProductShiftChange(product.id, value)}
                              >
                                <SelectTrigger className="h-7 w-16 text-xs">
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
                            <td className="px-1 py-3">
                              <Input
                                type="date"
                                value={product.selectedDate || ""}
                                onChange={(e) => handleProductDateChange(product.id, e.target.value)}
                                className="h-7 w-20 text-xs"
                              />
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="px-2 py-4 text-center text-gray-500 text-sm">
                            No products found
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Scroll indicator for mobile */}
                <div className="md:hidden text-center py-1 bg-gray-50 border-t">
                  <p className="text-xs text-gray-500">← Swipe to scroll →</p>
                </div>
              </div>

              {/* Legend */}
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-gray-500">
                <div className="flex items-center gap-1">
                  <div className="w-3 h-3 bg-green-50 border border-green-300 rounded"></div>
                  <span>Match</span>
                </div>
                <div className="flex items-center gap-1">
                  <div className="w-3 h-3 bg-red-50 border border-red-300 rounded"></div>
                  <span>Less</span>
                </div>
                <div className="flex items-center gap-1">
                  <div className="w-3 h-3 bg-orange-50 border border-orange-300 rounded"></div>
                  <span>More</span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Snapshots History */}
          {showSnapshots && snapshots.length > 0 && (
            <Card className="bg-white border-0 shadow-sm rounded-xl">
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <History className="h-4 w-4" />
                  Snapshot History
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <ScrollArea className="h-48 sm:h-60">
                  <div className="space-y-3">
                    {snapshots.map((snapshot, idx) => (
                      <div key={snapshot.id} className="border rounded-lg p-3 bg-gray-50">
                        <div className="flex items-center justify-between mb-2">
                          <div className="text-sm font-medium text-gray-900">Snapshot #{snapshots.length - idx}</div>
                          <div className="text-xs text-gray-500">
                            {new Date(snapshot.snapshot_time).toLocaleString()}
                          </div>
                        </div>
                        {snapshot.shift && (
                          <div className="text-xs text-blue-600 mb-2">Shift: {snapshot.shift.name}</div>
                        )}
                        <div className="space-y-1">
                          {snapshot.products.map((product) => (
                            <div key={product.product_id} className="flex justify-between text-sm">
                              <span className="text-gray-700">{product.product.name}</span>
                              <div className="text-right">
                                <span className="font-medium">
                                  {product.quantity} ({(product.quantity * product.product.unit_weight).toFixed(1)}t)
                                </span>
                                <div className="text-xs text-gray-500">
                                  {new Date(product.snapshot_date).toLocaleDateString()}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="text-xs text-gray-600 mt-2 pt-2 border-t">
                          Total:{" "}
                          {snapshot.products.reduce((sum, p) => sum + p.quantity * p.product.unit_weight, 0).toFixed(1)}{" "}
                          tons
                        </div>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>
          )}

          {/* Remark */}
          <Card className="bg-white border-0 shadow-sm rounded-xl">
            <CardContent className="p-3">
              <Label htmlFor="remark" className="text-sm font-medium">
                Remark
              </Label>
              <Textarea
                id="remark"
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder="Add any remarks here..."
                className="min-h-[60px] mt-2"
              />
            </CardContent>
          </Card>

          {/* Action Buttons */}
          <div className="flex flex-col gap-2 pb-4">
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
              <DialogContent className="w-[90vw] sm:w-[95vw] max-w-md mx-auto rounded-2xl">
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
                    <div className="text-sm font-medium mt-2 pt-2 border-t">Total: {totalTonnage.toFixed(2)} tons</div>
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

            <Button variant="outline" className="w-full bg-transparent" onClick={handleSubmit} disabled={isSubmitting}>
              {isSubmitting ? "Submitting..." : "Submit Task"}
            </Button>

            <Link href="/dashboard" className="w-full">
              <Button className="w-full bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700">
                Complete & Return
              </Button>
            </Link>
          </div>
        </div>

        {/* DESKTOP LAYOUT */}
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

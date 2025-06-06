"use client"

import { useEffect, useState, useCallback } from "react"
import { useSearchParams } from "next/navigation"
import { ArrowLeft, Plus, Edit, Clock, Users, X, User } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import { supabase } from "@/lib/supabaseClient"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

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

  const [remark, setRemark] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isTakingSnapshot, setIsTakingSnapshot] = useState(false)

  const router = useRouter()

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
        do_master:do_id (
          id,
          do_number,
          vehicle_no
        )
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
        product (
          name,
          unit_weight
        )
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
        product: Array.isArray(row.product) ? row.product[0] : row.product,
      }))

      setProducts(initialProducts)
    }

    setLoading(false)
  }, [taskId])

  useEffect(() => {
    fetchLoadingDetails()
  }, [fetchLoadingDetails])

  // Fetch assigned loaders
  const fetchAssignedLoaders = useCallback(async () => {
    if (!taskId) return

    const { data, error } = await supabase
      .from("loading_task_loaders")
      .select(`
        loader_id,
        assigned_at,
        loader:loaders (
          id,
          name,
          is_active
        )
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
          `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`,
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

  // Calculate total tonnage
  const totalTonnage = products.reduce((total, product) => {
    return total + product.actualQuantity * product.product.unit_weight
  }, 0)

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

  // Handle taking snapshot
  const handleTakeSnapshot = async () => {
    if (!taskData?.id) {
      toast.error("No task data available")
      return
    }

    setIsTakingSnapshot(true)

    try {
      const snapshotData = products.map((product) => ({
        loading_task_id: taskData.id,
        product_id: Number(product.id),
        quantity: product.actualQuantity,
        snapshot_time: new Date().toISOString(),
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
    } catch (error) {
      console.error("Unexpected snapshot error:", error)
      toast.error("Unexpected Error", {
        description: "An unexpected error occurred while taking snapshot",
      })
    } finally {
      setIsTakingSnapshot(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading task data...</p>
        </div>
      </div>
    )
  }

  if (!taskData) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <p className="text-gray-600">Task not found</p>
          <Link href="/dashboard" className="text-blue-600 hover:underline mt-2 inline-block">
            Return to Dashboard
          </Link>
        </div>
      </div>
    )
  }

  const { loading_date, planned_start_time, do_master } = taskData

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="relative max-w-4xl mx-auto p-2 sm:p-4">
        <div className="absolute -top-16 left-1/2 -translate-x-1/2">
          <div className="flex items-center justify-center w-16 h-16 rounded-full border-2 border-gray-300 bg-white">
            <span className="text-xl font-medium text-gray-700">2.2</span>
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-lg shadow-sm">
          <div className="flex items-center justify-between border-b border-gray-200 px-3 sm:px-6 py-4">
            <div className="flex items-center gap-2">
              <Link href="/dashboard" className="text-gray-500 hover:text-gray-700 sm:hidden">
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <h1 className="text-lg sm:text-xl font-semibold text-gray-900">Loading Task</h1>
            </div>
            <div className="flex items-center gap-4">
              <Link href="/account" className="text-blue-500 hover:text-blue-700">
                <User className="h-5 w-5" />
              </Link>
            </div>
          </div>

          <div className="p-3 sm:p-6 space-y-4 sm:space-y-6">
            {/* Info Section */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-4">
              <div>
                <Label className="text-xs text-gray-500">Date</Label>
                <p className="text-sm font-medium">
                  {new Date(loading_date).toLocaleDateString("en-US", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </p>
              </div>
              <div>
                <Label className="text-xs text-gray-500">Start Time</Label>
                <div className="flex items-center gap-1">
                  <p className="text-sm font-medium">
                    {new Date(planned_start_time).toLocaleTimeString("en-US", {
                      hour: "numeric",
                      minute: "2-digit",
                      hour12: true,
                    })}
                  </p>
                  <Clock className="h-3.5 w-3.5 text-blue-500" />
                </div>
              </div>
              <div>
                <Label className="text-xs text-gray-500">DO No</Label>
                <div className="flex items-center gap-1">
                  <p className="text-sm font-medium">{do_master?.do_number}</p>
                  <Edit className="h-3.5 w-3.5 text-gray-500" />
                </div>
              </div>
              <div>
                <Label className="text-xs text-gray-500">Vehicle No</Label>
                <div className="flex items-center gap-1">
                  <p className="text-sm font-medium">{do_master?.vehicle_no || "N/A"}</p>
                  <Edit className="h-3.5 w-3.5 text-gray-500" />
                </div>
              </div>
              <div>
                <Label className="text-xs text-gray-500">Status</Label>
                <Badge variant="outline" className="bg-yellow-50 text-yellow-700 border-yellow-200 mt-1">
                  In progress
                </Badge>
              </div>
              <div className="flex items-end">
                <Button variant="outline" size="sm" className="text-xs h-7 gap-1" onClick={handleOpenLoaderSelector}>
                  <Plus className="h-3.5 w-3.5" /> Add member
                </Button>
              </div>
            </div>

            {/* Team Members Section */}
            <div>
              <div className="flex items-center gap-2 mb-3">
                <Users className="h-4 w-4 text-gray-600" />
                <Label className="text-sm font-medium">Team Members ({assignedLoaders.length})</Label>
              </div>

              {assignedLoaders.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {assignedLoaders.map((assignment) => (
                    <Badge
                      key={assignment.loader_id}
                      variant="secondary"
                      className="flex items-center gap-2 px-3 py-1.5"
                    >
                      <Avatar className="h-5 w-5">
                        <AvatarFallback className="text-xs">{getInitials(assignment.loader.name)}</AvatarFallback>
                      </Avatar>
                      <span className="text-sm">{assignment.loader.name}</span>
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
                <p className="text-sm text-gray-500 italic">No team members assigned yet</p>
              )}

              {/* Loader Selector Modal */}
              {showLoaderSelector && (
                <Card className="mt-3 border-2 border-blue-200">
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
                    <ScrollArea className="h-48">
                      {loadersLoading ? (
                        <div className="flex items-center justify-center p-4">
                          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
                          <span className="ml-2 text-sm text-gray-600">Loading available members...</span>
                        </div>
                      ) : availableLoaders.length === 0 ? (
                        <p className="text-sm text-gray-500 text-center p-4">No additional team members available</p>
                      ) : (
                        <div className="space-y-2">
                          {availableLoaders.map((loader) => (
                            <button
                              key={loader.id}
                              onClick={() => addLoaderToTask(loader)}
                              className="w-full flex items-center gap-3 p-2 hover:bg-gray-50 rounded-lg transition-colors"
                            >
                              <Avatar className="h-8 w-8">
                                <AvatarFallback className="text-sm">{getInitials(loader.name)}</AvatarFallback>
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
            </div>

            {/* Dispatch Details */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-2 gap-2">
              <h2 className="text-base font-medium">Dispatch Details</h2>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                <div className="text-sm text-gray-600">
                  Total Tonnage: <span className="font-semibold text-gray-900">{totalTonnage.toFixed(2)} tons</span>
                </div>
                <Button variant="ghost" size="sm" className="h-7 text-xs text-blue-600 self-start sm:self-auto">
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add row
                </Button>
              </div>
            </div>
            <div className="border rounded-md overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 border-b">
                      <th className="px-3 py-2 text-left font-medium text-gray-500">Product</th>
                      <th className="px-3 py-2 text-left font-medium text-gray-500">DO Qty</th>
                      <th className="px-3 py-2 text-left font-medium text-gray-500">Loading Qty</th>
                      <th className="px-3 py-2 text-left font-medium text-gray-500">Unit</th>
                      <th className="px-3 py-2 text-left font-medium text-gray-500">Tonnage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.length > 0 ? (
                      products.map((product, idx) => (
                        <tr key={product.id} className={idx < products.length - 1 ? "border-b" : ""}>
                          <td className="px-3 py-2">
                            <div className="text-sm font-medium">{product.product.name}</div>
                          </td>
                          <td className="px-3 py-2">
                            <div className="text-sm text-gray-600 bg-gray-50 px-2 py-1 rounded text-center min-w-[60px]">
                              {product.originalQuantity}
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <Input
                              type="number"
                              value={product.actualQuantity}
                              onChange={(e) => handleQuantityChange(product.id, Number.parseInt(e.target.value) || 0)}
                              className={`h-8 text-sm w-20 text-center ${
                                product.actualQuantity !== product.originalQuantity
                                  ? product.actualQuantity > product.originalQuantity
                                    ? "border-orange-300 bg-orange-50"
                                    : "border-red-300 bg-red-50"
                                  : "border-green-300 bg-green-50"
                              }`}
                              min="0"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <div className="text-sm text-gray-600">Box</div>
                          </td>
                          <td className="px-3 py-2">
                            <div className="text-sm font-medium">
                              {(product.actualQuantity * product.product.unit_weight).toFixed(2)}
                            </div>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={5} className="px-3 py-4 text-center text-gray-500">
                          No products found
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Legend */}
            <div className="mt-2 flex flex-wrap items-center gap-2 sm:gap-4 text-xs text-gray-500">
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 bg-green-50 border border-green-300 rounded"></div>
                <span>Matches DO</span>
              </div>
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 bg-red-50 border border-red-300 rounded"></div>
                <span>Less than DO</span>
              </div>
              <div className="flex items-center gap-1">
                <div className="w-3 h-3 bg-orange-50 border border-orange-300 rounded"></div>
                <span>More than DO</span>
              </div>
            </div>

            {/* Timer Display */}
            <div className="bg-blue-50 border border-blue-100 rounded-md p-3 flex items-center justify-center">
              <div className="text-center">
                <p className="text-sm text-blue-700 mb-1">Elapsed Time</p>
                <p className="text-2xl font-bold text-blue-800">{elapsedTime}</p>
              </div>
            </div>

            {/* Remark */}
            <div>
              <Label htmlFor="remark">Remark</Label>
              <Textarea
                id="remark"
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                placeholder="Add any remarks here..."
                className="min-h-[80px]"
              />
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row justify-center gap-2 sm:gap-4 pt-2">
              <Button
                variant="secondary"
                className="w-full sm:w-32"
                onClick={handleTakeSnapshot}
                disabled={isTakingSnapshot || products.length === 0}
              >
                {isTakingSnapshot ? "Taking..." : "Take Snapshot"}
              </Button>
              <Button variant="outline" className="w-full sm:w-28" onClick={handleSubmit} disabled={isSubmitting}>
                {isSubmitting ? "Submitting..." : "Submit"}
              </Button>
              <Link href="/dashboard" className="w-full sm:w-auto">
                <Button className="w-full sm:w-28">Complete</Button>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

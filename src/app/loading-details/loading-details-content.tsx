"use client"
import type React from "react"
import { useEffect, useState, useCallback } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import {
  ArrowLeft,
  Edit,
  Package,
  CheckCircle,
  AlertCircle,
  Clock,
  PlayCircle,
  TrendingUp,
  TrendingDown,
  Users,
  UserPlus,
  UserX,
  FileText,
  MapPin
} from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { supabase } from "@/lib/supabaseClient"
import { useUser } from "@/lib/user-context"

// Database response types (what Supabase actually returns)
interface SupabaseLoadingTaskResponse {
  id: number
  loading_date: string
  planned_start_time: string
  planned_end_time: string
  bay_number: string | null
  invoice_number: string | null
  description: string | null
  is_active: boolean
  do_master: {
    id: number
    do_number: string
    vehicle_no: string
    do_date: string
  }[] // Supabase returns this as an array
}

interface SupabaseDoProductResponse {
  id: number
  quantity: number
  product: {
    id: number
    name: string
    unit_weight: number
    unit: string // Added unit
  }[] // Supabase returns this as an array
}

interface SupabaseSnapshotResponse {
  id: number
  snapshot_time: string
  product_id: number
  quantity: number
  snapshot_date: string // Added snapshot_date
  product: {
    name: string
    unit_weight: number
    unit: string // Added unit
  }[] // Supabase returns this as an array
  shifts: {
    name: string
  }[] // Added shifts for shift name
}

interface SupabaseAssignedLoaderResponse {
  loader_id: number
  assigned_at: string
  unassigned_at: string | null // Added unassigned_at
  status: string // Added status
  loader: {
    id: number
    name: string
    is_active: boolean
  }[] // Supabase returns this as an array
}

// Application types (what we use in the component)
interface LoadingTaskData {
  id: number
  loading_date: string
  planned_start_time: string
  planned_end_time: string
  bay_number: string | null
  invoice_number: string | null
  is_active: boolean
  description: string | null   // vehicle number for simple tasks
  do_master: {
    id: number
    do_number: string
    vehicle_no: string
    do_date: string
  } | null  // null for simple (no-DO) tasks
}

interface ProductData {
  id: number
  product: {
    id: number
    name: string
    unit_weight: number
    unit: string // Added unit
  }
  do_quantity: number
  actual_quantity: number | null
  tonnage_do: number
  tonnage_actual: number
}

interface SubmissionData {
  id: number
  submit_time: string
  remark: string | null
}

interface TimingAnalysis {
  status: "early" | "on-time" | "late"
  timeDifference: string
  minutesDifference: number
}

// New interfaces for grouped product snapshots
interface IndividualSnapshotEntry {
  snapshot_id: number
  time: string
  quantity: number
  date: string
  shift: string
}

interface ProductSnapshotsGroup {
  product_id: number
  product_name: string
  unit: string
  snapshots: IndividualSnapshotEntry[]
}

interface AssignedLoader {
  loader_id: number
  assigned_at: string
  unassigned_at: string | null // Added unassigned_at
  status: string // Added status
  loader: {
    id: number
    name: string
    is_active: boolean
  }
}

// Simple task submission product (from loading_task_submission_products)
interface SimpleProductEntry {
  product_id: number
  quantity: number
  product_name: string
  unit: string
  unit_weight: number
}

export default function LoadingDetailsContent() {
  const { isWareHouseIncharge, isViewer } = useUser()
  const router = useRouter()
  const [taskData, setTaskData] = useState<LoadingTaskData | null>(null)
  const [products, setProducts] = useState<ProductData[]>([])
  const [simpleProducts, setSimpleProducts] = useState<SimpleProductEntry[]>([])
  const [submission, setSubmission] = useState<SubmissionData | null>(null)
  const [timingAnalysis, setTimingAnalysis] = useState<TimingAnalysis | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [productSnapshots, setProductSnapshots] = useState<ProductSnapshotsGroup[]>([]) // Changed from 'snapshots'
  const [showSnapshots, setShowSnapshots] = useState(false)
  const [assignedLoaders, setAssignedLoaders] = useState<AssignedLoader[]>([])
  const [showSubmissionSummary, setShowSubmissionSummary] = useState(false) // New state for submission summary visibility

  // Detect if this is an unloading task (description starts with "UNLOADING:")
  const isUnloadingTask = !taskData?.do_master && typeof taskData?.description === 'string' && taskData.description.startsWith('UNLOADING:')
  const taskTypeLabel = isUnloadingTask ? 'Unloading' : 'Loading'

  const searchParams = useSearchParams()
  const taskId = searchParams.get("id")

  const fetchLoadingDetails = useCallback(async () => {
    try {
      setLoading(true)

      // Fetch loading task with DO master data
      const { data: task, error: taskError } = await supabase
        .from("loading_tasks")
        .select(
          `
          id,
          loading_date,
          planned_start_time,
          planned_end_time,
          bay_number,
          invoice_number,
          description,
          is_active,
          do_master:do_id (
            id,
            do_number,
            vehicle_no,
            do_date
          )
        `,
      )
      .eq("id", taskId)
      .single()

      if (taskError) {
        throw new Error(taskError.message)
      }
      if (!task) {
        throw new Error("Loading task not found")
      }

      const taskResponse = task as SupabaseLoadingTaskResponse
      // Handle both array and single object responses from Supabase
      // do_master can be null for simple tasks (no delivery order)
      let doMaster: LoadingTaskData["do_master"] = null
      if (Array.isArray(taskResponse.do_master)) {
        if (taskResponse.do_master.length > 0) {
          doMaster = taskResponse.do_master[0]
        }
      } else if (taskResponse.do_master) {
        doMaster = taskResponse.do_master
      }

      const validatedTask: LoadingTaskData = {
        id: taskResponse.id,
        loading_date: taskResponse.loading_date,
        planned_start_time: taskResponse.planned_start_time,
        planned_end_time: taskResponse.planned_end_time,
        bay_number: taskResponse.bay_number,
        invoice_number: taskResponse.invoice_number,
        description: taskResponse.description,
        is_active: taskResponse.is_active,
        do_master: doMaster,
      }
      setTaskData(validatedTask)

      // Fetch DO products (original quantities) — only if DO master exists
      const validDoProducts: ProductData[] = []
      if (doMaster) {
        const { data: doProducts, error: doProductsError } = await supabase
          .from("do_master_products")
          .select(
            `
        id,
        quantity,
        product (
          id,
          name,
          unit_weight,
          unit
        )
      `,
          )
          .eq("do_master_id", doMaster.id)

        if (doProductsError) {
          throw new Error(doProductsError.message)
        }

        // Validate and transform DO products
        const transformed: ProductData[] =
          (doProducts as SupabaseDoProductResponse[])
            ?.filter((doProduct) => {
              if (Array.isArray(doProduct.product)) {
                return doProduct.product.length > 0
              }
              return doProduct.product != null
            })
            .map((doProduct) => {
              const product = Array.isArray(doProduct.product) ? doProduct.product[0] : doProduct.product
              return {
                id: doProduct.id,
                product: product,
                do_quantity: doProduct.quantity,
                actual_quantity: null,
                tonnage_do: doProduct.quantity * product.unit_weight / 1000,
                tonnage_actual: 0,
              }
            }) || []
        validDoProducts.push(...transformed)
      }

      // Fetch submission data if exists
      const { data: submissionData, error: submissionError } = await supabase
        .from("loading_task_submissions")
        .select(
          `
      id,
      submit_time,
      remark
    `,
        )
        .eq("loading_task_id", taskId)
        .single()

      // Don't throw error if no submission found
      if (!submissionError && submissionData) {
        setSubmission(submissionData)

        // Analyze timing: for simple tasks use planned_start → planned_end
        const timing = analyzeSubmissionTiming(submissionData.submit_time, validatedTask.planned_end_time)
        setTimingAnalysis(timing)

        // Fetch actual quantities from submission using product.id
        const { data: submissionProducts, error: submissionProductsError } = await supabase
          .from("loading_task_submission_products")
          .select(
            `
        product_id,
        quantity,
        product:product_id (
          name,
          unit,
          unit_weight
        )
      `,
          )
          .eq("loading_task_submission_id", submissionData.id)

        if (!submissionProductsError && submissionProducts && submissionProducts.length > 0) {
          if (doMaster) {
            // DO task: Combine DO products with actual quantities using product.id
            const combinedProducts = validDoProducts.map((doProduct) => {
              const actualProduct = submissionProducts.find((sp) => sp.product_id === doProduct.product.id)
              const actualQuantity = actualProduct ? actualProduct.quantity : null
              return {
                ...doProduct,
                actual_quantity: actualQuantity,
                tonnage_actual: actualQuantity ? actualQuantity * doProduct.product.unit_weight / 1000 : 0,
              }
            })
            setProducts(combinedProducts)
          } else {
            // Simple task: display submission products directly
            const simpleEntries: SimpleProductEntry[] = submissionProducts.map((sp) => {
              const prod = Array.isArray(sp.product) ? sp.product[0] : sp.product
              return {
                product_id: sp.product_id,
                quantity: sp.quantity,
                product_name: prod?.name ?? "Unknown",
                unit: prod?.unit ?? "",
                unit_weight: prod?.unit_weight ?? 0,
              }
            })
            setSimpleProducts(simpleEntries)
          }
        } else {
          if (doMaster) setProducts(validDoProducts)
        }
      } else {
        // No submission yet, just show DO quantities
        if (doMaster) setProducts(validDoProducts)
      }

      // Fetch snapshots and assigned loaders
      await Promise.all([fetchSnapshots(), fetchAssignedLoaders()])
    } catch (err) {
      console.error("Error in fetchLoadingDetails:", err)
      setError(err instanceof Error ? err.message : "Failed to fetch loading details")
    } finally {
      setLoading(false)
    }
  }, [taskId])

  useEffect(() => {
    if (!taskId) {
      setError("No task ID provided")
      setLoading(false)
      return
    }
    fetchLoadingDetails()
  }, [taskId, fetchLoadingDetails])

  const analyzeSubmissionTiming = (submissionTime: string, plannedEndTime: string): TimingAnalysis => {
    const submissionDate = new Date(submissionTime)
    const plannedEndDate = new Date(plannedEndTime)

    const diffMs = submissionDate.getTime() - plannedEndDate.getTime()
    const diffMinutes = Math.round(diffMs / (1000 * 60))

    let status: "early" | "on-time" | "late"
    let timeDifference: string

    if (diffMinutes < -5) {
      status = "early"
      const absDiff = Math.abs(diffMinutes)
      if (absDiff >= 60) {
        const hours = Math.floor(absDiff / 60)
        const mins = absDiff % 60
        timeDifference = `${hours}h ${mins}m early`
      } else {
        timeDifference = `${absDiff}m early`
      }
    } else if (diffMinutes <= 5) {
      status = "on-time"
      timeDifference = "On time"
    } else {
      status = "late"
      if (diffMinutes >= 60) {
        const hours = Math.floor(diffMinutes / 60)
        const mins = diffMinutes % 60
        timeDifference = `${hours}h ${mins}m late`
      } else {
        timeDifference = `${diffMinutes}m late`
      }
    }

    return { status, timeDifference, minutesDifference: diffMinutes }
  }

  const fetchSnapshots = async () => {
    if (!taskId) return
    const { data: snapshotData, error } = await supabase
      .from("loading_snapshots")
      .select(
        `
    id,
    snapshot_time,
    product_id,
    quantity,
    snapshot_date,
    product (name, unit_weight, unit),
    shifts (name)
  `,
      )
      .eq("loading_task_id", taskId)
      .order("snapshot_time", { ascending: true })

    if (error) {
      console.error("Snapshots fetch error:", error)
      return
    }

    // Group snapshots by product for rendering
    const groupedByProduct = new Map<number, ProductSnapshotsGroup>()
      ; (snapshotData as SupabaseSnapshotResponse[])?.forEach((item) => {
        const product = Array.isArray(item.product) ? item.product[0] : item.product
        const shift = Array.isArray(item.shifts) ? item.shifts[0] : item.shifts

        if (!groupedByProduct.has(item.product_id)) {
          groupedByProduct.set(item.product_id, {
            product_id: item.product_id,
            product_name: product?.name || "Unknown Product",
            unit: product?.unit || "Units", // Use product.unit or default
            snapshots: [],
          })
        }
        groupedByProduct.get(item.product_id)?.snapshots.push({
          snapshot_id: item.id,
          time: new Date(item.snapshot_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: true }),
          quantity: item.quantity,
          date: new Date(item.snapshot_date).toLocaleDateString("en-GB"), // DD/MM/YYYY format
          shift: shift?.name || "N/A",
        })
      })
    setProductSnapshots(Array.from(groupedByProduct.values()))
  }

  const fetchAssignedLoaders = async () => {
    if (!taskId) return
    const { data, error } = await supabase
      .from("loading_task_assignments")
      .select(
        `
    loader_id,
    assigned_at,
    unassigned_at,
    status,
    loader:loaders (
      id,
      name,
      is_active
    )
  `,
      )
      .eq("loading_task_id", taskId)
      .order("assigned_at", { ascending: true })

    if (error) {
      console.error("Error fetching assigned loaders:", error)
    } else {
      const validLoaders: AssignedLoader[] =
        (data as SupabaseAssignedLoaderResponse[])
          ?.filter((assignment) => {
            // Handle both array and single object responses
            if (Array.isArray(assignment.loader)) {
              return assignment.loader.length > 0
            }
            return assignment.loader != null
          })
          .map((assignment) => {
            const loader = Array.isArray(assignment.loader) ? assignment.loader[0] : assignment.loader
            return {
              loader_id: assignment.loader_id,
              assigned_at: assignment.assigned_at,
              unassigned_at: assignment.unassigned_at, // Pass unassigned_at
              status: assignment.status, // Pass status
              loader: loader,
            }
          }) || []
      setAssignedLoaders(validLoaders)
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

  const getQuantityStatus = (doQty: number, actualQty: number | null) => {
    if (actualQty === null) return "pending"
    if (actualQty === doQty) return "match"
    if (actualQty < doQty) return "shortage"
    return "excess"
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "match":
        return <Badge className="bg-green-100 text-green-800 hover:bg-green-100">Perfect Match</Badge>
      case "shortage":
        return <Badge className="bg-red-100 text-red-800 hover:bg-red-100">Shortage</Badge>
      case "excess":
        return <Badge className="bg-orange-100 text-orange-800 hover:bg-orange-100">Excess</Badge>
      default:
        return <Badge className="bg-gray-100 text-gray-800 hover:bg-gray-100">Pending</Badge>
    }
  }

  const getTimingBadge = (status: "early" | "on-time" | "late") => {
    switch (status) {
      case "early":
        return (
          <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100">
            <TrendingUp className="h-3 w-3 mr-1" />
            Early Completion
          </Badge>
        )
      case "on-time":
        return (
          <Badge className="bg-green-100 text-green-800 hover:bg-green-100">
            <CheckCircle className="h-3 w-3 mr-1" />
            On Time
          </Badge>
        )
      case "late":
        return (
          <Badge className="bg-red-100 text-red-800 hover:bg-red-100">
            <TrendingDown className="h-3 w-3 mr-1" />
            Late Submission
          </Badge>
        )
    }
  }

  // Helper function to render numerator/denominator with color and horizontal line
  const renderRatio = (numerator: number | null, denominator: number, unit: string) => {
    if (numerator === null) {
      return (
        <div className="flex flex-col items-center text-gray-500">
          <span>Pending</span>
          <div className="w-full border-b border-gray-300 my-1" /> {/* Horizontal line */}
          <span className="text-xs">
            {denominator} {unit}
          </span>
        </div>
      )
    }

    const isMatch = numerator === denominator
    const isExcess = numerator > denominator
    const isShortage = numerator < denominator

    let textColor = "text-gray-800"
    if (isMatch) textColor = "text-green-800"
    else if (isExcess) textColor = "text-orange-800"
    else if (isShortage) textColor = "text-red-800"

    return (
      <div className={`flex flex-col items-center ${textColor}`}>
        <span className="font-medium">{numerator}</span>
        <div className="w-full border-b border-gray-300 my-1" /> {/* Horizontal line */}
        <span className="text-xs text-gray-500">
          {denominator} {unit}
        </span>
      </div>
    )
  }

  const totalDoTonnage = products.reduce((sum, p) => sum + p.tonnage_do, 0)
  const totalActualTonnage = products.reduce((sum, p) => sum + p.tonnage_actual, 0)

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading details...</p>
        </div>
      </div>
    )
  }

  if (error || !taskData) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
          <p className="text-gray-600 mb-4">{error || "Loading task not found"}</p>
          <Link href="/dashboard" className="text-blue-600 hover:underline">
            Return to Dashboard
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-4xl mx-auto p-2 sm:p-4 pb-20 md:pb-4">
        <div className="bg-white border border-gray-200 rounded-lg shadow-sm">
          <div className="flex items-center justify-between border-b border-gray-200 px-4 sm:px-6 py-4">
            <div className="flex items-center gap-2">
              <Link href="/dashboard" className="text-gray-500 hover:text-gray-700">
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <h1 className="text-xl font-semibold text-gray-900 whitespace-nowrap">{taskTypeLabel} Details</h1>
              {/* {submission && (
              <Badge className="bg-green-100 text-green-800 hover:bg-green-100 ml-2">
                <CheckCircle className="h-3 w-3 mr-1" />
                Submitted
              </Badge>
            )} */}
            </div>
            <div className="flex items-center gap-4">
              <Link href="/account" className="text-blue-500 hover:text-blue-700">
                <UserIcon className="h-5 w-5" />
              </Link>
            </div>
          </div>
          <div className="p-3 sm:p-6">
            {/* Task Information */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 mb-6 sm:mb-8">
              <div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="text-gray-500 text-xs">DO Date</Label>
                    <p className="text-sm font-medium">
                      {taskData.do_master
                        ? new Date(taskData.do_master.do_date).toLocaleDateString("en-US", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })
                        : "—"}
                    </p>
                  </div>
                  <div>
                    <Label className="text-gray-500 text-xs">DO No</Label>
                    <p className="text-sm font-medium">{taskData.do_master?.do_number ?? "—"}</p>
                  </div>
                  <div>
                    <Label className="text-gray-500 text-xs">Loading Date</Label>
                    <p className="text-sm font-medium">
                      {new Date(taskData.loading_date).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                        timeZone: "Asia/Kolkata",
                      })}
                    </p>
                  </div>
                  <div>
                    <Label className="text-gray-500 text-xs">Vehicle No</Label>
                    <p className="text-sm font-medium">
                      {taskData.do_master?.vehicle_no ?? taskData.description ?? "—"}
                    </p>
                  </div>
                </div>
              </div>
              <div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="text-gray-500 text-xs">Start Time</Label>
                    <p className="text-sm font-medium">
                      {new Date(taskData.planned_start_time).toLocaleTimeString("en-IN", {
                        hour: "numeric",
                        minute: "2-digit",
                        hour12: true,
                        timeZone: "Asia/Kolkata",
                      })}
                    </p>
                  </div>
                  <div>
                    <Label className="text-gray-500 text-xs">Expected End</Label>
                    <p className="text-sm font-medium text-blue-700">
                      {new Date(taskData.planned_end_time).toLocaleTimeString("en-IN", {
                        hour: "numeric",
                        minute: "2-digit",
                        hour12: true,
                        timeZone: "Asia/Kolkata",
                      })}
                    </p>
                  </div>
                  {submission && (
                    <div>
                      <Label className="text-gray-500 text-xs">Actual End</Label>
                      <p className="text-sm font-medium text-green-700">
                        {new Date(submission.submit_time).toLocaleTimeString("en-IN", {
                          hour: "numeric",
                          minute: "2-digit",
                          hour12: true,
                          timeZone: "Asia/Kolkata",
                        })}
                      </p>
                    </div>
                  )}
                  <div>
                    <Label className="text-gray-500 text-xs">Status</Label>
                    <Badge
                      variant="outline"
                      className={
                        taskData.is_active
                          ? "bg-yellow-50 text-yellow-700 border-yellow-200"
                          : "bg-green-50 text-green-700 border-green-200"
                      }
                    >
                      {taskData.is_active ? "In Progress" : "Completed"}
                    </Badge>
                  </div>
                  <div>
                    <Label className="text-gray-500 text-xs">Bay No</Label>
                    <p className="text-sm font-medium">{taskData.bay_number ?? "—"}</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Team Members Section */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 mb-6 sm:mb-8">
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <Users className="h-4 w-4 text-gray-600" />
                  <Label className="text-gray-500 text-xs">Team Members ({assignedLoaders.length})</Label>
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
                        <div>
                          <span className="text-sm font-medium text-gray-700">{assignment.loader.name}</span>
                          <div className="text-xs text-gray-500">
                            {new Date(assignment.assigned_at).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}{" "}
                            {" - "}
                            {assignment.unassigned_at
                              ? new Date(assignment.unassigned_at).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                              : "Active"}
                            <span
                              className={`ml-1 px-1 py-0.5 rounded-full text-[10px] font-semibold ${assignment.status === "active"
                                ? "bg-green-100 text-green-700"
                                : "bg-gray-100 text-gray-600"
                                }`}
                            >
                              {/* {assignment.status.charAt(0).toUpperCase() + assignment.status.slice(1)} */}
                            </span>
                          </div>
                        </div>
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-gray-500 italic">No team members assigned</p>
                )}
              </div>
              <div></div> {/* This empty div keeps the layout consistent after removing Invoice Number */}
            </div>

            {/* Products Table */}
            <div className="mb-6 sm:mb-8">
              {/* ── Simple task view (no DO) ── */}
              {!taskData.do_master ? (
                <div>
                  <h2 className="text-lg font-medium flex items-center gap-2 mb-4">
                    <Package className="h-5 w-5" />
                    Products {isUnloadingTask ? 'Unloaded' : 'Loaded'}
                  </h2>
                  {simpleProducts.length > 0 ? (
                    <div className="border rounded-md overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b bg-gray-50">
                            <th className="px-4 py-3 text-left font-medium text-gray-500">Product</th>
                            <th className="px-4 py-3 text-center font-medium text-gray-500">Quantity</th>
                            <th className="px-4 py-3 text-center font-medium text-gray-500">Tonnage (T)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {simpleProducts.map((sp, index) => {
                            const tonnage = (sp.quantity * sp.unit_weight) / 1000
                            return (
                              <tr key={sp.product_id} className={index < simpleProducts.length - 1 ? "border-b hover:bg-gray-25" : "hover:bg-gray-25"}>
                                <td className="px-4 py-3 font-medium">{sp.product_name}</td>
                                <td className="px-4 py-3 text-center">{sp.quantity} {sp.unit}</td>
                                <td className="px-4 py-3 text-center text-green-700 font-semibold">{tonnage.toFixed(3)}</td>
                              </tr>
                            )
                          })}
                          {/* Totals row */}
                          <tr className="border-t bg-gray-50 font-semibold">
                            <td className="px-4 py-3 text-gray-700">Total</td>
                            <td className="px-4 py-3 text-center text-gray-700">
                              {simpleProducts.reduce((s, p) => s + p.quantity, 0)}
                            </td>
                            <td className="px-4 py-3 text-center text-green-700">
                              {simpleProducts.reduce((s, p) => s + (p.quantity * p.unit_weight) / 1000, 0).toFixed(3)} T
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-sm text-gray-500 italic">No product data saved for this task.</p>
                  )}
                </div>
              ) : (
                // ── DO-based task view ──
                <div>
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-4">
                    <h2 className="text-lg font-medium flex items-center gap-2 mb-2 sm:mb-0">
                      <Package className="h-5 w-5" />
                      Product Details
                    </h2>
                    <div className="bg-white/70 backdrop-blur-xl rounded-2xl p-4 shadow-xl border border-white/50">
                      <div className="space-y-2">
                        <div className="flex justify-between items-center text-sm">
                          <span className="text-gray-600">Loaded / Required:</span>
                          <span className="font-bold text-gray-900">
                            {submission && <span className="text-green-700">{totalActualTonnage.toFixed(2)} T</span>}
                            {!submission && <span className="text-gray-500">Pending</span>}
                            {" / "}
                            <span className="text-blue-700">{totalDoTonnage.toFixed(2)} T</span>
                          </span>
                        </div>
                        {submission && Math.abs(totalActualTonnage - totalDoTonnage) > 0.01 && (
                          <div className="flex justify-between items-center text-sm">
                            <span className="text-gray-600">Variance:</span>
                            <span
                              className={`font-bold ${totalActualTonnage > totalDoTonnage ? "text-orange-700" : "text-red-700"
                                }`}
                            >
                              {totalActualTonnage > totalDoTonnage ? "+" : ""}
                              {(totalActualTonnage - totalDoTonnage).toFixed(2)} T
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="border rounded-md overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b bg-gray-50">
                          <th className="px-4 py-3 text-left font-medium text-gray-500 w-[25%]">Product</th>
                          <th className="px-4 py-3 text-center font-medium text-gray-500 w-[25%]">
                            <div className="flex flex-col">
                              <span>Quantity</span>
                              <span className="text-xs text-gray-600 font-normal">(Loaded/Required)</span>
                            </div>
                          </th>
                          <th className="px-4 py-3 text-center font-medium text-gray-500 w-[25%]">
                            <div className="flex flex-col">
                              <span>Tonnage</span>
                              <span className="text-xs text-gray-600 font-normal">(Loaded/Required)</span>
                            </div>
                          </th>
                          <th className="px-4 py-3 text-left font-medium text-gray-500 w-[25%]">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {products.map((product, index) => {
                          const status = getQuantityStatus(product.do_quantity, product.actual_quantity)
                          return (
                            <tr
                              key={product.id}
                              className={index < products.length - 1 ? "border-b hover:bg-gray-25" : "hover:bg-gray-25"}
                            >
                              <td className="px-4 py-3 font-medium">{product.product.name}</td>
                              <td className="px-4 py-3 text-center">
                                {renderRatio(product.actual_quantity, product.do_quantity, product.product.unit)}
                              </td>
                              <td className="px-4 py-3 text-center">
                                {renderRatio(product.tonnage_actual, product.tonnage_do, "T")}
                              </td>
                              <td className="px-4 py-3">{getStatusBadge(status)}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  {/* Legend */}
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-gray-500">
                    <div className="flex items-center gap-1">
                      <div className="w-3 h-3 bg-blue-50 border border-blue-200 rounded"></div>
                      <span>Original DO</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <div className="w-3 h-3 bg-green-50 border border-green-200 rounded"></div>
                      <span>Perfect Match</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <div className="w-3 h-3 bg-red-50 border border-red-200 rounded"></div>
                      <span>Shortage</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <div className="w-3 h-3 bg-orange-50 border border-orange-200 rounded"></div>
                      <span>Excess</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <div className="w-3 h-3 bg-gray-100 border border-gray-200 rounded"></div>
                      <span>Pending</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Loading Progress Snapshots - Grouped by Product */}
            {productSnapshots.length > 0 && (
              <div className="mb-6 sm:mb-8">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-medium flex items-center gap-2">
                    <Clock className="h-5 w-5" />
                    Loading Progress Timeline
                  </h2>
                  <Button
                    variant="secondary" // Changed to secondary for better visibility
                    size="sm"
                    onClick={() => setShowSnapshots(!showSnapshots)}
                    className="text-sm"
                  >
                    {showSnapshots ? "Hide Timeline" : "Show Timeline"}
                  </Button>
                </div>
                {showSnapshots && (
                  <div className="space-y-6">
                    {productSnapshots.map((productGroup) => (
                      <Card key={productGroup.product_id} className="border-l-4 border-l-blue-500">
                        <CardHeader className="pb-2">
                          <CardTitle className="text-base font-semibold text-gray-800">
                            {productGroup.product_name} - Snapshots ({productGroup.unit})
                          </CardTitle>
                        </CardHeader>
                        <CardContent className="p-4">
                          <div className="overflow-x-auto">
                            <table className="w-full text-sm text-left text-gray-500">
                              <thead className="text-xs text-gray-700 uppercase bg-gray-50">
                                <tr>
                                  <th scope="col" className="px-4 py-3">
                                    No
                                  </th>
                                  <th scope="col" className="px-4 py-3">
                                    Time
                                  </th>
                                  <th scope="col" className="px-4 py-3">
                                    Quantity
                                  </th>
                                  <th scope="col" className="px-4 py-3">
                                    Date
                                  </th>
                                  <th scope="col" className="px-4 py-3">
                                    Shift
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {productGroup.snapshots.map((snapshot, index) => (
                                  <tr key={snapshot.snapshot_id} className="bg-white border-b hover:bg-gray-50">
                                    <td className="px-4 py-3 font-medium text-gray-900 whitespace-nowrap">
                                      {index + 1}
                                    </td>
                                    <td className="px-4 py-3">{snapshot.time}</td>
                                    <td className="px-4 py-3">{snapshot.quantity}</td>
                                    <td className="px-4 py-3">{snapshot.date}</td>
                                    <td className="px-4 py-3">{snapshot.shift}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Task Summary - simplified data-input summary for simple tasks */}
            {submission && (
              <div className="mb-6 sm:mb-8">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-medium flex items-center gap-2">
                    <CheckCircle className="h-5 w-5 text-green-600" />
                    Task Summary
                  </h2>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowSubmissionSummary(!showSubmissionSummary)}
                    className="text-sm"
                  >
                    {showSubmissionSummary ? "Hide Summary" : "Show Summary"}
                  </Button>
                </div>
                {showSubmissionSummary && (
                  <Card className="border-2 border-green-200 shadow-lg">
                    <CardHeader className="bg-gradient-to-r from-green-50 to-blue-50 border-b border-green-200 p-4">
                      <CardTitle className="flex flex-wrap items-center gap-3 text-green-800">
                        <div className="bg-green-100 p-2 rounded-full">
                          <CheckCircle className="h-5 w-5 text-green-600" />
                        </div>
                        <span>{taskTypeLabel} Completed</span>
                        <Badge className="bg-green-100 text-green-800 hover:bg-green-100 mt-1 sm:mt-0">
                          <CheckCircle className="h-3 w-3 mr-1" /> Done
                        </Badge>
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="p-4 sm:p-6">
                      {/* Simple task summary - just show the data that was entered */}
                      {!taskData.do_master ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                          <div className="space-y-3">
                            <div className="flex items-center gap-2">
                              <Clock className="h-4 w-4 text-gray-500" />
                              <span className="text-sm font-medium text-gray-700">Time Details</span>
                            </div>
                            <div className="space-y-2 text-sm bg-white border border-gray-200 rounded-lg p-4">
                              <div>
                                <span className="text-gray-600">Start Time:</span>
                                <p className="font-medium text-gray-900">
                                  {new Date(taskData.planned_start_time).toLocaleString("en-IN", {
                                    day: "numeric", month: "short", year: "numeric",
                                    hour: "numeric", minute: "2-digit", hour12: true,
                                    timeZone: "Asia/Kolkata",
                                  })}
                                </p>
                              </div>
                              <div>
                                <span className="text-gray-600">End Time:</span>
                                <p className="font-medium text-gray-900">
                                  {new Date(taskData.planned_end_time).toLocaleString("en-IN", {
                                    day: "numeric", month: "short", year: "numeric",
                                    hour: "numeric", minute: "2-digit", hour12: true,
                                    timeZone: "Asia/Kolkata",
                                  })}
                                </p>
                              </div>
                              <div>
                                <span className="text-gray-600">Duration:</span>
                                <p className="font-medium text-gray-900">
                                  {(() => {
                                    const diffMs = new Date(taskData.planned_end_time).getTime() - new Date(taskData.planned_start_time).getTime()
                                    const mins = Math.round(diffMs / 60000)
                                    return mins >= 60 ? `${Math.floor(mins/60)}h ${mins%60}m` : `${mins}m`
                                  })()}
                                </p>
                              </div>
                            </div>
                          </div>
                          <div className="space-y-3">
                            <div className="flex items-center gap-2">
                              <Package className="h-4 w-4 text-gray-500" />
                              <span className="text-sm font-medium text-gray-700">Cargo Summary</span>
                            </div>
                            <div className="space-y-2 text-sm bg-white border border-gray-200 rounded-lg p-4">
                              <div>
                                <span className="text-gray-600">Total Products:</span>
                                <p className="font-medium text-gray-900">{simpleProducts.length} item{simpleProducts.length !== 1 ? 's' : ''}</p>
                              </div>
                              <div>
                                <span className="text-gray-600">Total Qty:</span>
                                <p className="font-medium text-gray-900">
                                  {simpleProducts.reduce((s, p) => s + p.quantity, 0)} units
                                </p>
                              </div>
                              <div>
                                <span className="text-gray-600">Total Weight:</span>
                                <p className="font-medium text-green-700">
                                  {simpleProducts.reduce((s, p) => s + (p.quantity * p.unit_weight) / 1000, 0).toFixed(3)} T
                                </p>
                              </div>
                              <div>
                                <span className="text-gray-600">Team Members:</span>
                                <p className="font-medium text-gray-900">{assignedLoaders.length} loader{assignedLoaders.length !== 1 ? 's' : ''}</p>
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : (
                        // DO task: show timing analysis + performance
                        timingAnalysis && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                            <div className="space-y-6">
                              <div className="space-y-3">
                                <div className="flex items-center gap-2">
                                  <Clock className="h-4 w-4 text-gray-500" />
                                  <span className="text-sm font-medium text-gray-700">Timing Analysis</span>
                                </div>
                                <div className="bg-white border border-gray-200 rounded-lg p-4">
                                  <div className="text-center">
                                    <div className={`text-2xl font-bold mb-1 ${
                                      timingAnalysis.status === "early" ? "text-blue-600"
                                      : timingAnalysis.status === "on-time" ? "text-green-600"
                                      : "text-red-600"
                                    }`}>
                                      {timingAnalysis.timeDifference}
                                    </div>
                                    <div className="text-xs text-gray-500">
                                      {timingAnalysis.status === "early" ? "Ahead of schedule"
                                        : timingAnalysis.status === "on-time" ? "Perfect timing"
                                        : "Behind schedule"}
                                    </div>
                                  </div>
                                </div>
                              </div>
                              <div className="space-y-3">
                                <div className="flex items-center gap-2">
                                  <Package className="h-4 w-4 text-gray-500" />
                                  <span className="text-sm font-medium text-gray-700">Submission Info</span>
                                </div>
                                <div className="space-y-2 text-sm bg-white border border-gray-200 rounded-lg p-4">
                                  <div>
                                    <span className="text-gray-600">Submitted At:</span>
                                    <p className="font-medium text-gray-900">
                                      {new Date(submission.submit_time).toLocaleString("en-US", {
                                        day: "numeric", month: "short", year: "numeric",
                                        hour: "numeric", minute: "2-digit", hour12: true,
                                      })}
                                    </p>
                                  </div>
                                  <div>
                                    <span className="text-gray-600">Planned End:</span>
                                    <p className="font-medium text-gray-900">
                                      {new Date(taskData.planned_end_time).toLocaleString("en-US", {
                                        day: "numeric", month: "short", year: "numeric",
                                        hour: "numeric", minute: "2-digit", hour12: true,
                                      })}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            </div>
                            <div className="space-y-3">
                              <div className="flex items-center gap-2">
                                <TrendingUp className="h-4 w-4 text-gray-500" />
                                <span className="text-sm font-medium text-gray-700">Performance</span>
                              </div>
                              <div className="space-y-2 text-sm bg-white border border-gray-200 rounded-lg p-4">
                                <div>
                                  <span className="text-gray-600">Total Products:</span>
                                  <p className="font-medium text-gray-900">{products.length} items</p>
                                </div>
                                <div>
                                  <span className="text-gray-600">Tonnage Accuracy:</span>
                                  <p className="font-medium text-gray-900">
                                    {totalDoTonnage === totalActualTonnage ? (
                                      <span className="text-green-600">100% Match</span>
                                    ) : (
                                      <span className={totalActualTonnage > totalDoTonnage ? "text-orange-600" : "text-red-600"}>
                                        {((totalActualTonnage / totalDoTonnage) * 100).toFixed(1)}%
                                      </span>
                                    )}
                                  </p>
                                </div>
                                <div>
                                  <span className="text-gray-600">Efficiency:</span>
                                  <p className="font-medium text-gray-900">
                                    {timingAnalysis.status === "early" ? <span className="text-blue-600">Excellent</span>
                                      : timingAnalysis.status === "on-time" ? <span className="text-green-600">Good</span>
                                      : <span className="text-red-600">Needs Improvement</span>}
                                  </p>
                                </div>
                              </div>
                            </div>
                          </div>
                        )
                      )}
                    </CardContent>
                  </Card>
                )}
              </div>
            )}

            {/* Remark */}
            <div className="mb-6 sm:mb-8">
              <div className="flex items-center gap-2 mb-2">
                <Label className="text-gray-700">Remark</Label>
                {!submission && <Edit className="h-4 w-4 text-gray-500" />}
              </div>
              <Textarea
                value={submission?.remark || "No remarks provided"}
                readOnly={!!submission}
                className={`min-h-[80px] text-sm ${submission ? "bg-gray-50 cursor-not-allowed" : ""}`}
              />
            </div>

            {/* Action Buttons */}
            <div className="flex justify-center gap-4">
              <Link href="/dashboard">
                <Button variant="outline" className="w-24 bg-transparent">
                  {submission ? "Back" : "Cancel"}
                </Button>
              </Link>
              {!submission && (
                <Link href={`/loading-timer?id=${taskId}`}>
                  <Button className="w-24">Edit</Button>
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Bottom Navigation - Supervisor: 3-tab with Loading + Unloading */}
      {!isWareHouseIncharge && !isViewer && (
        <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-lg border-t border-gray-200/50 px-1 py-2 shadow-2xl z-50">
          <div className="flex justify-around items-center max-w-full mx-auto gap-1">
            <Link
              href="/simple-loading-task"
              className="flex flex-col items-center py-2 px-3 rounded-2xl transition-all duration-300 min-w-[70px] bg-purple-600 text-white shadow-lg"
            >
              <PlayCircle className="h-4 w-4 mb-1" />
              <span className="text-[9px] font-medium leading-tight">Loading</span>
            </Link>
            <Link
              href="/simple-unloading-task"
              className="flex flex-col items-center py-2 px-3 rounded-2xl transition-all duration-300 min-w-[70px] bg-orange-600 text-white shadow-lg"
            >
              <PlayCircle className="h-4 w-4 mb-1" />
              <span className="text-[9px] font-medium leading-tight">Unloading</span>
            </Link>
            <Link
              href="/dashboard"
              className="flex flex-col items-center py-2 px-3 rounded-2xl transition-all duration-300 min-w-[70px] bg-gradient-to-t from-green-500 to-green-600 text-white shadow-lg"
            >
              <CheckCircle className="h-4 w-4 mb-1" />
              <span className="text-[9px] font-medium leading-tight">History</span>
            </Link>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation - Warehouse Incharge: DO/Supervisor/Bay/Loader/Stats */}
      {(isWareHouseIncharge || isViewer) && (
        <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-lg border-t border-gray-200/50 px-2 py-3 shadow-2xl z-50">
          <div className="flex justify-around items-center max-w-full mx-auto overflow-x-auto scrollbar-hide">
            <button
              onClick={() => {
                const currentDate = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
                router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=do`)
              }}
              className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative bg-gradient-to-t from-blue-500 to-blue-600 text-white shadow-lg scale-105"
            >
              <Package className="h-4 w-4 mb-1" />
              <span className="text-[10px] font-medium">DO</span>
            </button>
            <button
              onClick={() => {
                const currentDate = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
                router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=supervisor`)
              }}
              className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
            >
              <UserPlus className="h-4 w-4 mb-1" />
              <span className="text-[10px] font-medium">Supervisor</span>
            </button>
            <button
              onClick={() => {
                const currentDate = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
                router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=bay`)
              }}
              className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
            >
              <MapPin className="h-4 w-4 mb-1" />
              <span className="text-[10px] font-medium">Bay</span>
            </button>
            <button
              onClick={() => {
                const currentDate = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
                router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=loader`)
              }}
              className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
            >
              <UserX className="h-4 w-4 mb-1" />
              <span className="text-[10px] font-medium">Loader</span>
            </button>
            <button
              onClick={() => {
                const currentDate = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
                router.push(`/dashboard?date=${currentDate}&tab=active&bottomTab=stats`)
              }}
              className="flex flex-col items-center py-2 px-2 rounded-2xl transition-all duration-300 min-w-[50px] relative text-gray-500 hover:text-gray-700 hover:bg-gray-100"
            >
              <FileText className="h-4 w-4 mb-1" />
              <span className="text-[10px] font-medium">Stats</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function UserIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  )
}

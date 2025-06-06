"use client"

import type React from "react"

import { useEffect, useState, useCallback } from "react"
import { useSearchParams } from "next/navigation"
import {
  ArrowLeft,
  Edit,
  Package,
  CheckCircle,
  AlertCircle,
  Clock,
  TrendingUp,
  TrendingDown,
  Users,
} from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { supabase } from "@/lib/supabaseClient"

// Database response types (what Supabase actually returns)
interface SupabaseLoadingTaskResponse {
  id: number
  loading_date: string
  planned_start_time: string
  planned_end_time: string
  bay_number: string
  invoice_number: string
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
  }[] // Supabase returns this as an array
}

interface SupabaseSnapshotResponse {
  id: number
  snapshot_time: string
  product_id: number
  quantity: number
  product: {
    name: string
    unit_weight: number
  }[] // Supabase returns this as an array
}

interface SupabaseAssignedLoaderResponse {
  loader_id: number
  assigned_at: string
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
  bay_number: string
  invoice_number: string
  is_active: boolean
  do_master: {
    id: number
    do_number: string
    vehicle_no: string
    do_date: string
  }
}

interface ProductData {
  id: number
  product: {
    id: number
    name: string
    unit_weight: number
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

interface SnapshotData {
  id: number
  snapshot_time: string
  product_id: number
  quantity: number
  product: {
    name: string
    unit_weight: number
  }
}

interface GroupedSnapshot {
  snapshot_time: string
  products: {
    product_id: number
    product_name: string
    quantity: number
    tonnage: number
  }[]
  total_tonnage: number
}

interface AssignedLoader {
  loader_id: number
  assigned_at: string
  loader: {
    id: number
    name: string
    is_active: boolean
  }
}

export default function LoadingDetailsContent() {
  const [taskData, setTaskData] = useState<LoadingTaskData | null>(null)
  const [products, setProducts] = useState<ProductData[]>([])
  const [submission, setSubmission] = useState<SubmissionData | null>(null)
  const [timingAnalysis, setTimingAnalysis] = useState<TimingAnalysis | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [snapshots, setSnapshots] = useState<GroupedSnapshot[]>([])
  const [showSnapshots, setShowSnapshots] = useState(false)
  const [assignedLoaders, setAssignedLoaders] = useState<AssignedLoader[]>([])

  const searchParams = useSearchParams()
  const taskId = searchParams.get("id")

  const fetchLoadingDetails = useCallback(async () => {
    try {
      setLoading(true)

      // Fetch loading task with DO master data
      const { data: task, error: taskError } = await supabase
        .from("loading_tasks")
        .select(`
        id,
        loading_date,
        planned_start_time,
        planned_end_time,
        bay_number,
        invoice_number,
        is_active,
        do_master:do_id (
          id,
          do_number,
          vehicle_no,
          do_date
        )
      `)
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
      let doMaster
      if (Array.isArray(taskResponse.do_master)) {
        if (taskResponse.do_master.length === 0) {
          throw new Error("DO Master data not found")
        }
        doMaster = taskResponse.do_master[0]
      } else if (taskResponse.do_master) {
        doMaster = taskResponse.do_master
      } else {
        throw new Error("DO Master data not found")
      }

      const validatedTask: LoadingTaskData = {
        id: taskResponse.id,
        loading_date: taskResponse.loading_date,
        planned_start_time: taskResponse.planned_start_time,
        planned_end_time: taskResponse.planned_end_time,
        bay_number: taskResponse.bay_number,
        invoice_number: taskResponse.invoice_number,
        is_active: taskResponse.is_active,
        do_master: doMaster,
      }

      setTaskData(validatedTask)

      // Fetch DO products (original quantities)
      const { data: doProducts, error: doProductsError } = await supabase
        .from("do_master_products")
        .select(`
        id,
        quantity,
        product (
          id,
          name,
          unit_weight
        )
      `)
        .eq("do_master_id", doMaster.id)

      if (doProductsError) {
        throw new Error(doProductsError.message)
      }

      // Validate and transform DO products - handle both array and single object responses
      const validDoProducts: ProductData[] =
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
              tonnage_do: doProduct.quantity * product.unit_weight,
              tonnage_actual: 0,
            }
          }) || []

      // Rest of the function remains the same...
      // Fetch submission data if exists
      const { data: submissionData, error: submissionError } = await supabase
        .from("loading_task_submissions")
        .select(`
        id,
        submit_time,
        remark
      `)
        .eq("loading_task_id", taskId)
        .single()

      // Don't throw error if no submission found
      if (!submissionError && submissionData) {
        setSubmission(submissionData)

        // Analyze timing
        const timing = analyzeSubmissionTiming(submissionData.submit_time, validatedTask.planned_end_time)
        setTimingAnalysis(timing)

        // Fetch actual quantities from submission using product.id
        const { data: submissionProducts, error: submissionProductsError } = await supabase
          .from("loading_task_submission_products")
          .select(`
          product_id,
          quantity
        `)
          .eq("loading_task_submission_id", submissionData.id)

        if (!submissionProductsError && submissionProducts) {
          // Combine DO products with actual quantities using product.id
          const combinedProducts = validDoProducts.map((doProduct) => {
            const actualProduct = submissionProducts.find((sp) => sp.product_id === doProduct.product.id)
            const actualQuantity = actualProduct ? actualProduct.quantity : null

            return {
              ...doProduct,
              actual_quantity: actualQuantity,
              tonnage_actual: actualQuantity ? actualQuantity * doProduct.product.unit_weight : 0,
            }
          })

          setProducts(combinedProducts)
        } else {
          setProducts(validDoProducts)
        }
      } else {
        // No submission yet, just show DO quantities
        setProducts(validDoProducts)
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
      .select(`
        id,
        snapshot_time,
        product_id,
        quantity,
        product (
          name,
          unit_weight
        )
      `)
      .eq("loading_task_id", taskId)
      .order("snapshot_time", { ascending: true })

    if (error) {
      console.error("Snapshots fetch error:", error)
      return
    }

    console.log("Raw snapshot data:", snapshotData)

    // Transform and validate the data - handle both array and single object responses
    const validSnapshots: SnapshotData[] =
      (snapshotData as SupabaseSnapshotResponse[])
        ?.filter((snapshot) => {
          // Handle both array and single object responses
          if (Array.isArray(snapshot.product)) {
            return snapshot.product.length > 0
          }
          return snapshot.product != null
        })
        .map((snapshot) => {
          const product = Array.isArray(snapshot.product) ? snapshot.product[0] : snapshot.product
          return {
            id: snapshot.id,
            snapshot_time: snapshot.snapshot_time,
            product_id: snapshot.product_id,
            quantity: snapshot.quantity,
            product: product,
          }
        }) || []

    console.log("Valid snapshots:", validSnapshots) // Debug log

    // Group snapshots by time
    const groupedSnapshots: GroupedSnapshot[] = []
    const timeGroups = new Map<string, SnapshotData[]>()

    validSnapshots.forEach((snapshot) => {
      const timeKey = snapshot.snapshot_time
      if (!timeGroups.has(timeKey)) {
        timeGroups.set(timeKey, [])
      }
      timeGroups.get(timeKey)?.push(snapshot)
    })

    timeGroups.forEach((snapshots, time) => {
      const products = snapshots.map((s) => ({
        product_id: s.product_id,
        product_name: s.product.name,
        quantity: s.quantity,
        tonnage: s.quantity * s.product.unit_weight,
      }))

      const total_tonnage = products.reduce((sum, p) => sum + p.tonnage, 0)

      groupedSnapshots.push({
        snapshot_time: time,
        products,
        total_tonnage,
      })
    })

    setSnapshots(groupedSnapshots)
  }

  const fetchAssignedLoaders = async () => {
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
      .order("assigned_at", { ascending: true })

    if (error) {
      console.error("Error fetching assigned loaders:", error)
    } else {
      console.log("Raw loader data:", data)

      // Transform and validate the data - handle both array and single object responses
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
              loader: loader,
            }
          }) || []

      console.log("Valid loaders:", validLoaders) // Debug log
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
      <div className="max-w-4xl mx-auto p-2 sm:p-4">
        <div className="bg-white border border-gray-200 rounded-lg shadow-sm">
          <div className="flex items-center justify-between border-b border-gray-200 px-4 sm:px-6 py-4">
            <div className="flex items-center gap-2">
              <Link href="/dashboard" className="text-gray-500 hover:text-gray-700">
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <h1 className="text-xl font-semibold text-gray-900">Loading Details</h1>
              {submission && (
                <Badge className="bg-green-100 text-green-800 hover:bg-green-100 ml-2">
                  <CheckCircle className="h-3 w-3 mr-1" />
                  Submitted
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-4">
              <button className="relative text-gray-500 hover:text-gray-700">
                <BellIcon className="h-5 w-5" />
                <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-red-500 flex items-center justify-center text-[10px] text-white">
                  1
                </span>
              </button>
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
                      {new Date(taskData.do_master.do_date).toLocaleDateString("en-US", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                  <div>
                    <Label className="text-gray-500 text-xs">DO No</Label>
                    <p className="text-sm font-medium">{taskData.do_master.do_number}</p>
                  </div>
                  <div>
                    <Label className="text-gray-500 text-xs">Loading Date</Label>
                    <p className="text-sm font-medium">
                      {new Date(taskData.loading_date).toLocaleDateString("en-US", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                  <div>
                    <Label className="text-gray-500 text-xs">Vehicle No</Label>
                    <p className="text-sm font-medium">{taskData.do_master.vehicle_no}</p>
                  </div>
                </div>
              </div>
              <div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="text-gray-500 text-xs">Start Time</Label>
                    <p className="text-sm font-medium">
                      {new Date(taskData.planned_start_time).toLocaleTimeString("en-US", {
                        hour: "numeric",
                        minute: "2-digit",
                        hour12: true,
                      })}
                    </p>
                  </div>
                  <div>
                    <Label className="text-gray-500 text-xs">End Time</Label>
                    <p className="text-sm font-medium">
                      {new Date(taskData.planned_end_time).toLocaleTimeString("en-US", {
                        hour: "numeric",
                        minute: "2-digit",
                        hour12: true,
                      })}
                    </p>
                  </div>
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
                    <p className="text-sm font-medium">{taskData.bay_number}</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Team Members and Invoice Info */}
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
                        <span className="text-sm">{assignment.loader.name}</span>
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-gray-500 italic">No team members assigned</p>
                )}

                {assignedLoaders.length > 0 && (
                  <p className="text-xs text-gray-400 mt-2">
                    Assigned on{" "}
                    {new Date(assignedLoaders[0]?.assigned_at).toLocaleDateString("en-US", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </p>
                )}
              </div>
              <div>
                <Label className="text-gray-500 text-xs">Invoice Number</Label>
                <p className="text-sm font-medium">{taskData.invoice_number}</p>
              </div>
            </div>

            {/* Products Table */}
            <div className="mb-6 sm:mb-8">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-4">
                <h2 className="text-lg font-medium flex items-center gap-2 mb-2 sm:mb-0">
                  <Package className="h-5 w-5" />
                  Product Details
                </h2>
                <div className="text-sm text-gray-600">
                  <div className="flex flex-col items-start sm:items-end">
                    <div>
                      DO Total: <span className="font-semibold text-blue-600">{totalDoTonnage.toFixed(2)} tons</span>
                    </div>
                    {submission && (
                      <div>
                        Actual Total:{" "}
                        <span className="font-semibold text-green-600">{totalActualTonnage.toFixed(2)} tons</span>
                      </div>
                    )}
                    {submission && totalDoTonnage !== totalActualTonnage && (
                      <div className="text-xs">
                        Difference:{" "}
                        <span
                          className={`font-semibold ${totalActualTonnage > totalDoTonnage ? "text-orange-600" : "text-red-600"}`}
                        >
                          {totalActualTonnage > totalDoTonnage ? "+" : ""}
                          {(totalActualTonnage - totalDoTonnage).toFixed(2)} tons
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
                      <th className="px-4 py-3 text-left font-medium text-gray-500">Product</th>
                      <th className="px-4 py-3 text-center font-medium text-gray-500">
                        <div className="flex flex-col">
                          <span>DO Quantity</span>
                          <span className="text-xs text-blue-600 font-normal">(Original)</span>
                        </div>
                      </th>
                      <th className="px-4 py-3 text-center font-medium text-gray-500">
                        <div className="flex flex-col">
                          <span>Actual Quantity</span>
                          <span className="text-xs text-green-600 font-normal">(Loaded)</span>
                        </div>
                      </th>
                      <th className="px-4 py-3 text-left font-medium text-gray-500">Unit</th>
                      <th className="px-4 py-3 text-center font-medium text-gray-500">
                        <div className="flex flex-col">
                          <span>DO Tonnage</span>
                          <span className="text-xs text-blue-600 font-normal">(Original)</span>
                        </div>
                      </th>
                      <th className="px-4 py-3 text-center font-medium text-gray-500">
                        <div className="flex flex-col">
                          <span>Actual Tonnage</span>
                          <span className="text-xs text-green-600 font-normal">(Loaded)</span>
                        </div>
                      </th>
                      <th className="px-4 py-3 text-left font-medium text-gray-500">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((product, index) => {
                      const status = getQuantityStatus(product.do_quantity, product.actual_quantity)
                      const quantityDiff = product.actual_quantity ? product.actual_quantity - product.do_quantity : 0

                      return (
                        <tr
                          key={product.id}
                          className={index < products.length - 1 ? "border-b hover:bg-gray-25" : "hover:bg-gray-25"}
                        >
                          <td className="px-4 py-3 font-medium">{product.product.name}</td>

                          {/* DO Quantity */}
                          <td className="px-4 py-3 text-center">
                            <div className="bg-blue-50 text-blue-800 px-3 py-1 rounded-md text-center min-w-[60px] inline-block font-medium">
                              {product.do_quantity}
                            </div>
                          </td>

                          {/* Actual Quantity */}
                          <td className="px-4 py-3 text-center">
                            {product.actual_quantity !== null ? (
                              <div className="flex flex-col items-center gap-1">
                                <div
                                  className={`px-3 py-1 rounded-md text-center min-w-[60px] inline-block font-medium ${
                                    status === "match"
                                      ? "bg-green-50 text-green-800 border border-green-200"
                                      : status === "shortage"
                                        ? "bg-red-50 text-red-800 border border-red-200"
                                        : status === "excess"
                                          ? "bg-orange-50 text-orange-800 border border-orange-200"
                                          : "bg-gray-50 text-gray-800 border border-gray-200"
                                  }`}
                                >
                                  {product.actual_quantity}
                                </div>
                                {quantityDiff !== 0 && (
                                  <div
                                    className={`text-xs font-medium ${quantityDiff > 0 ? "text-orange-600" : "text-red-600"}`}
                                  >
                                    {quantityDiff > 0 ? "+" : ""}
                                    {quantityDiff}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="bg-gray-100 text-gray-500 px-3 py-1 rounded-md text-center min-w-[60px] inline-block">
                                Pending
                              </div>
                            )}
                          </td>

                          <td className="px-4 py-3 text-gray-600">Box</td>

                          {/* DO Tonnage */}
                          <td className="px-4 py-3 text-center">
                            <div className="bg-blue-50 text-blue-800 px-2 py-1 rounded text-center font-medium">
                              {product.tonnage_do.toFixed(2)}
                            </div>
                          </td>

                          {/* Actual Tonnage */}
                          <td className="px-4 py-3 text-center">
                            {product.actual_quantity !== null ? (
                              <div className="flex flex-col items-center gap-1">
                                <div
                                  className={`px-2 py-1 rounded text-center font-medium ${
                                    status === "match"
                                      ? "bg-green-50 text-green-800"
                                      : status === "shortage"
                                        ? "bg-red-50 text-red-800"
                                        : status === "excess"
                                          ? "bg-orange-50 text-orange-800"
                                          : "bg-gray-50 text-gray-800"
                                  }`}
                                >
                                  {product.tonnage_actual.toFixed(2)}
                                </div>
                                {Math.abs(product.tonnage_actual - product.tonnage_do) > 0.01 && (
                                  <div
                                    className={`text-xs font-medium ${product.tonnage_actual > product.tonnage_do ? "text-orange-600" : "text-red-600"}`}
                                  >
                                    {product.tonnage_actual > product.tonnage_do ? "+" : ""}
                                    {(product.tonnage_actual - product.tonnage_do).toFixed(2)}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="bg-gray-100 text-gray-500 px-2 py-1 rounded text-center">0.00</div>
                            )}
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

            {/* Loading Progress Snapshots */}
            {snapshots.length > 0 && (
              <div className="mb-6 sm:mb-8">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-medium flex items-center gap-2">
                    <Clock className="h-5 w-5" />
                    Loading Progress Timeline
                  </h2>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowSnapshots(!showSnapshots)}
                    className="text-sm"
                  >
                    {showSnapshots ? "Hide Timeline" : "Show Timeline"}
                  </Button>
                </div>

                {showSnapshots && (
                  <div className="space-y-4">
                    {/* Progress Overview */}
                    <div className="bg-gradient-to-r from-blue-50 to-green-50 border border-blue-200 rounded-lg p-4">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-center">
                        <div>
                          <div className="text-2xl font-bold text-blue-600">{snapshots.length}</div>
                          <div className="text-sm text-gray-600">Snapshots Taken</div>
                        </div>
                        <div>
                          <div className="text-2xl font-bold text-green-600">
                            {snapshots[snapshots.length - 1]?.total_tonnage.toFixed(2) || "0.00"}
                          </div>
                          <div className="text-sm text-gray-600">Final Tonnage (tons)</div>
                        </div>
                        <div>
                          <div className="text-2xl font-bold text-purple-600">
                            {snapshots.length > 1
                              ? `${(
                                  (snapshots[snapshots.length - 1]?.total_tonnage || 0) /
                                    ((new Date(snapshots[snapshots.length - 1]?.snapshot_time).getTime() -
                                      new Date(snapshots[0]?.snapshot_time).getTime()) /
                                      (1000 * 60 * 60))
                                ).toFixed(1)}`
                              : "0.0"}
                          </div>
                          <div className="text-sm text-gray-600">Avg Rate (tons/hr)</div>
                        </div>
                      </div>
                    </div>

                    {/* Timeline */}
                    <div className="space-y-3">
                      {snapshots.map((snapshot, index) => (
                        <Card key={index} className="border-l-4 border-l-blue-500">
                          <CardContent className="p-4">
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-3 gap-2">
                              <div className="flex flex-wrap items-center gap-3">
                                <div className="bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-sm font-medium">
                                  Snapshot {index + 1}
                                </div>
                                <div className="text-sm text-gray-600">
                                  {new Date(snapshot.snapshot_time).toLocaleString("en-US", {
                                    month: "short",
                                    day: "numeric",
                                    hour: "numeric",
                                    minute: "2-digit",
                                    hour12: true,
                                  })}
                                </div>
                              </div>
                              <div className="text-right">
                                <div className="text-lg font-bold text-green-600">
                                  {snapshot.total_tonnage.toFixed(2)} tons
                                </div>
                                {index > 0 && (
                                  <div className="text-sm text-gray-500">
                                    +{(snapshot.total_tonnage - snapshots[index - 1].total_tonnage).toFixed(2)} tons
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Progress Bar */}
                            <div className="mb-3">
                              <div className="flex justify-between text-xs text-gray-500 mb-1">
                                <span>Progress</span>
                                <span>
                                  {totalDoTonnage > 0
                                    ? ((snapshot.total_tonnage / totalDoTonnage) * 100).toFixed(1)
                                    : 0}
                                  %
                                </span>
                              </div>
                              <div className="w-full bg-gray-200 rounded-full h-2">
                                <div
                                  className="bg-gradient-to-r from-blue-500 to-green-500 h-2 rounded-full transition-all duration-300"
                                  style={{
                                    width: `${totalDoTonnage > 0 ? Math.min((snapshot.total_tonnage / totalDoTonnage) * 100, 100) : 0}%`,
                                  }}
                                ></div>
                              </div>
                            </div>

                            {/* Product Details */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                              {snapshot.products.map((product) => (
                                <div
                                  key={product.product_id}
                                  className="bg-gray-50 border border-gray-200 rounded-lg p-3"
                                >
                                  <div className="text-sm font-medium text-gray-900 mb-1">{product.product_name}</div>
                                  <div className="flex justify-between items-center">
                                    <div className="text-sm text-gray-600">
                                      <span className="font-medium">{product.quantity}</span> boxes
                                    </div>
                                    <div className="text-sm font-medium text-blue-600">
                                      {product.tonnage.toFixed(2)}t
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>

                            {/* Time since last snapshot */}
                            {index > 0 && (
                              <div className="mt-3 pt-3 border-t border-gray-200">
                                <div className="text-xs text-gray-500 flex items-center gap-2">
                                  <Clock className="h-3 w-3" />
                                  <span>
                                    {Math.round(
                                      (new Date(snapshot.snapshot_time).getTime() -
                                        new Date(snapshots[index - 1].snapshot_time).getTime()) /
                                        (1000 * 60),
                                    )}{" "}
                                    minutes since last snapshot
                                  </span>
                                </div>
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      ))}
                    </div>

                    {/* Loading Rate Chart */}
                    {snapshots.length > 1 && (
                      <Card>
                        <CardHeader>
                          <CardTitle className="text-base">Loading Rate Analysis</CardTitle>
                        </CardHeader>
                        <CardContent>
                          <div className="space-y-4">
                            {snapshots.slice(1).map((snapshot, index) => {
                              const prevSnapshot = snapshots[index]
                              const timeDiff =
                                (new Date(snapshot.snapshot_time).getTime() -
                                  new Date(prevSnapshot.snapshot_time).getTime()) /
                                (1000 * 60 * 60) // hours
                              const tonnageDiff = snapshot.total_tonnage - prevSnapshot.total_tonnage
                              const rate = timeDiff > 0 ? tonnageDiff / timeDiff : 0

                              return (
                                <div
                                  key={index}
                                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between py-2 border-b border-gray-100 last:border-b-0 gap-2"
                                >
                                  <div className="text-sm text-gray-600">Interval {index + 1}</div>
                                  <div className="flex flex-wrap items-center gap-4">
                                    <div className="text-sm">
                                      <span className="text-gray-500">+</span>
                                      <span className="font-medium">{tonnageDiff.toFixed(2)} tons</span>
                                    </div>
                                    <div className="text-sm">
                                      <span className="text-gray-500">in </span>
                                      <span className="font-medium">{(timeDiff * 60).toFixed(0)} min</span>
                                    </div>
                                    <div className="text-sm font-bold text-blue-600 min-w-[80px] text-right">
                                      {rate.toFixed(1)} t/hr
                                    </div>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        </CardContent>
                      </Card>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Enhanced Submission Details */}
            {submission && timingAnalysis && (
              <Card className="mb-6 sm:mb-8 border-2 border-green-200 shadow-lg">
                <CardHeader className="bg-gradient-to-r from-green-50 to-blue-50 border-b border-green-200 p-4">
                  <CardTitle className="flex flex-wrap items-center gap-3 text-green-800">
                    <div className="bg-green-100 p-2 rounded-full">
                      <CheckCircle className="h-5 w-5 text-green-600" />
                    </div>
                    <span>Task Completion Summary</span>
                    <div className="mt-2 sm:mt-0">{getTimingBadge(timingAnalysis.status)}</div>
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 sm:p-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 sm:gap-6">
                    {/* Timing Analysis */}
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <Clock className="h-4 w-4 text-gray-500" />
                        <span className="text-sm font-medium text-gray-700">Timing Analysis</span>
                      </div>
                      <div className="bg-white border border-gray-200 rounded-lg p-4">
                        <div className="text-center">
                          <div
                            className={`text-2xl font-bold mb-1 ${
                              timingAnalysis.status === "early"
                                ? "text-blue-600"
                                : timingAnalysis.status === "on-time"
                                  ? "text-green-600"
                                  : "text-red-600"
                            }`}
                          >
                            {timingAnalysis.timeDifference}
                          </div>
                          <div className="text-xs text-gray-500">
                            {timingAnalysis.status === "early"
                              ? "Ahead of schedule"
                              : timingAnalysis.status === "on-time"
                                ? "Perfect timing"
                                : "Behind schedule"}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Submission Details */}
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <Package className="h-4 w-4 text-gray-500" />
                        <span className="text-sm font-medium text-gray-700">Submission Info</span>
                      </div>
                      <div className="space-y-2 text-sm">
                        <div>
                          <span className="text-gray-600">Submitted At:</span>
                          <p className="font-medium text-gray-900">
                            {new Date(submission.submit_time).toLocaleString("en-US", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                              hour: "numeric",
                              minute: "2-digit",
                              hour12: true,
                            })}
                          </p>
                        </div>
                        <div>
                          <span className="text-gray-600">Planned End:</span>
                          <p className="font-medium text-gray-900">
                            {new Date(taskData.planned_end_time).toLocaleString("en-US", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                              hour: "numeric",
                              minute: "2-digit",
                              hour12: true,
                            })}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Performance Metrics */}
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <TrendingUp className="h-4 w-4 text-gray-500" />
                        <span className="text-sm font-medium text-gray-700">Performance</span>
                      </div>
                      <div className="space-y-2 text-sm">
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
                              <span
                                className={totalActualTonnage > totalDoTonnage ? "text-orange-600" : "text-red-600"}
                              >
                                {((totalActualTonnage / totalDoTonnage) * 100).toFixed(1)}%
                              </span>
                            )}
                          </p>
                        </div>
                        <div>
                          <span className="text-gray-600">Efficiency:</span>
                          <p className="font-medium text-gray-900">
                            {timingAnalysis.status === "early" ? (
                              <span className="text-blue-600">Excellent</span>
                            ) : timingAnalysis.status === "on-time" ? (
                              <span className="text-green-600">Good</span>
                            ) : (
                              <span className="text-red-600">Needs Improvement</span>
                            )}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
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
                <Button variant="outline" className="w-24">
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
    </div>
  )
}

function BellIcon(props: React.SVGProps<SVGSVGElement>) {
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
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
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

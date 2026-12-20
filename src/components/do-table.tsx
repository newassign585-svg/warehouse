"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { Loader2, Package, AlertCircle, Activity, CheckCircle, Info, Clock, CheckCircle2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { Edit, Trash2, AlertTriangle } from "lucide-react"
import { dateUtils } from "@/lib/utils"

interface DOEntry {
  id: number
  do_number: string
  do_date: string | null
  created_at: string | null
  vehicle_no: string | null
  client_name: string | null
  bay_no?: string | null
  is_assigned: boolean | null
  loading_status: "pending" | "in-progress" | "completed"
  total_tonnage: number
  total_quantity: number
  product_count: number
  supervisor_name?: string
  current_tonnage?: number
  products: Array<{
    name: string
    quantity: number
    unit_weight: number
  }>
  transporter_name?: string | null
  has_notifications?: boolean
  latest_snapshot_time?: string | null
}

interface DOTableProps {
  dateFilter?: string
}

interface Product {
  id: number
  name: string
  unit_weight: number | null
  product_code: string
}

interface DoMasterProduct {
  id: number
  quantity: number
  product: Product
}

interface LoadingTask {
  id: number
  is_active: boolean
  bay_number?: string
  users?:
  | {
    name: string
  }
  | Array<{
    name: string
  }>
  loading_snapshots?: Array<{
    product_id: number
    quantity: number
    snapshot_time: string
    product: {
      unit_weight: number
    }
  }>
  loading_task_submissions?: Array<{
    loading_task_submission_products: Array<{
      quantity: number
      product: {
        unit_weight: number
      }
    }>
  }>
}

interface DoMaster {
  id: number
  do_number: string
  do_date: string | null
  created_at: string | null
  vehicle_no: string | null
  bay_no: string | null
  is_assigned: boolean | null
  client_id: number | null
  // invoice_number: string | null
  loading_tasks?: LoadingTask[]
  do_master_products?: DoMasterProduct[]
  transporter_name?: string | null
  transporter?: {
    id: number
    name: string
  }
  client?: {
    id: number
    name: string
  }
  notifications?: Array<{
    user_id: number
    users: {
      name: string
    }
  }>
}

interface SnapshotData {
  product_id: number
  quantity: number
  snapshot_time: string
  product?: {
    unit_weight: number
  }
}

interface SubmissionProductData {
  quantity: number
  product?: {
    unit_weight: number
  }
}

// Add this after the interfaces and before the component
const formatDateDisplay = (dateString: string | null, format: "table" | "full" = "table") => {
  if (!dateString) return "N/A"

  const date = new Date(dateString)

  if (format === "full") {
    return date.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    })
  }

  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })
}

export default function EnhancedDOTable({ dateFilter }: DOTableProps) {
  const router = useRouter()
  const [allDOData, setAllDOData] = useState<DOEntry[]>([])
  const [filteredData, setFilteredData] = useState<DOEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState("all")
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [selectedDOForDelete, setSelectedDOForDelete] = useState<DOEntry | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [pendingCount, setPendingCount] = useState(0)
  const [activeCount, setActiveCount] = useState(0)
  const [completedCount, setCompletedCount] = useState(0)
  const [allCount, setAllCount] = useState(0)

  const supabase = createClientComponentClient()

  // Enhanced navigation function that preserves date filter
  const navigateWithDateFilter = (path: string) => {
    if (dateFilter) {
      const separator = path.includes("?") ? "&" : "?"
      router.push(`${path}${separator}date=${dateFilter}`)
    } else {
      router.push(path)
    }
  }

  const fetchDOs = async () => {
    setLoading(true)
    try {
      // Enhanced query to get more detailed information including client data
      let query = supabase.from("do_master").select(`
            *,
            client (
              id,
              name
            ),
            transporter (
              id,
              name
            ),
            loading_tasks (
              id,
              is_active,
              bay_number,
              users:supervisor_id (
                name
              ),
              loading_snapshots (
                product_id,
                quantity,
                snapshot_time,
                product:product_id (
                  unit_weight
                )
              ),
              loading_task_submissions (
                loading_task_submission_products (
                  quantity,
                  product:product_id (
                    unit_weight
                  )
                )
              )
            ),
            do_master_products (
              id,
              quantity,
              product (
                id,
                name,
                unit_weight,
                product_code
              )
            ),
            notifications (
              user_id,
              users:user_id (
                name
              )
            )
          `)

      if (dateFilter) {
        const startUTC = dateUtils.getDateStartUTC(dateFilter)
        const endUTC = dateUtils.getDateEndUTC(dateFilter)

        // OR (do_date is null AND created_at is on the same day)
        query = query.or(
          `do_date.eq."${startUTC}",and(do_date.is.null,created_at.gte."${startUTC}T00:00:00",created_at.lt."${startUTC}T23:59:59.999")`,
        )
      }

      // Execute the query with ordering by created_at
      const { data, error } = await query.order("created_at", { ascending: true })

      if (error) {
        throw new Error(error.message)
      }

      // Fetch notifications to check assignment status
      const { data: notifications } = await supabase.from("notifications").select("do_id, user_id")

      // Process the data with enhanced logic
      const processedData = (data || []).map((doItem: DoMaster): DOEntry => {
        let loading_status: "pending" | "in-progress" | "completed" = "pending"
        let supervisor_name = ""
        let current_tonnage = 0
        let bay_no = doItem.bay_no
        let latest_snapshot_time: string | null = null

        // Check if there are any loading tasks for this DO
        if (doItem.loading_tasks && doItem.loading_tasks.length > 0) {
          // Get the most recent loading task
          const latestTask = doItem.loading_tasks[doItem.loading_tasks.length - 1]

          // Get supervisor name from loading task
          if (latestTask.users) {
            supervisor_name = Array.isArray(latestTask.users)
              ? latestTask.users[0]?.name || ""
              : latestTask.users.name || ""
          }

          // Update bay number from loading task if available
          if (latestTask.bay_number) {
            bay_no = latestTask.bay_number
          }

          if (latestTask.is_active === true) {
            loading_status = "in-progress"

            // Calculate current tonnage from latest snapshots
            if (latestTask.loading_snapshots && latestTask.loading_snapshots.length > 0) {
              // Find the most recent snapshot time
              latest_snapshot_time = latestTask.loading_snapshots.reduce((latest: string | null, snapshot) => {
                return !latest || new Date(snapshot.snapshot_time) > new Date(latest) ? snapshot.snapshot_time : latest
              }, null)

              const latestSnapshots = latestTask.loading_snapshots.reduce(
                (acc: Record<number, SnapshotData>, snapshot: SnapshotData) => {
                  if (
                    !acc[snapshot.product_id] ||
                    new Date(snapshot.snapshot_time) > new Date(acc[snapshot.product_id].snapshot_time)
                  ) {
                    acc[snapshot.product_id] = snapshot
                  }
                  return acc
                },
                {},
              )

              current_tonnage = Object.values(latestSnapshots).reduce((sum: number, snapshot: SnapshotData) => {
                const weight = snapshot.product?.unit_weight || 0
                return sum + snapshot.quantity * weight / 1000
              }, 0)
            }
          } else if (latestTask.is_active === false) {
            loading_status = "completed"

            // Calculate final tonnage from submissions
            if (latestTask.loading_task_submissions && latestTask.loading_task_submissions.length > 0) {
              const submission = latestTask.loading_task_submissions[0]
              if (submission.loading_task_submission_products) {
                current_tonnage = submission.loading_task_submission_products.reduce(
                  (sum: number, product: SubmissionProductData) => {
                    const weight = product.product?.unit_weight || 0
                    return sum + product.quantity * weight / 1000
                  },
                  0,
                )
              }
            }
          }
        } else if (doItem.notifications && doItem.notifications.length > 0) {
          // If no loading tasks but has notifications (assigned), get supervisor from notifications
          const notification = doItem.notifications[0]
          if (notification.users) {
            supervisor_name = Array.isArray(notification.users)
              ? notification.users[0]?.name || ""
              : notification.users.name || ""
          }
        }

        // Calculate total tonnage and quantity from products and build products array
        let total_tonnage = 0
        let total_quantity = 0
        let product_count = 0
        const products: Array<{ name: string; quantity: number; unit_weight: number }> = []

        if (doItem.do_master_products && doItem.do_master_products.length > 0) {
          doItem.do_master_products.forEach((productItem: DoMasterProduct) => {
            const quantity = productItem.quantity || 0
            const unit_weight = productItem.product?.unit_weight || 0
            const name = productItem.product?.name || "Unknown Product"

            total_quantity += quantity
            total_tonnage += quantity * unit_weight / 1000
            product_count += 1

            products.push({
              name,
              quantity,
              unit_weight,
            })
          })
        }

        // Check if this DO has notifications (for assignment status)
        const has_notifications = notifications?.some((n) => n.do_id === doItem.id)

        return {
          id: doItem.id,
          do_number: doItem.do_number,
          do_date: doItem.do_date,
          created_at: doItem.created_at,
          vehicle_no: doItem.vehicle_no,
          client_name: doItem.client?.name || null, // Updated to use client.name from joined table
          bay_no,
          is_assigned: typeof doItem.is_assigned === "boolean" ? doItem.is_assigned : (has_notifications ?? null),
          loading_status,
          total_tonnage: Math.round(total_tonnage * 100) / 100,
          total_quantity,
          product_count,
          supervisor_name,
          current_tonnage: Math.round(current_tonnage * 100) / 100,
          products,
          transporter_name: doItem.transporter?.name || null,
          has_notifications,
          latest_snapshot_time,
        }
      })

      setAllDOData(processedData)
    } catch (err) {
      console.error("Error fetching DO data:", err)
      setError(err instanceof Error ? err.message : "Failed to fetch DO data")
    } finally {
      setLoading(false)
    }
  }

  // Handle delete DO
  const handleDeleteClick = (doEntry: DOEntry) => {
    setSelectedDOForDelete(doEntry)
    setDeleteModalOpen(true)
  }

  const handleDeleteConfirm = async () => {
    if (!selectedDOForDelete) return

    setDeleting(true)
    try {
      // First, delete related loading tasks and their data
      const { data: loadingTasks } = await supabase
        .from("loading_tasks")
        .select("id")
        .eq("do_id", selectedDOForDelete.id)

      if (loadingTasks && loadingTasks.length > 0) {
        for (const task of loadingTasks) {
          // Delete loading snapshots
          await supabase.from("loading_snapshots").delete().eq("loading_task_id", task.id)

          // Delete loading task submission products
          const { data: submissions } = await supabase
            .from("loading_task_submissions")
            .select("id")
            .eq("loading_task_id", task.id)

          if (submissions && submissions.length > 0) {
            for (const submission of submissions) {
              await supabase
                .from("loading_task_submission_products")
                .delete()
                .eq("loading_task_submission_id", submission.id)
            }

            // Delete loading task submissions
            await supabase.from("loading_task_submissions").delete().eq("loading_task_id", task.id)
          }
        }

        // Delete loading tasks
        await supabase.from("loading_tasks").delete().eq("do_id", selectedDOForDelete.id)
      }

      // Delete DO master products
      await supabase.from("do_master_products").delete().eq("do_master_id", selectedDOForDelete.id)

      // Delete notifications related to this DO
      await supabase.from("notifications").delete().eq("do_id", selectedDOForDelete.id)

      // Finally, delete the DO master record
      const { error: deleteError } = await supabase.from("do_master").delete().eq("id", selectedDOForDelete.id)

      if (deleteError) throw deleteError

      // Refresh the data
      await fetchDOs()
      setDeleteModalOpen(false)
      setSelectedDOForDelete(null)
    } catch (error) {
      console.error("Error deleting DO:", error)
      alert("Failed to delete DO. Please try again.")
    } finally {
      setDeleting(false)
    }
  }

  useEffect(() => {
    fetchDOs()
  }, [dateFilter])

  // Filter data based on active tab
  useEffect(() => {
    if (activeTab === "all") {
      setFilteredData(allDOData)
    } else {
      const filtered = allDOData.filter((item) => item.loading_status === activeTab)
      setFilteredData(filtered)
    }

    // Update counts for each tab
    setPendingCount(allDOData.filter((item) => item.loading_status === "pending").length)
    setActiveCount(allDOData.filter((item) => item.loading_status === "in-progress").length)
    setCompletedCount(allDOData.filter((item) => item.loading_status === "completed").length)
    setAllCount(allDOData.length)
  }, [allDOData, activeTab])

  const getStatusBadge = (status: "pending" | "in-progress" | "completed", row: DOEntry) => {
    switch (status) {
      case "pending":
        return (
          <div className="flex flex-col gap-1">
            <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 border-amber-200">
              <div className="flex items-center space-x-1">
                <div className="w-2 h-2 bg-amber-500 rounded-full"></div>
                <span>Pending</span>
              </div>
            </Badge>
            <Badge
              variant={row.is_assigned ? "outline" : "secondary"}
              className={
                row.is_assigned
                  ? "bg-green-50 text-green-700 border-green-200 text-xs"
                  : "bg-gray-100 text-gray-600 text-xs"
              }
            >
              {row.is_assigned ? "Assigned" : "Not Assigned"}
            </Badge>
          </div>
        )
      case "in-progress":
        const currentTonnage = row.current_tonnage || 0
        const progressPercentage = row.total_tonnage > 0 ? Math.round((currentTonnage / row.total_tonnage) * 100) : 0

        return (
          <div className="flex flex-col gap-1">
            <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100 border-blue-200">
              <div className="flex items-center space-x-1">
                <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></div>
                <span>Active</span>
              </div>
            </Badge>
            <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 text-xs">
              {progressPercentage}% done
            </Badge>
            {row.latest_snapshot_time && (
              <div className="text-xs text-gray-500 flex items-center">
                <Clock className="h-3 w-3 mr-1" />
                {new Date(row.latest_snapshot_time).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </div>
            )}
          </div>
        )
      case "completed":
        return (
          <div className="flex flex-col gap-1">
            <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 border-emerald-200">
              <div className="flex items-center space-x-1">
                <div className="w-2 h-2 bg-emerald-500 rounded-full"></div>
                <span>Completed</span>
              </div>
            </Badge>
            <Badge className="bg-indigo-50 text-indigo-700 border-indigo-200 text-xs">
              <CheckCircle2 className="h-3 w-3 mr-1" />
              {(row.current_tonnage || 0).toFixed(2)} T shipped
            </Badge>
          </div>
        )
      default:
        return (
          <Badge className="bg-gray-100 text-gray-800 hover:bg-gray-100">
            <div className="flex items-center space-x-1">
              <div className="w-2 h-2 bg-gray-500 rounded-full"></div>
              <span>Unknown</span>
            </div>
          </Badge>
        )
    }
  }

  const renderProductsList = (products: Array<{ name: string; quantity: number; unit_weight: number }>) => {
    if (products.length === 0) return "No products"
    if (products.length === 1) return products[0].name

    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="flex items-center space-x-1 cursor-help">
              <span className="truncate max-w-24">{products[0].name}</span>
              <Badge variant="secondary" className="bg-gray-100 text-gray-700 text-xs px-1.5 py-0.5">
                +{products.length - 1}
              </Badge>
              <Info className="h-3 w-3 text-gray-400" />
            </div>
          </TooltipTrigger>
          <TooltipContent side="top" className="max-w-xs">
            <div className="space-y-1">
              <p className="font-medium text-xs">All Products:</p>
              {products.map((product, index) => (
                <div key={index} className="text-xs flex justify-between gap-2">
                  <span className="truncate">{product.name}</span>
                  <span className="text-gray-500 whitespace-nowrap">
                    {product.quantity} × {(product.unit_weight / 1000).toFixed(2)}T
                  </span>
                </div>
              ))}
            </div>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    )
  }

  const renderActionButtons = (row: DOEntry) => {
    // Only show edit/delete for pending and in-progress DOs
    if (row.loading_status === "completed") {
      return <span className="text-gray-400 text-sm">No actions</span>
    }

    return (
      <div className="flex items-center space-x-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => navigateWithDateFilter(`/edit-do/${row.id}`)}
          className="text-blue-600 border-blue-200 hover:bg-blue-50"
        >
          <Edit className="h-3 w-3 mr-1" />
          Edit
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => handleDeleteClick(row)}
          className="text-red-600 border-red-200 hover:bg-red-50"
        >
          <Trash2 className="h-3 w-3 mr-1" />
          Delete
        </Button>
      </div>
    )
  }

  // Format date for display in table (DD/MM/YYYY)
  // const formatDateForTable = (dateString: string | null) => {
  //   if (!dateString) return "N/A"
  //   const date = new Date(dateString)
  //   return date.toLocaleDateString("en-GB", {
  //     day: "2-digit",
  //     month: "2-digit",
  //     year: "numeric",
  //   })
  // }

  const renderMobileCards = (data: DOEntry[]) => (
    <div className="block lg:hidden space-y-4 px-2 sm:px-0">
      {data.map((row) => (
        <div
          key={row.id}
          className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow duration-200"
        >
          <div className="flex flex-col gap-3 mb-4">
            <div className="flex justify-between items-start gap-2">
              <button
                onClick={() => navigateWithDateFilter(`/do-details/${row.id}`)}
                className="text-blue-600 hover:text-blue-800 font-semibold text-lg truncate flex-1 min-w-0 hover:underline transition-colors text-left"
              >
                {row.do_number}
              </button>
              <div className="flex-shrink-0">{getStatusBadge(row.loading_status, row)}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="space-y-2">
              <div className="flex flex-col gap-1">
                <span className="text-gray-500 text-xs font-medium">Created Date</span>
                <span className="font-medium">{formatDateDisplay(row.created_at, "full")}</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-gray-500 text-xs font-medium">Vehicle</span>
                <span className="font-medium truncate">{row.vehicle_no || "N/A"}</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-gray-500 text-xs font-medium">Products</span>
                <div className="font-medium">{renderProductsList(row.products)}</div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-col gap-1">
                <span className="text-gray-500 text-xs font-medium">Client</span>
                <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 text-xs w-fit">
                  {row.client_name || "N/A"}
                </Badge>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-gray-500 text-xs font-medium">Transporter</span>
                <Badge variant="outline" className="bg-purple-50 text-purple-700 border-purple-200 text-xs w-fit">
                  {row.transporter_name || "No Transporter"}
                </Badge>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-gray-500 text-xs font-medium">Tonnage</span>
                {row.loading_status === "in-progress" ? (
                  <div className="space-y-1">
                    <div className="text-sm font-medium">
                      {(row.current_tonnage || 0).toFixed(2)}/{row.total_tonnage.toFixed(2)} T
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-2">
                      <div
                        className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(100, ((row.current_tonnage || 0) / row.total_tonnage) * 100)}%`,
                        }}
                      ></div>
                    </div>
                  </div>
                ) : (
                  <Badge className="bg-indigo-100 text-indigo-800 hover:bg-indigo-100 font-semibold w-fit">
                    {(row.loading_status === "completed" ? (row.current_tonnage || 0) : row.total_tonnage).toFixed(2)} T
                  </Badge>
                )}
              </div>
            </div>
          </div>

          {(row.supervisor_name || row.bay_no) && (
            <div className="mt-4 pt-3 border-t border-gray-100 grid grid-cols-2 gap-3 text-sm">
              {row.supervisor_name && (
                <div className="flex flex-col gap-1">
                  <span className="text-gray-500 text-xs font-medium">Supervisor</span>
                  <span className="font-medium truncate">{row.supervisor_name}</span>
                </div>
              )}
              {row.bay_no && (
                <div className="flex flex-col gap-1">
                  <span className="text-gray-500 text-xs font-medium">Bay</span>
                  <span className="font-medium truncate">{row.bay_no}</span>
                </div>
              )}
            </div>
          )}

          {row.loading_status === "in-progress" && (
            <div className="mt-4 pt-3 border-t border-gray-100">
              <button
                onClick={() => navigateWithDateFilter(`/loading-timer?id=${row.id}`)}
                className="inline-flex items-center text-emerald-600 hover:text-emerald-700 text-sm font-medium hover:underline transition-colors"
              >
                View Loading Progress →
              </button>
            </div>
          )}

          {/* Add action buttons for mobile cards */}
          {(row.loading_status === "pending" || row.loading_status === "in-progress") && (
            <div className="mt-4 pt-3 border-t border-gray-100 flex space-x-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigateWithDateFilter(`/edit-do/${row.id}`)}
                className="text-blue-600 border-blue-200 hover:bg-blue-50 flex-1"
              >
                <Edit className="h-3 w-3 mr-1" />
                Edit
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleDeleteClick(row)}
                className="text-red-600 border-red-200 hover:bg-red-50 flex-1"
              >
                <Trash2 className="h-3 w-3 mr-1" />
                Delete
              </Button>
            </div>
          )}
        </div>
      ))}
    </div>
  )

  const renderSupervisorStatus = (row: DOEntry) => {
    return row.supervisor_name || "N/A"
  }

  const renderBayStatus = (row: DOEntry) => {
    return row.bay_no || "N/A"
  }

  const renderStatusColumn = (row: DOEntry) => {
    return getStatusBadge(row.loading_status, row)
  }

  const renderDesktopTable = (data: DOEntry[]) => (
    <div className="hidden lg:block border border-gray-200 rounded-xl overflow-hidden shadow-sm">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-gradient-to-r from-gray-50 to-gray-100 border-b border-gray-200">
              <TableHead className="font-semibold text-gray-700 py-4">DO Number</TableHead>
              <TableHead className="font-semibold text-gray-700">Created Date</TableHead>
              <TableHead className="font-semibold text-gray-700">Transporter</TableHead>
              <TableHead className="font-semibold text-gray-700">Vehicle</TableHead>
              <TableHead className="font-semibold text-gray-700">Client</TableHead>
              <TableHead className="font-semibold text-gray-700">Products</TableHead>
              <TableHead className="font-semibold text-gray-700 text-center">Total Qty</TableHead>
              <TableHead className="font-semibold text-gray-700 text-center">Tonnage</TableHead>
              {(activeTab === "in-progress" ||
                activeTab === "completed" ||
                activeTab === "pending" ||
                activeTab === "all") && <TableHead className="font-semibold text-gray-700">Supervisor</TableHead>}
              {(activeTab === "in-progress" || activeTab === "completed" || activeTab === "all") && (
                <TableHead className="font-semibold text-gray-700">Bay</TableHead>
              )}
              <TableHead className="font-semibold text-gray-700">Status</TableHead>
              <TableHead className="font-semibold text-gray-700">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((row, index) => (
              <TableRow
                key={row.id}
                className={`hover:bg-gray-50 transition-colors ${index % 2 === 0 ? "bg-white" : "bg-gray-25"}`}
              >
                <TableCell className="py-4">
                  <button
                    onClick={() => navigateWithDateFilter(`/do-details/${row.id}`)}
                    className="text-blue-600 hover:text-blue-800 font-semibold hover:underline transition-colors"
                  >
                    {row.do_number}
                  </button>
                </TableCell>
                <TableCell className="text-gray-600">{formatDateDisplay(row.created_at, "full")}</TableCell>
                <TableCell>
                  <Badge variant="outline" className="bg-purple-50 text-purple-700 border-purple-200">
                    {row.transporter_name || "No Transporter"}
                  </Badge>
                </TableCell>
                <TableCell className="font-medium">{row.vehicle_no || "N/A"}</TableCell>
                <TableCell>
                  <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">
                    {row.client_name || "N/A"}
                  </Badge>
                </TableCell>
                <TableCell className="max-w-48">
                  <div className="font-medium">{renderProductsList(row.products)}</div>
                </TableCell>
                <TableCell className="text-center">
                  <Badge variant="outline" className="bg-gray-50 text-gray-700 border-gray-300">
                    {row.total_quantity}
                  </Badge>
                </TableCell>
                <TableCell className="text-center">
                  {row.loading_status === "in-progress" ? (
                    <div className="flex flex-col items-center space-y-2">
                      <div className="w-full h-3 bg-gray-200 rounded-full relative">
                        <div
                          className="bg-blue-600 h-3 rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.min(100, ((row.current_tonnage || 0) / row.total_tonnage) * 100)}%`,
                          }}
                        ></div>
                      </div>
                      <span className="text-sm font-medium whitespace-nowrap">
                        {(row.current_tonnage || 0).toFixed(2)}/{row.total_tonnage.toFixed(2)} T
                      </span>
                    </div>
                  ) : (
                    <Badge className="bg-indigo-100 text-indigo-800 hover:bg-indigo-100 font-semibold">
                      {(row.loading_status === "completed" ? (row.current_tonnage || 0) : row.total_tonnage).toFixed(2)} T
                    </Badge>
                  )}
                </TableCell>
                {(activeTab === "in-progress" ||
                  activeTab === "completed" ||
                  activeTab === "pending" ||
                  activeTab === "all") && <TableCell>{renderSupervisorStatus(row)}</TableCell>}
                {(activeTab === "in-progress" || activeTab === "completed" || activeTab === "all") && (
                  <TableCell>{renderBayStatus(row)}</TableCell>
                )}
                <TableCell>{renderStatusColumn(row)}</TableCell>
                <TableCell>{renderActionButtons(row)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )

  if (loading) {
    return (
      <div className="border border-gray-200 rounded-xl p-8 flex items-center justify-center bg-white">
        <div className="flex items-center space-x-3">
          <Loader2 className="h-6 w-6 animate-spin text-blue-500" />
          <span className="text-gray-600 font-medium">
            {dateFilter
              ? `Loading orders for ${formatDateDisplay(dateFilter, "full")}...`
              : "Loading all delivery orders..."}
          </span>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="border border-red-200 rounded-xl p-8 text-center bg-red-50">
        <div className="text-red-600 mb-2 font-semibold">Error loading data</div>
        <div className="text-sm text-red-500">{error}</div>
      </div>
    )
  }

  if (allDOData.length === 0) {
    return (
      <div className="border border-gray-200 rounded-xl p-8 text-center bg-white">
        <Package className="h-16 w-16 mx-auto mb-4 text-gray-300" />
        <div className="text-gray-600 font-medium mb-2">
          {dateFilter
            ? `No delivery orders found for ${formatDateDisplay(dateFilter, "full")}`
            : "No delivery orders found"}
        </div>
        <button
          onClick={() => navigateWithDateFilter("/create-do")}
          className="text-blue-600 hover:text-blue-800 font-medium hover:underline"
        >
          Create your first DO
        </button>
      </div>
    )
  }

  return (
    <div className="w-full overflow-hidden">
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        {/* Enhanced Tab Navigation */}
        <div className="border-b border-gray-200 mb-6">
          <TabsList className="grid w-full grid-cols-4 bg-gray-100 h-16 p-1 rounded-lg overflow-x-auto">
            <TabsTrigger
              value="all"
              className="flex flex-col items-center justify-center py-2 px-2 data-[state=active]:bg-white data-[state=active]:text-gray-700 data-[state=active]:shadow-sm rounded-md transition-all min-w-[70px]"
            >
              <Package className="h-3.5 w-3.5 mb-1" />
              <span className="text-[10px] font-medium">All</span>
              <Badge
                variant="secondary"
                className="mt-1 h-4 px-1.5 text-[8px] bg-gray-100 text-gray-800 border-gray-200"
              >
                {allCount}
              </Badge>
            </TabsTrigger>
            <TabsTrigger
              value="pending"
              className="flex flex-col items-center justify-center py-2 px-2 data-[state=active]:bg-white data-[state=active]:text-amber-700 data-[state=active]:shadow-sm rounded-md transition-all min-w-[70px]"
            >
              <AlertCircle className="h-3.5 w-3.5 mb-1" />
              <span className="text-[10px] font-medium">Pending</span>
              <Badge
                variant="secondary"
                className="mt-1 h-4 px-1.5 text-[8px] bg-amber-100 text-amber-800 border-amber-200"
              >
                {pendingCount}
              </Badge>
            </TabsTrigger>
            <TabsTrigger
              value="in-progress"
              className="flex flex-col items-center justify-center py-2 px-2 data-[state=active]:bg-white data-[state=active]:text-blue-700 data-[state=active]:shadow-sm rounded-md transition-all min-w-[70px]"
            >
              <Activity className="h-3.5 w-3.5 mb-1" />
              <span className="text-[10px] font-medium">Active</span>
              <Badge
                variant="secondary"
                className="mt-1 h-4 px-1.5 text-[8px] bg-blue-100 text-blue-800 border-blue-200"
              >
                {activeCount}
              </Badge>
            </TabsTrigger>
            <TabsTrigger
              value="completed"
              className="flex flex-col items-center justify-center py-2 px-2 data-[state=active]:bg-white data-[state=active]:text-emerald-700 data-[state=active]:shadow-sm rounded-md transition-all min-w-[70px]"
            >
              <CheckCircle className="h-3.5 w-3.5 mb-1" />
              <span className="text-[10px] font-medium">Done</span>
              <Badge
                variant="secondary"
                className="mt-1 h-4 px-1.5 text-[8px] bg-emerald-100 text-emerald-800 border-emerald-200"
              >
                {completedCount}
              </Badge>
            </TabsTrigger>
          </TabsList>
        </div>

        {/* Tab Content */}
        {["all", "pending", "in-progress", "completed"].map((tabValue) => (
          <TabsContent key={tabValue} value={tabValue} className="mt-0">
            {filteredData.length === 0 ? (
              <div className="text-center p-12 text-gray-500 border border-gray-200 rounded-xl bg-gray-50">
                <Package className="h-16 w-16 mx-auto mb-4 text-gray-300" />
                <p className="text-lg font-medium mb-2">No {tabValue.replace("-", " ")} orders</p>
                <p className="text-sm text-gray-400">
                  {tabValue === "pending" && "New DOs will appear here when created"}
                  {tabValue === "in-progress" && "Active loading operations will be shown here"}
                  {tabValue === "completed" && "Finished loading operations will be listed here"}
                  {tabValue === "all" && "All DOs will be shown here"}
                </p>
              </div>
            ) : (
              <>
                {renderMobileCards(filteredData)}
                {renderDesktopTable(filteredData)}
              </>
            )}
          </TabsContent>
        ))}
      </Tabs>

      {/* Delete Confirmation Modal */}
      <Dialog open={deleteModalOpen} onOpenChange={setDeleteModalOpen}>
        <DialogContent className="w-[95vw] max-w-md mx-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center space-x-2 text-red-600">
              <AlertTriangle className="h-5 w-5" />
              <span>Delete Delivery Order</span>
            </DialogTitle>
            <DialogDescription className="text-gray-600">
              Are you sure you want to delete DO: <strong>{selectedDOForDelete?.do_number}</strong>?
              <br />
              <br />
              This action will permanently remove:
              <ul className="list-disc list-inside mt-2 space-y-1 text-sm">
                <li>The delivery order and all its products</li>
                <li>Any associated loading tasks and snapshots</li>
                <li>All related notifications</li>
              </ul>
              <br />
              <span className="text-red-600 font-medium">This action cannot be undone.</span>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex space-x-2">
            <Button variant="outline" onClick={() => setDeleteModalOpen(false)} disabled={deleting} className="flex-1">
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDeleteConfirm} disabled={deleting} className="flex-1">
              {deleting ? (
                <>
                  <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                  Deleting...
                </>
              ) : (
                <>
                  <Trash2 className="h-3 w-3 mr-1" />
                  Delete DO
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

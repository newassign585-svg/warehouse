"use client"

import { useEffect, useState } from "react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import Link from "next/link"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { Loader2, Package, AlertCircle, Activity, CheckCircle, Info } from "lucide-react"

interface DOEntry {
  id: number
  do_number: string
  do_date: string | null
  created_at: string | null
  vehicle_no: string | null
  client_name: string | null
  transporter_name?: string | null
  bay_no?: string | null
  is_assigned: boolean | null
  loading_status: "pending" | "in-progress" | "completed"
  total_tonnage: number
  total_quantity: number
  product_count: number
  supervisor_name?: string
  current_tonnage?: number
  completion_percentage?: number
  products: Array<{
    name: string
    quantity: number
    unit_weight: number
  }>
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
  users?: {
    name: string
  }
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
  client_name: string | null
  invoice_number: string | null
  loading_tasks?: LoadingTask[]
  do_master_products?: DoMasterProduct[]
  transporter?: {
    name: string
  }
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



export default function EnhancedDOTable({ dateFilter }: DOTableProps) {
  const [allDOData, setAllDOData] = useState<DOEntry[]>([])
  const [filteredData, setFilteredData] = useState<DOEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState("all")

  const supabase = createClientComponentClient()

  useEffect(() => {
    async function fetchDOs() {
      setLoading(true)
      try {
        // Enhanced query to get more detailed information
        let query = supabase.from("do_master").select(`
            *,
            transporter:transporter_id (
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
            )
          `)

        // Add date filter based on created_at if provided
        if (dateFilter) {
          const filterDate = new Date(dateFilter)
          const startOfDay = new Date(filterDate.setHours(0, 0, 0, 0)).toISOString()
          const endOfDay = new Date(filterDate.setHours(23, 59, 59, 999)).toISOString()
          query = query.gte("created_at", startOfDay).lte("created_at", endOfDay)
        }

        // Execute the query with ordering by created_at
        const { data, error } = await query.order("created_at", { ascending: false })

        if (error) {
          throw new Error(error.message)
        }

        // Process the data with enhanced logic
        const processedData = (data || []).map((doItem: DoMaster): DOEntry => {
          let loading_status: "pending" | "in-progress" | "completed" = "pending"
          let supervisor_name = ""
          let current_tonnage = 0
          let bay_no = doItem.bay_no
          let completion_percentage = 0

          // Get transporter name
          const transporter_name = Array.isArray(doItem.transporter)
            ? doItem.transporter[0]?.name || null
            : doItem.transporter?.name || null

          // Check if there are any loading tasks for this DO
          if (doItem.loading_tasks && doItem.loading_tasks.length > 0) {
            // Get the most recent loading task
            const latestTask = doItem.loading_tasks[doItem.loading_tasks.length - 1]

            // Get supervisor name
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
                  return sum + snapshot.quantity * weight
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
                      return sum + product.quantity * weight
                    },
                    0,
                  )
                }
              }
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
              total_tonnage += quantity * unit_weight
              product_count += 1

              products.push({
                name,
                quantity,
                unit_weight,
              })
            })
          }

          // Calculate completion percentage
          if (total_tonnage > 0) {
            completion_percentage = Math.round((current_tonnage / total_tonnage) * 100)
          }

          return {
            id: doItem.id,
            do_number: doItem.do_number,
            do_date: doItem.do_date,
            created_at: doItem.created_at,
            vehicle_no: doItem.vehicle_no,
            client_name: doItem.client_name,
            transporter_name,
            bay_no,
            is_assigned: doItem.is_assigned,
            loading_status,
            total_tonnage: Math.round(total_tonnage * 100) / 100,
            total_quantity,
            product_count,
            supervisor_name,
            current_tonnage: Math.round(current_tonnage * 100) / 100,
            completion_percentage,
            products,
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

    fetchDOs()
  }, [supabase, dateFilter])

  // Filter data based on active tab
  useEffect(() => {
    if (activeTab === "all") {
      setFilteredData(allDOData)
    } else {
      const filtered = allDOData.filter((item) => item.loading_status === activeTab)
      setFilteredData(filtered)
    }
  }, [allDOData, activeTab])

  // Get counts for each tab
  const pendingCount = allDOData.filter((item) => item.loading_status === "pending").length
  const activeCount = allDOData.filter((item) => item.loading_status === "in-progress").length
  const completedCount = allDOData.filter((item) => item.loading_status === "completed").length

  const getStatusBadge = (status: "pending" | "in-progress" | "completed") => {
    switch (status) {
      case "pending":
        return (
          <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100 border-amber-200">
            <div className="flex items-center space-x-1">
              <div className="w-2 h-2 bg-amber-500 rounded-full"></div>
              <span>Pending</span>
            </div>
          </Badge>
        )
      case "in-progress":
        return (
          <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100 border-blue-200">
            <div className="flex items-center space-x-1">
              <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></div>
              <span>Active</span>
            </div>
          </Badge>
        )
      case "completed":
        return (
          <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 border-emerald-200">
            <div className="flex items-center space-x-1">
              <div className="w-2 h-2 bg-emerald-500 rounded-full"></div>
              <span>Completed</span>
            </div>
          </Badge>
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
                    {product.quantity} × {product.unit_weight}kg
                  </span>
                </div>
              ))}
            </div>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    )
  }

  // Update the renderSupervisorStatus function
  const renderSupervisorStatus = (row: DOEntry) => {
    return row.supervisor_name ? (
      <div className="flex flex-col">
        <span className="font-medium">{row.supervisor_name}</span>
      </div>
    ) : (
      <span className="text-gray-500 text-sm">Not Assigned</span>
    )
  }

  // Update the renderBayStatus function
  const renderBayStatus = (row: DOEntry) => {
    return row.bay_no ? (
      <div className="flex flex-col">
        <span className="font-medium">{row.bay_no}</span>
        {row.loading_status === "in-progress" && (
          <span className="text-xs text-blue-600">{row.completion_percentage}% Complete</span>
        )}
      </div>
    ) : (
      <span className="text-gray-500 text-sm">Not Assigned</span>
    )
  }

  // Add new renderStatusColumn function
  const renderStatusColumn = (row: DOEntry) => {
    if (row.loading_status === "pending") {
      return row.is_assigned ? (
        <Badge className="bg-green-100 text-green-800 border-green-200">Assigned</Badge>
      ) : (
        <Badge className="bg-amber-100 text-amber-800 border-amber-200">Not Assigned</Badge>
      )
    } else if (row.loading_status === "in-progress") {
      return (
        <div className="flex flex-col items-center space-y-1">
          <div className="w-3 h-12 bg-gray-200 rounded-full relative">
            <div
              className="bg-blue-600 rounded-full transition-all duration-300 absolute bottom-0 w-full"
              style={{ height: `${row.completion_percentage}%` }}
            ></div>
          </div>
          <span className="text-xs font-medium text-blue-600">{row.completion_percentage}%</span>
        </div>
      )
    } else if (row.loading_status === "completed") {
      return (
        <div className="flex flex-col items-center space-y-1">
          <Badge className="bg-green-100 text-green-800 border-green-200">Completed</Badge>
          <span className="text-xs font-medium text-green-600">{row.completion_percentage}%</span>
        </div>
      )
    }
    return null
  }

  const renderMobileCards = (data: DOEntry[]) => (
    <div className="block lg:hidden space-y-4 px-2 sm:px-0">
      {data.map((row) => (
        <div
          key={row.id}
          className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow duration-200"
        >
          <div className="flex flex-col gap-3 mb-4">
            <div className="flex justify-between items-start gap-2">
              <Link
                href={`/do-details/${row.id}`}
                className="text-blue-600 hover:text-blue-800 font-semibold text-lg truncate flex-1 min-w-0 hover:underline transition-colors"
              >
                {row.do_number}
              </Link>
              <div className="flex-shrink-0">{getStatusBadge(row.loading_status)}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="space-y-2">
              <div className="flex flex-col gap-1">
                <span className="text-gray-500 text-xs font-medium">Created Date</span>
                <span className="font-medium">
                  {row.created_at
                    ? new Date(row.created_at).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })
                    : "N/A"}
                </span>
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
                <span className="text-gray-500 text-xs font-medium">Quantity</span>
                <Badge variant="outline" className="bg-gray-50 text-gray-700 border-gray-300 text-xs w-fit">
                  {row.total_quantity} items
                </Badge>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-gray-500 text-xs font-medium">Tonnage</span>
                {row.loading_status === "in-progress" ? (
                  <div className="space-y-1">
                    <div className="text-sm font-medium">
                      {row.current_tonnage}/{row.total_tonnage} tons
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
                    {row.loading_status === "completed" ? row.current_tonnage : row.total_tonnage} tons
                  </Badge>
                )}
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-gray-100 grid grid-cols-2 gap-3 text-sm">
            <div className="flex flex-col gap-1">
              <span className="text-gray-500 text-xs font-medium">Transporter</span>
              <Badge variant="outline" className="bg-purple-50 text-purple-700 border-purple-200 text-xs w-fit">
                {row.transporter_name || "No Transporter"}
              </Badge>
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
          </div>

          {row.loading_status === "in-progress" && (
            <div className="mt-4 pt-3 border-t border-gray-100">
              <Link
                href={`/loading-timer?id=${row.id}`}
                className="inline-flex items-center text-emerald-600 hover:text-emerald-700 text-sm font-medium hover:underline transition-colors"
              >
                View Loading Progress →
              </Link>
            </div>
          )}
        </div>
      ))}
    </div>
  )

  const renderDesktopTable = (data: DOEntry[]) => (
    <div className="hidden lg:block border border-gray-200 rounded-xl overflow-hidden shadow-sm">
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-gradient-to-r from-gray-50 to-gray-100 border-b border-gray-200">
              <TableHead className="font-semibold text-gray-700 py-4">DO Number</TableHead>
              <TableHead className="font-semibold text-gray-700">Created Date</TableHead>
              <TableHead className="font-semibold text-gray-700">Client</TableHead>
              <TableHead className="font-semibold text-gray-700">Transporter</TableHead>
              <TableHead className="font-semibold text-gray-700">Products</TableHead>
              <TableHead className="font-semibold text-gray-700 text-center">Total Qty</TableHead>
              <TableHead className="font-semibold text-gray-700 text-center">Tonnage</TableHead>
              <TableHead className="font-semibold text-gray-700">Supervisor</TableHead>
              <TableHead className="font-semibold text-gray-700">Bay</TableHead>
              <TableHead className="font-semibold text-gray-700">Vehicle</TableHead>
              <TableHead className="font-semibold text-gray-700">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((row, index) => (
              <TableRow
                key={row.id}
                className={`hover:bg-gray-50 transition-colors ${index % 2 === 0 ? "bg-white" : "bg-gray-25"}`}
              >
                <TableCell className="py-4">
                  <Link
                    href={`/do-details/${row.id}`}
                    className="text-blue-600 hover:text-blue-800 font-semibold hover:underline transition-colors"
                  >
                    {row.do_number}
                  </Link>
                </TableCell>
                <TableCell className="text-gray-600">
                  {row.created_at
                    ? new Date(row.created_at).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })
                    : "N/A"}
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">
                    {row.client_name || "N/A"}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className="bg-purple-50 text-purple-700 border-purple-200">
                    {row.transporter_name || "No Transporter"}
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
                      <span className="text-sm font-medium whitespace-nowrap">
                        {row.current_tonnage}/{row.total_tonnage} tons
                      </span>
                      <div className="w-3 h-8 bg-gray-200 rounded-full relative">
                        <div
                          className="bg-blue-600 rounded-full transition-all duration-300 absolute bottom-0 w-full"
                          style={{
                            height: `${Math.min(100, ((row.current_tonnage || 0) / row.total_tonnage) * 100)}%`,
                          }}
                        ></div>
                      </div>
                    </div>
                  ) : (
                    <Badge className="bg-indigo-100 text-indigo-800 hover:bg-indigo-100 font-semibold">
                      {row.loading_status === "completed" ? row.current_tonnage : row.total_tonnage} tons
                    </Badge>
                  )}
                </TableCell>
                <TableCell>{renderSupervisorStatus(row)}</TableCell>
                <TableCell>{renderBayStatus(row)}</TableCell>
                <TableCell className="font-medium">{row.vehicle_no || "N/A"}</TableCell>
                <TableCell>{renderStatusColumn(row)}</TableCell>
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
          <span className="text-gray-600 font-medium">Loading delivery orders...</span>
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
          {dateFilter ? "No delivery orders found for the selected date" : "No delivery orders found"}
        </div>
        <Link href="/create-do" className="text-blue-600 hover:text-blue-800 font-medium hover:underline">
          Create your first DO
        </Link>
      </div>
    )
  }

  return (
    <div className="w-full overflow-hidden">
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        {/* Enhanced Tab Navigation */}
        <div className="border-b border-gray-200 mb-6">
          <TabsList className="grid w-full grid-cols-4 bg-gray-100 h-14 p-1 rounded-lg">
            <TabsTrigger
              value="all"
              className="flex items-center space-x-2 data-[state=active]:bg-white data-[state=active]:text-gray-700 data-[state=active]:shadow-sm rounded-md transition-all"
            >
              <Package className="h-4 w-4" />
              <span className="hidden sm:inline font-medium">All</span>
              <span className="sm:hidden font-medium">A</span>
              <Badge variant="secondary" className="ml-1 bg-gray-100 text-gray-800 border-gray-200">
                {allDOData.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger
              value="pending"
              className="flex items-center space-x-2 data-[state=active]:bg-white data-[state=active]:text-amber-700 data-[state=active]:shadow-sm rounded-md transition-all"
            >
              <AlertCircle className="h-4 w-4" />
              <span className="hidden sm:inline font-medium">Pending</span>
              <span className="sm:hidden font-medium">P</span>
              <Badge variant="secondary" className="ml-1 bg-amber-100 text-amber-800 border-amber-200">
                {pendingCount}
              </Badge>
            </TabsTrigger>
            <TabsTrigger
              value="in-progress"
              className="flex items-center space-x-2 data-[state=active]:bg-white data-[state=active]:text-blue-700 data-[state=active]:shadow-sm rounded-md transition-all"
            >
              <Activity className="h-4 w-4" />
              <span className="hidden sm:inline font-medium">Active</span>
              <span className="sm:hidden font-medium">A</span>
              <Badge variant="secondary" className="ml-1 bg-blue-100 text-blue-800 border-blue-200">
                {activeCount}
              </Badge>
            </TabsTrigger>
            <TabsTrigger
              value="completed"
              className="flex items-center space-x-2 data-[state=active]:bg-white data-[state=active]:text-emerald-700 data-[state=active]:shadow-sm rounded-md transition-all"
            >
              <CheckCircle className="h-4 w-4" />
              <span className="hidden sm:inline font-medium">Completed</span>
              <span className="sm:hidden font-medium">C</span>
              <Badge variant="secondary" className="ml-1 bg-emerald-100 text-emerald-800 border-emerald-200">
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
                <p className="text-lg font-medium mb-2">
                  {tabValue === "all" ? "No delivery orders found" : `No ${tabValue.replace("-", " ")} orders`}
                </p>
                <p className="text-sm text-gray-400">
                  {tabValue === "all" && "All DOs will appear here when created"}
                  {tabValue === "pending" && "New DOs will appear here when created"}
                  {tabValue === "in-progress" && "Active loading operations will be shown here"}
                  {tabValue === "completed" && "Finished loading operations will be listed here"}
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
    </div>
  )
}

"use client"

import { useEffect, useState } from "react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import Link from "next/link"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { Loader2, Package } from "lucide-react"

interface DOEntry {
  id: number
  do_number: string
  do_date: string | null
  vehicle_no: string | null
  client_name: string | null
  bay_no?: string | null
  is_assigned: boolean | null
  loading_status: "pending" | "in-progress" | "completed"
  total_tonnage: number
  total_quantity: number
  product_count: number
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
}

interface DoMaster {
  id: number
  do_number: string
  do_date: string | null
  vehicle_no: string | null
  bay_no: string | null
  is_assigned: boolean | null
  created_at: string | null
  client_name: string | null
  invoice_number: string | null
  loading_tasks?: LoadingTask[]
  do_master_products?: DoMasterProduct[]
}

export default function DOTable({ dateFilter }: DOTableProps) {
  const [doData, setDoData] = useState<DOEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const supabase = createClientComponentClient()

  useEffect(() => {
    async function fetchDOs() {
      setLoading(true)
      try {
        // Start with the base query - fetch DO data with loading tasks and products
        let query = supabase.from("do_master").select(`
            *,
            loading_tasks (
              id,
              is_active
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

        // Add date filter if provided
        if (dateFilter) {
          const formattedDate = new Date(dateFilter).toISOString().split("T")[0]
          query = query.eq("do_date", formattedDate)
        }

        // Execute the query with ordering
        const { data, error } = await query.order("created_at", { ascending: false })

        if (error) {
          throw new Error(error.message)
        }

        // Process the data to determine loading status and calculate tonnage
        const processedData = (data || []).map((doItem: DoMaster): DOEntry => {
          let loading_status: "pending" | "in-progress" | "completed" = "pending"

          // Check if there are any loading tasks for this DO
          if (doItem.loading_tasks && doItem.loading_tasks.length > 0) {
            // Get the most recent loading task (assuming the last one in the array)
            const latestTask = doItem.loading_tasks[doItem.loading_tasks.length - 1]

            if (latestTask.is_active === true) {
              loading_status = "in-progress"
            } else if (latestTask.is_active === false) {
              loading_status = "completed"
            }
          }

          // Calculate total tonnage and quantity from products
          let total_tonnage = 0
          let total_quantity = 0
          let product_count = 0

          if (doItem.do_master_products && doItem.do_master_products.length > 0) {
            doItem.do_master_products.forEach((productItem: DoMasterProduct) => {
              const quantity = productItem.quantity || 0
              const unit_weight = productItem.product?.unit_weight || 0

              total_quantity += quantity
              total_tonnage += quantity * unit_weight
              product_count += 1
            })
          }

          return {
            id: doItem.id,
            do_number: doItem.do_number,
            do_date: doItem.do_date,
            vehicle_no: doItem.vehicle_no,
            client_name: doItem.client_name,
            bay_no: doItem.bay_no,
            is_assigned: doItem.is_assigned,
            loading_status,
            total_tonnage: Math.round(total_tonnage * 100) / 100, // Round to 2 decimal places
            total_quantity,
            product_count,
          }
        })

        setDoData(processedData)
      } catch (err) {
        console.error("Error fetching DO data:", err)
        setError(err instanceof Error ? err.message : "Failed to fetch DO data")
      } finally {
        setLoading(false)
      }
    }

    fetchDOs()
  }, [supabase, dateFilter])

  const getStatusBadge = (status: "pending" | "in-progress" | "completed") => {
    switch (status) {
      case "pending":
        return (
          <Badge className="bg-yellow-100 text-yellow-800 hover:bg-yellow-100">
            <div className="flex items-center space-x-1">
              <div className="w-2 h-2 bg-yellow-500 rounded-full"></div>
              <span>Pending</span>
            </div>
          </Badge>
        )
      case "in-progress":
        return (
          <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100">
            <div className="flex items-center space-x-1">
              <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></div>
              <span>In Progress</span>
            </div>
          </Badge>
        )
      case "completed":
        return (
          <Badge className="bg-green-100 text-green-800 hover:bg-green-100">
            <div className="flex items-center space-x-1">
              <div className="w-2 h-2 bg-green-500 rounded-full"></div>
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

  if (loading) {
    return (
      <div className="border border-gray-200 rounded-md p-4 md:p-8 flex items-center justify-center">
        <div className="flex items-center space-x-2">
          <Loader2 className="h-5 w-5 animate-spin text-gray-500" />
          <span className="text-gray-500 text-sm md:text-base">Loading delivery orders...</span>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="border border-gray-200 rounded-md p-4 md:p-8 text-center">
        <div className="text-red-500 mb-2 text-sm md:text-base">Error loading data</div>
        <div className="text-xs md:text-sm text-gray-500">{error}</div>
      </div>
    )
  }

  if (doData.length === 0) {
    return (
      <div className="border border-gray-200 rounded-md p-4 md:p-8 text-center">
        <div className="text-gray-500 text-sm md:text-base">
          {dateFilter ? "No delivery orders found for the selected date" : "No delivery orders found"}
        </div>
        <Link href="/create-do" className="text-blue-600 hover:underline text-xs md:text-sm mt-2 inline-block">
          Create your first DO
        </Link>
      </div>
    )
  }

  return (
    <div className="w-full overflow-hidden">
      {/* Mobile Card Layout - Hidden on desktop */}
      <div className="block md:hidden space-y-4 px-2 sm:px-0">
        {doData.map((row) => (
          <div key={row.id} className="bg-white border border-gray-200 rounded-lg p-3 sm:p-4 shadow-sm w-full min-w-0">
            <div className="flex flex-col gap-2 mb-3">
              <div className="flex justify-between items-start gap-2">
                <Link
                  href={`/do-details/${row.id}`}
                  className="text-blue-600 hover:underline font-semibold text-base sm:text-lg truncate flex-1 min-w-0"
                >
                  {row.do_number}
                </Link>
                <div className="flex-shrink-0">{getStatusBadge(row.loading_status)}</div>
              </div>
            </div>

            <div className="space-y-2 text-xs sm:text-sm">
              <div className="flex justify-between items-center gap-2">
                <span className="text-gray-500 flex-shrink-0">Date:</span>
                <span className="font-medium text-right truncate">
                  {row.do_date
                    ? new Date(row.do_date).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })
                    : "N/A"}
                </span>
              </div>

              <div className="flex justify-between items-center gap-2">
                <span className="text-gray-500 flex-shrink-0">Vehicle:</span>
                <span className="font-medium text-right truncate">{row.vehicle_no || "N/A"}</span>
              </div>

              <div className="flex justify-between items-start gap-2">
                <span className="text-gray-500 flex-shrink-0">Client:</span>
                <div className="flex-1 min-w-0 flex justify-end">
                  <Badge
                    variant="outline"
                    className="bg-blue-50 text-blue-700 border-blue-200 text-xs max-w-full truncate"
                    title={row.client_name || "N/A"}
                  >
                    {row.client_name || "N/A"}
                  </Badge>
                </div>
              </div>

              {/* Tonnage Information */}
              <div className="flex justify-between items-center gap-2 pt-2 border-t border-gray-100">
                <span className="text-gray-500 flex items-center gap-1 flex-shrink-0">
                  <Package className="h-3 w-3" />
                  Products:
                </span>
                <span className="font-medium text-gray-900">{row.product_count} items</span>
              </div>

              <div className="flex justify-between items-center gap-2">
                <span className="text-gray-500 flex-shrink-0">Total Quantity:</span>
                <span className="font-medium text-gray-900">{row.total_quantity} boxes</span>
              </div>

              <div className="flex justify-between items-center gap-2">
                <span className="text-gray-500 flex-shrink-0">Total Tonnage:</span>
                <Badge className="bg-indigo-100 text-indigo-800 hover:bg-indigo-100 font-semibold flex-shrink-0">
                  {row.total_tonnage} tons
                </Badge>
              </div>

              <div className="flex justify-between items-center gap-2 pt-2 border-t border-gray-100">
                <span className="text-gray-500 flex-shrink-0">Assignment:</span>
                <div className="flex-shrink-0">
                  {row.is_assigned ? (
                    <Badge className="bg-green-100 text-green-800 hover:bg-green-100 text-xs">
                      <div className="flex items-center space-x-1">
                        <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                        <span>Assigned</span>
                      </div>
                    </Badge>
                  ) : (
                    <Badge className="bg-gray-100 text-gray-800 hover:bg-gray-100 text-xs">
                      <div className="flex items-center space-x-1">
                        <div className="w-2 h-2 bg-gray-500 rounded-full"></div>
                        <span>Unassigned</span>
                      </div>
                    </Badge>
                  )}
                </div>
              </div>
            </div>

            {row.loading_status === "in-progress" && (
              <div className="mt-3 pt-3 border-t border-gray-100">
                <Link
                  href={`/loading-timer?id=${row.id}`}
                  className="text-green-600 hover:underline text-sm font-medium"
                >
                  View Loading Progress →
                </Link>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Desktop Table Layout - Hidden on mobile */}
      <div className="hidden md:block border border-gray-200 rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-gray-50">
                <TableHead className="font-medium whitespace-nowrap">DO Number</TableHead>
                <TableHead className="font-medium whitespace-nowrap">DO Date</TableHead>
                <TableHead className="font-medium whitespace-nowrap">Vehicle No</TableHead>
                <TableHead className="font-medium whitespace-nowrap">Client Name</TableHead>
                <TableHead className="font-medium whitespace-nowrap text-center">Products</TableHead>
                <TableHead className="font-medium whitespace-nowrap text-center">Total Quantity</TableHead>
                <TableHead className="font-medium whitespace-nowrap text-center">Total Tonnage</TableHead>
                <TableHead className="font-medium whitespace-nowrap">Loading Status</TableHead>
                <TableHead className="font-medium whitespace-nowrap">Assignment</TableHead>
                <TableHead className="font-medium whitespace-nowrap">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {doData.map((row) => (
                <TableRow key={row.id} className="hover:bg-gray-50 transition-colors">
                  <TableCell className="whitespace-nowrap">
                    <Link href={`/do-details/${row.id}`} className="text-blue-600 hover:underline font-medium">
                      {row.do_number}
                    </Link>
                  </TableCell>
                  <TableCell className="text-gray-600 whitespace-nowrap">
                    {row.do_date
                      ? new Date(row.do_date).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })
                      : "N/A"}
                  </TableCell>
                  <TableCell className="font-medium whitespace-nowrap">{row.vehicle_no || "N/A"}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">
                      {row.client_name || "N/A"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-center whitespace-nowrap">
                    <div className="flex items-center justify-center gap-1">
                      <Package className="h-4 w-4 text-gray-500" />
                      <span className="font-medium">{row.product_count}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-center whitespace-nowrap">
                    <Badge variant="outline" className="bg-gray-50 text-gray-700 border-gray-300">
                      {row.total_quantity} boxes
                    </Badge>
                  </TableCell>
                  <TableCell className="text-center whitespace-nowrap">
                    <Badge className="bg-indigo-100 text-indigo-800 hover:bg-indigo-100 font-semibold">
                      {row.total_tonnage} tons
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{getStatusBadge(row.loading_status)}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {row.is_assigned ? (
                      <Badge className="bg-green-100 text-green-800 hover:bg-green-100">
                        <div className="flex items-center space-x-1">
                          <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                          <span>Assigned</span>
                        </div>
                      </Badge>
                    ) : (
                      <Badge className="bg-gray-100 text-gray-800 hover:bg-gray-100">
                        <div className="flex items-center space-x-1">
                          <div className="w-2 h-2 bg-gray-500 rounded-full"></div>
                          <span>Unassigned</span>
                        </div>
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {row.loading_status === "in-progress" && (
                      <Link
                        href={`/loading-timer?id=${row.id}`}
                        className="text-green-600 hover:underline text-sm font-medium"
                      >
                        View
                      </Link>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  )
}

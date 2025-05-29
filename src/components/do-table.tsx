"use client"

import { useEffect, useState } from "react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import Link from "next/link"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { Loader2 } from "lucide-react"

interface DOEntry {
  id: number
  do_number: string
  do_date: string
  vehicle_no: string
  client_name: string
  bay_no?: string
  is_assigned: boolean
  assigned_to?: string
  loading_status: "pending" | "in-progress" | "completed"
}

interface DOTableProps {
  dateFilter?: string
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
        // Start with the base query - fetch DO data with loading tasks
        let query = supabase.from("do_master").select(`
            *,
            loading_tasks (
              id,
              is_active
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

        // Process the data to determine loading status
        const processedData = (data || []).map((doItem: any) => {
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

          return {
            id: doItem.id,
            do_number: doItem.do_number,
            do_date: doItem.do_date,
            vehicle_no: doItem.vehicle_no,
            client_name: doItem.client_name,
            bay_no: doItem.bay_no,
            is_assigned: doItem.is_assigned,
            assigned_to: doItem.assigned_to,
            loading_status,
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
              <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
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

  const handleAssign = async (doId: number) => {
    // This would be implemented to assign a DO to a supervisor
    console.log("Assign DO:", doId)
    // You could open a modal here to select a supervisor
  }

  if (loading) {
    return (
      <div className="border border-gray-200 rounded-md p-8 flex items-center justify-center">
        <div className="flex items-center space-x-2">
          <Loader2 className="h-5 w-5 animate-spin text-gray-500" />
          <span className="text-gray-500">Loading delivery orders...</span>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="border border-gray-200 rounded-md p-8 text-center">
        <div className="text-red-500 mb-2">Error loading data</div>
        <div className="text-sm text-gray-500">{error}</div>
      </div>
    )
  }

  if (doData.length === 0) {
    return (
      <div className="border border-gray-200 rounded-md p-8 text-center">
        <div className="text-gray-500">
          {dateFilter ? "No delivery orders found for the selected date" : "No delivery orders found"}
        </div>
        <Link href="/create-do" className="text-blue-600 hover:underline text-sm mt-2 inline-block">
          Create your first DO
        </Link>
      </div>
    )
  }

  return (
    <div className="border border-gray-200 rounded-md overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow className="bg-gray-50">
            <TableHead className="font-medium">DO Number</TableHead>
            <TableHead className="font-medium">DO Date</TableHead>
            <TableHead className="font-medium">Vehicle No</TableHead>
            <TableHead className="font-medium">Client Name</TableHead>
            <TableHead className="font-medium">Loading Status</TableHead>
            <TableHead className="font-medium">Assignment</TableHead>
            {/* <TableHead className="font-medium">Actions</TableHead> */}
          </TableRow>
        </TableHeader>
        <TableBody>
          {doData.map((row) => (
            <TableRow key={row.id} className="hover:bg-gray-50 transition-colors">
              <TableCell>
                <Link href={`/do-details/${row.id}`} className="text-blue-600 hover:underline font-medium">
                  {row.do_number}
                </Link>
              </TableCell>
              <TableCell className="text-gray-600">
                {row.do_date
                  ? new Date(row.do_date).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })
                  : "N/A"}
              </TableCell>
              <TableCell className="font-medium">{row.vehicle_no || "N/A"}</TableCell>
              <TableCell>
                <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">
                  {row.client_name || "N/A"}
                </Badge>
              </TableCell>
              <TableCell>{getStatusBadge(row.loading_status)}</TableCell>
              <TableCell>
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
              <TableCell>
                {/* {!row.is_assigned && (
                  <button
                    onClick={() => handleAssign(row.id)}
                    className="text-blue-600 hover:underline text-sm font-medium"
                  >
                    Assign
                  </button>
                )} */}
                {row.loading_status === "in-progress" && (
                  <Link
                    href={`/loading-timer?id=${row.id}`}
                    className="text-green-600 hover:underline text-sm font-medium ml-2"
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
  )
}

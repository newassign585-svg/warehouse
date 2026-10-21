"use client"

import { useEffect, useState, useMemo } from "react"
import { useUser } from "@/lib/user-context"
import { Table, TableBody, TableCell, TableHead, TableRow, TableHeader } from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Card, CardContent } from "@/components/ui/card"
import { Loader2, User, Calendar, Truck, Clock, Package, Play, TrendingUp, Building2, Edit, Trash2, AlertTriangle } from "lucide-react"
import Link from "next/link"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import type { Database, DOEntry, LoadingTaskEntry, Supervisor, LoadingTableProps } from "../types/loading-table-types"
import {
  fetchLoadingData,
  fetchAllLoadingTasks,
  fetchSupervisors,
  assignDOToSupervisor,
  fetchDODataWithSupervisors,
  dataSyncEmitter,
  DATA_REFRESH_EVENTS,
} from "../utils/loading-data-fetcher"
import { dateUtils } from "@/lib/utils"

export default function LoadingTable({
  filterStatus = "all",
  searchQuery = "",
  assignedSubFilter = "all",
  dateFilter,
}: LoadingTableProps) {
  const { user, isWareHouseIncharge, isViewer, isAdmin } = useUser()
  const supabase = createClientComponentClient<Database>()
  const [warehouseDOData, setWarehouseDOData] = useState<DOEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [assignModalOpen, setAssignModalOpen] = useState(false)
  const [selectedDO, setSelectedDO] = useState<DOEntry | null>(null)
  const [loadingSupervisors, setLoadingSupervisors] = useState<Supervisor[]>([])
  const [assigningToSupervisorId, setAssigningToSupervisorId] = useState<number | null>(null)
  const [loadingData, setLoadingData] = useState<LoadingTaskEntry[]>([])
  const [dbUser, setDbUser] = useState<number | null>(null)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [selectedDOForDelete, setSelectedDOForDelete] = useState<DOEntry | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    const fetchDbUser = async () => {
      if (!user) return

      const { data, error } = await supabase.from("users").select("*").eq("auth_id", user.id).single()

      if (error) {
        console.error("Error fetching DB user:", error)
      } else {
        setDbUser(data.id)

      }
    }

    fetchDbUser()
  }, [user, supabase])
  console.log("hey man db user is", dbUser)

  useEffect(() => {
    const loadData = async () => {
      if (!dbUser) {
        console.log("hey man no db used")
        return
      }
      const targetDate = dateFilter // Pass dateFilter as-is for "Show All" functionality
      const data = await fetchLoadingData(dbUser, targetDate)
      setLoadingData(data)
    }
    if (dbUser && !isWareHouseIncharge && !isViewer && !isAdmin) {
      loadData()
    }
  }, [dbUser, isWareHouseIncharge, isViewer, isAdmin, dateFilter])

  useEffect(() => {
    const loadAllLoadingTasks = async () => {
      if (!isWareHouseIncharge && !isViewer && !isAdmin) return

      try {
        const targetDate = dateFilter // Pass dateFilter as-is for "Show All" functionality
        const data = await fetchAllLoadingTasks(targetDate)
        setLoadingData(data)
      } catch (error) {
        console.error("Error fetching loading tasks for warehouse:", error)
      }
    }

    if (isWareHouseIncharge || isViewer || isAdmin) {
      loadAllLoadingTasks()
    }
  }, [isWareHouseIncharge, isViewer, isAdmin, dateFilter])

  useEffect(() => {
    console.log("[v0] DO loading useEffect triggered - isAdmin:", isAdmin, "isWareHouseIncharge:", isWareHouseIncharge, "isViewer:", isViewer)
    const loadDOs = async () => {
      if (!isWareHouseIncharge && !isViewer && !isAdmin) {
        console.log("[v0] Skipping DO load - not authorized role")
        return
      }
      setLoading(true)
      try {
        const targetDate = dateFilter // Pass dateFilter as-is for "Show All" functionality
        console.log("[v0] Loading DOs for date:", targetDate)
        console.log("[v0] User role - isAdmin:", isAdmin, "isWareHouseIncharge:", isWareHouseIncharge, "isViewer:", isViewer)
        const data = await fetchDODataWithSupervisors(targetDate)
        console.log("[v0] Fetched warehouse DO data:", data.length, "records")
        console.log("[v0] DO data details:", data)
        setWarehouseDOData(data)
      } catch (error) {
        console.error("Error loading DOs:", error)
      } finally {
        setLoading(false)
      }
    }

    loadDOs()

    // Listen for data changes and refresh automatically
    const handleDataRefresh = (event: Event) => {
      console.log("Loading table data refresh event:", event.type, (event as CustomEvent).detail)
      if (isWareHouseIncharge || isViewer || isAdmin) {
        loadDOs() // Refresh warehouse DO data
      }
    }

    // Add listeners for data change events
    dataSyncEmitter.addEventListener(DATA_REFRESH_EVENTS.DO_ASSIGNED, handleDataRefresh)
    dataSyncEmitter.addEventListener(DATA_REFRESH_EVENTS.LOADING_TASK_CREATED, handleDataRefresh)
    dataSyncEmitter.addEventListener(DATA_REFRESH_EVENTS.LOADING_PROGRESS_UPDATED, handleDataRefresh)

    return () => {
      // Cleanup event listeners
      dataSyncEmitter.removeEventListener(DATA_REFRESH_EVENTS.DO_ASSIGNED, handleDataRefresh)
      dataSyncEmitter.removeEventListener(DATA_REFRESH_EVENTS.LOADING_TASK_CREATED, handleDataRefresh)
      dataSyncEmitter.removeEventListener(DATA_REFRESH_EVENTS.LOADING_PROGRESS_UPDATED, handleDataRefresh)
    }
  }, [isWareHouseIncharge, dateFilter, isViewer, isAdmin])

  const handleAssignClick = async (doEntry: DOEntry) => {
    setSelectedDO(doEntry)
    setAssignModalOpen(true)
    const supervisors = await fetchSupervisors()
    setLoadingSupervisors(supervisors)
  }

  const assignToSupervisor = async (supervisor: Supervisor) => {
    if (!selectedDO) return

    setAssigningToSupervisorId(supervisor.id)
    const success = await assignDOToSupervisor(selectedDO.id, supervisor.id)

    if (success) {
      setAssignModalOpen(false)
      setSelectedDO(null)
      // Note: Data will be automatically refreshed by the event listener
      // No need to manually refresh here as the assignDOToSupervisor function
      // already emits the DO_ASSIGNED event
    }

    setAssigningToSupervisorId(null)
  }

  // Handle Edit DO - navigate to edit page
  const handleEditClick = (doEntry: DOEntry) => {
    const editUrl = `/edit-do/${doEntry.id}`
    if (dateFilter) {
      window.location.href = `${editUrl}?date=${dateFilter}`
    } else {
      window.location.href = editUrl
    }
  }

  // Handle Delete DO - open confirmation modal
  const handleDeleteClick = (doEntry: DOEntry) => {
    setSelectedDOForDelete(doEntry)
    setDeleteModalOpen(true)
  }

  // Handle Delete Confirmation - delete DO and all related data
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
      const targetDate = dateFilter
      const data = await fetchDODataWithSupervisors(targetDate)
      setWarehouseDOData(data)

      setDeleteModalOpen(false)
      setSelectedDOForDelete(null)
    } catch (error) {
      console.error("Error deleting DO:", error)
      alert("Failed to delete DO. Please try again.")
    } finally {
      setDeleting(false)
    }
  }

  // Filter data based on status, user role, search query, and assigned sub-filter
  // Separate filtering for mobile and desktop
  const filteredDataMobile = useMemo(() => {
    if (!isWareHouseIncharge && !isViewer && !isAdmin) {
      return []
    }

    let baseData: DOEntry[] = []

    switch (filterStatus) {
      case "all":
        baseData = warehouseDOData
        break
      case "unassigned":
        baseData = warehouseDOData.filter((item) => !item.is_assigned)
        break
      case "assigned":
        baseData = warehouseDOData.filter((item) => item.is_assigned && item.task_status === "not-picked")
        break
      case "new":
        baseData = warehouseDOData.filter((item) => item.is_assigned && item.task_status === "not-picked")
        break
      case "in-progress":
        // Mobile: show DOs that are in progress
        baseData = warehouseDOData.filter((item) => item.is_assigned && item.task_status === "in-progress")
        break
      case "completed":
        // Mobile: show DOs that are completed
        baseData = warehouseDOData.filter((item) => item.is_assigned && item.task_status === "completed")
        break
      default:
        baseData = warehouseDOData
    }

    // Apply search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase().trim()
      baseData = baseData.filter(
        (item) =>
          item.do_number?.toLowerCase().includes(query) ||
          item.vehicle_no?.toLowerCase().includes(query) ||
          item.client_name?.toLowerCase().includes(query) ||
          item.supervisor_name?.toLowerCase().includes(query),
      )
    }

    return baseData
  }, [warehouseDOData, filterStatus, assignedSubFilter, searchQuery, isWareHouseIncharge, isViewer, isAdmin])

  // Desktop filtering (original logic)
  const filteredData = useMemo(() => {
    let baseData: (DOEntry | LoadingTaskEntry)[] = []

    if (isWareHouseIncharge || isViewer || isAdmin) {
      switch (filterStatus) {
        case "all":
          // Apply assigned sub-filter to all data for warehouse incharge
          let allData = warehouseDOData
          if (assignedSubFilter !== "all") {
            allData = warehouseDOData.filter((item) => {
              switch (assignedSubFilter) {
                case "not-picked":
                  return item.is_assigned && item.task_status === "not-picked"
                case "progress":
                  return item.is_assigned && item.task_status === "in-progress"
                case "completed":
                  return item.is_assigned && item.task_status === "completed"
                default:
                  return true
              }
            })
          }
          baseData = allData
          break
        case "unassigned":
          baseData = warehouseDOData.filter((item) => !item.is_assigned)
          break
        case "assigned":
          // For admin/warehouse: show only assigned DOs that are not-picked
          baseData = warehouseDOData.filter((item) => item.is_assigned && item.task_status === "not-picked")
          break
        case "new":
          baseData = warehouseDOData.filter((item) => item.is_assigned && item.task_status === "not-picked")
          break
        case "in-progress":
          // Desktop: Show loading tasks that are in progress
          baseData = loadingData.filter((item) => item.status === "in-progress")
          break
        case "completed":
          // Desktop: Show loading tasks that are completed
          baseData = loadingData.filter((item) => item.status === "completed")
          break
        default:
          baseData = warehouseDOData
      }
    } else {
      switch (filterStatus) {
        case "all":
          baseData = loadingData
          break
        case "in-progress":
          baseData = loadingData.filter((item) => item.status === "in-progress")
          break
        case "completed":
          baseData = loadingData.filter((item) => item.status === "completed")
          break
        default:
          baseData = loadingData
      }
    }

    // Apply search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase().trim()
      if (isWareHouseIncharge || isViewer || isAdmin) {
        baseData = (baseData as DOEntry[]).filter(
          (item) =>
            item.do_number?.toLowerCase().includes(query) ||
            item.vehicle_no?.toLowerCase().includes(query) ||
            item.client_name?.toLowerCase().includes(query) ||
            item.supervisor_name?.toLowerCase().includes(query),
        )
      } else {
        baseData = (baseData as LoadingTaskEntry[]).filter(
          (item) => item.vehicleNo?.toLowerCase().includes(query) || item.clientName?.toLowerCase().includes(query),
        )
      }
    }

    console.log("[v0] Filtered data - filterStatus:", filterStatus, "assignedSubFilter:", assignedSubFilter, "resultCount:", baseData.length)
    console.log("[v0] Filtered data sample:", baseData.slice(0, 2))
    return baseData
  }, [
    warehouseDOData,
    loadingData,
    filterStatus,
    assignedSubFilter,
    searchQuery,
    isWareHouseIncharge,
    isViewer,
    isAdmin,
  ])

  if (!user) {
    return (
      <div className="flex items-center justify-center p-8">
        <div className="flex items-center space-x-2 text-gray-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading user...</span>
        </div>
      </div>
    )
  }

  return (
    <>
      <Card className="border-0 shadow-sm">
        <CardContent className="p-0">
          {/* Mobile Layout */}
          <div className="block md:hidden">
            {isWareHouseIncharge || isViewer || isAdmin ? (
              <div className="bg-white min-h-screen">
                {loading ? (
                  <div className="flex items-center justify-center p-8">
                    <div className="flex items-center space-x-2 text-gray-500">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      <span className="text-sm">Loading DOs...</span>
                    </div>
                  </div>
                ) : filteredDataMobile.length === 0 ? (
                  <div className="text-center py-16">
                    <div className="w-20 h-20 mx-auto mb-4 bg-gradient-to-br from-blue-100 to-indigo-200 rounded-full flex items-center justify-center">
                      <Package className="h-10 w-10 text-blue-600" />
                    </div>
                    <p className="text-gray-500 text-sm">
                      {filterStatus === "in-progress" || filterStatus === "completed"
                        ? "No loading tasks found"
                        : "No delivery orders found"}
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Ultra Compact WhatsApp-style List */}
                    <div className="divide-y divide-gray-100">
                      {/* Render DO entries for warehouse incharge (all tabs) */}
                      {(isWareHouseIncharge || isViewer || isAdmin) &&
                        filteredDataMobile.map((row) => {
                          // Enhanced color scheme for different statuses
                          let dotColor = "bg-blue-500" // default
                          let statusText = "Assigned"

                          if (!row.is_assigned) {
                            dotColor = "bg-amber-500"
                            statusText = "Unassigned"
                          } else if (row.task_status) {
                            switch (row.task_status) {
                              case "not-picked":
                                dotColor = "bg-blue-500"
                                statusText = "Assigned"
                                break
                              case "in-progress":
                                dotColor = "bg-orange-500"
                                statusText = "Active"
                                break
                              case "completed":
                                dotColor = "bg-green-500"
                                statusText = "Done"
                                break
                              default:
                                dotColor = row.is_assigned ? "bg-blue-500" : "bg-amber-500"
                                statusText = row.is_assigned ? "Assigned" : "Unassigned"
                            }
                          } else {
                            dotColor = row.is_assigned ? "bg-blue-500" : "bg-amber-500"
                            statusText = row.is_assigned ? "Assigned" : "Unassigned"
                          }

                          return (
                            <div key={row.id}>
                              {!row.is_assigned && (isWareHouseIncharge || isAdmin) ? (
                                // For unassigned DOs, show assignable card
                                <div className="flex items-start px-3 py-2 hover:bg-gray-50 active:bg-gray-100">
                                  {/* Status Dot at the very start */}
                                  <div
                                    className={`w-3 h-3 ${dotColor} rounded-full flex-shrink-0 mr-3 mt-1 shadow-sm`}
                                  ></div>

                                  {/* Main Content */}
                                  <div className="flex-1 min-w-0">
                                    <div className="space-y-2">
                                      {/* Row 1: DO Number | Vehicle Number | Status */}
                                      <div className="grid grid-cols-3 gap-2 items-center">
                                        <p className="text-sm font-semibold text-gray-900 truncate">{row.do_number}</p>
                                        <p className="text-xs text-gray-600 truncate text-center">{row.vehicle_no}</p>
                                        <div className="flex justify-end">
                                          <Badge
                                            className={`text-xs px-2 py-0.5 ${!row.is_assigned
                                              ? "bg-amber-100 text-amber-700"
                                              : row.task_status === "completed"
                                                ? "bg-green-100 text-green-700"
                                                : row.task_status === "in-progress"
                                                  ? "bg-orange-100 text-orange-700"
                                                  : "bg-blue-100 text-blue-700"
                                              }`}
                                          >
                                            {statusText}
                                          </Badge>
                                        </div>
                                      </div>

                                      {/* Row 2: Client Name | Supervisor Name | Weight */}
                                      <div className="grid grid-cols-3 gap-2 items-center">
                                        <p className="text-xs text-gray-600 truncate">{row.client_name}</p>
                                        <p className="text-xs text-purple-600 truncate text-center">Not assigned</p>
                                        <p className="text-xs text-indigo-600 truncate text-right">
                                          {(row.task_status === "in-progress" || row.task_status === "completed") &&
                                            row.actual_weight
                                            ? `${row.actual_weight} tons`
                                            : "N/A"}
                                        </p>
                                      </div>

                                      {/* Row 3: Bay No | Overdue/Time | ETC */}
                                      <div className="grid grid-cols-3 gap-2 items-center">
                                        <p className="text-xs text-gray-500 truncate">
                                          {row.bay_no ? `Bay: ${row.bay_no}` : "No bay"}
                                        </p>
                                        <p className="text-xs truncate text-center">
                                          {row.time_remaining ? (
                                            <span className="text-blue-600">{row.time_remaining}</span>
                                          ) : row.task_status === "completed" && row.actual_duration ? (
                                            <span className="text-green-600">{row.actual_duration}</span>
                                          ) : (
                                            <span className="text-gray-400">On time</span>
                                          )}
                                        </p>
                                        <p className="text-xs truncate text-right">
                                          {row.task_status === "in-progress" && row.estimated_completion ? (
                                            <span className="text-orange-600">ETC: {row.estimated_completion}</span>
                                          ) : (
                                            <span className="text-gray-400">ETC: N/A</span>
                                          )}
                                        </p>
                                      </div>
                                    </div>

                                    {/* Action Buttons - 3 Column Grid */}
                                    {(isWareHouseIncharge || isAdmin) && (
                                      <div className="mt-3 grid grid-cols-3 gap-2">
                                        {/* Assign Button - only for unassigned DOs */}
                                        {!row.is_assigned ? (
                                          <Button
                                            onClick={(e) => {
                                              e.stopPropagation()
                                              handleAssignClick(row)
                                            }}
                                            variant="outline"
                                            size="sm"
                                            className="h-8 text-xs bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100 font-medium"
                                          >
                                            <User className="h-3 w-3 mr-1" />
                                            Assign
                                          </Button>
                                        ) : (
                                          <div></div>
                                        )}

                                        {/* Edit Button - only for admin on non-completed DOs */}
                                        {isAdmin && row.task_status !== "completed" ? (
                                          <Button
                                            onClick={(e) => {
                                              e.stopPropagation()
                                              handleEditClick(row)
                                            }}
                                            variant="outline"
                                            size="sm"
                                            className="h-8 text-xs text-purple-600 border-purple-200 hover:bg-purple-50"
                                          >
                                            <Edit className="h-3 w-3 mr-1" />
                                            Edit
                                          </Button>
                                        ) : (
                                          <div></div>
                                        )}

                                        {/* Delete Button - only for admin on non-completed DOs */}
                                        {isAdmin && row.task_status !== "completed" ? (
                                          <Button
                                            onClick={(e) => {
                                              e.stopPropagation()
                                              handleDeleteClick(row)
                                            }}
                                            variant="outline"
                                            size="sm"
                                            className="h-8 text-xs text-red-600 border-red-200 hover:bg-red-50"
                                          >
                                            <Trash2 className="h-3 w-3 mr-1" />
                                            Delete
                                          </Button>
                                        ) : (
                                          <div></div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              ) : (
                                // For assigned DOs, keep clickable link
                                <Link
                                  href={
                                    row.task_status === "in-progress"
                                      ? `/loading-progress?id=${row.loading_task_id}`
                                      : row.task_status === "completed"
                                        ? `/loading-details?id=${row.loading_task_id}`
                                        : `/loading-progress?id=${row.loading_task_id || row.id}`
                                  }
                                >
                                  <div className="flex items-start px-3 py-2 hover:bg-gray-50 active:bg-gray-100">
                                    {/* Status Dot at the very start */}
                                    <div
                                      className={`w-3 h-3 ${dotColor} rounded-full flex-shrink-0 mr-3 mt-1 shadow-sm`}
                                    ></div>

                                    {/* Main Content */}
                                    <div className="flex-1 min-w-0">
                                      <div className="space-y-2">
                                        {/* Row 1: DO Number | Vehicle Number | Status */}
                                        <div className="grid grid-cols-3 gap-2 items-center">
                                          <p className="text-sm font-semibold text-gray-900 truncate">
                                            {row.do_number}
                                          </p>
                                          <p className="text-xs text-gray-600 truncate text-center">{row.vehicle_no}</p>
                                          <div className="flex justify-end">
                                            <Badge
                                              className={`text-xs px-2 py-0.5 ${!row.is_assigned
                                                ? "bg-amber-100 text-amber-700"
                                                : row.task_status === "completed"
                                                  ? "bg-green-100 text-green-700"
                                                  : row.task_status === "in-progress"
                                                    ? "bg-orange-100 text-orange-700"
                                                    : "bg-blue-100 text-blue-700"
                                                }`}
                                            >
                                              {statusText}
                                            </Badge>
                                          </div>
                                        </div>

                                        {/* Row 2: Client Name | Supervisor Name | Weight */}
                                        <div className="grid grid-cols-3 gap-2 items-center">
                                          <p className="text-xs text-gray-600 truncate">{row.client_name}</p>
                                          <p className="text-xs text-purple-600 truncate text-center">
                                            {row.supervisor_name || "Supervisor TBD"}
                                          </p>
                                          <p className="text-xs text-indigo-600 truncate text-right">
                                            {(row.task_status === "in-progress" || row.task_status === "completed") &&
                                              row.actual_weight
                                              ? `${row.actual_weight} tons`
                                              : "N/A"}
                                          </p>
                                        </div>

                                        {/* Row 3: Bay No | Overdue/Time | ETC */}
                                        <div className="grid grid-cols-3 gap-2 items-center">
                                          <p className="text-xs text-gray-500 truncate">
                                            {row.bay_no ? `Bay: ${row.bay_no}` : "No bay"}
                                          </p>
                                          <p className="text-xs truncate text-center">
                                            {row.time_remaining ? (
                                              <span className="text-blue-600">{row.time_remaining}</span>
                                            ) : row.task_status === "completed" && row.actual_duration ? (
                                              <span className="text-green-600">{row.actual_duration}</span>
                                            ) : (
                                              <span className="text-gray-400">On time</span>
                                            )}
                                          </p>
                                          <p className="text-xs truncate text-right">
                                            {row.task_status === "in-progress" && row.estimated_completion ? (
                                              <span className="text-orange-600">ETC: {row.estimated_completion}</span>
                                            ) : (
                                              <span className="text-gray-400">ETC: N/A</span>
                                            )}
                                          </p>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                </Link>
                              )}
                            </div>
                          )
                        })}

                      {/* Render loading task entries for loading supervisors */}
                      {!isWareHouseIncharge &&
                        !isViewer &&
                        !isAdmin &&
                        (filteredData as LoadingTaskEntry[]).map((row, index) => {
                          const dotColor = row.status === "in-progress" ? "bg-orange-500" : "bg-green-500"

                          return (
                            <Link href={`/loading-progress?id=${row.id}`} key={index}>
                              <div className="flex items-center px-3 py-2 hover:bg-gray-50 active:bg-gray-100">
                                {/* Enhanced Status Dot */}
                                <div className={`w-3 h-3 ${dotColor} rounded-full flex-shrink-0 mr-3 shadow-sm`}></div>

                                {/* Main Content */}
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center justify-between">
                                    <div className="flex-1 min-w-0">
                                      <p className="text-sm font-semibold text-gray-900 truncate">{row.vehicleNo}</p>
                                      <p className="text-xs text-gray-500 truncate">
                                        {row.clientName} • {row.tonage}
                                      </p>
                                    </div>

                                    {/* Right Side - Only Duration and Status */}
                                    <div className="flex flex-col items-end ml-2 space-y-1">
                                      <span className="text-xs text-gray-400">{row.duration}</span>
                                      <Badge
                                        className={`text-xs px-1.5 py-0.5 ${row.status === "in-progress"
                                          ? "bg-orange-100 text-orange-700"
                                          : "bg-green-100 text-green-700"
                                          }`}
                                      >
                                        {row.status === "in-progress" ? "Active" : "Done"}
                                      </Badge>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </Link>
                          )
                        })}
                    </div>
                  </>
                )}
              </div>
            ) : (
              // LOADING SUPERVISOR - Keep existing layout
              <div className="space-y-4 p-4 bg-gradient-to-b from-gray-50/30 to-white min-h-screen">
                {(filteredData as LoadingTaskEntry[]).length === 0 ? (
                  <div className="text-center py-16">
                    <div className="w-20 h-20 mx-auto mb-4 bg-gradient-to-br from-gray-100 to-blue-200 rounded-full flex items-center justify-center">
                      <Package className="h-10 w-10 text-gray-600" />
                    </div>
                    <p className="text-gray-500 text-sm">No loading tasks found</p>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-lg font-bold text-gray-800">Loading Tasks</h2>
                      <Badge className="bg-gray-100 text-gray-800 hover:bg-gray-100">
                        {(filteredData as LoadingTaskEntry[]).length} Tasks
                      </Badge>
                    </div>
                    {(filteredData as LoadingTaskEntry[]).map((row, index) => (
                      <Card
                        key={index}
                        className="bg-white border-0 shadow-lg hover:shadow-xl transition-all duration-300 rounded-2xl overflow-hidden"
                      >
                        <CardContent className="p-0">
                          <div className="relative">
                            <div
                              className={`absolute top-0 left-0 w-1 h-full ${row.status === "in-progress"
                                ? "bg-gradient-to-b from-orange-400 to-amber-500"
                                : "bg-gradient-to-b from-emerald-400 to-green-500"
                                }`}
                            ></div>
                            <div className="p-5 pl-6">
                              <div className="flex items-start justify-between mb-4">
                                <div className="flex items-center space-x-4">
                                  <div
                                    className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-lg ${row.status === "in-progress"
                                      ? "bg-gradient-to-br from-orange-400 to-amber-500"
                                      : "bg-gradient-to-br from-emerald-400 to-green-500"
                                      }`}
                                  >
                                    <Truck className="h-7 w-7 text-white" />
                                  </div>
                                  <div>
                                    <h3 className="font-bold text-gray-900 text-base">{row.vehicleNo}</h3>
                                  </div>
                                </div>
                                <Badge
                                  className={
                                    row.status === "in-progress"
                                      ? "bg-gradient-to-r from-orange-100 to-amber-100 text-orange-700 border-0 shadow-sm"
                                      : "bg-gradient-to-r from-emerald-100 to-green-100 text-emerald-700 border-0 shadow-sm"
                                  }
                                >
                                  <div className="flex items-center space-x-1">
                                    <div
                                      className={`w-2 h-2 rounded-full ${row.status === "in-progress" ? "bg-orange-500" : "bg-emerald-500"
                                        }`}
                                    ></div>
                                    <span className="font-medium">
                                      {row.status === "in-progress" ? "In Progress" : "Done"}
                                    </span>
                                  </div>
                                </Badge>
                              </div>

                              <div className="bg-gradient-to-r from-gray-50 to-blue-50/50 rounded-2xl p-4 mb-4 border border-gray-100">
                                <div className="grid grid-cols-2 gap-3 text-sm">
                                  <div className="space-y-1">
                                    {row.status === "in-progress" && row.plannedEndTime ? (
                                      <>
                                        <span className="text-gray-500 text-xs font-medium">Est. Completion</span>
                                        <p className="font-bold text-orange-600 flex items-center">
                                          <Clock className="h-3 w-3 mr-1" />
                                          {new Date(row.plannedEndTime).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" })}
                                        </p>
                                      </>
                                    ) : row.status === "completed" && row.completedAt ? (
                                      <>
                                        <span className="text-gray-500 text-xs font-medium">Completed At</span>
                                        <p className="font-bold text-green-700 flex items-center">
                                          <Clock className="h-3 w-3 mr-1" />
                                          {new Date(row.completedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" })}
                                        </p>
                                      </>
                                    ) : (
                                      <>
                                        <span className="text-gray-500 text-xs font-medium">Duration</span>
                                        <p className="font-bold text-gray-900 flex items-center">
                                          <Clock className="h-3 w-3 mr-1 text-blue-600" />
                                          {row.duration}
                                        </p>
                                      </>
                                    )}
                                  </div>
                                  <div className="space-y-1">
                                    <span className="text-gray-500 text-xs font-medium">Tonnage</span>
                                    <p className="font-bold text-gray-900 flex items-center">
                                      <TrendingUp className="h-3 w-3 mr-1 text-green-600" />
                                      {row.tonage}
                                    </p>
                                  </div>
                                </div>
                              </div>

                              <Link
                                href={
                                  row.status === "in-progress"
                                    ? `/loading-timer?id=${row.id}`
                                    : `/loading-details?id=${row.id}`
                                }
                                className="block"
                              >
                                <Button
                                  className={`w-full rounded-2xl py-3 font-semibold shadow-lg hover:shadow-xl transition-all duration-300 ${row.status === "in-progress"
                                    ? "bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700"
                                    : "bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-600 hover:to-green-700"
                                    } text-white`}
                                >
                                  <Play className="h-5 w-5 mr-2" />
                                  {row.status === "in-progress" ? "Continue Loading" : "View Details"}
                                </Button>
                              </Link>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Desktop Layout - Keep existing but update status logic */}
          <div className="hidden md:block overflow-hidden rounded-2xl border border-gray-200 shadow-lg">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-gradient-to-r from-blue-600 to-indigo-700 border-b border-blue-700 hover:bg-gradient-to-r hover:from-blue-600 hover:to-indigo-700">
                    {isWareHouseIncharge || isViewer || isAdmin ? (
                      filterStatus === "all" || filterStatus === "unassigned" || filterStatus === "assigned" ? (
                        <>
                          <TableHead className="font-bold text-white py-4 whitespace-nowrap">
                            <div className="flex items-center space-x-2">
                              <Package className="h-4 w-4" />
                              <span>DO Number</span>
                            </div>
                          </TableHead>
                          <TableHead className="font-bold text-white whitespace-nowrap">
                            <div className="flex items-center space-x-2">
                              <Calendar className="h-4 w-4" />
                              <span>Date</span>
                            </div>
                          </TableHead>
                          <TableHead className="font-bold text-white whitespace-nowrap">
                            <div className="flex items-center space-x-2">
                              <Truck className="h-4 w-4" />
                              <span>Vehicle No</span>
                            </div>
                          </TableHead>
                          <TableHead className="font-bold text-white whitespace-nowrap">
                            <div className="flex items-center space-x-2">
                              <User className="h-4 w-4" />
                              <span>Client</span>
                            </div>
                          </TableHead>
                          <TableHead className="font-bold text-white whitespace-nowrap">
                            <div className="flex items-center space-x-2">
                              <User className="h-4 w-4" />
                              <span>Supervisor</span>
                            </div>
                          </TableHead>
                          <TableHead className="font-bold text-white whitespace-nowrap">Status</TableHead>
                          <TableHead className="font-bold text-white whitespace-nowrap">Actions</TableHead>
                        </>
                      ) : (
                        <>
                          <TableHead className="font-bold text-white py-4 whitespace-nowrap">
                            <div className="flex items-center space-x-2">
                              <Truck className="h-4 w-4" />
                              <span>Vehicle No</span>
                            </div>
                          </TableHead>
                          <TableHead className="font-bold text-white whitespace-nowrap">
                            <div className="flex items-center space-x-2">
                              <User className="h-4 w-4" />
                              <span>Client</span>
                            </div>
                          </TableHead>
                          <TableHead className="font-bold text-white whitespace-nowrap">
                            <div className="flex items-center space-x-2">
                              <Clock className="h-4 w-4" />
                              <span>Duration</span>
                            </div>
                          </TableHead>
                          <TableHead className="font-bold text-white whitespace-nowrap">
                            <div className="flex items-center space-x-2">
                              <TrendingUp className="h-4 w-4" />
                              <span>Tonnage</span>
                            </div>
                          </TableHead>
                          <TableHead className="font-bold text-white whitespace-nowrap">Status</TableHead>
                          <TableHead className="font-bold text-white whitespace-nowrap">Actions</TableHead>
                        </>
                      )
                    ) : (
                      <>
                        <TableHead className="font-bold text-white py-4 whitespace-nowrap">
                          <div className="flex items-center space-x-2">
                            <Truck className="h-4 w-4" />
                            <span>Vehicle No</span>
                          </div>
                        </TableHead>
                        <TableHead className="font-bold text-white whitespace-nowrap">
                          <div className="flex items-center space-x-2">
                            <Clock className="h-4 w-4" />
                            <span>Time</span>
                          </div>
                        </TableHead>
                        <TableHead className="font-bold text-white whitespace-nowrap">
                          <div className="flex items-center space-x-2">
                            <TrendingUp className="h-4 w-4" />
                            <span>Tonnage</span>
                          </div>
                        </TableHead>
                        <TableHead className="font-bold text-white whitespace-nowrap">Status</TableHead>
                        <TableHead className="font-bold text-white whitespace-nowrap">Actions</TableHead>
                      </>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8">
                        <div className="flex items-center justify-center space-x-2 text-gray-500">
                          <Loader2 className="h-5 w-5 animate-spin" />
                          <span>Loading data...</span>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : filteredData.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-12">
                        <div className="flex flex-col items-center space-y-3">
                          <div className="w-16 h-16 bg-gradient-to-br from-gray-100 to-blue-200 rounded-full flex items-center justify-center">
                            <Package className="h-8 w-8 text-gray-600" />
                          </div>
                          <p className="text-gray-500 font-medium">No data found</p>
                          <p className="text-gray-400 text-sm">
                            {isWareHouseIncharge || isViewer || isAdmin
                              ? filterStatus === "in-progress" || filterStatus === "completed"
                                ? "No loading tasks match your criteria"
                                : "No delivery orders match your criteria"
                              : "No loading tasks match your criteria"}
                          </p>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    <>
                      {/* Warehouse Incharge Desktop Table Rows */}
                      {(isWareHouseIncharge || isViewer || isAdmin) &&
                        (filterStatus === "all" || filterStatus === "unassigned" || filterStatus === "assigned") &&
                        (filteredData as DOEntry[]).map((row) => {
                          let rowColorClass = ""
                          let statusText = "Assigned"
                          let statusColor = "bg-blue-100 text-blue-700 hover:bg-blue-100"
                          let dotColor = "bg-blue-500"

                          if (!row.is_assigned) {
                            rowColorClass = "bg-amber-50 hover:bg-amber-100 border-l-4 border-amber-400"
                            statusText = "Unassigned"
                            statusColor = "bg-amber-100 text-amber-700 hover:bg-amber-100"
                            dotColor = "bg-amber-500"
                          } else if (row.task_status) {
                            switch (row.task_status) {
                              case "new":
                                rowColorClass = "bg-red-50 hover:bg-red-100 border-l-4 border-red-400"
                                statusText = "New"
                                statusColor = "bg-red-100 text-red-700 hover:bg-red-100"
                                dotColor = "bg-red-500"
                                break
                              case "in-progress":
                                rowColorClass = "bg-blue-50 hover:bg-blue-100 border-l-4 border-blue-400"
                                statusText = "Active"
                                statusColor = "bg-blue-100 text-blue-700 hover:bg-blue-100"
                                dotColor = "bg-blue-500"
                                break
                              case "completed":
                                rowColorClass = "bg-green-50 hover:bg-green-100 border-l-4 border-green-400"
                                statusText = "Done"
                                statusColor = "bg-green-100 text-green-700 hover:bg-green-100"
                                dotColor = "bg-green-500"
                                break
                              default:
                                rowColorClass = "bg-blue-50 hover:bg-blue-100 border-l-4 border-blue-400"
                                statusText = "Assigned"
                                statusColor = "bg-blue-100 text-blue-700 hover:bg-blue-100"
                                dotColor = "bg-blue-500"
                            }
                          } else {
                            rowColorClass = "bg-blue-50 hover:bg-blue-100 border-l-4 border-blue-400"
                            statusText = "Assigned"
                            statusColor = "bg-blue-100 text-blue-700 hover:bg-blue-100"
                            dotColor = "bg-blue-500"
                          }

                          return (
                            <TableRow key={row.id} className={`transition-all duration-200 ${rowColorClass}`}>
                              <TableCell className="font-semibold text-gray-900 py-4">
                                <div className="flex items-center space-x-2">
                                  <div className={`w-2 h-2 ${dotColor} rounded-full`}></div>
                                  <span>{row.do_number}</span>
                                </div>
                              </TableCell>
                              <TableCell className="text-gray-700">
                                <div className="flex items-center space-x-2">
                                  <Calendar className="h-4 w-4 text-gray-400" />
                                  <span>
                                    {new Date(row.do_date).toLocaleDateString("en-US", {
                                      month: "short",
                                      day: "numeric",
                                      year: "numeric",
                                    })}
                                  </span>
                                </div>
                              </TableCell>
                              <TableCell className="font-medium text-blue-700">
                                <div className="flex items-center space-x-2">
                                  <Truck className="h-4 w-4 text-blue-500" />
                                  <span>{row.vehicle_no}</span>
                                </div>
                              </TableCell>
                              <TableCell className="text-gray-700 max-w-xs truncate">
                                <div className="flex items-center space-x-2">
                                  <Building2 className="h-4 w-4 text-gray-400" />
                                  <span>{row.client_name}</span>
                                </div>
                              </TableCell>
                              <TableCell className="text-gray-700">
                                {row.supervisor_name ? (
                                  <div className="flex items-center space-x-2">
                                    <User className="h-4 w-4 text-purple-500" />
                                    <span className="text-purple-700 font-medium">{row.supervisor_name}</span>
                                  </div>
                                ) : (
                                  <span className="text-gray-400 italic">Not assigned</span>
                                )}
                              </TableCell>
                              <TableCell>
                                <Badge className={`font-medium ${statusColor}`}>
                                  <div className="flex items-center space-x-1">
                                    <div className={`w-2 h-2 rounded-full ${dotColor}`}></div>
                                    <span>{statusText}</span>
                                  </div>
                                </Badge>
                              </TableCell>
                              <TableCell>
                                <div className="flex items-center space-x-2">
                                  {!row.is_assigned && (isWareHouseIncharge || isAdmin) ? (
                                    <Button
                                      onClick={() => handleAssignClick(row)}
                                      variant="outline"
                                      size="sm"
                                      className="bg-gradient-to-r from-amber-50 to-orange-50 text-amber-700 border-amber-200 hover:from-amber-100 hover:to-orange-100 font-medium"
                                    >
                                      <User className="h-4 w-4 mr-1" />
                                      Assign
                                    </Button>
                                  ) : !row.is_assigned && isViewer ? (
                                    <Badge className="bg-amber-100 text-amber-800">Pending Assignment</Badge>
                                  ) : row.task_status === "in-progress" ? (
                                    <Link
                                      href={`/loading-progress?id=${row.loading_task_id}`}
                                      className="text-blue-600 hover:text-blue-800 font-medium hover:underline"
                                    >
                                      View Progress
                                    </Link>
                                  ) : (
                                    <span className="text-gray-500 text-sm">-</span>
                                  )}

                                  {/* Edit/Delete Buttons for Admin */}
                                  {isAdmin && row.task_status !== "completed" && (
                                    <>
                                      <Button
                                        onClick={() => handleEditClick(row)}
                                        variant="outline"
                                        size="sm"
                                        className="text-blue-600 border-blue-200 hover:bg-blue-50"
                                      >
                                        <Edit className="h-3 w-3 mr-1" />
                                        Edit
                                      </Button>
                                      <Button
                                        onClick={() => handleDeleteClick(row)}
                                        variant="outline"
                                        size="sm"
                                        className="text-red-600 border-red-200 hover:bg-red-50"
                                      >
                                        <Trash2 className="h-3 w-3 mr-1" />
                                        Delete
                                      </Button>
                                    </>
                                  )}
                                </div>
                              </TableCell>
                            </TableRow>
                          )
                        })}

                      {/* Loading Supervisor Desktop Table Rows */}
                      {!isWareHouseIncharge &&
                        !isViewer &&
                        !isAdmin &&
                        (filteredData as LoadingTaskEntry[]).map((row, index) => (
                          <TableRow key={index} className="hover:bg-gray-50 transition-all duration-200">
                            <TableCell className="font-semibold text-gray-900 py-4">
                              <div className="flex items-center space-x-2">
                                <div
                                  className={`w-2 h-2 rounded-full ${row.status === "in-progress" ? "bg-blue-500" : "bg-green-500"
                                    }`}
                                ></div>
                                <span>{row.vehicleNo}</span>
                              </div>
                            </TableCell>
                            <TableCell className="text-gray-700">
                              <div className="flex items-center space-x-2">
                                <Clock className="h-4 w-4 text-blue-500" />
                                {row.status === "in-progress" && row.plannedEndTime ? (
                                  <div>
                                    <p className="text-xs text-gray-400 leading-none mb-0.5">Est. Completion</p>
                                    <span className="font-medium text-orange-600">
                                      {new Date(row.plannedEndTime).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" })}
                                    </span>
                                  </div>
                                ) : row.status === "completed" && row.completedAt ? (
                                  <div>
                                    <p className="text-xs text-gray-400 leading-none mb-0.5">Completed At</p>
                                    <span className="font-medium text-green-700">
                                      {new Date(row.completedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" })}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-gray-500">{row.duration}</span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-gray-700">
                              <div className="flex items-center space-x-2">
                                <TrendingUp className="h-4 w-4 text-green-500" />
                                <span>{row.tonage}</span>
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge
                                className={`font-medium ${row.status === "in-progress"
                                  ? "bg-blue-100 text-blue-700 hover:bg-blue-100"
                                  : "bg-green-100 text-green-700 hover:bg-green-100"
                                  }`}
                              >
                                <div className="flex items-center space-x-1">
                                  <div
                                    className={`w-2 h-2 rounded-full ${row.status === "in-progress" ? "bg-blue-500" : "bg-green-500"
                                      }`}
                                  ></div>
                                  <span>{row.status === "in-progress" ? "Active" : "Done"}</span>
                                </div>
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <Link
                                href={
                                  row.status === "in-progress"
                                    ? `/loading-timer?id=${row.id}`
                                    : `/loading-details?id=${row.id}`
                                }
                              >
                                <Button
                                  size="sm"
                                  className={`font-medium text-white ${row.status === "in-progress"
                                    ? "bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700"
                                    : "bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700"
                                    }`}
                                >
                                  <Play className="h-4 w-4 mr-1" />
                                  {row.status === "in-progress" ? "Continue" : "View Details"}
                                </Button>
                              </Link>
                            </TableCell>
                          </TableRow>
                        ))}

                      {/* Loading Tasks for Warehouse Incharge (in-progress and completed tabs) */}
                      {(isWareHouseIncharge || isAdmin) &&
                        (filterStatus === "in-progress" || filterStatus === "completed") &&
                        (filteredData as LoadingTaskEntry[]).map((row, index) => (
                          <TableRow key={index} className="hover:bg-gray-50 transition-all duration-200">
                            <TableCell className="font-semibold text-gray-900 py-4">
                              <div className="flex items-center space-x-2">
                                <div
                                  className={`w-2 h-2 rounded-full ${row.status === "in-progress" ? "bg-blue-500" : "bg-green-500"
                                    }`}
                                ></div>
                                <span>{row.vehicleNo}</span>
                              </div>
                            </TableCell>
                            <TableCell className="text-gray-700">
                              <div className="flex items-center space-x-2">
                                <Clock className="h-4 w-4 text-blue-500" />
                                {row.status === "in-progress" && row.plannedEndTime ? (
                                  <div>
                                    <p className="text-xs text-gray-400 leading-none mb-0.5">Est. Completion</p>
                                    <span className="font-medium text-orange-600">
                                      {new Date(row.plannedEndTime).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" })}
                                    </span>
                                  </div>
                                ) : row.status === "completed" && row.completedAt ? (
                                  <div>
                                    <p className="text-xs text-gray-400 leading-none mb-0.5">Completed At</p>
                                    <span className="font-medium text-green-700">
                                      {new Date(row.completedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" })}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-gray-500">{row.duration}</span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-gray-700">
                              <div className="flex items-center space-x-2">
                                <TrendingUp className="h-4 w-4 text-green-500" />
                                <span>{row.tonage}</span>
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge
                                className={`font-medium ${row.status === "in-progress"
                                  ? "bg-blue-100 text-blue-700 hover:bg-blue-100"
                                  : "bg-green-100 text-green-700 hover:bg-green-100"
                                  }`}
                              >
                                <div className="flex items-center space-x-1">
                                  <div
                                    className={`w-2 h-2 rounded-full ${row.status === "in-progress" ? "bg-blue-500" : "bg-green-500"
                                      }`}
                                  ></div>
                                  <span>{row.status === "in-progress" ? "Active" : "Done"}</span>
                                </div>
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <Link
                                href={
                                  row.status === "in-progress"
                                    ? `/loading-progress?id=${row.id}`
                                    : `/loading-details?id=${row.id}`
                                }
                              >
                                <Button
                                  size="sm"
                                  className={`font-medium text-white ${row.status === "in-progress"
                                    ? "bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700"
                                    : "bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700"
                                    }`}
                                >
                                  <Play className="h-4 w-4 mr-1" />
                                  {row.status === "in-progress" ? "Continue" : "View Details"}
                                </Button>
                              </Link>
                            </TableCell>
                          </TableRow>
                        ))}
                    </>
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Assignment Modal */}
      <Dialog open={assignModalOpen} onOpenChange={setAssignModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center space-x-2">
              <User className="h-5 w-5 text-blue-600" />
              <span>Assign Supervisor</span>
            </DialogTitle>
            <DialogDescription>
              Select a supervisor to assign to DO: <strong>{selectedDO?.do_number}</strong>
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 max-h-80 overflow-y-auto">
            {loadingSupervisors.length === 0 ? (
              <p className="text-gray-500 text-center py-4">No supervisors available</p>
            ) : (
              loadingSupervisors.map((supervisor) => (
                <button
                  key={supervisor.id}
                  onClick={() => assignToSupervisor(supervisor)}
                  disabled={assigningToSupervisorId === supervisor.id}
                  className="w-full flex items-center space-x-3 p-3 hover:bg-gray-50 rounded-lg transition-colors border border-gray-200 disabled:opacity-50"
                >
                  <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-full flex items-center justify-center">
                    <User className="h-5 w-5 text-white" />
                  </div>
                  <div className="flex-1 text-left">
                    <p className="font-medium text-gray-900">{supervisor.name || supervisor.email}</p>
                    <p className="text-sm text-gray-500">Loading Supervisor</p>
                  </div>
                  {assigningToSupervisorId === supervisor.id && (
                    <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                  )}
                </button>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )

  {/* Delete Confirmation Modal */ }
  <Dialog open={deleteModalOpen} onOpenChange={setDeleteModalOpen}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-red-600">
          <AlertTriangle className="h-5 w-5" />
          Delete Delivery Order
        </DialogTitle>
        <DialogDescription className="pt-4">
          Are you sure you want to delete DO <strong>{selectedDOForDelete?.do_number}</strong>?
          <br />
          <br />
          This will permanently delete:
          <ul className="list-disc list-inside mt-2 space-y-1 text-sm">
            <li>The delivery order</li>
            <li>All loading tasks</li>
            <li>All loading snapshots</li>
            <li>All submissions</li>
            <li>All notifications</li>
          </ul>
          <br />
          <strong className="text-red-600">This action cannot be undone.</strong>
        </DialogDescription>
      </DialogHeader>
      <div className="flex justify-end gap-3 mt-4">
        <Button
          variant="outline"
          onClick={() => setDeleteModalOpen(false)}
          disabled={deleting}
        >
          Cancel
        </Button>
        <Button
          variant="destructive"
          onClick={handleDeleteConfirm}
          disabled={deleting}
          className="bg-red-600 hover:bg-red-700"
        >
          {deleting ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Deleting...
            </>
          ) : (
            <>
              <Trash2 className="h-4 w-4 mr-2" />
              Delete DO
            </>
          )}
        </Button>
      </div>
    </DialogContent>
  </Dialog>
}

"use client"

import { useEffect, useState } from "react"
import { useUser } from "@/lib/user-context"
import { Table, TableBody, TableCell, TableHead, TableRow, TableHeader } from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Card, CardContent } from "@/components/ui/card"
import { Loader2, User, Calendar, Truck, Clock, Package, Play, TrendingUp, Building2 } from "lucide-react"
import Link from "next/link"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import type { Database, DOEntry, LoadingTaskEntry, Supervisor, LoadingTableProps } from "../types/loading-table-types"
import {
  fetchLoadingData,
  fetchAllLoadingTasks,
  fetchSupervisors,
  assignDOToSupervisor,
  fetchDODataWithSupervisors,
} from "../utils/loading-data-fetcher"

export default function LoadingTable({
  filterStatus = "all",
  searchQuery = "",
  assignedSubFilter = "all",
}: LoadingTableProps) {
  const { user, isWareHouseIncharge } = useUser()
  const supabase = createClientComponentClient<Database>()
  const [warehouseDOData, setWarehouseDOData] = useState<DOEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [assignModalOpen, setAssignModalOpen] = useState(false)
  const [selectedDO, setSelectedDO] = useState<DOEntry | null>(null)
  const [loadingSupervisors, setLoadingSupervisors] = useState<Supervisor[]>([])
  const [assigning, setAssigning] = useState(false)
  const [loadingData, setLoadingData] = useState<LoadingTaskEntry[]>([])
  const [dbUser, setDbUser] = useState<number | null>(null)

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

  useEffect(() => {
    const loadData = async () => {
      if (!dbUser) return
      const data = await fetchLoadingData(dbUser)
      setLoadingData(data)
    }
    if (dbUser && !isWareHouseIncharge) {
      loadData()
    }
  }, [dbUser, isWareHouseIncharge])

  // Separate effect for warehouse incharge to fetch all loading tasks
  useEffect(() => {
    const loadAllLoadingTasks = async () => {
      if (!isWareHouseIncharge) return
      try {
        const data = await fetchAllLoadingTasks()
        setLoadingData(data)
      } catch (error) {
        console.error("Error fetching loading tasks for warehouse:", error)
      }
    }
    if (isWareHouseIncharge) {
      loadAllLoadingTasks()
    }
  }, [isWareHouseIncharge])

  useEffect(() => {
    const loadDOs = async () => {
      if (!isWareHouseIncharge) return
      setLoading(true)
      const data = await fetchDODataWithSupervisors() // Use the correct function
      setWarehouseDOData(data)
      setLoading(false)
    }
    loadDOs()
  }, [isWareHouseIncharge])

  const handleAssignClick = async (doEntry: DOEntry) => {
    setSelectedDO(doEntry)
    setAssignModalOpen(true)
    const supervisors = await fetchSupervisors()
    setLoadingSupervisors(supervisors)
  }

  const assignToSupervisor = async (supervisor: Supervisor) => {
    if (!selectedDO) return
    setAssigning(true)
    const success = await assignDOToSupervisor(selectedDO.id, supervisor.id)
    if (success) {
      setAssignModalOpen(false)
      setSelectedDO(null)
      // Refresh DO data
      const data = await fetchDODataWithSupervisors() // Use the correct function
      setWarehouseDOData(data)
    }
    setAssigning(false)
  }

  // Filter data based on status, user role, search query, and assigned sub-filter
  const getFilteredData = () => {
    let baseData: (DOEntry | LoadingTaskEntry)[] = []
    if (isWareHouseIncharge) {
      switch (filterStatus) {
        case "all":
          baseData = warehouseDOData
          break
        case "unassigned":
          baseData = warehouseDOData.filter((item) => !item.is_assigned)
          break
        case "assigned":
          let assignedData = warehouseDOData.filter((item) => item.is_assigned)
          // Apply assigned sub-filter
          if (assignedSubFilter !== "all") {
            assignedData = assignedData.filter((item) => {
              switch (assignedSubFilter) {
                case "not-picked":
                  return item.task_status === "not-picked"
                case "progress":
                  return item.task_status === "in-progress"
                case "completed":
                  return item.task_status === "completed"
                default:
                  return true
              }
            })
          }
          baseData = assignedData
          break
        case "in-progress":
          baseData = loadingData.filter((item) => item.status === "in-progress")
          break
        case "completed":
          baseData = loadingData.filter((item) => item.status === "completed")
          break
        default:
          baseData = warehouseDOData
      }
    } else {
      // For loading supervisors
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
      baseData = baseData.filter((item) => {
        if ("vehicle_no" in item) {
          // DOEntry
          return (
            item.vehicle_no.toLowerCase().includes(query) ||
            item.client_name.toLowerCase().includes(query) ||
            item.do_number.toLowerCase().includes(query) ||
            (item.supervisor_name && item.supervisor_name.toLowerCase().includes(query))
          )
        } else {
          // LoadingTaskEntry
          return item.vehicleNo.toLowerCase().includes(query) || item.clientName.toLowerCase().includes(query)
        }
      })
    }

    return baseData
  }

  const filteredData = getFilteredData()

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
            {isWareHouseIncharge ? (
              <div className="space-y-4 p-4 bg-gradient-to-b from-blue-50/30 to-white min-h-screen">
                {loading ? (
                  <div className="flex items-center justify-center p-8">
                    <div className="flex items-center space-x-2 text-gray-500">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      <span className="text-sm">Loading DOs...</span>
                    </div>
                  </div>
                ) : filteredData.length === 0 ? (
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
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-lg font-bold text-gray-800">
                        {filterStatus === "unassigned"
                          ? "Unassigned DOs"
                          : filterStatus === "assigned"
                            ? `Assigned DOs ${assignedSubFilter !== "all" ? `- ${assignedSubFilter.charAt(0).toUpperCase() + assignedSubFilter.slice(1).replace("-", " ")}` : ""}`
                            : filterStatus === "in-progress"
                              ? "Loading Tasks - In Progress"
                              : filterStatus === "completed"
                                ? "Loading Tasks - Completed"
                                : "Delivery Orders"}
                      </h2>
                      <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100">{filteredData.length} Total</Badge>
                    </div>

                    {/* Render DO entries for all, unassigned, assigned tabs */}
                    {(filterStatus === "all" || filterStatus === "unassigned" || filterStatus === "assigned") &&
                      (filteredData as DOEntry[]).map((row) => {
                        // Determine card color based on task status for assigned DOs
                        let cardColorClass = "from-blue-400 to-indigo-500"
                        let bgColorClass = "from-blue-400 to-indigo-500"

                        if (filterStatus === "assigned" && row.task_status) {
                          switch (row.task_status) {
                            case "not-picked":
                              cardColorClass = "from-red-400 to-pink-500"
                              bgColorClass = "from-red-400 to-pink-500"
                              break
                            case "in-progress":
                              cardColorClass = "from-blue-400 to-indigo-500"
                              bgColorClass = "from-blue-400 to-indigo-500"
                              break
                            case "completed":
                              cardColorClass = "from-green-400 to-emerald-500"
                              bgColorClass = "from-green-400 to-emerald-500"
                              break
                            default:
                              cardColorClass = row.is_assigned
                                ? "from-blue-400 to-indigo-500"
                                : "from-amber-400 to-orange-500"
                              bgColorClass = row.is_assigned
                                ? "from-blue-400 to-indigo-500"
                                : "from-amber-400 to-orange-500"
                          }
                        } else {
                          cardColorClass = row.is_assigned
                            ? "from-blue-400 to-indigo-500"
                            : "from-amber-400 to-orange-500"
                          bgColorClass = row.is_assigned
                            ? "from-blue-400 to-indigo-500"
                            : "from-amber-400 to-orange-500"
                        }

                        return (
                          <Card
                            key={row.id}
                            className="bg-white border-0 shadow-lg hover:shadow-xl transition-all duration-300 rounded-2xl overflow-hidden"
                          >
                            <CardContent className="p-0">
                              <div className="relative">
                                <div
                                  className={`absolute top-0 left-0 w-1 h-full bg-gradient-to-b ${cardColorClass}`}
                                ></div>
                                <div className="p-5 pl-6">
                                  <div className="flex items-start justify-between mb-4">
                                    <div className="flex items-center space-x-4">
                                      <div
                                        className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-lg bg-gradient-to-br ${bgColorClass}`}
                                      >
                                        <Package className="h-7 w-7 text-white" />
                                      </div>
                                      <div>
                                        <h3 className="font-bold text-gray-900 text-base">{row.do_number}</h3>
                                        <p className="text-xs text-gray-500 flex items-center mt-1">
                                          <Calendar className="h-3 w-3 mr-1" />
                                          {new Date(row.do_date).toLocaleDateString("en-US", {
                                            month: "short",
                                            day: "numeric",
                                            year: "numeric",
                                          })}
                                        </p>
                                      </div>
                                    </div>
                                    {row.is_assigned ? (
                                      <Badge
                                        className={`border-0 shadow-sm ${
                                          row.task_status === "not-picked"
                                            ? "bg-gradient-to-r from-red-100 to-pink-100 text-red-700"
                                            : row.task_status === "in-progress"
                                              ? "bg-gradient-to-r from-blue-100 to-indigo-100 text-blue-700"
                                              : row.task_status === "completed"
                                                ? "bg-gradient-to-r from-green-100 to-emerald-100 text-green-700"
                                                : "bg-gradient-to-r from-blue-100 to-indigo-100 text-blue-700"
                                        }`}
                                      >
                                        <div className="flex items-center space-x-1">
                                          <div
                                            className={`w-2 h-2 rounded-full ${
                                              row.task_status === "not-picked"
                                                ? "bg-red-500"
                                                : row.task_status === "in-progress"
                                                  ? "bg-blue-500"
                                                  : row.task_status === "completed"
                                                    ? "bg-green-500"
                                                    : "bg-blue-500"
                                            }`}
                                          ></div>
                                          <span className="font-medium">
                                            {row.task_status === "not-picked"
                                              ? "Not Picked"
                                              : row.task_status === "in-progress"
                                                ? "In Progress"
                                                : row.task_status === "completed"
                                                  ? "Completed"
                                                  : "Assigned"}
                                          </span>
                                        </div>
                                      </Badge>
                                    ) : (
                                      <Button
                                        onClick={() => handleAssignClick(row)}
                                        variant="outline"
                                        size="sm"
                                        className="bg-gradient-to-r from-amber-50 to-orange-50 text-amber-700 border-amber-200 hover:from-amber-100 hover:to-orange-100 rounded-xl font-medium"
                                      >
                                        <User className="h-3 w-3 mr-1" />
                                        Assign
                                      </Button>
                                    )}
                                  </div>

                                  <div className="bg-gradient-to-r from-gray-50 to-blue-50/50 rounded-2xl p-4 mb-4 border border-gray-100">
                                    <div className="grid grid-cols-2 gap-3 text-sm">
                                      <div className="space-y-1">
                                        <span className="text-gray-500 text-xs font-medium">Vehicle</span>
                                        <p className="font-bold text-blue-700">{row.vehicle_no}</p>
                                      </div>
                                      <div className="space-y-1">
                                        <span className="text-gray-500 text-xs font-medium">Client</span>
                                        <p className="font-semibold text-gray-900 truncate">{row.client_name}</p>
                                      </div>
                                      {row.supervisor_name && (
                                        <div className="col-span-2 space-y-1">
                                          <span className="text-gray-500 text-xs font-medium">Supervisor</span>
                                          <p className="font-semibold text-purple-700">{row.supervisor_name}</p>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {/* FIXED: Use loading_task_id for in-progress tasks */}
                                  <Link
                                    href={
                                      row.task_status === "in-progress"
                                        ? `/loading-progress?id=${row.loading_task_id}`
                                        : row.task_status === "completed"
                                          ? `/loading-details?id=${row.loading_task_id}`
                                          : `/loading-progress?id=${row.id}` // Use DO ID for not-picked
                                    }
                                    className="block"
                                  >
                                    <Button
                                      className={`w-full rounded-2xl py-3 font-semibold shadow-lg hover:shadow-xl transition-all duration-300 text-white bg-gradient-to-r ${
                                        row.task_status === "not-picked"
                                          ? "from-red-500 to-pink-600 hover:from-red-600 hover:to-pink-700"
                                          : row.task_status === "in-progress"
                                            ? "from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700"
                                            : row.task_status === "completed"
                                              ? "from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700"
                                              : row.is_assigned
                                                ? "from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700"
                                                : "from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700"
                                      }`}
                                    >
                                      <Play className="h-5 w-5 mr-2" />
                                      View Details
                                    </Button>
                                  </Link>
                                </div>
                              </div>
                            </CardContent>
                          </Card>
                        )
                      })}

                    {/* Render loading task entries for in-progress and completed tabs - WAREHOUSE INCHARGE */}
                    {(filterStatus === "in-progress" || filterStatus === "completed") &&
                      (filteredData as LoadingTaskEntry[]).map((row, index) => (
                        <Card
                          key={index}
                          className="bg-white border-0 shadow-lg hover:shadow-xl transition-all duration-300 rounded-2xl overflow-hidden"
                        >
                          <CardContent className="p-0">
                            <div className="relative">
                              <div
                                className={`absolute top-0 left-0 w-1 h-full ${
                                  row.status === "in-progress"
                                    ? "bg-gradient-to-b from-blue-400 to-blue-600"
                                    : "bg-gradient-to-b from-emerald-400 to-green-500"
                                }`}
                              ></div>
                              <div className="p-5 pl-6">
                                <div className="flex items-start justify-between mb-4">
                                  <div className="flex items-center space-x-4">
                                    <div
                                      className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-lg ${
                                        row.status === "in-progress"
                                          ? "bg-gradient-to-br from-blue-500 to-blue-600"
                                          : "bg-gradient-to-br from-emerald-400 to-green-500"
                                      }`}
                                    >
                                      <Truck className="h-7 w-7 text-white" />
                                    </div>
                                    <div>
                                      <h3 className="font-bold text-gray-900 text-base">{row.vehicleNo}</h3>
                                      <p className="text-xs text-gray-500 flex items-center mt-1">
                                        <Building2 className="h-3 w-3 mr-1" />
                                        Client: {row.clientName}
                                      </p>
                                    </div>
                                  </div>
                                  <Badge
                                    className={
                                      row.status === "in-progress"
                                        ? "bg-gradient-to-r from-blue-100 to-blue-200 text-blue-700 border-0 shadow-sm"
                                        : "bg-gradient-to-r from-emerald-100 to-green-100 text-emerald-700 border-0 shadow-sm"
                                    }
                                  >
                                    <div className="flex items-center space-x-1">
                                      <div
                                        className={`w-2 h-2 rounded-full ${
                                          row.status === "in-progress" ? "bg-blue-500" : "bg-emerald-500"
                                        }`}
                                      ></div>
                                      <span className="font-medium">
                                        {row.status === "in-progress" ? "In Progress" : "Completed"}
                                      </span>
                                    </div>
                                  </Badge>
                                </div>

                                <div className="bg-gradient-to-r from-gray-50 to-blue-50/50 rounded-2xl p-4 mb-4 border border-gray-100">
                                  <div className="grid grid-cols-2 gap-3 text-sm">
                                    <div className="space-y-1">
                                      <span className="text-gray-500 text-xs font-medium">Duration</span>
                                      <p className="font-bold text-gray-900 flex items-center">
                                        <Clock className="h-3 w-3 mr-1 text-blue-600" />
                                        {row.duration}
                                      </p>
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

                                <Link href={`/loading-progress?id=${row.id}`} className="block">
                                  <Button
                                    className={`w-full rounded-2xl py-3 font-semibold shadow-lg hover:shadow-xl transition-all duration-300 ${
                                      row.status === "in-progress"
                                        ? "bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700"
                                        : "bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-600 hover:to-green-700"
                                    } text-white`}
                                  >
                                    <Play className="h-5 w-5 mr-2" />
                                    View Details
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
            ) : (
              // LOADING SUPERVISOR - KEEP ORIGINAL COLORS (ORANGE/AMBER FOR PROGRESS)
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
                              className={`absolute top-0 left-0 w-1 h-full ${
                                row.status === "in-progress"
                                  ? "bg-gradient-to-b from-orange-400 to-amber-500"
                                  : "bg-gradient-to-b from-emerald-400 to-green-500"
                              }`}
                            ></div>
                            <div className="p-5 pl-6">
                              <div className="flex items-start justify-between mb-4">
                                <div className="flex items-center space-x-4">
                                  <div
                                    className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-lg ${
                                      row.status === "in-progress"
                                        ? "bg-gradient-to-br from-orange-400 to-amber-500"
                                        : "bg-gradient-to-br from-emerald-400 to-green-500"
                                    }`}
                                  >
                                    <Truck className="h-7 w-7 text-white" />
                                  </div>
                                  <div>
                                    <h3 className="font-bold text-gray-900 text-base">{row.vehicleNo}</h3>
                                    <p className="text-xs text-gray-500 flex items-center mt-1">
                                      <Building2 className="h-3 w-3 mr-1" />
                                      Client: {row.clientName}
                                    </p>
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
                                      className={`w-2 h-2 rounded-full ${
                                        row.status === "in-progress" ? "bg-orange-500" : "bg-emerald-500"
                                      }`}
                                    ></div>
                                    <span className="font-medium">
                                      {row.status === "in-progress" ? "In Progress" : "Completed"}
                                    </span>
                                  </div>
                                </Badge>
                              </div>

                              <div className="bg-gradient-to-r from-gray-50 to-blue-50/50 rounded-2xl p-4 mb-4 border border-gray-100">
                                <div className="grid grid-cols-2 gap-3 text-sm">
                                  <div className="space-y-1">
                                    <span className="text-gray-500 text-xs font-medium">Duration</span>
                                    <p className="font-bold text-gray-900 flex items-center">
                                      <Clock className="h-3 w-3 mr-1 text-blue-600" />
                                      {row.duration}
                                    </p>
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
                                  className={`w-full rounded-2xl py-3 font-semibold shadow-lg hover:shadow-xl transition-all duration-300 ${
                                    row.status === "in-progress"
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

          {/* Desktop Layout - Enhanced */}
          <div className="hidden md:block overflow-hidden rounded-2xl border border-gray-200 shadow-lg">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-gradient-to-r from-blue-600 to-indigo-700 border-b border-blue-700 hover:bg-gradient-to-r hover:from-blue-600 hover:to-indigo-700">
                    {isWareHouseIncharge ? (
                      // Show DO headers for DO-related tabs, loading task headers for loading task tabs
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
                        // Loading task headers for in-progress and completed tabs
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
                      // Loading supervisor headers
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
                            {isWareHouseIncharge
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
                      {/* Render DO entries for warehouse incharge DO-related tabs */}
                      {isWareHouseIncharge &&
                        (filterStatus === "all" || filterStatus === "unassigned" || filterStatus === "assigned") &&
                        (filteredData as DOEntry[]).map((row) => {
                          // Determine row color based on task status for assigned DOs
                          let rowColorClass = ""
                          if (filterStatus === "assigned" && row.task_status) {
                            switch (row.task_status) {
                              case "not-picked":
                                rowColorClass = "bg-red-50 hover:bg-red-100 border-l-4 border-red-400"
                                break
                              case "in-progress":
                                rowColorClass = "bg-blue-50 hover:bg-blue-100 border-l-4 border-blue-400"
                                break
                              case "completed":
                                rowColorClass = "bg-green-50 hover:bg-green-100 border-l-4 border-green-400"
                                break
                              default:
                                rowColorClass = row.is_assigned
                                  ? "bg-blue-50 hover:bg-blue-100 border-l-4 border-blue-400"
                                  : "bg-amber-50 hover:bg-amber-100 border-l-4 border-amber-400"
                            }
                          } else {
                            rowColorClass = row.is_assigned
                              ? "bg-blue-50 hover:bg-blue-100 border-l-4 border-blue-400"
                              : "bg-amber-50 hover:bg-amber-100 border-l-4 border-amber-400"
                          }

                          return (
                            <TableRow key={row.id} className={`transition-all duration-200 ${rowColorClass}`}>
                              <TableCell className="font-semibold text-gray-900 py-4">
                                <div className="flex items-center space-x-2">
                                  <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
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
                                {row.is_assigned ? (
                                  <Badge
                                    className={`font-medium ${
                                      row.task_status === "not-picked"
                                        ? "bg-red-100 text-red-700 hover:bg-red-100"
                                        : row.task_status === "in-progress"
                                          ? "bg-blue-100 text-blue-700 hover:bg-blue-100"
                                          : row.task_status === "completed"
                                            ? "bg-green-100 text-green-700 hover:bg-green-100"
                                            : "bg-blue-100 text-blue-700 hover:bg-blue-100"
                                    }`}
                                  >
                                    <div className="flex items-center space-x-1">
                                      <div
                                        className={`w-2 h-2 rounded-full ${
                                          row.task_status === "not-picked"
                                            ? "bg-red-500"
                                            : row.task_status === "in-progress"
                                              ? "bg-blue-500"
                                              : row.task_status === "completed"
                                                ? "bg-green-500"
                                                : "bg-blue-500"
                                        }`}
                                      ></div>
                                      <span>
                                        {row.task_status === "not-picked"
                                          ? "Not Picked"
                                          : row.task_status === "in-progress"
                                            ? "In Progress"
                                            : row.task_status === "completed"
                                              ? "Completed"
                                              : "Assigned"}
                                      </span>
                                    </div>
                                  </Badge>
                                ) : (
                                  <Badge className="bg-amber-100 text-amber-700 hover:bg-amber-100 font-medium">
                                    <div className="flex items-center space-x-1">
                                      <div className="w-2 h-2 bg-amber-500 rounded-full"></div>
                                      <span>Unassigned</span>
                                    </div>
                                  </Badge>
                                )}
                              </TableCell>
                              <TableCell>
                                <div className="flex items-center space-x-2">
                                  {!row.is_assigned ? (
                                    <Button
                                      onClick={() => handleAssignClick(row)}
                                      variant="outline"
                                      size="sm"
                                      className="bg-gradient-to-r from-amber-50 to-orange-50 text-amber-700 border-amber-200 hover:from-amber-100 hover:to-orange-100 font-medium"
                                    >
                                      <User className="h-4 w-4 mr-1" />
                                      Assign
                                    </Button>
                                  ) : (
                                    <Link
                                      href={
                                        row.task_status === "in-progress"
                                          ? `/loading-progress?id=${row.loading_task_id}`
                                          : row.task_status === "completed"
                                            ? `/loading-details?id=${row.loading_task_id}`
                                            : `/loading-progress?id=${row.id}` // Use DO ID for not-picked
                                      }
                                    >
                                      <Button
                                        size="sm"
                                        className={`font-medium text-white ${
                                          row.task_status === "not-picked"
                                            ? "bg-gradient-to-r from-red-500 to-red-600 hover:from-red-600 hover:to-red-700"
                                            : row.task_status === "in-progress"
                                              ? "bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700"
                                              : row.task_status === "completed"
                                                ? "bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700"
                                                : "bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700"
                                        }`}
                                      >
                                        <Play className="h-4 w-4 mr-1" />
                                        View Details
                                      </Button>
                                    </Link>
                                  )}
                                </div>
                              </TableCell>
                            </TableRow>
                          )
                        })}

                      {/* Render loading task entries for warehouse incharge loading task tabs */}
                      {isWareHouseIncharge &&
                        (filterStatus === "in-progress" || filterStatus === "completed") &&
                        (filteredData as LoadingTaskEntry[]).map((row, index) => (
                          <TableRow
                            key={index}
                            className={`transition-all duration-200 ${
                              row.status === "in-progress"
                                ? "bg-blue-50 hover:bg-blue-100 border-l-4 border-blue-400"
                                : "bg-green-50 hover:bg-green-100 border-l-4 border-green-400"
                            }`}
                          >
                            <TableCell className="font-semibold text-gray-900 py-4">
                              <div className="flex items-center space-x-2">
                                <div
                                  className={`w-2 h-2 rounded-full ${
                                    row.status === "in-progress" ? "bg-blue-500" : "bg-green-500"
                                  }`}
                                ></div>
                                <span>{row.vehicleNo}</span>
                              </div>
                            </TableCell>
                            <TableCell className="text-gray-700 max-w-xs truncate">
                              <div className="flex items-center space-x-2">
                                <Building2 className="h-4 w-4 text-gray-400" />
                                <span>{row.clientName}</span>
                              </div>
                            </TableCell>
                            <TableCell className="text-gray-700">
                              <div className="flex items-center space-x-2">
                                <Clock className="h-4 w-4 text-blue-500" />
                                <span className="font-medium">{row.duration}</span>
                              </div>
                            </TableCell>
                            <TableCell className="text-gray-700">
                              <div className="flex items-center space-x-2">
                                <TrendingUp className="h-4 w-4 text-green-500" />
                                <span className="font-bold text-green-700">{row.tonage}</span>
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge
                                className={
                                  row.status === "in-progress"
                                    ? "bg-blue-100 text-blue-700 hover:bg-blue-100 font-medium"
                                    : "bg-green-100 text-green-700 hover:bg-green-100 font-medium"
                                }
                              >
                                <div className="flex items-center space-x-1">
                                  <div
                                    className={`w-2 h-2 rounded-full ${
                                      row.status === "in-progress" ? "bg-blue-500" : "bg-green-500"
                                    }`}
                                  ></div>
                                  <span>{row.status === "in-progress" ? "In Progress" : "Completed"}</span>
                                </div>
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <Link href={`/loading-progress?id=${row.id}`}>
                                <Button
                                  size="sm"
                                  className={`font-medium text-white ${
                                    row.status === "in-progress"
                                      ? "bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700"
                                      : "bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700"
                                  }`}
                                >
                                  <Play className="h-4 w-4 mr-1" />
                                  View Details
                                </Button>
                              </Link>
                            </TableCell>
                          </TableRow>
                        ))}

                      {/* Render loading task entries for loading supervisor */}
                      {!isWareHouseIncharge &&
                        (filteredData as LoadingTaskEntry[]).map((row, index) => (
                          <TableRow
                            key={index}
                            className={`transition-all duration-200 ${
                              row.status === "in-progress"
                                ? "bg-orange-50 hover:bg-orange-100 border-l-4 border-orange-400"
                                : "bg-green-50 hover:bg-green-100 border-l-4 border-green-400"
                            }`}
                          >
                            <TableCell className="font-semibold text-gray-900 py-4">
                              <div className="flex items-center space-x-2">
                                <div
                                  className={`w-2 h-2 rounded-full ${
                                    row.status === "in-progress" ? "bg-orange-500" : "bg-green-500"
                                  }`}
                                ></div>
                                <span>{row.vehicleNo}</span>
                              </div>
                            </TableCell>
                            <TableCell className="text-gray-700 max-w-xs truncate">
                              <div className="flex items-center space-x-2">
                                <Building2 className="h-4 w-4 text-gray-400" />
                                <span>{row.clientName}</span>
                              </div>
                            </TableCell>
                            <TableCell className="text-gray-700">
                              <div className="flex items-center space-x-2">
                                <Clock className="h-4 w-4 text-blue-500" />
                                <span className="font-medium">{row.duration}</span>
                              </div>
                            </TableCell>
                            <TableCell className="text-gray-700">
                              <div className="flex items-center space-x-2">
                                <TrendingUp className="h-4 w-4 text-green-500" />
                                <span className="font-bold text-green-700">{row.tonage}</span>
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge
                                className={
                                  row.status === "in-progress"
                                    ? "bg-orange-100 text-orange-700 hover:bg-orange-100 font-medium"
                                    : "bg-green-100 text-green-700 hover:bg-green-100 font-medium"
                                }
                              >
                                <div className="flex items-center space-x-1">
                                  <div
                                    className={`w-2 h-2 rounded-full ${
                                      row.status === "in-progress" ? "bg-orange-500" : "bg-green-500"
                                    }`}
                                  ></div>
                                  <span>{row.status === "in-progress" ? "In Progress" : "Completed"}</span>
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
                                  className={`font-medium text-white ${
                                    row.status === "in-progress"
                                      ? "bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700"
                                      : "bg-gradient-to-r from-green-500 to-green-600 hover:from-emerald-600 hover:to-green-700"
                                  }`}
                                >
                                  <Play className="h-4 w-4 mr-1" />
                                  {row.status === "in-progress" ? "Continue Loading" : "View Details"}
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
                  disabled={assigning}
                  className="w-full flex items-center space-x-3 p-3 hover:bg-gray-50 rounded-lg transition-colors border border-gray-200 disabled:opacity-50"
                >
                  <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-full flex items-center justify-center">
                    <User className="h-5 w-5 text-white" />
                  </div>
                  <div className="flex-1 text-left">
                    <p className="font-medium text-gray-900">{supervisor.name || supervisor.email}</p>
                    <p className="text-sm text-gray-500">Loading Supervisor</p>
                  </div>
                  {assigning && <Loader2 className="h-4 w-4 animate-spin text-blue-600" />}
                </button>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

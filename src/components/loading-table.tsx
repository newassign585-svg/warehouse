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
  fetchDOData,
  fetchSupervisors,
  assignDOToSupervisor,
} from "../utils/loading-data-fetcher"

export default function LoadingTable({ filterStatus = "all" }: LoadingTableProps) {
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
      const data = await fetchDOData()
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
      const data = await fetchDOData()
      setWarehouseDOData(data)
    }
    setAssigning(false)
  }

  // Filter data based on status and user role
  const getFilteredData = () => {
    if (isWareHouseIncharge) {
      switch (filterStatus) {
        case "all":
          return warehouseDOData
        case "unassigned":
          return warehouseDOData.filter((item) => !item.is_assigned)
        case "assigned":
          return warehouseDOData.filter((item) => item.is_assigned)
        case "in-progress":
          // For warehouse incharge, show loading tasks that are in progress
          return loadingData.filter((item) => item.status === "in-progress")
        case "completed":
          // For warehouse incharge, show loading tasks that are completed
          return loadingData.filter((item) => item.status === "completed")
        default:
          return warehouseDOData
      }
    } else {
      // For loading supervisor
      switch (filterStatus) {
        case "all":
          return loadingData
        case "in-progress":
          return loadingData.filter((item) => item.status === "in-progress")
        case "completed":
          return loadingData.filter((item) => item.status === "completed")
        default:
          return loadingData
      }
    }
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
                            ? "Assigned DOs"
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
                      (filteredData as DOEntry[]).map((row) => (
                        <Card
                          key={row.id}
                          className="bg-white border-0 shadow-lg hover:shadow-xl transition-all duration-300 rounded-2xl overflow-hidden"
                        >
                          <CardContent className="p-0">
                            <div className="relative">
                              <div
                                className={`absolute top-0 left-0 w-1 h-full ${
                                  row.is_assigned
                                    ? "bg-gradient-to-b from-blue-400 to-indigo-500"
                                    : "bg-gradient-to-b from-amber-400 to-orange-500"
                                }`}
                              ></div>
                              <div className="p-5 pl-6">
                                <div className="flex items-start justify-between mb-4">
                                  <div className="flex items-center space-x-4">
                                    <div
                                      className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-lg ${
                                        row.is_assigned
                                          ? "bg-gradient-to-br from-blue-400 to-indigo-500"
                                          : "bg-gradient-to-br from-amber-500 to-orange-600"
                                      }`}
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
                                    <Badge className="bg-gradient-to-r from-blue-100 to-indigo-100 text-blue-700 border-0 shadow-sm">
                                      <div className="flex items-center space-x-1">
                                        <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
                                        <span className="font-medium">Assigned</span>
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
                                  </div>
                                </div>
                                <Link
                                  href={
                                    row.is_assigned ? `/loading-timer?id=${row.id}` : `/loading-details?id=${row.id}`
                                  }
                                  className="block"
                                >
                                  <Button className="w-full bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700 text-white rounded-2xl py-3 font-semibold shadow-lg hover:shadow-xl transition-all duration-300">
                                    <Play className="h-5 w-5 mr-2" />
                                    View Details
                                  </Button>
                                </Link>
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      ))}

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
                                        ? "bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700"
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
                              <span>Client Name</span>
                            </div>
                          </TableHead>
                          <TableHead className="font-bold text-white whitespace-nowrap">Status</TableHead>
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
                              <Clock className="h-4 w-4" />
                              <span>Duration</span>
                            </div>
                          </TableHead>
                          <TableHead className="font-bold text-white whitespace-nowrap">Tonnage</TableHead>
                          <TableHead className="font-bold text-white whitespace-nowrap">Status</TableHead>
                        </>
                      )
                    ) : (
                      // Loading supervisor headers remain the same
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
                            <span>Duration</span>
                          </div>
                        </TableHead>
                        <TableHead className="font-bold text-white whitespace-nowrap">Tonnage</TableHead>
                        <TableHead className="font-bold text-white whitespace-nowrap">Status</TableHead>
                      </>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isWareHouseIncharge
                    ? // Check if we're showing DO data or loading task data
                      filterStatus === "all" || filterStatus === "unassigned" || filterStatus === "assigned"
                      ? // Render DO entries
                        (filteredData as DOEntry[]).map((row, index) => (
                          <TableRow
                            key={row.id}
                            className={`hover:bg-gradient-to-r hover:from-blue-50 hover:to-indigo-50 transition-all duration-200 ${
                              index % 2 === 0 ? "bg-white" : "bg-gray-50/50"
                            }`}
                          >
                            <TableCell className="font-semibold py-4 whitespace-nowrap text-gray-900">
                              {row.do_number}
                            </TableCell>
                            <TableCell className="text-gray-600 whitespace-nowrap">
                              {new Date(row.do_date).toLocaleDateString("en-US", {
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                              })}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              <Link
                                href={row.is_assigned ? `/loading-timer?id=${row.id}` : `/loading-details?id=${row.id}`}
                                className="text-blue-600 hover:text-blue-800 hover:underline font-semibold transition-colors"
                              >
                                {row.vehicle_no}
                              </Link>
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              <Badge className="bg-gradient-to-r from-blue-100 to-indigo-100 text-blue-700 border-0 font-medium">
                                {row.client_name}
                              </Badge>
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {row.is_assigned ? (
                                <Badge className="bg-gradient-to-r from-blue-100 to-indigo-100 text-blue-700 border-0 shadow-sm">
                                  <div className="flex items-center space-x-1">
                                    <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
                                    <span className="font-medium">Assigned</span>
                                  </div>
                                </Badge>
                              ) : (
                                <Button
                                  onClick={() => handleAssignClick(row)}
                                  variant="outline"
                                  size="sm"
                                  className="bg-gradient-to-r from-amber-50 to-orange-50 text-amber-700 border-amber-200 hover:from-amber-100 hover:to-orange-100 font-medium transition-all duration-200"
                                >
                                  <User className="h-3 w-3 mr-1" />
                                  Assign
                                </Button>
                              )}
                            </TableCell>
                          </TableRow>
                        ))
                      : // Render loading task entries for in-progress and completed - WAREHOUSE INCHARGE
                        (filteredData as LoadingTaskEntry[]).map((row, index) => (
                          <TableRow
                            key={index}
                            className={`hover:bg-gradient-to-r hover:from-gray-50 hover:to-blue-50 transition-all duration-200 ${
                              index % 2 === 0 ? "bg-white" : "bg-gray-50/50"
                            }`}
                          >
                            <TableCell className="py-4 whitespace-nowrap">
                              <Link
                                href={
                                  row.status === "in-progress"
                                    ? `/loading-timer?id=${row.id}`
                                    : `/loading-details?id=${row.id}`
                                }
                                className="text-blue-600 hover:text-blue-800 hover:underline font-semibold transition-colors"
                              >
                                {row.vehicleNo}
                              </Link>
                            </TableCell>
                            <TableCell className="text-gray-600 whitespace-nowrap font-medium">
                              {row.duration}
                            </TableCell>
                            <TableCell className="font-semibold whitespace-nowrap text-gray-900">
                              {row.tonage}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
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
                            </TableCell>
                          </TableRow>
                        ))
                    : // LOADING SUPERVISOR - KEEP ORIGINAL COLORS (ORANGE/AMBER FOR PROGRESS)
                      (filteredData as LoadingTaskEntry[]).map((row, index) => (
                        <TableRow
                          key={index}
                          className={`hover:bg-gradient-to-r hover:from-gray-50 hover:to-blue-50 transition-all duration-200 ${
                            index % 2 === 0 ? "bg-white" : "bg-gray-50/50"
                          }`}
                        >
                          <TableCell className="py-4 whitespace-nowrap">
                            <Link
                              href={
                                row.status === "in-progress"
                                  ? `/loading-timer?id=${row.id}`
                                  : `/loading-details?id=${row.id}`
                              }
                              className="text-blue-600 hover:text-blue-800 hover:underline font-semibold transition-colors"
                            >
                              {row.vehicleNo}
                            </Link>
                          </TableCell>
                          <TableCell className="text-gray-600 whitespace-nowrap font-medium">{row.duration}</TableCell>
                          <TableCell className="font-semibold whitespace-nowrap text-gray-900">{row.tonage}</TableCell>
                          <TableCell className="whitespace-nowrap">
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
                          </TableCell>
                        </TableRow>
                      ))}
                </TableBody>
              </Table>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Enhanced Modal */}
      <Dialog open={assignModalOpen} onOpenChange={setAssignModalOpen}>
        <DialogContent className="w-[95vw] max-w-md mx-auto p-0 gap-0 max-h-[90vh] flex flex-col rounded-2xl overflow-hidden">
          <DialogHeader className="p-6 pb-4 bg-gradient-to-r from-blue-600 to-indigo-700 text-white">
            <DialogTitle className="flex items-center space-x-2 text-lg">
              <div className="w-8 h-8 bg-white/20 rounded-full flex items-center justify-center">
                <User className="h-4 w-4" />
              </div>
              <span>Assign Delivery Order</span>
            </DialogTitle>
            <DialogDescription className="text-blue-100 mt-2">
              Select a loading supervisor to assign DO:{" "}
              <span className="font-semibold text-white">{selectedDO?.do_number}</span>
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-hidden flex flex-col p-6">
            {selectedDO && (
              <Card className="mb-4 bg-gradient-to-r from-blue-50 to-indigo-50 border-blue-200 rounded-xl">
                <CardContent className="p-4">
                  <div className="grid grid-cols-1 gap-3 text-sm">
                    <div className="flex justify-between items-center">
                      <span className="text-gray-600 font-medium">Vehicle:</span>
                      <span className="font-bold text-blue-700">{selectedDO.vehicle_no}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-gray-600 font-medium">Bay:</span>
                      <span className="font-bold text-gray-900">{selectedDO.bay_no || "N/A"}</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}
            <div className="flex-1 overflow-y-auto space-y-3 min-h-0">
              {loadingSupervisors.length > 0 ? (
                loadingSupervisors.map((supervisor) => (
                  <Card
                    key={supervisor.id}
                    className="hover:shadow-lg transition-all duration-200 rounded-xl border-0 shadow-sm"
                  >
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center space-x-3 min-w-0 flex-1">
                          <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-full flex items-center justify-center flex-shrink-0">
                            <User className="h-4 w-4 text-white" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-gray-900 truncate">
                              {supervisor.name || supervisor.email}
                            </p>
                            <p className="text-xs text-gray-500 font-medium">Loading Supervisor</p>
                          </div>
                        </div>
                        <Button
                          onClick={() => assignToSupervisor(supervisor)}
                          disabled={assigning}
                          size="sm"
                          className="bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 flex-shrink-0 rounded-xl font-semibold shadow-lg"
                        >
                          {assigning ? (
                            <>
                              <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                              <span className="hidden xs:inline">Assigning...</span>
                              <span className="xs:hidden">...</span>
                            </>
                          ) : (
                            "Assign"
                          )}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))
              ) : (
                <div className="text-center py-8 flex-1 flex flex-col items-center justify-center">
                  <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mb-4">
                    <User className="h-8 w-8 text-gray-400" />
                  </div>
                  <p className="text-gray-500 text-sm">No loading supervisors available</p>
                </div>
              )}
            </div>
          </div>
          <div className="p-6 border-t border-gray-100 bg-gray-50">
            <Button
              onClick={() => setAssignModalOpen(false)}
              variant="outline"
              className="w-full rounded-xl font-medium"
            >
              Cancel
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

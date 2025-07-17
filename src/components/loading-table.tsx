"use client"
import { TableHeader } from "@/components/ui/table"
import { useEffect, useState } from "react"
import { useUser } from "@/lib/user-context"
import { Table, TableBody, TableCell, TableHead, TableRow } from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Card, CardContent } from "@/components/ui/card"
import { Loader2, User, Calendar, Truck, Clock, Package, Play, TrendingUp, Building2 } from "lucide-react"
import Link from "next/link"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { supabase } from "@/lib/supabaseClient"
import dayjs from "dayjs"

// Type definitions
interface DOEntry {
  id: number
  do_number: string
  do_date: string
  vehicle_no: string
  client_name: string
  bay_no?: string
  is_assigned: boolean
  assigned_to?: string
}

interface LoadingTaskEntry {
  id: number
  vehicleNo: string
  duration: string
  tonage: number
  status: "in-progress" | "completed"
  clientName: string
}

interface Product {
  unit_weight: number
}

interface DoMasterProduct {
  quantity: number
  product: Product
}

interface DoMaster {
  id: number
  vehicle_no: string
  do_master_products: DoMasterProduct[]
  client_name: string
}

interface LoadingForm {
  id: number
  supervisor_id: number
  do_id: number
  planned_start_time: string
  planned_end_time: string
  is_active: boolean
  do_master: DoMaster
  submit_time: string | null
}

interface Supervisor {
  id: number
  name?: string
  email?: string
  role: string
}

interface LoadingTableProps {
  filterStatus?: "in-progress" | "completed" | "all"
}

interface DoMasterFetchResult {
  id: number
  do_number: string
  do_date: string
  vehicle_no: string
  is_assigned: boolean
  client: { name: string }[] | null
}

interface SupabaseProduct {
  unit_weight: number
}

interface SupabaseDoMasterProduct {
  quantity: number
  product: SupabaseProduct | SupabaseProduct[]
}

interface SupabaseDoMaster {
  id: number
  vehicle_no: string
  do_master_products: SupabaseDoMasterProduct[]
  client: { name: string }[] | null
}

interface SupabaseLoadingForm {
  id: number
  supervisor_id: number
  do_id: number
  planned_start_time: string
  planned_end_time: string
  is_active: boolean
  do_master: SupabaseDoMaster | SupabaseDoMaster[]
  loading_task_submissions: { submit_time: string }[]
}

// Helper function to format duration
const formatDuration = (minutes: number): string => {
  if (minutes < 0) return "N/A"
  if (minutes < 60) {
    return `${minutes}m`
  } else {
    const hours = Math.floor(minutes / 60)
    const remainingMinutes = minutes % 60
    return `${hours}h ${remainingMinutes}m`
  }
}

export const fetchLoadingData = async (supervisorId: number): Promise<LoadingTaskEntry[]> => {
  const { data: loadingForms, error: loadingError } = await supabase
    .from("loading_tasks")
    .select(
      `
      id,
      supervisor_id,
      do_id,
      planned_start_time,
      planned_end_time,
      is_active,
      do_master:do_id (
        id,
        vehicle_no,
        do_master_products (
          quantity,
          product (
            unit_weight
          )
        ),
        client (name)
      ),
      loading_task_submissions (submit_time)
    `
    )
    .eq("supervisor_id", supervisorId)

  if (loadingError) {
    console.error("Error fetching loading forms:", loadingError)
    return []
  }

  if (!loadingForms || loadingForms.length === 0) {
    console.log("No loading forms found for supervisor:", supervisorId)
    return []
  }

  const transformedForms: LoadingForm[] = (loadingForms as SupabaseLoadingForm[])
    .filter((form) => {
      if (!form || !form.do_master) {
        console.warn("Form missing do_master:", form)
        return false
      }
      const doMaster = Array.isArray(form.do_master) ? form.do_master[0] : form.do_master
      if (!doMaster) {
        console.warn("No valid do_master found:", form.do_master)
        return false
      }
      return true
    })
    .map((form) => {
      const doMaster = Array.isArray(form.do_master) ? form.do_master[0] : form.do_master
      const transformedProducts: DoMasterProduct[] = (doMaster.do_master_products || [])
        .filter((product) => {
          const productData = Array.isArray(product.product) ? product.product[0] : product.product
          return productData && typeof productData.unit_weight === "number"
        })
        .map((product) => ({
          quantity: product.quantity || 0,
          product: Array.isArray(product.product) ? product.product[0] : product.product,
        }))

      const clientName = doMaster.client && doMaster.client.length > 0 
        ? doMaster.client[0].name 
        : "N/A"

      const submitTime =
        form.loading_task_submissions && form.loading_task_submissions.length > 0
          ? form.loading_task_submissions[0].submit_time
          : null

      return {
        id: form.id,
        supervisor_id: form.supervisor_id,
        do_id: form.do_id,
        planned_start_time: form.planned_start_time,
        planned_end_time: form.planned_end_time,
        is_active: form.is_active,
        do_master: {
          id: doMaster.id,
          vehicle_no: doMaster.vehicle_no || "N/A",
          do_master_products: transformedProducts,
          client_name: clientName,
        },
        submit_time: submitTime,
      }
    })

  const loadingData = transformedForms.map((form) => {
    const { do_master: doMaster, planned_start_time, planned_end_time, is_active, submit_time } = form
    let tonage = 0
    if (doMaster?.do_master_products) {
      doMaster.do_master_products.forEach((productEntry) => {
        const weight = productEntry.product?.unit_weight ?? 0
        const quantity = productEntry.quantity ?? 0
        tonage += weight * quantity
      })
    }

    let durationMinutes: number
    if (!is_active && submit_time) {
      const start = dayjs(planned_start_time)
      const end = dayjs(submit_time)
      durationMinutes = end.diff(start, "minute")
    } else {
      const start = dayjs(planned_start_time)
      const end = dayjs(planned_end_time)
      durationMinutes = end.diff(start, "minute")
    }

    return {
      id: form.id,
      vehicleNo: doMaster?.vehicle_no ?? "N/A",
      duration: formatDuration(durationMinutes),
      tonage: Math.round(tonage),
      status: (is_active ? "in-progress" : "completed") as "in-progress" | "completed",
      clientName: doMaster?.client_name ?? "N/A",
    }
  })

  return loadingData
}

export default function LoadingTable({ filterStatus = "all" }: LoadingTableProps) {
  const { user, isWareHouseIncharge } = useUser()
  const supabase = createClientComponentClient()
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
    if (dbUser) {
      loadData()
    }
  }, [dbUser])

  useEffect(() => {
    const fetchDOs = async () => {
      if (!isWareHouseIncharge) return
      setLoading(true)
      const { data, error } = await supabase.from("do_master").select(
        `
        id,
        do_number,
        do_date,
        vehicle_no,
        is_assigned,
        client (name)
      `
      )
      if (error) {
        console.error("Error fetching DOs:", error.message)
      } else {
        const transformedData: DOEntry[] = (data as DoMasterFetchResult[]).map((item) => ({
          id: item.id,
          do_number: item.do_number,
          do_date: item.do_date,
          vehicle_no: item.vehicle_no,
          is_assigned: item.is_assigned,
          client_name: item.client?.[0]?.name || "N/A",
        }))
        setWarehouseDOData(transformedData)
      }
      setLoading(false)
    }
    fetchDOs()
  }, [isWareHouseIncharge, supabase])

  const handleAssignClick = async (doEntry: DOEntry) => {
    setSelectedDO(doEntry)
    setAssignModalOpen(true)
    const { data, error } = await supabase
      .from("users")
      .select("*")
      .eq("role", "Loading SV")
      .eq("is_active", true)
    if (error) {
      console.error("Error fetching supervisors:", error.message)
    } else {
      setLoadingSupervisors(data as Supervisor[])
    }
  }

  const assignToSupervisor = async (supervisor: Supervisor) => {
    if (!selectedDO) return
    setAssigning(true)
    
    const { error: updateError } = await supabase
      .from("do_master")
      .update({ is_assigned: true })
      .eq("id", selectedDO.id)
      
    if (updateError) {
      console.error("Assignment failed:", updateError.message)
      setAssigning(false)
      return
    }

    const { error: notifError } = await supabase.from("notifications").insert([
      {
        user_id: supervisor.id,
        do_id: selectedDO.id,
        is_read: false,
      },
    ])
    
    if (notifError) {
      console.error("Notification creation failed:", notifError.message)
    }

    setAssignModalOpen(false)
    setSelectedDO(null)
    
    const { data } = await supabase.from("do_master").select(
      `
      id,
      do_number,
      do_date,
      vehicle_no,
      is_assigned,
      client (name)
    `
    )
    
    const transformedData: DOEntry[] = (data as DoMasterFetchResult[]).map((item) => ({
      id: item.id,
      do_number: item.do_number,
      do_date: item.do_date,
      vehicle_no: item.vehicle_no,
      is_assigned: item.is_assigned,
      client_name: item.client?.[0]?.name || "N/A",
    }))
    
    setWarehouseDOData(transformedData)
    setAssigning(false)
  }

  const filteredLoadingData =
    filterStatus === "all" ? loadingData : loadingData.filter((item) => item.status === filterStatus)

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
                ) : warehouseDOData.length === 0 ? (
                  <div className="text-center py-16">
                    <div className="w-20 h-20 mx-auto mb-4 bg-gradient-to-br from-blue-100 to-indigo-200 rounded-full flex items-center justify-center">
                      <Package className="h-10 w-10 text-blue-600" />
                    </div>
                    <p className="text-gray-500 text-sm">No delivery orders found</p>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-lg font-bold text-gray-800">Delivery Orders</h2>
                      <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100">
                        {warehouseDOData.length} Total
                      </Badge>
                    </div>
                    {warehouseDOData.map((row) => (
                      <Card
                        key={row.id}
                        className="bg-white border-0 shadow-lg hover:shadow-xl transition-all duration-300 rounded-2xl overflow-hidden"
                      >
                        <CardContent className="p-0">
                          <div className="relative">
                            <div
                              className={`absolute top-0 left-0 w-1 h-full ${
                                row.is_assigned
                                  ? "bg-gradient-to-b from-green-400 to-emerald-500"
                                  : "bg-gradient-to-b from-amber-400 to-yellow-500"
                              }`}
                            ></div>
                            <div className="p-5 pl-6">
                              <div className="flex items-start justify-between mb-4">
                                <div className="flex items-center space-x-4">
                                  <div
                                    className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-lg ${
                                      row.is_assigned
                                        ? "bg-gradient-to-br from-green-400 to-emerald-500"
                                        : "bg-gradient-to-br from-blue-500 to-indigo-600"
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
                                  <Badge className="bg-gradient-to-r from-green-100 to-emerald-100 text-green-700 border-0 shadow-sm">
                                    <div className="flex items-center space-x-1">
                                      <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                                      <span className="font-medium">Assigned</span>
                                    </div>
                                  </Badge>
                                ) : (
                                  <Button
                                    onClick={() => handleAssignClick(row)}
                                    variant="outline"
                                    size="sm"
                                    className="bg-gradient-to-r from-amber-50 to-yellow-50 text-amber-700 border-amber-200 hover:from-amber-100 hover:to-yellow-100 rounded-xl font-medium"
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
                                href={row.is_assigned ? `/loading-timer?id=${row.id}` : `/loading-details?id=${row.id}`}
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
                  </>
                )}
              </div>
            ) : (
              <div className="space-y-4 p-4 bg-gradient-to-b from-gray-50/30 to-white min-h-screen">
                {filteredLoadingData.length === 0 ? (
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
                        {filteredLoadingData.length} Tasks
                      </Badge>
                    </div>
                    {filteredLoadingData.map((row, index) => (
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
                                  : "bg-gradient-to-b from-green-400 to-emerald-500"
                              }`}
                            ></div>
                            <div className="p-5 pl-6">
                              <div className="flex items-start justify-between mb-4">
                                <div className="flex items-center space-x-4">
                                  <div
                                    className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-lg ${
                                      row.status === "in-progress"
                                        ? "bg-gradient-to-br from-orange-400 to-amber-500"
                                        : "bg-gradient-to-br from-green-400 to-emerald-500"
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
                                      : "bg-gradient-to-r from-green-100 to-emerald-100 text-green-700 border-0 shadow-sm"
                                  }
                                >
                                  <div className="flex items-center space-x-1">
                                    <div
                                      className={`w-2 h-2 rounded-full ${
                                        row.status === "in-progress" ? "bg-orange-500" : "bg-green-500"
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
                                      : "bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700"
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
          {/* Desktop Layout */}
          <div className="hidden md:block overflow-hidden rounded-2xl border border-gray-200 shadow-lg">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-gradient-to-r from-blue-600 to-indigo-700 border-b border-blue-700 hover:bg-gradient-to-r hover:from-blue-600 hover:to-indigo-700">
                    {isWareHouseIncharge ? (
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
                    ? warehouseDOData.map((row, index) => (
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
                              <Badge className="bg-gradient-to-r from-green-100 to-emerald-100 text-green-700 border-0 shadow-sm">
                                <div className="flex items-center space-x-1">
                                  <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                                  <span className="font-medium">Assigned</span>
                                </div>
                              </Badge>
                            ) : (
                              <Button
                                onClick={() => handleAssignClick(row)}
                                variant="outline"
                                size="sm"
                                className="bg-gradient-to-r from-amber-50 to-yellow-50 text-amber-700 border-amber-200 hover:from-amber-100 hover:to-yellow-100 font-medium transition-all duration-200"
                              >
                                <User className="h-3 w-3 mr-1" />
                                Assign
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    : filteredLoadingData.map((row, index) => (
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
                                  : "bg-gradient-to-r from-green-100 to-emerald-100 text-green-700 border-0 shadow-sm"
                              }
                            >
                              <div className="flex items-center space-x-1">
                                <div
                                  className={`w-2 h-2 rounded-full ${
                                    row.status === "in-progress" ? "bg-orange-500" : "bg-green-500"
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
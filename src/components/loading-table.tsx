"use client"

import { TableHeader } from "@/components/ui/table"

import { useEffect, useState } from "react"
import { useUser } from "@/lib/user-context"
import { Table, TableBody, TableCell, TableHead, TableRow } from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Card, CardContent } from "@/components/ui/card"
import { Loader2, User, Calendar, Truck, Clock, Package } from "lucide-react"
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
  invoiceNo: string
  duration: string
  tonage: number
  status: "in-progress" | "completed"
}

// Supabase response types (what Supabase actually returns)
interface SupabaseProduct {
  unit_weight: number
}

interface SupabaseDoMasterProduct {
  quantity: number
  product: SupabaseProduct | SupabaseProduct[] // Can be either array or single object
}

interface SupabaseDoMaster {
  id: number
  vehicle_no: string
  do_master_products: SupabaseDoMasterProduct[]
}

interface SupabaseLoadingForm {
  id: number
  supervisor_id: number
  do_id: number
  invoice_number: string
  planned_start_time: string
  planned_end_time: string
  is_active: boolean
  do_master: SupabaseDoMaster | SupabaseDoMaster[] // Can be either array or single object
}

// Application types (what we use in the component)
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
}

interface LoadingForm {
  id: number
  supervisor_id: number
  do_id: number
  invoice_number: string
  planned_start_time: string
  planned_end_time: string
  is_active: boolean
  do_master: DoMaster
}

interface Supervisor {
  id: number
  name?: string
  email?: string
  role: string
}

export const fetchLoadingData = async (supervisorId: number): Promise<LoadingTaskEntry[]> => {
  // Step 1: Get loading forms for the supervisor
  const { data: loadingForms, error: loadingError } = await supabase
    .from("loading_tasks")
    .select(
      `
      id,
      supervisor_id,
      do_id,
      invoice_number,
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
        )
      )
    `,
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

  // Transform Supabase response to application types
  const transformedForms: LoadingForm[] = (loadingForms as SupabaseLoadingForm[])
    .filter((form) => {
      // Ensure we have valid form data
      if (!form || !form.do_master) {
        console.warn("Form missing do_master:", form)
        return false
      }

      // Handle both array and single object cases
      const doMaster = Array.isArray(form.do_master) ? form.do_master[0] : form.do_master
      if (!doMaster) {
        console.warn("No valid do_master found:", form.do_master)
        return false
      }

      return true
    })
    .map((form) => {
      // Extract do_master (handle both array and object cases)
      const doMaster = Array.isArray(form.do_master) ? form.do_master[0] : form.do_master

      // Transform do_master_products to extract product from arrays
      const transformedProducts: DoMasterProduct[] = (doMaster.do_master_products || [])
        .filter((product) => {
          const productData = Array.isArray(product.product) ? product.product[0] : product.product
          return productData && typeof productData.unit_weight === "number"
        })
        .map((product) => ({
          quantity: product.quantity || 0,
          product: Array.isArray(product.product) ? product.product[0] : product.product,
        }))

      return {
        id: form.id,
        supervisor_id: form.supervisor_id,
        do_id: form.do_id,
        invoice_number: form.invoice_number || "",
        planned_start_time: form.planned_start_time,
        planned_end_time: form.planned_end_time,
        is_active: form.is_active,
        do_master: {
          id: doMaster.id,
          vehicle_no: doMaster.vehicle_no || "N/A",
          do_master_products: transformedProducts,
        },
      }
    })

  console.log("Transformed forms:", transformedForms)

  const loadingData = transformedForms.map((form) => {
    const { do_master: doMaster, invoice_number, planned_start_time, planned_end_time, is_active } = form

    let tonage = 0
    if (doMaster?.do_master_products) {
      doMaster.do_master_products.forEach((productEntry) => {
        const weight = productEntry.product?.unit_weight ?? 0
        const quantity = productEntry.quantity ?? 0
        tonage += weight * quantity
      })
    }

    // Duration in minutes
    const start = dayjs(planned_start_time)
    const end = dayjs(planned_end_time)
    const durationMinutes = end.diff(start, "minute")

    return {
      id: form.id,
      vehicleNo: doMaster?.vehicle_no ?? "N/A",
      invoiceNo: invoice_number,
      duration: `${durationMinutes}m`,
      tonage: Math.round(tonage),
      status: is_active ? ("in-progress" as const) : ("completed" as const),
    }
  })

  console.log("Final loading data:", loadingData)
  return loadingData
}

export default function LoadingTable() {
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
      console.log("the data in load is ", data)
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
      const { data, error } = await supabase.from("do_master").select("*")

      if (error) {
        console.error("Error fetching DOs:", error.message)
      } else {
        setWarehouseDOData(data as DOEntry[])
      }

      setLoading(false)
    }

    fetchDOs()
  }, [isWareHouseIncharge, supabase])

  const handleAssignClick = async (doEntry: DOEntry) => {
    setSelectedDO(doEntry)
    setAssignModalOpen(true)

    const { data, error } = await supabase.from("users").select("*").eq("role", "Loading SV").eq("is_active", true)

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
        is_read: false, // optional, since default is false
      },
    ])

    if (notifError) {
      console.error("Notification creation failed:", notifError.message)
      // Optional: Show toast or fallback action
    }

    // Refresh the data and close modal
    setAssignModalOpen(false)
    setSelectedDO(null)

    const { data } = await supabase.from("do_master").select("*")
    setWarehouseDOData(data as DOEntry[])

    setAssigning(false)
  }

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
              <div className="space-y-3 p-3">
                {loading ? (
                  <div className="flex items-center justify-center p-6">
                    <div className="flex items-center space-x-2 text-gray-500">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span className="text-sm">Loading DOs...</span>
                    </div>
                  </div>
                ) : warehouseDOData.length === 0 ? (
                  <div className="text-center p-8 text-gray-500">
                    <Package className="h-12 w-12 mx-auto mb-3 text-gray-300" />
                    <p className="text-sm">No delivery orders found</p>
                  </div>
                ) : (
                  warehouseDOData.map((row) => (
                    <div
                      key={row.id}
                      className="bg-white border border-gray-200 rounded-lg p-3 shadow-sm w-full min-w-0"
                    >
                      <div className="flex justify-between items-start gap-2 mb-3">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <Package className="h-4 w-4 text-gray-500 flex-shrink-0" />
                          <span className="font-semibold text-base truncate">{row.do_number}</span>
                        </div>
                        <div className="flex-shrink-0">
                          {row.is_assigned ? (
                            <Badge className="bg-green-100 text-green-800 hover:bg-green-100 text-xs">
                              <div className="flex items-center space-x-1">
                                <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                                <span>Assigned</span>
                              </div>
                            </Badge>
                          ) : (
                            <Button
                              onClick={() => handleAssignClick(row)}
                              variant="outline"
                              size="sm"
                              className="text-blue-600 border-blue-200 hover:bg-blue-50 text-xs px-2 py-1"
                            >
                              <User className="h-3 w-3 mr-1" />
                              Assign
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="flex justify-between items-center gap-1">
                          <span className="text-gray-500 flex items-center gap-1 flex-shrink-0">
                            <Calendar className="h-3 w-3" />
                            Date:
                          </span>
                          <span className="font-medium text-right truncate text-xs">
                            {new Date(row.do_date).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            })}
                          </span>
                        </div>

                        <div className="flex justify-between items-center gap-1">
                          <span className="text-gray-500 flex items-center gap-1 flex-shrink-0">
                            <Truck className="h-3 w-3" />
                            Vehicle:
                          </span>
                          <Link
                            href={row.is_assigned ? `/loading-timer?id=${row.id}` : `/loading-details?id=${row.id}`}
                            className="text-blue-600 hover:underline font-medium text-right truncate text-xs"
                          >
                            {row.vehicle_no}
                          </Link>
                        </div>

                        <div className="col-span-2 flex justify-between items-center gap-2 pt-2 border-t border-gray-100">
                          <span className="text-gray-500 flex items-center gap-1 flex-shrink-0">
                            <User className="h-3 w-3" />
                            Client:
                          </span>
                          <Badge
                            variant="outline"
                            className="bg-blue-50 text-blue-700 border-blue-200 text-xs max-w-[60%] truncate"
                            title={row.client_name}
                          >
                            {row.client_name}
                          </Badge>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="space-y-3 p-3">
                {loadingData.length === 0 ? (
                  <div className="text-center p-8 text-gray-500">
                    <Package className="h-12 w-12 mx-auto mb-3 text-gray-300" />
                    <p className="text-sm">No loading tasks found</p>
                  </div>
                ) : (
                  loadingData.map((row, index) => (
                    <div
                      key={index}
                      className="bg-white border border-gray-200 rounded-lg p-3 shadow-sm w-full min-w-0"
                    >
                      <div className="flex justify-between items-start gap-2 mb-3">
                        <Link
                          href={
                            row.status === "in-progress"
                              ? `/loading-timer?id=${row.id}`
                              : `/loading-details?id=${row.id}`
                          }
                          className="text-blue-600 hover:underline font-semibold text-base flex items-center gap-2 min-w-0 flex-1"
                        >
                          <Truck className="h-4 w-4 flex-shrink-0" />
                          <span className="truncate">{row.vehicleNo}</span>
                        </Link>
                        <Badge
                          variant={row.status === "in-progress" ? "secondary" : "default"}
                          className={
                            row.status === "in-progress"
                              ? "bg-yellow-100 text-yellow-800 hover:bg-yellow-100 text-xs flex-shrink-0"
                              : "bg-green-100 text-green-800 hover:bg-green-100 text-xs flex-shrink-0"
                          }
                        >
                          <div className="flex items-center space-x-1">
                            <div
                              className={`w-2 h-2 rounded-full ${
                                row.status === "in-progress" ? "bg-yellow-500" : "bg-green-500"
                              }`}
                            ></div>
                            <span>{row.status === "in-progress" ? "In Progress" : "Completed"}</span>
                          </div>
                        </Badge>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="flex justify-between items-center gap-1">
                          <span className="text-gray-500 flex items-center gap-1 flex-shrink-0">
                            <Package className="h-3 w-3" />
                            Invoice:
                          </span>
                          <span className="font-medium text-right truncate">{row.invoiceNo}</span>
                        </div>

                        <div className="flex justify-between items-center gap-1">
                          <span className="text-gray-500 flex items-center gap-1 flex-shrink-0">
                            <Clock className="h-3 w-3" />
                            Duration:
                          </span>
                          <span className="font-medium text-right">{row.duration}</span>
                        </div>

                        <div className="col-span-2 flex justify-between items-center gap-2 pt-2 border-t border-gray-100">
                          <span className="text-gray-500 flex-shrink-0">Tonnage:</span>
                          <span className="font-medium">{row.tonage}</span>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Desktop Layout */}
          <div className="hidden md:block overflow-hidden rounded-lg border border-gray-200">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-gradient-to-r from-gray-50 to-gray-100 border-b border-gray-200">
                    {isWareHouseIncharge ? (
                      <>
                        <TableHead className="font-semibold text-gray-700 py-4 whitespace-nowrap">
                          <div className="flex items-center space-x-2">
                            <Package className="h-4 w-4" />
                            <span>DO Number</span>
                          </div>
                        </TableHead>
                        <TableHead className="font-semibold text-gray-700 whitespace-nowrap">
                          <div className="flex items-center space-x-2">
                            <Calendar className="h-4 w-4" />
                            <span>Date</span>
                          </div>
                        </TableHead>
                        <TableHead className="font-semibold text-gray-700 whitespace-nowrap">
                          <div className="flex items-center space-x-2">
                            <Truck className="h-4 w-4" />
                            <span>Vehicle No</span>
                          </div>
                        </TableHead>
                        <TableHead className="font-semibold text-gray-700 whitespace-nowrap">
                          <div className="flex items-center space-x-2">
                            <User className="h-4 w-4" />
                            <span>Client Name</span>
                          </div>
                        </TableHead>
                        <TableHead className="font-semibold text-gray-700 whitespace-nowrap">Status</TableHead>
                      </>
                    ) : (
                      <>
                        <TableHead className="font-semibold text-gray-700 py-4 whitespace-nowrap">
                          <div className="flex items-center space-x-2">
                            <Truck className="h-4 w-4" />
                            <span>Vehicle No</span>
                          </div>
                        </TableHead>
                        <TableHead className="font-semibold text-gray-700 whitespace-nowrap">
                          <div className="flex items-center space-x-2">
                            <Package className="h-4 w-4" />
                            <span>Invoice No</span>
                          </div>
                        </TableHead>
                        <TableHead className="font-semibold text-gray-700 whitespace-nowrap">
                          <div className="flex items-center space-x-2">
                            <Clock className="h-4 w-4" />
                            <span>Duration</span>
                          </div>
                        </TableHead>
                        <TableHead className="font-semibold text-gray-700 whitespace-nowrap">Tonnage</TableHead>
                        <TableHead className="font-semibold text-gray-700 whitespace-nowrap">Status</TableHead>
                      </>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isWareHouseIncharge
                    ? warehouseDOData.map((row, index) => (
                        <TableRow
                          key={row.id}
                          className={`hover:bg-gray-50 transition-colors ${index % 2 === 0 ? "bg-white" : "bg-gray-25"}`}
                        >
                          <TableCell className="font-medium py-4 whitespace-nowrap">{row.do_number}</TableCell>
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
                              className="text-blue-600 hover:text-blue-800 hover:underline font-medium transition-colors"
                            >
                              {row.vehicle_no}
                            </Link>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">
                              {row.client_name}
                            </Badge>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {row.is_assigned ? (
                              <Badge className="bg-green-100 text-green-800 hover:bg-green-100">
                                <div className="flex items-center space-x-1">
                                  <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                                  <span>Assigned</span>
                                </div>
                              </Badge>
                            ) : (
                              <Button
                                onClick={() => handleAssignClick(row)}
                                variant="outline"
                                size="sm"
                                className="text-blue-600 border-blue-200 hover:bg-blue-50 hover:text-blue-700 transition-colors"
                              >
                                <User className="h-3 w-3 mr-1" />
                                Assign
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    : loadingData.map((row, index) => (
                        <TableRow
                          key={index}
                          className={`hover:bg-gray-50 transition-colors ${index % 2 === 0 ? "bg-white" : "bg-gray-25"}`}
                        >
                          <TableCell className="py-4 whitespace-nowrap">
                            <Link
                              href={
                                row.status === "in-progress"
                                  ? `/loading-timer?id=${row.id}`
                                  : `/loading-details?id=${row.id}`
                              }
                              className="text-blue-600 hover:text-blue-800 hover:underline font-medium transition-colors"
                            >
                              {row.vehicleNo}
                            </Link>
                          </TableCell>
                          <TableCell className="font-medium whitespace-nowrap">{row.invoiceNo}</TableCell>
                          <TableCell className="text-gray-600 whitespace-nowrap">{row.duration}</TableCell>
                          <TableCell className="font-medium whitespace-nowrap">{row.tonage}</TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge
                              variant={row.status === "in-progress" ? "secondary" : "default"}
                              className={
                                row.status === "in-progress"
                                  ? "bg-yellow-100 text-yellow-800 hover:bg-yellow-100"
                                  : "bg-green-100 text-green-800 hover:bg-green-100"
                              }
                            >
                              <div className="flex items-center space-x-1">
                                <div
                                  className={`w-2 h-2 rounded-full ${
                                    row.status === "in-progress" ? "bg-yellow-500" : "bg-green-500"
                                  }`}
                                ></div>
                                <span>{row.status === "in-progress" ? "In Progress" : "Completed"}</span>
                              </div>
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                </TableBody>
              </Table>
              {isWareHouseIncharge && loading && (
                <div className="flex items-center justify-center p-6 bg-gray-50 border-t">
                  <div className="flex items-center space-x-2 text-gray-500">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span className="text-sm">Loading DOs from database...</span>
                  </div>
                </div>
              )}
              {isWareHouseIncharge && !loading && warehouseDOData.length === 0 && (
                <div className="text-center p-8 text-gray-500 border-t">
                  <Package className="h-12 w-12 mx-auto mb-3 text-gray-300" />
                  <p className="text-sm">No delivery orders found</p>
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Enhanced Responsive Modal */}
      <Dialog open={assignModalOpen} onOpenChange={setAssignModalOpen}>
        <DialogContent className="w-[95vw] max-w-md mx-auto p-0 gap-0 max-h-[90vh] flex flex-col">
          <DialogHeader className="p-4 pb-2 border-b border-gray-100">
            <DialogTitle className="flex items-center space-x-2 text-base md:text-lg">
              <User className="h-4 w-4 md:h-5 md:w-5 text-blue-600" />
              <span>Assign Delivery Order</span>
            </DialogTitle>
            <DialogDescription className="text-xs md:text-sm text-gray-600 mt-2">
              Select a loading supervisor to assign DO:{" "}
              <span className="font-semibold text-gray-900">{selectedDO?.do_number}</span>
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-hidden flex flex-col p-4">
            {selectedDO && (
              <Card className="mb-4 bg-blue-50 border-blue-200">
                <CardContent className="p-3 md:p-4">
                  <div className="grid grid-cols-1 gap-2 md:gap-3 text-xs md:text-sm">
                    <div className="flex justify-between items-center">
                      <span className="text-gray-600">Vehicle:</span>
                      <span className="font-medium">{selectedDO.vehicle_no}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-gray-600">Bay:</span>
                      <span className="font-medium">{selectedDO.bay_no || "N/A"}</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            <div className="flex-1 overflow-y-auto space-y-2 min-h-0">
              {loadingSupervisors.length > 0 ? (
                loadingSupervisors.map((supervisor) => (
                  <Card key={supervisor.id} className="hover:shadow-sm transition-shadow">
                    <CardContent className="p-3 md:p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center space-x-3 min-w-0 flex-1">
                          <div className="w-8 h-8 md:w-10 md:h-10 bg-gray-100 rounded-full flex items-center justify-center flex-shrink-0">
                            <User className="h-3 w-3 md:h-4 md:w-4 text-gray-600" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="font-medium text-gray-900 truncate text-sm md:text-base">
                              {supervisor.name || supervisor.email}
                            </p>
                            <p className="text-xs text-gray-500">Loading Supervisor</p>
                          </div>
                        </div>
                        <Button
                          onClick={() => assignToSupervisor(supervisor)}
                          disabled={assigning}
                          size="sm"
                          className="bg-blue-600 hover:bg-blue-700 flex-shrink-0 h-8 md:h-9 px-3 md:px-4 text-xs md:text-sm"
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
                  <User className="h-10 w-10 md:h-12 md:w-12 mx-auto mb-3 text-gray-300" />
                  <p className="text-gray-500 text-xs md:text-sm">No loading supervisors available</p>
                </div>
              )}
            </div>
          </div>

          {/* Mobile-friendly close area */}
          <div className="md:hidden p-4 border-t border-gray-100">
            <Button onClick={() => setAssignModalOpen(false)} variant="outline" className="w-full" size="sm">
              Cancel
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

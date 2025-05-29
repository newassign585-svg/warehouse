"use client"

import { useEffect, useState } from "react"
import { useUser } from "@/lib/user-context"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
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

  const loadingData = (loadingForms as LoadingForm[]).map((form) => {
    console.log("the form is ", form)
    const { do_master: doMaster, invoice_number, planned_start_time, planned_end_time, is_active } = form

    let tonage = 0
    doMaster?.do_master_products?.forEach((productEntry) => {
      const weight = productEntry.product?.unit_weight ?? 0
      const quantity = productEntry.quantity ?? 0
      tonage += weight * quantity
    })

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
      status: is_active ? "in-progress" : "completed",
    } as LoadingTaskEntry
  })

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

    const { data, error } = await supabase.from("users").select("*").eq("role", "Loading SV")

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
          <div className="overflow-hidden rounded-lg border border-gray-200">
            <Table>
              <TableHeader>
                <TableRow className="bg-gradient-to-r from-gray-50 to-gray-100 border-b border-gray-200">
                  {isWareHouseIncharge ? (
                    <>
                      <TableHead className="font-semibold text-gray-700 py-4">
                        <div className="flex items-center space-x-2">
                          <Package className="h-4 w-4" />
                          <span>DO Number</span>
                        </div>
                      </TableHead>
                      <TableHead className="font-semibold text-gray-700">
                        <div className="flex items-center space-x-2">
                          <Calendar className="h-4 w-4" />
                          <span>Date</span>
                        </div>
                      </TableHead>
                      <TableHead className="font-semibold text-gray-700">
                        <div className="flex items-center space-x-2">
                          <Truck className="h-4 w-4" />
                          <span>Vehicle No</span>
                        </div>
                      </TableHead>
                      <TableHead className="font-semibold text-gray-700">
                        <div className="flex items-center space-x-2">
                          <User className="h-4 w-4" />
                          <span>Client Name</span>
                        </div>
                      </TableHead>
                      <TableHead className="font-semibold text-gray-700">Status</TableHead>
                    </>
                  ) : (
                    <>
                      <TableHead className="font-semibold text-gray-700 py-4">
                        <div className="flex items-center space-x-2">
                          <Truck className="h-4 w-4" />
                          <span>Vehicle No</span>
                        </div>
                      </TableHead>
                      <TableHead className="font-semibold text-gray-700">
                        <div className="flex items-center space-x-2">
                          <Package className="h-4 w-4" />
                          <span>Invoice No</span>
                        </div>
                      </TableHead>
                      <TableHead className="font-semibold text-gray-700">
                        <div className="flex items-center space-x-2">
                          <Clock className="h-4 w-4" />
                          <span>Duration</span>
                        </div>
                      </TableHead>
                      <TableHead className="font-semibold text-gray-700">Tonnage</TableHead>
                      <TableHead className="font-semibold text-gray-700">Status</TableHead>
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
                        <TableCell className="font-medium py-4">{row.do_number}</TableCell>
                        <TableCell className="text-gray-600">
                          {new Date(row.do_date).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}
                        </TableCell>
                        <TableCell>
                          <Link
                            href={row.is_assigned ? `/loading-timer?id=${row.id}` : `/loading-details?id=${row.id}`}
                            className="text-blue-600 hover:text-blue-800 hover:underline font-medium transition-colors"
                          >
                            {row.vehicle_no}
                          </Link>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">
                            {row.client_name}
                          </Badge>
                        </TableCell>
                        <TableCell>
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
                        <TableCell className="py-4">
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
                        <TableCell className="font-medium">{row.invoiceNo}</TableCell>
                        <TableCell className="text-gray-600">{row.duration}</TableCell>
                        <TableCell className="font-medium">{row.tonage}</TableCell>
                        <TableCell>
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
        </CardContent>
      </Card>

      {/* Enhanced Modal */}
      <Dialog open={assignModalOpen} onOpenChange={setAssignModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader className="space-y-3">
            <DialogTitle className="flex items-center space-x-2 text-lg">
              <User className="h-5 w-5 text-blue-600" />
              <span>Assign Delivery Order</span>
            </DialogTitle>
            <DialogDescription className="text-sm text-gray-600">
              Select a loading supervisor to assign DO:{" "}
              <span className="font-semibold text-gray-900">{selectedDO?.do_number}</span>
            </DialogDescription>
          </DialogHeader>

          <div className="mt-4">
            {selectedDO && (
              <Card className="mb-4 bg-blue-50 border-blue-200">
                <CardContent className="p-4">
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <span className="text-gray-600">Vehicle:</span>
                      <p className="font-medium">{selectedDO.vehicle_no}</p>
                    </div>
                    <div>
                      <span className="text-gray-600">Bay:</span>
                      <p className="font-medium">{selectedDO.bay_no || "N/A"}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            <div className="space-y-2 max-h-60 overflow-y-auto">
              {loadingSupervisors.length > 0 ? (
                loadingSupervisors.map((supervisor) => (
                  <Card key={supervisor.id} className="hover:shadow-sm transition-shadow">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-3">
                          <div className="w-8 h-8 bg-gray-100 rounded-full flex items-center justify-center">
                            <User className="h-4 w-4 text-gray-600" />
                          </div>
                          <div>
                            <p className="font-medium text-gray-900">{supervisor.name || supervisor.email}</p>
                            <p className="text-xs text-gray-500">Loading Supervisor</p>
                          </div>
                        </div>
                        <Button
                          onClick={() => assignToSupervisor(supervisor)}
                          disabled={assigning}
                          size="sm"
                          className="bg-blue-600 hover:bg-blue-700"
                        >
                          {assigning ? (
                            <>
                              <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                              Assigning...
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
                <div className="text-center py-8">
                  <User className="h-12 w-12 mx-auto mb-3 text-gray-300" />
                  <p className="text-gray-500 text-sm">No loading supervisors available</p>
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

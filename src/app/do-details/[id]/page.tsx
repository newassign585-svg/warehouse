"use client"

import { useEffect, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { ArrowLeft, Printer, CheckCircle, Clock, AlertCircle, Loader2 } from "lucide-react"
import dayjs from "dayjs"
import Sidebar from "@/components/sidebar"

interface DODetails {
  id: number
  do_number: string
  do_date: string | null
  created_at: string | null
  vehicle_no: string | null
  client_name: string | null
  // invoice_number: string | null
  is_assigned: boolean
  loading_status: "pending" | "in-progress" | "completed"
  supervisor_name?: string
  bay_number?: string
  submit_time?: string
  remark?: string
}

interface ProductData {
  id: number
  name: string
  product_code: string
  unit_weight: number
  planned_quantity: number
  actual_quantity?: number
  total_planned_weight: number
  total_actual_weight?: number
}

interface LoadingTaskSubmissionProduct {
  product_id: number
  quantity: number
  product: {
    id: number
    name: string
    product_code: string
    unit_weight: number
  }
}

interface DoMasterProductData {
  product_id: number
  quantity: number
  product:
    | {
        id: number
        name: string
        product_code: string
        unit_weight: number
      }
    | Array<{
        id: number
        name: string
        product_code: string
        unit_weight: number
      }>
}

export default function DODetailsPage() {
  const params = useParams()
  const router = useRouter()
  const doId = params.id as string
  const [doDetails, setDoDetails] = useState<DODetails | null>(null)
  const [products, setProducts] = useState<ProductData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const supabase = createClientComponentClient()

  useEffect(() => {
    async function fetchDODetails() {
      if (!doId) return
      setLoading(true)
      try {
        // Fetch DO master details with loading tasks and submissions
        const { data: doData, error: doError } = await supabase
          .from("do_master")
          .select(`
            *,
            client (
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
              loading_task_submissions (
                id,
                submit_time,
                remark,
                loading_task_submission_products (
                  product_id,
                  quantity,
                  product:product_id (
                    id,
                    name,
                    product_code,
                    unit_weight
                  )
                )
              )
            ),
            do_master_products (
              product_id,
              quantity,
              product:product_id (
                id,
                name,
                product_code,
                unit_weight
              )
            )
          `)
          .eq("id", doId)
          .single()

        if (doError) throw doError

        if (!doData) {
          setError("DO not found")
          return
        }

        // Determine loading status and get relevant data
        let loading_status: "pending" | "in-progress" | "completed" = "pending"
        let supervisor_name = ""
        let bay_number = ""
        let submit_time = ""
        let remark = ""
        const actualProductData: { [key: number]: number } = {}

        if (doData.loading_tasks && doData.loading_tasks.length > 0) {
          const latestTask = doData.loading_tasks[doData.loading_tasks.length - 1]

          // Get supervisor info
          if (latestTask.users) {
            supervisor_name = Array.isArray(latestTask.users)
              ? latestTask.users[0]?.name || ""
              : latestTask.users.name || ""
          }

          bay_number = latestTask.bay_number || ""

          if (latestTask.is_active === true) {
            loading_status = "in-progress"
          } else if (latestTask.is_active === false) {
            loading_status = "completed"

            // Get submission data if completed
            if (latestTask.loading_task_submissions && latestTask.loading_task_submissions.length > 0) {
              const submission = latestTask.loading_task_submissions[0]
              submit_time = submission.submit_time
              remark = submission.remark || ""

              // Build actual product quantities map
              if (submission.loading_task_submission_products) {
                submission.loading_task_submission_products.forEach((item: LoadingTaskSubmissionProduct) => {
                  actualProductData[item.product_id] = item.quantity
                })
              }
            }
          }
        }

        // Process product data
        const processedProducts: ProductData[] = []
        if (doData.do_master_products && doData.do_master_products.length > 0) {
          doData.do_master_products.forEach((item: DoMasterProductData) => {
            const product = Array.isArray(item.product) ? item.product[0] : item.product
            const planned_quantity = item.quantity
            const actual_quantity = actualProductData[product.id] || undefined
            const unit_weight = product.unit_weight || 0

            processedProducts.push({
              id: product.id,
              name: product.name,
              product_code: product.product_code,
              unit_weight,
              planned_quantity,
              actual_quantity,
              total_planned_weight: planned_quantity * unit_weight,
              total_actual_weight: actual_quantity ? actual_quantity * unit_weight : undefined,
            })
          })
        }

        setDoDetails({
          id: doData.id,
          do_number: doData.do_number,
          do_date: doData.do_date,
          created_at: doData.created_at,
          vehicle_no: doData.vehicle_no,
          client_name: doData.client?.name || null,
          // invoice_number: doData.invoice_number,
          is_assigned: doData.is_assigned,
          loading_status,
          supervisor_name,
          bay_number,
          submit_time,
          remark,
        })
        setProducts(processedProducts)
      } catch (err) {
        console.error("Error fetching DO details:", err)
        setError(err instanceof Error ? err.message : "Failed to fetch DO details")
      } finally {
        setLoading(false)
      }
    }

    fetchDODetails()
  }, [doId, supabase])

  const handlePrint = () => {
    window.print()
  }

  const calculateTotals = () => {
    const plannedTotal = products.reduce((sum, product) => sum + product.total_planned_weight, 0)
    const actualTotal = products.reduce((sum, product) => sum + (product.total_actual_weight || 0), 0)
    const plannedQtyTotal = products.reduce((sum, product) => sum + product.planned_quantity, 0)
    const actualQtyTotal = products.reduce((sum, product) => sum + (product.actual_quantity || 0), 0)
    return { plannedTotal, actualTotal, plannedQtyTotal, actualQtyTotal }
  }

  if (loading) {
    return (
      <div className="flex h-screen bg-gray-50">
        <Sidebar />
        <div className="flex-1 flex items-center justify-center">
          <div className="flex items-center space-x-3">
            <Loader2 className="h-6 w-6 animate-spin text-blue-500" />
            <span className="text-gray-600 font-medium">Loading DO details...</span>
          </div>
        </div>
      </div>
    )
  }

  if (error || !doDetails) {
    return (
      <div className="flex h-screen bg-gray-50">
        <Sidebar />
        <div className="flex-1 flex items-center justify-center">
          <div className="bg-white p-6 rounded-lg shadow-sm border text-center max-w-md">
            <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
            <h2 className="text-lg font-semibold text-gray-900 mb-2">Error</h2>
            <p className="text-gray-600 mb-4">{error || "DO not found"}</p>
            <Button onClick={() => router.back()} variant="outline">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Go Back
            </Button>
          </div>
        </div>
      </div>
    )
  }

  const totals = calculateTotals()
  const isCompleted = doDetails.loading_status === "completed"

  return (
    <div className="flex min-h-screen bg-gray-50">
      {/* Sidebar - Hidden when printing */}
      <div className="print:hidden min-h-screen">
        <Sidebar />
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Print Controls - Hidden when printing */}
        <div className="print:hidden bg-white border-b border-gray-200 px-6 py-4 flex-shrink-0">
          <div className="flex items-center justify-between">
            <Button onClick={() => router.back()} variant="outline" size="sm" className="flex items-center gap-2">
              {/* <ArrowLeft className="h-4 w-4" />
              Back to Dashboard */}
            </Button>
            <div className="flex items-center gap-3">
              <Button onClick={handlePrint} className="flex items-center gap-2">
                <Printer className="h-4 w-4" />
                Print DO
              </Button>
            </div>
          </div>
        </div>

        {/* Scrollable Document Content */}
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-5xl mx-auto bg-white print:bg-white print:shadow-none print:max-w-none print:mx-0 my-6 print:my-0 shadow-lg print:shadow-none">
            <div className="p-8 print:p-6">
              {/* Header */}
              <div className="border-b-2 border-gray-800 pb-6 mb-8">
                <div className="flex justify-between items-start">
                  <div>
                    <h1 className="text-4xl font-bold text-gray-900 mb-2">DELIVERY ORDER</h1>
                    <p className="text-gray-600 text-lg">Loading & Transportation Document</p>
                  </div>
                  <div className="text-right">
                    <div className="text-3xl font-bold text-gray-900 mb-3">{doDetails.do_number}</div>
                    <div className="flex items-center gap-2 justify-end">
                      {doDetails.loading_status === "completed" && (
                        <Badge className="bg-green-100 text-green-800 border-green-300 px-3 py-1">
                          <CheckCircle className="h-4 w-4 mr-1" />
                          COMPLETED
                        </Badge>
                      )}
                      {doDetails.loading_status === "in-progress" && (
                        <Badge className="bg-blue-100 text-blue-800 border-blue-300 px-3 py-1">
                          <Clock className="h-4 w-4 mr-1" />
                          IN PROGRESS
                        </Badge>
                      )}
                      {doDetails.loading_status === "pending" && (
                        <Badge className="bg-amber-100 text-amber-800 border-amber-300 px-3 py-1">
                          <AlertCircle className="h-4 w-4 mr-1" />
                          PENDING
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* DO Information Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
                <div className="bg-gray-50 p-6 rounded-lg border">
                  <h3 className="text-xl font-semibold text-gray-900 mb-4 border-b border-gray-300 pb-2">
                    ORDER DETAILS
                  </h3>
                  <div className="space-y-4">
                    <div className="flex justify-between">
                      <span className="font-medium text-gray-700">DO Number:</span>
                      <span className="text-gray-900 font-semibold">{doDetails.do_number}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-medium text-gray-700">Created Date:</span>
                      <span className="text-gray-900">
                        {doDetails.created_at ? dayjs(doDetails.created_at).format("DD/MM/YYYY HH:mm") : "N/A"}
                      </span>
                    </div>
                    {doDetails.do_date && (
                      <div className="flex justify-between">
                        <span className="font-medium text-gray-700">DO Date:</span>
                        <span className="text-gray-900">{dayjs(doDetails.do_date).format("DD/MM/YYYY")}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="font-medium text-gray-700">Client:</span>
                      <span className="text-gray-900 font-semibold">{doDetails.client_name || "N/A"}</span>
                    </div>
                    {/* {doDetails.invoice_number && (
                      <div className="flex justify-between">
                        <span className="font-medium text-gray-700">Invoice No:</span>
                        <span className="text-gray-900">{doDetails.invoice_number}</span>
                      </div>
                    )} */}
                  </div>
                </div>

                <div className="bg-gray-50 p-6 rounded-lg border">
                  <h3 className="text-xl font-semibold text-gray-900 mb-4 border-b border-gray-300 pb-2">
                    TRANSPORT DETAILS
                  </h3>
                  <div className="space-y-4">
                    <div className="flex justify-between">
                      <span className="font-medium text-gray-700">Vehicle No:</span>
                      <span className="text-gray-900 font-semibold">{doDetails.vehicle_no || "N/A"}</span>
                    </div>
                    {doDetails.supervisor_name && (
                      <div className="flex justify-between">
                        <span className="font-medium text-gray-700">Supervisor:</span>
                        <span className="text-gray-900">{doDetails.supervisor_name}</span>
                      </div>
                    )}
                    {doDetails.bay_number && (
                      <div className="flex justify-between">
                        <span className="font-medium text-gray-700">Bay Number:</span>
                        <span className="text-gray-900">{doDetails.bay_number}</span>
                      </div>
                    )}
                    {isCompleted && doDetails.submit_time && (
                      <div className="flex justify-between">
                        <span className="font-medium text-gray-700">Completed:</span>
                        <span className="text-gray-900">{dayjs(doDetails.submit_time).format("DD/MM/YYYY HH:mm")}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Products Table */}
              <div className="mb-8">
                <h3 className="text-xl font-semibold text-gray-900 mb-6 border-b border-gray-300 pb-2">
                  PRODUCT DETAILS {isCompleted && "(ACTUAL LOADED QUANTITIES)"}
                </h3>
                <div className="border border-gray-300 rounded-lg overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr className="bg-gray-100">
                          <th className="border-r border-gray-300 px-4 py-4 text-left font-semibold text-gray-900">
                            S.No
                          </th>
                          <th className="border-r border-gray-300 px-4 py-4 text-left font-semibold text-gray-900">
                            Product Name
                          </th>
                          <th className="border-r border-gray-300 px-4 py-4 text-left font-semibold text-gray-900">
                            Product Code
                          </th>
                          <th className="border-r border-gray-300 px-4 py-4 text-center font-semibold text-gray-900">
                            Unit Weight (kg)
                          </th>
                          <th className="border-r border-gray-300 px-4 py-4 text-center font-semibold text-gray-900">
                            {isCompleted ? "Loaded Qty" : "Quantity"}
                          </th>
                          {isCompleted && (
                            <th className="border-r border-gray-300 px-4 py-4 text-center font-semibold text-gray-900">
                              Planned Qty
                            </th>
                          )}
                          <th className="px-4 py-4 text-center font-semibold text-gray-900">Total Weight (kg)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {products.map((product, index) => (
                          <tr key={product.id} className="border-t border-gray-300 hover:bg-gray-50">
                            <td className="border-r border-gray-300 px-4 py-4 text-center font-medium">{index + 1}</td>
                            <td className="border-r border-gray-300 px-4 py-4 font-medium text-gray-900">
                              {product.name}
                            </td>
                            <td className="border-r border-gray-300 px-4 py-4 text-gray-700">{product.product_code}</td>
                            <td className="border-r border-gray-300 px-4 py-4 text-center">{product.unit_weight}</td>
                            <td className="border-r border-gray-300 px-4 py-4 text-center font-semibold">
                              {isCompleted ? product.actual_quantity || 0 : product.planned_quantity}
                            </td>
                            {isCompleted && (
                              <td className="border-r border-gray-300 px-4 py-4 text-center text-gray-600">
                                {product.planned_quantity}
                              </td>
                            )}
                            <td className="px-4 py-4 text-center font-semibold">
                              {isCompleted
                                ? (product.total_actual_weight || 0).toFixed(2)
                                : product.total_planned_weight.toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Summary and Remarks */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
                <div>
                  <h3 className="text-xl font-semibold text-gray-900 mb-4 border-b border-gray-300 pb-2">SUMMARY</h3>
                  <div className="bg-blue-50 p-6 border border-blue-200 rounded-lg">
                    <div className="space-y-3">
                      <div className="flex justify-between items-center">
                        <span className="font-medium text-gray-700">Total Items:</span>
                        <span className="font-bold text-gray-900 text-lg">
                          {isCompleted ? totals.actualQtyTotal : totals.plannedQtyTotal}
                        </span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="font-medium text-gray-700">Total Weight:</span>
                        <span className="font-bold text-gray-900 text-lg">
                          {isCompleted ? totals.actualTotal.toFixed(2) : totals.plannedTotal.toFixed(2)} kg
                        </span>
                      </div>
                      {isCompleted && (
                        <>
                          <div className="border-t border-blue-300 pt-3 mt-3">
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-600">Planned Weight:</span>
                              <span className="text-gray-600">{totals.plannedTotal.toFixed(2)} kg</span>
                            </div>
                            <div className="flex justify-between text-sm">
                              <span className="text-gray-600">Variance:</span>
                              <span
                                className={`font-semibold ${
                                  totals.actualTotal > totals.plannedTotal
                                    ? "text-green-600"
                                    : totals.actualTotal < totals.plannedTotal
                                      ? "text-red-600"
                                      : "text-gray-600"
                                }`}
                              >
                                {totals.actualTotal > totals.plannedTotal ? "+" : ""}
                                {(totals.actualTotal - totals.plannedTotal).toFixed(2)} kg
                              </span>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {doDetails.remark && (
                  <div>
                    <h3 className="text-xl font-semibold text-gray-900 mb-4 border-b border-gray-300 pb-2">REMARKS</h3>
                    <div className="bg-yellow-50 p-6 border border-yellow-200 rounded-lg">
                      <p className="text-gray-900">{doDetails.remark}</p>
                    </div>
                  </div>
                )}
              </div>

              {/* Signatures Section */}
              <div className="border-t-2 border-gray-800 pt-8">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                  <div className="text-center">
                    <div className="border-t border-gray-400 pt-3 mt-16">
                      <p className="font-semibold text-gray-900">Prepared By</p>
                      <p className="text-sm text-gray-600">Warehouse Staff</p>
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="border-t border-gray-400 pt-3 mt-16">
                      <p className="font-semibold text-gray-900">Checked By</p>
                      <p className="text-sm text-gray-600">Supervisor</p>
                    </div>
                  </div>
                  <div className="text-center">
                    <div className="border-t border-gray-400 pt-3 mt-16">
                      <p className="font-semibold text-gray-900">Received By</p>
                      <p className="text-sm text-gray-600">Driver/Client</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="mt-8 text-center text-sm text-gray-500 border-t border-gray-300 pt-4">
                <p>This is a computer generated document. Generated on {dayjs().format("DD/MM/YYYY HH:mm")}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

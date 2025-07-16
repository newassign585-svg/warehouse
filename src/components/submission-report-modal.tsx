"use client"

import * as React from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Package, CheckCircle } from "lucide-react"

// Re-using interfaces from loading-timer-content.tsx
interface TaskData {
  id: number
  loading_date: string
  planned_start_time: string
  planned_end_time: string
  do_master: {
    id: number
    do_number: string
    vehicle_no: string | null
  }
}

interface Product {
  id: string
  product_id: number
  originalQuantity: number
  currentInput: number
  cumulativeLoaded: number
  selectedShift: string | null
  selectedDate: string | null
  product: {
    name: string
    unit_weight: number
    unit: string // Ensure this is included
  }
}

interface AssignedLoader {
  id: number
  loader_id: number
  assigned_at: string
  status: string
  loader: {
    id: number
    name: string
    is_active: boolean
    status?: string
  }
}

interface Shift {
  id: number
  name: string
  start_time: string
  end_time: string
}

interface Snapshot {
  id: number
  snapshot_time: string
  shift_id: number
  shift?: Shift
  products: {
    product_id: number
    quantity: number
    snapshot_date: string
    product: {
      name: string
      unit_weight: number
      unit: string // Ensure this is included
    }
  }[]
}

interface FinalProductSummary {
  sno: number
  productName: string
  originalQuantity: number
  originalWeight: string
  totalQuantityLoaded: number
  totalWeightLoaded: string
  varianceQuantity: number
  varianceWeight: string
  status: string
  unit: string // Add unit to FinalProductSummary
}

interface SubmissionReportModalProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void
  taskData: TaskData | null
  products: Product[]
  assignedLoaders: AssignedLoader[]
  totalTonnage: number
  remark: string
  snapshots: Snapshot[] // This prop is crucial for the new section
  isSubmitting: boolean
}

export default function SubmissionReportModal({
  isOpen,
  onClose,
  onConfirm,
  taskData,
  products,
  snapshots, // Destructure snapshots here
  isSubmitting,
}: SubmissionReportModalProps) {
  const [finalProductSummary, setFinalProductSummary] = React.useState<FinalProductSummary[]>([])

  React.useEffect(() => {
    if (products.length > 0) {
      const summary = products.map((product, index) => {
        const totalLoaded = product.cumulativeLoaded + product.currentInput
        const totalWeight = totalLoaded * product.product.unit_weight
        const originalWeight = product.originalQuantity * product.product.unit_weight
        const varianceQuantity = totalLoaded - product.originalQuantity
        const varianceWeight = totalWeight - originalWeight
        let status = "Loading"
        if (totalLoaded === product.originalQuantity) {
          status = "Complete"
        } else if (totalLoaded > product.originalQuantity) {
          status = "Over"
        } else {
          status = "Under"
        }
        return {
          sno: index + 1,
          productName: product.product.name,
          originalQuantity: product.originalQuantity,
          originalWeight: originalWeight.toFixed(2),
          totalQuantityLoaded: totalLoaded,
          totalWeightLoaded: totalWeight.toFixed(2),
          varianceQuantity: varianceQuantity,
          varianceWeight: varianceWeight.toFixed(2),
          status: status,
          unit: product.product.unit, // Pass the unit
        }
      })
      setFinalProductSummary(summary)
    }
  }, [products])

  const overallStatus = React.useMemo(() => {
    if (finalProductSummary.length === 0) return null

    let hasUnder = false
    let hasOver = false
    let allComplete = true

    for (const product of finalProductSummary) {
      if (product.status === "Under") {
        hasUnder = true
        allComplete = false
      } else if (product.status === "Over") {
        hasOver = true
        allComplete = false
      } else if (product.status !== "Complete") {
        allComplete = false
      }
    }

    if (hasUnder && hasOver) return "Mixed Status"
    if (hasUnder) return "Underloaded"
    if (hasOver) return "Overloaded"
    if (allComplete) return "Complete"
    return null
  }, [finalProductSummary])

  const statusMessage = React.useMemo(() => {
    switch (overallStatus) {
      case "Complete":
        return { text: "All products loaded successfully!", color: "text-green-400" }
      case "Underloaded":
        return { text: "Attention: Some products are underloaded.", color: "text-red-400" }
      case "Overloaded":
        return { text: "Attention: Some products are overloaded.", color: "text-orange-400" }
      case "Mixed Status":
        return { text: "Attention: Mixed loading status (under/overloaded).", color: "text-yellow-400" }
      default:
        return null
    }
  }, [overallStatus])

  if (!taskData) return null

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="w-[95vw] max-w-3xl max-h-[90vh] flex flex-col p-0 rounded-2xl overflow-hidden">
        <DialogHeader className="bg-gradient-to-r from-blue-600 to-indigo-700 text-white p-6">
          <DialogTitle className="text-2xl font-bold flex items-center gap-3">
            <CheckCircle className="h-7 w-7" />
            Confirm Task Submission
          </DialogTitle>
          <p className="text-blue-100 text-sm">Review the loading task details before final submission.</p>
          {statusMessage && <p className={`text-sm font-semibold mt-2 ${statusMessage.color}`}>{statusMessage.text}</p>}
        </DialogHeader>
        <div className="flex-1 p-6 overflow-y-auto">
          <div className="space-y-6">
            {/* Final Loaded Products Table (kept as requested) */}
            <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-200">
              <h3 className="text-lg font-semibold text-gray-800 mb-3 flex items-center gap-2">
                <Package className="h-5 w-5 text-teal-600" />
                Final Product Quantities
              </h3>
              {finalProductSummary.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left text-gray-500">
                    <thead className="text-xs text-gray-700 uppercase bg-gray-50">
                      <tr>
                        <th scope="col" className="px-4 py-3">
                          No
                        </th>
                        <th scope="col" className="px-4 py-3">
                          Product
                        </th>
                        <th scope="col" className="px-4 py-3 text-center">
                          <div className="flex flex-col items-center">
                            <span>Loaded</span>
                            <div className="w-full border-b border-gray-300 my-1" />
                            <span>Required</span>
                            <span className="text-[0.65rem] text-gray-400 mt-1">
                              ({finalProductSummary[0]?.unit || "units"})
                            </span>
                          </div>
                        </th>
                        <th scope="col" className="px-4 py-3 text-center">
                          Variance
                        </th>
                        <th scope="col" className="px-4 py-3 text-center">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {finalProductSummary.map((product, index) => (
                        <tr key={index} className="bg-white border-b hover:bg-gray-50">
                          <td className="px-4 py-3 font-medium text-gray-900 whitespace-nowrap">{product.sno}</td>
                          <td className="px-4 py-3">{product.productName}</td>
                          <td className="px-4 py-3 text-center">
                            <div className="flex flex-col items-center">
                              <span
                                className={
                                  product.totalQuantityLoaded === product.originalQuantity
                                    ? "text-green-700 font-bold"
                                    : product.totalQuantityLoaded < product.originalQuantity
                                      ? "text-red-700 font-bold"
                                      : "text-gray-700 font-bold"
                                }
                              >
                                {product.totalQuantityLoaded}
                              </span>
                              <div className="w-full border-b border-gray-200 my-1" />
                              <span>{product.originalQuantity}</span>
                            </div>
                          </td>
                          <td
                            className={`px-4 py-3 text-center font-medium ${
                              product.varianceQuantity === 0
                                ? "text-gray-700"
                                : product.varianceQuantity > 0
                                  ? "text-orange-700"
                                  : "text-red-700"
                            }`}
                          >
                            {product.varianceQuantity} {product.unit}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span
                              className={`px-2 py-1 rounded-full text-xs font-medium ${
                                product.status === "Complete"
                                  ? "bg-green-100 text-green-800"
                                  : product.status === "Over"
                                    ? "bg-orange-100 text-orange-800"
                                    : "bg-red-100 text-red-800"
                              }`}
                            >
                              {product.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-gray-500 italic">No products loaded yet.</p>
              )}
            </div>
            {/* Snapshot History Table - Uncomment if needed */}
            {/* <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-200">
              <h3 className="text-lg font-semibold text-gray-800 mb-3 flex items-center gap-2">
                <History className="h-5 w-5 text-indigo-600" />
                Product Snapshot History
              </h3>
              {snapshots.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left text-gray-500">
                    <thead className="text-xs text-gray-700 uppercase bg-gray-50">
                      <tr>
                        <th scope="col" className="px-4 py-3">
                          Product
                        </th>
                        <th scope="col" className="px-4 py-3 text-center">
                          Quantity
                        </th>
                        <th scope="col" className="px-4 py-3 text-center">
                          Weight (kg)
                        </th>
                        <th scope="col" className="px-4 py-3 text-center">
                          Shift
                        </th>
                        <th scope="col" className="px-4 py-3 text-center">
                          Date & Time
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {snapshots.map((snapshot) =>
                        snapshot.products.map((productSnapshot, productIndex) => (
                          <tr
                            key={`${snapshot.id}-${productSnapshot.product_id}-${productIndex}`}
                            className="bg-white border-b hover:bg-gray-50"
                          >
                            <td className="px-4 py-3 font-medium text-gray-900 whitespace-nowrap">
                              {productSnapshot.product.name}
                            </td>
                            <td className="px-4 py-3 text-center">{productSnapshot.quantity} units</td>
                            <td className="px-4 py-3 text-center">
                              {(productSnapshot.quantity * productSnapshot.product.unit_weight).toFixed(2)} kg
                            </td>
                            <td className="px-4 py-3 text-center">{snapshot.shift?.name || "N/A"}</td>
                            <td className="px-4 py-3 text-center">
                              {new Date(snapshot.snapshot_time).toLocaleDateString()}
                              <br />
                              {new Date(snapshot.snapshot_time).toLocaleTimeString()}
                            </td>
                          </tr>
                        )),
                      )}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-gray-500 italic">No snapshots recorded yet.</p>
              )}
            </div> */}
          </div>
        </div>
        <DialogFooter className="bg-gray-50 p-4 flex flex-col sm:flex-row sm:justify-end gap-3 border-t border-gray-200">
          <Button variant="outline" onClick={onClose} className="w-full sm:w-auto bg-transparent">
            Cancel
          </Button>
          <Button
            onClick={onConfirm}
            disabled={isSubmitting}
            className="w-full sm:w-auto bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 text-white"
          >
            {isSubmitting ? "Submitting..." : "Confirm & Submit Task"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

"use client"

import * as React from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
// Removed ScrollArea import as we're replacing it
import { Package, CheckCircle, History } from "lucide-react"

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
        }
      })
      setFinalProductSummary(summary)
    }
  }, [products])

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
        </DialogHeader>
        {/* Replaced ScrollArea with a custom div for scrolling */}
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
                          S.No.
                        </th>
                        <th scope="col" className="px-4 py-3">
                          Product
                        </th>
                        <th scope="col" className="px-4 py-3 text-center">
                          Required
                        </th>
                        <th scope="col" className="px-4 py-3 text-center">
                          Loaded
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
                            {product.originalQuantity} units
                            <br />({product.originalWeight} kg)
                          </td>
                          <td className="px-4 py-3 text-center">
                            {product.totalQuantityLoaded} units
                            <br />({product.totalWeightLoaded} kg)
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
                            {product.varianceQuantity} units
                            <br />({product.varianceWeight} kg)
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

            {/* Snapshot History Table */}
            <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-200">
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
            </div>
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

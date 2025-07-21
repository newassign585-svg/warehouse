"use client"

import * as React from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Package, CheckCircle, AlertTriangle, Info } from "lucide-react"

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
  originalWeight: number // Changed to number
  totalQuantityLoaded: number
  totalWeightLoaded: number // Changed to number
  varianceQuantity: number
  varianceWeight: number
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
  isSubmitting,
}: SubmissionReportModalProps) {
  const [finalProductSummary, setFinalProductSummary] = React.useState<FinalProductSummary[]>([])

  // Helper function to render numerator/denominator with color and horizontal line
  const renderRatio = (numerator: number | null, denominator: number, unit: string) => {
    if (numerator === null) {
      return (
        <div className="flex flex-col items-center text-gray-500">
          <span>Pending</span>
          <div className="w-full border-b border-gray-300 my-1" />
          <span className="text-xs">
            {denominator} {unit}
          </span>
        </div>
      )
    }

    const isMatch = numerator === denominator
    const isExcess = numerator > denominator
    const isShortage = numerator < denominator

    let textColor = "text-gray-800"
    if (isMatch) textColor = "text-green-800"
    else if (isExcess) textColor = "text-orange-800"
    else if (isShortage) textColor = "text-red-800"

    return (
      <div className={`flex flex-col items-center ${textColor}`}>
        <span className="font-medium">{numerator}</span>
        <div className="w-full border-b border-gray-300 my-1" /> {/* Horizontal line */}
        <span className="text-xs text-gray-500">
          {denominator} {unit}
        </span>
      </div>
    )
  }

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
          originalWeight: originalWeight,
          totalQuantityLoaded: totalLoaded,
          totalWeightLoaded: totalWeight,
          varianceQuantity: varianceQuantity,
          varianceWeight: varianceWeight,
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
        return {
          text: "All products loaded successfully!",
          bgColor: "bg-green-100",
          textColor: "text-green-800",
          borderColor: "border-green-200",
          icon: CheckCircle,
        }
      case "Underloaded":
        return {
          text: "Attention: Some products are underloaded.",
          bgColor: "bg-red-100",
          textColor: "text-red-800",
          borderColor: "border-red-200",
          icon: AlertTriangle,
        }
      case "Overloaded":
        return {
          text: "Attention: Some products are overloaded.",
          bgColor: "bg-orange-100",
          textColor: "text-orange-800",
          borderColor: "border-orange-200",
          icon: AlertTriangle,
        }
      case "Mixed Status":
        return {
          text: "Attention: Mixed loading status (under/overloaded).",
          bgColor: "bg-yellow-100",
          textColor: "text-yellow-800",
          borderColor: "border-yellow-200",
          icon: Info,
        }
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
        </DialogHeader>

        {/* Status Message - Moved outside header with better styling */}
        {statusMessage && (
          <div className={`mx-6 mt-4 p-4 rounded-xl border ${statusMessage.bgColor} ${statusMessage.borderColor}`}>
            <div className="flex items-center gap-3">
              <statusMessage.icon className={`h-5 w-5 ${statusMessage.textColor}`} />
              <p className={`text-sm font-semibold ${statusMessage.textColor}`}>{statusMessage.text}</p>
            </div>
          </div>
        )}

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
                          Product
                        </th>
                        <th scope="col" className="px-4 py-3 text-center">
                          <div className="flex flex-col">
                            <span>Quantity</span>
                            <span className="text-xs text-gray-600 font-normal">(Loaded/Required)</span>
                          </div>
                        </th>
                        <th scope="col" className="px-4 py-3 text-center">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {finalProductSummary.map((product, index) => (
                        <tr key={index} className="bg-white border-b hover:bg-gray-50">
                          <td className="px-4 py-3">{product.productName}</td>
                          <td className="px-4 py-3 text-center">
                            {renderRatio(product.totalQuantityLoaded, product.originalQuantity, product.unit)}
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

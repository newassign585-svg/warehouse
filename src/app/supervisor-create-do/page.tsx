"use client"

import type React from "react"
import { useState, useEffect, Suspense } from "react"
import { ArrowLeft, Plus, Trash2, Package, Check, X, AlertTriangle } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { toast } from "sonner"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import Sidebar from "@/components/sidebar"
import { useUser } from "@/lib/user-context"
import { dateUtils } from "@/lib/utils"

interface Product {
  id: number
  productCode: string
  productName: string
  quantity: string
  unit: string
  unit_weight: number
  total_weight: number
}

interface FormData {
  doNumber: string
  doDate: string
  doTime: string
  vehicleNo: string
}

interface ProductOption {
  value: string
  label: string
  unit: string
  unit_weight: number
}

interface ProductData {
  id: number
  product_code: string
}

function SupervisorCreateDOContent() {
  const supabase = createClientComponentClient()
  const router = useRouter()
  const { user } = useUser()

  const currentDate = dateUtils.getCurrentLocalDate()
  const currentTime = dateUtils.getCurrentLocalTime()

  const [formData, setFormData] = useState<FormData>({
    doNumber: "",
    doDate: currentDate,
    doTime: currentTime,
    vehicleNo: "",
  })

  const [products, setProducts] = useState<Product[]>([
    {
      id: 1,
      productCode: "",
      productName: "",
      quantity: "",
      unit: "",
      unit_weight: 0,
      total_weight: 0,
    },
  ])

  const [productCodes, setProductCodes] = useState<ProductOption[]>([])
  const [dbUserId, setDbUserId] = useState<number | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [showConfirmation, setShowConfirmation] = useState(false)
  const [showCancelConfirmation, setShowCancelConfirmation] = useState(false)
  const [vehicleError, setVehicleError] = useState("")

  // Fetch dbUser id
  useEffect(() => {
    const fetchDbUser = async () => {
      if (!user) return
      const { data, error } = await supabase.from("users").select("id").eq("auth_id", user.id).single()
      if (error) {
        console.error("Error fetching DB user:", error)
      } else {
        setDbUserId(data?.id ?? null)
      }
    }
    fetchDbUser()
  }, [user, supabase])

  // Fetch products on mount
  useEffect(() => {
    const fetchProducts = async () => {
      try {
        const { data: productData, error: productError } = await supabase
          .from("product")
          .select("product_code, name, unit, unit_weight")
          .order("name")

        if (productError) throw productError

        const formatted = (productData || []).map(
          (product: { product_code: string; name: string; unit: string; unit_weight: number }) => ({
            value: product.product_code,
            label: `${product.product_code} - ${product.name}`,
            unit: product.unit || "",
            unit_weight: product.unit_weight || 0,
          }),
        )
        setProductCodes(formatted)
      } catch (error) {
        console.error("Error fetching products:", error)
        toast.error("Failed to load products")
      }
    }
    fetchProducts()
  }, [supabase])

  // Vehicle number validation
  const validateVehicleNumber = (value: string) => {
    if (!value) { setVehicleError(""); return true }
    const cleanValue = value.replace(/\s+/g, "").toUpperCase()
    const validStateCodes = [
      "AP","AR","AS","BR","CH","CG","DD","DL","DN","GA","GJ","HP","HR",
      "JH","JK","KA","KL","LD","MH","ML","MN","MP","MZ","NL","OD","PB",
      "PY","RJ","SK","TN","TR","TS","UK","UP","WB","AN"
    ]
    const stateCode = cleanValue.slice(0, 2)
    if (!validStateCodes.includes(stateCode)) {
      setVehicleError("Invalid state code (e.g., MH, DL, KA)"); return false
    }
    const pattern = /^([A-Z]{2})(\d{2})([A-Z]{1,2})(\d{4})$/
    if (!cleanValue.match(pattern)) {
      setVehicleError("Use format like MH12AB1234 or MH12A1234"); return false
    }
    setVehicleError(""); return true
  }

  const handleInputChange = (field: keyof FormData, value: string) => {
    if (field === "vehicleNo") {
      let cleaned = value.toUpperCase().replace(/[^A-Z0-9]/g, "")
      if (cleaned.length > 10) cleaned = cleaned.slice(0, 10)
      let formatted = ""
      if (cleaned.length > 0) {
        const state = cleaned.slice(0, 2)
        formatted += state
        if (cleaned.length > 2) {
          const rto = cleaned.slice(2, 4)
          formatted += " " + rto
          if (cleaned.length > 4) {
            const remaining = cleaned.slice(4)
            if (remaining.length >= 6) {
              const potentialSeries = remaining.slice(0, 2)
              if (/^[A-Z]{2}$/.test(potentialSeries)) {
                formatted += " " + potentialSeries
                const numbers = remaining.slice(2)
                if (numbers) formatted += " " + numbers
              } else {
                formatted += " " + remaining.slice(0, 1)
                const numbers = remaining.slice(1)
                if (numbers) formatted += " " + numbers
              }
            } else {
              formatted += " " + remaining.slice(0, 1)
              const numbers = remaining.slice(1)
              if (numbers) formatted += " " + numbers
            }
          }
        }
      }
      const trimmed = formatted.trim()
      validateVehicleNumber(trimmed)
      setFormData(prev => ({ ...prev, [field]: trimmed }))
    } else {
      setFormData(prev => ({ ...prev, [field]: value }))
    }
  }

  const addProductRow = () => {
    const newId = Math.max(...products.map(p => p.id)) + 1
    setProducts([...products, { id: newId, productCode: "", productName: "", quantity: "", unit: "", unit_weight: 0, total_weight: 0 }])
    setTimeout(() => {
      const el = document.querySelector(`tr[data-product-id="${newId}"]`)
      el?.scrollIntoView({ behavior: "smooth", block: "center" })
    }, 100)
  }

  const removeProduct = (id: number) => {
    if (products.length > 1) setProducts(products.filter(p => p.id !== id))
  }

  const updateProduct = (id: number, field: keyof Product, value: string) => {
    if (field === "productCode") {
      const selectedProduct = productCodes.find(p => p.value === value)
      const productName = selectedProduct ? selectedProduct.label.split(" - ")[1] || "" : ""
      const unit = selectedProduct ? selectedProduct.unit : ""
      const unit_weight = selectedProduct ? selectedProduct.unit_weight : 0
      setProducts(products.map(p => {
        if (p.id === id) {
          const quantity = Number(p.quantity) || 0
          return { ...p, [field]: value, productName, unit, unit_weight, total_weight: quantity * unit_weight }
        }
        return p
      }))
    } else if (field === "quantity") {
      setProducts(products.map(p => {
        if (p.id === id) {
          const quantity = Number(value) || 0
          return { ...p, [field]: value, total_weight: quantity * p.unit_weight }
        }
        return p
      }))
    } else {
      setProducts(products.map(p => p.id === id ? { ...p, [field]: value } : p))
    }
  }

  const handleFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (vehicleError) { toast.error("Please fix vehicle number error"); return }
    const validProducts = products.filter(p => p.productCode && p.quantity)
    if (validProducts.length === 0) { toast.error("Please add at least one product with quantity"); return }
    setShowConfirmation(true)
  }

  const handleConfirmSubmit = async () => {
    setIsSubmitting(true)
    setShowConfirmation(false)

    try {
      const validProducts = products.filter(p => p.productCode && p.quantity)
      const combinedDateTime = dateUtils.formatForDatabase(formData.doDate, formData.doTime)

      // Step 1: Insert DO (no client_id, no transporter_id)
      const { data: doMasterData, error: doMasterError } = await supabase
        .from("do_master")
        .insert([{
          do_number: formData.doNumber,
          do_date: combinedDateTime,
          vehicle_no: formData.vehicleNo,
        }])
        .select()

      if (doMasterError) throw doMasterError
      const doMasterId = doMasterData?.[0]?.id

      // Step 2: Get product IDs
      const codes = validProducts.map(p => p.productCode)
      const { data: productData, error: productError } = await supabase
        .from("product")
        .select("id, product_code")
        .in("product_code", codes)

      if (productError) throw productError

      const productCodeToIdMap: Record<string, number> = {}
      productData?.forEach((product: ProductData) => {
        productCodeToIdMap[product.product_code] = product.id
      })

      // Step 3: Insert DO products
      const doMasterProductsData = validProducts.map(p => ({
        do_master_id: doMasterId,
        product_id: productCodeToIdMap[p.productCode],
        quantity: Number(p.quantity),
      }))
      const { error: joinInsertError } = await supabase.from("do_master_products").insert(doMasterProductsData)
      if (joinInsertError) throw joinInsertError

      // Step 4: Redirect to loading-form — it will create the loading_tasks row
      // (with supervisor_id = current user) when the supervisor clicks "Start"
      toast.success("Loading Ticket Created!", {
        description: `DO ${formData.doNumber} created. Now select a bay & team to start loading.`,
      })

      setTimeout(() => {
        router.push(`/loading-form?do_id=${doMasterId}`)
      }, 1200)
    } catch (error) {
      console.error("Error creating loading ticket:", error)
      toast.error("Failed to create loading ticket", {
        description: error instanceof Error ? error.message : "An unexpected error occurred.",
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const formatDateTime = (date: string, time: string) => {
    if (!date || !time) return "Not set"
    return new Date(`${date}T${time}`).toLocaleString("en-IN", {
      year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: true,
    })
  }

  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar />
      <div className="flex-1 min-h-screen bg-gray-50 p-4">
        <div className="max-w-4xl mx-auto">
          <div className="bg-white rounded-lg shadow-sm border border-gray-200">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <div className="flex items-center gap-3">
                <Link href="/dashboard" className="text-gray-500 hover:text-gray-700">
                  <ArrowLeft className="h-5 w-5" />
                </Link>
                <h1 className="text-xl font-semibold text-gray-900">Create Loading Ticket</h1>
              </div>
              <span className="text-xs text-gray-400 bg-gray-100 px-2 py-1 rounded-full">Self-assigned</span>
            </div>

            <div className="p-6">
              <form onSubmit={handleFormSubmit} className="space-y-6">
                {/* Basic Information */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <Label htmlFor="doNumber">DO Number *</Label>
                    <Input
                      id="doNumber"
                      value={formData.doNumber}
                      onChange={e => handleInputChange("doNumber", e.target.value)}
                      placeholder="DO-001"
                      required
                      disabled={isSubmitting}
                    />
                  </div>

                  <div>
                    <Label htmlFor="doDate">DO Date *</Label>
                    <Input
                      id="doDate"
                      type="date"
                      value={formData.doDate}
                      onChange={e => handleInputChange("doDate", e.target.value)}
                      required
                      disabled={isSubmitting}
                    />
                  </div>

                  <div>
                    <Label htmlFor="doTime">DO Time *</Label>
                    <Input
                      id="doTime"
                      type="time"
                      value={formData.doTime}
                      onChange={e => handleInputChange("doTime", e.target.value)}
                      required
                      disabled={isSubmitting}
                    />
                  </div>

                  <div className="md:col-span-3">
                    <Label htmlFor="vehicleNo">Vehicle Number *</Label>
                    <Input
                      id="vehicleNo"
                      value={formData.vehicleNo}
                      onChange={e => handleInputChange("vehicleNo", e.target.value)}
                      placeholder="MH 12 AB 1234"
                      required
                      disabled={isSubmitting}
                      className={vehicleError ? "border-red-500" : ""}
                      maxLength={13}
                    />
                    {vehicleError && <p className="text-red-500 text-xs mt-1">{vehicleError}</p>}
                  </div>
                </div>

                {/* Products Table */}
                <div>
                  <div className="mb-3">
                    <h3 className="text-lg font-medium text-gray-900 flex items-center gap-2">
                      <Package className="h-5 w-5" />
                      Products
                    </h3>
                  </div>

                  <div className="border border-gray-200 rounded-lg overflow-hidden">
                    <table className="w-full">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">Product Code</th>
                          <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">Product Name</th>
                          <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">Product Type</th>
                          <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">Quantity</th>
                          <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">Total Weight</th>
                          <th className="px-4 py-3 text-center text-sm font-medium text-gray-700">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200">
                        {products.map(product => (
                          <tr key={product.id} data-product-id={product.id} className="hover:bg-gray-50">
                            <td className="px-4 py-3">
                              <Select
                                value={product.productCode}
                                onValueChange={value => updateProduct(product.id, "productCode", value)}
                                disabled={isSubmitting}
                              >
                                <SelectTrigger className="w-full">
                                  <SelectValue placeholder="Select product" />
                                </SelectTrigger>
                                <SelectContent>
                                  {productCodes.map(code => (
                                    <SelectItem key={code.value} value={code.value}>{code.label}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </td>
                            <td className="px-4 py-3">
                              <Input value={product.productName} disabled className="w-full bg-gray-50 text-gray-600" placeholder="Auto-filled" />
                            </td>
                            <td className="px-4 py-3">
                              <Input value={product.unit} disabled className="w-full bg-gray-50 text-gray-600" placeholder="Auto-filled" />
                            </td>
                            <td className="px-4 py-3">
                              <Input
                                type="number"
                                min="1"
                                value={product.quantity}
                                onChange={e => updateProduct(product.id, "quantity", e.target.value)}
                                placeholder="0"
                                disabled={isSubmitting}
                                className="w-full"
                              />
                            </td>
                            <td className="px-4 py-3">
                              <Input
                                value={product.total_weight ? `${(product.total_weight / 1000).toFixed(2)}` : "0.00"}
                                disabled
                                className="w-full bg-gray-50 text-gray-600"
                                placeholder="Auto-calculated"
                              />
                            </td>
                            <td className="px-4 py-3 text-center">
                              {products.length > 1 && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => removeProduct(product.id)}
                                  disabled={isSubmitting}
                                  className="text-red-500 hover:text-red-700 hover:bg-red-50"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="mt-3 flex justify-center">
                    <Button type="button" variant="outline" size="sm" onClick={addProductRow} disabled={isSubmitting}>
                      <Plus className="h-4 w-4 mr-1" />
                      Add Row
                    </Button>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex justify-end space-x-3 pt-4 border-t border-gray-200">
                  <Button type="button" variant="outline" onClick={() => setShowCancelConfirmation(true)} disabled={isSubmitting}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isSubmitting || !!vehicleError}>
                    {isSubmitting ? "Creating..." : "Create & Start Loading"}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </div>

        {/* Confirmation Dialog */}
        <Dialog open={showConfirmation} onOpenChange={setShowConfirmation}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Check className="h-5 w-5 text-green-600" />
                Confirm Loading Ticket
              </DialogTitle>
              <DialogDescription>
                This ticket will be self-assigned to you. You&apos;ll proceed to select a bay and team immediately.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              {/* Basic Info */}
              <div className="grid grid-cols-2 gap-4 p-4 bg-gray-50 rounded-lg">
                <div>
                  <p className="text-sm font-medium text-gray-700">DO Number</p>
                  <p className="text-sm text-gray-900">{formData.doNumber}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-700">DO Date &amp; Time</p>
                  <p className="text-sm text-gray-900">{formatDateTime(formData.doDate, formData.doTime)}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-700">Vehicle Number</p>
                  <p className="text-sm text-gray-900">{formData.vehicleNo}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-700">Assigned To</p>
                  <p className="text-sm text-green-700 font-medium">You (self-assigned)</p>
                </div>
              </div>

              {/* Products */}
              <div>
                <p className="text-sm font-medium text-gray-700 mb-2">Products</p>
                <div className="border border-gray-200 rounded-lg overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-3 py-2 text-left">Product Code</th>
                        <th className="px-3 py-2 text-left">Product Name</th>
                        <th className="px-3 py-2 text-left">Type</th>
                        <th className="px-3 py-2 text-left">Quantity</th>
                        <th className="px-3 py-2 text-left">Total Weight</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {products
                        .filter(p => p.productCode && p.quantity)
                        .map(product => (
                          <tr key={product.id}>
                            <td className="px-3 py-2">{product.productCode}</td>
                            <td className="px-3 py-2">{product.productName}</td>
                            <td className="px-3 py-2">{product.unit}</td>
                            <td className="px-3 py-2">{product.quantity}</td>
                            <td className="px-3 py-2">
                              {product.total_weight ? `${(product.total_weight / 1000).toFixed(2)} T` : "0.00 T"}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <Button variant="outline" onClick={() => setShowConfirmation(false)} disabled={isSubmitting}>
                  <X className="h-4 w-4 mr-1" /> Edit
                </Button>
                <Button onClick={handleConfirmSubmit} disabled={isSubmitting} className="bg-green-600 hover:bg-green-700">
                  <Check className="h-4 w-4 mr-1" />
                  {isSubmitting ? "Creating..." : "Confirm & Proceed to Start"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Cancel Confirmation Dialog */}
        <Dialog open={showCancelConfirmation} onOpenChange={setShowCancelConfirmation}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-500" />
                Discard Loading Ticket?
              </DialogTitle>
              <DialogDescription>All entered data will be lost.</DialogDescription>
            </DialogHeader>
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" onClick={() => setShowCancelConfirmation(false)}>Keep Editing</Button>
              <Button variant="destructive" onClick={() => { setShowCancelConfirmation(false); router.push("/dashboard") }}>
                Discard
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  )
}

export default function SupervisorCreateDOPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center min-h-screen"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-900" /></div>}>
      <SupervisorCreateDOContent />
    </Suspense>
  )
}

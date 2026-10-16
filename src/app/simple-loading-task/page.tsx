"use client"

import type React from "react"
import { useState, useEffect, useCallback, Suspense } from "react"
import {
  ArrowLeft, X, Plus, Users, Clock, CheckCircle, Truck, Package, Trash2,
} from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { toast } from "sonner"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { useUser } from "@/lib/user-context"
import { formatVehicleNumber, getVehicleValidationError } from "@/utils/vehicle-validation"
import { dateUtils } from "@/lib/utils"
import { dataSyncEmitter, DATA_REFRESH_EVENTS } from "@/utils/loading-data-fetcher"
import Sidebar from "@/components/sidebar"

// ─── Types ────────────────────────────────────────────────────────────────────

interface ProductOption {
  value: string
  label: string
  unit: string
  unit_weight: number
}

interface ProductRow {
  id: number
  productCode: string
  productName: string
  quantity: string
  unit: string
  unit_weight: number
  total_weight: number // grams
}

interface Loader {
  id: number
  name: string
  phone?: string
  email?: string
  is_active: boolean
  status?: string
  current_task_id?: number | null
}

// ─── Page ─────────────────────────────────────────────────────────────────────

function SimpleLoadingTaskContent() {
  const { user } = useUser()
  const router = useRouter()
  const supabase = createClientComponentClient()

  const currentDate = dateUtils.getCurrentLocalDate()
  const currentTime = dateUtils.getCurrentLocalTime()

  // ── Vehicle ────────────────────────────────────────────────────────────────
  const [vehicleNo, setVehicleNo] = useState("")
  const [vehicleError, setVehicleError] = useState("")

  // ── Times ──────────────────────────────────────────────────────────────────
  const [startDate, setStartDate] = useState(currentDate)
  const [startTime, setStartTime] = useState(currentTime)
  const [endDate, setEndDate] = useState(currentDate)
  const [endTime, setEndTime] = useState(currentTime)

  // ── Products ───────────────────────────────────────────────────────────────
  const [productOptions, setProductOptions] = useState<ProductOption[]>([])
  const [products, setProducts] = useState<ProductRow[]>([
    { id: 1, productCode: "", productName: "", quantity: "", unit: "", unit_weight: 0, total_weight: 0 },
  ])

  const totalWeightTonnes = products.reduce((sum, p) => sum + (p.total_weight || 0), 0) / 1000

  // ── Loaders — same state pattern as loading-form-content.tsx ───────────────
  const [loaders, setLoaders] = useState<Loader[]>([])
  const [selectedLoaders, setSelectedLoaders] = useState<Loader[]>([])
  const [loadersLoading, setLoadersLoading] = useState(false)
  const [showLoaderSelector, setShowLoaderSelector] = useState(false)

  // ── Misc ───────────────────────────────────────────────────────────────────
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [dbUserId, setDbUserId] = useState<number | null>(null)

  // ── fetchDbUser — identical to loading-form-content.tsx ───────────────────
  const fetchDbUser = useCallback(async () => {
    if (!user) return
    const { data, error } = await supabase.from("users").select("*").eq("auth_id", user.id).single()
    if (error) console.error("Error fetching DB user:", error)
    else setDbUserId(data.id)
  }, [user, supabase])

  useEffect(() => { fetchDbUser() }, [fetchDbUser])

  // ── fetchProducts ──────────────────────────────────────────────────────────
  const fetchProducts = useCallback(async () => {
    const { data, error } = await supabase
      .from("product")
      .select("product_code, name, unit, unit_weight")
      .order("name")
    if (error) {
      toast.error("Failed to load products")
    } else {
      setProductOptions(
        (data || []).map((p: { product_code: string; name: string; unit: string; unit_weight: number }) => ({
          value: p.product_code,
          label: `${p.product_code} - ${p.name}`,
          unit: p.unit || "",
          unit_weight: p.unit_weight || 0,
        }))
      )
    }
  }, [supabase])

  useEffect(() => { fetchProducts() }, [fetchProducts])

  // ── fetchLoaders — IDENTICAL to loading-form-content.tsx ─────────────────
  const fetchLoaders = useCallback(async () => {
    setLoadersLoading(true)
    const { data, error } = await supabase
      .from("loaders")
      .select("id, name, is_active, status, current_task_id, created_at")
      .eq("is_active", true)
      .eq("status", "available")
      .is("current_task_id", null)
      .order("name")
    if (error) {
      console.log("Error fetching available loaders:", error)
      toast.error("Failed to load available team members")
    } else {
      console.log("Available loaders fetched:", data?.length)
      setLoaders(data || [])
    }
    setLoadersLoading(false)
  }, [supabase])

  useEffect(() => {
    fetchLoaders()

    // Listen for loader status changes and refresh — identical to loading-form-content.tsx
    const handleLoaderStatusChange = (event: Event) => {
      console.log("Loader status change event received:", event.type, (event as CustomEvent).detail)
      fetchLoaders()
    }

    dataSyncEmitter.addEventListener(DATA_REFRESH_EVENTS.LOADING_PROGRESS_UPDATED, handleLoaderStatusChange)

    return () => {
      dataSyncEmitter.removeEventListener(DATA_REFRESH_EVENTS.LOADING_PROGRESS_UPDATED, handleLoaderStatusChange)
    }
  }, [fetchLoaders])

  // ── Vehicle handler ────────────────────────────────────────────────────────
  const handleVehicleChange = (raw: string) => {
    const formatted = formatVehicleNumber(raw)
    setVehicleError(getVehicleValidationError(formatted))
    setVehicleNo(formatted)
  }

  // ── Product table helpers (mirrors create-do/page.tsx exactly) ─────────────
  const addProductRow = () => {
    const newId = Math.max(...products.map((p) => p.id)) + 1
    setProducts((prev) => [
      ...prev,
      { id: newId, productCode: "", productName: "", quantity: "", unit: "", unit_weight: 0, total_weight: 0 },
    ])
    setTimeout(() => {
      document.querySelector(`tr[data-product-id="${newId}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" })
    }, 100)
  }

  const removeProductRow = (id: number) => {
    if (products.length > 1) setProducts((prev) => prev.filter((p) => p.id !== id))
  }

  const updateProduct = (id: number, field: keyof ProductRow, value: string) => {
    if (field === "productCode") {
      const selected = productOptions.find((p) => p.value === value)
      const productName = selected ? (selected.label.split(" - ")[1] || "") : ""
      const unit = selected ? selected.unit : ""
      const unit_weight = selected ? selected.unit_weight : 0
      setProducts((prev) =>
        prev.map((p) => {
          if (p.id !== id) return p
          const qty = Number(p.quantity) || 0
          return { ...p, productCode: value, productName, unit, unit_weight, total_weight: qty * unit_weight }
        })
      )
    } else if (field === "quantity") {
      setProducts((prev) =>
        prev.map((p) => {
          if (p.id !== id) return p
          const qty = Number(value) || 0
          return { ...p, quantity: value, total_weight: qty * p.unit_weight }
        })
      )
    }
  }

  // ── Loader helpers — identical to loading-form-content.tsx ────────────────
  const addLoader = (loader: Loader) => {
    if (!selectedLoaders.find((l) => l.id === loader.id)) {
      setSelectedLoaders([...selectedLoaders, loader])
    }
    setShowLoaderSelector(false)
  }

  const removeLoader = (loaderId: number) =>
    setSelectedLoaders(selectedLoaders.filter((l) => l.id !== loaderId))

  const getInitials = (name: string) =>
    name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2)

  // ── ISO helper ─────────────────────────────────────────────────────────────
  const toISO = (date: string, time: string) =>
    new Date(`${date}T${time}:00+05:30`).toISOString()

  // ── Submit ─────────────────────────────────────────────────────────────────
  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    const cleanVehicle = vehicleNo.trim()
    if (!cleanVehicle) { toast.error("Vehicle number is required"); return }
    const vErr = getVehicleValidationError(cleanVehicle)
    if (vErr) { setVehicleError(vErr); toast.error(`Invalid vehicle number: ${vErr}`); return }

    const validProducts = products.filter((p) => p.productCode && p.quantity)
    if (validProducts.length === 0) { toast.error("Please add at least one product with quantity"); return }

    if (selectedLoaders.length === 0) { toast.error("Please select at least one team member"); return }

    if (!startDate || !startTime || !endDate || !endTime) {
      toast.error("Please fill in start and end times"); return
    }
    const startISO = toISO(startDate, startTime)
    const endISO = toISO(endDate, endTime)
    if (new Date(endISO) <= new Date(startISO)) { toast.error("End time must be after start time"); return }

    setIsSubmitting(true)
    let loadingTaskId: number | null = null

    try {
      // Step 1: Create loading task — vehicle stored in `description` (no vehicle_no column)
      const { data: taskData, error: taskError } = await supabase
        .from("loading_tasks")
        .insert([{
          loading_date: startDate,
          planned_start_time: startISO,
          planned_end_time: endISO,
          is_active: false,          // immediately completed
          supervisor_id: dbUserId,
          bay_number: null,
          description: cleanVehicle,
          do_id: null,
        }])
        .select("id")
        .single()

      if (taskError) throw new Error(`Failed to create loading task: ${taskError.message}`)
      loadingTaskId = taskData.id

      // Step 2: Assign loaders — "active" is the only valid status per DB CHECK constraint
      const loaderAssignments = selectedLoaders.map((l) => ({
        loading_task_id: loadingTaskId,
        loader_id: l.id,
        status: "active",
      }))

      const { error: assignError } = await supabase
        .from("loading_task_assignments")
        .insert(loaderAssignments)

      if (assignError) {
        console.error("Loader assignment error:", assignError.message)
        toast.error(`Warning: loader assignment failed — ${assignError.message}`, { duration: 6000 })
      }

      // Step 3: Build product summary remark
      const productSummary = validProducts
        .map((p) => `${p.productName || p.productCode} ×${p.quantity} ${p.unit} (${(p.total_weight / 1000).toFixed(2)}T)`)
        .join(", ")
      const totalQty = validProducts.reduce((s, p) => s + (Number(p.quantity) || 0), 0)
      const totalWtT = validProducts.reduce((s, p) => s + p.total_weight, 0) / 1000
      const remark = `Vehicle: ${cleanVehicle} | Qty: ${totalQty} | Weight: ${totalWtT.toFixed(2)} T | Products: ${productSummary}`

      // Step 4: Create submission — marks the task as completed
      const { error: submissionError } = await supabase
        .from("loading_task_submissions")
        .insert([{
          loading_task_id: loadingTaskId,
          submit_time: endISO,
          remark,
        }])

      if (submissionError) throw new Error(`Failed to save completion record: ${submissionError.message}`)

      toast.success("Loading task saved!", {
        description: `Vehicle ${cleanVehicle} — ${totalWtT.toFixed(2)}T, ${validProducts.length} product(s). Marked Completed.`,
      })

      setTimeout(() => router.push("/dashboard?tab=completed"), 1200)
    } catch (err) {
      console.error("Submit error:", err)
      toast.error("Failed to save loading task", {
        description: err instanceof Error ? err.message : "Unexpected error.",
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar />
      <div className="flex-1 min-h-screen bg-gray-50 p-4 pb-24 md:pb-4">
        <div className="max-w-3xl mx-auto">
          <div className="bg-white rounded-lg shadow-sm border border-gray-200">

            {/* Header */}
            <div className="flex items-center gap-3 border-b border-gray-200 px-6 py-4">
              <Link href="/dashboard" className="text-gray-500 hover:text-gray-700">
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <Truck className="h-5 w-5 text-blue-600" />
              <h1 className="text-xl font-semibold text-gray-900">Loading Task</h1>
            </div>

            <div className="p-6">
              <form onSubmit={handleSubmit} className="space-y-6">

                {/* Vehicle Number */}
                <div>
                  <Label htmlFor="vehicleNo">Vehicle Number *</Label>
                  <Input
                    id="vehicleNo"
                    value={vehicleNo}
                    onChange={(e) => handleVehicleChange(e.target.value)}
                    placeholder="MH 12 AB 1234"
                    required
                    disabled={isSubmitting}
                    className={vehicleError ? "border-red-500" : ""}
                    maxLength={13}
                  />
                  {vehicleError && <p className="text-red-500 text-xs mt-1">{vehicleError}</p>}
                </div>

                {/* Products Table */}
                <div>
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-base font-medium text-gray-900 flex items-center gap-2">
                      <Package className="h-4 w-4" /> Products *
                    </h3>
                    {totalWeightTonnes > 0 && (
                      <span className="text-sm font-semibold text-blue-700 bg-blue-50 px-3 py-1 rounded-full">
                        Total: {totalWeightTonnes.toFixed(2)} T
                      </span>
                    )}
                  </div>

                  <div className="border border-gray-200 rounded-lg overflow-x-auto">
                    <table className="w-full min-w-[620px]">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">Product Code</th>
                          <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">Product Name</th>
                          <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">Type</th>
                          <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">Quantity</th>
                          <th className="px-4 py-3 text-left text-sm font-medium text-gray-700">Weight (T)</th>
                          <th className="px-4 py-3 text-center text-sm font-medium text-gray-700">Del</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200">
                        {products.map((product) => (
                          <tr key={product.id} data-product-id={product.id} className="hover:bg-gray-50">
                            <td className="px-4 py-3">
                              <Select
                                value={product.productCode}
                                onValueChange={(v) => updateProduct(product.id, "productCode", v)}
                                disabled={isSubmitting}
                              >
                                <SelectTrigger className="w-full">
                                  <SelectValue placeholder="Select product" />
                                </SelectTrigger>
                                <SelectContent>
                                  {productOptions.map((opt) => (
                                    <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </td>
                            <td className="px-4 py-3">
                              <Input value={product.productName} disabled className="bg-gray-50 text-gray-600" placeholder="Auto-filled" />
                            </td>
                            <td className="px-4 py-3">
                              <Input value={product.unit} disabled className="bg-gray-50 text-gray-600" placeholder="Auto-filled" />
                            </td>
                            <td className="px-4 py-3">
                              <Input
                                type="number" min="1"
                                value={product.quantity}
                                onChange={(e) => updateProduct(product.id, "quantity", e.target.value)}
                                placeholder="0" disabled={isSubmitting}
                              />
                            </td>
                            <td className="px-4 py-3">
                              <Input
                                value={product.total_weight ? (product.total_weight / 1000).toFixed(2) : "0.00"}
                                disabled className="bg-gray-50 text-gray-600" placeholder="Auto-calc"
                              />
                            </td>
                            <td className="px-4 py-3 text-center">
                              {products.length > 1 && (
                                <Button type="button" variant="ghost" size="sm"
                                  onClick={() => removeProductRow(product.id)} disabled={isSubmitting}
                                  className="text-red-500 hover:text-red-700 hover:bg-red-50">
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
                      <Plus className="h-4 w-4 mr-1" /> Add Row
                    </Button>
                  </div>
                </div>

                {/* Start Time */}
                <div>
                  <Label className="flex items-center gap-1 mb-2">
                    <Clock className="h-4 w-4 text-gray-500" /> Loading Start Time *
                  </Label>
                  <div className="grid grid-cols-2 gap-3">
                    <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required disabled={isSubmitting} />
                    <Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required disabled={isSubmitting} />
                  </div>
                </div>

                {/* End Time */}
                <div>
                  <Label className="flex items-center gap-1 mb-2">
                    <CheckCircle className="h-4 w-4 text-gray-500" /> Loading End Time *
                  </Label>
                  <div className="grid grid-cols-2 gap-3">
                    <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required disabled={isSubmitting} />
                    <Input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required disabled={isSubmitting} />
                  </div>
                </div>

                {/* Team Members — identical structure to loading-form-content.tsx */}
                <div>
                  <Label className="flex items-center gap-2">
                    <Users className="h-4 w-4" />
                    Select Team Members <span className="text-red-500">*</span>
                  </Label>
                  <div className="mt-2 space-y-2">
                    {selectedLoaders.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {selectedLoaders.map((loader) => (
                          <Badge key={loader.id} variant="secondary" className="flex items-center gap-2 px-3 py-1">
                            <Avatar className="h-5 w-5">
                              <AvatarFallback className="text-xs">{getInitials(loader.name)}</AvatarFallback>
                            </Avatar>
                            <span className="text-sm">{loader.name}</span>
                            <button type="button" onClick={() => removeLoader(loader.id)}
                              className="ml-1 hover:bg-gray-200 rounded-full p-0.5" disabled={isSubmitting}>
                              <X className="h-3 w-3" />
                            </button>
                          </Badge>
                        ))}
                      </div>
                    )}

                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowLoaderSelector(!showLoaderSelector)}
                      disabled={isSubmitting || loadersLoading}
                      className="w-full justify-center"
                    >
                      <Plus className="h-4 w-4 mr-2" />
                      {selectedLoaders.length === 0 ? "Add Team Members" : "Add More Members"}
                    </Button>

                    {showLoaderSelector && (
                      <Card className="border-2 border-blue-200">
                        <CardHeader className="pb-2">
                          <CardTitle className="text-sm">Available Team Members</CardTitle>
                        </CardHeader>
                        <CardContent className="pt-0">
                          <ScrollArea className="h-48">
                            {loadersLoading ? (
                              <div className="flex items-center justify-center p-4">
                                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600" />
                                <span className="ml-2 text-sm text-gray-600">Loading team members...</span>
                              </div>
                            ) : loaders.length === 0 ? (
                              <p className="text-sm text-gray-500 text-center p-4">No team members available</p>
                            ) : (
                              <div className="space-y-2">
                                {loaders
                                  .filter((loader) => !selectedLoaders.find((sl) => sl.id === loader.id))
                                  .map((loader) => (
                                    <button
                                      key={loader.id}
                                      type="button"
                                      onClick={() => addLoader(loader)}
                                      className="w-full flex items-center gap-3 p-2 hover:bg-gray-50 rounded-lg transition-colors"
                                    >
                                      <Avatar className="h-8 w-8">
                                        <AvatarFallback className="text-sm">{getInitials(loader.name)}</AvatarFallback>
                                      </Avatar>
                                      <div className="flex-1 text-left">
                                        <p className="text-sm font-medium">{loader.name}</p>
                                      </div>
                                    </button>
                                  ))}
                              </div>
                            )}
                          </ScrollArea>
                        </CardContent>
                      </Card>
                    )}

                    {selectedLoaders.length > 0 && (
                      <p className="text-xs text-gray-500">{selectedLoaders.length} team member(s) selected</p>
                    )}
                  </div>
                </div>

                {/* Supervisor */}
                {user && (
                  <div className="bg-gray-50 rounded-lg px-4 py-3">
                    <p className="text-xs text-gray-500">
                      Supervisor: <span className="font-medium text-gray-700">{user.name}</span>
                    </p>
                  </div>
                )}

                {/* Actions */}
                <div className="flex justify-end gap-3 pt-2 border-t border-gray-200">
                  <Button type="button" variant="outline" onClick={() => router.push("/dashboard")} disabled={isSubmitting}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={isSubmitting || !!vehicleError}>
                    {isSubmitting ? "Saving..." : "Save as Completed"}
                  </Button>
                </div>

              </form>
            </div>
          </div>
        </div>

        {/* Mobile nav */}
        <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-lg border-t border-gray-200/50 px-1 py-2 shadow-2xl z-50">
          <div className="flex justify-around items-center max-w-full mx-auto gap-1">
            <Link href="/dashboard"
              className="flex flex-col items-center py-2 px-1 rounded-2xl transition-all duration-300 min-w-[60px] max-w-[70px] text-gray-500 hover:text-gray-700 hover:bg-gray-100">
              <ArrowLeft className="h-4 w-4 mb-1" />
              <span className="text-[9px] font-medium leading-tight">Back</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function SimpleLoadingTaskPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" /></div>}>
      <SimpleLoadingTaskContent />
    </Suspense>
  )
}

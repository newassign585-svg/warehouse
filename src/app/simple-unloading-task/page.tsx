"use client"

import type React from "react"
import { useState, useEffect, useCallback, Suspense } from "react"
import {
  ArrowLeft, X, Plus, Users, Clock, CheckCircle, Truck, Package, Trash2, MapPin, HardHat,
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

interface Bopt {
  id: number
  name: string
  is_active: boolean
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Format a date string or Date to Indian format dd/mm/yyyy */
const toIndianDate = (iso: string | Date): string => {
  const d = typeof iso === "string" ? new Date(iso) : iso
  return d.toLocaleDateString("en-IN", {
    day: "2-digit", month: "2-digit", year: "numeric",
    timeZone: "Asia/Kolkata",
  })
}

// ─── Inner content ────────────────────────────────────────────────────────────

function SimpleUnloadingTaskContent() {
  const { user } = useUser()
  const router = useRouter()
  const supabase = createClientComponentClient()

  const currentDate = dateUtils.getCurrentLocalDate()
  const currentTime = dateUtils.getCurrentLocalTime()

  // ── Vehicle ────────────────────────────────────────────────────────────────
  const [vehicleNo, setVehicleNo] = useState("")
  const [vehicleError, setVehicleError] = useState("")

  // ── Bay ────────────────────────────────────────────────────────────────────
  const [bayNumber, setBayNumber] = useState("")

  // ── Unloading Date ─────────────────────────────────────────────────────────
  const [unloadingDate, setUnloadingDate] = useState(currentDate)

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

  // ── Loaders ────────────────────────────────────────────────────────────────
  const [loaders, setLoaders] = useState<Loader[]>([])
  const [selectedLoaders, setSelectedLoaders] = useState<Loader[]>([])
  const [loadersLoading, setLoadersLoading] = useState(false)
  const [showLoaderSelector, setShowLoaderSelector] = useState(false)

  // ── BOPTs ──────────────────────────────────────────────────────────────────
  const [bopts, setBopts] = useState<Bopt[]>([])
  const [selectedBopts, setSelectedBopts] = useState<Bopt[]>([])
  const [boptsLoading, setBoptsLoading] = useState(false)
  const [showBoptSelector, setShowBoptSelector] = useState(false)

  // ── Misc ───────────────────────────────────────────────────────────────────
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [dbUserId, setDbUserId] = useState<number | null>(null)

  // ── fetchDbUser ────────────────────────────────────────────────────────────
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

  // ── fetchLoaders ───────────────────────────────────────────────────────────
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
      toast.error("Failed to load available team members")
    } else {
      setLoaders(data || [])
    }
    setLoadersLoading(false)
  }, [supabase])

  useEffect(() => { fetchLoaders() }, [fetchLoaders])

  // ── fetchBopts ─────────────────────────────────────────────────────────────
  const fetchBopts = useCallback(async () => {
    setBoptsLoading(true)
    const { data, error } = await supabase
      .from("bopts")
      .select("id, name, is_active")
      .eq("is_active", true)
      .order("name")
    if (error) {
      toast.error("Failed to load BOPT list")
    } else {
      setBopts(data || [])
    }
    setBoptsLoading(false)
  }, [supabase])

  useEffect(() => { fetchBopts() }, [fetchBopts])

  // ── Vehicle handler ────────────────────────────────────────────────────────
  const handleVehicleChange = (raw: string) => {
    const formatted = formatVehicleNumber(raw)
    setVehicleError(getVehicleValidationError(formatted))
    setVehicleNo(formatted)
  }

  // ── Product helpers ────────────────────────────────────────────────────────
  const addProductRow = () => {
    const newId = Math.max(...products.map((p) => p.id)) + 1
    setProducts((prev) => [
      ...prev,
      { id: newId, productCode: "", productName: "", quantity: "", unit: "", unit_weight: 0, total_weight: 0 },
    ])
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

  // ── Loader helpers ─────────────────────────────────────────────────────────
  const addLoader = (loader: Loader) => {
    if (!selectedLoaders.find((l) => l.id === loader.id)) {
      setSelectedLoaders([...selectedLoaders, loader])
    }
    setShowLoaderSelector(false)
  }

  const removeLoader = (loaderId: number) =>
    setSelectedLoaders(selectedLoaders.filter((l) => l.id !== loaderId))

  // ── BOPT helpers ───────────────────────────────────────────────────────────
  const addBopt = (bopt: Bopt) => {
    if (!selectedBopts.find((b) => b.id === bopt.id)) {
      setSelectedBopts([...selectedBopts, bopt])
    }
    setShowBoptSelector(false)
  }

  const removeBopt = (boptId: number) =>
    setSelectedBopts(selectedBopts.filter((b) => b.id !== boptId))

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

    if (!bayNumber) { toast.error("Please select a bay"); return }
    if (!unloadingDate) { toast.error("Please select an unloading date"); return }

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
    let unloadingTaskId: number | null = null

    try {
      // Step 1: Create unloading task (stored in loading_tasks with description=vehicle)
      const { data: taskData, error: taskError } = await supabase
        .from("loading_tasks")
        .insert([{
          loading_date: unloadingDate,
          planned_start_time: startISO,
          planned_end_time: endISO,
          is_active: false,
          supervisor_id: dbUserId,
          bay_number: bayNumber,
          description: `UNLOADING:${cleanVehicle}`, // prefix to distinguish from loading
          do_id: null,
        }])
        .select("id")
        .single()

      if (taskError) throw new Error(`Failed to create unloading task: ${taskError.message}`)
      unloadingTaskId = taskData.id

      // Step 2: Assign loaders
      const loaderAssignments = selectedLoaders.map((l) => ({
        loading_task_id: unloadingTaskId,
        loader_id: l.id,
        status: "active",
      }))

      const { error: assignError } = await supabase
        .from("loading_task_assignments")
        .insert(loaderAssignments)

      if (assignError) {
        toast.error(`Warning: loader assignment failed — ${assignError.message}`, { duration: 6000 })
      }

      // Step 3: Assign BOPTs (if any)
      if (selectedBopts.length > 0) {
        const boptAssignments = selectedBopts.map((b) => ({
          loading_task_id: unloadingTaskId,
          bopt_id: b.id,
        }))
        const { error: boptError } = await supabase.from("loading_task_bopt_assignments").insert(boptAssignments)
        if (boptError) {
          toast.error(`Warning: BOPT assignment failed — ${boptError.message}`, { duration: 6000 })
        }
      }

      // Step 4: Build product summary remark
      const productSummary = validProducts
        .map((p) => `${p.productName || p.productCode} ×${p.quantity} ${p.unit} (${(p.total_weight / 1000).toFixed(2)}T)`)
        .join(", ")
      const totalQty = validProducts.reduce((s, p) => s + (Number(p.quantity) || 0), 0)
      const totalWtT = validProducts.reduce((s, p) => s + p.total_weight, 0) / 1000
      const boptNames = selectedBopts.map((b) => b.name).join(", ")
      const remark = `[Unloading] Vehicle: ${cleanVehicle} | Bay: ${bayNumber} | Qty: ${totalQty} | Weight: ${totalWtT.toFixed(2)} T | BOPT: ${boptNames || "None"} | Products: ${productSummary}`

      // Step 4: Create submission — marks task as completed
      const { data: submissionData, error: submissionError } = await supabase
        .from("loading_task_submissions")
        .insert([{
          loading_task_id: unloadingTaskId,
          submit_time: endISO,
          remark,
        }])
        .select("id")
        .single()

      if (submissionError) throw new Error(`Failed to save completion record: ${submissionError.message}`)

      // Step 5: Save submission products for the details page
      if (submissionData?.id) {
        const productCodes = validProducts.map((p) => p.productCode)
        const { data: productRows } = await supabase
          .from("product")
          .select("id, product_code")
          .in("product_code", productCodes)

        if (productRows && productRows.length > 0) {
          const submissionProds = validProducts
            .map((p) => {
              const matched = productRows.find((r) => r.product_code === p.productCode)
              if (!matched) return null
              return {
                loading_task_submission_id: submissionData.id,
                product_id: matched.id,
                quantity: Number(p.quantity),
              }
            })
            .filter(Boolean)

          if (submissionProds.length > 0) {
            const { error: spError } = await supabase
              .from("loading_task_submission_products")
              .insert(submissionProds)
            if (spError) {
              console.error("Failed to save submission products:", spError.message)
            }
          }
        }
      }

      toast.success("Unloading task saved!", {
        description: `Vehicle ${cleanVehicle} · Bay ${bayNumber} · ${totalWtT.toFixed(2)}T · Marked Completed.`,
      })

      setTimeout(() => router.push("/dashboard?tab=completed"), 1200)
    } catch (err) {
      console.error("Submit error:", err)
      toast.error("Failed to save unloading task", {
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
      <div className="flex-1 min-h-screen bg-gray-50 pb-24 md:pb-6">

        {/* ── Page header ── */}
        <div className="bg-white border-b border-gray-200 px-4 sm:px-6 py-4 flex items-center gap-3 sticky top-0 z-10">
          <Link href="/dashboard" className="text-gray-500 hover:text-gray-700">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <Truck className="h-5 w-5 text-orange-600" />
          <h1 className="text-lg font-semibold text-gray-900">New Unloading Task</h1>
          <span className="ml-auto text-xs text-gray-400 hidden sm:block">
            {toIndianDate(new Date())}
          </span>
        </div>

        <div className="max-w-2xl mx-auto px-4 sm:px-6 py-5">
          <form onSubmit={handleSubmit} className="space-y-5">

            {/* ── Vehicle + Bay row ── */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Vehicle Number */}
              <div>
                <Label htmlFor="vehicleNo" className="text-sm font-medium text-gray-700">
                  Vehicle Number *
                </Label>
                <Input
                  id="vehicleNo"
                  value={vehicleNo}
                  onChange={(e) => handleVehicleChange(e.target.value)}
                  placeholder="MH 12 AB 1234"
                  required
                  disabled={isSubmitting}
                  className={`mt-1 ${vehicleError ? "border-red-500 focus-visible:ring-red-400" : ""}`}
                  maxLength={13}
                />
                {vehicleError && <p className="text-red-500 text-xs mt-1">{vehicleError}</p>}
              </div>

              {/* Bay Number */}
              <div>
                <Label htmlFor="bayNumber" className="text-sm font-medium text-gray-700 flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-gray-400" /> Bay Number *
                </Label>
                <Select value={bayNumber} onValueChange={setBayNumber} disabled={isSubmitting}>
                  <SelectTrigger id="bayNumber" className="mt-1">
                    <SelectValue placeholder="Select bay" />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((bay) => (
                      <SelectItem key={bay} value={String(bay)}>
                        Bay {bay}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Unloading Date */}
              <div className="sm:col-span-2">
                <Label htmlFor="unloadingDate" className="text-sm font-medium text-gray-700 flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-gray-400" /> Unloading Date *
                </Label>
                <Input
                  id="unloadingDate"
                  type="date"
                  value={unloadingDate}
                  onChange={(e) => setUnloadingDate(e.target.value)}
                  required
                  disabled={isSubmitting}
                  className="mt-1"
                />
                {unloadingDate && (
                  <p className="text-xs text-orange-600 mt-1 font-medium">{toIndianDate(unloadingDate + "T00:00")}</p>
                )}
              </div>
            </div>

            {/* ── Start / End Time ── */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Start Time */}
              <div className="bg-white border border-gray-200 rounded-lg p-4">
                <Label className="flex items-center gap-1.5 text-sm font-medium text-gray-700 mb-3">
                  <Clock className="h-3.5 w-3.5 text-gray-400" /> Unloading Start *
                </Label>
                <div className="space-y-2">
                  <div>
                    <p className="text-xs text-gray-500 mb-1">Date (DD/MM/YYYY)</p>
                    <Input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      required
                      disabled={isSubmitting}
                    />
                    {startDate && (
                      <p className="text-xs text-orange-600 mt-1 font-medium">{toIndianDate(startDate + "T00:00")}</p>
                    )}
                  </div>
                  <Input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    required
                    disabled={isSubmitting}
                  />
                </div>
              </div>

              {/* End Time */}
              <div className="bg-white border border-gray-200 rounded-lg p-4">
                <Label className="flex items-center gap-1.5 text-sm font-medium text-gray-700 mb-3">
                  <CheckCircle className="h-3.5 w-3.5 text-gray-400" /> Unloading End *
                </Label>
                <div className="space-y-2">
                  <div>
                    <p className="text-xs text-gray-500 mb-1">Date (DD/MM/YYYY)</p>
                    <Input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      required
                      disabled={isSubmitting}
                    />
                    {endDate && (
                      <p className="text-xs text-green-600 mt-1 font-medium">{toIndianDate(endDate + "T00:00")}</p>
                    )}
                  </div>
                  <Input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    required
                    disabled={isSubmitting}
                  />
                </div>
              </div>
            </div>

            {/* ── Products ── */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-gray-800 flex items-center gap-2">
                  <Package className="h-4 w-4 text-gray-500" /> Products *
                </h3>
                {totalWeightTonnes > 0 && (
                  <span className="text-sm font-semibold text-orange-700 bg-orange-50 px-3 py-1 rounded-full">
                    Total: {totalWeightTonnes.toFixed(2)} T
                  </span>
                )}
              </div>

              <div className="space-y-3">
                {products.map((product, index) => (
                  <div
                    key={product.id}
                    className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm"
                  >
                    {/* Card header */}
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-semibold text-gray-400 uppercase tracking-wide">
                        Product {index + 1}
                      </span>
                      {products.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeProductRow(product.id)}
                          disabled={isSubmitting}
                          className="text-red-400 hover:text-red-600 hover:bg-red-50 rounded-full p-1 transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    {/* Product select */}
                    <div className="mb-3">
                      <Label className="text-xs text-gray-500 mb-1 block">Product Code</Label>
                      <Select
                        value={product.productCode}
                        onValueChange={(v) => updateProduct(product.id, "productCode", v)}
                        disabled={isSubmitting}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select product" />
                        </SelectTrigger>
                        <SelectContent>
                          {productOptions.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Name + Unit row */}
                    <div className="grid grid-cols-2 gap-3 mb-3">
                      <div>
                        <Label className="text-xs text-gray-500 mb-1 block">Product Name</Label>
                        <Input
                          value={product.productName}
                          disabled
                          className="bg-gray-50 text-gray-600 text-sm"
                          placeholder="Auto-filled"
                        />
                      </div>
                      <div>
                        <Label className="text-xs text-gray-500 mb-1 block">Type / Unit</Label>
                        <Input
                          value={product.unit}
                          disabled
                          className="bg-gray-50 text-gray-600 text-sm"
                          placeholder="Auto-filled"
                        />
                      </div>
                    </div>

                    {/* Quantity + Weight row */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label className="text-xs text-gray-500 mb-1 block">Quantity *</Label>
                        <Input
                          type="number"
                          min="1"
                          value={product.quantity}
                          onChange={(e) => updateProduct(product.id, "quantity", e.target.value)}
                          placeholder="0"
                          disabled={isSubmitting}
                          className="text-sm"
                        />
                      </div>
                      <div>
                        <Label className="text-xs text-gray-500 mb-1 block">Weight (T)</Label>
                        <Input
                          value={product.total_weight ? (product.total_weight / 1000).toFixed(3) : "0.000"}
                          disabled
                          className="bg-gray-50 text-gray-600 text-sm font-mono"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addProductRow}
                disabled={isSubmitting}
                className="mt-3 w-full border-dashed border-gray-300 text-gray-600 hover:border-orange-400 hover:text-orange-600"
              >
                <Plus className="h-4 w-4 mr-1" /> Add Product Row
              </Button>
            </div>

            {/* ── Team Members ── */}
            <div className="bg-white border border-gray-200 rounded-xl p-4">
              <Label className="flex items-center gap-2 text-sm font-semibold text-gray-800 mb-3">
                <Users className="h-4 w-4 text-gray-500" />
                Team Members <span className="text-red-500">*</span>
              </Label>

              {/* Selected chips */}
              {selectedLoaders.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-3">
                  {selectedLoaders.map((loader) => (
                    <Badge key={loader.id} variant="secondary" className="flex items-center gap-2 px-3 py-1.5">
                      <Avatar className="h-5 w-5">
                        <AvatarFallback className="text-xs bg-orange-100 text-orange-700">
                          {getInitials(loader.name)}
                        </AvatarFallback>
                      </Avatar>
                      <span className="text-sm">{loader.name}</span>
                      <button
                        type="button"
                        onClick={() => removeLoader(loader.id)}
                        className="ml-1 hover:bg-gray-200 rounded-full p-0.5"
                        disabled={isSubmitting}
                      >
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
                className="w-full justify-center border-dashed border-gray-300 text-gray-600 hover:border-orange-400 hover:text-orange-600"
              >
                <Plus className="h-4 w-4 mr-2" />
                {selectedLoaders.length === 0 ? "Add Team Members" : "Add More Members"}
              </Button>

              {showLoaderSelector && (
                <Card className="border-2 border-orange-100 mt-3">
                  <CardHeader className="pb-2 pt-3 px-4">
                    <CardTitle className="text-sm text-gray-700">Available Team Members</CardTitle>
                  </CardHeader>
                  <CardContent className="pt-0 px-4 pb-3">
                    <ScrollArea className="h-44">
                      {loadersLoading ? (
                        <div className="flex items-center justify-center p-4">
                          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-orange-600" />
                          <span className="ml-2 text-sm text-gray-600">Loading team members...</span>
                        </div>
                      ) : loaders.length === 0 ? (
                        <p className="text-sm text-gray-500 text-center p-4">No team members available</p>
                      ) : (
                        <div className="space-y-1">
                          {loaders
                            .filter((loader) => !selectedLoaders.find((sl) => sl.id === loader.id))
                            .map((loader) => (
                              <button
                                key={loader.id}
                                type="button"
                                onClick={() => addLoader(loader)}
                                className="w-full flex items-center gap-3 p-2 hover:bg-orange-50 rounded-lg transition-colors text-left"
                              >
                                <Avatar className="h-8 w-8 flex-shrink-0">
                                  <AvatarFallback className="text-sm bg-orange-100 text-orange-700">
                                    {getInitials(loader.name)}
                                  </AvatarFallback>
                                </Avatar>
                                <p className="text-sm font-medium text-gray-800">{loader.name}</p>
                              </button>
                            ))}
                        </div>
                      )}
                    </ScrollArea>
                  </CardContent>
                </Card>
              )}

              {selectedLoaders.length > 0 && (
                <p className="text-xs text-gray-500 mt-2">
                  {selectedLoaders.length} team member{selectedLoaders.length > 1 ? "s" : ""} selected
                </p>
              )}
            </div>

            {/* ── BOPT ── */}
            <div className="bg-white border border-gray-200 rounded-xl p-4">
              <Label className="flex items-center gap-2 text-sm font-semibold text-gray-800 mb-3">
                <HardHat className="h-4 w-4 text-amber-500" />
                BOPT <span className="text-xs font-normal text-gray-400 ml-1">(optional)</span>
              </Label>

              {selectedBopts.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-3">
                  {selectedBopts.map((bopt) => (
                    <Badge key={bopt.id} variant="secondary" className="flex items-center gap-2 px-3 py-1.5 bg-amber-50 text-amber-800 border border-amber-200">
                      <Avatar className="h-5 w-5">
                        <AvatarFallback className="text-xs bg-amber-100 text-amber-700">{getInitials(bopt.name)}</AvatarFallback>
                      </Avatar>
                      <span className="text-sm">{bopt.name}</span>
                      <button type="button" onClick={() => removeBopt(bopt.id)} className="ml-1 hover:bg-amber-200 rounded-full p-0.5" disabled={isSubmitting}>
                        <X className="h-3 w-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}

              <Button type="button" variant="outline" onClick={() => setShowBoptSelector(!showBoptSelector)} disabled={isSubmitting || boptsLoading} className="w-full justify-center border-dashed border-gray-300 text-gray-600 hover:border-amber-400 hover:text-amber-600">
                <Plus className="h-4 w-4 mr-2" />
                {selectedBopts.length === 0 ? "Add BOPT" : "Add More BOPT"}
              </Button>

              {showBoptSelector && (
                <Card className="border-2 border-amber-100 mt-3">
                  <CardHeader className="pb-2 pt-3 px-4">
                    <CardTitle className="text-sm text-gray-700">Available BOPTs</CardTitle>
                  </CardHeader>
                  <CardContent className="pt-0 px-4 pb-3">
                    <ScrollArea className="h-44">
                      {boptsLoading ? (
                        <div className="flex items-center justify-center p-4">
                          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-amber-500" />
                          <span className="ml-2 text-sm text-gray-600">Loading...</span>
                        </div>
                      ) : bopts.length === 0 ? (
                        <p className="text-sm text-gray-500 text-center p-4">No BOPTs found. Add them in Admin → Manage Data.</p>
                      ) : (
                        <div className="space-y-1">
                          {bopts.filter((b) => !selectedBopts.find((sb) => sb.id === b.id)).map((bopt) => (
                            <button key={bopt.id} type="button" onClick={() => addBopt(bopt)} className="w-full flex items-center gap-3 p-2 hover:bg-amber-50 rounded-lg transition-colors text-left">
                              <Avatar className="h-8 w-8 flex-shrink-0">
                                <AvatarFallback className="text-sm bg-amber-100 text-amber-700">{getInitials(bopt.name)}</AvatarFallback>
                              </Avatar>
                              <p className="text-sm font-medium text-gray-800">{bopt.name}</p>
                            </button>
                          ))}
                        </div>
                      )}
                    </ScrollArea>
                  </CardContent>
                </Card>
              )}

              {selectedBopts.length > 0 && (
                <p className="text-xs text-gray-500 mt-2">{selectedBopts.length} BOPT{selectedBopts.length > 1 ? "s" : ""} assigned</p>
              )}
            </div>

            {/* ── Supervisor chip ── */}
            {user && (
              <div className="bg-gray-50 border border-gray-200 rounded-lg px-4 py-3 flex items-center gap-2">
                <Avatar className="h-7 w-7">
                  <AvatarFallback className="text-xs bg-blue-100 text-blue-700">
                    {getInitials(user.name || "SV")}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <p className="text-xs text-gray-500">Supervisor</p>
                  <p className="text-sm font-medium text-gray-800">{user.name}</p>
                </div>
              </div>
            )}

            {/* ── Actions ── */}
            <div className="flex gap-3 pt-1">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={() => router.push("/dashboard")}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="flex-1 bg-orange-600 hover:bg-orange-700 text-white font-semibold"
                disabled={isSubmitting || !!vehicleError}
              >
                {isSubmitting ? (
                  <span className="flex items-center gap-2">
                    <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white" />
                    Saving…
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4" /> Save as Completed
                  </span>
                )}
              </Button>
            </div>

          </form>
        </div>

        {/* ── Mobile bottom nav ── */}
        <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-lg border-t border-gray-200/50 px-2 py-2 shadow-2xl z-50">
          <div className="flex justify-around items-center gap-1">
            <Link
              href="/dashboard"
              className="flex flex-col items-center py-2 px-4 rounded-2xl text-gray-500 hover:text-gray-700 hover:bg-gray-100 transition-all"
            >
              <ArrowLeft className="h-4 w-4 mb-1" />
              <span className="text-[9px] font-medium">Back</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Page with Suspense ────────────────────────────────────────────────────────

export default function SimpleUnloadingTaskPage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-orange-600" />
      </div>
    }>
      <SimpleUnloadingTaskContent />
    </Suspense>
  )
}

"use client"

import type React from "react"
import { useState, useEffect, useCallback } from "react"
import {
  ArrowLeft, X, Plus, Users, Truck, Package, Trash2, MapPin, HardHat,
  ChevronDown, ChevronUp, Search, Play, UserCog,
} from "lucide-react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "sonner"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { useUser } from "@/lib/user-context"
import { formatVehicleNumber, getVehicleValidationError } from "@/utils/vehicle-validation"
import Sidebar from "@/components/sidebar"
import LoadingSupervisorNav from "@/components/loading-supervisor-nav"

interface ProductOption {
  value: string
  label: string
  name: string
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
  total_weight: number
}

interface LoaderItem {
  id: number
  name: string
  is_active: boolean
  status?: string
  current_task_id?: number | null
}

interface BoptItem {
  id: number
  name: string
  is_active: boolean
}

function Section({
  title, icon, badge, accentClass = "text-purple-600", children, defaultOpen = true,
}: {
  title: string
  icon: React.ReactNode
  badge?: string
  accentClass?: string
  children: React.ReactNode
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-gray-50 transition-colors"
      >
        <span className="flex items-center gap-1.5 text-xs font-semibold text-gray-800">
          <span className={accentClass}>{icon}</span>
          {title}
          {badge && (
            <span className="ml-1 bg-gray-100 text-gray-700 text-[10px] font-bold px-1.5 py-0.5 rounded-full">
              {badge}
            </span>
          )}
        </span>
        {open
          ? <ChevronUp className="h-3.5 w-3.5 text-gray-400" />
          : <ChevronDown className="h-3.5 w-3.5 text-gray-400" />}
      </button>
      {open && <div className="px-3 pb-3 pt-1 border-t border-gray-100">{children}</div>}
    </div>
  )
}

export default function CreateLiveDoForm({
  initialTaskType,
}: {
  initialTaskType: "loading" | "unloading"
}) {
  const { user, isAdmin, isLoading: authLoading } = useUser()
  const router = useRouter()
  const searchParams = useSearchParams()
  const initialBayParam = searchParams.get("bay") ?? ""
  const validInitialBay =
    /^\d+$/.test(initialBayParam) && Number(initialBayParam) >= 1 && Number(initialBayParam) <= 12
      ? String(Number(initialBayParam))
      : ""
  const supabase = createClientComponentClient()

  const [taskType, setTaskType] = useState<"loading" | "unloading">(initialTaskType)
  const [vehicleNo, setVehicleNo] = useState("")
  const [vehicleError, setVehicleError] = useState("")
  const [bayNumber, setBayNumber] = useState(validInitialBay)
  const [busyBays, setBusyBays] = useState<Record<string, string>>({})
  const [supervisors, setSupervisors] = useState<Array<{ id: number; name: string }>>([])
  const [assignedSupervisorId, setAssignedSupervisorId] = useState("")

  // Products
  const [productOptions, setProductOptions] = useState<ProductOption[]>([])
  const [products, setProducts] = useState<ProductRow[]>([
    { id: 1, productCode: "", productName: "", quantity: "", unit: "", unit_weight: 0, total_weight: 0 },
  ])
  const [productSearch, setProductSearch] = useState<Record<number, string>>({})

  // Loaders & BOPTs
  const [loaders, setLoaders] = useState<LoaderItem[]>([])
  const [selectedLoaders, setSelectedLoaders] = useState<LoaderItem[]>([])
  const [loadersLoading, setLoadersLoading] = useState(false)
  const [showLoaderSelector, setShowLoaderSelector] = useState(false)
  const [loaderSearch, setLoaderSearch] = useState("")

  const [bopts, setBopts] = useState<BoptItem[]>([])
  const [selectedBopts, setSelectedBopts] = useState<BoptItem[]>([])
  const [boptsLoading, setBoptsLoading] = useState(false)
  const [showBoptSelector, setShowBoptSelector] = useState(false)
  const [boptSearch, setBoptSearch] = useState("")

  const [isSubmitting, setIsSubmitting] = useState(false)

  const isUnload = taskType === "unloading"
  const accentBtn = isUnload
    ? "bg-orange-600 hover:bg-orange-700"
    : "bg-purple-600 hover:bg-purple-700"
  const accentText = isUnload ? "text-orange-600" : "text-purple-600"
  const accentChip = isUnload
    ? "bg-orange-50 border-orange-200 text-orange-800"
    : "bg-purple-50 border-purple-200 text-purple-800"

  const totalWeightTonnes = products.reduce((sum, p) => sum + (p.total_weight || 0), 0) / 1000

  useEffect(() => {
    if (!authLoading && !user) {
      toast.error("Session expired. Please log in again.")
      router.replace("/")
    }
  }, [authLoading, user, router])

  const fetchReferenceData = useCallback(async () => {
    setLoadersLoading(true)
    setBoptsLoading(true)

    const [prodRes, loaderRes, boptRes, activeBayRes, optionsRes] = await Promise.all([
      supabase.from("product").select("product_code, name, unit, unit_weight").order("name"),
      supabase
        .from("loaders")
        .select("id, name, is_active, status, current_task_id")
        .eq("is_active", true)
        .eq("status", "available")
        .is("current_task_id", null)
        .order("name"),
      supabase.from("bopts").select("id, name, is_active").eq("is_active", true).order("name"),
      supabase
        .from("loading_tasks")
        .select("bay_number, description, do_master:do_id ( vehicle_no )")
        .eq("status", "in_progress"),
      fetch("/api/do-tasks/options").then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ])

    if (optionsRes?.supervisors) {
      setSupervisors(
        (optionsRes.supervisors as Array<{ id: number; name: string }>).map((s) => ({
          id: Number(s.id),
          name: String(s.name),
        })),
      )
    }

    if (!prodRes.error && prodRes.data) {
      setProductOptions(
        prodRes.data.map((p: { product_code: string; name: string; unit: string; unit_weight: number }) => ({
          value: p.product_code,
          label: `${p.product_code} - ${p.name}`,
          name: p.name,
          unit: p.unit || "",
          unit_weight: p.unit_weight || 0,
        })),
      )
    }
    if (!loaderRes.error && loaderRes.data) setLoaders(loaderRes.data)
    if (!boptRes.error && boptRes.data) setBopts(boptRes.data)

    if (!activeBayRes.error && activeBayRes.data) {
      const map: Record<string, string> = {}
      for (const row of activeBayRes.data as Array<{
        bay_number: string | null
        description: string | null
        do_master: { vehicle_no?: string | null } | { vehicle_no?: string | null }[] | null
      }>) {
        if (!row.bay_number) continue
        const doObj = Array.isArray(row.do_master) ? row.do_master[0] : row.do_master
        map[row.bay_number] = doObj?.vehicle_no || row.description?.replace(/^UNLOADING:/, "") || "Active"
      }
      setBusyBays(map)
    }

    setLoadersLoading(false)
    setBoptsLoading(false)
  }, [supabase])

  useEffect(() => {
    fetchReferenceData()
  }, [fetchReferenceData])

  const handleVehicleChange = (raw: string) => {
    const formatted = formatVehicleNumber(raw)
    setVehicleError(getVehicleValidationError(formatted))
    setVehicleNo(formatted)
  }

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
      const productName = selected ? selected.name : ""
      const unit = selected ? selected.unit : ""
      const unit_weight = selected ? selected.unit_weight : 0
      setProductSearch((prev) => ({ ...prev, [id]: "" }))
      setProducts((prev) =>
        prev.map((p) => {
          if (p.id !== id) return p
          const qty = Number(p.quantity) || 0
          return { ...p, productCode: value, productName, unit, unit_weight, total_weight: qty * unit_weight }
        }),
      )
    } else if (field === "quantity") {
      setProducts((prev) =>
        prev.map((p) => {
          if (p.id !== id) return p
          const qty = Number(value) || 0
          return { ...p, quantity: value, total_weight: qty * p.unit_weight }
        }),
      )
    }
  }

  const getInitials = (name: string) =>
    name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2)

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    const cleanVehicle = vehicleNo.trim()
    if (!cleanVehicle) { toast.error("Vehicle number is required"); return }
    const vErr = getVehicleValidationError(cleanVehicle)
    if (vErr) { setVehicleError(vErr); toast.error(`Invalid vehicle number: ${vErr}`); return }

    if (!bayNumber) { toast.error("Please select a bay"); return }
    if (isAdmin && !assignedSupervisorId) { toast.error("Please assign a supervisor"); return }

    const validProducts = products.filter((p) => p.productCode && Number(p.quantity) > 0)
    if (validProducts.length === 0) { toast.error("Add at least one product with quantity"); return }

    if (!isAdmin && selectedLoaders.length === 0) { toast.error("Please select at least one loader"); return }
    if (!isAdmin && selectedBopts.length === 0) { toast.error("Please select at least one BOPT operator"); return }

    setIsSubmitting(true)
    try {
      const shiftId = typeof window !== "undefined"
        ? (localStorage.getItem("current_shift_id") ? Number(localStorage.getItem("current_shift_id")) : null)
        : null

      const res = await fetch("/api/do-tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskType,
          vehicleNo: cleanVehicle,
          bayNumber,
          shiftId,
          ...(isAdmin && assignedSupervisorId ? { supervisorId: Number(assignedSupervisorId) } : {}),
          products: validProducts.map((p) => ({
            productCode: p.productCode,
            quantity: Number(p.quantity),
          })),
          loaderIds: selectedLoaders.map((l) => l.id),
          boptIds: selectedBopts.map((b) => b.id),
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || "Failed to create DO")
      }

      if (isAdmin) {
        const supName = supervisors.find((s) => String(s.id) === assignedSupervisorId)?.name
        toast.success("DO created & assigned!", {
          description: supName ? `Assigned to ${supName} on Bay ${bayNumber}.` : "Operation added to dashboard.",
        })
        router.push("/dashboard?tab=dos")
      } else {
        toast.success("DO created!", {
          description: "Now start loading each product from the execution screen.",
        })
        router.push(`/task-live/${data.taskId}`)
      }
    } catch (err) {
      toast.error("Failed to create DO", {
        description: err instanceof Error ? err.message : "Unexpected error",
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar />
      <div className="flex-1 flex flex-col min-h-screen bg-gray-50 min-w-0">
        {/* Header */}
        <div className="bg-white border-b border-gray-200 px-4 py-3 flex items-center gap-3 sticky top-0 z-10">
          <Link href={isAdmin ? "/dashboard?tab=dos" : "/dashboard"} className="text-gray-500 hover:text-gray-700">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <Truck className={`h-4 w-4 ${accentText} flex-shrink-0`} />
          <h1 className="text-base font-semibold text-gray-900">
            Create Dispatch Order
          </h1>
          <div className="ml-auto flex flex-col items-end flex-shrink-0">
            <span className="text-[11px] text-gray-400">{isUnload ? "Unloading DO" : "Loading DO"}</span>
            {user?.name && (
              <span className="text-xs font-semibold text-gray-700">{user.name}</span>
            )}
          </div>
        </div>

        {/* Form */}
        <div className="flex-1 overflow-y-auto pb-24 md:pb-8">
          <div className="w-full max-w-lg md:max-w-5xl mx-auto px-3 md:px-6 py-3 md:py-6">
            <form onSubmit={handleSubmit} className="space-y-2.5 md:space-y-0 md:grid md:grid-cols-12 md:gap-5 md:items-start">
              {/* Left Column (Desktop): Operation Type + DO Details + Client + Products */}
              <div className="space-y-2.5 md:space-y-3 md:col-span-7">
              {/* Operation Type Switcher */}
              <div className="grid grid-cols-2 gap-1.5 bg-gray-100 p-1 rounded-lg">
                <button
                  type="button"
                  onClick={() => setTaskType("loading")}
                  className={`py-1.5 text-xs font-semibold rounded-md transition-all ${
                    taskType === "loading"
                      ? "bg-purple-600 text-white shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  Loading
                </button>
                <button
                  type="button"
                  onClick={() => setTaskType("unloading")}
                  className={`py-1.5 text-xs font-semibold rounded-md transition-all ${
                    taskType === "unloading"
                      ? "bg-orange-600 text-white shadow-sm"
                      : "text-gray-600 hover:text-gray-900"
                  }`}
                >
                  Unloading
                </button>
              </div>

              {/* Row 1: Vehicle + Bay */}
              <div className="bg-white border border-gray-200 rounded-lg p-3 space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label htmlFor="vehicleNo" className="text-xs font-medium text-gray-600 mb-1 block">
                      Vehicle No *
                    </Label>
                    <Input
                      id="vehicleNo"
                      value={vehicleNo}
                      onChange={(e) => handleVehicleChange(e.target.value)}
                      placeholder="MH 12 AB 1234"
                      required
                      disabled={isSubmitting}
                      className={`h-9 text-sm ${vehicleError ? "border-red-500 focus-visible:ring-red-400" : ""}`}
                      maxLength={13}
                    />
                    {vehicleError && <p className="text-red-500 text-[10px] mt-0.5 leading-tight">{vehicleError}</p>}
                  </div>

                  <div>
                    <Label htmlFor="bayNumber" className="text-xs font-medium text-gray-600 mb-1 flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-gray-400" /> Bay *
                    </Label>
                    <Select value={bayNumber} onValueChange={setBayNumber} disabled={isSubmitting}>
                      <SelectTrigger id="bayNumber" className="h-9 text-sm">
                        <SelectValue placeholder="Select bay" />
                      </SelectTrigger>
                      <SelectContent>
                        {Array.from({ length: 12 }, (_, i) => String(i + 1)).map((bay) => (
                          <SelectItem key={bay} value={bay}>
                            Bay {bay} {busyBays[bay] ? `(Busy: ${busyBays[bay]})` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {isAdmin && (
                  <div className="pt-1 border-t border-gray-100">
                    <Label htmlFor="supervisorAssign" className="text-xs font-medium text-gray-600 mb-1 flex items-center gap-1">
                      <UserCog className="h-3.5 w-3.5 text-purple-600" /> Assign Supervisor *
                    </Label>
                    <Select value={assignedSupervisorId} onValueChange={setAssignedSupervisorId} disabled={isSubmitting}>
                      <SelectTrigger id="supervisorAssign" className="h-9 text-sm">
                        <SelectValue placeholder="Select loading supervisor" />
                      </SelectTrigger>
                      <SelectContent>
                        {supervisors.map((sup) => (
                          <SelectItem key={sup.id} value={String(sup.id)}>
                            {sup.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              {/* Products */}
              <Section
                title="Products *"
                icon={<Package className="h-3.5 w-3.5" />}
                badge={totalWeightTonnes > 0 ? `${totalWeightTonnes.toFixed(2)} T` : undefined}
                accentClass="text-gray-500"
                defaultOpen={true}
              >
                <div className="mt-1">
                  <table className="w-full text-xs table-fixed">
                    <colgroup>
                      <col className="w-5" />
                      <col />
                      <col className="w-10" />
                      <col className="w-14" />
                      <col className="w-12" />
                      <col className="w-6" />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-gray-200">
                        <th className="text-left py-1.5 pr-1 text-[10px] text-gray-400 font-semibold">#</th>
                        <th className="text-left py-1.5 px-1 text-[10px] text-gray-400 font-semibold">Product</th>
                        <th className="text-center py-1.5 px-1 text-[10px] text-gray-400 font-semibold">Unit</th>
                        <th className="text-center py-1.5 px-1 text-[10px] text-gray-400 font-semibold">Qty</th>
                        <th className="text-right py-1.5 px-1 text-[10px] text-gray-400 font-semibold">Wt(T)</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {products.map((product, index) => (
                        <tr key={product.id} className="border-b border-gray-100 last:border-0">
                          <td className="py-1 pr-1 text-gray-400 text-[10px] tabular-nums">{index + 1}</td>
                          <td className="py-1 px-1">
                            <Select
                              value={product.productCode}
                              onValueChange={(v) => updateProduct(product.id, "productCode", v)}
                              disabled={isSubmitting}
                            >
                              <SelectTrigger className="h-auto min-h-8 text-xs bg-white w-full py-1">
                                {product.productCode ? (
                                  <div className="flex flex-col items-start text-left">
                                    <span className="font-medium text-gray-800 text-xs leading-tight truncate max-w-full">{product.productName}</span>
                                    <span className="text-[9px] text-gray-400 leading-tight">{product.productCode}</span>
                                  </div>
                                ) : (
                                  <span className="text-gray-400 text-xs">Select</span>
                                )}
                              </SelectTrigger>
                              <SelectContent>
                                <div
                                  className="flex items-center gap-1.5 px-2 py-1.5 border-b border-gray-100"
                                  onPointerDown={(e) => e.stopPropagation()}
                                >
                                  <Search className="h-3 w-3 text-gray-400 flex-shrink-0" />
                                  <input
                                    autoFocus
                                    value={productSearch[product.id] ?? ""}
                                    onChange={(e) => setProductSearch((prev) => ({ ...prev, [product.id]: e.target.value }))}
                                    onKeyDown={(e) => e.stopPropagation()}
                                    placeholder="Search product…"
                                    className="w-full text-xs outline-none bg-transparent placeholder:text-gray-400"
                                  />
                                  {productSearch[product.id] && (
                                    <button
                                      type="button"
                                      onClick={() => setProductSearch((prev) => ({ ...prev, [product.id]: "" }))}
                                      className="text-gray-400 hover:text-gray-600"
                                    >
                                      <X className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                                <div className="max-h-52 overflow-y-auto">
                                  {productOptions
                                    .filter((opt) => {
                                      const q = (productSearch[product.id] ?? "").toLowerCase()
                                      return !q || opt.label.toLowerCase().includes(q)
                                    })
                                    .map((opt) => (
                                      <SelectItem key={opt.value} value={opt.value} className="text-xs">
                                        {opt.label}
                                      </SelectItem>
                                    ))}
                                </div>
                              </SelectContent>
                            </Select>
                          </td>
                          <td className="py-1 px-1 text-center text-[10px] text-gray-500">
                            {product.unit || "—"}
                          </td>
                          <td className="py-1 px-1">
                            <Input
                              type="number"
                              min="1"
                              value={product.quantity}
                              onChange={(e) => updateProduct(product.id, "quantity", e.target.value)}
                              placeholder="0"
                              disabled={isSubmitting}
                              className="h-8 text-xs text-center px-1"
                            />
                          </td>
                          <td className="py-1 px-1 text-right font-mono text-[11px] text-gray-700">
                            {(product.total_weight / 1000).toFixed(2)}
                          </td>
                          <td className="py-1 pl-1 text-center">
                            {products.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeProductRow(product.id)}
                                disabled={isSubmitting}
                                className="text-red-400 hover:text-red-600 rounded-full p-0.5"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addProductRow}
                  disabled={isSubmitting}
                  className="mt-2 w-full h-8 border-dashed border-gray-300 text-gray-500 text-xs"
                >
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add Product
                </Button>
              </Section>
              </div>

              {/* Right Column (Desktop): Loaders + BOPT + Summary & Submit */}
              <div className="space-y-2.5 md:space-y-3 md:col-span-5 md:sticky md:top-20">
              {/* Loaders */}
              <Section
                title={isAdmin ? "Loaders (Optional — supervisor can choose on start)" : "Loaders *"}
                icon={<Users className="h-3.5 w-3.5" />}
                badge={selectedLoaders.length > 0 ? String(selectedLoaders.length) : undefined}
                accentClass="text-gray-500"
                defaultOpen={true}
              >
                {selectedLoaders.length > 0 && (
                  <div className="flex flex-wrap gap-1 mb-2 pt-1">
                    {selectedLoaders.map((loader) => (
                      <span key={loader.id} className={`inline-flex items-center gap-1 border text-[10px] font-medium px-2 py-0.5 rounded-full ${accentChip}`}>
                        {loader.name}
                        <button
                          type="button"
                          onClick={() => setSelectedLoaders((prev) => prev.filter((l) => l.id !== loader.id))}
                          disabled={isSubmitting}
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-1.5">
                  {showLoaderSelector ? (
                    <>
                      <div className="relative flex-1">
                        <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-gray-400" />
                        <Input
                          type="text"
                          placeholder="Search loaders…"
                          value={loaderSearch}
                          onChange={(e) => setLoaderSearch(e.target.value)}
                          className="h-7 pl-6 pr-2 text-xs bg-gray-50 border-gray-200"
                          autoFocus
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => { setShowLoaderSelector(false); setLoaderSearch("") }}
                        className="h-7 w-7 flex items-center justify-center rounded border border-gray-200 text-gray-400"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => { setShowLoaderSelector(true); setShowBoptSelector(false) }}
                      disabled={isSubmitting || loadersLoading}
                      className="w-full h-7 border-dashed text-[10px] border-gray-300 text-gray-500"
                    >
                      <Plus className="h-3 w-3 mr-1" />
                      {selectedLoaders.length === 0 ? "Add Loader" : "Add More"}
                    </Button>
                  )}
                </div>

                {showLoaderSelector && (
                  <div className="mt-1.5 border border-gray-100 rounded-lg bg-gray-50 p-1.5 max-h-40 overflow-y-auto">
                    {loadersLoading ? (
                      <p className="text-[10px] text-gray-400 text-center py-2">Loading…</p>
                    ) : loaders
                      .filter((l) => !selectedLoaders.find((sl) => sl.id === l.id))
                      .filter((l) => l.name.toLowerCase().includes(loaderSearch.toLowerCase())).length === 0 ? (
                      <p className="text-[10px] text-gray-400 text-center py-2">No available loaders found</p>
                    ) : (
                      <div className="grid grid-cols-2 gap-1">
                        {loaders
                          .filter((l) => !selectedLoaders.find((sl) => sl.id === l.id))
                          .filter((l) => l.name.toLowerCase().includes(loaderSearch.toLowerCase()))
                          .map((loader) => (
                            <button
                              key={loader.id}
                              type="button"
                              onClick={() => {
                                setSelectedLoaders((prev) => [...prev, loader])
                                setShowLoaderSelector(false)
                                setLoaderSearch("")
                              }}
                              className="flex items-center gap-1.5 px-2 py-1.5 bg-white hover:bg-gray-100 border border-gray-100 rounded-lg text-left"
                            >
                              <span className="h-5 w-5 rounded-full bg-gray-100 text-gray-700 text-[9px] font-bold flex items-center justify-center flex-shrink-0">
                                {getInitials(loader.name)}
                              </span>
                              <span className="text-[11px] font-medium text-gray-700 truncate">{loader.name}</span>
                            </button>
                          ))}
                      </div>
                    )}
                  </div>
                )}
              </Section>

              {/* BOPT Operators */}
              <Section
                title={isAdmin ? "BOPT Operator (Optional)" : "BOPT Operator *"}
                icon={<HardHat className="h-3.5 w-3.5" />}
                badge={selectedBopts.length > 0 ? String(selectedBopts.length) : undefined}
                accentClass="text-amber-500"
                defaultOpen={true}
              >
                {selectedBopts.length > 0 && (
                  <div className="flex flex-wrap gap-1 mb-2 pt-1">
                    {selectedBopts.map((bopt) => (
                      <span key={bopt.id} className="inline-flex items-center gap-1 bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-medium px-2 py-0.5 rounded-full">
                        {bopt.name}
                        <button
                          type="button"
                          onClick={() => setSelectedBopts((prev) => prev.filter((b) => b.id !== bopt.id))}
                          disabled={isSubmitting}
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-1.5">
                  {showBoptSelector ? (
                    <>
                      <div className="relative flex-1">
                        <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-gray-400" />
                        <Input
                          type="text"
                          placeholder="Search BOPT operators…"
                          value={boptSearch}
                          onChange={(e) => setBoptSearch(e.target.value)}
                          className="h-7 pl-6 pr-2 text-xs bg-gray-50 border-gray-200"
                          autoFocus
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => { setShowBoptSelector(false); setBoptSearch("") }}
                        className="h-7 w-7 flex items-center justify-center rounded border border-gray-200 text-gray-400"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => { setShowBoptSelector(true); setShowLoaderSelector(false) }}
                      disabled={isSubmitting || boptsLoading}
                      className="w-full h-7 border-dashed text-[10px] border-gray-300 text-gray-500"
                    >
                      <Plus className="h-3 w-3 mr-1" />
                      {selectedBopts.length === 0 ? "Add BOPT Operator" : "Add More"}
                    </Button>
                  )}
                </div>

                {showBoptSelector && (
                  <div className="mt-1.5 border border-gray-100 rounded-lg bg-gray-50 p-1.5 max-h-40 overflow-y-auto">
                    {boptsLoading ? (
                      <p className="text-[10px] text-gray-400 text-center py-2">Loading…</p>
                    ) : bopts
                      .filter((b) => !selectedBopts.find((sb) => sb.id === b.id))
                      .filter((b) => b.name.toLowerCase().includes(boptSearch.toLowerCase())).length === 0 ? (
                      <p className="text-[10px] text-gray-400 text-center py-2">No BOPT operators found</p>
                    ) : (
                      <div className="grid grid-cols-2 gap-1">
                        {bopts
                          .filter((b) => !selectedBopts.find((sb) => sb.id === b.id))
                          .filter((b) => b.name.toLowerCase().includes(boptSearch.toLowerCase()))
                          .map((bopt) => (
                            <button
                              key={bopt.id}
                              type="button"
                              onClick={() => {
                                setSelectedBopts((prev) => [...prev, bopt])
                                setShowBoptSelector(false)
                                setBoptSearch("")
                              }}
                              className="flex items-center gap-1.5 px-2 py-1.5 bg-white hover:bg-amber-50 border border-gray-100 rounded-lg text-left"
                            >
                              <span className="h-5 w-5 rounded-full bg-amber-100 text-amber-700 text-[9px] font-bold flex items-center justify-center flex-shrink-0">
                                {getInitials(bopt.name)}
                              </span>
                              <span className="text-[11px] font-medium text-gray-700 truncate">{bopt.name}</span>
                            </button>
                          ))}
                      </div>
                    )}
                  </div>
                )}
              </Section>

              {/* Desktop Live DO Summary */}
              <div className="hidden md:block bg-white border border-gray-200 rounded-lg p-3.5 space-y-2 text-xs">
                <p className="font-bold text-gray-800">Dispatch Summary</p>
                <div className="grid grid-cols-2 gap-y-1.5 text-gray-600">
                  <span>Operation:</span>
                  <span className="font-semibold text-gray-900 text-right">{isUnload ? "Unloading DO" : "Loading DO"}</span>
                  {isAdmin && (
                    <>
                      <span>Supervisor:</span>
                      <span className="font-semibold text-gray-900 text-right">
                        {supervisors.find((s) => String(s.id) === assignedSupervisorId)?.name || "Unassigned"}
                      </span>
                    </>
                  )}
                  <span>Bay / Vehicle:</span>
                  <span className="font-semibold text-gray-900 text-right">
                    {bayNumber ? `Bay ${bayNumber}` : "—"} · {vehicleNo || "—"}
                  </span>
                  <span>Total Weight:</span>
                  <span className="font-bold text-purple-700 text-right">{totalWeightTonnes.toFixed(2)} T</span>
                  <span>Team:</span>
                  <span className="font-semibold text-gray-900 text-right">
                    {selectedLoaders.length} Loaders · {selectedBopts.length} BOPT
                  </span>
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1 h-10 text-sm"
                  onClick={() => router.push(isAdmin ? "/dashboard?tab=dos" : "/dashboard")}
                  disabled={isSubmitting}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  className={`flex-[2] h-10 text-sm text-white font-semibold ${accentBtn}`}
                  disabled={isSubmitting || !!vehicleError}
                >
                  {isSubmitting ? (
                    <span className="flex items-center gap-2">
                      <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white" />
                      Creating DO…
                    </span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <Play className="h-4 w-4" />
                      {isAdmin ? "Create & Assign DO" : `Create DO & Start ${isUnload ? "Unloading" : "Loading"}`}
                    </span>
                  )}
                </Button>
              </div>
              </div>
            </form>
          </div>
        </div>

        {!isAdmin && <LoadingSupervisorNav activeTab={isUnload ? "unloading" : "loading"} />}
      </div>
    </div>
  )
}

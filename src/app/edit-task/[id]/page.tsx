"use client"

import { useEffect, useState, Suspense } from "react"
import { useRouter, useParams } from "next/navigation"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import {
  ArrowLeft, Truck, MapPin, Clock, Timer, Package, Users, HardHat,
  Plus, Trash2, Search, Loader2, CheckCircle, Save,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "sonner"
import { useUser } from "@/lib/user-context"
import { formatVehicleNumber, getVehicleValidationError } from "@/utils/vehicle-validation"
import Sidebar from "@/components/sidebar"
import { getOperationalDate } from "@/lib/utils"

// ─── Types ────────────────────────────────────────────────────────────────────
interface ProductOption { value: string; label: string; name: string; unit: string; unit_weight: number }
interface ProductRow {
  id: number; productId: number; productCode: string; productName: string
  quantity: string; unit: string; unit_weight: number; total_weight: number
}
interface Person { id: number; name: string }

// ─── Helpers ──────────────────────────────────────────────────────────────────
const calcTimeTaken = (sd: string, st: string, ed: string, et: string): string => {
  if (!sd || !st || !ed || !et) return "0h 00m"
  const start = new Date(`${sd}T${st}:00+05:30`)
  const end   = new Date(`${ed}T${et}:00+05:30`)
  const ms = end.getTime() - start.getTime()
  if (ms <= 0) return "0h 00m"
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  return `${h}h ${String(m).padStart(2, "0")}m`
}

// Extract HH:MM from an ISO string (handles +05:30 and Z formats)
function timeFrom(iso: string | null): string {
  if (!iso) return ""
  // If no timezone suffix, treat as IST
  const ts = iso.includes("+") || iso.endsWith("Z") ? iso : iso + "+05:30"
  const d = new Date(ts)
  // toLocaleString gives local browser time — but we want IST
  const istStr = d.toLocaleString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false })
  // "HH:MM"
  return istStr.replace(",", "").trim()
}

function dateFrom(iso: string | null): string {
  if (!iso) return ""
  // If no timezone, treat as IST, slice gives local date in the ISO string
  if (!iso.includes("+") && !iso.endsWith("Z")) return iso.slice(0, 10)
  // UTC timestamp → IST date
  const d = new Date(iso)
  return d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) // "YYYY-MM-DD"
}

// ─── Main Component ───────────────────────────────────────────────────────────
function EditTaskInner() {
  const router = useRouter()
  const params = useParams()
  const taskId = params?.id as string
  const supabase = createClientComponentClient()
  const { user, isAdmin } = useUser()

  // ── Caller identity (resolved from DB) ──────────────────────────────────────
  const [callerDbId, setCallerDbId] = useState<number | null>(null)
  const callerRole = user?.role ?? ""

  useEffect(() => {
    if (!user) return
    supabase.from("users").select("id").eq("auth_id", user.id).single().then(({ data }) => {
      if (data) setCallerDbId(data.id)
    })
  }, [user, supabase])

  const [initialLoading, setInitialLoading] = useState(true)
  const [canEdit, setCanEdit] = useState(false)
  const [isUnloading, setIsUnloading] = useState(false)
  const [submissionId, setSubmissionId] = useState<number | null>(null)
  const [accessError, setAccessError] = useState("")

  // ── Form state ───────────────────────────────────────────────────────────────
  const [vehicleNo, setVehicleNo] = useState("")
  const [vehicleError, setVehicleError] = useState("")
  const [bayNumber, setBayNumber] = useState("")
  const [startDate, setStartDate] = useState("")
  const [startTime, setStartTime] = useState("")
  const [endDate, setEndDate] = useState("")
  const [endTime, setEndTime] = useState("")

  const [productOptions, setProductOptions] = useState<ProductOption[]>([])
  const [products, setProducts] = useState<ProductRow[]>([])

  const [allLoaders, setAllLoaders] = useState<Person[]>([])
  const [allBopts,   setAllBopts]   = useState<Person[]>([])
  const [selectedLoaders, setSelectedLoaders] = useState<Person[]>([])
  const [selectedBopts,   setSelectedBopts]   = useState<Person[]>([])
  const [loaderSearch, setLoaderSearch] = useState("")
  const [boptSearch,   setBoptSearch]   = useState("")
  const [productSearch, setProductSearch] = useState<Record<number, string>>({})
  const [showLoaders, setShowLoaders] = useState(false)
  const [showBopts,   setShowBopts]   = useState(false)

  const [isSaving, setIsSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  // ── Date/time cross-field validation ─────────────────────────────────────────
  const dateTimeError: string = (() => {
    if (!startDate || !startTime || !endDate || !endTime) return ""
    const start = new Date(`${startDate}T${startTime}:00`)
    const end   = new Date(`${endDate}T${endTime}:00`)
    return end <= start ? "End Date & Time must be later than Start Date & Time." : ""
  })()

  const timeTaken = calcTimeTaken(startDate, startTime, endDate, endTime)

  // ── Load reference data (products, loaders, BOPTs) ──────────────────────────
  useEffect(() => {
    supabase.from("product").select("id, product_code, name, unit, unit_weight").order("name")
      .then(({ data }) => setProductOptions((data ?? []).map((p: any) => ({
        value: p.product_code, label: `${p.product_code} - ${p.name}`,
        name: p.name, unit: p.unit ?? "", unit_weight: p.unit_weight ?? 0,
      }))))
    supabase.from("loaders").select("id, name").eq("is_active", true).order("name")
      .then(({ data }) => setAllLoaders(data ?? []))
    supabase.from("bopts").select("id, name").eq("is_active", true).order("name")
      .then(({ data }) => setAllBopts(data ?? []))
  }, [supabase])

  // ── Load task once we know callerDbId ────────────────────────────────────────
  useEffect(() => {
    // Wait until we have the caller's identity before hitting the API
    if (!taskId || callerDbId === null) return
    ;(async () => {
      try {
        const res = await fetch(
          `/api/tickets/${taskId}?callerId=${callerDbId}&callerRole=${encodeURIComponent(callerRole)}`
        )
        if (!res.ok) {
          const err = await res.json()
          setAccessError(err.error || "Cannot load task")
          setInitialLoading(false)
          return
        }

        const { task, canEdit: ce } = await res.json()
        setCanEdit(ce)

        // Task type
        const desc = task.description as string | null
        const unload = typeof desc === "string" && desc.startsWith("UNLOADING:")
        setIsUnloading(unload)
        setVehicleNo(unload ? (desc ?? "").replace(/^UNLOADING:/, "") : (desc ?? ""))
        setBayNumber(String(task.bay_number ?? ""))

        // Dates / times
        const startISO = task.planned_start_time as string | null
        const sub      = (task.loading_task_submissions as any[])?.[0]
        const endISO   = (sub?.submit_time as string | null) || (task.planned_end_time as string | null)

        setStartDate(task.loading_date ?? dateFrom(startISO))
        setStartTime(timeFrom(startISO))
        setEndDate(dateFrom(endISO) || task.loading_date || "")
        setEndTime(timeFrom(endISO))
        if (sub) setSubmissionId(Number(sub.id))

        // Products
        const subProds: any[] = sub?.loading_task_submission_products ?? []
        if (subProds.length > 0) {
          setProducts(subProds.map((sp, i) => {
            const prod = Array.isArray(sp.product) ? sp.product[0] : sp.product
            const qty  = Number(sp.quantity) || 0
            const uw   = Number(prod?.unit_weight) || 0
            return {
              id: i + 1, productId: Number(prod?.id) || 0,
              productCode: prod?.product_code ?? "", productName: prod?.name ?? "",
              quantity: String(qty), unit: prod?.unit ?? "",
              unit_weight: uw, total_weight: uw * qty,
            }
          }))
        } else {
          setProducts([{ id: 1, productId: 0, productCode: "", productName: "", quantity: "", unit: "", unit_weight: 0, total_weight: 0 }])
        }

        // Loaders
        const lAssign: any[] = task.loading_task_assignments ?? []
        setSelectedLoaders(lAssign.map((a: any) => {
          const l = Array.isArray(a.loaders) ? a.loaders[0] : a.loaders
          return { id: Number(l?.id), name: String(l?.name ?? "") }
        }).filter((l: Person) => l.id > 0))

        // BOPTs
        const bAssign: any[] = task.loading_task_bopt_assignments ?? []
        setSelectedBopts(bAssign.map((a: any) => {
          const b = Array.isArray(a.bopts) ? a.bopts[0] : a.bopts
          return { id: Number(b?.id), name: String(b?.name ?? "") }
        }).filter((b: Person) => b.id > 0))

      } catch (e) {
        setAccessError("Failed to load task data")
      } finally {
        setInitialLoading(false)
      }
    })()
  }, [taskId, callerDbId, callerRole])

  // ── Product helpers ──────────────────────────────────────────────────────────
  const addProductRow = () => {
    const newId = Math.max(0, ...products.map(p => p.id)) + 1
    setProducts(prev => [...prev, { id: newId, productId: 0, productCode: "", productName: "", quantity: "", unit: "", unit_weight: 0, total_weight: 0 }])
  }

  const removeProductRow = (id: number) => {
    if (products.length > 1) setProducts(prev => prev.filter(p => p.id !== id))
  }

  const updateProduct = (id: number, field: "productCode" | "quantity", value: string) => {
    setProducts(prev => prev.map(p => {
      if (p.id !== id) return p
      if (field === "productCode") {
        const sel = productOptions.find(o => o.value === value)
        const qty = Number(p.quantity) || 0
        setProductSearch(prev => ({ ...prev, [id]: "" }))
        return {
          ...p, productCode: value,
          productName: sel?.name ?? "", unit: sel?.unit ?? "",
          unit_weight: sel?.unit_weight ?? 0,
          total_weight: qty * (sel?.unit_weight ?? 0),
        }
      }
      const qty = Number(value) || 0
      return { ...p, quantity: value, total_weight: qty * p.unit_weight }
    }))
  }

  // ── Save ─────────────────────────────────────────────────────────────────────
  const handleSave = async () => {
    // ── Auth guard ─────────────────────────────────────────────────────────
    if (!user) {
      toast.error("Session expired. Please log in again.")
      router.replace("/")
      return
    }
    if (callerDbId === null) {
      toast.error("Your session is still loading. Please wait a moment and try again.")
      return
    }

    const cleanVehicle = vehicleNo.trim()
    if (!cleanVehicle) { toast.error("Vehicle number is required"); return }
    const vErr = getVehicleValidationError(cleanVehicle)
    if (vErr) { setVehicleError(vErr); toast.error(`Invalid vehicle: ${vErr}`); return }
    if (!bayNumber) { toast.error("Please select a bay"); return }

    const validProducts = products.filter(p => p.productCode && p.quantity)
    if (!validProducts.length) { toast.error("Add at least one product"); return }
    if (!startDate || !startTime || !endDate || !endTime) { toast.error("Fill in all dates and times"); return }
    if (dateTimeError) { toast.error(dateTimeError); return }
    if (selectedLoaders.length === 0) { toast.error("Please select at least one loader"); return }
    if (selectedBopts.length === 0) { toast.error("Please select at least one BOPT operator"); return }

    const startIST  = `${startDate}T${startTime}:00`
    const endIST    = `${endDate}T${endTime}:00`
    const submitUTC = new Date(`${endDate}T${endTime}:00+05:30`).toISOString()

    const totalWtT       = validProducts.reduce((s, p) => s + p.total_weight, 0) / 1000
    const productSummary = validProducts.map(p => `${p.productName || p.productCode} ×${p.quantity} ${p.unit} (${(p.total_weight / 1000).toFixed(2)}T)`).join(", ")
    const remark = `Vehicle: ${cleanVehicle} | Bay: ${bayNumber} | Weight: ${totalWtT.toFixed(2)} T | Loaders: ${selectedLoaders.map(l => l.name).join(", ") || "None"} | BOPT: ${selectedBopts.map(b => b.name).join(", ") || "None"} | Products: ${productSummary}`

    // Resolve product_ids
    const productCodes = validProducts.map(p => p.productCode)
    const { data: prodRows } = await supabase.from("product").select("id, product_code").in("product_code", productCodes)
    const codeToId: Record<string, number> = Object.fromEntries((prodRows ?? []).map((r: any) => [r.product_code, r.id]))
    const productsPayload = validProducts
      .map(p => ({ product_id: codeToId[p.productCode], quantity: Number(p.quantity) }))
      .filter(p => p.product_id)

    setIsSaving(true)
    try {
      const res = await fetch(`/api/tickets/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          callerDbId,
          callerRole,
          description: isUnloading ? `UNLOADING:${cleanVehicle}` : cleanVehicle,
          bay_number: bayNumber,
          loading_date: getOperationalDate(startDate, startTime),
          planned_start_time: startIST,
          planned_end_time: endIST,
          submit_time: submitUTC,
          remark,
          products: productsPayload,
          loader_ids: selectedLoaders.map(l => l.id),
          bopt_ids:   selectedBopts.map(b => b.id),
          submission_id: submissionId,
        }),
      })

      if (!res.ok) {
        const err = await res.json()
        toast.error(err.error || "Save failed")
        return
      }

      setSaved(true)
      toast.success("Ticket updated successfully!")
      setTimeout(() => router.push(`/simple-task-detail/${taskId}`), 1200)
    } catch {
      toast.error("Unexpected error while saving")
    } finally {
      setIsSaving(false)
    }
  }

  // ── Render states ─────────────────────────────────────────────────────────────
  const accentBg      = isUnloading ? "bg-orange-600"      : "bg-purple-600"
  const label         = isUnloading ? "Unloading"           : "Loading"

  // Still resolving identity
  if (callerDbId === null || initialLoading) {
    return (
      <div className="flex min-h-screen bg-gray-50">
        <Sidebar />
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
        </div>
      </div>
    )
  }

  // Access error (forbidden / not found)
  if (accessError) {
    return (
      <div className="flex min-h-screen bg-gray-50">
        <Sidebar />
        <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
          <div className="h-14 w-14 rounded-full bg-red-100 flex items-center justify-center">
            <Clock className="h-7 w-7 text-red-500" />
          </div>
          <p className="text-base font-bold text-gray-900">Cannot Edit Ticket</p>
          <p className="text-sm text-gray-500 max-w-xs">{accessError}</p>
          <Button variant="outline" onClick={() => router.back()} className="mt-2">
            <ArrowLeft className="h-4 w-4 mr-2" /> Go Back
          </Button>
        </div>
      </div>
    )
  }

  // Window expired
  if (!canEdit) {
    return (
      <div className="flex min-h-screen bg-gray-50">
        <Sidebar />
        <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
          <div className="h-14 w-14 rounded-full bg-amber-100 flex items-center justify-center">
            <Clock className="h-7 w-7 text-amber-500" />
          </div>
          <p className="text-base font-bold text-gray-900">Edit Window Closed</p>
          <p className="text-sm text-gray-500 max-w-xs">
            Tickets can only be edited within 24 hours of creation.
            {!isAdmin && " Contact an admin to edit older tickets."}
          </p>
          <Button variant="outline" onClick={() => router.back()} className="mt-2">
            <ArrowLeft className="h-4 w-4 mr-2" /> Go Back
          </Button>
        </div>
      </div>
    )
  }

  // ── Form ──────────────────────────────────────────────────────────────────────
  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar />
      <div className="flex-1 flex flex-col min-h-screen min-w-0">

        {/* Header */}
        <div className="bg-white border-b border-gray-200 px-4 py-3 flex items-center gap-3 sticky top-0 z-10">
          <button onClick={() => router.back()} className="text-gray-500 hover:text-gray-700">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <Truck className={`h-4 w-4 ${isUnloading ? "text-orange-600" : "text-purple-600"} flex-shrink-0`} />
          <h1 className="text-base font-semibold text-gray-900">Edit {label} Task</h1>
          {!isAdmin && (
            <span className="ml-auto text-[10px] bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full font-semibold flex-shrink-0">
              Editable for 24h only
            </span>
          )}
        </div>

        {/* Scrollable form body */}
        <div className="flex-1 overflow-y-auto pb-28 md:pb-8">
          <div className="w-full max-w-lg mx-auto px-3 py-3 space-y-2.5">

            {/* Vehicle + Bay */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs font-medium text-gray-600 mb-1 block">Vehicle No *</Label>
                <Input
                  value={vehicleNo}
                  onChange={e => {
                    const f = formatVehicleNumber(e.target.value)
                    setVehicleError(getVehicleValidationError(f))
                    setVehicleNo(f)
                  }}
                  placeholder="MH 12 AB 1234"
                  className={`h-9 text-sm ${vehicleError ? "border-red-500" : ""}`}
                  maxLength={13}
                />
                {vehicleError && <p className="text-red-500 text-[10px] mt-0.5">{vehicleError}</p>}
              </div>
              <div>
                <Label className="text-xs font-medium text-gray-600 mb-1 flex items-center gap-1">
                  <MapPin className="h-3 w-3 text-gray-400" /> Bay *
                </Label>
                <Select value={bayNumber} onValueChange={setBayNumber}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Select bay" /></SelectTrigger>
                  <SelectContent>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map(bay => (
                      <SelectItem key={bay} value={String(bay)}>Bay {bay}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Date & Time */}
            <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2.5 flex items-center justify-between border-b border-gray-100">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
                  <Clock className={`h-3.5 w-3.5 ${isUnloading ? "text-orange-500" : "text-purple-500"}`} />
                  {label} Date &amp; Time
                </span>
                <span className="flex items-center gap-1.5">
                  <Timer className="h-3.5 w-3.5 text-gray-400" />
                  <span className="text-[10px] text-gray-500">Time Taken</span>
                  <span className={`${accentBg} text-white text-[11px] font-bold px-2 py-0.5 rounded-full`}>{timeTaken}</span>
                </span>
              </div>
              <div className="px-3 py-2.5 space-y-2">
                <div className="grid grid-cols-[auto_1fr_1fr] gap-2 items-center">
                  <span className="text-xs font-semibold text-gray-500 w-8">Start</span>
                  <Input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="h-9 text-xs px-2" />
                  <Input type="time" value={startTime} onChange={e => setStartTime(e.target.value)} className="h-9 text-xs px-2" />
                </div>
                <div className="grid grid-cols-[auto_1fr_1fr] gap-2 items-center">
                  <span className="text-xs font-semibold text-gray-500 w-8">End</span>
                  <Input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className={`h-9 text-xs px-2 ${dateTimeError ? "border-red-500 focus-visible:ring-red-400" : ""}`} />
                  <Input type="time" value={endTime} onChange={e => setEndTime(e.target.value)} className={`h-9 text-xs px-2 ${dateTimeError ? "border-red-500 focus-visible:ring-red-400" : ""}`} />
                </div>
                {dateTimeError && (
                  <p className="text-red-500 text-[11px] mt-0.5 flex items-center gap-1">
                    <span>⚠</span> {dateTimeError}
                  </p>
                )}
              </div>
            </div>

            {/* Products */}
            <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2.5 flex items-center justify-between border-b border-gray-100">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
                  <Package className="h-3.5 w-3.5 text-gray-400" /> Products
                </span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${isUnloading ? "bg-orange-100 text-orange-700" : "bg-purple-100 text-purple-700"}`}>
                  {(products.reduce((s, p) => s + p.total_weight, 0) / 1000).toFixed(2)} T
                </span>
              </div>
              <div className="px-3 py-2 space-y-2">
                {products.map((p, i) => (
                  <div key={p.id} className="grid grid-cols-[1fr_80px_28px] gap-1.5 items-end">
                    <div>
                      {i === 0 && <p className="text-[10px] text-gray-400 mb-0.5">Product</p>}
                      <Select value={p.productCode} onValueChange={v => updateProduct(p.id, "productCode", v)}>
                        <SelectTrigger className="h-8 text-xs">
                          {p.productCode ? (
                            <div className="flex flex-col items-start text-left">
                              <span className="font-medium text-gray-800 text-xs leading-tight truncate max-w-full">{p.productName}</span>
                              <span className="text-[9px] text-gray-400 leading-tight">{p.productCode}</span>
                            </div>
                          ) : (
                            <span className="text-gray-400 text-xs">Select product</span>
                          )}
                        </SelectTrigger>
                        <SelectContent>
                          {/* Search bar */}
                          <div
                            className="flex items-center gap-1.5 px-2 py-1.5 border-b border-gray-100"
                            onPointerDown={(e) => e.stopPropagation()}
                          >
                            <Search className="h-3 w-3 text-gray-400 flex-shrink-0" />
                            <input
                              autoFocus
                              value={productSearch[p.id] ?? ""}
                              onChange={(e) =>
                                setProductSearch((prev) => ({ ...prev, [p.id]: e.target.value }))
                              }
                              onKeyDown={(e) => e.stopPropagation()}
                              placeholder="Search products…"
                              className="text-xs outline-none bg-transparent flex-1 placeholder:text-gray-400"
                            />
                          </div>
                          {productOptions
                            .filter((o) => {
                              const q = (productSearch[p.id] ?? "").toLowerCase()
                              return !q || o.name.toLowerCase().includes(q) || o.value.toLowerCase().includes(q)
                            })
                            .map(o => (
                              <SelectItem key={o.value} value={o.value}>
                                <span className="font-semibold">{o.name}</span>
                                <span className="text-gray-400 text-[10px] ml-1">{o.value}</span>
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      {i === 0 && <p className="text-[10px] text-gray-400 mb-0.5">Qty {p.unit ? `(${p.unit})` : ""}</p>}
                      <Input
                        type="number" min="0" value={p.quantity}
                        onChange={e => updateProduct(p.id, "quantity", e.target.value)}
                        placeholder="0" className="h-8 text-xs px-2"
                      />
                    </div>
                    <div>
                      {i === 0 && <div className="h-[18px]" />}
                      <button type="button" onClick={() => removeProductRow(p.id)}
                        className="h-8 w-8 flex items-center justify-center rounded-md border border-gray-200 text-red-400 hover:bg-red-50 hover:text-red-600 transition-colors">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                <button type="button" onClick={addProductRow}
                  className="w-full flex items-center justify-center gap-1 text-xs text-gray-500 hover:text-gray-700 border border-dashed border-gray-200 rounded-md py-1.5 hover:border-gray-300 transition-colors">
                  <Plus className="h-3.5 w-3.5" /> Add product
                </button>
              </div>
            </div>

            {/* Loaders */}
            <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2.5 flex items-center justify-between border-b border-gray-100">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
                  <Users className="h-3.5 w-3.5 text-gray-400" /> Loaders
                  {selectedLoaders.length > 0 && (
                    <span className="bg-purple-100 text-purple-700 text-[10px] font-bold px-1.5 py-0.5 rounded-full">{selectedLoaders.length}</span>
                  )}
                </span>
                <button type="button" onClick={() => setShowLoaders(v => !v)}
                  className="flex items-center gap-1 text-xs text-purple-600 hover:text-purple-800 font-medium">
                  <Plus className="h-3.5 w-3.5" /> {showLoaders ? "Close" : "Add"}
                </button>
              </div>
              <div className="px-3 py-2 space-y-2">
                {showLoaders && (
                  <div className="border border-gray-200 rounded-lg overflow-hidden">
                    <div className="px-2 py-1.5 border-b border-gray-100">
                      <div className="flex items-center gap-1.5 bg-gray-50 rounded-md px-2 py-1">
                        <Search className="h-3 w-3 text-gray-400 flex-shrink-0" />
                        <input value={loaderSearch} onChange={e => setLoaderSearch(e.target.value)}
                          placeholder="Search loaders…" className="text-xs bg-transparent outline-none flex-1" />
                      </div>
                    </div>
                    <div className="max-h-36 overflow-y-auto divide-y divide-gray-50">
                      {allLoaders
                        .filter(l => l.name.toLowerCase().includes(loaderSearch.toLowerCase()) && !selectedLoaders.find(s => s.id === l.id))
                        .map(l => (
                          <button key={l.id} type="button"
                            onClick={() => { setSelectedLoaders(prev => [...prev, l]); setShowLoaders(false) }}
                            className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-gray-50 transition-colors">
                            <div className="h-6 w-6 rounded-full bg-purple-100 flex items-center justify-center flex-shrink-0">
                              <span className="text-[9px] font-black text-purple-700">
                                {l.name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2)}
                              </span>
                            </div>
                            <p className="text-xs font-medium text-gray-800">{l.name}</p>
                          </button>
                        ))}
                    </div>
                  </div>
                )}
                {selectedLoaders.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedLoaders.map(l => (
                      <span key={l.id} className="flex items-center gap-1 bg-purple-50 text-purple-800 text-xs font-medium px-2.5 py-1 rounded-full border border-purple-100">
                        {l.name}
                        <button type="button" onClick={() => setSelectedLoaders(prev => prev.filter(x => x.id !== l.id))}
                          className="ml-0.5 text-purple-400 hover:text-purple-700 text-sm leading-none">×</button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-gray-400 italic py-0.5">No loaders selected</p>
                )}
              </div>
            </div>

            {/* BOPTs */}
            <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2.5 flex items-center justify-between border-b border-gray-100">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
                  <HardHat className="h-3.5 w-3.5 text-gray-400" /> BOPT Operators
                  {selectedBopts.length > 0 && (
                    <span className="bg-amber-100 text-amber-700 text-[10px] font-bold px-1.5 py-0.5 rounded-full">{selectedBopts.length}</span>
                  )}
                </span>
                <button type="button" onClick={() => setShowBopts(v => !v)}
                  className="flex items-center gap-1 text-xs text-amber-600 hover:text-amber-800 font-medium">
                  <Plus className="h-3.5 w-3.5" /> {showBopts ? "Close" : "Add"}
                </button>
              </div>
              <div className="px-3 py-2 space-y-2">
                {showBopts && (
                  <div className="border border-gray-200 rounded-lg overflow-hidden">
                    <div className="px-2 py-1.5 border-b border-gray-100">
                      <div className="flex items-center gap-1.5 bg-gray-50 rounded-md px-2 py-1">
                        <Search className="h-3 w-3 text-gray-400 flex-shrink-0" />
                        <input value={boptSearch} onChange={e => setBoptSearch(e.target.value)}
                          placeholder="Search BOPT…" className="text-xs bg-transparent outline-none flex-1" />
                      </div>
                    </div>
                    <div className="max-h-36 overflow-y-auto divide-y divide-gray-50">
                      {allBopts
                        .filter(b => b.name.toLowerCase().includes(boptSearch.toLowerCase()) && !selectedBopts.find(s => s.id === b.id))
                        .map(b => (
                          <button key={b.id} type="button"
                            onClick={() => { setSelectedBopts(prev => [...prev, b]); setShowBopts(false) }}
                            className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-gray-50 transition-colors">
                            <div className="h-6 w-6 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                              <span className="text-[9px] font-black text-amber-700">
                                {b.name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2)}
                              </span>
                            </div>
                            <p className="text-xs font-medium text-gray-800">{b.name}</p>
                          </button>
                        ))}
                    </div>
                  </div>
                )}
                {selectedBopts.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedBopts.map(b => (
                      <span key={b.id} className="flex items-center gap-1 bg-amber-50 text-amber-800 text-xs font-medium px-2.5 py-1 rounded-full border border-amber-100">
                        {b.name}
                        <button type="button" onClick={() => setSelectedBopts(prev => prev.filter(x => x.id !== b.id))}
                          className="ml-0.5 text-amber-400 hover:text-amber-700 text-sm leading-none">×</button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-gray-400 italic py-0.5">No BOPT operators selected</p>
                )}
              </div>
            </div>

          </div>
        </div>

        {/* Fixed Save Button */}
        <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 px-4 py-3 z-50">
          <Button
            onClick={handleSave}
            disabled={isSaving || saved}
            className={`w-full h-11 text-sm font-semibold text-white ${isUnloading ? "bg-orange-600 hover:bg-orange-700" : "bg-purple-600 hover:bg-purple-700"}`}
          >
            {saved ? (
              <><CheckCircle className="h-4 w-4 mr-2" /> Saved!</>
            ) : isSaving ? (
              <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Saving…</>
            ) : (
              <><Save className="h-4 w-4 mr-2" /> Save Changes</>
            )}
          </Button>
        </div>

      </div>
    </div>
  )
}

export default function EditTaskPage() {
  return (
    <Suspense fallback={
      <div className="flex justify-center items-center min-h-screen bg-gray-50">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-800" />
      </div>
    }>
      <EditTaskInner />
    </Suspense>
  )
}

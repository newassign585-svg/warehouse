"use client"

import type React from "react"
import { useState, useEffect, useCallback, Suspense } from "react"
import {
  ArrowLeft, X, Plus, Users, CheckCircle, Truck, Package, Trash2, MapPin, HardHat, Clock,
  ChevronDown, ChevronUp, Timer, Search,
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

interface Loader {
  id: number
  name: string
  is_active: boolean
  status?: string
  current_task_id?: number | null
}

interface Bopt {
  id: number
  name: string
  is_active: boolean
}

interface ConfirmationData {
  vehicleNo: string
  bayNumber: string
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  timeTaken: string
  products: ProductRow[]
  loaders: Loader[]
  bopts: Bopt[]
  totalWeightTonnes: number
  supervisorName: string
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const toIndianDate = (iso: string | Date): string => {
  const d = typeof iso === "string" ? new Date(iso) : iso
  return d.toLocaleDateString("en-IN", {
    day: "2-digit", month: "2-digit", year: "numeric",
    timeZone: "Asia/Kolkata",
  })
}

const calcTimeTaken = (startDate: string, startTime: string, endDate: string, endTime: string): string => {
  if (!startDate || !startTime || !endDate || !endTime) return "0h 00m"
  // Parse with explicit IST offset so this works correctly on UTC servers too
  const start = new Date(`${startDate}T${startTime}:00+05:30`)
  const end = new Date(`${endDate}T${endTime}:00+05:30`)
  const diffMs = end.getTime() - start.getTime()
  if (diffMs <= 0) return "0h 00m"
  const totalMins = Math.floor(diffMs / 60000)
  const h = Math.floor(totalMins / 60)
  const m = totalMins % 60
  return `${h}h ${String(m).padStart(2, "0")}m`
}

const fmtTimeIST = (time: string): string => {
  // time is "HH:MM" in IST — format it as 12hr am/pm
  const [hStr, mStr] = time.split(":")
  const h = parseInt(hStr, 10)
  const m = parseInt(mStr, 10)
  const period = h >= 12 ? "pm" : "am"
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${String(h12).padStart(2, "0")}:${String(m).padStart(2, "0")} ${period}`
}

// ─── Collapsible Section ──────────────────────────────────────────────────────

function Section({
  title, icon, badge, accentClass = "text-orange-600", children, defaultOpen = true,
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
            <span className="ml-1 bg-orange-100 text-orange-700 text-[10px] font-bold px-1.5 py-0.5 rounded-full">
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

// ─── Confirmation Page ────────────────────────────────────────────────────────

function ConfirmationPage({ data, onDone }: { data: ConfirmationData; onDone: () => void }) {
  const validProducts = data.products.filter((p) => p.productCode && p.quantity)
  return (
    <div className="flex min-h-screen bg-gray-50 flex-col">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-4 py-3 flex items-center gap-3 sticky top-0 z-10">
        <CheckCircle className="h-5 w-5 text-green-600 flex-shrink-0" />
        <h1 className="text-base font-semibold text-gray-900">Unloading Task Completed</h1>
        <span className="ml-auto text-xs text-green-600 font-semibold bg-green-50 px-2 py-0.5 rounded-full">Saved</span>
      </div>

      <div className="flex-1 overflow-y-auto pb-24 md:pb-6">
        <div className="w-full max-w-lg mx-auto px-3 py-3 space-y-2.5">

          {/* ── Vehicle & Bay ── */}
          <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
            <div className="bg-orange-600 px-4 py-3 flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-9 w-9 bg-white/20 rounded-lg flex items-center justify-center flex-shrink-0">
                  <Truck className="h-5 w-5 text-white" />
                </div>
                <div className="min-w-0">
                  <p className="text-white font-bold text-base leading-tight">{data.vehicleNo}</p>
                  <p className="text-orange-200 text-xs flex items-center gap-1 mt-0.5">
                    <MapPin className="h-3 w-3 flex-shrink-0" /> Bay {data.bayNumber}
                  </p>
                </div>
              </div>
              <div className="bg-white/20 rounded-lg px-2.5 py-1.5 text-center flex-shrink-0">
                <p className="text-orange-200 text-[10px] font-medium flex items-center gap-0.5 justify-center whitespace-nowrap">
                  <Timer className="h-3 w-3" /> Time Taken
                </p>
                <p className="text-white font-bold text-sm mt-0.5">{data.timeTaken}</p>
              </div>
            </div>
          </div>

          {/* ── Date & Time ── */}
          <div className="bg-white border border-gray-200 rounded-lg px-4 py-3">
            <p className="text-[10px] text-gray-400 uppercase tracking-wide font-semibold mb-2 flex items-center gap-1">
              <Clock className="h-3 w-3 text-orange-500" /> Unloading Date &amp; Time
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="bg-gray-50 rounded-lg px-3 py-2">
                <p className="text-[10px] text-gray-400 font-medium mb-0.5">Start</p>
                <p className="text-xs font-semibold text-gray-800">{toIndianDate(data.startDate + "T00:00")}</p>
                <p className="text-xs text-gray-600 mt-0.5">{fmtTimeIST(data.startTime)}</p>
              </div>
              <div className="bg-gray-50 rounded-lg px-3 py-2">
                <p className="text-[10px] text-gray-400 font-medium mb-0.5">End</p>
                <p className="text-xs font-semibold text-gray-800">{toIndianDate(data.endDate + "T00:00")}</p>
                <p className="text-xs text-gray-600 mt-0.5">{fmtTimeIST(data.endTime)}</p>
              </div>
            </div>
          </div>

          {/* ── Products ── */}
          <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 flex items-center justify-between border-b border-gray-100">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
                <Package className="h-3.5 w-3.5 text-gray-400" /> Products
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-gray-500">{validProducts.length} item{validProducts.length !== 1 ? "s" : ""}</span>
                <span className="bg-orange-100 text-orange-700 text-[10px] font-bold px-2 py-0.5 rounded-full">
                  {data.totalWeightTonnes.toFixed(2)} T
                </span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-100">
                    <th className="text-left px-3 py-2 text-[10px] text-gray-400 font-semibold w-8">#</th>
                    <th className="text-left px-2 py-2 text-[10px] text-gray-400 font-semibold">Product Name</th>
                    <th className="text-center px-2 py-2 text-[10px] text-gray-400 font-semibold">Units</th>
                    <th className="text-center px-2 py-2 text-[10px] text-gray-400 font-semibold">Qty</th>
                    <th className="text-right px-3 py-2 text-[10px] text-gray-400 font-semibold">Wt (T)</th>
                  </tr>
                </thead>
                <tbody>
                  {validProducts.map((p, i) => (
                    <tr key={p.id} className="border-b border-gray-50 last:border-0">
                      <td className="px-3 py-2 text-gray-400 text-[10px]">{i + 1}</td>
                      <td className="px-2 py-2 max-w-[130px]">
                        <p className="font-medium text-gray-800 truncate" title={p.productName || p.productCode}>{p.productName || p.productCode}</p>
                        {p.productName && <p className="text-[10px] text-gray-400">{p.productCode}</p>}
                      </td>
                      <td className="px-2 py-2 text-center text-gray-500">{p.unit || "—"}</td>
                      <td className="px-2 py-2 text-center text-gray-700 font-semibold">{p.quantity}</td>
                      <td className="px-3 py-2 text-right font-mono text-gray-700">{(() => { const v = p.total_weight / 1000; const [i, d] = v.toFixed(2).split("."); return `${i.padStart(2, "0")}.${d}`; })()}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-orange-50 border-t border-orange-100">
                    <td colSpan={3} className="px-3 py-2 text-xs font-bold text-orange-700">Total</td>
                    <td className="px-2 py-2 text-center font-bold text-orange-700">
                      {validProducts.reduce((s, p) => s + (Number(p.quantity) || 0), 0)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-orange-700">{(() => { const v = data.totalWeightTonnes; const [i, d] = v.toFixed(2).split("."); return `${i.padStart(2, "0")}.${d}`; })()}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* ── Loaders + BOPT + Supervisor grouped ── */}
          <div className="bg-white border border-gray-200 rounded-lg px-4 py-3 space-y-3">

            {data.loaders.length > 0 && (
              <div>
                <p className="text-[10px] text-gray-400 uppercase tracking-wide font-semibold mb-1.5 flex items-center gap-1">
                  <Users className="h-3 w-3" /> Loaders ({data.loaders.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {data.loaders.map((l) => (
                    <span key={l.id} className="inline-flex items-center gap-1.5 bg-orange-50 text-orange-800 text-xs font-medium px-2.5 py-1 rounded-full border border-orange-100">
                      <span className="h-4 w-4 rounded-full bg-orange-200 text-orange-800 text-[9px] font-bold flex items-center justify-center flex-shrink-0">
                        {l.name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2)}
                      </span>
                      {l.name}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {data.bopts.length > 0 && (
              <div className={data.loaders.length > 0 ? "pt-2.5 border-t border-gray-100" : ""}>
                <p className="text-[10px] text-gray-400 uppercase tracking-wide font-semibold mb-1.5 flex items-center gap-1">
                  <HardHat className="h-3 w-3" /> BOPT Operator ({data.bopts.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {data.bopts.map((b) => (
                    <span key={b.id} className="inline-flex items-center gap-1.5 bg-amber-50 text-amber-800 text-xs font-medium px-2.5 py-1 rounded-full border border-amber-100">
                      <span className="h-4 w-4 rounded-full bg-amber-200 text-amber-800 text-[9px] font-bold flex items-center justify-center flex-shrink-0">
                        {b.name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2)}
                      </span>
                      {b.name}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {data.supervisorName && (
              <div className="flex items-center gap-2.5 pt-2.5 border-t border-gray-100">
                <div className="h-8 w-8 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                  <span className="text-[11px] font-bold text-blue-700">
                    {data.supervisorName.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2)}
                  </span>
                </div>
                <div>
                  <p className="text-[10px] text-gray-400 font-medium">Supervisor</p>
                  <p className="text-xs font-semibold text-gray-800">{data.supervisorName}</p>
                </div>
              </div>
            )}

          </div>

        </div>
      </div>

      {/* Footer button */}
      <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 px-4 py-3 z-50">
        <Button onClick={onDone} className="w-full h-11 text-sm bg-orange-600 hover:bg-orange-700 text-white font-semibold">
          Go to Dashboard
        </Button>
      </div>
    </div>
  )
}

// ─── Inner content ────────────────────────────────────────────────────────────

function SimpleUnloadingTaskContent() {
  const { user, isLoading: authLoading } = useUser()
  const router = useRouter()
  const supabase = createClientComponentClient()

  const currentDate = dateUtils.getCurrentLocalDate()
  const currentTime = dateUtils.getCurrentLocalTime()

  const [vehicleNo, setVehicleNo] = useState("")
  const [vehicleError, setVehicleError] = useState("")
  const [bayNumber, setBayNumber] = useState("")

  // Start date + time
  const [startDate, setStartDate] = useState(currentDate)
  const [startTime, setStartTime] = useState(currentTime)
  // End date + time (separate dates support overnight tasks)
  const [endDate, setEndDate] = useState(currentDate)
  const [endTime, setEndTime] = useState(currentTime)

  const [productOptions, setProductOptions] = useState<ProductOption[]>([])
  const [products, setProducts] = useState<ProductRow[]>([
    { id: 1, productCode: "", productName: "", quantity: "", unit: "", unit_weight: 0, total_weight: 0 },
  ])

  const totalWeightTonnes = products.reduce((sum, p) => sum + (p.total_weight || 0), 0) / 1000

  const [loaders, setLoaders] = useState<Loader[]>([])
  const [selectedLoaders, setSelectedLoaders] = useState<Loader[]>([])
  const [loadersLoading, setLoadersLoading] = useState(false)
  const [showLoaderSelector, setShowLoaderSelector] = useState(false)

  const [bopts, setBopts] = useState<Bopt[]>([])
  const [selectedBopts, setSelectedBopts] = useState<Bopt[]>([])
  const [boptsLoading, setBoptsLoading] = useState(false)
  const [showBoptSelector, setShowBoptSelector] = useState(false)

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [dbUserId, setDbUserId] = useState<number | null>(null)

  // Search state for selectors
  const [loaderSearch, setLoaderSearch] = useState("")
  const [boptSearch, setBoptSearch] = useState("")
  const [productSearch, setProductSearch] = useState<Record<number, string>>({})

  // Confirmation page state
  const [confirmationData, setConfirmationData] = useState<ConfirmationData | null>(null)

  const timeTaken = calcTimeTaken(startDate, startTime, endDate, endTime)

  // ─── Date/time validation ──────────────────────────────────────────────────
  const isEndInvalid =
    !!startDate && !!startTime && !!endDate && !!endTime &&
    new Date(`${endDate}T${endTime}:00+05:30`) <= new Date(`${startDate}T${startTime}:00+05:30`)

  const fetchDbUser = useCallback(async () => {
    if (!user) return
    const { data, error } = await supabase.from("users").select("*").eq("auth_id", user.id).single()
    if (error) console.error("Error fetching DB user:", error)
    else setDbUserId(data.id)
  }, [user, supabase])

  // ─── Auth guard ────────────────────────────────────────────────────────────
  // Redirect unauthenticated users once auth loading is complete
  useEffect(() => {
    if (!authLoading && !user) {
      toast.error("Session expired. Please log in again.")
      router.replace("/")
    }
  }, [authLoading, user, router])

  useEffect(() => { fetchDbUser() }, [fetchDbUser])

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
          name: p.name,
          unit: p.unit || "",
          unit_weight: p.unit_weight || 0,
        }))
      )
    }
  }, [supabase])

  useEffect(() => { fetchProducts() }, [fetchProducts])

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

  const addLoader = (loader: Loader) => {
    if (!selectedLoaders.find((l) => l.id === loader.id)) {
      setSelectedLoaders([...selectedLoaders, loader])
    }
    setShowLoaderSelector(false)
  }

  const removeLoader = (loaderId: number) =>
    setSelectedLoaders(selectedLoaders.filter((l) => l.id !== loaderId))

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

  // planned_start_time / planned_end_time are "timestamp WITHOUT time zone" in DB
  // → store IST time directly (no UTC conversion) so 11:00 IST saves as 11:00, displays as 11:00
  const toIST = (date: string, time: string) => `${date}T${time}:00`

  // submit_time is "timestamp WITH time zone" → store as UTC ISO
  const toUTC = (date: string, time: string) =>
    new Date(`${date}T${time}:00+05:30`).toISOString()

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    // ── Authentication & session guard ─────────────────────────────────────
    if (!user) {
      toast.error("You must be logged in to create a task.")
      router.replace("/")
      return
    }
    if (dbUserId === null) {
      toast.error("Your session is still loading. Please wait a moment and try again.")
      return
    }

    const cleanVehicle = vehicleNo.trim()
    if (!cleanVehicle) { toast.error("Vehicle number is required"); return }
    const vErr = getVehicleValidationError(cleanVehicle)
    if (vErr) { setVehicleError(vErr); toast.error(`Invalid vehicle number: ${vErr}`); return }

    if (!bayNumber) { toast.error("Please select a bay"); return }

    const validProducts = products.filter((p) => p.productCode && p.quantity)
    if (validProducts.length === 0) { toast.error("Please add at least one product with quantity"); return }

    if (selectedLoaders.length === 0) { toast.error("Please select at least one loader"); return }
    if (selectedBopts.length === 0) { toast.error("Please select at least one BOPT operator"); return }

    if (!startDate || !startTime || !endDate || !endTime) {
      toast.error("Please fill in start and end dates & times"); return
    }
    const startIST = toIST(startDate, startTime)  // for planned_start_time (no-tz column)
    const endIST   = toIST(endDate, endTime)        // for planned_end_time  (no-tz column)
    const endUTC   = toUTC(endDate, endTime)        // for submit_time        (tz column)
    // Validate: compare as IST-aware UTC timestamps
    if (new Date(`${endDate}T${endTime}:00+05:30`) <= new Date(`${startDate}T${startTime}:00+05:30`)) {
      toast.error("End date/time must be after start date/time"); return
    }

    setIsSubmitting(true)
    let unloadingTaskId: number | null = null

    try {
      const shiftId = typeof window !== "undefined"
        ? (localStorage.getItem("current_shift_id") ? Number(localStorage.getItem("current_shift_id")) : null)
        : null

      const { data: taskData, error: taskError } = await supabase
        .from("loading_tasks")
        .insert([{
          loading_date: startDate,
          planned_start_time: startIST,
          planned_end_time: endIST,
          is_active: false,
          supervisor_id: dbUserId,
          bay_number: bayNumber,
          description: `UNLOADING:${cleanVehicle}`,
          do_id: null,
          ...(shiftId ? { shift_id: shiftId } : {}),
        }])
        .select("id")
        .single()

      if (taskError) throw new Error(`Failed to create unloading task: ${taskError.message}`)
      unloadingTaskId = taskData.id

      // ── Loader assignments ────────────────────────────────────────────
      if (selectedLoaders.length > 0) {
        const loaderAssignments = selectedLoaders.map((l) => ({
          loading_task_id: unloadingTaskId,
          loader_id: l.id,
          status: "active",
        }))
        const { error: assignError } = await supabase
          .from("loading_task_assignments")
          .insert(loaderAssignments)
        if (assignError) {
          console.error("[Unloading] loader assignment DB error:", assignError)
          throw new Error(`Loader assignment failed: ${assignError.message}`)
        }
      }

      // ── BOPT assignments ─────────────────────────────────────────────
      if (selectedBopts.length > 0) {
        const boptAssignments = selectedBopts.map((b) => ({
          loading_task_id: unloadingTaskId,
          bopt_id: b.id,
        }))
        const { error: boptError } = await supabase
          .from("loading_task_bopt_assignments")
          .insert(boptAssignments)
        if (boptError) {
          console.error("[Unloading] BOPT assignment DB error:", boptError)
          throw new Error(`BOPT assignment failed: ${boptError.message}`)
        }
      }

      const productSummary = validProducts
        .map((p) => `${p.productName || p.productCode} ×${p.quantity} ${p.unit} (${(p.total_weight / 1000).toFixed(2)}T)`)
        .join(", ")
      const totalQty = validProducts.reduce((s, p) => s + (Number(p.quantity) || 0), 0)
      const totalWtT = validProducts.reduce((s, p) => s + p.total_weight, 0) / 1000
      const boptNames   = selectedBopts.map((b) => b.name).join(", ")
      const loaderNames = selectedLoaders.map((l) => l.name).join(", ")
      const remark = `[Unloading] Vehicle: ${cleanVehicle} | Bay: ${bayNumber} | Qty: ${totalQty} | Weight: ${totalWtT.toFixed(2)} T | Loaders: ${loaderNames || "None"} | BOPT: ${boptNames || "None"} | Products: ${productSummary}`

      const { data: submissionData, error: submissionError } = await supabase
        .from("loading_task_submissions")
        .insert([{
          loading_task_id: unloadingTaskId,
          submit_time: endUTC,
          remark,
        }])
        .select("id")
        .single()

      if (submissionError) throw new Error(`Failed to save completion record: ${submissionError.message}`)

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
            if (spError) console.error("Failed to save submission products:", spError.message)
          }
        }
      }

      // Show confirmation page
      setConfirmationData({
        vehicleNo: cleanVehicle,
        bayNumber,
        startDate,
        startTime,
        endDate,
        endTime,
        timeTaken,
        products: validProducts,
        loaders: selectedLoaders,
        bopts: selectedBopts,
        totalWeightTonnes: totalWtT,
        supervisorName: user?.name || "",
      })
    } catch (err) {
      console.error("Submit error:", err)
      toast.error("Failed to save unloading task", {
        description: err instanceof Error ? err.message : "Unexpected error.",
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  // ─── Confirmation page ─────────────────────────────────────────────────────
  if (confirmationData) {
    return (
      <div className="flex min-h-screen bg-gray-50">
        <Sidebar />
        <div className="flex-1 flex flex-col min-h-screen bg-gray-50">
          <ConfirmationPage data={confirmationData} onDone={() => router.push("/dashboard?tab=completed")} />
        </div>
      </div>
    )
  }

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar />
      <div className="flex-1 flex flex-col min-h-screen bg-gray-50 min-w-0">

        {/* ── Page header ── */}
        <div className="bg-white border-b border-gray-200 px-4 py-3 flex items-center gap-3 sticky top-0 z-10">
          <Link href="/dashboard" className="text-gray-500 hover:text-gray-700">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <Truck className="h-4 w-4 text-orange-600 flex-shrink-0" />
          <h1 className="text-base font-semibold text-gray-900">New Unloading Task</h1>
          <div className="ml-auto flex flex-col items-end flex-shrink-0">
            <span className="text-xs text-gray-400">{toIndianDate(new Date())}</span>
            {user?.name && (
              <span className="text-xs font-semibold text-gray-700">{user.name}</span>
            )}
          </div>
        </div>

        {/* ── Form ── */}
        <div className="flex-1 overflow-y-auto pb-24 md:pb-6">
          <div className="w-full max-w-lg mx-auto px-3 py-3">
            <form onSubmit={handleSubmit} className="space-y-2.5">

              {/* ── Row 1: Vehicle + Bay ── */}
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
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((bay) => (
                        <SelectItem key={bay} value={String(bay)}>Bay {bay}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* ── Date & Time ── */}
              <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                <div className="px-3 py-2.5 flex items-center justify-between border-b border-gray-100">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
                    <Clock className="h-3.5 w-3.5 text-orange-500" />
                    Unloading Date &amp; Time
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Timer className="h-3.5 w-3.5 text-gray-400" />
                    <span className="text-[10px] text-gray-500 mr-1">Time Taken</span>
                    <span className="bg-orange-600 text-white text-[11px] font-bold px-2 py-0.5 rounded-full">
                      {timeTaken}
                    </span>
                  </span>
                </div>
                <div className="px-3 py-2.5 space-y-2">
                  {/* Start row */}
                  <div className="grid grid-cols-[auto_1fr_1fr] gap-2 items-center">
                    <span className="text-xs font-semibold text-gray-500 w-8">Start</span>
                    <Input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      required
                      disabled={isSubmitting}
                      className="h-9 text-xs px-2"
                    />
                    <Input
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      required
                      disabled={isSubmitting}
                      className="h-9 text-xs px-2"
                    />
                  </div>
                  {/* End row */}
                  <div className="grid grid-cols-[auto_1fr_1fr] gap-2 items-center">
                    <span className="text-xs font-semibold text-gray-500 w-8">End</span>
                    <Input
                      type="date"
                      value={endDate}
                      min={startDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      required
                      disabled={isSubmitting}
                      className={`h-9 text-xs px-2 ${isEndInvalid ? "border-red-500 focus-visible:ring-red-400" : ""}`}
                    />
                    <Input
                      type="time"
                      value={endTime}
                      min={endDate === startDate ? startTime : undefined}
                      onChange={(e) => setEndTime(e.target.value)}
                      required
                      disabled={isSubmitting}
                      className={`h-9 text-xs px-2 ${isEndInvalid ? "border-red-500 focus-visible:ring-red-400" : ""}`}
                    />
                  </div>
                  {isEndInvalid && (
                    <p className="text-red-500 text-[10px] leading-tight pt-0.5">
                      End date/time must be later than start date/time.
                    </p>
                  )}
                </div>
              </div>

              {/* ── Products Table (collapsible) ── */}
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
                      <col className="w-5" />{/* # */}
                      <col />{/* Product Name – fills space */}
                      <col className="w-10" />{/* Unit */}
                      <col className="w-12" />{/* Qty */}
                      <col className="w-12" />{/* Wt */}
                      <col className="w-6" /> {/* Delete */}
                    </colgroup>
                    <thead>
                      <tr className="border-b border-gray-200">
                        <th className="text-left py-1.5 pr-1 text-[10px] text-gray-400 font-semibold">#</th>
                        <th className="text-left py-1.5 px-1 text-[10px] text-gray-400 font-semibold">Product Name</th>
                        <th className="text-center py-1.5 px-1 text-[10px] text-gray-400 font-semibold">Unit</th>
                        <th className="text-center py-1.5 px-1 text-[10px] text-gray-400 font-semibold">Qty</th>
                        <th className="text-right py-1.5 px-1 text-[10px] text-gray-400 font-semibold">Wt&nbsp;(T)</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {products.map((product, index) => (
                        <tr key={product.id} className="border-b border-gray-100 last:border-0">
                          {/* Serial no */}
                          <td className="py-1 pr-1 text-gray-400 text-[10px] tabular-nums">{index + 1}</td>
                          {/* Product select – stretches to fill */}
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
                                {/* Search bar */}
                                <div
                                  className="flex items-center gap-1.5 px-2 py-1.5 border-b border-gray-100"
                                  onPointerDown={(e) => e.stopPropagation()}
                                >
                                  <Search className="h-3 w-3 text-gray-400 flex-shrink-0" />
                                  <input
                                    autoFocus
                                    value={productSearch[product.id] ?? ""}
                                    onChange={(e) =>
                                      setProductSearch((prev) => ({ ...prev, [product.id]: e.target.value }))
                                    }
                                    onKeyDown={(e) => e.stopPropagation()}
                                    placeholder="Search products…"
                                    className="text-xs outline-none bg-transparent flex-1 placeholder:text-gray-400"
                                  />
                                </div>
                                {productOptions
                                  .filter((opt) => {
                                    const q = (productSearch[product.id] ?? "").toLowerCase()
                                    return !q || opt.name.toLowerCase().includes(q) || opt.value.toLowerCase().includes(q)
                                  })
                                  .map((opt) => (
                                    <SelectItem key={opt.value} value={opt.value}>
                                      <div className="flex flex-col">
                                        <span className="font-medium text-gray-800 text-xs">{opt.name}</span>
                                        <span className="text-[10px] text-gray-400">{opt.value}</span>
                                      </div>
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                          </td>
                          {/* Unit – plain text, no input chrome */}
                          <td className="py-1 px-1 text-center">
                            <span className="text-[10px] text-gray-500 font-medium">
                              {product.unit || "—"}
                            </span>
                          </td>
                          {/* Qty */}
                          <td className="py-1 px-1">
                            <Input
                              type="number"
                              min="1"
                              value={product.quantity}
                              onChange={(e) => updateProduct(product.id, "quantity", e.target.value)}
                              placeholder="0"
                              disabled={isSubmitting}
                              className="h-8 text-xs bg-white text-center w-full px-1"
                            />
                          </td>
                          {/* Wt (T) – XX.XX format */}
                          <td className="py-1 px-1 text-right">
                            <Input
                              value={(() => { const v = product.total_weight / 1000; const [i, d] = v.toFixed(2).split("."); return `${i.padStart(2, "0")}.${d}`; })()}
                              disabled
                              className="h-8 bg-gray-100 text-gray-500 text-xs font-mono text-right w-full px-1"
                            />
                          </td>
                          {/* Delete */}
                          <td className="py-1 pl-1 text-center">
                            {products.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeProductRow(product.id)}
                                disabled={isSubmitting}
                                className="text-red-400 hover:text-red-600 hover:bg-red-50 rounded-full p-0.5 transition-colors"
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
                  className="mt-2 w-full h-8 border-dashed border-gray-300 text-gray-500 text-xs hover:border-orange-400 hover:text-orange-600"
                >
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add Product
                </Button>
              </Section>

              {/* ── Team Members (collapsible) ── */}
              <Section
                title="Loaders"
                icon={<Users className="h-3.5 w-3.5" />}
                badge={selectedLoaders.length > 0 ? String(selectedLoaders.length) : undefined}
                accentClass="text-gray-500"
                defaultOpen={true}
              >
                {/* Selected chips */}
                {selectedLoaders.length > 0 && (
                  <div className="flex flex-wrap gap-1 mb-2 pt-1">
                    {selectedLoaders.map((loader) => (
                      <span key={loader.id} className="inline-flex items-center gap-1 bg-orange-50 border border-orange-200 text-orange-800 text-[10px] font-medium px-2 py-0.5 rounded-full">
                        {loader.name}
                        <button type="button" onClick={() => removeLoader(loader.id)} disabled={isSubmitting} className="hover:text-orange-600">
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {/* Inline toggle: search bar + close */}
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
                        className="h-7 w-7 flex items-center justify-center rounded border border-gray-200 text-gray-400 hover:text-gray-600 hover:bg-gray-100 flex-shrink-0"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </>
                  ) : (
                    <Button type="button" variant="outline" size="sm"
                      onClick={() => { setShowLoaderSelector(true); setShowBoptSelector(false); setBoptSearch("") }}
                      disabled={isSubmitting || loadersLoading}
                      className="w-full h-7 border-dashed text-[10px] border-gray-300 text-gray-500 hover:border-orange-400 hover:text-orange-600">
                      <Plus className="h-3 w-3 mr-1" />
                      {selectedLoaders.length === 0 ? "Add Loader" : "Add More"}
                    </Button>
                  )}
                </div>

                {/* Compact 2-column grid */}
                {showLoaderSelector && (
                  <div className="mt-1.5 border border-gray-100 rounded-lg bg-gray-50 p-1.5 max-h-40 overflow-y-auto">
                    {loadersLoading ? (
                      <div className="flex items-center justify-center py-3">
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-orange-600" />
                        <span className="ml-2 text-xs text-gray-500">Loading…</span>
                      </div>
                    ) : loaders.filter((l) => !selectedLoaders.find((sl) => sl.id === l.id)).filter((l) => l.name.toLowerCase().includes(loaderSearch.toLowerCase())).length === 0 ? (
                      <p className="text-[10px] text-gray-400 text-center py-2">
                        {loaders.length === 0 ? "No team members available" : `No results for “${loaderSearch}”`}
                      </p>
                    ) : (
                      <div className="grid grid-cols-2 gap-1">
                        {loaders
                          .filter((l) => !selectedLoaders.find((sl) => sl.id === l.id))
                          .filter((l) => l.name.toLowerCase().includes(loaderSearch.toLowerCase()))
                          .map((loader) => (
                            <button
                              key={loader.id}
                              type="button"
                              onClick={() => addLoader(loader)}
                              className="flex items-center gap-1.5 px-2 py-1.5 bg-white hover:bg-orange-50 border border-gray-100 hover:border-orange-200 rounded-lg transition-colors text-left group"
                            >
                              <span className="h-5 w-5 rounded-full bg-orange-100 text-orange-700 text-[9px] font-bold flex items-center justify-center flex-shrink-0 group-hover:bg-orange-200">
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

              {/* ── BOPT (collapsible) ── */}
              <Section
                title="BOPT Operator"
                icon={<HardHat className="h-3.5 w-3.5" />}
                badge={selectedBopts.length > 0 ? String(selectedBopts.length) : undefined}
                accentClass="text-amber-500"
                defaultOpen={true}
              >
                {/* Selected chips */}
                {selectedBopts.length > 0 && (
                  <div className="flex flex-wrap gap-1 mb-2 pt-1">
                    {selectedBopts.map((bopt) => (
                      <span key={bopt.id} className="inline-flex items-center gap-1 bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-medium px-2 py-0.5 rounded-full">
                        {bopt.name}
                        <button type="button" onClick={() => removeBopt(bopt.id)} disabled={isSubmitting} className="hover:text-amber-600">
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {/* Inline toggle: search bar + close */}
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
                        className="h-7 w-7 flex items-center justify-center rounded border border-gray-200 text-gray-400 hover:text-gray-600 hover:bg-gray-100 flex-shrink-0"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </>
                  ) : (
                    <Button type="button" variant="outline" size="sm"
                      onClick={() => { setShowBoptSelector(true); setShowLoaderSelector(false); setLoaderSearch("") }}
                      disabled={isSubmitting || boptsLoading}
                      className="w-full h-7 border-dashed text-[10px] border-gray-300 text-gray-500 hover:border-amber-400 hover:text-amber-600">
                      <Plus className="h-3 w-3 mr-1" />
                      {selectedBopts.length === 0 ? "Add BOPT Operator" : "Add More"}
                    </Button>
                  )}
                </div>

                {/* Compact 2-column grid */}
                {showBoptSelector && (
                  <div className="mt-1.5 border border-gray-100 rounded-lg bg-gray-50 p-1.5 max-h-40 overflow-y-auto">
                    {boptsLoading ? (
                      <div className="flex items-center justify-center py-3">
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-amber-500" />
                        <span className="ml-2 text-xs text-gray-500">Loading…</span>
                      </div>
                    ) : bopts.filter((b) => !selectedBopts.find((sb) => sb.id === b.id)).filter((b) => b.name.toLowerCase().includes(boptSearch.toLowerCase())).length === 0 ? (
                      <p className="text-[10px] text-gray-400 text-center py-2">
                        {bopts.length === 0 ? "No BOPTs found. Add in Admin → Manage Data." : `No results for “${boptSearch}”`}
                      </p>
                    ) : (
                      <div className="grid grid-cols-2 gap-1">
                        {bopts
                          .filter((b) => !selectedBopts.find((sb) => sb.id === b.id))
                          .filter((b) => b.name.toLowerCase().includes(boptSearch.toLowerCase()))
                          .map((bopt) => (
                            <button
                              key={bopt.id}
                              type="button"
                              onClick={() => addBopt(bopt)}
                              className="flex items-center gap-1.5 px-2 py-1.5 bg-white hover:bg-amber-50 border border-gray-100 hover:border-amber-200 rounded-lg transition-colors text-left group"
                            >
                              <span className="h-5 w-5 rounded-full bg-amber-100 text-amber-700 text-[9px] font-bold flex items-center justify-center flex-shrink-0 group-hover:bg-amber-200">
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


              {/* ── Actions ── */}
              <div className="flex gap-2 pt-1">
                <Button type="button" variant="outline" className="flex-1 h-10 text-sm" onClick={() => router.push("/dashboard")} disabled={isSubmitting}>
                  Cancel
                </Button>
                <Button type="submit" className="flex-1 h-10 text-sm bg-orange-600 hover:bg-orange-700 text-white font-semibold" disabled={isSubmitting || !!vehicleError || isEndInvalid}>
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
        </div>

        {/* ── Mobile bottom nav ── */}
        <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-lg border-t border-gray-200/50 px-2 py-2 shadow-2xl z-50">
          <div className="flex justify-around items-center gap-1">
            <Link href="/dashboard" className="flex flex-col items-center py-2 px-4 rounded-2xl text-gray-500 hover:text-gray-700 hover:bg-gray-100 transition-all">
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

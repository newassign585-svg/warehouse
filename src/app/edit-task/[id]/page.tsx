"use client"

import { useEffect, useState, Suspense } from "react"
import { useRouter, useParams } from "next/navigation"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import {
  ArrowLeft, Truck, MapPin, Clock, Timer, Package, Users, HardHat,
  Plus, Trash2, Search, Loader2, CheckCircle, Save, UserCog,
  AlertTriangle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "sonner"
import { useUser } from "@/lib/user-context"
import { formatVehicleNumber, getVehicleValidationError } from "@/utils/vehicle-validation"
import Sidebar from "@/components/sidebar"
import DoSupervisorNav from "@/components/do-supervisor-nav"
import { getOperationalDate } from "@/lib/utils"

// ─── Types ────────────────────────────────────────────────────────────────────
type TaskStatus = "planned" | "in_progress" | "on_hold" | "completed"
type TaskType = "loading" | "unloading"
type ProductStatus = "pending" | "in_progress" | "partial" | "completed"

interface ProductOption {
  id: number
  value: string
  label: string
  name: string
  unit: string
  unit_weight: number
}

interface ProductRunRow {
  id: number
  supervisorName: string
  quantityLoaded: string
  startDate: string
  startTime: string
  endDate: string
  endTime: string
}

interface ProductRow {
  rowKey: number
  id?: number | null
  doId?: number | null
  productId: number
  productCode: string
  productName: string
  plannedQuantity: string
  quantity: string
  status: ProductStatus
  unit: string
  unit_weight: number
  total_weight: number
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  runs: ProductRunRow[]
}

interface Person {
  id: number
  name: string
}

const calcShortDuration = (sd: string, st: string, ed: string, et: string): { label: string; invalid: boolean } => {
  if (!sd || !st || !ed || !et) return { label: "—", invalid: false }
  const start = new Date(`${sd}T${st}:00+05:30`)
  const end = new Date(`${ed}T${et}:00+05:30`)
  const ms = end.getTime() - start.getTime()
  if (Number.isNaN(ms)) return { label: "—", invalid: false }
  if (ms <= 0) return { label: "End <= Start", invalid: true }
  const mins = Math.floor(ms / 60000)
  if (mins < 60) return { label: `${mins}m`, invalid: false }
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return { label: `${h}h ${String(m).padStart(2, "0")}m`, invalid: false }
}

const toUtcIsoFromIst = (dateStr: string, timeStr: string): string | null => {
  if (!dateStr || !timeStr) return null
  const d = new Date(`${dateStr}T${timeStr}:00+05:30`)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}
const calcTimeTaken = (sd: string, st: string, ed: string, et: string): string => {
  if (!sd || !st || !ed || !et) return "—"
  const start = new Date(`${sd}T${st}:00+05:30`)
  const end = new Date(`${ed}T${et}:00+05:30`)
  const ms = end.getTime() - start.getTime()
  if (ms <= 0) return "0h 00m"
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  return `${h}h ${String(m).padStart(2, "0")}m`
}

function timeFrom(iso: string | null | undefined): string {
  if (!iso) return ""
  const ts = iso.includes("+") || iso.endsWith("Z") ? iso : `${iso}+05:30`
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ""
  return d
    .toLocaleString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false })
    .replace(",", "")
    .trim()
}

function dateFrom(iso: string | null | undefined): string {
  if (!iso) return ""
  if (!iso.includes("+") && !iso.endsWith("Z")) return iso.slice(0, 10)
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  return d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
}

const unwrapOne = <T,>(val: T | T[] | null | undefined): T | null =>
  Array.isArray(val) ? (val[0] ?? null) : (val ?? null)

const STATUS_LABELS: Record<TaskStatus, string> = {
  planned: "Pending / Planned",
  in_progress: "Active / In Progress",
  on_hold: "On Hold",
  completed: "Completed",
}

const PRODUCT_STATUS_LABELS: Record<ProductStatus, string> = {
  pending: "Pending",
  in_progress: "Loading Now",
  partial: "Partial",
  completed: "Completed",
}

// ─── Main Component ───────────────────────────────────────────────────────────
function EditTaskInner() {
  const router = useRouter()
  const params = useParams()
  const taskId = params?.id as string
  const supabase = createClientComponentClient()
  const { user, isAdmin: ctxIsAdmin, isDOSupervisor } = useUser()

  const [initialLoading, setInitialLoading] = useState(true)
  const [canEdit, setCanEdit] = useState(false)
  const [isAdmin, setIsAdmin] = useState(ctxIsAdmin)
  const [submissionId, setSubmissionId] = useState<number | null>(null)
  const [accessError, setAccessError] = useState("")

  // ── Form state ───────────────────────────────────────────────────────────────
  const [taskType, setTaskType] = useState<TaskType>("loading")
  const [status, setStatus] = useState<TaskStatus>("planned")
  const [holdReason, setHoldReason] = useState("")
  const [supervisorId, setSupervisorId] = useState("")
  const [vehicleNo, setVehicleNo] = useState("")
  const [vehicleError, setVehicleError] = useState("")
  const [bayNumber, setBayNumber] = useState("")
  const [startDate, setStartDate] = useState("")
  const [startTime, setStartTime] = useState("")
  const [endDate, setEndDate] = useState("")
  const [endTime, setEndTime] = useState("")

  // ── Master Options ───────────────────────────────────────────────────────────
  const [supervisors, setSupervisors] = useState<Person[]>([])
  const [productOptions, setProductOptions] = useState<ProductOption[]>([])
  const [products, setProducts] = useState<ProductRow[]>([])

  const [allLoaders, setAllLoaders] = useState<Person[]>([])
  const [allBopts, setAllBopts] = useState<Person[]>([])
  const [selectedLoaders, setSelectedLoaders] = useState<Person[]>([])
  const [selectedBopts, setSelectedBopts] = useState<Person[]>([])
  const [loaderSearch, setLoaderSearch] = useState("")
  const [boptSearch, setBoptSearch] = useState("")
  const [productSearch, setProductSearch] = useState<Record<number, string>>({})
  const [showLoaders, setShowLoaders] = useState(false)
  const [showBopts, setShowBopts] = useState(false)

  const [isSaving, setIsSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  // ── Cross-field Date/Time Validation ─────────────────────────────────────────
  const dateTimeError: string = (() => {
    if (!startDate || !startTime || !endDate || !endTime) return ""
    const start = new Date(`${startDate}T${startTime}:00+05:30`)
    const end = new Date(`${endDate}T${endTime}:00+05:30`)
    return end <= start ? "End Date & Time must be later than Start Date & Time." : ""
  })()

  const timeTaken = calcTimeTaken(startDate, startTime, endDate, endTime)
  const isUnloading = taskType === "unloading"

  // ── Load reference lists (products, loaders, BOPTs) ──────────────────────────
  useEffect(() => {
    supabase
      .from("product")
      .select("id, product_code, name, unit, unit_weight")
      .order("name")
      .then(({ data }) =>
        setProductOptions(
          (data ?? []).map((p) => ({
            id: Number(p.id),
            value: String(p.product_code),
            label: `${p.product_code} - ${p.name}`,
            name: String(p.name),
            unit: String(p.unit ?? ""),
            unit_weight: Number(p.unit_weight ?? 0),
          })),
        ),
      )
    supabase
      .from("loaders")
      .select("id, name")
      .eq("is_active", true)
      .order("name")
      .then(({ data }) => setAllLoaders((data ?? []).map((l) => ({ id: Number(l.id), name: String(l.name) }))))
    supabase
      .from("bopts")
      .select("id, name")
      .eq("is_active", true)
      .order("name")
      .then(({ data }) => setAllBopts((data ?? []).map((b) => ({ id: Number(b.id), name: String(b.name) }))))
  }, [supabase])

  // ── Load full ticket data via authenticated API ──────────────────────────────
  useEffect(() => {
    if (!taskId || !user) return
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch(`/api/tickets/${taskId}`)
        const payload = await res.json().catch(() => ({}))
        if (cancelled) return

        if (!res.ok) {
          setAccessError(payload.error || "Cannot load task")
          setInitialLoading(false)
          return
        }

        const {
          task,
          canEdit: ce,
          isAdmin: serverAdmin,
          supervisors: supList,
        } = payload

        setCanEdit(Boolean(ce))
        setIsAdmin(Boolean(serverAdmin))
        setSupervisors(supList ?? [])

        const desc = (task.description as string | null) ?? ""
        const detectedType: TaskType =
          task.task_type === "unloading" || desc.startsWith("UNLOADING:") ? "unloading" : "loading"
        setTaskType(detectedType)

        const doMaster = unwrapOne(task.do_master) as {
          id?: number
          vehicle_no?: string | null
          do_master_products?: Array<{
            id: number
            product_id: number
            quantity: number
            product?: { id: number; product_code: string; name: string; unit: string; unit_weight: number } | null
          }>
        } | null

        const cleanVeh = desc.replace(/^UNLOADING:/, "").trim() || String(doMaster?.vehicle_no ?? "")
        setVehicleNo(cleanVeh)
        setBayNumber(task.bay_number ? String(task.bay_number) : "")
        setStatus((task.status as TaskStatus) || "planned")
        setHoldReason(String(task.hold_reason ?? ""))
        setSupervisorId(task.supervisor_id ? String(task.supervisor_id) : "")

        const sub = (task.loading_task_submissions as Array<{
          id: number
          submit_time: string | null
          loading_task_submission_products?: Array<{
            id: number
            product_id: number
            quantity: number
            product?: { id: number; product_code: string; name: string; unit: string; unit_weight: number } | null
          }>
        }> | undefined)?.[0]
        if (sub) setSubmissionId(Number(sub.id))

        const startISO = (task.planned_start_time as string | null) || (task.started_at as string | null)
        const endISO =
          (sub?.submit_time as string | null) ||
          (task.completed_at as string | null) ||
          (task.planned_end_time as string | null)

        setStartDate((task.loading_date as string | null) || dateFrom(startISO))
        setStartTime(timeFrom(startISO))
        setEndDate(endISO ? dateFrom(endISO) : "")
        setEndTime(endISO ? timeFrom(endISO) : "")

        // Build product rows across any lifecycle stage
        const ltpRows = ((task.loading_task_products as Array<{
          id: number
          do_id?: number | null
          product_id: number
          planned_quantity: number | null
          actual_quantity: number | null
          status: string | null
          started_at: string | null
          completed_at: string | null
          sort_order: number | null
          product?: { id: number; product_code: string; name: string; unit: string; unit_weight: number } | null
        }>) ?? []).slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))

        const rawRuns = (task.loading_task_product_runs as Array<{
          id: number
          loading_task_product_id: number
          quantity_loaded: number | null
          started_at: string | null
          ended_at: string | null
          supervisor?: { id: number; name: string } | Array<{ id: number; name: string }> | null
        }>) ?? []

        const runsByLtpId = new Map<number, ProductRunRow[]>()
        for (const r of rawRuns) {
          const ltpId = Number(r.loading_task_product_id)
          const sup = unwrapOne(r.supervisor)
          const arr = runsByLtpId.get(ltpId) ?? []
          arr.push({
            id: Number(r.id),
            supervisorName: String(sup?.name ?? "Supervisor"),
            quantityLoaded: String(Number(r.quantity_loaded) || 0),
            startDate: dateFrom(r.started_at),
            startTime: timeFrom(r.started_at),
            endDate: dateFrom(r.ended_at),
            endTime: timeFrom(r.ended_at),
          })
          runsByLtpId.set(ltpId, arr)
        }

        const subProds = sub?.loading_task_submission_products ?? []
        const subQtyByProdId = new Map<number, number>()
        for (const sp of subProds) {
          subQtyByProdId.set(Number(sp.product_id), Number(sp.quantity) || 0)
        }

        if (ltpRows.length > 0) {
          setProducts(
            ltpRows.map((row, idx) => {
              const prod = unwrapOne(row.product)
              const pid = Number(prod?.id ?? row.product_id) || 0
              const planned = Number(row.planned_quantity ?? 0)
              const subQty = subQtyByProdId.get(pid)
              const qtyNum =
                row.actual_quantity !== null && row.actual_quantity !== undefined
                  ? Number(row.actual_quantity)
                  : subQty !== undefined
                    ? subQty
                    : task.status === "completed"
                      ? planned
                      : 0
              const uw = Number(prod?.unit_weight) || 0
              const pStatus = (row.status as ProductStatus) || (task.status === "completed" ? "completed" : "pending")
              return {
                rowKey: idx + 1,
                id: Number(row.id),
                doId: row.do_id !== null && row.do_id !== undefined ? Number(row.do_id) : null,
                productId: pid,
                productCode: String(prod?.product_code ?? ""),
                productName: String(prod?.name ?? ""),
                plannedQuantity: String(planned),
                quantity: String(qtyNum),
                status: pStatus,
                unit: String(prod?.unit ?? ""),
                unit_weight: uw,
                total_weight: uw * (qtyNum > 0 ? qtyNum : planned),
                startDate: dateFrom(row.started_at),
                startTime: timeFrom(row.started_at),
                endDate: dateFrom(row.completed_at),
                endTime: timeFrom(row.completed_at),
                runs: runsByLtpId.get(Number(row.id)) ?? [],
              }
            }),
          )
        } else if (subProds.length > 0) {
          setProducts(
            subProds.map((sp, idx) => {
              const prod = unwrapOne(sp.product)
              const qtyNum = Number(sp.quantity) || 0
              const uw = Number(prod?.unit_weight) || 0
              return {
                rowKey: idx + 1,
                productId: Number(prod?.id ?? sp.product_id) || 0,
                productCode: String(prod?.product_code ?? ""),
                productName: String(prod?.name ?? ""),
                plannedQuantity: String(qtyNum),
                quantity: String(qtyNum),
                status: "completed",
                unit: String(prod?.unit ?? ""),
                unit_weight: uw,
                total_weight: uw * qtyNum,
                startDate: dateFrom(startISO),
                startTime: timeFrom(startISO),
                endDate: dateFrom(endISO),
                endTime: timeFrom(endISO),
                runs: [],
              }
            }),
          )
        } else if (doMaster?.do_master_products && doMaster.do_master_products.length > 0) {
          setProducts(
            doMaster.do_master_products.map((dp, idx) => {
              const prod = unwrapOne(dp.product)
              const planned = Number(dp.quantity) || 0
              const uw = Number(prod?.unit_weight) || 0
              return {
                rowKey: idx + 1,
                productId: Number(prod?.id ?? dp.product_id) || 0,
                productCode: String(prod?.product_code ?? ""),
                productName: String(prod?.name ?? ""),
                plannedQuantity: String(planned),
                quantity: task.status === "completed" ? String(planned) : "0",
                status: task.status === "completed" ? "completed" : "pending",
                unit: String(prod?.unit ?? ""),
                unit_weight: uw,
                total_weight: uw * planned,
                startDate: "",
                startTime: "",
                endDate: "",
                endTime: "",
                runs: [],
              }
            }),
          )
        } else {
          setProducts([
            {
              rowKey: 1,
              productId: 0,
              productCode: "",
              productName: "",
              plannedQuantity: "",
              quantity: "0",
              status: "pending",
              unit: "",
              unit_weight: 0,
              total_weight: 0,
              startDate: "",
              startTime: "",
              endDate: "",
              endTime: "",
              runs: [],
            },
          ])
        }

        // Loaders
        const lAssign = (task.loading_task_assignments as Array<{ loaders?: Person | Person[] | null }>) ?? []
        setSelectedLoaders(
          lAssign
            .map((a) => unwrapOne(a.loaders))
            .filter((l): l is Person => Boolean(l?.id))
            .map((l) => ({ id: Number(l.id), name: String(l.name ?? "") })),
        )

        // BOPTs
        const bAssign = (task.loading_task_bopt_assignments as Array<{ bopts?: Person | Person[] | null }>) ?? []
        setSelectedBopts(
          bAssign
            .map((a) => unwrapOne(a.bopts))
            .filter((b): b is Person => Boolean(b?.id))
            .map((b) => ({ id: Number(b.id), name: String(b.name ?? "") })),
        )
      } catch {
        if (!cancelled) setAccessError("Failed to load task data")
      } finally {
        if (!cancelled) setInitialLoading(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [taskId, user])

  // ── Product helpers ──────────────────────────────────────────────────────────
  const addProductRow = () => {
    const newKey = Math.max(0, ...products.map((p) => p.rowKey)) + 1
    setProducts((prev) => [
      ...prev,
      {
        rowKey: newKey,
        productId: 0,
        productCode: "",
        productName: "",
        plannedQuantity: "0",
        quantity: "0",
        status: status === "completed" ? "completed" : "pending",
        unit: "",
        unit_weight: 0,
        total_weight: 0,
        startDate: "",
        startTime: "",
        endDate: "",
        endTime: "",
        runs: [],
      },
    ])
  }

  const removeProductRow = (rowKey: number) => {
    if (products.length > 1) setProducts((prev) => prev.filter((p) => p.rowKey !== rowKey))
  }

  const updateProduct = (
    rowKey: number,
    field: "productCode" | "plannedQuantity" | "quantity" | "status" | "startDate" | "startTime" | "endDate" | "endTime",
    value: string,
  ) => {
    setProducts((prev) =>
      prev.map((p) => {
        if (p.rowKey !== rowKey) return p
        if (field === "productCode") {
          const sel = productOptions.find((o) => o.value === value)
          const activeQty = Number(p.quantity) > 0 ? Number(p.quantity) : Number(p.plannedQuantity) || 0
          setProductSearch((ps) => ({ ...ps, [rowKey]: "" }))
          return {
            ...p,
            productId: sel?.id ?? p.productId,
            productCode: value,
            productName: sel?.name ?? "",
            unit: sel?.unit ?? "",
            unit_weight: sel?.unit_weight ?? 0,
            total_weight: activeQty * (sel?.unit_weight ?? 0),
          }
        }
        if (field === "status") {
          return { ...p, status: value as ProductStatus }
        }
        if (field === "startDate" || field === "startTime" || field === "endDate" || field === "endTime") {
          const defaultDate = startDate || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
          const next = { ...p, [field]: value }
          if (field === "startTime" && value && !next.startDate) next.startDate = defaultDate
          if (field === "endTime" && value && !next.endDate) next.endDate = next.startDate || defaultDate
          return next
        }
        const nextPlanned = field === "plannedQuantity" ? value : p.plannedQuantity
        const nextQty = field === "quantity" ? value : p.quantity
        const calcBase = Number(nextQty) > 0 ? Number(nextQty) : Number(nextPlanned) || 0
        return {
          ...p,
          plannedQuantity: nextPlanned,
          quantity: nextQty,
          total_weight: calcBase * p.unit_weight,
        }
      }),
    )
  }

  const updateProductRun = (
    rowKey: number,
    runId: number,
    field: "quantityLoaded" | "startDate" | "startTime" | "endDate" | "endTime",
    value: string,
  ) => {
    setProducts((prev) =>
      prev.map((p) => {
        if (p.rowKey !== rowKey) return p
        const nextRuns = p.runs.map((r) => {
          if (r.id !== runId) return r
          const defaultDate = p.startDate || startDate || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
          const updated = { ...r, [field]: value }
          if (field === "startTime" && value && !updated.startDate) updated.startDate = defaultDate
          if (field === "endTime" && value && !updated.endDate) updated.endDate = updated.startDate || defaultDate
          return updated
        })
        if (field === "quantityLoaded") {
          const sumQty = nextRuns.reduce((s, r) => s + (Number(r.quantityLoaded) || 0), 0)
          return {
            ...p,
            runs: nextRuns,
            quantity: String(sumQty),
            total_weight: (sumQty > 0 ? sumQty : Number(p.plannedQuantity) || 0) * p.unit_weight,
          }
        }
        return { ...p, runs: nextRuns }
      }),
    )
  }

  // ── Save ─────────────────────────────────────────────────────────────────────
  const handleSave = async () => {
    if (!user) {
      toast.error("Session expired. Please log in again.")
      router.replace("/")
      return
    }

    const cleanVehicle = vehicleNo.trim()
    if (!cleanVehicle) {
      toast.error("Vehicle number is required")
      return
    }
    const vErr = getVehicleValidationError(cleanVehicle)
    if (vErr) {
      setVehicleError(vErr)
      toast.error(`Invalid vehicle: ${vErr}`)
      return
    }

    if ((status === "in_progress" || status === "completed") && !bayNumber) {
      toast.error("Please select a bay")
      return
    }

    const validProducts = products.filter(
      (p) => (p.productId > 0 || p.productCode) && (Number(p.quantity) > 0 || Number(p.plannedQuantity) > 0),
    )
    if (!validProducts.length) {
      toast.error("Add at least one product with quantity")
      return
    }

    if (status === "completed" && (!startDate || !startTime || !endDate || !endTime)) {
      toast.error("Fill in both Start and End dates/times for completed operations")
      return
    }
    if ((!startDate && startTime) || (status !== "planned" && startDate && !startTime)) {
      toast.error("Please provide both Start Date and Start Time")
      return
    }
    if ((endDate && !endTime) || (!endDate && endTime)) {
      toast.error("Please provide both End Date and End Time")
      return
    }
    if (dateTimeError) {
      toast.error(dateTimeError)
      return
    }

    const requireCrew = status === "in_progress" || status === "completed" || (!isAdmin && !isDOSupervisor)
    if (requireCrew && selectedLoaders.length === 0) {
      toast.error("Please select at least one loader")
      return
    }
    if (requireCrew && selectedBopts.length === 0) {
      toast.error("Please select at least one BOPT operator")
      return
    }

    const startIST = startDate && startTime ? `${startDate}T${startTime}:00` : null
    const endIST = endDate && endTime ? `${endDate}T${endTime}:00` : null
    const startUTC = startIST ? new Date(`${startIST}+05:30`).toISOString() : undefined
    const submitUTC = endIST ? new Date(`${endIST}+05:30`).toISOString() : undefined

    const totalWtT = validProducts.reduce((s, p) => s + p.total_weight, 0) / 1000
    const productSummary = validProducts
      .map((p) => {
        const displayQty = Number(p.quantity) > 0 ? p.quantity : p.plannedQuantity
        return `${p.productName || p.productCode} ×${displayQty} ${p.unit} (${(p.total_weight / 1000).toFixed(2)}T)`
      })
      .join(", ")
    const remark = `Vehicle: ${cleanVehicle} | Bay: ${bayNumber || "Unassigned"} | Weight: ${totalWtT.toFixed(2)} T | Loaders: ${selectedLoaders.map((l) => l.name).join(", ") || "None"} | BOPT: ${selectedBopts.map((b) => b.name).join(", ") || "None"} | Products: ${productSummary}`

    for (const p of validProducts) {
      if ((p.startDate && !p.startTime) || (!p.startDate && p.startTime)) {
        toast.error(`Provide both Start Date and Time for ${p.productName || p.productCode}`)
        return
      }
      if ((p.endDate && !p.endTime) || (!p.endDate && p.endTime)) {
        toast.error(`Provide both End Date and Time for ${p.productName || p.productCode}`)
        return
      }
      const durCheck = calcShortDuration(p.startDate, p.startTime, p.endDate, p.endTime)
      if (durCheck.invalid) {
        toast.error(`End time must be after Start time for ${p.productName || p.productCode}`)
        return
      }
    }

    // Resolve any product IDs from loaded options (or query as fallback)
    const optionByCode = new Map(productOptions.map((o) => [o.value, o.id]))
    const productsPayload = validProducts
      .map((p) => {
        const pid = p.productId || optionByCode.get(p.productCode) || 0
        const planned = Number(p.plannedQuantity)
        const loaded = Number(p.quantity)
        return {
          ...(p.id ? { id: p.id } : {}),
          ...(p.doId ? { do_id: p.doId } : {}),
          product_id: pid,
          planned_quantity: Number.isFinite(planned) && planned > 0 ? planned : Math.max(0, loaded || 0),
          quantity: Number.isFinite(loaded) && loaded >= 0 ? loaded : 0,
          status: status === "completed" ? ("completed" as ProductStatus) : p.status,
          started_at: toUtcIsoFromIst(p.startDate, p.startTime),
          completed_at: toUtcIsoFromIst(p.endDate, p.endTime),
          ...(p.runs.length > 1
            ? {
                runs: p.runs.map((r) => ({
                  id: r.id,
                  quantity_loaded: Number(r.quantityLoaded) || 0,
                  started_at: toUtcIsoFromIst(r.startDate, r.startTime),
                  ended_at: toUtcIsoFromIst(r.endDate, r.endTime),
                })),
              }
            : {}),
        }
      })
      .filter((p) => p.product_id > 0)

    if (productsPayload.length === 0) {
      toast.error("Could not resolve selected products. Please re-select them.")
      return
    }

    setIsSaving(true)
    try {
      const res = await fetch(`/api/tickets/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task_type: taskType,
          vehicle_no: cleanVehicle,
          description: isUnloading ? `UNLOADING:${cleanVehicle}` : cleanVehicle,
          bay_number: bayNumber || null,
          ...(isAdmin ? { supervisor_id: supervisorId ? Number(supervisorId) : null } : {}),
          ...(isAdmin ? { status } : {}),
          ...(isAdmin ? { hold_reason: status === "on_hold" ? holdReason.trim() || null : null } : {}),
          loading_date: startDate && startTime ? getOperationalDate(startDate, startTime) : startDate || null,
          planned_start_time: startIST,
          planned_end_time: endIST,
          ...(startUTC !== undefined ? { started_at: startUTC } : {}),
          ...(submitUTC !== undefined ? { completed_at: status === "completed" ? submitUTC : null, submit_time: submitUTC } : {}),
          remark,
          products: productsPayload,
          loader_ids: selectedLoaders.map((l) => l.id),
          bopt_ids: selectedBopts.map((b) => b.id),
          submission_id: submissionId,
        }),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || "Save failed")
        return
      }

      setSaved(true)
      toast.success("Operation updated successfully!")
      setTimeout(() => {
        if (isAdmin) {
          router.push("/dashboard?tab=dos")
        } else if (isDOSupervisor) {
          router.push("/dashboard")
        } else {
          router.push(`/simple-task-detail/${taskId}`)
        }
      }, 900)
    } catch {
      toast.error("Unexpected error while saving")
    } finally {
      setIsSaving(false)
    }
  }

  // ── Delete ───────────────────────────────────────────────────────────────────
  const handleDelete = async () => {
    setIsDeleting(true)
    try {
      const res = await fetch(`/api/tickets/${taskId}`, { method: "DELETE" })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || "Failed to delete operation")
        return
      }
      toast.success("Operation deleted")
      router.push(isAdmin ? "/dashboard?tab=dos" : "/dashboard")
    } catch {
      toast.error("Unexpected error while deleting")
    } finally {
      setIsDeleting(false)
      setDeleteDialogOpen(false)
    }
  }

  // ── Render states ────────────────────────────────────────────────────────────
  const accentBg = isUnloading ? "bg-orange-600" : "bg-purple-600"
  const label = isUnloading ? "Unloading" : "Loading"

  if (initialLoading) {
    return (
      <div className="flex min-h-screen bg-gray-50">
        <Sidebar />
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
        </div>
      </div>
    )
  }

  if (accessError) {
    return (
      <div className="flex min-h-screen bg-gray-50">
        <Sidebar />
        <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
          <div className="h-14 w-14 rounded-full bg-red-100 flex items-center justify-center">
            <Clock className="h-7 w-7 text-red-500" />
          </div>
          <p className="text-base font-bold text-gray-900">Cannot Edit Operation</p>
          <p className="text-sm text-gray-500 max-w-xs">{accessError}</p>
          <Button variant="outline" onClick={() => router.back()} className="mt-2">
            <ArrowLeft className="h-4 w-4 mr-2" /> Go Back
          </Button>
        </div>
      </div>
    )
  }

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

  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar />
      <div className="flex-1 flex flex-col min-h-screen min-w-0">

        {/* Header */}
        <div className="bg-white border-b border-gray-200 px-4 py-3 flex items-center gap-3 sticky top-0 z-10">
          <button type="button" onClick={() => router.back()} className="text-gray-500 hover:text-gray-700">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <Truck className={`h-4 w-4 ${isUnloading ? "text-orange-600" : "text-purple-600"} flex-shrink-0`} />
          <div className="min-w-0 flex-1">
            <h1 className="text-base font-semibold text-gray-900 truncate">
              Edit {label} Operation #{taskId}
            </h1>
          </div>
          {isAdmin ? (
            <span className="text-[10px] bg-violet-50 text-violet-700 border border-violet-200 px-2 py-0.5 rounded-full font-semibold flex-shrink-0">
              Admin Full Edit
            </span>
          ) : isDOSupervisor ? (
            <span className="text-[10px] bg-violet-50 text-violet-700 border border-violet-200 px-2 py-0.5 rounded-full font-semibold flex-shrink-0">
              DO Edit (Unclaimed)
            </span>
          ) : (
            <span className="text-[10px] bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full font-semibold flex-shrink-0">
              Editable for 24h only
            </span>
          )}
          <button
            type="button"
            onClick={() => setDeleteDialogOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 text-xs font-semibold transition-colors flex-shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Delete</span>
          </button>
        </div>

        {/* Scrollable form body */}
        <div className={`flex-1 overflow-y-auto ${isDOSupervisor ? "pb-40 md:pb-24" : "pb-28 md:pb-24"}`}>
          <div className="w-full max-w-2xl mx-auto px-3 py-4 space-y-3">

            {/* Admin Controls: Type, Stage & Supervisor */}
            {isAdmin && (
              <div className="bg-white border border-gray-200 rounded-lg p-3 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
                  <UserCog className="h-3.5 w-3.5 text-violet-600" />
                  Stage, Type &amp; Supervisor
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <Label className="text-[11px] font-medium text-gray-500 mb-1 block">Operation Type</Label>
                    <Select value={taskType} onValueChange={(v) => setTaskType(v as TaskType)}>
                      <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="loading">Loading</SelectItem>
                        <SelectItem value="unloading">Unloading</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <Label className="text-[11px] font-medium text-gray-500 mb-1 block">Stage / Status</Label>
                    <Select value={status} onValueChange={(v) => setStatus(v as TaskStatus)}>
                      <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(Object.keys(STATUS_LABELS) as TaskStatus[]).map((st) => (
                          <SelectItem key={st} value={st}>{STATUS_LABELS[st]}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <Label className="text-[11px] font-medium text-gray-500 mb-1 block">Assigned Supervisor</Label>
                    <Select value={supervisorId || "__none__"} onValueChange={(v) => setSupervisorId(v === "__none__" ? "" : v)}>
                      <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Select supervisor" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">Unassigned</SelectItem>
                        {supervisors.map((s) => (
                          <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {status === "on_hold" && (
                  <div>
                    <Label className="text-[11px] font-medium text-rose-700 mb-1 block">Hold Reason</Label>
                    <Input
                      value={holdReason}
                      onChange={(e) => setHoldReason(e.target.value)}
                      placeholder="Reason for putting truck on hold…"
                      className="h-8 text-xs border-rose-200 focus-visible:ring-rose-400"
                    />
                  </div>
                )}
              </div>
            )}

            {/* DO Supervisor Operation Type switcher */}
            {isDOSupervisor && !isAdmin && (
              <div className="bg-white border border-gray-200 rounded-lg p-3">
                <Label className="text-xs font-medium text-gray-600 mb-1.5 block">Operation Type</Label>
                <div className="grid grid-cols-2 gap-2">
                  {(["loading", "unloading"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTaskType(t)}
                      className={`py-2 px-3 rounded-md text-xs font-semibold border transition-colors ${
                        taskType === t
                          ? t === "unloading"
                            ? "bg-orange-600 text-white border-orange-600"
                            : "bg-purple-600 text-white border-purple-600"
                          : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                      }`}
                    >
                      {t === "loading" ? "Loading" : "Unloading"}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Vehicle + Bay */}
            <div className="bg-white border border-gray-200 rounded-lg p-3">
              <div className={`grid ${isDOSupervisor && !isAdmin ? "grid-cols-1" : "grid-cols-2"} gap-2.5`}>
                <div>
                  <Label className="text-xs font-medium text-gray-600 mb-1 block">Vehicle No *</Label>
                  <Input
                    value={vehicleNo}
                    onChange={(e) => {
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
                {(!isDOSupervisor || isAdmin) && (
                  <div>
                    <Label className="text-xs font-medium text-gray-600 mb-1 flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-gray-400" />
                      Bay {status === "in_progress" || status === "completed" ? "*" : "(Optional)"}
                    </Label>
                    <Select value={bayNumber || "__none__"} onValueChange={(v) => setBayNumber(v === "__none__" ? "" : v)}>
                      <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Select bay" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">No Bay</SelectItem>
                        {Array.from({ length: 12 }, (_, i) => i + 1).map((bay) => (
                          <SelectItem key={bay} value={String(bay)}>Bay {bay}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            </div>

            {/* Date & Time */}
            {(!isDOSupervisor || isAdmin) && (
            <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2.5 flex items-center justify-between border-b border-gray-100">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
                  <Clock className={`h-3.5 w-3.5 ${isUnloading ? "text-orange-500" : "text-purple-500"}`} />
                  {label} Date &amp; Time {status !== "completed" && <span className="text-[10px] font-normal text-gray-400">(End optional until completed)</span>}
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
                  <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-9 text-xs px-2" />
                  <Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="h-9 text-xs px-2" />
                </div>
                <div className="grid grid-cols-[auto_1fr_1fr] gap-2 items-center">
                  <span className="text-xs font-semibold text-gray-500 w-8">End</span>
                  <Input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className={`h-9 text-xs px-2 ${dateTimeError ? "border-red-500 focus-visible:ring-red-400" : ""}`}
                  />
                  <Input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className={`h-9 text-xs px-2 ${dateTimeError ? "border-red-500 focus-visible:ring-red-400" : ""}`}
                  />
                </div>
                {dateTimeError && (
                  <p className="text-red-500 text-[11px] mt-0.5 flex items-center gap-1">
                    <span>⚠</span> {dateTimeError}
                  </p>
                )}
              </div>
            </div>
            )}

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
              <div className="px-3 py-2.5 space-y-3">
                {products.map((p) => {
                  const prodDur = calcShortDuration(p.startDate, p.startTime, p.endDate, p.endTime)
                  return (
                    <div key={p.rowKey} className="rounded-lg border border-gray-200/80 bg-gray-50/40 p-2.5 space-y-2">
                      <div
                        className={`grid gap-1.5 items-end ${
                          isAdmin && status !== "completed"
                            ? "grid-cols-1 sm:grid-cols-[1fr_76px_76px_112px_32px]"
                            : isAdmin
                              ? "grid-cols-1 sm:grid-cols-[1fr_76px_76px_32px]"
                              : "grid-cols-[1fr_84px_32px]"
                        }`}
                      >
                        <div>
                          <p className="text-[10px] text-gray-500 mb-0.5 font-medium">Product</p>
                          <Select value={p.productCode} onValueChange={(v) => updateProduct(p.rowKey, "productCode", v)}>
                            <SelectTrigger className="h-8 text-xs bg-white">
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
                              <div
                                className="flex items-center gap-1.5 px-2 py-1.5 border-b border-gray-100"
                                onPointerDown={(e) => e.stopPropagation()}
                              >
                                <Search className="h-3 w-3 text-gray-400 flex-shrink-0" />
                                <input
                                  autoFocus
                                  value={productSearch[p.rowKey] ?? ""}
                                  onChange={(e) => setProductSearch((ps) => ({ ...ps, [p.rowKey]: e.target.value }))}
                                  onKeyDown={(e) => e.stopPropagation()}
                                  placeholder="Search products…"
                                  className="text-xs outline-none bg-transparent flex-1 placeholder:text-gray-400"
                                />
                              </div>
                              {productOptions
                                .filter((o) => {
                                  const q = (productSearch[p.rowKey] ?? "").toLowerCase()
                                  return !q || o.name.toLowerCase().includes(q) || o.value.toLowerCase().includes(q)
                                })
                                .map((o) => (
                                  <SelectItem key={o.value} value={o.value}>
                                    <span className="font-semibold">{o.name}</span>
                                    <span className="text-gray-400 text-[10px] ml-1">{o.value}</span>
                                  </SelectItem>
                                ))}
                            </SelectContent>
                          </Select>
                        </div>

                        {(isAdmin || isDOSupervisor) && (
                          <div>
                            <p className="text-[10px] text-gray-500 mb-0.5 font-medium">
                              Planned {p.unit ? `(${p.unit})` : ""}
                            </p>
                            <Input
                              type="number"
                              min="0"
                              value={p.plannedQuantity}
                              onChange={(e) => updateProduct(p.rowKey, "plannedQuantity", e.target.value)}
                              placeholder="0"
                              className="h-8 text-xs px-2 bg-white"
                            />
                          </div>
                        )}

                        {(!isDOSupervisor || isAdmin) && (
                        <div>
                          <p className="text-[10px] text-gray-500 mb-0.5 font-medium">
                            {isAdmin ? "Loaded" : "Qty"} {p.unit ? `(${p.unit})` : ""}
                          </p>
                          <Input
                            type="number"
                            min="0"
                            value={p.quantity}
                            onChange={(e) => updateProduct(p.rowKey, "quantity", e.target.value)}
                            placeholder="0"
                            className="h-8 text-xs px-2 bg-white"
                          />
                        </div>
                        )}

                        {isAdmin && status !== "completed" && (
                          <div>
                            <p className="text-[10px] text-gray-500 mb-0.5 font-medium">Item Status</p>
                            <Select value={p.status} onValueChange={(v) => updateProduct(p.rowKey, "status", v)}>
                              <SelectTrigger className="h-8 text-xs bg-white"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {(Object.keys(PRODUCT_STATUS_LABELS) as ProductStatus[]).map((ps) => (
                                  <SelectItem key={ps} value={ps}>{PRODUCT_STATUS_LABELS[ps]}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}

                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => removeProductRow(p.rowKey)}
                            className="h-8 w-8 flex items-center justify-center rounded-md border border-gray-200 bg-white text-red-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Individual Product Timing (matches Supervisor Start / End IST + Duration view) */}
                      {(!isDOSupervisor || isAdmin) && (
                      <div className="bg-white border border-gray-100 rounded-md px-2.5 py-2 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 flex items-center gap-1">
                            <Clock className="h-3 w-3 text-gray-400" />
                            Product Timing (IST)
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              prodDur.invalid
                                ? "bg-red-100 text-red-700"
                                : prodDur.label !== "—"
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : "bg-gray-100 text-gray-500"
                            }`}
                          >
                            Duration: {prodDur.label}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="grid grid-cols-[auto_1fr_1fr] gap-1.5 items-center">
                            <span className="text-[11px] font-medium text-gray-500 w-7">Start</span>
                            <Input
                              type="date"
                              value={p.startDate}
                              onChange={(e) => updateProduct(p.rowKey, "startDate", e.target.value)}
                              className="h-7 text-[11px] px-1.5"
                            />
                            <Input
                              type="time"
                              value={p.startTime}
                              onChange={(e) => updateProduct(p.rowKey, "startTime", e.target.value)}
                              className="h-7 text-[11px] px-1.5"
                            />
                          </div>
                          <div className="grid grid-cols-[auto_1fr_1fr] gap-1.5 items-center">
                            <span className="text-[11px] font-medium text-gray-500 w-7">End</span>
                            <Input
                              type="date"
                              value={p.endDate}
                              onChange={(e) => updateProduct(p.rowKey, "endDate", e.target.value)}
                              className={`h-7 text-[11px] px-1.5 ${prodDur.invalid ? "border-red-400" : ""}`}
                            />
                            <Input
                              type="time"
                              value={p.endTime}
                              onChange={(e) => updateProduct(p.rowKey, "endTime", e.target.value)}
                              className={`h-7 text-[11px] px-1.5 ${prodDur.invalid ? "border-red-400" : ""}`}
                            />
                          </div>
                        </div>

                        {/* Multi-attempt supervisor contributions if split by handover / hold */}
                        {p.runs.length > 1 && (
                          <div className="pt-1.5 mt-1.5 border-t border-gray-100 space-y-1.5">
                            <p className="text-[10px] font-semibold text-indigo-700">
                              Supervisor Attempts ({p.runs.length})
                            </p>
                            {p.runs.map((run, rIdx) => (
                              <div
                                key={run.id}
                                className="grid grid-cols-1 sm:grid-cols-[1fr_68px_135px_135px] gap-1.5 items-center bg-indigo-50/50 rounded px-2 py-1"
                              >
                                <span className="text-[10px] font-medium text-indigo-900 truncate">
                                  Attempt #{rIdx + 1} · {run.supervisorName}
                                </span>
                                <Input
                                  type="number"
                                  min="0"
                                  value={run.quantityLoaded}
                                  onChange={(e) => updateProductRun(p.rowKey, run.id, "quantityLoaded", e.target.value)}
                                  className="h-7 text-[11px] px-1.5 bg-white"
                                  title="Attempt quantity"
                                />
                                <div className="flex items-center gap-1">
                                  <span className="text-[10px] text-gray-400">S</span>
                                  <Input
                                    type="time"
                                    value={run.startTime}
                                    onChange={(e) => updateProductRun(p.rowKey, run.id, "startTime", e.target.value)}
                                    className="h-7 text-[11px] px-1 bg-white"
                                  />
                                </div>
                                <div className="flex items-center gap-1">
                                  <span className="text-[10px] text-gray-400">E</span>
                                  <Input
                                    type="time"
                                    value={run.endTime}
                                    onChange={(e) => updateProductRun(p.rowKey, run.id, "endTime", e.target.value)}
                                    className="h-7 text-[11px] px-1 bg-white"
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      )}
                    </div>
                  )
                })}
                <button
                  type="button"
                  onClick={addProductRow}
                  className="w-full flex items-center justify-center gap-1 text-xs text-gray-500 hover:text-gray-700 border border-dashed border-gray-200 rounded-md py-1.5 hover:border-gray-300 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" /> Add product
                </button>
              </div>
            </div>

            {/* Loaders */}
            {(!isDOSupervisor || isAdmin) && (
            <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2.5 flex items-center justify-between border-b border-gray-100">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
                  <Users className="h-3.5 w-3.5 text-gray-400" /> Loaders
                  {selectedLoaders.length > 0 && (
                    <span className="bg-purple-100 text-purple-700 text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                      {selectedLoaders.length}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setShowLoaders((v) => !v)}
                  className="flex items-center gap-1 text-xs text-purple-600 hover:text-purple-800 font-medium"
                >
                  <Plus className="h-3.5 w-3.5" /> {showLoaders ? "Close" : "Add"}
                </button>
              </div>
              <div className="px-3 py-2 space-y-2">
                {showLoaders && (
                  <div className="border border-gray-200 rounded-lg overflow-hidden">
                    <div className="px-2 py-1.5 border-b border-gray-100">
                      <div className="flex items-center gap-1.5 bg-gray-50 rounded-md px-2 py-1">
                        <Search className="h-3 w-3 text-gray-400 flex-shrink-0" />
                        <input
                          value={loaderSearch}
                          onChange={(e) => setLoaderSearch(e.target.value)}
                          placeholder="Search loaders…"
                          className="text-xs bg-transparent outline-none flex-1"
                        />
                      </div>
                    </div>
                    <div className="max-h-36 overflow-y-auto divide-y divide-gray-50">
                      {allLoaders
                        .filter(
                          (l) =>
                            l.name.toLowerCase().includes(loaderSearch.toLowerCase()) &&
                            !selectedLoaders.find((s) => s.id === l.id),
                        )
                        .map((l) => (
                          <button
                            key={l.id}
                            type="button"
                            onClick={() => {
                              setSelectedLoaders((prev) => [...prev, l])
                              setShowLoaders(false)
                            }}
                            className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-gray-50 transition-colors"
                          >
                            <div className="h-6 w-6 rounded-full bg-purple-100 flex items-center justify-center flex-shrink-0">
                              <span className="text-[9px] font-black text-purple-700">
                                {l.name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2)}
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
                    {selectedLoaders.map((l) => (
                      <span
                        key={l.id}
                        className="flex items-center gap-1 bg-purple-50 text-purple-800 text-xs font-medium px-2.5 py-1 rounded-full border border-purple-100"
                      >
                        {l.name}
                        <button
                          type="button"
                          onClick={() => setSelectedLoaders((prev) => prev.filter((x) => x.id !== l.id))}
                          className="ml-0.5 text-purple-400 hover:text-purple-700 text-sm leading-none"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-gray-400 italic py-0.5">No loaders selected</p>
                )}
              </div>
            </div>
            )}

            {/* BOPTs */}
            {(!isDOSupervisor || isAdmin) && (
            <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
              <div className="px-3 py-2.5 flex items-center justify-between border-b border-gray-100">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
                  <HardHat className="h-3.5 w-3.5 text-gray-400" /> BOPT Operators
                  {selectedBopts.length > 0 && (
                    <span className="bg-amber-100 text-amber-700 text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                      {selectedBopts.length}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setShowBopts((v) => !v)}
                  className="flex items-center gap-1 text-xs text-amber-600 hover:text-amber-800 font-medium"
                >
                  <Plus className="h-3.5 w-3.5" /> {showBopts ? "Close" : "Add"}
                </button>
              </div>
              <div className="px-3 py-2 space-y-2">
                {showBopts && (
                  <div className="border border-gray-200 rounded-lg overflow-hidden">
                    <div className="px-2 py-1.5 border-b border-gray-100">
                      <div className="flex items-center gap-1.5 bg-gray-50 rounded-md px-2 py-1">
                        <Search className="h-3 w-3 text-gray-400 flex-shrink-0" />
                        <input
                          value={boptSearch}
                          onChange={(e) => setBoptSearch(e.target.value)}
                          placeholder="Search BOPT…"
                          className="text-xs bg-transparent outline-none flex-1"
                        />
                      </div>
                    </div>
                    <div className="max-h-36 overflow-y-auto divide-y divide-gray-50">
                      {allBopts
                        .filter(
                          (b) =>
                            b.name.toLowerCase().includes(boptSearch.toLowerCase()) &&
                            !selectedBopts.find((s) => s.id === b.id),
                        )
                        .map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => {
                              setSelectedBopts((prev) => [...prev, b])
                              setShowBopts(false)
                            }}
                            className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-gray-50 transition-colors"
                          >
                            <div className="h-6 w-6 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                              <span className="text-[9px] font-black text-amber-700">
                                {b.name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2)}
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
                    {selectedBopts.map((b) => (
                      <span
                        key={b.id}
                        className="flex items-center gap-1 bg-amber-50 text-amber-800 text-xs font-medium px-2.5 py-1 rounded-full border border-amber-100"
                      >
                        {b.name}
                        <button
                          type="button"
                          onClick={() => setSelectedBopts((prev) => prev.filter((x) => x.id !== b.id))}
                          className="ml-0.5 text-amber-400 hover:text-amber-700 text-sm leading-none"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-gray-400 italic py-0.5">No BOPT operators selected</p>
                )}
              </div>
            </div>
            )}

          </div>
        </div>

        {/* Fixed Action Footer */}
        <div
          className={`fixed left-0 right-0 md:left-64 bg-white border-t border-gray-200 px-4 py-3 z-40 ${
            isDOSupervisor ? "bottom-16 md:bottom-0" : "bottom-0"
          }`}
        >
          <div className="max-w-2xl mx-auto flex items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteDialogOpen(true)}
              disabled={isSaving || isDeleting}
              className="h-11 px-4 text-sm font-semibold text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
            >
              <Trash2 className="h-4 w-4 mr-1.5" /> Delete
            </Button>
            <Button
              onClick={handleSave}
              disabled={isSaving || saved || isDeleting}
              className={`flex-1 h-11 text-sm font-semibold text-white ${isUnloading ? "bg-orange-600 hover:bg-orange-700" : "bg-purple-600 hover:bg-purple-700"}`}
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

        {/* Delete Confirmation Modal */}
        {deleteDialogOpen && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-xl border border-gray-200 max-w-md w-full p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">Delete Operation #{taskId}?</h3>
                  <p className="text-xs text-gray-600 mt-1">
                    This permanently deletes <span className="font-semibold text-gray-900">{vehicleNo || "this task"}</span>{" "}
                    and all associated products, sessions, and submissions, and releases locked loaders.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeleteDialogOpen(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleDelete}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-xl transition-colors"
                >
                  {isDeleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  {isDeleting ? "Deleting..." : "Confirm Delete"}
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
      {isDOSupervisor && <DoSupervisorNav />}
    </div>
  )
}

export default function EditTaskPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center items-center min-h-screen bg-gray-50">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-800" />
        </div>
      }
    >
      <EditTaskInner />
    </Suspense>
  )
}

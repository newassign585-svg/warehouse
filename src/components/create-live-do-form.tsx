"use client"

import type React from "react"
import { useState, useEffect, useCallback, useMemo } from "react"
import {
  ArrowLeft, X, Plus, Minus, Users, Truck, Package, Trash2, MapPin, HardHat,
  ChevronDown, ChevronUp, Search, Play, UserCog, Layers, Link2, Clock, AlertTriangle, CheckSquare, Square,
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
import { TRUCK_TYPES, getTruckTypeSpec, computeProductEtcMinutes, formatEtcMinutes } from "@/lib/truck-types"
import { UNLOAD_REASONS } from "@/lib/reason-masters"
import Sidebar from "@/components/sidebar"
import DoSupervisorNav, { readDoSupNavMemory } from "@/components/do-supervisor-nav"
import { getTaskDoNumbers, normalizeLiveDoTask, type LiveDoTask } from "@/types/live-do-types"

interface ProductOption {
  id: number
  value: string
  label: string
  name: string
  unit: string
  unit_weight: number
}

interface ProductRow {
  id: number
  productId?: number
  productCode: string
  productName: string
  quantity: string
  unit: string
  unit_weight: number
  total_weight: number
  maxQuantity?: number
  selected?: boolean
}

interface DoBlock {
  key: number
  open: boolean
  existingDoId?: number
  physicalDoNumber: string
  products: ProductRow[]
}

interface LoadedSourceTask {
  id: number
  truck_type: string | null
  completed_at: string | null
  do_master: {
    id: number
    do_number: string
    physical_do_number: string | null
    vehicle_no: string | null
  } | null
  loading_task_dos?: Array<{
    id: number
    do_id: number
    sort_order: number
    do_master: {
      id: number
      do_number: string
      physical_do_number: string | null
      vehicle_no: string | null
    } | null
  }>
  description: string | null
  loading_task_products: Array<{
    id: number
    product_id: number
    do_id?: number | null
    planned_quantity: number
    actual_quantity: number | null
    loaded_quantity?: number
    already_unloaded_quantity?: number
    remaining_unloadable_quantity?: number
    product: {
      id: number
      product_code: string
      name: string
      unit: string | null
      unit_weight: number | null
    } | null
  }>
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

function emptyProductRow(id: number): ProductRow {
  return { id, productCode: "", productName: "", quantity: "", unit: "", unit_weight: 0, total_weight: 0, selected: true }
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
        {open ? <ChevronUp className="h-3.5 w-3.5 text-gray-400" /> : <ChevronDown className="h-3.5 w-3.5 text-gray-400" />}
      </button>
      {open && <div className="px-3 pb-3 pt-1 border-t border-gray-100">{children}</div>}
    </div>
  )
}

export default function CreateLiveDoForm({
  initialTaskType,
  showProductCode = false,
}: {
  initialTaskType: "loading" | "unloading"
  showProductCode?: boolean
}) {
  const { user, isAdmin, isDOSupervisor, isLoadingSupervisor, isLoading: authLoading } = useUser()
  const router = useRouter()
  const searchParams = useSearchParams()
  const initialBayParam = searchParams.get("bay") ?? ""
  const validInitialBay =
    /^\d+$/.test(initialBayParam) && Number(initialBayParam) >= 1 && Number(initialBayParam) <= 12
      ? String(Number(initialBayParam))
      : ""
  const supabase = createClientComponentClient()

  const [taskType, setTaskType] = useState<"loading" | "unloading">(initialTaskType)
  const [truckType, setTruckType] = useState("")
  const [unloadReason, setUnloadReason] = useState("")
  const [loadedSources, setLoadedSources] = useState<LoadedSourceTask[]>([])
  const [sourceSearch, setSourceSearch] = useState("")
  const [selectedSourceTask, setSelectedSourceTask] = useState<LoadedSourceTask | null>(null)
  const [sourcesLoading, setSourcesLoading] = useState(false)
  const [sourcesError, setSourcesError] = useState<string | null>(null)
  const [vehicleNo, setVehicleNo] = useState("")
  const [vehicleError, setVehicleError] = useState("")
  const [bayNumber, setBayNumber] = useState(validInitialBay)
  const [busyBays, setBusyBays] = useState<Record<string, string>>({})
  const [supervisors, setSupervisors] = useState<Array<{ id: number; name: string }>>([])
  const [assignedSupervisorId, setAssignedSupervisorId] = useState("__unassigned__")

  // Late add-on detection: existing open truck tasks for the same vehicle
  const [openVehicleTasks, setOpenVehicleTasks] = useState<LiveDoTask[]>([])
  const [attachToTaskId, setAttachToTaskId] = useState<number | null>(null)

  // Multi-DO support: 1..10 DOs on the same vehicle dispatch
  const [doBlocks, setDoBlocks] = useState<DoBlock[]>([
    { key: 1, open: true, physicalDoNumber: "", products: [emptyProductRow(1)] },
  ])
  const [productOptions, setProductOptions] = useState<ProductOption[]>([])
  const [productSearch, setProductSearch] = useState<Record<string, string>>({})

  // Admin-only optional crew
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
  const accentBtn = isUnload ? "bg-orange-600 hover:bg-orange-700" : "bg-purple-600 hover:bg-purple-700"
  const accentText = isUnload ? "text-orange-600" : "text-purple-600"
  const accentChip = isUnload
    ? "bg-orange-50 border-orange-200 text-orange-800"
    : "bg-purple-50 border-purple-200 text-purple-800"

  const totalWeightTonnes =
    doBlocks.reduce(
      (sum, d) =>
        sum +
        d.products
          .filter((p) => (isUnload && selectedSourceTask ? p.selected !== false : true))
          .reduce((s, p) => s + (p.total_weight || 0), 0),
      0,
    ) / 1000

  const totalEtcMinutes = doBlocks.reduce(
    (sum, d) =>
      sum +
      d.products
        .filter((p) => (isUnload && selectedSourceTask ? p.selected !== false : true))
        .reduce((s, p) => s + (computeProductEtcMinutes(p.unit, p.total_weight) ?? 0), 0),
    0,
  )
  const truckSpec = getTruckTypeSpec(truckType)
  const isOverweight = Boolean(truckSpec && totalWeightTonnes > truckSpec.maxWeightT)

  useEffect(() => {
    if (taskType !== "unloading") return
    setSourcesLoading(true)
    setSourcesError(null)
    fetch("/api/do-tasks?completedLoadedForUnload=true", { cache: "no-store" })
      .then(async (r) => {
        const data = await r.json().catch(() => ({}))
        if (!r.ok) {
          throw new Error(data.error || `Failed to load trucks (${r.status})`)
        }
        setLoadedSources((data.tasks as LoadedSourceTask[]) ?? [])
      })
      .catch((err) => {
        setLoadedSources([])
        setSourcesError(err instanceof Error ? err.message : "Failed to load completed trucks")
      })
      .finally(() => setSourcesLoading(false))
  }, [taskType])

  const filteredLoadedSources = useMemo(() => {
    const q = sourceSearch.trim().toLowerCase()
    const qNoSpace = q.replace(/\s+/g, "")
    const withRemaining = loadedSources.filter((t) =>
      t.loading_task_products.some((p) => (p.remaining_unloadable_quantity ?? p.loaded_quantity ?? p.planned_quantity) > 0),
    )
    if (!q) return withRemaining.slice(0, 10)
    return withRemaining
      .filter((t) => {
        const phys = (t.do_master?.physical_do_number ?? "").toLowerCase()
        const sysDo = (t.do_master?.do_number ?? "").toLowerCase()
        const veh = (t.do_master?.vehicle_no ?? t.description ?? "").toLowerCase()
        const vehNoSpace = veh.replace(/\s+/g, "")
        const childDos = (t.loading_task_dos ?? [])
          .map((d) => `${d.do_master?.physical_do_number ?? ""} ${d.do_master?.do_number ?? ""}`.toLowerCase())
          .join(" ")
        return (
          phys.includes(q) ||
          sysDo.includes(q) ||
          veh.includes(q) ||
          vehNoSpace.includes(qNoSpace) ||
          childDos.includes(q)
        )
      })
      .slice(0, 15)
  }, [loadedSources, sourceSearch])

  const selectLoadedSource = (src: LoadedSourceTask) => {
    setSelectedSourceTask(src)
    const veh = src.do_master?.vehicle_no || src.description?.replace(/^UNLOADING:/, "") || ""
    setVehicleNo(formatVehicleNumber(veh))
    setVehicleError("")
    if (src.truck_type) setTruckType(src.truck_type)

    const toProductRow = (p: LoadedSourceTask["loading_task_products"][number], idx: number): ProductRow => {
      const rem = p.remaining_unloadable_quantity ?? 0
      const uw = Number(p.product?.unit_weight) || 0
      return {
        id: idx + 1,
        productId: p.product_id,
        productCode: p.product?.product_code ?? "",
        productName: p.product?.name ?? "",
        quantity: String(rem),
        maxQuantity: rem,
        unit: p.product?.unit ?? "",
        unit_weight: uw,
        total_weight: rem * uw,
        selected: true,
      }
    }

    const childDos = (src.loading_task_dos ?? []).slice().sort((a, b) => a.sort_order - b.sort_order)
    if (childDos.length > 1) {
      const blocks: DoBlock[] = childDos
        .map((cd, bIdx) => {
          const blockItems = src.loading_task_products
            .filter((p) => (p.do_id ?? src.do_master?.id) === cd.do_id && (p.remaining_unloadable_quantity ?? 0) > 0)
            .map((p, pIdx) => toProductRow(p, pIdx))
          return {
            key: bIdx + 1,
            open: true,
            existingDoId: cd.do_id,
            physicalDoNumber: cd.do_master?.physical_do_number || (!cd.do_master?.do_number?.startsWith("DF-") ? cd.do_master?.do_number ?? "" : ""),
            products: blockItems,
          }
        })
        .filter((b) => b.products.length > 0)
      if (blocks.length > 0) {
        setDoBlocks(blocks)
        return
      }
    }

    const rows = src.loading_task_products
      .filter((p) => (p.remaining_unloadable_quantity ?? 0) > 0)
      .map((p, idx) => toProductRow(p, idx))
    if (rows.length > 0) {
      setDoBlocks([
        {
          key: 1,
          open: true,
          existingDoId: src.do_master?.id ?? undefined,
          physicalDoNumber:
            src.do_master?.physical_do_number ||
            (src.do_master?.do_number && !src.do_master.do_number.startsWith("DF-") ? src.do_master.do_number : ""),
          products: rows,
        },
      ])
    }
  }

  const clearSelectedSource = () => {
    setSelectedSourceTask(null)
    setVehicleNo("")
    setVehicleError("")
    setTruckType("")
    setUnloadReason("")
    setDoBlocks([{ key: 1, open: true, physicalDoNumber: "", products: [emptyProductRow(1)] }])
  }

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
      supabase.from("product").select("id, product_code, name, unit, unit_weight").order("name"),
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
        (prodRes.data as Array<{
          id: number
          product_code: string
          name: string
          unit: string
          unit_weight: number
        }>).map((p) => ({
          id: Number(p.id),
          value: String(p.product_code ?? ""),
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

  // Check if entered valid vehicle already has an open/active dock session
  useEffect(() => {
    const clean = vehicleNo.trim()
    if (!clean || getVehicleValidationError(clean)) {
      setOpenVehicleTasks([])
      setAttachToTaskId(null)
      return
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/do-tasks?openForVehicle=${encodeURIComponent(clean)}`,
          { cache: "no-store" },
        )
        if (!res.ok) return
        const data = await res.json()
        const normalized = ((data.tasks as Record<string, unknown>[]) ?? [])
          .map(normalizeLiveDoTask)
          .filter((t) => t.task_type === taskType)
        setOpenVehicleTasks(normalized)
        if (normalized.length === 0) setAttachToTaskId(null)
      } catch {
        // Ignore non-critical check errors
      }
    }, 280)
    return () => clearTimeout(timer)
  }, [vehicleNo, taskType])

  const handleVehicleChange = (raw: string) => {
    const formatted = formatVehicleNumber(raw)
    setVehicleError(getVehicleValidationError(formatted))
    setVehicleNo(formatted)
  }

  // ── Multi-DO & Product State Mutators ───────────────────────────────────────
  const setDoCount = (nextCount: number) => {
    const clamped = Math.max(1, Math.min(10, nextCount))
    setDoBlocks((prev) => {
      if (clamped === prev.length) return prev
      if (clamped < prev.length) return prev.slice(0, clamped)
      const added: DoBlock[] = []
      let maxKey = Math.max(0, ...prev.map((d) => d.key))
      for (let i = prev.length; i < clamped; i++) {
        maxKey += 1
        added.push({ key: maxKey, open: true, physicalDoNumber: "", products: [emptyProductRow(1)] })
      }
      return [...prev, ...added]
    })
  }

  const toggleDoOpen = (doKey: number) => {
    setDoBlocks((prev) => prev.map((d) => (d.key === doKey ? { ...d, open: !d.open } : d)))
  }

  const addProductRow = (doKey: number) => {
    setDoBlocks((prev) =>
      prev.map((d) => {
        if (d.key !== doKey) return d
        const nextId = Math.max(0, ...d.products.map((p) => p.id)) + 1
        return { ...d, products: [...d.products, emptyProductRow(nextId)] }
      }),
    )
  }

  const removeProductRow = (doKey: number, prodId: number) => {
    setDoBlocks((prev) =>
      prev.map((d) => {
        if (d.key !== doKey || d.products.length <= 1) return d
        return { ...d, products: d.products.filter((p) => p.id !== prodId) }
      }),
    )
  }

  const updateProduct = (doKey: number, prodId: number, field: "productId" | "quantity", value: string) => {
    const searchKey = `${doKey}-${prodId}`
    if (field === "productId") {
      setProductSearch((prev) => ({ ...prev, [searchKey]: "" }))
    }
    setDoBlocks((prev) =>
      prev.map((d) => {
        if (d.key !== doKey) return d
        return {
          ...d,
          products: d.products.map((p) => {
            if (p.id !== prodId) return p
            if (field === "productId") {
              const sel = productOptions.find((o) => String(o.id) === value)
              const qty = Number(p.quantity) || 0
              const uw = sel?.unit_weight ?? 0
              return {
                ...p,
                productId: sel?.id,
                productCode: sel?.value ?? "",
                productName: sel?.name ?? "",
                unit: sel?.unit ?? "",
                unit_weight: uw,
                total_weight: qty * uw,
              }
            }
            let qty = Number(value) || 0
            if (p.maxQuantity !== undefined && qty > p.maxQuantity) {
              qty = p.maxQuantity
              value = String(p.maxQuantity)
            }
            return { ...p, quantity: value, total_weight: qty * p.unit_weight }
          }),
        }
      }),
    )
  }

  const getInitials = (name: string) =>
    name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2)

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    const cleanVehicle = vehicleNo.trim()
    if (!cleanVehicle) {
      toast.error("Vehicle number is required")
      return
    }
    const vErr = getVehicleValidationError(cleanVehicle)
    if (vErr) {
      setVehicleError(vErr)
      toast.error(`Invalid vehicle number: ${vErr}`)
      return
    }

    if (taskType === "unloading") {
      if (!selectedSourceTask) {
        toast.error("Please search and select a completed loaded truck to unload")
        return
      }
      if (!unloadReason.trim()) {
        toast.error("Please enter the unloading reason")
        return
      }
    }

    const isDirectAssign =
      !isUnload && !attachToTaskId && isAdmin && assignedSupervisorId && assignedSupervisorId !== "__unassigned__"
    if (!isDOSupervisor && isDirectAssign && !bayNumber) {
      toast.error("Please select a bay when assigning a supervisor")
      return
    }

    const dosPayload: Array<{
      physicalDoNumber: string
      existingDoId?: number
      products: Array<{ productId?: number; productCode: string; quantity: number }>
    }> = []

    if (isUnload) {
      for (const block of doBlocks) {
        const valid = block.products
          .filter((p) => p.selected !== false)
          .filter((p) => (p.productId || p.productCode) && Number(p.quantity) > 0)
        if (valid.length === 0) continue
        dosPayload.push({
          physicalDoNumber: block.physicalDoNumber.trim(),
          ...(block.existingDoId ? { existingDoId: block.existingDoId } : {}),
          products: valid.map((p) => ({
            ...(p.productId ? { productId: p.productId } : {}),
            productCode: p.productCode,
            quantity: Number(p.quantity),
          })),
        })
      }
      if (dosPayload.length === 0) {
        toast.error("Select at least one product with unload quantity > 0")
        return
      }
    } else {
      for (let i = 0; i < doBlocks.length; i++) {
        const phys = doBlocks[i].physicalDoNumber.trim()
        if (!phys) {
          toast.error(`DO ${i + 1}: DO Number is required`)
          return
        }
        const valid = doBlocks[i].products.filter((p) => (p.productId || p.productCode) && Number(p.quantity) > 0)
        if (valid.length === 0) {
          toast.error(`DO ${i + 1}: Add at least one product with quantity > 0`)
          return
        }
        dosPayload.push({
          physicalDoNumber: phys,
          products: valid.map((p) => ({
            ...(p.productId ? { productId: p.productId } : {}),
            productCode: p.productCode,
            quantity: Number(p.quantity),
          })),
        })
      }
    }

    setIsSubmitting(true)
    try {
      const shiftId =
        typeof window !== "undefined"
          ? localStorage.getItem("current_shift_id")
            ? Number(localStorage.getItem("current_shift_id"))
            : null
          : null

      const res = await fetch("/api/do-tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskType,
          truckType: truckType || null,
          vehicleNo: cleanVehicle,
          ...(taskType === "unloading"
            ? {
                unloadReason: unloadReason.trim(),
                sourceTaskId: selectedSourceTask?.id ?? null,
              }
            : {}),
          ...(!isDOSupervisor && !attachToTaskId && bayNumber ? { bayNumber } : {}),
          shiftId,
          ...(isDirectAssign ? { supervisorId: Number(assignedSupervisorId) } : {}),
          ...(attachToTaskId ? { attachToTaskId } : {}),
          dos: dosPayload,
          ...(!isDOSupervisor && !attachToTaskId
            ? {
                loaderIds: selectedLoaders.map((l) => l.id),
                boptIds: selectedBopts.map((b) => b.id),
              }
            : {}),
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || "Failed to create DO")
      }

      const doNums: string[] = Array.isArray(data.doNumbers)
        ? data.doNumbers
        : data.doNumber
          ? [data.doNumber]
          : []
      const numsLabel = doNums.join(", ")

      if (isUnload) {
        toast.success(`Unloading scheduled for ${cleanVehicle}!`, {
          description: "Linked to existing DO. Loading Supervisors can now assign a bay and unload.",
        })
      } else if (data.attached) {
        toast.success(`Attached ${numsLabel || "DO(s)"} to ${cleanVehicle}!`)
      } else if (isDOSupervisor) {
        toast.success(`${doBlocks.length > 1 ? `${doBlocks.length} DOs` : `DO ${numsLabel}`} created!`, {
          description: doBlocks.length > 1 ? numsLabel : "Ready for Loading Supervisors to claim and start.",
        })
      } else if (isAdmin) {
        toast.success(`${doBlocks.length > 1 ? `${doBlocks.length} DOs` : `DO ${numsLabel}`} created!`)
      }

      const mem = readDoSupNavMemory()
      const backTab = mem.tab && mem.tab !== "home" ? `tab=${mem.tab}` : ""
      const backDate = mem.date ? `date=${encodeURIComponent(mem.date)}` : ""
      const qs = [backTab, backDate].filter(Boolean).join("&")
      router.push(isAdmin ? "/dashboard?tab=dos" : qs ? `/dashboard?${qs}` : "/dashboard")
    } catch (err) {
      toast.error("Failed to create DO", {
        description: err instanceof Error ? err.message : "Unexpected error",
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  if (isLoadingSupervisor) {
    return (
      <div className="flex min-h-screen bg-gray-50">
        <Sidebar />
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center">
            <Truck className="h-6 w-6" />
          </div>
          <h2 className="text-base font-bold text-gray-900">DO Creation Moved to DO Supervisor</h2>
          <p className="text-xs text-gray-500 max-w-sm">
            Loading Supervisors no longer create DOs. Search by DO Number or Vehicle Number on your dashboard to claim and start loading an available DO.
          </p>
          <Link href="/dashboard">
            <Button className="bg-purple-600 hover:bg-purple-700 text-white text-xs">
              <ArrowLeft className="h-3.5 w-3.5 mr-1.5" /> Back to Dashboard
            </Button>
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen bg-gray-50 overflow-x-hidden max-w-full">
      <Sidebar />
      <div className="flex-1 flex flex-col min-h-screen bg-gray-50 min-w-0 max-w-full overflow-x-hidden">
        {/* Header */}
        <div className="bg-white border-b border-gray-200 px-4 py-3 flex items-center gap-3 sticky top-0 z-10">
          <Link href={isAdmin ? "/dashboard?tab=dos" : "/dashboard"} className="text-gray-500 hover:text-gray-700">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <Truck className={`h-4 w-4 ${accentText} flex-shrink-0`} />
          <h1 className="text-base font-semibold text-gray-900">
            Create Dispatch Order{doBlocks.length > 1 ? "s" : ""}
          </h1>
          <div className="ml-auto flex items-center gap-2 flex-shrink-0">
            {doBlocks.length > 1 && (
              <span className="text-[10px] font-bold bg-purple-100 text-purple-800 px-2 py-0.5 rounded-full">
                {doBlocks.length} DOs
              </span>
            )}
            <div className="flex flex-col items-end">
              <span className="text-[11px] text-gray-400">{isUnload ? "Unloading" : "Loading"}</span>
              {user?.name && <span className="text-xs font-semibold text-gray-700">{user.name}</span>}
            </div>
          </div>
        </div>

        {/* Form */}
        <div className="flex-1 overflow-y-auto pb-24 md:pb-8">
          <div className={`w-full mx-auto px-3 md:px-6 py-3 md:py-6 ${isDOSupervisor ? "max-w-2xl" : "max-w-lg md:max-w-5xl"}`}>
            <form
              onSubmit={handleSubmit}
              className={
                isDOSupervisor
                  ? "space-y-3"
                  : "space-y-2.5 md:space-y-0 md:grid md:grid-cols-12 md:gap-5 md:items-start"
              }
            >
              <div className={isDOSupervisor ? "space-y-3" : "space-y-2.5 md:space-y-3 md:col-span-7"}>
                {/* Operation Type Switcher */}
                <div className="grid grid-cols-2 gap-1.5 bg-gray-100 p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      if (taskType === "loading") return
                      setTaskType("loading")
                      clearSelectedSource()
                    }}
                    className={`py-1.5 text-xs font-semibold rounded-md transition-all ${
                      taskType === "loading" ? "bg-purple-600 text-white shadow-sm" : "text-gray-600 hover:text-gray-900"
                    }`}
                  >
                    Loading
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (taskType === "unloading") return
                      setTaskType("unloading")
                      clearSelectedSource()
                      setAttachToTaskId(null)
                    }}
                    className={`py-1.5 text-xs font-semibold rounded-md transition-all ${
                      taskType === "unloading" ? "bg-orange-600 text-white shadow-sm" : "text-gray-600 hover:text-gray-900"
                    }`}
                  >
                    Unloading
                  </button>
                </div>

                {/* Unloading: Search Loaded Truck by DO No or Vehicle No (required) */}
                {isUnload && (
                  <div className="bg-orange-50/70 border border-orange-200 rounded-xl p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-orange-900 flex items-center gap-1.5">
                        <Search className="h-3.5 w-3.5 text-orange-600" />
                        Select Completed Loaded Truck (DO No or Vehicle No)
                      </span>
                      {selectedSourceTask && (
                        <button type="button" onClick={clearSelectedSource} className="text-[11px] font-semibold text-orange-700 hover:underline">
                          Change Truck
                        </button>
                      )}
                    </div>
                    {!selectedSourceTask ? (
                      <>
                        <Input
                          value={sourceSearch}
                          onChange={(e) => setSourceSearch(e.target.value)}
                          placeholder="Type DO No or Vehicle No..."
                          className="h-9 text-xs bg-white"
                          autoFocus
                        />
                        {sourcesLoading ? (
                          <p className="text-[11px] text-orange-700">Loading completed trucks…</p>
                        ) : sourcesError ? (
                          <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded px-2 py-1.5">
                            Could not load trucks: {sourcesError} (Ensure the 20261215 SQL migration has been run in Supabase)
                          </p>
                        ) : filteredLoadedSources.length === 0 ? (
                          <p className="text-[11px] text-orange-800 bg-white border border-orange-200 rounded-lg px-3 py-2.5">
                            No matching completed loaded trucks with remaining quantity found. Unloading is only available for trucks whose loading is already completed.
                          </p>
                        ) : (
                          <div className="max-h-72 overflow-y-auto divide-y divide-orange-100 bg-white border border-orange-200 rounded-lg">
                            {filteredLoadedSources.map((src) => {
                              const physList = Array.from(
                                new Set(
                                  [
                                    src.do_master?.physical_do_number,
                                    ...(src.loading_task_dos ?? []).map((d) => d.do_master?.physical_do_number),
                                  ].filter((v): v is string => Boolean(v && !v.startsWith("DF-"))),
                                ),
                              )
                              const phys = physList.length > 0 ? physList.join(", ") : "—"
                              const veh = src.do_master?.vehicle_no || src.description || "N/A"
                              const availCount = src.loading_task_products.filter((p) => (p.remaining_unloadable_quantity ?? 0) > 0).length
                              return (
                                <button
                                  key={src.id}
                                  type="button"
                                  onClick={() => selectLoadedSource(src)}
                                  className="w-full px-3 py-2.5 text-left hover:bg-orange-50 flex items-center justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-gray-900 truncate">
                                      {veh} <span className="font-mono text-orange-700 ml-1">DO: {phys}</span>
                                    </p>
                                    <p className="text-[10px] text-gray-500">
                                      {availCount} product{availCount !== 1 ? "s" : ""} available to unload
                                      {src.truck_type ? ` · ${src.truck_type}` : ""}
                                    </p>
                                  </div>
                                  <span className="text-[11px] font-bold text-orange-700 flex-shrink-0">Select →</span>
                                </button>
                              )
                            })}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="bg-white border border-orange-200 rounded-lg px-3 py-2 flex items-center justify-between text-xs">
                        <div>
                          <p className="font-bold text-gray-900">Linked Truck: {selectedSourceTask.do_master?.vehicle_no || "—"}</p>
                          <p className="text-[11px] text-orange-700">
                            Uses existing DO{doBlocks.length > 1 ? "s" : ""} ({doBlocks.map((d) => d.physicalDoNumber || "—").join(", ")}) — no separate DO created
                          </p>
                        </div>
                        <span className="text-[10px] font-bold bg-orange-100 text-orange-800 px-2 py-0.5 rounded-full">Linked</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Vehicle + Truck Type + Number of DOs Stepper */}
                {(!isUnload || selectedSourceTask) && (
                <div className="bg-white border border-gray-200 rounded-xl p-3 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <Label htmlFor="truckType" className="text-xs font-medium text-gray-600 mb-1 block">
                        Truck Type
                      </Label>
                      <Select value={truckType || "__none__"} onValueChange={(v) => setTruckType(v === "__none__" ? "" : v)} disabled={isSubmitting || isUnload}>
                        <SelectTrigger id="truckType" className="h-9 text-sm">
                          <SelectValue placeholder="Select truck type" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">Select truck type</SelectItem>
                          {TRUCK_TYPES.map((t) => (
                            <SelectItem key={t.code} value={t.code}>
                              {t.code} — Max {t.maxWeightT}T
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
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
                        disabled={isSubmitting || isUnload}
                        className={`h-9 text-sm ${vehicleError ? "border-red-500 focus-visible:ring-red-400" : ""}`}
                        maxLength={13}
                      />
                      {vehicleError && <p className="text-red-500 text-[10px] mt-0.5 leading-tight">{vehicleError}</p>}
                    </div>
                  </div>
                  {isUnload && (
                    <div>
                      <Label className="text-xs font-medium text-orange-800 mb-1.5 block">
                        Reason for Unloading * (Select one)
                      </Label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {UNLOAD_REASONS.map((reason) => {
                          const selected = unloadReason === reason
                          return (
                            <button
                              key={reason}
                              type="button"
                              disabled={isSubmitting}
                              onClick={() => setUnloadReason(reason)}
                              className={`px-3 py-2 rounded-lg border text-left text-xs font-semibold transition-all flex items-center justify-between gap-2 ${
                                selected
                                  ? "bg-orange-600 text-white border-orange-600 shadow-sm"
                                  : "bg-orange-50/40 text-gray-800 border-orange-200 hover:bg-orange-50"
                              }`}
                            >
                              <span className="truncate">{reason}</span>
                              {selected && <span className="text-[10px] font-bold">✓</span>}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                  {isOverweight && truckSpec && (
                    <div className="bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] text-amber-800">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600 flex-shrink-0" />
                      <span>
                        Total weight ({totalWeightTonnes.toFixed(2)} T) exceeds {truckSpec.code} max capacity ({truckSpec.maxWeightT} T).
                      </span>
                    </div>
                  )}
                  {!isDOSupervisor && !attachToTaskId && (
                    <div className="grid grid-cols-1">
                      <div>
                        <Label htmlFor="bayNumber" className="text-xs font-medium text-gray-600 mb-1 flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-gray-400" />
                          Bay {assignedSupervisorId && assignedSupervisorId !== "__unassigned__" ? "*" : "(Optional)"}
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
                  )}

                  {/* Number of DOs Stepper (Loading only) */}
                  {!isUnload && (
                  <div className="pt-2 border-t border-gray-100 flex items-center justify-between gap-3">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
                      <Layers className={`h-3.5 w-3.5 ${accentText}`} />
                      Number of DOs for this Vehicle
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={doBlocks.length <= 1 || isSubmitting}
                        onClick={() => setDoCount(doBlocks.length - 1)}
                        className="h-7 w-7 rounded-lg border border-gray-200 bg-gray-50 hover:bg-gray-100 disabled:opacity-40 flex items-center justify-center text-gray-700"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-6 text-center text-sm font-black text-gray-900">{doBlocks.length}</span>
                      <button
                        type="button"
                        disabled={doBlocks.length >= 10 || isSubmitting}
                        onClick={() => setDoCount(doBlocks.length + 1)}
                        className="h-7 w-7 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 disabled:opacity-40 flex items-center justify-center text-purple-700"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  )}

                  {/* Existing open truck banner (Late DO attachment, Loading only) */}
                  {!isUnload && openVehicleTasks.length > 0 && (
                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-2.5 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-1.5 text-blue-900">
                          <Link2 className="h-3.5 w-3.5 text-blue-600 flex-shrink-0 mt-0.5" />
                          <div>
                            <p className="font-bold">
                              {vehicleNo} already has an open dispatch
                              {openVehicleTasks[0].bay_number ? ` on Bay ${openVehicleTasks[0].bay_number}` : ""}
                            </p>
                            <p className="text-[11px] text-blue-700 mt-0.5">
                              DO(s): {getTaskDoNumbers(openVehicleTasks[0]).join(", ") || `#${openVehicleTasks[0].id}`}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setAttachToTaskId((prev) =>
                              prev === openVehicleTasks[0].id ? null : openVehicleTasks[0].id,
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex-shrink-0 transition-colors ${
                            attachToTaskId === openVehicleTasks[0].id
                              ? "bg-blue-600 text-white"
                              : "bg-white text-blue-700 border border-blue-300 hover:bg-blue-100"
                          }`}
                        >
                          {attachToTaskId === openVehicleTasks[0].id ? "Attached ✓" : "Attach to Same Truck"}
                        </button>
                      </div>
                    </div>
                  )}

                  {isAdmin && !attachToTaskId && (
                    <div className="pt-1 border-t border-gray-100">
                      <Label htmlFor="supervisorAssign" className="text-xs font-medium text-gray-600 mb-1 flex items-center gap-1">
                        <UserCog className="h-3.5 w-3.5 text-purple-600" /> Assign Supervisor (Optional)
                      </Label>
                      <Select value={assignedSupervisorId} onValueChange={setAssignedSupervisorId} disabled={isSubmitting}>
                        <SelectTrigger id="supervisorAssign" className="h-9 text-sm">
                          <SelectValue placeholder="Unassigned Pool (Any Loading Supervisor)" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__unassigned__">Unassigned Pool (Any Loading Supervisor)</SelectItem>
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
                )}

                {/* Per-DO Product Accordions (DO 1, DO 2, DO 3, ...) */}
                {(!isUnload || selectedSourceTask) && doBlocks.map((doBlock, doIdx) => {
                  const doWtT =
                    doBlock.products
                      .filter((p) => (isUnload ? p.selected !== false : true))
                      .reduce((s, p) => s + (p.total_weight || 0), 0) / 1000
                  return (
                    <div key={doBlock.key} className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                      <button
                        type="button"
                        onClick={() => toggleDoOpen(doBlock.key)}
                        className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-gray-50 transition-colors"
                      >
                        <span className="flex items-center gap-1.5 text-xs font-bold text-gray-800">
                          <Package className={`h-3.5 w-3.5 ${accentText}`} />
                          DO {doIdx + 1} – Products *
                          <span className="text-[10px] font-medium text-gray-400">
                            ({doIdx + 1} of {doBlocks.length})
                          </span>
                          {doWtT > 0 && (
                            <span className="ml-1 bg-purple-100 text-purple-800 text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                              {doWtT.toFixed(2)} T
                            </span>
                          )}
                        </span>
                        {doBlock.open ? (
                          <ChevronUp className="h-3.5 w-3.5 text-gray-400" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
                        )}
                      </button>

                      {doBlock.open && (
                        <div className="px-3 pb-3 pt-2 border-t border-gray-100 space-y-2">
                          {isUnload ? (
                            <div className="flex items-center justify-between text-[11px] bg-gray-50 border border-gray-200 rounded-lg px-2.5 py-1.5">
                              <span className="text-gray-600 font-semibold">Linked DO No</span>
                              <span className="font-mono font-bold text-gray-900">
                                {doBlock.physicalDoNumber || "—"}
                              </span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <Label className="text-[11px] font-semibold text-gray-600 whitespace-nowrap">
                                DO No *
                              </Label>
                              <Input
                                value={doBlock.physicalDoNumber}
                                onChange={(e) =>
                                  setDoBlocks((prev) =>
                                    prev.map((d) =>
                                      d.key === doBlock.key ? { ...d, physicalDoNumber: e.target.value } : d,
                                    ),
                                  )
                                }
                                placeholder={`Enter DO No for DO ${doIdx + 1}`}
                                required
                                disabled={isSubmitting}
                                className="h-8 text-xs font-mono"
                              />
                            </div>
                          )}
                          {isUnload && selectedSourceTask && (
                            <div className="flex items-center justify-between text-[11px] bg-orange-50 px-2 py-1 rounded">
                              <span className="text-orange-800 font-semibold">Select items &amp; unload qty</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setDoBlocks((prev) =>
                                    prev.map((d) =>
                                      d.key === doBlock.key
                                        ? {
                                            ...d,
                                            products: d.products.map((p) => ({
                                              ...p,
                                              selected: d.products.some((x) => x.selected === false),
                                            })),
                                          }
                                        : d,
                                    ),
                                  )
                                }
                                className="font-bold text-orange-700 hover:underline"
                              >
                                {doBlock.products.some((x) => x.selected === false) ? "Select All" : "Unselect All"}
                              </button>
                            </div>
                          )}
                          <table className="w-full text-xs table-fixed">
                            <colgroup>
                              <col className="w-5" />
                              <col />
                              <col className="w-10" />
                              <col className="w-16" />
                              <col className="w-12" />
                              {!isUnload && <col className="w-6" />}
                            </colgroup>
                            <thead>
                              <tr className="text-[10px] text-gray-400 font-medium border-b border-gray-100">
                                <th className="py-1 text-left">#</th>
                                <th className="py-1 text-left">Product</th>
                                <th className="py-1 text-center">Unit</th>
                                <th className="py-1 text-center">Qty</th>
                                <th className="py-1 text-right pr-1">Wt(T)</th>
                                {!isUnload && <th className="py-1" />}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                              {doBlock.products.map((product, index) => {
                                const searchKey = `${doBlock.key}-${product.id}`
                                return (
                                  <tr key={product.id} className={isUnload && product.selected === false ? "opacity-45" : ""}>
                                    <td className="py-1.5 text-[11px] font-semibold text-gray-400">
                                      {isUnload && selectedSourceTask ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setDoBlocks((prev) =>
                                              prev.map((d) =>
                                                d.key === doBlock.key
                                                  ? {
                                                      ...d,
                                                      products: d.products.map((x) =>
                                                        x.id === product.id ? { ...x, selected: x.selected === false } : x,
                                                      ),
                                                    }
                                                  : d,
                                              ),
                                            )
                                          }
                                          className="text-orange-600"
                                        >
                                          {product.selected !== false ? (
                                            <CheckSquare className="h-3.5 w-3.5" />
                                          ) : (
                                            <Square className="h-3.5 w-3.5 text-gray-400" />
                                          )}
                                        </button>
                                      ) : (
                                        index + 1
                                      )}
                                    </td>
                                    <td className="py-1.5 pr-1 max-w-0 overflow-hidden">
                                      {isUnload ? (
                                        <div
                                          className="text-xs font-semibold text-gray-800 truncate"
                                          title={
                                            showProductCode && product.productCode
                                              ? `${product.productCode} — ${product.productName || product.productCode}`
                                              : product.productName
                                          }
                                        >
                                          {showProductCode && product.productCode && product.productName && (
                                            <span className="font-mono text-[10px] text-purple-700 mr-1">
                                              {product.productCode}
                                            </span>
                                          )}
                                          {product.productName || product.productCode}
                                          {product.maxQuantity !== undefined && (
                                            <span className="block text-[10px] font-normal text-gray-400">
                                              Max unloadable: {product.maxQuantity}
                                            </span>
                                          )}
                                        </div>
                                      ) : (
                                      <Select
                                        value={product.productId ? String(product.productId) : ""}
                                        onValueChange={(value) => updateProduct(doBlock.key, product.id, "productId", value)}
                                        disabled={isSubmitting}
                                      >
                                        <SelectTrigger className="w-full max-w-full min-w-0 h-7 text-xs px-2 border-gray-200 overflow-hidden [&>span]:truncate [&>span]:block [&>span]:min-w-0">
                                          <SelectValue placeholder="Select…" />
                                        </SelectTrigger>
                                        <SelectContent>
                                          <div
                                            className="flex items-center gap-1.5 px-2 py-1.5 border-b border-gray-100"
                                            onPointerDown={(e) => e.stopPropagation()}
                                          >
                                            <Search className="h-3 w-3 text-gray-400 flex-shrink-0" />
                                            <input
                                              autoFocus
                                              value={productSearch[searchKey] ?? ""}
                                              onChange={(e) =>
                                                setProductSearch((prev) => ({
                                                  ...prev,
                                                  [searchKey]: e.target.value,
                                                }))
                                              }
                                              onKeyDown={(e) => e.stopPropagation()}
                                              placeholder={showProductCode ? "Search by code or name…" : "Search products…"}
                                              className="text-xs outline-none bg-transparent flex-1 placeholder:text-gray-400"
                                            />
                                          </div>
                                          {productOptions
                                            .filter((opt) => {
                                              const q = (productSearch[searchKey] ?? "").toLowerCase()
                                              return (
                                                !q ||
                                                opt.name.toLowerCase().includes(q) ||
                                                opt.value.toLowerCase().includes(q)
                                              )
                                            })
                                            .map((opt) => (
                                              <SelectItem key={opt.id} value={String(opt.id)}>
                                                {showProductCode && opt.value ? (
                                                  <span className="font-semibold">
                                                    <span className="font-mono text-[11px] font-bold text-purple-700 mr-1.5">
                                                      {opt.value}
                                                    </span>
                                                    <span>{opt.name}</span>
                                                  </span>
                                                ) : (
                                                  <span className="font-semibold">{opt.name}</span>
                                                )}
                                              </SelectItem>
                                            ))}
                                        </SelectContent>
                                      </Select>
                                      )}
                                    </td>
                                    <td className="py-1.5 text-center text-[10px] text-gray-500 truncate">
                                      {product.unit || "—"}
                                    </td>
                                    <td className="py-1.5 px-0.5">
                                      <Input
                                        type="number"
                                        min="1"
                                        max={product.maxQuantity}
                                        value={product.quantity}
                                        onChange={(e) => updateProduct(doBlock.key, product.id, "quantity", e.target.value)}
                                        placeholder="0"
                                        disabled={isSubmitting || (isUnload && product.selected === false)}
                                        className="h-7 text-xs px-1 text-center border-gray-200"
                                      />
                                    </td>
                                    <td className="py-1.5 pr-1 text-right text-[11px] font-semibold text-gray-700">
                                      {(product.total_weight / 1000).toFixed(2)}
                                    </td>
                                    {!isUnload && (
                                    <td className="py-1.5 text-center">
                                      {doBlock.products.length > 1 && (
                                        <button
                                          type="button"
                                          onClick={() => removeProductRow(doBlock.key, product.id)}
                                          disabled={isSubmitting}
                                          className="text-red-400 hover:text-red-600 p-0.5"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      )}
                                    </td>
                                    )}
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                          {!isUnload && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => addProductRow(doBlock.key)}
                            disabled={isSubmitting}
                            className="mt-2 w-full h-8 border-dashed border-gray-300 text-gray-500 text-xs"
                          >
                            <Plus className="h-3.5 w-3.5 mr-1" /> Add Product to DO {doIdx + 1}
                          </Button>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              {/* Right Column: Optional Admin Crew + Summary & Submit */}
              <div className={isDOSupervisor ? "space-y-3" : "space-y-2.5 md:space-y-3 md:col-span-5 md:sticky md:top-20"}>
                {(!isUnload || selectedSourceTask) && !isDOSupervisor && !attachToTaskId && (
                  <>
                    <Section
                      title="Loaders (Optional — supervisor can choose on start)"
                      icon={<Users className="h-3.5 w-3.5" />}
                      badge={selectedLoaders.length > 0 ? String(selectedLoaders.length) : undefined}
                      accentClass="text-gray-500"
                      defaultOpen={false}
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

                    <Section
                      title="BOPT Operator (Optional)"
                      icon={<HardHat className="h-3.5 w-3.5" />}
                      badge={selectedBopts.length > 0 ? String(selectedBopts.length) : undefined}
                      accentClass="text-amber-500"
                      defaultOpen={false}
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
                                placeholder="Search BOPT…"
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
                            {selectedBopts.length === 0 ? "Add BOPT" : "Add More"}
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
                  </>
                )}

                {/* Live Summary Card + Actions */}
                {(!isUnload || selectedSourceTask) ? (
                  <>
                    <div className="bg-white border border-gray-200 rounded-xl p-3.5 space-y-2 text-xs">
                      <p className="font-bold text-gray-800">{isUnload ? "Unloading Summary" : "Dispatch Summary"}</p>
                      <div className="grid grid-cols-2 gap-y-1.5 text-gray-600">
                        <span>Operation:</span>
                        <span className="font-semibold text-gray-900 text-right">{isUnload ? "Unloading" : "Loading"}</span>
                        <span>Vehicle:</span>
                        <span className="font-semibold text-gray-900 text-right">{vehicleNo || "—"}</span>
                        <span>Linked DOs:</span>
                        <span className="font-semibold text-gray-900 text-right">
                          {doBlocks.length} DO{doBlocks.length > 1 ? "s" : ""}
                          {attachToTaskId ? " (Attach)" : ""}
                        </span>
                        <span>Total Weight:</span>
                        <span className={`font-bold text-right ${isUnload ? "text-orange-700" : "text-purple-700"}`}>
                          {totalWeightTonnes.toFixed(2)} T
                        </span>
                        {totalEtcMinutes > 0 && (
                          <>
                            <span>Expected Time (ETC):</span>
                            <span className="font-bold text-gray-900 text-right inline-flex items-center justify-end gap-1">
                              <Clock className="h-3 w-3 text-purple-600" />
                              {formatEtcMinutes(totalEtcMinutes)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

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
                            {isUnload ? "Scheduling…" : "Creating…"}
                          </span>
                        ) : (
                          <span className="flex items-center gap-2">
                            <Play className="h-4 w-4" />
                            {isUnload
                              ? "Schedule Unloading"
                              : attachToTaskId
                                ? `Attach ${doBlocks.length} DO${doBlocks.length > 1 ? "s" : ""}`
                                : doBlocks.length > 1
                                  ? `Create ${doBlocks.length} DOs`
                                  : isAdmin && assignedSupervisorId !== "__unassigned__"
                                    ? "Create & Assign DO"
                                    : "Create DO"}
                          </span>
                        )}
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-end pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      className="h-10 px-5 text-sm"
                      onClick={() => router.push(isAdmin ? "/dashboard?tab=dos" : "/dashboard")}
                    >
                      Cancel
                    </Button>
                  </div>
                )}
              </div>
            </form>
          </div>
        </div>
        {isDOSupervisor && <DoSupervisorNav activeTab="create" />}
      </div>
    </div>
  )
}

"use client"

import { useEffect, useState, Suspense } from "react"
import Image from "next/image"
import { useRouter, useParams, useSearchParams } from "next/navigation"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { ArrowLeft, Truck, MapPin, Clock, Timer, Package, Users, HardHat, CheckCircle, Loader2, LayoutDashboard, ClipboardList, TrendingUp, FileText, Pencil, Trash2, AlertTriangle, ChevronDown, ChevronUp, Calendar } from "lucide-react"
import { Button } from "@/components/ui/button"
import Sidebar from "@/components/sidebar"
import LoadingSupervisorNav from "@/components/loading-supervisor-nav"
import DoSupervisorNav, { readDoSupNavMemory } from "@/components/do-supervisor-nav"
import { useUser } from "@/lib/user-context"
import type { Database } from "@/types/loading-table-types"

// ─── Types ────────────────────────────────────────────────────────────────────
interface TeamSessionInfo {
  id: number
  supervisorId: number
  supervisorName: string
  bayNumber: string | null
  sessionType: string
  loaderIds: number[]
  loaderNames: string[]
  boptIds: number[]
  boptNames: string[]
  startedAt: string | null
  endedAt: string | null
  endReason: string | null
}

interface ProductRunInfo {
  id: number
  productId: number
  taskProductId: number
  supervisorId: number
  supervisorName: string
  quantityLoaded: number
  startedAt: string | null
  endedAt: string | null
  endReason: string | null
}

interface LifecycleEventInfo {
  id: number
  eventType: string
  actorId: number | null
  actorName: string | null
  fromSupName: string | null
  toSupName: string | null
  productName: string | null
  bayNumber: string | null
  holdReason: string | null
  quantity: number | null
  createdAt: string
  operationType?: "loading" | "unloading"
  unloadTaskId?: number
  unloadReason?: string | null
}

interface Product {
  id: string
  productCode: string
  productName: string
  unit: string
  unitWeight: number
  quantity: string
  total_weight: number
  unloadedQty?: number
  netQty?: number
  doNumber?: string | null
  itemStatus?: string | null
  plannedQty?: number
  startedAt?: string | null
  completedAt?: string | null
  etcMinutes?: number | null
  delayReason?: string | null
  runs?: ProductRunInfo[]
}

interface LinkedUnloadSummary {
  id: number
  status: string
  bayNumber: string | null
  supervisorName: string | null
  loaderNames: string[]
  unloadReason: string | null
  weightTonnes: number
  createdAt: string | null
  completedAt: string | null
}

interface TaskDetail {
  taskType: "loading" | "unloading"
  sourceTaskId: number | null
  parentLoadingInfo: {
    id: number
    status: string
    vehicleNo: string
    totalWeightTonnes: number
  } | null
  status: string
  holdReason: string | null
  truckType: string | null
  invoiceSigned: boolean
  unloadReason: string | null
  linkedUnloads: LinkedUnloadSummary[]
  doNumber: string | null
  doNumbers: string[]
  physicalDoNumber: string | null
  vehicleNo: string
  bayNumber: string
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  timeTaken: string
  products: Product[]
  totalWeightTonnes: number
  loaders: { id: number; name: string }[]
  bopts: { id: number; name: string }[]
  supervisorName: string
  teamSessions: TeamSessionInfo[]
  events: LifecycleEventInfo[]
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function toIST(iso: string): Date {
  const ts = iso.includes("+") || iso.endsWith("Z") ? iso : `${iso}+05:30`
  return new Date(ts)
}

function fmtDate(iso: string): string {
  if (!iso) return "—"
  const d = iso.includes("T") ? toIST(iso) : new Date(`${iso}T12:00:00+05:30`)
  if (Number.isNaN(d.getTime())) return "—"
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })
}

function fmtTime(iso: string): string {
  if (!iso) return "—"
  const d = toIST(iso)
  if (Number.isNaN(d.getTime())) return "—"
  return d.toLocaleTimeString("en-IN", {
    hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata",
  })
}

function fmtDuration(start: string, end: string): string {
  const diff = Math.round((toIST(end).getTime() - toIST(start).getTime()) / 60000)
  if (Number.isNaN(diff) || diff < 0) return "N/A"
  const h = Math.floor(diff / 60)
  const m = diff % 60
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

// ─── Main Page ─────────────────────────────────────────────────────────────
// ─── IST 24-hour check (client-side only, backend enforces too) ───────────────
function canEditWithin24h(createdAt: string | null): boolean {
  if (!createdAt) return false
  const created = new Date(createdAt)
  const nowIST = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }))
  return (nowIST.getTime() - created.getTime()) <= 24 * 60 * 60 * 1000
}

function SimpleTaskDetailInner() {
  const router = useRouter()
  const params = useParams()
  const searchParams = useSearchParams()
  const id = params?.id as string
  const supabase = createClientComponentClient<Database>()
  const { user, isAdmin, isSpectator, isLoadingSupervisor, isDOSupervisor, isWareHouseIncharge } = useUser()

  // back URL: preserve spectator or incharge state params (tab, date, etc.) if present
  const spectatorParams = searchParams.toString()
  const [doBackHref, setDoBackHref] = useState("/dashboard?tab=dos")
  useEffect(() => {
    if (!isDOSupervisor) return
    const doMem = readDoSupNavMemory()
    const qs = [
      doMem.tab && doMem.tab !== "home" ? `tab=${doMem.tab}` : "",
      doMem.date ? `date=${encodeURIComponent(doMem.date)}` : "",
    ]
      .filter(Boolean)
      .join("&")
    setDoBackHref(qs ? `/dashboard?${qs}` : "/dashboard")
  }, [isDOSupervisor])

  const inchargeReturnHref = (() => {
    const p = new URLSearchParams(searchParams.toString())
    const fromPath = p.get("from") || "/dashboard"
    p.delete("from")
    const qs = p.toString()
    return qs ? `${fromPath}?${qs}` : fromPath
  })()

  const backHref = isWareHouseIncharge
    ? inchargeReturnHref
    : spectatorParams && !isLoadingSupervisor && !isDOSupervisor
      ? `/spectator?${spectatorParams}`
      : isDOSupervisor
        ? doBackHref
        : isLoadingSupervisor
          ? "/dashboard?tab=completed"
          : "/spectator"
  // active nav tab (default to tasks since we're viewing a task)
  const activeTab = (searchParams.get('tab') ?? 'tasks') as string

  const [task, setTask] = useState<TaskDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [createdAt, setCreatedAt] = useState<string | null>(null)
  const [supervisorDbId, setSupervisorDbId] = useState<number | null>(null)
  const [deletingConfirm, setDeletingConfirm] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [productViewMode, setProductViewMode] = useState<"do" | "all">("do")
  const [collapsedDos, setCollapsedDos] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (!id) return
    ;(async () => {
      try {
        setLoading(true)

        // Fetch via server API route so loading_task_products (started_at / completed_at) is always populated
        let raw: Record<string, unknown> | null = null
        let apiLinkedUnloads: Record<string, unknown>[] = []
        let apiParentLoading: Record<string, unknown> | null = null
        const apiRes = await fetch(`/api/do-tasks/${id}`, { cache: "no-store" }).catch(() => null)
        if (apiRes && apiRes.ok) {
          const apiData = await apiRes.json()
          raw = (apiData?.task as Record<string, unknown>) ?? null
          apiLinkedUnloads = (apiData?.linkedUnloads as Record<string, unknown>[] | null) ?? []
          apiParentLoading = (apiData?.parentLoadingTask as Record<string, unknown> | null) ?? null
        }

        if (!raw) {
          const { data: fallbackRaw, error: fetchErr } = await supabase
            .from("loading_tasks")
            .select(`
              id,
              do_id,
              description,
              bay_number,
              planned_start_time,
              planned_end_time,
              started_at,
              completed_at,
              task_type,
              loading_date,
              created_at,
              supervisor_id,
              do_master:do_id ( id, do_number, physical_do_number, vehicle_no ),
              users:supervisor_id ( id, name ),
              loading_task_dos (
                sort_order,
                do_master:do_id ( id, do_number )
              ),
              loading_task_products (
                id,
                do_id,
                product_id,
                planned_quantity,
                actual_quantity,
                started_at,
                completed_at,
                sort_order,
                product:product_id (
                  product_code,
                  name,
                  unit,
                  unit_weight
                )
              ),
              loading_task_submissions (
                id,
                submit_time,
                remark,
                loading_task_submission_products (
                  product_id,
                  quantity,
                  product:product_id (
                    product_code,
                    name,
                    unit,
                    unit_weight
                  )
                )
              ),
              loading_task_assignments (
                loader_id,
                status,
                loaders:loader_id ( id, name )
              ),
              loading_task_bopt_assignments (
                bopt_id,
                bopts:bopt_id ( id, name )
              )
            `)
            .eq("id", Number(id))
            .single()

          if (fetchErr || !fallbackRaw) {
            setError("Task not found.")
            return
          }
          raw = fallbackRaw as Record<string, unknown>
        }

        // Determine task type & DO number
        const rawRec = raw
        const desc = rawRec.description as string | null
        const doRaw = rawRec.do_master
        const doObj = (Array.isArray(doRaw) ? doRaw[0] : doRaw) as { id?: number; do_number?: string; physical_do_number?: string | null; vehicle_no?: string } | null
        const taskDosRaw = ((rawRec.loading_task_dos as Array<Record<string, unknown>> | null) ?? [])
          .slice()
          .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))
        const doNumberById = new Map<number, string>()
        const doNumbers: string[] = []
        const pickVis = (phys?: string | null, sys?: string | null) => {
          const p = phys?.trim()
          if (p) return p
          const s = sys?.trim()
          if (s && !s.startsWith("DF-")) return s
          return null
        }
        for (const row of taskDosRaw) {
          const dm = Array.isArray(row.do_master) ? row.do_master[0] : (row.do_master as { id?: number; do_number?: string; physical_do_number?: string | null } | null)
          const vis = pickVis(dm?.physical_do_number, dm?.do_number)
          if (vis) {
            doNumbers.push(vis)
            if (dm?.id) doNumberById.set(Number(dm.id), vis)
          }
        }
        if (doNumbers.length === 0) {
          const vis = pickVis(doObj?.physical_do_number, doObj?.do_number)
          if (vis) {
            doNumbers.push(vis)
            if (doObj?.id) doNumberById.set(Number(doObj.id), vis)
          }
        }
        const isUnloading = rawRec.task_type === "unloading" || (typeof desc === "string" && desc.startsWith("UNLOADING:"))
        const vehicleNo = doObj?.vehicle_no || (isUnloading ? desc!.replace(/^UNLOADING:/, "") : (desc ?? "N/A"))

        let linkedUnloads: LinkedUnloadSummary[] = []
        const unloadedQtyByProductId = new Map<number, number>()
        const unloadEvents: LifecycleEventInfo[] = []

        const parseRawEvents = (
          list: Record<string, unknown>[] | null | undefined,
          opType: "loading" | "unloading",
          unloadMeta?: { unloadTaskId: number; unloadReason: string | null },
        ): LifecycleEventInfo[] =>
          ((list ?? []).slice().sort((a, b) => Number(a.id) - Number(b.id))).map((ev) => {
            const actor = Array.isArray(ev.actor) ? ev.actor[0] : (ev.actor as { name?: string } | null)
            const fromSup = Array.isArray(ev.from_supervisor) ? ev.from_supervisor[0] : (ev.from_supervisor as { name?: string } | null)
            const toSup = Array.isArray(ev.to_supervisor) ? ev.to_supervisor[0] : (ev.to_supervisor as { name?: string } | null)
            const prod = Array.isArray(ev.product) ? ev.product[0] : (ev.product as { name?: string } | null)
            return {
              id: Number(ev.id),
              eventType: String(ev.event_type ?? ""),
              actorId: ev.actor_id !== null && ev.actor_id !== undefined ? Number(ev.actor_id) : null,
              actorName: actor?.name ?? null,
              fromSupName: fromSup?.name ?? null,
              toSupName: toSup?.name ?? null,
              productName: prod?.name ?? null,
              bayNumber: (ev.bay_number as string | null) ?? null,
              holdReason: (ev.hold_reason as string | null) ?? null,
              quantity: ev.quantity !== null && ev.quantity !== undefined ? Number(ev.quantity) : null,
              createdAt: String(ev.created_at ?? ""),
              operationType: opType,
              unloadTaskId: unloadMeta?.unloadTaskId,
              unloadReason: unloadMeta?.unloadReason ?? null,
            }
          })

        if (!isUnloading) {
          let luRows = apiLinkedUnloads
          if (luRows.length === 0 && !apiRes?.ok) {
            const { data: fallbackLu } = await supabase
              .from("loading_tasks")
              .select("id, status, bay_number, unload_reason, created_at, completed_at, users:supervisor_id ( name ), loading_task_products ( product_id, planned_quantity, actual_quantity, product:product_id ( unit_weight ) )")
              .eq("source_task_id", Number(id))
              .order("id", { ascending: true })
            luRows = (fallbackLu as Array<Record<string, unknown>> | null) ?? []
          }

          linkedUnloads = luRows.map((u) => {
            const uStatus = String(u.status ?? "planned")
            const prods = (u.loading_task_products as Array<{ product_id?: number; planned_quantity: number; actual_quantity: number | null; product?: { unit_weight?: number } | Array<{ unit_weight?: number }> | null }> | null) ?? []
            const wt = prods.reduce((s, p) => {
              const pr = Array.isArray(p.product) ? p.product[0] : p.product
              const q = uStatus === "completed" ? Number(p.actual_quantity ?? p.planned_quantity) || 0 : Number(p.planned_quantity) || 0
              if (uStatus === "completed" && p.product_id) {
                unloadedQtyByProductId.set(
                  Number(p.product_id),
                  (unloadedQtyByProductId.get(Number(p.product_id)) ?? 0) + q,
                )
              }
              return s + (q * (Number(pr?.unit_weight) || 0)) / 1000
            }, 0)

            const uSupRaw = Array.isArray(u.users) ? u.users[0] : (u.users as { name?: string } | null)
            const uAssigns = (u.loading_task_assignments as Array<{ loaders?: { name?: string } | Array<{ name?: string }> | null }> | null) ?? []
            const uLoaders = uAssigns
              .map((a) => {
                const l = Array.isArray(a.loaders) ? a.loaders[0] : a.loaders
                return l?.name ? String(l.name) : null
              })
              .filter((n): n is string => Boolean(n))

            const uId = Number(u.id)
            const uReason = (u.unload_reason as string | null) ?? null
            const rawUEvents = (u.loading_task_events as Record<string, unknown>[] | null) ?? []
            unloadEvents.push(
              ...parseRawEvents(rawUEvents, "unloading", { unloadTaskId: uId, unloadReason: uReason }),
            )

            return {
              id: uId,
              status: uStatus,
              bayNumber: (u.bay_number as string | null) ?? null,
              supervisorName: uSupRaw?.name ? String(uSupRaw.name) : null,
              loaderNames: uLoaders,
              unloadReason: uReason,
              weightTonnes: wt,
              createdAt: (u.created_at as string | null) ?? null,
              completedAt: (u.completed_at as string | null) ?? null,
            }
          })
        }

        const parentLoadingInfo = (() => {
          if (!isUnloading || !apiParentLoading) return null
          const pDoRaw = Array.isArray(apiParentLoading.do_master) ? apiParentLoading.do_master[0] : apiParentLoading.do_master
          const pVeh = (pDoRaw as { vehicle_no?: string } | null)?.vehicle_no || String(apiParentLoading.description ?? "Truck")
          const pProds = (apiParentLoading.loading_task_products as Array<{ planned_quantity: number; actual_quantity: number | null; product?: { unit_weight?: number } | Array<{ unit_weight?: number }> | null }> | null) ?? []
          const pWt = pProds.reduce((s, p) => {
            const pr = Array.isArray(p.product) ? p.product[0] : p.product
            const q = Number(p.actual_quantity ?? p.planned_quantity) || 0
            return s + (q * (Number(pr?.unit_weight) || 0)) / 1000
          }, 0)
          return {
            id: Number(apiParentLoading.id),
            status: String(apiParentLoading.status ?? "completed"),
            vehicleNo: pVeh,
            totalWeightTonnes: pWt,
          }
        })()

        // Supervisor
        const usersRaw = rawRec.users
        const supUser = Array.isArray(usersRaw) ? usersRaw[0] : usersRaw
        const supervisorName = (supUser as { name?: string } | null)?.name ?? ""

        // Submission
        const submissions = rawRec.loading_task_submissions as Record<string, unknown>[] | null ?? []
        const sub = submissions[0] as Record<string, unknown> | undefined

        const startISO = (rawRec.planned_start_time as string | null) || (rawRec.started_at as string | null)
        const submitISO = sub?.submit_time as string | null
        const endISO = submitISO || (rawRec.completed_at as string | null) || (rawRec.planned_end_time as string | null)

        // Prefer loading_task_products if available (has per-product start/end times)
        const taskProducts = ((rawRec.loading_task_products as Record<string, unknown>[] | null) ?? [])
          .slice()
          .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))

        const rawRuns = ((rawRec.loading_task_product_runs as Record<string, unknown>[] | null) ?? [])
          .slice()
          .sort((a, b) => Number(a.id) - Number(b.id))
        const parsedRuns: ProductRunInfo[] = rawRuns.map((r) => {
          const sup = Array.isArray(r.supervisor) ? r.supervisor[0] : (r.supervisor as { name?: string } | null)
          return {
            id: Number(r.id),
            productId: Number(r.product_id),
            taskProductId: Number(r.loading_task_product_id),
            supervisorId: Number(r.supervisor_id),
            supervisorName: sup?.name ?? "Supervisor",
            quantityLoaded: Number(r.quantity_loaded) || 0,
            startedAt: (r.started_at as string | null) ?? null,
            endedAt: (r.ended_at as string | null) ?? null,
            endReason: (r.end_reason as string | null) ?? null,
          }
        })

        const subProducts = (sub?.loading_task_submission_products as Record<string, unknown>[] | null) ?? []
        const products: Product[] = taskProducts.length > 0
          ? taskProducts.map((tp, i) => {
              const prod = Array.isArray(tp.product) ? tp.product[0] : tp.product as Record<string, unknown> | null
              const qty = Number(tp.actual_quantity ?? tp.planned_quantity) || 0
              const unitWeight = Number((prod as Record<string, unknown> | null)?.unit_weight) || 0
              const productName = String((prod as Record<string, unknown> | null)?.name ?? "")
              const unit = String((prod as Record<string, unknown> | null)?.unit ?? "")
              const productCode = String((prod as Record<string, unknown> | null)?.product_code ?? tp.product_id ?? "")
              const tpId = Number(tp.id)
              const tpDoId = tp.do_id !== null && tp.do_id !== undefined ? Number(tp.do_id) : null
              const unlQty = unloadedQtyByProductId.get(Number(tp.product_id)) ?? 0
              return {
                id: String(tp.id ?? i),
                productCode,
                productName,
                unit,
                unitWeight,
                quantity: String(qty),
                total_weight: unitWeight * qty,
                unloadedQty: unlQty > 0 ? unlQty : undefined,
                netQty: unlQty > 0 ? Math.max(0, qty - unlQty) : undefined,
                doNumber: tpDoId ? doNumberById.get(tpDoId) ?? null : null,
                itemStatus: (tp.status as string | null) ?? null,
                plannedQty: Number(tp.planned_quantity) || qty,
                startedAt: (tp.started_at as string | null) ?? null,
                completedAt: (tp.completed_at as string | null) ?? null,
                etcMinutes: tp.etc_minutes !== null && tp.etc_minutes !== undefined ? Number(tp.etc_minutes) : null,
                delayReason: (tp.delay_reason as string | null) ?? null,
                runs: parsedRuns.filter((r) => r.taskProductId === tpId),
              }
            })
          : subProducts.map((sp, i) => {
              const prod = Array.isArray(sp.product) ? sp.product[0] : sp.product as Record<string, unknown> | null
              const qty = Number(sp.quantity) || 0
              const unitWeight = Number((prod as Record<string, unknown> | null)?.unit_weight) || 0
              const productName = String((prod as Record<string, unknown> | null)?.name ?? "")
              const unit = String((prod as Record<string, unknown> | null)?.unit ?? "")
              const productCode = String((prod as Record<string, unknown> | null)?.product_code ?? sp.product_id ?? "")
              return {
                id: String(i),
                productCode,
                productName,
                unit,
                unitWeight,
                quantity: String(qty),
                total_weight: unitWeight * qty,
              }
            })

        // If no submission products, try parsing remark for weight (for legacy tasks)
        let totalWeightTonnes = products.reduce((s, p) => s + p.total_weight, 0) / 1000
        if (totalWeightTonnes === 0 && sub?.remark) {
          const wMatch = String(sub.remark).match(/Weight:\s*([\d.]+)/)
          if (wMatch) totalWeightTonnes = parseFloat(wMatch[1]) || 0
        }

        // Loaders
        const assignments = (raw as Record<string, unknown>).loading_task_assignments as Record<string, unknown>[] | null ?? []
        const loaders: { id: number; name: string }[] = []
        for (const a of assignments) {
          const l = Array.isArray(a.loaders) ? a.loaders[0] : a.loaders
          if (l) loaders.push({ id: Number((l as Record<string, unknown>).id), name: String((l as Record<string, unknown>).name) })
        }

        // BOPTs
        const boptAssignments = (raw as Record<string, unknown>).loading_task_bopt_assignments as Record<string, unknown>[] | null ?? []
        const bopts: { id: number; name: string }[] = []
        for (const a of boptAssignments) {
          const b = Array.isArray(a.bopts) ? a.bopts[0] : a.bopts
          if (b) bopts.push({ id: Number((b as Record<string, unknown>).id), name: String((b as Record<string, unknown>).name) })
        }

        // Date/time breakdown (keep whole start/end timestamps so fmtDate formats in IST)
        const loadingDate = (raw as Record<string, unknown>).loading_date as string | null
        const startDateStr = startISO || loadingDate || ""
        const endDateStr = endISO || startDateStr

        const rawSessions = ((rawRec.loading_task_team_sessions as Record<string, unknown>[] | null) ?? [])
          .slice()
          .sort((a, b) => Number(a.id) - Number(b.id))
        const teamSessions: TeamSessionInfo[] = rawSessions.map((s) => {
          const sup = Array.isArray(s.supervisor) ? s.supervisor[0] : (s.supervisor as { name?: string } | null)
          return {
            id: Number(s.id),
            supervisorId: Number(s.supervisor_id),
            supervisorName: sup?.name ?? "Supervisor",
            bayNumber: (s.bay_number as string | null) ?? null,
            sessionType: String(s.session_type ?? "initial"),
            loaderIds: Array.isArray(s.loader_ids) ? s.loader_ids.map(Number) : [],
            loaderNames: Array.isArray(s.loader_names) ? s.loader_names.map(String) : [],
            boptIds: Array.isArray(s.bopt_ids) ? s.bopt_ids.map(Number) : [],
            boptNames: Array.isArray(s.bopt_names) ? s.bopt_names.map(String) : [],
            startedAt: (s.started_at as string | null) ?? null,
            endedAt: (s.ended_at as string | null) ?? null,
            endReason: (s.end_reason as string | null) ?? null,
          }
        })

        const baseEvents = parseRawEvents(
          (rawRec.loading_task_events as Record<string, unknown>[] | null) ?? [],
          isUnloading ? "unloading" : "loading",
        )
        const events: LifecycleEventInfo[] = [...baseEvents, ...unloadEvents].sort((a, b) => {
          const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0
          const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0
          if (ta !== tb) return ta - tb
          return a.id - b.id
        })

        // Store meta for edit/delete gating
        setCreatedAt((raw as Record<string, unknown>).created_at as string | null)
        setSupervisorDbId((raw as Record<string, unknown>).supervisor_id as number | null)

        setTask({
          taskType: isUnloading ? "unloading" : "loading",
          sourceTaskId:
            rawRec.source_task_id !== null && rawRec.source_task_id !== undefined
              ? Number(rawRec.source_task_id)
              : null,
          parentLoadingInfo,
          status: String((raw as Record<string, unknown>).status ?? "completed"),
          holdReason: ((raw as Record<string, unknown>).hold_reason as string | null) ?? null,
          truckType: ((raw as Record<string, unknown>).truck_type as string | null) ?? null,
          invoiceSigned: Boolean((raw as Record<string, unknown>).invoice_signed),
          unloadReason: ((raw as Record<string, unknown>).unload_reason as string | null) ?? null,
          linkedUnloads,
          doNumber: doNumbers[0] ?? doObj?.physical_do_number ?? null,
          doNumbers,
          physicalDoNumber: doObj?.physical_do_number ?? null,
          vehicleNo,
          bayNumber: String((raw as Record<string, unknown>).bay_number ?? "—"),
          startDate: startDateStr,
          startTime: startISO ?? "",
          endDate: endDateStr,
          endTime: endISO ?? "",
          timeTaken: startISO && endISO ? fmtDuration(startISO, endISO) : "N/A",
          products,
          totalWeightTonnes,
          loaders,
          bopts,
          supervisorName,
          teamSessions,
          events,
        })
      } catch (e) {
        setError("Failed to load task.")
        console.error(e)
      } finally {
        setLoading(false)
      }
    })()
  }, [id, supabase])

  const accent = task?.taskType === "unloading" ? "orange" : "purple"
  const accentBg = accent === "orange" ? "bg-orange-600" : "bg-purple-600"
  const accentText = accent === "orange" ? "text-orange-200" : "text-purple-200"
  const accentChip = accent === "orange" ? "bg-orange-100 text-orange-700" : "bg-purple-100 text-purple-700"
  const accentFoot = accent === "orange" ? "bg-orange-50 border-orange-100 text-orange-700" : "bg-purple-50 border-purple-100 text-purple-700"
  const loaderChip = accent === "orange" ? "bg-orange-50 text-orange-800 border-orange-100" : "bg-purple-50 text-purple-800 border-purple-100"
  const loaderAvatar = accent === "orange" ? "bg-orange-200 text-orange-800" : "bg-purple-200 text-purple-800"
  const label = task?.taskType === "unloading" ? "Unloading" : "Loading"

  // ── Edit / Delete permission ────────────────────────────────────────────────
  // Need to resolve db user id to compare with supervisor_id
  const [dbUserId, setDbUserId] = useState<number | null>(null)
  useEffect(() => {
    if (!user) return
    supabase.from("users").select("id").eq("auth_id", user.id).single().then(({ data }) => {
      if (data) setDbUserId(data.id)
    })
  }, [user, supabase])

  const isOwner = dbUserId !== null && supervisorDbId !== null && dbUserId === supervisorDbId
  const withinWindow = canEditWithin24h(createdAt)
  const canEdit   = isAdmin || (isOwner && withinWindow)
  const canDelete = isAdmin || (isOwner && withinWindow)

  // Scope detail strictly to the logged-in supervisor's own contribution; keep full lifecycle for Spectator/Admin
  const restrictToMyContribution = Boolean(
    task && isLoadingSupervisor && !isAdmin && dbUserId !== null &&
    (task.teamSessions.length > 0 || task.products.some((p) => (p.runs?.length ?? 0) > 0)),
  )

  const displayTask: TaskDetail | null = (() => {
    if (!task) return null
    if (!restrictToMyContribution || dbUserId === null) return task

    const mySessions = task.teamSessions.filter((s) => s.supervisorId === dbUserId)
    const hasRunsAnywhere = task.products.some((p) => (p.runs?.length ?? 0) > 0)

    const myProducts: Product[] = hasRunsAnywhere
      ? task.products
          .map((p): Product | null => {
            const myRuns = (p.runs ?? []).filter((r) => r.supervisorId === dbUserId)
            if (myRuns.length === 0) return null
            const qty = myRuns.reduce((sum, r) => sum + (Number(r.quantityLoaded) || 0), 0)
            const starts = myRuns.map((r) => r.startedAt).filter(Boolean) as string[]
            const ends = myRuns.map((r) => r.endedAt).filter(Boolean) as string[]
            return {
              ...p,
              quantity: String(qty),
              total_weight: p.unitWeight * qty,
              startedAt: starts[0] ?? p.startedAt ?? null,
              completedAt: ends[ends.length - 1] ?? p.completedAt ?? null,
              runs: [],
            }
          })
          .filter((x): x is Product => x !== null)
      : task.products

    const loaderMap = new Map<number, string>()
    const boptMap = new Map<number, string>()
    for (const s of mySessions) {
      s.loaderIds.forEach((lid, i) => {
        if (!loaderMap.has(lid)) loaderMap.set(lid, s.loaderNames[i] ?? `Loader #${lid}`)
      })
      s.boptIds.forEach((bid, i) => {
        if (!boptMap.has(bid)) boptMap.set(bid, s.boptNames[i] ?? `BOPT #${bid}`)
      })
    }

    const myLoaders =
      mySessions.length > 0
        ? Array.from(loaderMap.entries()).map(([lid, name]) => ({ id: lid, name }))
        : task.loaders
    const myBopts =
      mySessions.length > 0
        ? Array.from(boptMap.entries()).map(([bid, name]) => ({ id: bid, name }))
        : task.bopts

    const runStarts = myProducts.map((p) => p.startedAt).filter(Boolean) as string[]
    const runEnds = myProducts.map((p) => p.completedAt).filter(Boolean) as string[]
    const myStartTime = mySessions[0]?.startedAt ?? runStarts[0] ?? task.startTime
    const myEndTime = runEnds[runEnds.length - 1] ?? mySessions[mySessions.length - 1]?.endedAt ?? task.endTime
    const myTotalWeightTonnes = myProducts.reduce((s, p) => s + p.total_weight, 0) / 1000

    return {
      ...task,
      startDate: myStartTime || task.startDate,
      startTime: myStartTime,
      endDate: myEndTime || task.endDate,
      endTime: myEndTime,
      timeTaken: myStartTime && myEndTime ? fmtDuration(myStartTime, myEndTime) : task.timeTaken,
      products: myProducts,
      totalWeightTonnes: myTotalWeightTonnes,
      loaders: myLoaders,
      bopts: myBopts,
      supervisorName: mySessions[0]?.supervisorName || task.supervisorName,
      teamSessions: mySessions,
      events: [],
    }
  })()

  const isPartialPersonal = Boolean(
    restrictToMyContribution &&
    task &&
    dbUserId !== null &&
    (task.teamSessions.some((s) => s.supervisorId !== dbUserId) || task.status !== "completed"),
  )

  const handleDelete = async () => {
    setIsDeleting(true)
    try {
      const res = await fetch(`/api/tickets/${id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callerDbId: dbUserId, callerRole: user?.role ?? "" }),
      })
      if (!res.ok) {
        const err = await res.json()
        alert(err.error || "Delete failed")
        return
      }
      router.push(isAdmin ? "/dashboard?tab=dos" : "/dashboard?tab=completed")
    } catch {
      alert("Unexpected error during delete")
    } finally {
      setIsDeleting(false)
      setDeletingConfirm(false)
    }
  }

  return (
    <div className="flex min-h-screen bg-gray-50 overflow-x-hidden max-w-full">
      <Sidebar />
      <div className="flex-1 flex flex-col min-h-screen min-w-0 max-w-full overflow-x-hidden">

        {/* ─── Topbar ─────────────────────────── */}
        <div className="bg-white border-b border-gray-200 px-4 py-3 flex items-center gap-3 sticky top-0 z-10">
          <a href={backHref} className="text-gray-500 hover:text-gray-800 transition-colors">
            <ArrowLeft className="h-5 w-5" />
          </a>
          <CheckCircle className="h-4 w-4 text-green-600 flex-shrink-0" />
          <h1 className="text-sm font-semibold text-gray-900">
            {restrictToMyContribution ? `Your ${label} Contribution` : `${label} Task Detail`}
          </h1>
          <span
            className={`ml-auto text-xs font-semibold px-2 py-0.5 rounded-full ${
              isPartialPersonal
                ? "text-amber-700 bg-amber-50 border border-amber-200"
                : displayTask?.status === "on_hold"
                  ? "text-rose-700 bg-rose-50 border border-rose-200"
                  : displayTask?.status === "in_progress"
                    ? "text-orange-700 bg-orange-50 border border-orange-200"
                    : displayTask?.status === "planned"
                      ? "text-violet-700 bg-violet-50 border border-violet-200"
                      : "text-green-600 bg-green-50"
            }`}
          >
            {isPartialPersonal
              ? "Partial Contribution"
              : displayTask?.status === "on_hold"
                ? "On Hold"
                : displayTask?.status === "in_progress"
                  ? "In Progress"
                  : displayTask?.status === "planned"
                    ? "Pending"
                    : "Completed"}
          </span>
        </div>

        {/* ─── Body ───────────────────────────── */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden pb-24">
          <div className="w-full max-w-lg md:max-w-3xl mx-auto px-3 py-4 space-y-2.5">

            {loading && (
              <div className="flex flex-col items-center justify-center py-24 gap-3 text-gray-400">
                <Loader2 className="h-8 w-8 animate-spin" />
                <p className="text-sm">Loading task details…</p>
              </div>
            )}

            {error && (
              <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-4 text-center">
                <p className="text-sm text-red-600 font-medium">{error}</p>
                <Button variant="ghost" className="mt-3 text-xs text-red-500" onClick={() => router.push(backHref)}>Go Back</Button>
              </div>
            )}

            {displayTask && (
              <>
                {/* ── Vehicle & Bay header ── */}
                <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                  <div className={`${accentBg} px-4 py-3 flex items-start justify-between gap-3`}>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-9 w-9 bg-white/20 rounded-lg flex items-center justify-center flex-shrink-0">
                        <Truck className="h-5 w-5 text-white" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-white font-bold text-base leading-tight">{displayTask.vehicleNo}</p>
                        <p className={`${accentText} text-xs flex items-center gap-1 mt-0.5 flex-wrap`}>
                          <MapPin className="h-3 w-3 flex-shrink-0" /> Bay {displayTask.bayNumber}
                          {displayTask.truckType && (
                            <span className="bg-white/20 text-white px-1.5 py-0.2 rounded text-[10px] font-bold">
                              {displayTask.truckType}
                            </span>
                          )}
                        </p>
                        {(displayTask.doNumbers.length > 0 || (displayTask.taskType === "loading" && displayTask.status === "completed")) && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {displayTask.doNumbers.map((dn) => (
                              <span
                                key={dn}
                                className="inline-flex items-center px-1.5 py-0.5 rounded bg-white/20 text-white text-[10px] font-semibold font-mono"
                              >
                                DO: {dn}
                              </span>
                            ))}
                            {displayTask.taskType === "loading" && displayTask.status === "completed" && (
                              <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                displayTask.invoiceSigned ? "bg-emerald-500 text-white" : "bg-amber-400 text-gray-900"
                              }`}>
                                {displayTask.invoiceSigned ? "Invoice Signed (Dispatched)" : "Pending Invoice Sign"}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="bg-white/20 rounded-lg px-2.5 py-1.5 text-center flex-shrink-0">
                      <p className={`${accentText} text-[10px] font-medium flex items-center gap-0.5 justify-center whitespace-nowrap`}>
                        <Timer className="h-3 w-3" /> {displayTask.status === "completed" ? "Time Taken" : "Elapsed Time"}
                      </p>
                      <p className="text-white font-bold text-sm mt-0.5">{displayTask.timeTaken}</p>
                    </div>
                  </div>
                </div>

                {displayTask.taskType === "unloading" && displayTask.unloadReason && (
                  <div className="bg-orange-50 border border-orange-200 rounded-lg px-4 py-2.5 text-xs text-orange-900 space-y-1">
                    <p><strong>Unloading Reason:</strong> {displayTask.unloadReason}</p>
                    {displayTask.parentLoadingInfo && (
                      <p className="text-[11px] text-orange-800">
                        Linked to Loading Dispatch ({displayTask.parentLoadingInfo.vehicleNo} · {displayTask.parentLoadingInfo.totalWeightTonnes.toFixed(2)} T loaded) —{" "}
                        <a href={`/simple-task-detail/${displayTask.parentLoadingInfo.id}`} className="font-bold underline hover:text-orange-950">
                          View Full Truck Lifecycle →
                        </a>
                      </p>
                    )}
                  </div>
                )}

                {displayTask.taskType === "loading" && displayTask.linkedUnloads.length > 0 && (() => {
                  const completedUnloadedT = displayTask.linkedUnloads
                    .filter((u) => u.status === "completed")
                    .reduce((s, u) => s + u.weightTonnes, 0)
                  const pendingUnloadedT = displayTask.linkedUnloads
                    .filter((u) => u.status !== "completed")
                    .reduce((s, u) => s + u.weightTonnes, 0)
                  const netDispatchedT = Math.max(0, displayTask.totalWeightTonnes - completedUnloadedT)
                  return (
                    <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 space-y-2 text-xs">
                      <p className="font-bold text-amber-900 flex items-center justify-between">
                        <span>Truck Load &amp; Unload Reconciliation</span>
                        <span className="font-mono">Net Dispatched: {netDispatchedT.toFixed(2)} T</span>
                      </p>
                      <div className="grid grid-cols-3 gap-2 text-center bg-white rounded-md p-2 border border-amber-100">
                        <div>
                          <p className="text-[10px] text-gray-500">Initially Loaded</p>
                          <p className="font-bold text-gray-900">{displayTask.totalWeightTonnes.toFixed(2)} T</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-gray-500">Unloaded</p>
                          <p className="font-bold text-orange-700">
                            -{completedUnloadedT.toFixed(2)} T
                            {pendingUnloadedT > 0 && (
                              <span className="block text-[9px] font-medium text-amber-700">
                                (+{pendingUnloadedT.toFixed(2)} T pending)
                              </span>
                            )}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-gray-500">Net Dispatched</p>
                          <p className="font-bold text-emerald-700">{netDispatchedT.toFixed(2)} T</p>
                        </div>
                      </div>
                      {displayTask.linkedUnloads.map((u, idx) => (
                        <div key={u.id} className="bg-white/80 border border-amber-100 rounded-md px-2.5 py-2 text-[11px] text-amber-950 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold truncate">
                              Unloading #{idx + 1}: {u.unloadReason || "No reason"} ·{" "}
                              <span className={u.status === "completed" ? "text-emerald-700" : "text-orange-700"}>
                                {u.status}
                              </span>
                            </span>
                            <span className="font-mono font-bold text-orange-700 flex-shrink-0">-{u.weightTonnes.toFixed(2)} T</span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[10px] text-gray-600">
                            <span>
                              {u.bayNumber ? `Bay ${u.bayNumber}` : "Bay pending"}
                              {u.supervisorName ? ` · LS: ${u.supervisorName}` : ""}
                              {u.loaderNames.length > 0 ? ` · Loaders: ${u.loaderNames.join(", ")}` : ""}
                            </span>
                            <a href={`/simple-task-detail/${u.id}`} className="font-semibold text-orange-700 hover:underline flex-shrink-0">
                              Unload Details →
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                })()}

                {/* ── Compact Date & Time Bar (Loading Date | Start Time | End Time) ── */}
                <div className="bg-white border border-gray-200 rounded-xl px-3 py-2.5 grid grid-cols-3 divide-x divide-gray-100">
                  <div className="pr-2 flex items-center gap-2 min-w-0">
                    <Calendar className="h-3.5 w-3.5 text-purple-600 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] text-gray-400 font-medium leading-tight truncate">{label} Date</p>
                      <p className="text-xs font-bold text-gray-900 truncate">
                        {displayTask.startDate ? fmtDate(displayTask.startDate) : "—"}
                      </p>
                    </div>
                  </div>
                  <div className="px-2 flex items-center gap-2 min-w-0">
                    <Clock className="h-3.5 w-3.5 text-purple-600 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] text-gray-400 font-medium leading-tight truncate">Start Time</p>
                      <p className="text-xs font-bold text-gray-900 truncate">
                        {displayTask.startTime ? fmtTime(displayTask.startTime) : "—"}
                      </p>
                    </div>
                  </div>
                  <div className="pl-2 flex items-center gap-2 min-w-0">
                    <Clock className="h-3.5 w-3.5 text-purple-600 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] text-gray-400 font-medium leading-tight truncate">End Time</p>
                      <p className="text-xs font-bold text-gray-900 truncate">
                        {displayTask.endTime ? fmtTime(displayTask.endTime) : "—"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* ── Products: DO-wise View vs All Products Toggle ── */}
                {displayTask.products.length > 0 ? (() => {
                  const totalGrossQty = displayTask.products.reduce((s, p) => s + (Number(p.quantity) || 0), 0)
                  const totalUnloadedQty = displayTask.products.reduce((s, p) => s + (p.unloadedQty ?? 0), 0)
                  const totalUnloadedWeightKg = displayTask.products.reduce(
                    (s, p) => s + (p.unloadedQty ?? 0) * (Number(p.unitWeight) || 0),
                    0,
                  )
                  const hasCompletedUnloads = totalUnloadedQty > 0
                  const netTableQty = Math.max(0, totalGrossQty - totalUnloadedQty)
                  const netTableWeightT = Math.max(0, displayTask.totalWeightTonnes - totalUnloadedWeightKg / 1000)

                  const doGroupsMap = new Map<string, Product[]>()
                  const fallbackDo = displayTask.doNumbers[0] || `Task #${id}`
                  for (const p of displayTask.products) {
                    const key = p.doNumber || fallbackDo
                    const list = doGroupsMap.get(key) ?? []
                    list.push(p)
                    doGroupsMap.set(key, list)
                  }
                  const doGroups = Array.from(doGroupsMap.entries()).map(([doNum, items]) => {
                    const totalT = items.reduce((s, p) => s + (p.total_weight || 0), 0) / 1000
                    const loadedT =
                      items.reduce((s, p) => {
                        const isDone = p.itemStatus === "completed" || Boolean(p.completedAt)
                        return s + (isDone ? p.total_weight || 0 : 0)
                      }, 0) / 1000
                    const completedCnt = items.filter(
                      (p) => p.itemStatus === "completed" || Boolean(p.completedAt),
                    ).length
                    const pct = items.length > 0 ? Math.round((completedCnt / items.length) * 100) : 0
                    return { doNum, items, totalT, loadedT, pct }
                  })

                  const renderStatusIcon = (p: Product) => {
                    const isDone = p.itemStatus === "completed" || Boolean(p.completedAt)
                    if (p.delayReason) {
                      return <Clock className="h-3.5 w-3.5 text-amber-500 mx-auto" />
                    }
                    if (isDone) {
                      return <CheckCircle className="h-3.5 w-3.5 text-emerald-600 mx-auto" />
                    }
                    if (p.itemStatus === "in_progress" || p.startedAt) {
                      return <Clock className="h-3.5 w-3.5 text-purple-600 mx-auto" />
                    }
                    return <span className="inline-block h-2 w-2 rounded-full bg-gray-300" />
                  }

                  return (
                  <div className="space-y-2.5">
                    {/* Segmented Switcher */}
                    <div className="bg-white border border-gray-200 rounded-xl p-1 grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => setProductViewMode("do")}
                        className={`py-1.5 px-3 rounded-lg text-xs font-bold transition-colors ${
                          productViewMode === "do"
                            ? "bg-gradient-to-r from-purple-700 to-violet-600 text-white shadow-sm"
                            : "text-gray-600 hover:bg-gray-50"
                        }`}
                      >
                        DO-wise View
                      </button>
                      <button
                        type="button"
                        onClick={() => setProductViewMode("all")}
                        className={`py-1.5 px-3 rounded-lg text-xs font-bold transition-colors ${
                          productViewMode === "all"
                            ? "bg-gradient-to-r from-purple-700 to-violet-600 text-white shadow-sm"
                            : "text-gray-600 hover:bg-gray-50"
                        }`}
                      >
                        All Products ({displayTask.products.length})
                      </button>
                    </div>

                    {productViewMode === "do" ? (
                      <div className="space-y-2.5">
                        {doGroups.map((grp) => {
                          const isCollapsed = Boolean(collapsedDos[grp.doNum])
                          return (
                            <div
                              key={grp.doNum}
                              className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setCollapsedDos((prev) => ({ ...prev, [grp.doNum]: !prev[grp.doNum] }))
                                }
                                className="w-full px-3.5 py-2.5 bg-purple-50/50 border-b border-gray-100 flex items-center justify-between gap-2 text-left"
                              >
                                <span className="text-xs sm:text-sm font-extrabold text-purple-800">
                                  DO: {grp.doNum}
                                </span>
                                <div className="flex items-center gap-2 min-w-0">
                                  <div className="text-right">
                                    <p className="text-[11px] font-bold text-gray-800 tabular-nums">
                                      {grp.items.length} Product{grp.items.length !== 1 ? "s" : ""}{" "}
                                      <span className="text-gray-300">|</span>{" "}
                                      <span className="text-purple-700">{grp.pct}%</span>{" "}
                                      <span className="text-[10px] font-semibold text-gray-500">
                                        ({grp.loadedT.toFixed(2)} / {grp.totalT.toFixed(2)} T)
                                      </span>
                                    </p>
                                    <div className="h-1.5 w-full bg-gray-200 rounded-full overflow-hidden mt-1">
                                      <div
                                        className="h-full rounded-full bg-gradient-to-r from-purple-700 to-violet-500 transition-all"
                                        style={{ width: `${grp.pct}%` }}
                                      />
                                    </div>
                                  </div>
                                  {isCollapsed ? (
                                    <ChevronDown className="h-4 w-4 text-gray-400 flex-shrink-0" />
                                  ) : (
                                    <ChevronUp className="h-4 w-4 text-gray-400 flex-shrink-0" />
                                  )}
                                </div>
                              </button>

                              {!isCollapsed && (
                                <table className="w-full table-fixed text-xs">
                                  <colgroup>
                                    <col className="w-[24px]" />
                                    <col />
                                    <col className="w-[54px] sm:w-[68px]" />
                                    <col className="w-[54px] sm:w-[68px]" />
                                    <col className="w-[52px] sm:w-[64px]" />
                                    <col className="w-[46px] sm:w-[58px]" />
                                    <col className="w-[26px]" />
                                  </colgroup>
                                  <thead>
                                    <tr className="bg-gray-50/70 border-b border-gray-100 text-[10px] text-gray-500 font-semibold">
                                      <th className="pl-2.5 py-1.5 text-left">#</th>
                                      <th className="px-1 py-1.5 text-left">Product</th>
                                      <th className="px-0.5 py-1.5 text-center">Start</th>
                                      <th className="px-0.5 py-1.5 text-center">End</th>
                                      <th className="px-0.5 py-1.5 text-center">Qty</th>
                                      <th className="px-0.5 py-1.5 text-right">Wt(T)</th>
                                      <th className="pr-2 py-1.5 text-center" />
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-gray-100">
                                    {grp.items.map((p, idx) => {
                                      const hasUnl = (p.unloadedQty ?? 0) > 0
                                      const netQty = hasUnl ? (p.netQty ?? 0) : Number(p.quantity) || 0
                                      const wtT = ((hasUnl ? netQty * (Number(p.unitWeight) || 0) : p.total_weight) / 1000).toFixed(2)
                                      return (
                                        <tr key={p.id} className="align-top">
                                          <td className="pl-2.5 py-2 text-[11px] text-gray-500 tabular-nums">
                                            {idx + 1}.
                                          </td>
                                          <td className="px-1 py-2 min-w-0">
                                            <p className="text-[11px] font-bold text-gray-900 break-words leading-snug">
                                              {p.productName || p.productCode}
                                            </p>
                                            {p.delayReason && (
                                              <p className="text-[9px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 mt-1 inline-flex items-center gap-1">
                                                <Clock className="h-2.5 w-2.5 text-amber-600 flex-shrink-0" />
                                                <span>Delay: {p.delayReason}</span>
                                              </p>
                                            )}
                                            {hasUnl && (
                                              <p className="text-[9px] text-orange-800 bg-orange-50 border border-orange-100 rounded px-1.5 py-0.5 mt-1 font-semibold">
                                                Loaded: {p.quantity} · Unloaded: -{p.unloadedQty} · Net: {netQty}
                                              </p>
                                            )}
                                          </td>
                                          <td className="px-0.5 py-2 text-center text-[10px] text-gray-700 whitespace-nowrap tabular-nums">
                                            {p.startedAt ? fmtTime(p.startedAt) : "—"}
                                          </td>
                                          <td className="px-0.5 py-2 text-center text-[10px] text-gray-700 whitespace-nowrap tabular-nums">
                                            {p.completedAt ? fmtTime(p.completedAt) : "—"}
                                          </td>
                                          <td className="px-0.5 py-2 text-center">
                                            <span className="text-[11px] font-extrabold text-gray-900 tabular-nums">
                                              {hasUnl ? netQty : p.quantity}
                                            </span>
                                            <span className="text-[9px] text-gray-400 uppercase ml-0.5">
                                              {p.unit}
                                            </span>
                                          </td>
                                          <td className="px-0.5 py-2 text-right font-mono text-[11px] font-semibold text-gray-800 tabular-nums">
                                            {wtT}
                                          </td>
                                          <td className="pr-2 py-2 text-center align-middle">
                                            {renderStatusIcon(p)}
                                          </td>
                                        </tr>
                                      )
                                    })}
                                  </tbody>
                                </table>
                              )}
                            </div>
                          )
                        })}

                        {/* Bottom Total Summary Strip */}
                        <div className="bg-purple-50/70 border border-purple-200 rounded-xl px-3.5 py-2.5 grid grid-cols-4 items-center gap-2 text-xs">
                          <div className="flex items-center gap-1.5">
                            <Package className="h-4 w-4 text-purple-700 flex-shrink-0" />
                            <div>
                              <p className="font-extrabold text-purple-900 leading-tight">Total</p>
                              <p className="text-[10px] text-purple-700">(All DOs)</p>
                            </div>
                          </div>
                          <div className="text-center font-extrabold text-gray-900">
                            {doGroups.length} DO{doGroups.length !== 1 ? "s" : ""}
                          </div>
                          <div className="text-center font-extrabold text-gray-900">
                            {displayTask.products.length} Products
                          </div>
                          <div className="text-right">
                            <p className="text-[10px] text-gray-500 font-medium">
                              {hasCompletedUnloads ? "Net Wt" : "Loaded Wt"}
                            </p>
                            <p className="font-black text-purple-900 tabular-nums">
                              {(hasCompletedUnloads ? netTableWeightT : displayTask.totalWeightTonnes).toFixed(2)} T
                            </p>
                          </div>
                        </div>
                      </div>
                    ) : (
                  <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                    <div className="px-4 py-2.5 flex items-center justify-between border-b border-gray-100">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
                        <Package className="h-3.5 w-3.5 text-gray-400" />
                        {restrictToMyContribution ? "Your Loaded Products" : "Products & Load Activity"}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-gray-500">
                          {displayTask.products.length} item{displayTask.products.length !== 1 ? "s" : ""}
                          {hasCompletedUnloads ? ` · Loaded ${displayTask.totalWeightTonnes.toFixed(2)} T` : ""}
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${accentChip}`}>
                          {hasCompletedUnloads ? `Net ${netTableWeightT.toFixed(2)} T` : `${displayTask.totalWeightTonnes.toFixed(2)} T`}
                        </span>
                      </div>
                    </div>

                    <table className="w-full table-fixed text-xs">
                      <colgroup>
                        <col />
                        <col className="w-[58px] sm:w-[78px]" />
                        <col className="w-[62px] sm:w-[82px]" />
                        <col className="w-[54px] sm:w-[74px]" />
                        <col className="w-[50px] sm:w-[68px]" />
                      </colgroup>
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-100 text-[10px] text-gray-500 font-semibold">
                          <th className="text-left pl-3 pr-1 py-2">Product</th>
                          <th className="text-center px-1 py-2">Start</th>
                          <th className="text-center px-1 py-2">End</th>
                          <th className="text-center px-1 py-2">Qty</th>
                          <th className="text-right pl-1 pr-3 py-2">Wt(T)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {displayTask.products.map((p, i) => {
                          const hasUnl = (p.unloadedQty ?? 0) > 0
                          const netQty = hasUnl ? (p.netQty ?? 0) : Number(p.quantity) || 0
                          const netWtKg = netQty * (Number(p.unitWeight) || 0)
                          const grossWtTonnes = (p.total_weight / 1000).toFixed(2)
                          const netWtTonnes = (netWtKg / 1000).toFixed(2)
                          return (
                            <tr key={p.id} className="align-top">
                              <td className="pl-3 pr-1 py-2.5 min-w-0">
                                <p className="text-[11px] sm:text-xs font-semibold text-gray-900 break-words leading-snug">
                                  <span className="text-gray-400 font-normal mr-1">{i + 1}.</span>
                                  {p.productName || p.productCode}
                                </p>
                                {displayTask.doNumbers.length > 1 && p.doNumber && (
                                  <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200 text-[9px] font-mono font-semibold">
                                    {p.doNumber}
                                  </span>
                                )}
                                {p.productName && p.productCode && (
                                  <p className="text-[9px] text-gray-400 truncate mt-0.5">{p.productCode}</p>
                                )}
                                {p.delayReason && (
                                  <p className="text-[9px] text-amber-800 bg-amber-50 border border-amber-100 rounded px-1.5 py-0.5 mt-1">
                                    Delay: {p.delayReason}
                                  </p>
                                )}
                                {hasUnl && (
                                  <p className="text-[9px] text-orange-800 bg-orange-50 border border-orange-100 rounded px-1.5 py-0.5 mt-1 font-semibold">
                                    Loaded: {p.quantity} · Unloaded: -{p.unloadedQty} · Net: {netQty} {p.unit}
                                  </p>
                                )}
                                {!restrictToMyContribution && p.runs && p.runs.length > 1 && (
                                  <div className="mt-1 space-y-0.5">
                                    {p.runs.map((run, rIdx) => (
                                      <p key={run.id} className="text-[9px] text-indigo-700 font-medium">
                                        Attempt #{rIdx + 1} · {run.supervisorName}: <strong>{run.quantityLoaded}</strong> {p.unit}
                                        {run.startedAt ? ` (${fmtTime(run.startedAt)}${run.endedAt ? `–${fmtTime(run.endedAt)}` : ""})` : ""}
                                      </p>
                                    ))}
                                  </div>
                                )}
                              </td>
                              <td className="px-1 py-2.5 text-center text-[10px] sm:text-[11px] font-medium text-gray-700 whitespace-nowrap tabular-nums">
                                {p.startedAt ? fmtTime(p.startedAt) : "—"}
                              </td>
                              <td className="px-1 py-2.5 text-center text-[10px] sm:text-[11px] font-medium text-gray-700 whitespace-nowrap tabular-nums">
                                <span>{p.completedAt ? fmtTime(p.completedAt) : "—"}</span>
                                {p.startedAt && p.completedAt && (
                                  <span className="block text-[9px] font-bold text-emerald-700 mt-0.5">
                                    {fmtDuration(p.startedAt, p.completedAt)}
                                  </span>
                                )}
                              </td>
                              <td className="px-1 py-2.5 text-center">
                                <span className={`block text-[11px] sm:text-xs font-bold tabular-nums leading-tight ${hasUnl ? "text-emerald-700" : "text-gray-800"}`}>
                                  {hasUnl ? netQty : p.quantity}
                                </span>
                                {hasUnl && (
                                  <span className="block text-[9px] text-orange-600 tabular-nums">
                                    {p.quantity}−{p.unloadedQty}
                                  </span>
                                )}
                                <span className="block text-[9px] font-medium text-gray-400 uppercase mt-0.5 truncate">
                                  {p.unit || "—"}
                                </span>
                              </td>
                              <td className="pl-1 pr-3 py-2.5 text-right font-mono text-[11px] sm:text-xs font-semibold tabular-nums whitespace-nowrap">
                                <span className={hasUnl ? "text-emerald-700 font-bold" : "text-gray-800"}>
                                  {hasUnl ? netWtTonnes : grossWtTonnes}
                                </span>
                                {hasUnl && (
                                  <span className="block text-[9px] font-normal text-gray-400 line-through">
                                    {grossWtTonnes}
                                  </span>
                                )}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                      <tfoot>
                        {hasCompletedUnloads && (
                          <>
                            <tr className="border-t border-gray-100 bg-gray-50/70 text-[10px] sm:text-[11px] font-semibold text-gray-600">
                              <td colSpan={3} className="pl-3 pr-1 py-1.5">Initially Loaded</td>
                              <td className="px-1 py-1.5 text-center tabular-nums">{totalGrossQty}</td>
                              <td className="pl-1 pr-3 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                                {displayTask.totalWeightTonnes.toFixed(2)}
                              </td>
                            </tr>
                            <tr className="bg-orange-50/70 text-[10px] sm:text-[11px] font-semibold text-orange-700">
                              <td colSpan={3} className="pl-3 pr-1 py-1.5">
                                Less Unloaded ({displayTask.linkedUnloads.filter((u) => u.status === "completed").map((u) => u.unloadReason || `#${u.id}`).join(", ")})
                              </td>
                              <td className="px-1 py-1.5 text-center tabular-nums">-{totalUnloadedQty}</td>
                              <td className="pl-1 pr-3 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                                -{(totalUnloadedWeightKg / 1000).toFixed(2)}
                              </td>
                            </tr>
                          </>
                        )}
                        <tr className={`border-t text-[11px] sm:text-xs font-bold ${accentFoot}`}>
                          <td colSpan={3} className="pl-3 pr-1 py-2.5">
                            {hasCompletedUnloads ? "Total (Present on Truck)" : "Total"}
                          </td>
                          <td className="px-1 py-2.5 text-center tabular-nums">
                            {hasCompletedUnloads ? netTableQty : totalGrossQty}
                          </td>
                          <td className="pl-1 pr-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                            {hasCompletedUnloads ? netTableWeightT.toFixed(2) : displayTask.totalWeightTonnes.toFixed(2)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                    )}
                  </div>
                  )
                })() : (
                  restrictToMyContribution && (
                    <div className="bg-white border border-gray-200 rounded-lg px-4 py-4 text-center text-xs text-gray-500">
                      No loaded product quantities were recorded under your name on this DO.
                    </div>
                  )
                )}

                {/* ── Loaders + BOPT + Supervisor ── */}
                <div className="bg-white border border-gray-200 rounded-lg px-4 py-3 space-y-3">

                  {!restrictToMyContribution && displayTask.teamSessions.length > 1 ? (
                    <div className="space-y-2.5">
                      <p className="text-[10px] text-gray-400 uppercase tracking-wide font-semibold flex items-center gap-1">
                        <Users className="h-3 w-3" /> Contributor Teams ({displayTask.teamSessions.length})
                      </p>
                      <div className="space-y-2">
                        {displayTask.teamSessions.map((sess, i) => (
                          <div key={sess.id} className="bg-slate-50 border border-slate-200/80 rounded-lg p-2.5 text-xs space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-gray-900">
                                Attempt #{i + 1}: {sess.supervisorName}
                              </span>
                              <span className="text-[10px] text-gray-500">
                                Bay {sess.bayNumber || "—"} · {sess.startedAt ? fmtTime(sess.startedAt) : "—"}
                                {sess.endedAt ? ` – ${fmtTime(sess.endedAt)}` : ""}
                              </span>
                            </div>
                            <p className="text-[11px] text-gray-600">
                              Loaders: <strong>{sess.loaderNames.join(", ") || "—"}</strong>
                            </p>
                            <p className="text-[11px] text-gray-600">
                              BOPT: <strong>{sess.boptNames.join(", ") || "—"}</strong>
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <>
                      {displayTask.loaders.length > 0 && (
                        <div>
                          <p className="text-[10px] text-gray-400 uppercase tracking-wide font-semibold mb-1.5 flex items-center gap-1">
                            <Users className="h-3 w-3" /> Loaders ({displayTask.loaders.length})
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {displayTask.loaders.map((l) => (
                              <span key={l.id} className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border ${loaderChip}`}>
                                <span className={`h-4 w-4 rounded-full text-[9px] font-bold flex items-center justify-center flex-shrink-0 ${loaderAvatar}`}>
                                  {l.name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2)}
                                </span>
                                {l.name}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {displayTask.bopts.length > 0 && (
                        <div className={displayTask.loaders.length > 0 ? "pt-2.5 border-t border-gray-100" : ""}>
                          <p className="text-[10px] text-gray-400 uppercase tracking-wide font-semibold mb-1.5 flex items-center gap-1">
                            <HardHat className="h-3 w-3" /> BOPT Operator ({displayTask.bopts.length})
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {displayTask.bopts.map((b) => (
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

                      {displayTask.supervisorName && (
                        <div className="flex items-center gap-2.5 pt-2.5 border-t border-gray-100">
                          <div className="h-8 w-8 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                            <span className="text-[11px] font-bold text-blue-700">
                              {displayTask.supervisorName.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2)}
                            </span>
                          </div>
                          <div>
                            <p className="text-[10px] text-gray-400 font-medium">Supervisor</p>
                            <p className="text-xs font-semibold text-gray-800">{displayTask.supervisorName}</p>
                          </div>
                        </div>
                      )}
                    </>
                  )}

                </div>

                {/* ── DO Full Lifecycle Timeline (Events — Spectator & Admin/Incharge only) ── */}
                {!restrictToMyContribution && displayTask.events.length > 0 && (
                  <div className="bg-white border border-gray-200 rounded-lg px-4 py-3 space-y-2.5">
                    <p className="text-[10px] text-gray-400 uppercase tracking-wide font-semibold flex items-center gap-1">
                      <Clock className="h-3 w-3" /> DO Lifecycle Timeline ({displayTask.events.length})
                    </p>
                    <div className="space-y-2 border-l-2 border-gray-200 ml-1.5 pl-3">
                      {displayTask.events.map((ev, evIdx) => {
                        const isEvUnload = ev.operationType === "unloading"
                        const labelMap: Record<string, string> = {
                          created: isEvUnload
                            ? `Unloading Scheduled${ev.unloadReason ? ` (${ev.unloadReason})` : ""}`
                            : "DO Created",
                          started: isEvUnload ? "Unloading Started" : "Loading Started",
                          product_started: `${isEvUnload ? "Started Unloading" : "Started"} ${ev.productName || "Product"}`,
                          product_partial_ended: `Partial Stop ${ev.productName || "Product"}${ev.quantity !== null ? ` (${ev.quantity})` : ""}`,
                          product_completed: `${isEvUnload ? "Unloaded" : "Completed"} ${ev.productName || "Product"}${ev.quantity !== null ? ` (${ev.quantity})` : ""}`,
                          held: `Placed On Hold${ev.holdReason ? `: ${ev.holdReason}` : ""}`,
                          resumed: "Resumed Operations",
                          transferred: `Transferred: ${ev.fromSupName || "Supervisor"} → ${ev.toSupName || "Supervisor"}`,
                          bay_changed: `Moved to Bay ${ev.bayNumber || "—"}`,
                          completed: isEvUnload ? "Unloading Completed" : "DO Submitted & Completed",
                          invoice_signed: "Invoice Signed & Dispatched",
                        }
                        return (
                          <div key={`${ev.operationType ?? "load"}-${ev.id}-${evIdx}`} className="relative text-xs">
                            <span
                              className={`absolute -left-[17px] top-1 h-2 w-2 rounded-full ring-2 ring-white ${
                                isEvUnload
                                  ? "bg-orange-500"
                                  : ev.eventType === "invoice_signed"
                                    ? "bg-emerald-500"
                                    : "bg-purple-500"
                              }`}
                            />
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-semibold text-gray-800 flex items-center gap-1.5 flex-wrap">
                                  {isEvUnload && (
                                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-orange-100 text-orange-800">
                                      Unloading
                                    </span>
                                  )}
                                  <span>{labelMap[ev.eventType] ?? ev.eventType}</span>
                                </p>
                                {ev.actorName && (
                                  <p className="text-[10px] text-gray-500">
                                    By {ev.actorName}
                                    {ev.bayNumber ? ` · Bay ${ev.bayNumber}` : ""}
                                  </p>
                                )}
                              </div>
                              <span className="text-[10px] text-gray-400 whitespace-nowrap font-mono">
                                {fmtTime(ev.createdAt)}
                              </span>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* ── Edit / Delete Actions ── */}
                {(canEdit || canDelete) && (
                  <div className="bg-white border border-gray-200 rounded-lg px-4 py-3">
                    <p className="text-[10px] text-gray-400 uppercase tracking-wide font-semibold mb-2.5">Actions</p>
                    <div className="flex gap-2">
                      {canEdit && (
                        <a href={`/edit-task/${id}`}
                          className={`flex-1 flex items-center justify-center gap-2 h-9 text-sm font-semibold rounded-lg border-2 transition-colors ${
                            accent === "orange"
                              ? "border-orange-500 text-orange-700 hover:bg-orange-50"
                              : "border-purple-500 text-purple-700 hover:bg-purple-50"
                          }`}>
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </a>
                      )}
                      {canDelete && (
                        <button
                          onClick={() => setDeletingConfirm(true)}
                          className="flex-1 flex items-center justify-center gap-2 h-9 text-sm font-semibold rounded-lg border-2 border-red-400 text-red-600 hover:bg-red-50 transition-colors">
                          <Trash2 className="h-3.5 w-3.5" /> Delete
                        </button>
                      )}
                    </div>
                    {!isAdmin && withinWindow && createdAt && (
                      <p className="text-[10px] text-amber-600 mt-2 flex items-center gap-1">
                        <AlertTriangle className="h-3 w-3" />
                        Edit &amp; delete available for 24h after creation
                      </p>
                    )}
                  </div>
                )}

              </>
            )}
          </div>
        </div>

        {/* ── Delete Confirmation Overlay ── */}
        {deletingConfirm && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm px-4">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-5">
              <div className="flex items-center gap-3 mb-3">
                <div className="h-10 w-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
                  <Trash2 className="h-5 w-5 text-red-600" />
                </div>
                <div>
                  <p className="text-sm font-bold text-gray-900">Delete this ticket?</p>
                  <p className="text-xs text-gray-500">This action cannot be undone.</p>
                </div>
              </div>
              <div className="flex gap-2 mt-4">
                <button onClick={() => setDeletingConfirm(false)}
                  className="flex-1 h-10 rounded-xl border border-gray-200 text-sm font-semibold text-gray-600 hover:bg-gray-50">
                  Cancel
                </button>
                <button onClick={handleDelete} disabled={isDeleting}
                  className="flex-1 h-10 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-60 flex items-center justify-center gap-2">
                  {isDeleting ? <><Loader2 className="h-4 w-4 animate-spin" /> Deleting…</> : "Delete"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ─── Bottom Nav — spectator (matches dispatch-dashboard style) ── */}
        {isSpectator && (
          <div className="xl:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 z-30 shadow-[0_-1px_8px_rgba(0,0,0,0.06)]">
            <div className="flex items-end h-16">

              {/* Home */}
              <a
                href={`/spectator?tab=overview${searchParams.get("date") ? `&date=${searchParams.get("date")}` : ""}${searchParams.get("shift") ? `&shift=${searchParams.get("shift")}` : ""}`}
                className={`flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-semibold transition-colors ${activeTab === "overview" ? "text-teal-600" : "text-gray-400"}`}
              >
                <LayoutDashboard className={`h-5 w-5 transition-transform ${activeTab === "overview" ? "scale-110" : ""}`} />
                Home
                {activeTab === "overview" && <div className="h-0.5 w-5 bg-teal-500 rounded-full mt-0.5" />}
              </a>

              {/* Tasks */}
              <a
                href={`/spectator?tab=tasks${searchParams.get("date") ? `&date=${searchParams.get("date")}` : ""}${searchParams.get("shift") ? `&shift=${searchParams.get("shift")}` : ""}`}
                className={`flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-semibold transition-colors ${activeTab === "tasks" ? "text-teal-600" : "text-gray-400"}`}
              >
                <ClipboardList className={`h-5 w-5 transition-transform ${activeTab === "tasks" ? "scale-110" : ""}`} />
                Tasks
                {activeTab === "tasks" && <div className="h-0.5 w-5 bg-teal-500 rounded-full mt-0.5" />}
              </a>

              {/* Centre — floating DockFlow icon */}
              <a href="/spectator" className="flex-1 flex flex-col items-center justify-end pb-2 relative">
                <div className="absolute -top-6 w-14 h-14 rounded-full bg-white shadow-[0_4px_20px_rgba(0,0,0,0.18)] border-2 border-gray-100 flex items-center justify-center">
                  <Image src="/icon.png" alt="DockFlow" width={34} height={34} className="object-contain" />
                </div>
                <div className="h-6 w-6 opacity-0" />
              </a>

              {/* Performance */}
              <a
                href={`/spectator?tab=performance${searchParams.get("date") ? `&date=${searchParams.get("date")}` : ""}${searchParams.get("shift") ? `&shift=${searchParams.get("shift")}` : ""}`}
                className={`flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-semibold transition-colors ${activeTab === "performance" ? "text-teal-600" : "text-gray-400"}`}
              >
                <TrendingUp className={`h-5 w-5 transition-transform ${activeTab === "performance" ? "scale-110" : ""}`} />
                Performance
                {activeTab === "performance" && <div className="h-0.5 w-5 bg-teal-500 rounded-full mt-0.5" />}
              </a>

              {/* Reports */}
              <a
                href={`/spectator?tab=reports${searchParams.get("date") ? `&date=${searchParams.get("date")}` : ""}${searchParams.get("shift") ? `&shift=${searchParams.get("shift")}` : ""}`}
                className={`flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-semibold transition-colors ${activeTab === "reports" ? "text-teal-600" : "text-gray-400"}`}
              >
                <FileText className={`h-5 w-5 transition-transform ${activeTab === "reports" ? "scale-110" : ""}`} />
                Reports
                {activeTab === "reports" && <div className="h-0.5 w-5 bg-teal-500 rounded-full mt-0.5" />}
              </a>

            </div>
          </div>
        )}

        {/* ─── Bottom Nav — loading supervisor & DO supervisor ── */}
        {isLoadingSupervisor && <LoadingSupervisorNav />}
        {isDOSupervisor && <DoSupervisorNav />}
      </div>
    </div>
  )
}

export default function SimpleTaskDetailPage() {
  return (
    <Suspense fallback={
      <div className="flex justify-center items-center min-h-screen bg-gray-50">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-800" />
      </div>
    }>
      <SimpleTaskDetailInner />
    </Suspense>
  )
}

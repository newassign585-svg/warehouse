"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import Link from "next/link"
import Image from "next/image"
import { useRouter, useSearchParams } from "next/navigation"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { ArrowLeft, RefreshCw, CalendarDays } from "lucide-react"
import Sidebar from "@/components/sidebar"
import LoadingSupervisorNav from "@/components/loading-supervisor-nav"
import { useUser } from "@/lib/user-context"
import { getCurrentOperationalDate } from "@/lib/utils"

// ─── Helpers ──────────────────────────────────────────────────────────────────
function getTodayStr(): string {
  // Returns the current operational date in IST.
  // Between midnight and 4 AM IST, returns yesterday's date.
  return getCurrentOperationalDate()
}

function parseIST(ts: string | null | undefined): Date {
  if (!ts) return new Date(NaN)
  const s = (ts.includes("+") || ts.endsWith("Z")) ? ts : ts + "+05:30"
  return new Date(s)
}

function durMin(start: string | null, end: string | null): number {
  if (!start || !end) return 0
  const s = parseIST(start), e = parseIST(end)
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return 0
  return Math.max(0, Math.round((e.getTime() - s.getTime()) / 60000))
}

function fmtDur(m: number): string {
  if (!m) return "—"
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`
}

function fmtDateFull(d: string): string {
  return new Date(d + "T00:00").toLocaleDateString("en-IN", {
    day: "2-digit", month: "short", year: "numeric",
  })
}

function fmt(n: number, dec = 2): string { return n.toFixed(dec) }

// ─── Types ────────────────────────────────────────────────────────────────────
interface ProductInfo {
  id: number
  unit: string
  unit_weight: number
}

interface RawSubmissionProduct {
  product_id: number | null
  quantity: number
}

interface RawSubmission {
  id: number
  submit_time: string | null
  remark: string | null
  loading_task_submission_products: RawSubmissionProduct[]
}

interface RawTask {
  id: number
  description: string | null
  planned_start_time: string | null
  planned_end_time: string | null
  users: { name: string } | { name: string }[] | null
  loading_task_submissions: RawSubmission[]
}

interface ReportRow {
  id: number
  srNo: number
  truckNumber: string
  tonnage: number
  bagQty: number
  boxQty: number
  timeTakenMin: number
  isPartial: boolean
}

// productMap: product.id → { unit, unit_weight } — fetched separately, 100% reliable
function buildRows(tasks: RawTask[], productMap: Map<number, ProductInfo>): ReportRow[] {
  return tasks.map((t, idx) => {
    const sub: RawSubmission | undefined = t.loading_task_submissions?.[0]
    const subProducts = sub?.loading_task_submission_products ?? []

    let tonnage = 0, bagQty = 0, boxQty = 0

    for (const sp of subProducts) {
      if (!sp.product_id) continue
      const info = productMap.get(sp.product_id)
      if (!info) continue
      const qty = sp.quantity ?? 0
      const unit = info.unit.toUpperCase()
      tonnage += qty * info.unit_weight
      if (unit.startsWith("BAG")) bagQty += qty
      else if (unit.startsWith("BOX")) boxQty += qty
    }

    // Convert grams → tonnes (unit_weight is stored in grams per unit)
    const finalTonnage = tonnage / 1000

    const startISO = t.planned_start_time
    const endISO = sub?.submit_time || t.planned_end_time
    const timeTakenMin = durMin(startISO, endISO)

    return {
      id: t.id,
      srNo: idx + 1,
      truckNumber: (t.description ?? "—").replace(/^UNLOADING:/, ""),
      tonnage: finalTonnage,
      bagQty,
      boxQty,
      timeTakenMin,
      isPartial: false,
    }
  })
}

// ─── Main ────────────────────────────────────────────────────────────────────
export default function SupervisorDailyReportContent() {
  const { user, isLoadingSupervisor, isLoading: userLoading } = useUser()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [selectedDate, setSelectedDate] = useState(() => searchParams.get("date") ?? getTodayStr())

  const setDateAndSync = useCallback((d: string) => {
    setSelectedDate(d)
    const params = new URLSearchParams(searchParams.toString())
    params.set("date", d)
    router.replace(`/supervisor-daily-report?${params.toString()}`, { scroll: false })
  }, [router, searchParams])

  const [rows, setRows] = useState<ReportRow[]>([])
  const [filterMode, setFilterMode] = useState<"all" | "completed" | "partial">("all")
  const [supervisorName, setSupervisorName] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const supabase = createClientComponentClient()

  // Cache DB user profile so we don't re-fetch it on every date change
  const dbProfileRef = useRef<{ id: string; name: string } | null>(null)

  const doFetch = useCallback(async (date: string, userId: string, isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true)
    setError(null)
    try {
      // ── Step 1: Fetch profile (cached after first load) ──────────────
      if (!dbProfileRef.current) {
        const { data: dbUser, error: dbErr } = await supabase
          .from("users")
          .select("id, name")
          .eq("auth_id", userId)
          .single()
        if (dbErr || !dbUser) {
          setError("Could not load your profile.")
          return
        }
        dbProfileRef.current = { id: dbUser.id, name: dbUser.name ?? "" }
        setSupervisorName(dbUser.name ?? "")
      }

      const dbIdNum = Number(dbProfileRef.current.id)

      // ── Step 2: Fetch via server API route (bypasses browser RLS on runs/sessions) ─
      const apiParams = new URLSearchParams({
        status: "planned,in_progress,on_hold,completed",
        contributedByMe: "true",
        includeOpen: "false",
        date,
      })
      const apiRes = await fetch(`/api/do-tasks?${apiParams.toString()}`, { cache: "no-store" })
      if (!apiRes.ok) {
        const errJson = await apiRes.json().catch(() => ({}))
        setError("Failed to load tasks: " + (errJson.error || apiRes.statusText))
        return
      }
      const apiJson = await apiRes.json()
      const apiTasks = (apiJson.tasks as Array<Record<string, unknown>>) ?? []

      const combinedRows: ReportRow[] = []
      const legacyRawTasks: RawTask[] = []
      const legacyProductIds = new Set<number>()

      for (const rawTask of apiTasks) {
        const tid = Number(rawTask.id)
        const allRuns = (rawTask.loading_task_product_runs as Array<{
          id: number
          supervisor_id: number
          product_id: number
          operational_date: string | null
          quantity_loaded: number
          started_at: string | null
          ended_at: string | null
          end_reason: string | null
          status: string
        }> | null) ?? []

        const allClosedRuns = allRuns.filter((r) => r.status === "closed")
        if (allClosedRuns.length > 0) {
          const myDateRuns = allClosedRuns.filter(
            (r) =>
              Number(r.supervisor_id) === dbIdNum &&
              (!r.operational_date || r.operational_date === date),
          )
          const loadedRuns = myDateRuns.filter((r) => (Number(r.quantity_loaded) || 0) > 0)
          if (loadedRuns.length === 0) continue

          const taskProducts = (rawTask.loading_task_products as Array<{
            product_id: number
            product?: { unit?: string | null; unit_weight?: number | null } | Array<{ unit?: string | null; unit_weight?: number | null }> | null
          }> | null) ?? []

          const prodMeta = new Map<number, { unit: string; unitWeight: number }>()
          for (const tp of taskProducts) {
            const p = Array.isArray(tp.product) ? tp.product[0] : tp.product
            if (p) {
              prodMeta.set(Number(tp.product_id), {
                unit: (p.unit ?? "").toUpperCase(),
                unitWeight: Number(p.unit_weight) || 0,
              })
            }
          }

          let tonnage = 0
          let bagQty = 0
          let boxQty = 0
          let timeTakenMin = 0
          for (const r of loadedRuns) {
            const meta = prodMeta.get(Number(r.product_id))
            const q = Number(r.quantity_loaded) || 0
            if (meta) {
              tonnage += (q * meta.unitWeight) / 1000
              if (meta.unit.startsWith("BAG")) bagQty += q
              else if (meta.unit.startsWith("BOX")) boxQty += q
            }
            timeTakenMin += durMin(r.started_at, r.ended_at)
          }

          const dm = Array.isArray(rawTask.do_master) ? rawTask.do_master[0] : (rawTask.do_master as { vehicle_no?: string | null } | null)
          const truckNumber = dm?.vehicle_no || (String(rawTask.description ?? "—")).replace(/^UNLOADING:/, "")
          const hasOtherSup =
            allClosedRuns.some((r) => Number(r.supervisor_id) !== dbIdNum) ||
            Number(rawTask.supervisor_id ?? dbIdNum) !== dbIdNum ||
            rawTask.status !== "completed" ||
            loadedRuns.some((r) => r.end_reason === "handover" || r.end_reason === "hold")

          combinedRows.push({
            id: tid,
            srNo: combinedRows.length + 1,
            truckNumber,
            tonnage,
            bagQty,
            boxQty,
            timeTakenMin,
            isPartial: hasOtherSup,
          })
        } else if (
          Number(rawTask.supervisor_id) === dbIdNum &&
          rawTask.loading_date === date &&
          Array.isArray(rawTask.loading_task_submissions) &&
          rawTask.loading_task_submissions.length > 0
        ) {
          const lt = rawTask as unknown as RawTask
          legacyRawTasks.push(lt)
          for (const sub of lt.loading_task_submissions ?? []) {
            for (const sp of sub.loading_task_submission_products ?? []) {
              if (sp.product_id) legacyProductIds.add(sp.product_id)
            }
          }
        }
      }

      if (legacyRawTasks.length > 0) {
        const productMap = new Map<number, ProductInfo>()
        if (legacyProductIds.size > 0) {
          const { data: products } = await supabase
            .from("product")
            .select("id, unit, unit_weight")
            .in("id", Array.from(legacyProductIds))
          for (const p of products ?? []) {
            productMap.set(p.id, {
              id: p.id,
              unit: (p.unit ?? "").toUpperCase(),
              unit_weight: p.unit_weight ?? 0,
            })
          }
        }
        for (const legacyRow of buildRows(legacyRawTasks, productMap)) {
          combinedRows.push({
            ...legacyRow,
            srNo: combinedRows.length + 1,
          })
        }
      }

      setRows(combinedRows)
    } catch (e: unknown) {
      setError("Error: " + (e instanceof Error ? e.message : String(e)))
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [supabase])

  // Key fix: effect only depends on stable primitives (userLoading, user?.id, selectedDate)
  // NOT on doFetch function reference — prevents double-fire from useCallback re-creation
  useEffect(() => {
    if (userLoading || !user?.id) return
    doFetch(selectedDate, user.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userLoading, user?.id, selectedDate])

  // Role guard
  useEffect(() => {
    if (!userLoading && user && !isLoadingSupervisor) router.replace("/dashboard")
  }, [userLoading, user, isLoadingSupervisor, router])

  // Manual refresh
  const handleRefresh = useCallback(() => {
    if (!user?.id) return
    doFetch(selectedDate, user.id, true)
  }, [user?.id, selectedDate, doFetch])

  const visibleRows = rows.filter((r) => {
    if (filterMode === "completed") return !r.isPartial
    if (filterMode === "partial") return r.isPartial
    return true
  })

  const totalTonnage = visibleRows.reduce((s, r) => s + r.tonnage, 0)
  const totalBags = visibleRows.reduce((s, r) => s + r.bagQty, 0)
  const totalBoxes = visibleRows.reduce((s, r) => s + r.boxQty, 0)
  const totalTimeMin = visibleRows.reduce((s, r) => s + r.timeTakenMin, 0)

  if (userLoading) return (
    <div className="flex items-center justify-center min-h-screen bg-[#f5f5f7]">
      <div className="text-gray-400 text-sm animate-pulse">Loading…</div>
    </div>
  )

  return (
    <div className="flex min-h-screen bg-[#f5f5f7]">
      <Sidebar />
      <div className="flex-1 min-w-0 flex flex-col">

        {/* ── Top Bar ─────────────────────────────────────────────────── */}
        <div className="sticky top-0 z-40 bg-white border-b border-gray-200 px-3 py-2.5 flex items-center gap-2">
          <Link href="/dashboard" className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors flex-shrink-0">
            <ArrowLeft className="h-4 w-4 text-gray-600" />
          </Link>
          <span className="font-bold text-gray-900 text-sm flex-1 truncate">Daily Report</span>
          <label className="flex items-center gap-1 cursor-pointer bg-gray-50 border border-gray-200 rounded-lg px-2 py-1 text-xs text-gray-700 hover:bg-gray-100 transition-colors">
            <CalendarDays className="h-3.5 w-3.5 text-gray-400 flex-shrink-0" />
            <input
              type="date"
              value={selectedDate}
              max={getTodayStr()}
              onChange={(e) => setDateAndSync(e.target.value)}
              className="bg-transparent outline-none text-xs text-gray-700 w-24"
            />
          </label>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors disabled:opacity-50 flex-shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-gray-500 ${refreshing ? "animate-spin" : ""}`} />
          </button>
        </div>

        {/* ── Report ──────────────────────────────────────────────────── */}
        <div className="flex-1 p-3 md:p-6 pb-24 md:pb-8 max-w-5xl w-full mx-auto">

          {/* Compact Report Header */}
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm px-4 py-3 mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Image src="/icon.png" alt="DockFlow" width={22} height={22} className="rounded-md flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-[10px] font-semibold text-indigo-600 uppercase tracking-wide leading-none mb-0.5">Loading Supervisor Report</p>
                <p className="text-xs font-bold text-gray-900 truncate">{supervisorName || (loading ? "…" : "—")}</p>
              </div>
            </div>
            <div className="text-right flex-shrink-0">
              <p className="text-xs font-semibold text-gray-800">{fmtDateFull(selectedDate)}</p>
              <p className="text-[10px] text-gray-400">{loading ? "…" : `${visibleRows.length} truck${visibleRows.length !== 1 ? "s" : ""}`}</p>
            </div>
          </div>

          {!loading && rows.length > 0 && (
            <div className="flex items-center gap-1.5 mb-3">
              {[
                { key: "all" as const, label: `All (${rows.length})` },
                { key: "completed" as const, label: `Completed (${rows.filter((r) => !r.isPartial).length})` },
                { key: "partial" as const, label: `Partial / Shared (${rows.filter((r) => r.isPartial).length})` },
              ].map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setFilterMode(pill.key)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                    filterMode === pill.key
                      ? pill.key === "partial"
                        ? "bg-amber-600 text-white border-amber-600"
                        : "bg-indigo-600 text-white border-indigo-600"
                      : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-3 py-2.5 mb-3 text-xs">{error}</div>
          )}

          {/* Table */}
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100">
                  <th className="pl-2 pr-1 py-2 text-left text-[9px] font-semibold text-gray-400 uppercase w-6">Sr.</th>
                  <th className="pl-1 pr-1 py-2 text-left text-[9px] font-semibold text-gray-500 uppercase">Truck No.</th>
                  <th className="pl-1 pr-1 py-2 text-right text-[9px] font-semibold text-gray-500 uppercase">Tonn.</th>
                  <th className="pl-1 pr-1 py-2 text-right text-[9px] font-semibold text-gray-500 uppercase">Bags</th>
                  <th className="pl-1 pr-1 py-2 text-right text-[9px] font-semibold text-gray-500 uppercase">Boxes</th>
                  <th className="pl-1 pr-2 py-2 text-right text-[9px] font-semibold text-gray-500 uppercase">Time</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 3 }).map((_, i) => (
                    <tr key={i} className="border-b border-gray-50">
                      {Array.from({ length: 6 }).map((__, j) => (
                        <td key={j} className="px-1 py-2">
                          <div className="h-3.5 bg-gray-100 animate-pulse rounded" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-8 text-center text-gray-400 text-xs">
                      No records for {fmtDateFull(selectedDate)}
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((row, idx) => (
                    <tr
                      key={row.id}
                      className={`border-b border-gray-50 ${
                        row.isPartial ? "bg-amber-50/50" : idx % 2 === 1 ? "bg-gray-50/40" : ""
                      }`}
                    >
                      <td className="pl-2 pr-1 py-2 text-gray-400 font-medium text-[10px]">{idx + 1}</td>
                      <td className="pl-1 pr-1 py-2 font-semibold text-gray-900 text-[11px] leading-tight">
                        <span>{row.truckNumber}</span>
                        {row.isPartial && (
                          <span className="ml-1.5 inline-block text-[9px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">
                            Partial
                          </span>
                        )}
                      </td>
                      <td className="pl-1 pr-1 py-2 text-right font-medium text-emerald-700 tabular-nums text-[11px]">
                        {fmt(row.tonnage)}&nbsp;T
                      </td>
                      <td className="pl-1 pr-1 py-2 text-right font-medium text-violet-700 tabular-nums text-[11px]">
                        {row.bagQty > 0 ? row.bagQty.toLocaleString("en-IN") : "—"}
                      </td>
                      <td className="pl-1 pr-1 py-2 text-right font-medium text-blue-700 tabular-nums text-[11px]">
                        {row.boxQty > 0 ? row.boxQty.toLocaleString("en-IN") : "—"}
                      </td>
                      <td className="pl-1 pr-2 py-2 text-right font-medium text-orange-600 tabular-nums text-[11px]">
                        {fmtDur(row.timeTakenMin)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>

              {!loading && visibleRows.length > 0 && (
                <tfoot>
                  <tr className="bg-gray-50 border-t-2 border-gray-200">
                    <td className="pl-2 pr-1 py-2 font-bold text-gray-700 text-[9px] uppercase tracking-wide" colSpan={2}>
                      Total · {visibleRows.length} Truck{visibleRows.length !== 1 ? "s" : ""}
                    </td>
                    <td className="pl-1 pr-1 py-2 text-right font-bold text-emerald-700 tabular-nums text-[11px]">
                      {fmt(totalTonnage)}&nbsp;T
                    </td>
                    <td className="pl-1 pr-1 py-2 text-right font-bold text-violet-700 tabular-nums text-[11px]">
                      {totalBags > 0 ? totalBags.toLocaleString("en-IN") : "—"}
                    </td>
                    <td className="pl-1 pr-1 py-2 text-right font-bold text-blue-700 tabular-nums text-[11px]">
                      {totalBoxes > 0 ? totalBoxes.toLocaleString("en-IN") : "—"}
                    </td>
                    <td className="pl-1 pr-2 py-2 text-right font-bold text-orange-600 tabular-nums text-[11px]">
                      {fmtDur(totalTimeMin)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

        </div>
      </div>

      {/* Shared bottom nav */}
      <LoadingSupervisorNav activeTab="report" />
    </div>
  )
}

"use client"

import { useState, useEffect, useCallback, Suspense } from "react"
import Image from "next/image"
import { useRouter, useSearchParams } from "next/navigation"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { ArrowLeft, CalendarDays, RefreshCw } from "lucide-react"
import { getCurrentOperationalDate } from "@/lib/utils"

// ─── Helpers ──────────────────────────────────────────────────────────────────
function getTodayStr(): string {
  return getCurrentOperationalDate()
}

function parseIST(ts: string | null | undefined): Date {
  if (!ts) return new Date(NaN)
  const s = ts.includes("+") || ts.endsWith("Z") ? ts : ts + "+05:30"
  return new Date(s)
}

function durMin(start: string | null, end: string | null): number {
  if (!start || !end) return 0
  const s = parseIST(start),
    e = parseIST(end)
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return 0
  return Math.max(0, Math.round((e.getTime() - s.getTime()) / 60000))
}

function fmtDur(m: number): string {
  if (!m) return "—"
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`
}

function fmtDateFull(d: string): string {
  return new Date(d + "T00:00").toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

function fmtTime(iso: string | null | undefined): string {
  if (!iso) return "—"
  const s = iso.includes("+") || iso.endsWith("Z") ? iso : iso + "+05:30"
  return new Date(s).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  })
}

function fmt(n: number, dec = 2): string {
  return n.toFixed(dec)
}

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
  startTime: string | null
  endTime: string | null
}

// ─── Build rows from raw tasks + product map ───────────────────────────────
function buildRows(tasks: RawTask[], productMap: Map<number, ProductInfo>): ReportRow[] {
  return tasks.map((t, idx) => {
    const sub: RawSubmission | undefined = t.loading_task_submissions?.[0]
    const subProducts = sub?.loading_task_submission_products ?? []

    let tonnage = 0,
      bagQty = 0,
      boxQty = 0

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

    // unit_weight is stored in grams per unit → convert to tonnes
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
      startTime: t.planned_start_time,
      endTime: endISO ?? null,
    }
  })
}

// ─── Main Content ─────────────────────────────────────────────────────────────
function IndividualReportContent() {
  const router = useRouter()
  const searchParams = useSearchParams()

  const name = searchParams.get("name") ?? ""
  // "loaders" | "supervisors" — determines which table to query
  const type = searchParams.get("type") ?? "loaders"
  // perfTab to restore on back navigation
  const perfTab = searchParams.get("perfTab") ?? "loaders"

  const [selectedDate, setSelectedDate] = useState(
    () => searchParams.get("date") ?? getTodayStr()
  )

  const setDateAndSync = useCallback(
    (d: string) => {
      setSelectedDate(d)
      const params = new URLSearchParams(searchParams.toString())
      params.set("date", d)
      router.replace(`/spectator/individual-report?${params.toString()}`, {
        scroll: false,
      })
    },
    [router, searchParams]
  )

  const [rows, setRows] = useState<ReportRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const supabase = createClientComponentClient()
  const isSupervisor = type === "supervisors"

  const doFetch = useCallback(
    async (date: string, isRefresh = false) => {
      if (!name) {
        setLoading(false)
        return
      }
      if (isRefresh) setRefreshing(true)
      else setLoading(true)
      setError(null)

      // ── Helper: bulk-fetch product unit data ──────────────────────────
      async function fetchProductMap(
        rawTasks: RawTask[]
      ): Promise<Map<number, ProductInfo>> {
        const productIdSet = new Set<number>()
        for (const t of rawTasks) {
          for (const sub of t.loading_task_submissions ?? []) {
            for (const sp of sub.loading_task_submission_products ?? []) {
              if (sp.product_id) productIdSet.add(sp.product_id)
            }
          }
        }
        const productMap = new Map<number, ProductInfo>()
        if (productIdSet.size > 0) {
          const { data: products, error: prodErr } = await supabase
            .from("product")
            .select("id, unit, unit_weight")
            .in("id", Array.from(productIdSet))
          if (!prodErr && products) {
            for (const p of products) {
              productMap.set(p.id, {
                id: p.id,
                unit: (p.unit ?? "").toUpperCase(),
                unit_weight: p.unit_weight ?? 0,
              })
            }
          }
        }
        return productMap
      }

      try {
        if (isSupervisor) {
          // ── Supervisor: find user by name, then fetch completed tasks ──
          const { data: userRow, error: userErr } = await supabase
            .from("users")
            .select("id")
            .eq("name", name)
            .single()

          if (userErr || !userRow) {
            setError(`Could not find supervisor "${name}".`)
            return
          }

          const { data: tasks, error: taskErr } = await supabase
            .from("loading_tasks")
            .select(
              `
              id, description, planned_start_time, planned_end_time,
              loading_task_submissions!inner (
                id, submit_time, remark,
                loading_task_submission_products (
                  product_id, quantity
                )
              )
            `
            )
            .eq("loading_date", date)
            .eq("supervisor_id", userRow.id)
            .order("planned_start_time", { ascending: true })

          if (taskErr) {
            setError("Failed to load tasks: " + taskErr.message)
            return
          }

          const rawTasks = (tasks as unknown as RawTask[]) ?? []
          const productMap = await fetchProductMap(rawTasks)
          setRows(buildRows(rawTasks, productMap))
        } else {
          // ── Loader: find loader by name, then fetch assignments on date ──
          const { data: loaderRow, error: loaderErr } = await supabase
            .from("loaders")
            .select("id")
            .eq("name", name)
            .single()

          if (loaderErr || !loaderRow) {
            setError(`Could not find loader "${name}".`)
            return
          }

          const { data: assignments, error: assignErr } = await supabase
            .from("loading_task_assignments")
            .select(
              `
              loading_tasks!inner (
                id, description, planned_start_time, planned_end_time,
                loading_task_submissions (
                  id, submit_time, remark,
                  loading_task_submission_products (
                    product_id, quantity
                  )
                )
              )
            `
            )
            .eq("loader_id", loaderRow.id)
            .eq("loading_tasks.loading_date", date)

          if (assignErr) {
            setError("Failed to load tasks: " + assignErr.message)
            return
          }

          // Flatten, deduplicate, and filter to completed tasks (with submissions)
          const seenIds = new Set<number>()
          const rawTasks: RawTask[] = []
          for (const a of assignments ?? []) {
            const taskRaw = (a as any).loading_tasks
            const task = Array.isArray(taskRaw) ? taskRaw[0] : taskRaw
            if (!task) continue
            if (seenIds.has(task.id)) continue
            seenIds.add(task.id)
            const subs: RawSubmission[] = task.loading_task_submissions ?? []
            if (subs.length === 0) continue // skip unsubmitted tasks
            rawTasks.push({
              id: task.id,
              description: task.description,
              planned_start_time: task.planned_start_time,
              planned_end_time: task.planned_end_time,
              loading_task_submissions: subs,
            })
          }

          // Sort by planned start time
          rawTasks.sort((a, b) => {
            if (!a.planned_start_time) return 1
            if (!b.planned_start_time) return -1
            return a.planned_start_time.localeCompare(b.planned_start_time)
          })

          const productMap = await fetchProductMap(rawTasks)
          setRows(buildRows(rawTasks, productMap))
        }
      } catch (e: unknown) {
        setError("Error: " + (e instanceof Error ? e.message : String(e)))
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [name, type, isSupervisor]
  )

  useEffect(() => {
    doFetch(selectedDate)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, name, type])

  const handleRefresh = useCallback(() => {
    doFetch(selectedDate, true)
  }, [selectedDate, doFetch])

  // ── Aggregates ─────────────────────────────────────────────────────────────
  const totalTonnage = rows.reduce((s, r) => s + r.tonnage, 0)
  const totalBags = rows.reduce((s, r) => s + r.bagQty, 0)
  const totalBoxes = rows.reduce((s, r) => s + r.boxQty, 0)
  const totalTimeMin = rows.reduce((s, r) => s + r.timeTakenMin, 0)

  // First task start / last task end (for working-hours display)
  const firstStart = rows.length > 0 ? rows[0].startTime : null
  const lastEnd =
    rows.length > 0 ? rows[rows.length - 1].endTime ?? rows[rows.length - 1].startTime : null

  // Back URL — restores date and performance sub-tab
  const backUrl = `/spectator?tab=performance&date=${selectedDate}&perfTab=${perfTab}`

  const reportLabel = isSupervisor ? "Loading Supervisor Report" : "Loader Report"
  const accentColor = isSupervisor ? "text-violet-600" : "text-emerald-600"
  const accentBg = isSupervisor ? "bg-violet-50" : "bg-emerald-50"

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="flex min-h-screen bg-[#f5f5f7]">
      <div className="flex-1 min-w-0 flex flex-col">

        {/* ── Top Bar ─────────────────────────────────────────────────── */}
        <div className="sticky top-0 z-40 bg-white border-b border-gray-200 px-3 py-2.5 flex items-center gap-2">
          <button
            onClick={() => router.push(backUrl)}
            className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors flex-shrink-0"
            aria-label="Back to Performance"
          >
            <ArrowLeft className="h-4 w-4 text-gray-600" />
          </button>
          <span className="font-bold text-gray-900 text-sm flex-1 truncate">
            Daily Report
          </span>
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
            aria-label="Refresh"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-gray-500 ${refreshing ? "animate-spin" : ""}`}
            />
          </button>
        </div>

        {/* ── Report Body ─────────────────────────────────────────────── */}
        <div className="flex-1 p-3 pb-24 max-w-2xl mx-auto w-full">

          {/* Report Header Card */}
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm px-4 py-3 mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Image
                src="/icon.png"
                alt="DockFlow"
                width={22}
                height={22}
                className="rounded-md flex-shrink-0"
              />
              <div className="min-w-0">
                <p className={`text-[10px] font-semibold ${accentColor} uppercase tracking-wide leading-none mb-0.5`}>
                  {reportLabel}
                </p>
                <p className="text-xs font-bold text-gray-900 truncate">
                  {name || (loading ? "…" : "—")}
                </p>
              </div>
            </div>
            <div className="text-right flex-shrink-0">
              <p className="text-xs font-semibold text-gray-800">
                {fmtDateFull(selectedDate)}
              </p>
              <p className="text-[10px] text-gray-400">
                {loading
                  ? "…"
                  : `${rows.length} truck${rows.length !== 1 ? "s" : ""}`}
              </p>
            </div>
          </div>

          {/* Summary Stats Cards */}
          {!loading && rows.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-3 text-center">
                <p className="text-base font-black text-gray-900">{rows.length}</p>
                <p className="text-[9px] text-gray-400 font-medium mt-0.5">Tasks</p>
              </div>
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-3 text-center">
                <p className="text-base font-black text-emerald-700">
                  {fmt(totalTonnage)}
                  <span className="text-[10px] font-medium ml-0.5">T</span>
                </p>
                <p className="text-[9px] text-gray-400 font-medium mt-0.5">Tonnage</p>
              </div>
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-3 text-center">
                <p className="text-base font-black text-violet-700">
                  {totalBags > 0 ? totalBags.toLocaleString("en-IN") : "—"}
                </p>
                <p className="text-[9px] text-gray-400 font-medium mt-0.5">Bags</p>
              </div>
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-3 text-center">
                <p className="text-base font-black text-orange-600">
                  {fmtDur(totalTimeMin)}
                </p>
                <p className="text-[9px] text-gray-400 font-medium mt-0.5">Total Duration</p>
              </div>
            </div>
          )}

          {/* Working Hours Strip */}
          {!loading && rows.length > 0 && (firstStart || lastEnd) && (
            <div className={`${accentBg} rounded-xl border border-gray-100 shadow-sm px-4 py-2.5 mb-3 flex items-center justify-between gap-2`}>
              <div className="text-center">
                <p className="text-[9px] text-gray-400 font-medium">First Task</p>
                <p className="text-xs font-bold text-gray-800">{fmtTime(firstStart)}</p>
              </div>
              <div className="flex-1 h-px bg-gray-200 mx-2" />
              <div className="text-center">
                <p className="text-[9px] text-gray-400 font-medium">Last Task End</p>
                <p className="text-xs font-bold text-gray-800">{fmtTime(lastEnd)}</p>
              </div>
              <div className="flex-1 h-px bg-gray-200 mx-2" />
              <div className="text-center">
                <p className="text-[9px] text-gray-400 font-medium">Total Hours</p>
                <p className={`text-xs font-bold ${accentColor}`}>
                  {fmtDur(durMin(firstStart, lastEnd))}
                </p>
              </div>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-3 py-2.5 mb-3 text-xs">
              {error}
            </div>
          )}

          {/* Task Table */}
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-100">
                  <th className="pl-2 pr-1 py-2 text-left text-[9px] font-semibold text-gray-400 uppercase w-6">
                    Sr.
                  </th>
                  <th className="pl-1 pr-1 py-2 text-left text-[9px] font-semibold text-gray-500 uppercase">
                    Truck No.
                  </th>
                  <th className="pl-1 pr-1 py-2 text-center text-[9px] font-semibold text-gray-500 uppercase hidden sm:table-cell">
                    Start
                  </th>
                  <th className="pl-1 pr-1 py-2 text-center text-[9px] font-semibold text-gray-500 uppercase hidden sm:table-cell">
                    End
                  </th>
                  <th className="pl-1 pr-1 py-2 text-right text-[9px] font-semibold text-gray-500 uppercase">
                    Tonn.
                  </th>
                  <th className="pl-1 pr-1 py-2 text-right text-[9px] font-semibold text-gray-500 uppercase">
                    Bags
                  </th>
                  <th className="pl-1 pr-1 py-2 text-right text-[9px] font-semibold text-gray-500 uppercase">
                    Boxes
                  </th>
                  <th className="pl-1 pr-2 py-2 text-right text-[9px] font-semibold text-gray-500 uppercase">
                    Time
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i} className="border-b border-gray-50">
                      {Array.from({ length: 8 }).map((__, j) => (
                        <td key={j} className="px-1 py-2.5">
                          <div className="h-3 bg-gray-100 animate-pulse rounded" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-3 py-10 text-center text-gray-400 text-xs"
                    >
                      No completed tasks for {fmtDateFull(selectedDate)}
                    </td>
                  </tr>
                ) : (
                  rows.map((row, idx) => (
                    <tr
                      key={row.id}
                      className={`border-b border-gray-50 ${
                        idx % 2 === 1 ? "bg-gray-50/40" : ""
                      }`}
                    >
                      <td className="pl-2 pr-1 py-2 text-gray-400 font-medium text-[10px]">
                        {row.srNo}
                      </td>
                      <td className="pl-1 pr-1 py-2 font-semibold text-gray-900 text-[11px] leading-tight">
                        {row.truckNumber}
                      </td>
                      <td className="pl-1 pr-1 py-2 text-center text-gray-500 tabular-nums text-[10px] hidden sm:table-cell">
                        {fmtTime(row.startTime)}
                      </td>
                      <td className="pl-1 pr-1 py-2 text-center text-gray-500 tabular-nums text-[10px] hidden sm:table-cell">
                        {fmtTime(row.endTime)}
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

              {!loading && rows.length > 0 && (
                <tfoot>
                  <tr className="bg-gray-50 border-t-2 border-gray-200">
                    <td
                      className="pl-2 pr-1 py-2 font-bold text-gray-700 text-[9px] uppercase tracking-wide"
                      colSpan={2}
                    >
                      Total · {rows.length} Truck{rows.length !== 1 ? "s" : ""}
                    </td>
                    {/* hidden cols on mobile */}
                    <td className="hidden sm:table-cell" colSpan={2} />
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

          {/* Back link at bottom for convenience */}
          {!loading && (
            <button
              onClick={() => router.push(backUrl)}
              className="mt-4 w-full flex items-center justify-center gap-1.5 text-xs text-gray-400 hover:text-gray-600 transition-colors py-2"
            >
              <ArrowLeft className="h-3 w-3" />
              Back to Performance
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function IndividualReportPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-screen bg-[#f5f5f7]">
          <div className="text-center">
            <div className="animate-spin rounded-full h-7 w-7 border-b-2 border-gray-700 mx-auto mb-3" />
            <p className="text-gray-400 text-xs font-medium">Loading report…</p>
          </div>
        </div>
      }
    >
      <IndividualReportContent />
    </Suspense>
  )
}

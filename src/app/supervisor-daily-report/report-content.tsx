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

// ─── Helpers ──────────────────────────────────────────────────────────────────
function getTodayStr(): string {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`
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
type MaybeArrayProduct = { unit: string | null; unit_weight: number | null } | { unit: string | null; unit_weight: number | null }[] | null

interface SubmissionProduct {
  quantity: number
  product: MaybeArrayProduct
}

interface RawSubmission {
  submit_time: string | null
  remark: string | null
  loading_task_submission_products: SubmissionProduct[]
}

interface RawTask {
  id: number
  description: string | null
  bay_number: string | null
  loading_date: string | null
  planned_start_time: string | null
  planned_end_time: string | null
  created_at: string | null
  users: { name: string } | { name: string }[] | null
  loading_task_submissions: RawSubmission[]
}

interface ReportRow {
  id: number; srNo: number; truckNumber: string
  tonnage: number; bagQty: number; boxQty: number; timeTakenMin: number
}

function unwrapProduct(p: MaybeArrayProduct): { unit: string; unit_weight: number } {
  if (!p) return { unit: "", unit_weight: 0 }
  const obj = Array.isArray(p) ? p[0] : p
  if (!obj) return { unit: "", unit_weight: 0 }
  return { unit: (obj.unit ?? "").toUpperCase(), unit_weight: obj.unit_weight ?? 0 }
}

function parseRemarkQty(remark: string | null | undefined, unitKey: string): number {
  // Remark format: "... Products: ProductName ×611 BOX (5.67T), ProductName2 ×100 BAG (1.23T)"
  // Matches: "×611 BOX", "611 BOX", "611 BOXES", "611 BAGS", etc.
  if (!remark) return 0
  // Match: optional "×" then digits then space then unitKey (optionally followed by S)
  const re = new RegExp(`[x×]?(\\d+)\\s+${unitKey}S?\\b`, "gi")
  let total = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(remark)) !== null) {
    total += parseInt(m[1], 10)
  }
  return total
}

function buildRows(tasks: RawTask[]): ReportRow[] {
  return tasks.map((t, idx) => {
    const sub: RawSubmission | undefined = t.loading_task_submissions?.[0]
    const products = sub?.loading_task_submission_products ?? []

    const tonnage = products.reduce((a, sp) => {
      const prod = unwrapProduct(sp.product)
      return a + (sp.quantity ?? 0) * prod.unit_weight
    }, 0) / 1000

    let bagQty = 0, boxQty = 0
    for (const sp of products) {
      const { unit } = unwrapProduct(sp.product)
      const qty = sp.quantity ?? 0
      if (unit.startsWith("BAG")) bagQty += qty
      else if (unit.startsWith("BOX")) boxQty += qty
    }

    // Fallback: if product join returned empty (race condition or missing products),
    // parse quantities from remark field (always written at task submission time)
    if (bagQty === 0 && boxQty === 0 && sub?.remark) {
      const rBags = parseRemarkQty(sub.remark, "BAG")
      const rBoxes = parseRemarkQty(sub.remark, "BOX")
      if (rBags > 0) bagQty = rBags
      if (rBoxes > 0) boxQty = rBoxes
    }

    let finalTonnage = tonnage
    if (finalTonnage === 0 && sub?.remark) {
      const m = sub.remark.match(/Weight:\s*([\d.]+)/i)
      if (m) finalTonnage = parseFloat(m[1])
    }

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
      // Fetch profile only once; subsequent date changes skip this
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

      const { id: dbId } = dbProfileRef.current

      const { data: tasks, error: taskErr } = await supabase
        .from("loading_tasks")
        .select(`id, description, bay_number, loading_date, planned_start_time, planned_end_time, created_at,
          users!supervisor_id ( name ),
          loading_task_submissions!inner (
            submit_time, remark,
            loading_task_submission_products (
              quantity,
              product:product_id ( unit, unit_weight )
            )
          )`)
        .eq("loading_date", date)
        .eq("supervisor_id", dbId)
        .order("planned_start_time", { ascending: true })

      if (taskErr) {
        setError("Failed to load: " + taskErr.message)
        return
      }
      setRows(buildRows((tasks as unknown as RawTask[]) ?? []))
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

  const totalTonnage = rows.reduce((s, r) => s + r.tonnage, 0)
  const totalBags = rows.reduce((s, r) => s + r.bagQty, 0)
  const totalBoxes = rows.reduce((s, r) => s + r.boxQty, 0)
  const totalTimeMin = rows.reduce((s, r) => s + r.timeTakenMin, 0)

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
        <div className="flex-1 p-3 pb-24">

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
              <p className="text-[10px] text-gray-400">{loading ? "…" : `${rows.length} truck${rows.length !== 1 ? "s" : ""}`}</p>
            </div>
          </div>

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
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-8 text-center text-gray-400 text-xs">
                      No records for {fmtDateFull(selectedDate)}
                    </td>
                  </tr>
                ) : (
                  rows.map((row, idx) => (
                    <tr key={row.id} className={`border-b border-gray-50 ${idx % 2 === 1 ? "bg-gray-50/40" : ""}`}>
                      <td className="pl-2 pr-1 py-2 text-gray-400 font-medium text-[10px]">{row.srNo}</td>
                      <td className="pl-1 pr-1 py-2 font-semibold text-gray-900 text-[11px] leading-tight">{row.truckNumber}</td>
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
                    <td className="pl-2 pr-1 py-2 font-bold text-gray-700 text-[9px] uppercase tracking-wide" colSpan={2}>
                      Total · {rows.length} Truck{rows.length !== 1 ? "s" : ""}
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

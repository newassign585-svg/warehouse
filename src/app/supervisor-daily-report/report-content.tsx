"use client"

import { useState, useEffect, useCallback } from "react"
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

function toIST(iso: string): Date {
  return new Date(iso.includes("+") || iso.endsWith("Z") ? iso : iso + "+05:30")
}

function durMin(s: string, e: string): number {
  if (!s || !e) return 0
  return Math.max(0, Math.round((toIST(e).getTime() - toIST(s).getTime()) / 60000))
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
interface SubmissionProduct {
  quantity: number
  product: { name: string; product_code: string; unit_weight: number; unit: string }
}
interface RawTask {
  id: number
  description: string
  bay_number: string
  loading_date: string
  planned_start_time: string
  planned_end_time: string
  created_at: string
  users: { name: string } | null
  loading_task_submissions: {
    submit_time: string
    remark: string
    loading_task_submission_products: SubmissionProduct[]
  }[]
}
interface ReportRow {
  id: number; srNo: number; truckNumber: string
  tonnage: number; bagQty: number; boxQty: number; timeTakenMin: number
}

function buildRows(tasks: RawTask[]): ReportRow[] {
  return tasks.map((t, idx) => {
    const products = t.loading_task_submissions.flatMap(s => s.loading_task_submission_products ?? [])
    const tonnage = products.reduce((a, p) => a + (p.quantity ?? 0) * (p.product?.unit_weight ?? 0), 0) / 1000
    const bagQty = products.filter(p => (p.product?.unit ?? "").toUpperCase() === "BAG").reduce((a, p) => a + p.quantity, 0)
    const boxQty = products.filter(p => (p.product?.unit ?? "").toUpperCase() === "BOX").reduce((a, p) => a + p.quantity, 0)
    return { id: t.id, srNo: idx + 1, truckNumber: t.description ?? "—", tonnage, bagQty, boxQty, timeTakenMin: durMin(t.planned_start_time, t.planned_end_time) }
  })
}

// ─── Main ────────────────────────────────────────────────────────────────────
export default function SupervisorDailyReportContent() {
  const { user, isLoadingSupervisor, isLoading: userLoading } = useUser()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [selectedDate, setSelectedDate] = useState(() => searchParams.get("date") ?? getTodayStr())
  const [rows, setRows] = useState<ReportRow[]>([])
  const [supervisorName, setSupervisorName] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const supabase = createClientComponentClient()

  const fetchReport = useCallback(async (date: string, isRefresh = false) => {
    if (!user?.id) return
    if (isRefresh) setRefreshing(true); else setLoading(true)
    setError(null)
    try {
      const { data: dbUser, error: dbErr } = await supabase.from("users").select("id, name").eq("auth_id", user.id).single()
      if (dbErr || !dbUser) { setError("Could not load your profile."); return }
      setSupervisorName(dbUser.name ?? user.name ?? "—")
      const { data: tasks, error: taskErr } = await supabase
        .from("loading_tasks")
        .select(`id, description, bay_number, loading_date, planned_start_time, planned_end_time, created_at,
          users!supervisor_id ( name ),
          loading_task_submissions (
            submit_time, remark,
            loading_task_submission_products ( quantity, product:product_id ( name, product_code, unit_weight, unit ) )
          )`)
        .eq("loading_date", date)
        .eq("supervisor_id", dbUser.id)
        .order("planned_start_time", { ascending: true })
      if (taskErr) { setError("Failed to load: " + taskErr.message); return }
      setRows(buildRows((tasks as unknown as RawTask[]) ?? []))
    } catch (e: unknown) {
      setError("Error: " + (e instanceof Error ? e.message : String(e)))
    } finally {
      setLoading(false); setRefreshing(false)
    }
  }, [user?.id, supabase])

  useEffect(() => { if (!userLoading && user?.id) fetchReport(selectedDate) }, [userLoading, user?.id, selectedDate, fetchReport])
  useEffect(() => { if (!userLoading && user && !isLoadingSupervisor) router.replace("/dashboard") }, [userLoading, user, isLoadingSupervisor, router])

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
              onChange={(e) => setSelectedDate(e.target.value)}
              className="bg-transparent outline-none text-xs text-gray-700 w-24"
            />
          </label>
          <button
            onClick={() => fetchReport(selectedDate, true)}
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
              <p className="text-[10px] text-gray-400">{rows.length} truck{rows.length !== 1 ? "s" : ""}</p>
            </div>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-3 py-2.5 mb-3 text-xs">{error}</div>
          )}

          {/* Table — no horizontal scroll, all 6 cols fit in mobile viewport */}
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

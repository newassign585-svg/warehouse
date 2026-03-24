"use client"

import { useState, useEffect, Suspense } from "react"
import { ArrowLeft, TrendingUp, Package, Truck, CheckCircle2, Clock, Activity, BarChart2, FileText } from "lucide-react"
import Link from "next/link"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import Sidebar from "@/components/sidebar"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { supabase as supabaseAnon } from "@/lib/supabaseClient"
import { useUser } from "@/lib/user-context"

// ─── Types ───────────────────────────────────────────────────────────────────
interface DailyStats {
  date: string
  total: number
  completed: number
  pending: number
  inProgress: number
  totalTonnage: number
  completedTonnage: number
}

interface PerformanceData {
  total: number
  completed: number
  pending: number
  inProgress: number
  totalTonnage: number
  completedTonnage: number
  completionRate: number
  dailyBreakdown: DailyStats[]
}

// ─── Date range helpers ────────────────────────────────────────────────────
function getDateRange(mode: "today" | "weekly" | "monthly") {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

  if (mode === "today") {
    const s = fmt(now); return { start: s, end: s }
  }
  if (mode === "weekly") {
    const diffToMon = (now.getDay() + 6) % 7
    const mon = new Date(now); mon.setDate(now.getDate() - diffToMon)
    return { start: fmt(mon), end: fmt(now) }
  }
  const start = new Date(now.getFullYear(), now.getMonth(), 1)
  return { start: fmt(start), end: fmt(now) }
}

// ─── Chart components (inline, no external deps) ─────────────────────────────
function DonutChart({ value, max, label, color }: { value: number; max: number; label: string; color: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0
  const r = 40, circ = 2 * Math.PI * r
  const offset = circ - (pct / 100) * circ
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative w-28 h-28">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r={r} fill="none" stroke="#e5e7eb" strokeWidth="10" />
          <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="10"
            strokeDasharray={circ} strokeDashoffset={offset} strokeLinecap="round"
            style={{ transition: "stroke-dashoffset 0.6s ease" }} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-bold text-gray-900">{value}</span>
          <span className="text-xs text-gray-500">{label}</span>
        </div>
      </div>
      <p className="text-xs text-gray-400">{pct.toFixed(0)}% of {max}</p>
    </div>
  )
}

function BarChart({ data, maxVal }: { data: { label: string; completed: number; total: number }[]; maxVal: number }) {
  if (!data.length) return <p className="text-sm text-gray-400 text-center py-6">No data for this period</p>
  const safe = maxVal || 1
  return (
    <div className="flex items-end gap-1.5 h-36 w-full">
      {data.map((d, i) => {
        const totalH = (d.total / safe) * 100
        const doneRatio = d.total > 0 ? (d.completed / d.total) * 100 : 0
        return (
          <div key={i} className="flex-1 flex flex-col items-center gap-1 group relative">
            <div className="w-full flex flex-col justify-end" style={{ height: "110px" }}>
              <div className="w-full rounded-t-md bg-indigo-100 relative overflow-hidden"
                style={{ height: `${totalH}%`, minHeight: d.total > 0 ? 4 : 0 }}>
                <div className="absolute bottom-0 w-full rounded-t-md bg-indigo-500 transition-all duration-500"
                  style={{ height: `${doneRatio}%` }} />
              </div>
            </div>
            <div className="hidden group-hover:flex absolute -top-12 left-1/2 -translate-x-1/2 bg-gray-800 text-white text-xs rounded px-2 py-1 flex-col items-center whitespace-nowrap z-10 shadow">
              <span>Total: {d.total}</span><span>Done: {d.completed}</span>
            </div>
            <span className="text-[10px] text-gray-400 truncate w-full text-center">{d.label}</span>
          </div>
        )
      })}
    </div>
  )
}

function TonnageSparkline({ data }: { data: { label: string; tonnage: number }[] }) {
  if (!data.length || data.every(d => d.tonnage === 0))
    return <p className="text-sm text-gray-400 text-center py-6">No tonnage data for this period</p>
  const maxT = Math.max(...data.map(d => d.tonnage), 0.1)
  const W = 300, H = 70, pad = 8
  const xs = data.map((_, i) => data.length === 1 ? W / 2 : pad + (i / (data.length - 1)) * (W - 2 * pad))
  const ys = data.map(d => H - pad - ((d.tonnage / maxT) * (H - 2 * pad)))
  const points = xs.map((x, i) => `${x},${ys[i]}`).join(" ")
  const fill = `${points} ${W - pad},${H - pad} ${pad},${H - pad}`
  return (
    <div className="w-full">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" preserveAspectRatio="none">
        <polygon points={fill} fill="#6366f115" />
        <polyline points={points} fill="none" stroke="#6366f1" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        {xs.map((x, i) => <circle key={i} cx={x} cy={ys[i]} r="3" fill="#6366f1" />)}
      </svg>
      <div className="flex justify-between mt-1">
        {data.map((d, i) => (
          <div key={i} className="flex flex-col items-center" style={{ width: `${100 / data.length}%` }}>
            <span className="text-xs font-medium text-indigo-600">{d.tonnage.toFixed(1)}T</span>
            <span className="text-[10px] text-gray-400 truncate w-full text-center">{d.label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function StatCard({ icon: Icon, label, value, sub, color, bg }: {
  icon: React.ElementType; label: string; value: string | number; sub?: string; color: string; bg: string
}) {
  return (
    <div className={`rounded-xl p-4 ${bg} flex items-start gap-3`}>
      <div className={`p-2 rounded-lg ${color} bg-white/60 flex-shrink-0`}>
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-gray-600 font-medium truncate">{label}</p>
        <p className="text-xl font-bold text-gray-900">{value}</p>
        {sub && <p className="text-xs text-gray-500 mt-0.5">{sub}</p>}
      </div>
    </div>
  )
}

// ─── Data fetchers ────────────────────────────────────────────────────────────

// For LOADING SUPERVISOR — filter loading_tasks by supervisor_id (users.id/bigint)
async function fetchLoadingSupervisorPerformance(
  dbUserId: number,
  mode: "today" | "weekly" | "monthly"
): Promise<PerformanceData> {
  const { start, end } = getDateRange(mode)

  const { data: tasks, error } = await supabaseAnon
    .from("loading_tasks")
    .select(`
      id,
      is_active,
      loading_date,
      created_at,
      loading_task_submissions (
        loading_task_submission_products (
          quantity,
          product:product_id (unit_weight)
        )
      ),
      do_master:do_id (
        do_master_products (
          quantity,
          product:product_id (unit_weight)
        )
      )
    `)
    .eq("supervisor_id", dbUserId)
    .gte("loading_date", start)
    .lte("loading_date", end)
    .order("loading_date", { ascending: true })

  if (error) throw error

  let total = 0, completed = 0, pending = 0, inProgress = 0
  let totalTonnage = 0, completedTonnage = 0
  const dailyMap: Record<string, DailyStats> = {}

  for (const task of ((tasks as any[]) || [])) {
    total++
    const status: "completed" | "in-progress" | "pending" =
      task.is_active === false ? "completed" : task.is_active === true ? "in-progress" : "pending"

    if (status === "completed") completed++
    else if (status === "in-progress") inProgress++
    else pending++

    // Planned tonnage from do_master → do_master_products
    const doMaster = Array.isArray(task.do_master) ? task.do_master[0] : task.do_master
    const plannedTonnage = ((doMaster?.do_master_products as any[]) || []).reduce((sum: number, p: any) => {
      const product = Array.isArray(p.product) ? p.product[0] : p.product
      return sum + (p.quantity || 0) * ((product?.unit_weight || 0) / 1000)
    }, 0)
    totalTonnage += plannedTonnage

    // Completed tonnage from submission products
    if (status === "completed") {
      const subs: any[] = task.loading_task_submissions || []
      if (subs.length > 0) {
        const subTonnage = ((subs[0].loading_task_submission_products as any[]) || []).reduce((sum: number, p: any) => {
          const product = Array.isArray(p.product) ? p.product[0] : p.product
          return sum + (p.quantity || 0) * ((product?.unit_weight || 0) / 1000)
        }, 0)
        completedTonnage += subTonnage
      } else {
        completedTonnage += plannedTonnage
      }
    }

    const dateKey: string = (task.loading_date as string | null) ||
      (task.created_at ? new Date(task.created_at as string).toISOString().split("T")[0] : "unknown")
    if (!dailyMap[dateKey]) {
      dailyMap[dateKey] = { date: dateKey, total: 0, completed: 0, pending: 0, inProgress: 0, totalTonnage: 0, completedTonnage: 0 }
    }
    dailyMap[dateKey].total++
    dailyMap[dateKey].totalTonnage += plannedTonnage
    if (status === "completed") { dailyMap[dateKey].completed++; dailyMap[dateKey].completedTonnage += completedTonnage }
    else if (status === "in-progress") dailyMap[dateKey].inProgress++
    else dailyMap[dateKey].pending++
  }

  return {
    total, completed, pending, inProgress,
    totalTonnage: Math.round(totalTonnage * 100) / 100,
    completedTonnage: Math.round(completedTonnage * 100) / 100,
    completionRate: total > 0 ? Math.round((completed / total) * 100) : 0,
    dailyBreakdown: Object.values(dailyMap).sort((a, b) => a.date.localeCompare(b.date)),
  }
}

// For DO SUPERVISOR — show all do_master stats (no created_by field on do_master)
async function fetchDOSupervisorPerformance(
  mode: "today" | "weekly" | "monthly"
): Promise<PerformanceData> {
  const { start, end } = getDateRange(mode)

  const { data: dos, error } = await supabaseAnon
    .from("do_master")
    .select(`
      id, do_date, created_at,
      loading_tasks (
        id, is_active,
        loading_task_submissions (
          loading_task_submission_products (
            quantity,
            product:product_id (unit_weight)
          )
        )
      ),
      do_master_products (
        quantity,
        product:product_id (unit_weight)
      )
    `)
    .gte("created_at", `${start}T00:00:00`)
    .lte("created_at", `${end}T23:59:59.999`)
    .order("created_at", { ascending: true })

  if (error) throw error

  let total = 0, completed = 0, pending = 0, inProgress = 0
  let totalTonnage = 0, completedTonnage = 0
  const dailyMap: Record<string, DailyStats> = {}

  for (const doItem of ((dos as any[]) || [])) {
    total++
    const tasks: any[] = doItem.loading_tasks || []
    let status: "completed" | "in-progress" | "pending" = "pending"
    if (tasks.length > 0) {
      const last = tasks[tasks.length - 1]
      status = last.is_active === false ? "completed" : "in-progress"
    }
    if (status === "completed") completed++
    else if (status === "in-progress") inProgress++
    else pending++

    const plannedTonnage = ((doItem.do_master_products as any[]) || []).reduce((sum: number, p: any) => {
      const product = Array.isArray(p.product) ? p.product[0] : p.product
      return sum + (p.quantity || 0) * ((product?.unit_weight || 0) / 1000)
    }, 0)
    totalTonnage += plannedTonnage

    if (status === "completed" && tasks.length > 0) {
      const last = tasks[tasks.length - 1]
      const subs: any[] = last.loading_task_submissions || []
      if (subs.length > 0) {
        const subTonnage = ((subs[0].loading_task_submission_products as any[]) || []).reduce((sum: number, p: any) => {
          const product = Array.isArray(p.product) ? p.product[0] : p.product
          return sum + (p.quantity || 0) * ((product?.unit_weight || 0) / 1000)
        }, 0)
        completedTonnage += subTonnage
      } else completedTonnage += plannedTonnage
    }

    const rawDate: string | null = doItem.do_date || doItem.created_at
    const dateKey: string = rawDate ? new Date(rawDate).toISOString().split("T")[0] : "unknown"
    if (!dailyMap[dateKey]) {
      dailyMap[dateKey] = { date: dateKey, total: 0, completed: 0, pending: 0, inProgress: 0, totalTonnage: 0, completedTonnage: 0 }
    }
    dailyMap[dateKey].total++
    dailyMap[dateKey].totalTonnage += plannedTonnage
    if (status === "completed") dailyMap[dateKey].completed++
    else if (status === "in-progress") dailyMap[dateKey].inProgress++
    else dailyMap[dateKey].pending++
  }

  return {
    total, completed, pending, inProgress,
    totalTonnage: Math.round(totalTonnage * 100) / 100,
    completedTonnage: Math.round(completedTonnage * 100) / 100,
    completionRate: total > 0 ? Math.round((completed / total) * 100) : 0,
    dailyBreakdown: Object.values(dailyMap).sort((a, b) => a.date.localeCompare(b.date)),
  }
}

// ─── Main component ───────────────────────────────────────────────────────────
function PerformancePageContent() {
  const { user, isLoadingSupervisor } = useUser()
  const [activeTab, setActiveTab] = useState<"today" | "weekly" | "monthly">("today")
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState<PerformanceData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dbUserId, setDbUserId] = useState<number | null>(null)
  const supabase = createClientComponentClient()

  // Fetch the DB users.id for the current auth user (needed to filter loading_tasks.supervisor_id)
  useEffect(() => {
    if (!user || !isLoadingSupervisor) return
    supabaseAnon.from("users").select("id").eq("auth_id", user.id).single()
      .then(({ data: u, error: e }) => {
        if (!e && u) setDbUserId((u as any).id as number)
      })
  }, [user, isLoadingSupervisor])

  useEffect(() => {
    if (!user) return
    // For loading supervisors, wait until we have dbUserId
    if (isLoadingSupervisor && dbUserId === null) return

    setLoading(true)
    setError(null)

    const run = async () => {
      try {
        let result: PerformanceData
        if (isLoadingSupervisor && dbUserId !== null) {
          result = await fetchLoadingSupervisorPerformance(dbUserId, activeTab)
        } else {
          // DO supervisor or admin: show all DO stats
          result = await fetchDOSupervisorPerformance(activeTab)
        }
        setData(result)
      } catch (err) {
        console.error("Performance fetch error:", err)
        setError("Failed to load performance data.")
      } finally {
        setLoading(false)
      }
    }
    run()
  }, [activeTab, dbUserId, user, isLoadingSupervisor])

  // Labels for charts
  const fmtDate = (d: string) => {
    try {
      return new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short" })
    } catch { return d }
  }

  const barData = (data?.dailyBreakdown || []).map(d => ({
    label: fmtDate(d.date), completed: d.completed, total: d.total
  }))
  const tonnageData = (data?.dailyBreakdown || []).map(d => ({
    label: fmtDate(d.date), tonnage: d.totalTonnage
  }))
  const maxBarVal = Math.max(...barData.map(d => d.total), 1)

  const entityLabel = isLoadingSupervisor ? "Loading Tasks" : "DOs"

  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar />
      <main className="flex-1 min-w-0">
        <div className="w-full max-w-5xl mx-auto p-4">
          <div className="bg-white border border-gray-200 rounded-xl shadow-sm">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
              <div className="flex items-center gap-3">
                <Link href="/dashboard" className="text-gray-400 hover:text-gray-600 md:hidden">
                  <ArrowLeft className="h-5 w-5" />
                </Link>
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-indigo-500" />
                  <div>
                    <h1 className="text-xl font-semibold text-gray-900">My Performance</h1>
                    <p className="text-xs text-gray-400">{user?.name} · {isLoadingSupervisor ? "Loading Supervisor" : "DO Supervisor"}</p>
                  </div>
                </div>
              </div>
              <span className="text-xs text-gray-400 hidden sm:block">Live from database</span>
            </div>

            <div className="p-4 sm:p-5">
              <Tabs defaultValue="today" onValueChange={v => setActiveTab(v as typeof activeTab)}>
                <TabsList className="grid w-full grid-cols-3 mb-5 rounded-lg">
                  {["today", "weekly", "monthly"].map(t => (
                    <TabsTrigger key={t} value={t}
                      className="data-[state=active]:bg-indigo-600 data-[state=active]:text-white capitalize rounded-md">
                      {t.charAt(0).toUpperCase() + t.slice(1)}
                    </TabsTrigger>
                  ))}
                </TabsList>

                {["today", "weekly", "monthly"].map(tab => (
                  <TabsContent key={tab} value={tab} className="mt-0">
                    {loading ? (
                      <div className="flex items-center justify-center py-20 flex-col gap-3">
                        <div className="w-9 h-9 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
                        <p className="text-sm text-gray-400">Loading your performance data…</p>
                      </div>
                    ) : error ? (
                      <div className="flex items-center justify-center py-20">
                        <p className="text-sm text-red-400">{error}</p>
                      </div>
                    ) : !data ? null : (
                      <div className="space-y-5">

                        {/* ── 8 Stat Cards ── */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                          <StatCard icon={FileText} label={`Total ${entityLabel}`} value={data.total} color="text-indigo-600" bg="bg-indigo-50" />
                          <StatCard icon={CheckCircle2} label="Completed" value={data.completed}
                            sub={`${data.completionRate}% rate`} color="text-emerald-600" bg="bg-emerald-50" />
                          <StatCard icon={Activity} label="In Progress" value={data.inProgress} color="text-blue-600" bg="bg-blue-50" />
                          <StatCard icon={Clock} label="Pending" value={data.pending} color="text-amber-600" bg="bg-amber-50" />
                          <StatCard icon={Package} label="Planned Tonnage" value={`${data.totalTonnage.toFixed(2)} T`} color="text-purple-600" bg="bg-purple-50" />
                          <StatCard icon={Truck} label="Dispatched Tonnage" value={`${data.completedTonnage.toFixed(2)} T`} color="text-teal-600" bg="bg-teal-50" />
                          <StatCard icon={BarChart2} label="Completion Rate" value={`${data.completionRate}%`}
                            sub={`${data.completed}/${data.total} ${entityLabel}`} color="text-rose-600" bg="bg-rose-50" />
                          <StatCard icon={TrendingUp} label="Remaining Tonnage"
                            value={`${Math.max(0, data.totalTonnage - data.completedTonnage).toFixed(2)} T`}
                            color="text-gray-600" bg="bg-gray-100" />
                        </div>

                        {/* ── Donut overview ── */}
                        <div className="border border-gray-100 rounded-xl p-4 bg-gray-50">
                          <h3 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
                            <BarChart2 className="h-4 w-4 text-indigo-500" />
                            Completion Overview
                          </h3>
                          <div className="flex flex-wrap justify-around gap-4">
                            <DonutChart value={data.completed} max={data.total} label="Done" color="#10b981" />
                            <DonutChart value={data.inProgress} max={data.total} label="Active" color="#3b82f6" />
                            <DonutChart value={data.pending} max={data.total} label="Pending" color="#f59e0b" />
                          </div>
                          <div className="flex justify-center gap-5 mt-3">
                            {[{ label: "Completed", color: "bg-emerald-500" }, { label: "In Progress", color: "bg-blue-500" }, { label: "Pending", color: "bg-amber-500" }]
                              .map(l => (
                                <div key={l.label} className="flex items-center gap-1.5">
                                  <div className={`w-2 h-2 rounded-full ${l.color}`} />
                                  <span className="text-xs text-gray-500">{l.label}</span>
                                </div>
                              ))}
                          </div>
                        </div>

                        {/* ── Today summary card ── */}
                        {tab === "today" && (
                          <div className="border border-gray-100 rounded-xl p-4 bg-white">
                            <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                              <CheckCircle2 className="h-4 w-4 text-emerald-500" /> Today's Summary
                            </h3>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
                              <div><p className="text-2xl font-bold text-indigo-600">{data.total}</p><p className="text-xs text-gray-500 mt-0.5">{entityLabel}</p></div>
                              <div><p className="text-2xl font-bold text-emerald-600">{data.completed}</p><p className="text-xs text-gray-500 mt-0.5">Completed</p></div>
                              <div><p className="text-2xl font-bold text-purple-600">{data.totalTonnage.toFixed(2)}T</p><p className="text-xs text-gray-500 mt-0.5">Planned</p></div>
                              <div><p className="text-2xl font-bold text-teal-600">{data.completedTonnage.toFixed(2)}T</p><p className="text-xs text-gray-500 mt-0.5">Dispatched</p></div>
                            </div>
                            <div className="mt-4 space-y-2">
                              <div>
                                <div className="flex justify-between text-xs text-gray-400 mb-1">
                                  <span>Task Completion</span><span>{data.completionRate}%</span>
                                </div>
                                <div className="w-full bg-gray-100 rounded-full h-2.5">
                                  <div className="h-2.5 rounded-full bg-gradient-to-r from-emerald-500 to-green-400 transition-all duration-700"
                                    style={{ width: `${data.completionRate}%` }} />
                                </div>
                              </div>
                              <div>
                                <div className="flex justify-between text-xs text-gray-400 mb-1">
                                  <span>Tonnage Dispatched</span>
                                  <span>{data.totalTonnage > 0 ? `${((data.completedTonnage / data.totalTonnage) * 100).toFixed(0)}%` : "0%"}</span>
                                </div>
                                <div className="w-full bg-gray-100 rounded-full h-2.5">
                                  <div className="h-2.5 rounded-full bg-gradient-to-r from-indigo-500 to-teal-400 transition-all duration-700"
                                    style={{ width: data.totalTonnage > 0 ? `${Math.min(100, (data.completedTonnage / data.totalTonnage) * 100)}%` : "0%" }} />
                                </div>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* ── Weekly/Monthly bar chart ── */}
                        {tab !== "today" && (
                          <div className="border border-gray-100 rounded-xl p-4 bg-white">
                            <h3 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
                              <BarChart2 className="h-4 w-4 text-indigo-500" />
                              Daily Activity ({tab === "weekly" ? "This Week" : "This Month"})
                            </h3>
                            <BarChart data={barData} maxVal={maxBarVal} />
                            <div className="flex gap-4 mt-2">
                              <div className="flex items-center gap-1.5"><div className="w-3 h-3 rounded bg-indigo-100" /><span className="text-xs text-gray-400">Total</span></div>
                              <div className="flex items-center gap-1.5"><div className="w-3 h-3 rounded bg-indigo-500" /><span className="text-xs text-gray-400">Completed</span></div>
                            </div>
                          </div>
                        )}

                        {/* ── Tonnage sparkline ── */}
                        {tab !== "today" && (
                          <div className="border border-gray-100 rounded-xl p-4 bg-white">
                            <h3 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
                              <TrendingUp className="h-4 w-4 text-indigo-500" />
                              Tonnage Trend ({tab === "weekly" ? "This Week" : "This Month"})
                            </h3>
                            <TonnageSparkline data={tonnageData} />
                          </div>
                        )}

                        {/* ── Period summary ── */}
                        {tab !== "today" && (
                          <div className="border border-gray-100 rounded-xl p-4 bg-gradient-to-br from-indigo-50 to-purple-50">
                            <h3 className="text-sm font-semibold text-gray-700 mb-3">
                              {tab === "weekly" ? "Weekly" : "Monthly"} Summary
                            </h3>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                              <div><p className="text-xs text-gray-500">Total {entityLabel}</p><p className="text-lg font-bold text-gray-900">{data.total}</p></div>
                              <div><p className="text-xs text-gray-500">Completed</p><p className="text-lg font-bold text-emerald-700">{data.completed}</p></div>
                              <div><p className="text-xs text-gray-500">Total Tonnage</p><p className="text-lg font-bold text-indigo-700">{data.totalTonnage.toFixed(2)} T</p></div>
                              <div><p className="text-xs text-gray-500">Completion Rate</p><p className="text-lg font-bold text-purple-700">{data.completionRate}%</p></div>
                            </div>
                            <div className="mt-4 space-y-2">
                              <div>
                                <div className="flex justify-between text-xs text-gray-400 mb-1"><span>Completion Rate</span><span>{data.completionRate}%</span></div>
                                <div className="w-full bg-white rounded-full h-2.5">
                                  <div className="h-2.5 rounded-full bg-indigo-500 transition-all duration-700" style={{ width: `${data.completionRate}%` }} />
                                </div>
                              </div>
                              <div>
                                <div className="flex justify-between text-xs text-gray-400 mb-1">
                                  <span>Tonnage Dispatched</span>
                                  <span>{data.totalTonnage > 0 ? `${((data.completedTonnage / data.totalTonnage) * 100).toFixed(0)}%` : "0%"}</span>
                                </div>
                                <div className="w-full bg-white rounded-full h-2.5">
                                  <div className="h-2.5 rounded-full bg-teal-500 transition-all duration-700"
                                    style={{ width: data.totalTonnage > 0 ? `${Math.min(100, (data.completedTonnage / data.totalTonnage) * 100)}%` : "0%" }} />
                                </div>
                              </div>
                            </div>
                          </div>
                        )}

                      </div>
                    )}
                  </TabsContent>
                ))}
              </Tabs>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

export default function PerformancePage() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center min-h-screen">
        <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    }>
      <PerformancePageContent />
    </Suspense>
  )
}

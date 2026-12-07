"use client"

import { useState, useEffect, Suspense } from "react"
import { ArrowLeft, TrendingUp, Package, Truck, CheckCircle2, Activity, BarChart2, FileText, Zap } from "lucide-react"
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

// ─── Chart components ────────────────────────────────────────────────────────

function BarChart({ data, maxVal }: { data: { label: string; completed: number; total: number }[]; maxVal: number }) {
  if (!data.length) return <p className="text-sm text-gray-400 text-center py-8">No data for this period</p>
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
    return <p className="text-sm text-gray-400 text-center py-8">No tonnage data for this period</p>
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

// ─── Metric Card (clean minimal design) ──────────────────────────────────────
function MetricCard({
  icon: Icon, label, value, sub, accent,
}: {
  icon: React.ElementType
  label: string
  value: string | number
  sub?: string
  accent: "indigo" | "emerald" | "teal" | "rose"
}) {
  const accents = {
    indigo: { icon: "text-indigo-500", ring: "ring-indigo-100", dot: "bg-indigo-500" },
    emerald: { icon: "text-emerald-500", ring: "ring-emerald-100", dot: "bg-emerald-500" },
    teal:   { icon: "text-teal-500",   ring: "ring-teal-100",   dot: "bg-teal-500" },
    rose:   { icon: "text-rose-500",   ring: "ring-rose-100",   dot: "bg-rose-500" },
  }
  const a = accents[accent]
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-4 flex items-center gap-4 shadow-sm hover:shadow-md transition-shadow">
      <div className={`w-10 h-10 rounded-xl ring-2 ${a.ring} flex items-center justify-center flex-shrink-0 bg-gray-50`}>
        <Icon className={`h-5 w-5 ${a.icon}`} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-gray-400 uppercase tracking-wide truncate">{label}</p>
        <p className="text-2xl font-bold text-gray-900 leading-tight">{value}</p>
        {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
      </div>
      <div className={`w-1.5 h-8 rounded-full ${a.dot} opacity-30 flex-shrink-0`} />
    </div>
  )
}

// ─── Progress Bar ─────────────────────────────────────────────────────────────
function ProgressRow({ label, value, pct, color }: { label: string; value: string; pct: number; color: string }) {
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between items-center">
        <span className="text-sm font-medium text-gray-600">{label}</span>
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-gray-900">{value}</span>
          <span className="text-xs text-gray-400 w-10 text-right">{pct.toFixed(0)}%</span>
        </div>
      </div>
      <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
        <div
          className={`h-2 rounded-full transition-all duration-700 ${color}`}
          style={{ width: `${Math.min(100, pct)}%` }}
        />
      </div>
    </div>
  )
}

// ─── Data fetchers ────────────────────────────────────────────────────────────

async function fetchLoadingSupervisorPerformance(
  dbUserId: number,
  mode: "today" | "weekly" | "monthly"
): Promise<PerformanceData> {
  const { start, end } = getDateRange(mode)

  const [{ data: runsData, error: runsErr }, { data: tasks, error }] = await Promise.all([
    supabaseAnon
      .from("loading_task_product_runs")
      .select(`
        id,
        loading_task_id,
        operational_date,
        quantity_loaded,
        status,
        product:product_id (unit_weight),
        loading_tasks:loading_task_id ( status )
      `)
      .eq("supervisor_id", dbUserId)
      .eq("status", "closed")
      .gte("operational_date", start)
      .lte("operational_date", end),
    supabaseAnon
      .from("loading_tasks")
      .select(`
        id,
        status,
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
      .order("loading_date", { ascending: true }),
  ])

  if (error) throw error
  if (runsErr) throw runsErr

  const runTaskIds = new Set<number>()
  for (const r of ((runsData as any[]) || [])) {
    runTaskIds.add(Number(r.loading_task_id))
  }

  let total = 0, completed = 0, pending = 0, inProgress = 0
  let totalTonnage = 0, completedTonnage = 0
  const dailyMap: Record<string, DailyStats> = {}

  // 1. Attribute exact tonnage per supervisor from closed runs (multi-shift accurate)
  const taskSeenFromRuns = new Set<string>()
  for (const r of ((runsData as any[]) || [])) {
    const prod = Array.isArray(r.product) ? r.product[0] : r.product
    const ton = (Number(r.quantity_loaded) || 0) * ((Number(prod?.unit_weight) || 0) / 1000)
    const dateKey = String(r.operational_date || start)
    if (!dailyMap[dateKey]) {
      dailyMap[dateKey] = { date: dateKey, total: 0, completed: 0, pending: 0, inProgress: 0, totalTonnage: 0, completedTonnage: 0 }
    }
    completedTonnage += ton
    totalTonnage += ton
    dailyMap[dateKey].completedTonnage += ton
    dailyMap[dateKey].totalTonnage += ton

    const dedupKey = `${r.loading_task_id}:${dateKey}`
    if (!taskSeenFromRuns.has(dedupKey)) {
      taskSeenFromRuns.add(dedupKey)
      total++
      completed++
      dailyMap[dateKey].total++
      dailyMap[dateKey].completed++
    }
  }

  // 2. Include owned tasks not yet represented in closed runs (legacy tasks, planned, on_hold, or active)
  for (const task of ((tasks as any[]) || [])) {
    if (runTaskIds.has(Number(task.id))) continue
    total++
    const status: "completed" | "in-progress" | "pending" =
      task.status === "completed" || task.is_active === false
        ? "completed"
        : task.status === "in_progress" || task.is_active === true
          ? "in-progress"
          : "pending"

    if (status === "completed") completed++
    else if (status === "in-progress") inProgress++
    else pending++

    const doMaster = Array.isArray(task.do_master) ? task.do_master[0] : task.do_master
    const plannedTonnage = ((doMaster?.do_master_products as any[]) || []).reduce((sum: number, p: any) => {
      const product = Array.isArray(p.product) ? p.product[0] : p.product
      return sum + (p.quantity || 0) * ((product?.unit_weight || 0) / 1000)
    }, 0)
    totalTonnage += plannedTonnage

    let taskCompletedTonnage = 0
    if (status === "completed") {
      const subs: any[] = task.loading_task_submissions || []
      if (subs.length > 0) {
        taskCompletedTonnage = ((subs[0].loading_task_submission_products as any[]) || []).reduce((sum: number, p: any) => {
          const product = Array.isArray(p.product) ? p.product[0] : p.product
          return sum + (p.quantity || 0) * ((product?.unit_weight || 0) / 1000)
        }, 0)
      } else {
        taskCompletedTonnage = plannedTonnage
      }
      completedTonnage += taskCompletedTonnage
    }

    const dateKey: string = (task.loading_date as string | null) ||
      (task.created_at ? new Date(task.created_at as string).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : "unknown")
    if (!dailyMap[dateKey]) {
      dailyMap[dateKey] = { date: dateKey, total: 0, completed: 0, pending: 0, inProgress: 0, totalTonnage: 0, completedTonnage: 0 }
    }
    dailyMap[dateKey].total++
    dailyMap[dateKey].totalTonnage += plannedTonnage
    if (status === "completed") {
      dailyMap[dateKey].completed++
      dailyMap[dateKey].completedTonnage += taskCompletedTonnage
    } else if (status === "in-progress") {
      dailyMap[dateKey].inProgress++
    } else {
      dailyMap[dateKey].pending++
    }
  }

  return {
    total, completed, pending, inProgress,
    totalTonnage: Math.round(totalTonnage * 100) / 100,
    completedTonnage: Math.round(completedTonnage * 100) / 100,
    completionRate: total > 0 ? Math.round((completed / total) * 100) : 0,
    dailyBreakdown: Object.values(dailyMap).sort((a, b) => a.date.localeCompare(b.date)),
  }
}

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
    .gte("created_at", new Date(`${start}T00:00:00+05:30`).toISOString())
    .lte("created_at", new Date(`${end}T23:59:59.999+05:30`).toISOString())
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
    const dateKey: string = rawDate ? new Date(rawDate).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : "unknown"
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

  useEffect(() => {
    if (!user || !isLoadingSupervisor) return
    supabaseAnon.from("users").select("id").eq("auth_id", user.id).single()
      .then(({ data: u, error: e }) => {
        if (!e && u) setDbUserId((u as any).id as number)
      })
  }, [user, isLoadingSupervisor])

  useEffect(() => {
    if (!user) return
    if (isLoadingSupervisor && dbUserId === null) return

    setLoading(true)
    setError(null)

    const run = async () => {
      try {
        let result: PerformanceData
        if (isLoadingSupervisor && dbUserId !== null) {
          result = await fetchLoadingSupervisorPerformance(dbUserId, activeTab)
        } else {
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
  const tonnagePct = data && data.totalTonnage > 0
    ? Math.min(100, (data.completedTonnage / data.totalTonnage) * 100)
    : 0

  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar />
      <main className="flex-1 min-w-0 flex flex-col">

        {/* ── Page Header ─────────────────────────────────────────────────── */}
        <div className="sticky top-0 z-10 bg-white border-b border-gray-100 px-4 sm:px-6 py-4 flex items-center gap-3">
          <Link href="/dashboard" className="text-gray-400 hover:text-gray-700 md:hidden transition-colors">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-indigo-600 flex items-center justify-center flex-shrink-0">
              <TrendingUp className="h-4 w-4 text-white" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-semibold text-gray-900 leading-none">My Performance</h1>
              <p className="text-xs text-gray-400 mt-0.5 truncate">
                {user?.name} · {isLoadingSupervisor ? "Loading Supervisor" : "DO Supervisor"}
              </p>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-1.5 text-xs text-gray-400">
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Live
          </div>
        </div>

        {/* ── Body ────────────────────────────────────────────────────────── */}
        <div className="flex-1 w-full max-w-4xl mx-auto p-4 sm:p-6 space-y-4">
          <Tabs defaultValue="today" onValueChange={v => setActiveTab(v as typeof activeTab)}>

            {/* Tab switcher */}
            <TabsList className="grid w-full grid-cols-3 bg-gray-100 rounded-xl p-1 h-11">
              {["today", "weekly", "monthly"].map(t => (
                <TabsTrigger
                  key={t} value={t}
                  className="rounded-lg text-sm font-medium data-[state=active]:bg-white data-[state=active]:text-indigo-600 data-[state=active]:shadow-sm capitalize transition-all"
                >
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </TabsTrigger>
              ))}
            </TabsList>

            {["today", "weekly", "monthly"].map(tab => (
              <TabsContent key={tab} value={tab} className="mt-4 space-y-4">

                {/* Loading state */}
                {loading && (
                  <div className="flex flex-col items-center justify-center py-24 gap-4">
                    <div className="w-10 h-10 border-[3px] border-indigo-500 border-t-transparent rounded-full animate-spin" />
                    <p className="text-sm text-gray-400">Loading performance data…</p>
                  </div>
                )}

                {/* Error state */}
                {!loading && error && (
                  <div className="flex flex-col items-center justify-center py-24 gap-3">
                    <div className="w-10 h-10 rounded-full bg-red-50 flex items-center justify-center">
                      <Zap className="h-5 w-5 text-red-400" />
                    </div>
                    <p className="text-sm text-red-500">{error}</p>
                  </div>
                )}

                {/* Content */}
                {!loading && !error && data && (
                  <>
                    {/* ── Metric cards ── */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <MetricCard
                        icon={FileText}
                        label={`Total ${entityLabel}`}
                        value={data.total}
                        accent="indigo"
                      />
                      <MetricCard
                        icon={CheckCircle2}
                        label="Completed"
                        value={data.completed}
                        sub={`${data.completionRate}% completion rate`}
                        accent="emerald"
                      />
                      {/* Dispatched tonnage shown for all roles; "of X planned" sub only for DO Supervisor */}
                      <MetricCard
                        icon={Truck}
                        label="Dispatched Tonnage"
                        value={`${data.completedTonnage.toFixed(2)} T`}
                        sub={!isLoadingSupervisor ? `of ${data.totalTonnage.toFixed(2)} T planned` : undefined}
                        accent="teal"
                      />
                      <MetricCard
                        icon={BarChart2}
                        label="Completion Rate"
                        value={`${data.completionRate}%`}
                        sub={`${data.completed} / ${data.total} ${entityLabel}`}
                        accent="rose"
                      />
                    </div>

                    {/* ── Progress overview card ── */}
                    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 space-y-4">
                      <div className="flex items-center gap-2">
                        <Activity className="h-4 w-4 text-indigo-500" />
                        <h2 className="text-sm font-semibold text-gray-800">Progress Overview</h2>
                      </div>
                      <ProgressRow
                        label="Task Completion"
                        value={`${data.completed} / ${data.total}`}
                        pct={data.completionRate}
                        color="bg-gradient-to-r from-emerald-500 to-green-400"
                      />
                      {/* Tonnage progress bar only when planned tonnage exists (DO Supervisor) */}
                      {!isLoadingSupervisor && (
                        <ProgressRow
                          label="Tonnage Dispatched"
                          value={`${data.completedTonnage.toFixed(2)} T`}
                          pct={tonnagePct}
                          color="bg-gradient-to-r from-indigo-500 to-teal-400"
                        />
                      )}
                    </div>

                    {/* ── Today extra summary (big numbers) ── */}
                    {tab === "today" && (
                      <div className="bg-gradient-to-br from-indigo-600 to-indigo-700 rounded-2xl p-5 text-white shadow-md">
                        <p className="text-xs font-semibold uppercase tracking-widest text-indigo-200 mb-4">Today at a glance</p>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <p className="text-4xl font-bold">{data.total}</p>
                            <p className="text-sm text-indigo-200 mt-1">{entityLabel}</p>
                          </div>
                          <div>
                            <p className="text-4xl font-bold text-emerald-300">{data.completed}</p>
                            <p className="text-sm text-indigo-200 mt-1">Completed</p>
                          </div>
                          <div>
                            <p className="text-4xl font-bold text-teal-300">{data.completedTonnage.toFixed(1)}T</p>
                            <p className="text-sm text-indigo-200 mt-1">Dispatched</p>
                          </div>
                          <div>
                            <p className="text-4xl font-bold text-amber-300">{data.completionRate}%</p>
                            <p className="text-sm text-indigo-200 mt-1">Rate</p>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* ── Weekly/Monthly bar chart ── */}
                    {tab !== "today" && (
                      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
                        <div className="flex items-center justify-between mb-4">
                          <div className="flex items-center gap-2">
                            <BarChart2 className="h-4 w-4 text-indigo-500" />
                            <h2 className="text-sm font-semibold text-gray-800">
                              Daily Activity · {tab === "weekly" ? "This Week" : "This Month"}
                            </h2>
                          </div>
                          <div className="flex gap-3">
                            <div className="flex items-center gap-1.5">
                              <div className="w-2.5 h-2.5 rounded bg-indigo-100" />
                              <span className="text-xs text-gray-400">Total</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <div className="w-2.5 h-2.5 rounded bg-indigo-500" />
                              <span className="text-xs text-gray-400">Completed</span>
                            </div>
                          </div>
                        </div>
                        <BarChart data={barData} maxVal={maxBarVal} />
                      </div>
                    )}

                    {/* ── Tonnage sparkline: all roles ── */}
                    {tab !== "today" && (
                      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
                        <div className="flex items-center gap-2 mb-4">
                          <TrendingUp className="h-4 w-4 text-indigo-500" />
                          <h2 className="text-sm font-semibold text-gray-800">
                            Tonnage Trend · {tab === "weekly" ? "This Week" : "This Month"}
                          </h2>
                        </div>
                        <TonnageSparkline data={tonnageData} />
                      </div>
                    )}

                    {/* ── Period summary (weekly/monthly) ── */}
                    {tab !== "today" && (
                      <div className="bg-gradient-to-br from-indigo-50 to-purple-50 rounded-2xl border border-indigo-100 p-5">
                        <p className="text-xs font-semibold uppercase tracking-widest text-indigo-400 mb-4">
                          {tab === "weekly" ? "Weekly" : "Monthly"} Summary
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                          <div className="text-center">
                            <p className="text-2xl font-bold text-gray-900">{data.total}</p>
                            <p className="text-xs text-gray-500 mt-1">Total {entityLabel}</p>
                          </div>
                          <div className="text-center">
                            <p className="text-2xl font-bold text-emerald-600">{data.completed}</p>
                            <p className="text-xs text-gray-500 mt-1">Completed</p>
                          </div>
                          <div className="text-center">
                            <p className="text-2xl font-bold text-teal-600">{data.completedTonnage.toFixed(1)}T</p>
                            <p className="text-xs text-gray-500 mt-1">Dispatched</p>
                          </div>
                          <div className="text-center">
                            <p className="text-2xl font-bold text-purple-600">{data.completionRate}%</p>
                            <p className="text-xs text-gray-500 mt-1">Completion Rate</p>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </TabsContent>
            ))}
          </Tabs>
        </div>
      </main>
    </div>
  )
}

export default function PerformancePage() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center min-h-screen">
        <div className="w-8 h-8 border-[3px] border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    }>
      <PerformancePageContent />
    </Suspense>
  )
}

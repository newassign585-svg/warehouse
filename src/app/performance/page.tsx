"use client"

import { useState, useEffect, Suspense } from "react"
import { ArrowLeft, TrendingUp, Package, Truck, CheckCircle2, Clock, Activity, BarChart2, FileText } from "lucide-react"
import Link from "next/link"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import Sidebar from "@/components/sidebar"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"

// ─── Types ───────────────────────────────────────────────────────────────────
interface DailyStats {
  date: string
  totalDOs: number
  completedDOs: number
  pendingDOs: number
  inProgressDOs: number
  totalTonnage: number
  completedTonnage: number
}

interface PerformanceData {
  totalDOs: number
  completedDOs: number
  pendingDOs: number
  inProgressDOs: number
  totalTonnage: number
  completedTonnage: number
  completionRate: number
  dailyBreakdown: DailyStats[]
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function getDateRange(mode: "today" | "weekly" | "monthly") {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

  if (mode === "today") {
    const s = fmt(now)
    return { start: s, end: s }
  }
  if (mode === "weekly") {
    const day = now.getDay() // 0=Sun
    const diffToMon = (day + 6) % 7
    const mon = new Date(now)
    mon.setDate(now.getDate() - diffToMon)
    return { start: fmt(mon), end: fmt(now) }
  }
  // monthly
  const start = new Date(now.getFullYear(), now.getMonth(), 1)
  return { start: fmt(start), end: fmt(now) }
}

// Donut ring chart
function DonutChart({ value, max, label, color }: { value: number; max: number; label: string; color: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0
  const r = 40
  const circ = 2 * Math.PI * r
  const offset = circ - (pct / 100) * circ

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative w-32 h-32">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r={r} fill="none" stroke="#e5e7eb" strokeWidth="10" />
          <circle
            cx="50" cy="50" r={r} fill="none"
            stroke={color} strokeWidth="10"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            strokeLinecap="round"
            style={{ transition: "stroke-dashoffset 0.6s ease" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-bold text-gray-900">{value}</span>
          <span className="text-xs text-gray-500">{label}</span>
        </div>
      </div>
      <p className="text-xs text-gray-500">{pct.toFixed(0)}% of {max}</p>
    </div>
  )
}

// Bar chart for daily breakdown
function BarChart({ data, maxVal }: { data: { label: string; completed: number; total: number }[]; maxVal: number }) {
  if (!data.length) return <p className="text-sm text-gray-400 text-center py-8">No data available</p>
  const safeMax = maxVal || 1

  return (
    <div className="flex items-end gap-2 h-40 w-full">
      {data.map((d, i) => {
        const totalPct = (d.total / safeMax) * 100
        const completedPct = (d.completed / safeMax) * 100
        return (
          <div key={i} className="flex-1 flex flex-col items-center gap-1 group relative">
            <div className="w-full flex flex-col justify-end" style={{ height: "120px" }}>
              {/* Background bar = total */}
              <div
                className="w-full rounded-t-md bg-indigo-100 relative overflow-hidden"
                style={{ height: `${totalPct}%`, minHeight: d.total > 0 ? 4 : 0 }}
              >
                {/* Overlay = completed */}
                <div
                  className="absolute bottom-0 w-full rounded-t-md bg-indigo-500 transition-all duration-500"
                  style={{ height: `${d.total > 0 ? (d.completed / d.total) * 100 : 0}%` }}
                />
              </div>
            </div>
            {/* Tooltip */}
            <div className="hidden group-hover:flex absolute -top-14 left-1/2 -translate-x-1/2 bg-gray-900 text-white text-xs rounded-md px-2 py-1 flex-col items-center whitespace-nowrap z-10 shadow-lg">
              <span>Total: {d.total}</span>
              <span>Done: {d.completed}</span>
            </div>
            <span className="text-xs text-gray-500 truncate w-full text-center">{d.label}</span>
          </div>
        )
      })}
    </div>
  )
}

// Tonnage line sparkline
function TonnageSparkline({ data }: { data: { label: string; tonnage: number }[] }) {
  if (!data.length) return <p className="text-sm text-gray-400 text-center py-8">No data available</p>
  const maxT = Math.max(...data.map(d => d.tonnage), 0.1)
  const W = 300, H = 80, pad = 10
  const xs = data.map((_, i) =>
    data.length === 1 ? W / 2 : pad + (i / (data.length - 1)) * (W - 2 * pad)
  )
  const ys = data.map(d => H - pad - ((d.tonnage / maxT) * (H - 2 * pad)))
  const points = xs.map((x, i) => `${x},${ys[i]}`).join(" ")
  const fill = `${points} ${W - pad},${H - pad} ${pad},${H - pad}`

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" preserveAspectRatio="none">
        <polygon points={fill} fill="#6366f120" />
        <polyline points={points} fill="none" stroke="#6366f1" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        {xs.map((x, i) => (
          <circle key={i} cx={x} cy={ys[i]} r="3" fill="#6366f1" />
        ))}
      </svg>
      <div className="flex justify-between mt-1">
        {data.map((d, i) => (
          <div key={i} className="flex flex-col items-center" style={{ width: `${100 / data.length}%` }}>
            <span className="text-xs font-medium text-indigo-600">{d.tonnage.toFixed(1)}T</span>
            <span className="text-xs text-gray-400 truncate w-full text-center">{d.label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

// Stat card
function StatCard({
  icon: Icon, label, value, sub, color, bg
}: {
  icon: React.ElementType; label: string; value: string | number; sub?: string
  color: string; bg: string
}) {
  return (
    <div className={`rounded-xl p-4 ${bg} flex items-start gap-3`}>
      <div className={`p-2 rounded-lg ${color} bg-white/60 flex-shrink-0`}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-gray-600 font-medium truncate">{label}</p>
        <p className="text-xl font-bold text-gray-900">{value}</p>
        {sub && <p className="text-xs text-gray-500 mt-0.5">{sub}</p>}
      </div>
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────
function PerformancePageContent() {
  const [activeTab, setActiveTab] = useState<"today" | "weekly" | "monthly">("today")
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState<PerformanceData | null>(null)
  const supabase = createClientComponentClient()

  const fetchPerformance = async (mode: "today" | "weekly" | "monthly") => {
    setLoading(true)
    try {
      const { start, end } = getDateRange(mode)

      // Fetch all DOs in date range with their loading tasks and products
      const { data: dos, error } = await supabase
        .from("do_master")
        .select(`
          id,
          do_date,
          created_at,
          loading_tasks (
            id,
            is_active,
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
        .or(`do_date.gte."${start}T00:00:00",created_at.gte."${start}T00:00:00"`)
        .lte("created_at", `${end}T23:59:59.999`)
        .order("created_at", { ascending: true })

      if (error) throw error

      // Process
      let totalDOs = 0, completedDOs = 0, pendingDOs = 0, inProgressDOs = 0
      let totalTonnage = 0, completedTonnage = 0

      const dailyMap: Record<string, DailyStats> = {}

      for (const doItem of (dos || [])) {
        totalDOs++

        // Determine status
        const tasks = doItem.loading_tasks || []
        let status: "pending" | "in-progress" | "completed" = "pending"
        if (tasks.length > 0) {
          const last = tasks[tasks.length - 1]
          status = last.is_active ? "in-progress" : "completed"
        }

        if (status === "completed") completedDOs++
        else if (status === "in-progress") inProgressDOs++
        else pendingDOs++

        // Total planned tonnage from do_master_products
        const plannedTonnage = (doItem.do_master_products || []).reduce((sum: number, p: any) => {
          return sum + (p.quantity || 0) * ((p.product?.unit_weight || 0) / 1000)
        }, 0)
        totalTonnage += plannedTonnage

        // Completed tonnage from submissions
        if (status === "completed" && tasks.length > 0) {
          const last = tasks[tasks.length - 1]
          const submissions = last.loading_task_submissions || []
          if (submissions.length > 0) {
            const subTonnage = (submissions[0].loading_task_submission_products || []).reduce((sum: number, p: any) => {
              return sum + (p.quantity || 0) * ((p.product?.unit_weight || 0) / 1000)
            }, 0)
            completedTonnage += subTonnage
          } else {
            completedTonnage += plannedTonnage
          }
        }

        // Group by date for daily breakdown
        const rawDate = doItem.do_date || doItem.created_at
        const dateKey = rawDate ? new Date(rawDate).toISOString().split("T")[0] : "unknown"
        if (!dailyMap[dateKey]) {
          dailyMap[dateKey] = {
            date: dateKey,
            totalDOs: 0, completedDOs: 0, pendingDOs: 0, inProgressDOs: 0,
            totalTonnage: 0, completedTonnage: 0,
          }
        }
        dailyMap[dateKey].totalDOs++
        if (status === "completed") {
          dailyMap[dateKey].completedDOs++
          dailyMap[dateKey].completedTonnage += completedTonnage
        } else if (status === "in-progress") {
          dailyMap[dateKey].inProgressDOs++
        } else {
          dailyMap[dateKey].pendingDOs++
        }
        dailyMap[dateKey].totalTonnage += plannedTonnage
      }

      const dailyBreakdown = Object.values(dailyMap).sort((a, b) => a.date.localeCompare(b.date))
      const completionRate = totalDOs > 0 ? Math.round((completedDOs / totalDOs) * 100) : 0

      setData({
        totalDOs, completedDOs, pendingDOs, inProgressDOs,
        totalTonnage: Math.round(totalTonnage * 100) / 100,
        completedTonnage: Math.round(completedTonnage * 100) / 100,
        completionRate,
        dailyBreakdown,
      })
    } catch (err) {
      console.error("Performance fetch error:", err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchPerformance(activeTab)
  }, [activeTab])

  const handleTabChange = (val: string) => {
    setActiveTab(val as "today" | "weekly" | "monthly")
  }

  // Label helpers for chart axes
  const barData = (data?.dailyBreakdown || []).map(d => {
    const label = new Date(d.date + "T00:00:00").toLocaleDateString("en-IN", {
      day: "2-digit", month: "short"
    })
    return { label, completed: d.completedDOs, total: d.totalDOs }
  })

  const tonnageData = (data?.dailyBreakdown || []).map(d => ({
    label: new Date(d.date + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
    tonnage: d.totalTonnage,
  }))

  const maxBarVal = Math.max(...barData.map(d => d.total), 1)

  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar />
      <main className="flex-1 min-w-0">
        <div className="w-full max-w-5xl mx-auto p-4">
          <div className="bg-white border border-gray-200 rounded-xl shadow-sm">

            {/* Header */}
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <div className="flex items-center gap-3">
                <Link href="/dashboard" className="text-gray-400 hover:text-gray-600 md:hidden">
                  <ArrowLeft className="h-5 w-5" />
                </Link>
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-indigo-500" />
                  <h1 className="text-xl font-semibold text-gray-900">My Performance</h1>
                </div>
              </div>
              <span className="text-xs text-gray-400">Live from database</span>
            </div>

            <div className="p-4 sm:p-6">
              <Tabs defaultValue="today" onValueChange={handleTabChange}>
                <TabsList className="grid w-full grid-cols-3 mb-6 rounded-lg">
                  {["today", "weekly", "monthly"].map(t => (
                    <TabsTrigger
                      key={t}
                      value={t}
                      className="data-[state=active]:bg-indigo-600 data-[state=active]:text-white capitalize rounded-md"
                    >
                      {t.charAt(0).toUpperCase() + t.slice(1)}
                    </TabsTrigger>
                  ))}
                </TabsList>

                {["today", "weekly", "monthly"].map(tab => (
                  <TabsContent key={tab} value={tab} className="mt-0">
                    {loading ? (
                      <div className="flex items-center justify-center py-20">
                        <div className="flex flex-col items-center gap-3">
                          <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
                          <p className="text-sm text-gray-500">Loading performance data…</p>
                        </div>
                      </div>
                    ) : !data ? (
                      <div className="flex items-center justify-center py-20">
                        <p className="text-sm text-gray-400">Could not load data. Please refresh.</p>
                      </div>
                    ) : (
                      <div className="space-y-6">

                        {/* ── Stat Cards ── */}
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                          <StatCard icon={FileText} label="Total DOs" value={data.totalDOs} color="text-indigo-600" bg="bg-indigo-50" />
                          <StatCard icon={CheckCircle2} label="Completed" value={data.completedDOs}
                            sub={`${data.completionRate}% rate`} color="text-emerald-600" bg="bg-emerald-50" />
                          <StatCard icon={Activity} label="In Progress" value={data.inProgressDOs} color="text-blue-600" bg="bg-blue-50" />
                          <StatCard icon={Clock} label="Pending" value={data.pendingDOs} color="text-amber-600" bg="bg-amber-50" />
                          <StatCard icon={Package} label="Total Tonnage" value={`${data.totalTonnage.toFixed(2)} T`}
                            sub="Planned" color="text-purple-600" bg="bg-purple-50" />
                          <StatCard icon={Truck} label="Completed Tonnage" value={`${data.completedTonnage.toFixed(2)} T`}
                            sub="Dispatched" color="text-teal-600" bg="bg-teal-50" />
                          <StatCard icon={BarChart2} label="Delivery Rate"
                            value={`${data.completionRate}%`}
                            sub={`${data.completedDOs}/${data.totalDOs} DOs`}
                            color="text-rose-600" bg="bg-rose-50" />
                          <StatCard icon={TrendingUp} label="Remaining Tonnage"
                            value={`${Math.max(0, data.totalTonnage - data.completedTonnage).toFixed(2)} T`}
                            color="text-gray-600" bg="bg-gray-100" />
                        </div>

                        {/* ── Donut charts row ── */}
                        <div className="border border-gray-100 rounded-xl p-4 bg-gray-50">
                          <h3 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
                            <BarChart2 className="h-4 w-4 text-indigo-500" />
                            DO Completion Overview
                          </h3>
                          <div className="flex flex-wrap justify-around gap-4">
                            <DonutChart value={data.completedDOs} max={data.totalDOs} label="Done" color="#10b981" />
                            <DonutChart value={data.inProgressDOs} max={data.totalDOs} label="Active" color="#3b82f6" />
                            <DonutChart value={data.pendingDOs} max={data.totalDOs} label="Pending" color="#f59e0b" />
                          </div>
                          {/* Legend */}
                          <div className="flex justify-center gap-5 mt-3">
                            {[
                              { label: "Completed", color: "bg-emerald-500" },
                              { label: "In Progress", color: "bg-blue-500" },
                              { label: "Pending", color: "bg-amber-500" },
                            ].map(l => (
                              <div key={l.label} className="flex items-center gap-1.5">
                                <div className={`w-2.5 h-2.5 rounded-full ${l.color}`} />
                                <span className="text-xs text-gray-600">{l.label}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* ── Daily DO Bar Chart ── */}
                        {tab !== "today" && (
                          <div className="border border-gray-100 rounded-xl p-4 bg-white">
                            <h3 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
                              <BarChart2 className="h-4 w-4 text-indigo-500" />
                              Daily DO Activity ({tab === "weekly" ? "This Week" : "This Month"})
                            </h3>
                            {barData.length === 0 ? (
                              <p className="text-sm text-gray-400 text-center py-8">No data for this period</p>
                            ) : (
                              <>
                                <BarChart data={barData} maxVal={maxBarVal} />
                                <div className="flex gap-4 mt-3">
                                  <div className="flex items-center gap-1.5">
                                    <div className="w-3 h-3 rounded bg-indigo-100" />
                                    <span className="text-xs text-gray-500">Total DOs</span>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <div className="w-3 h-3 rounded bg-indigo-500" />
                                    <span className="text-xs text-gray-500">Completed</span>
                                  </div>
                                </div>
                              </>
                            )}
                          </div>
                        )}

                        {/* ── Tonnage Sparkline ── */}
                        {tab !== "today" && (
                          <div className="border border-gray-100 rounded-xl p-4 bg-white">
                            <h3 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
                              <TrendingUp className="h-4 w-4 text-indigo-500" />
                              Tonnage Trend ({tab === "weekly" ? "This Week" : "This Month"})
                            </h3>
                            <TonnageSparkline data={tonnageData} />
                          </div>
                        )}

                        {/* ── Today specific: summary card ── */}
                        {tab === "today" && (
                          <div className="border border-gray-100 rounded-xl p-4 bg-white">
                            <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
                              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                              Today's Summary
                            </h3>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                              <div className="text-center">
                                <p className="text-2xl font-bold text-indigo-600">{data.totalDOs}</p>
                                <p className="text-xs text-gray-500 mt-1">DOs Created</p>
                              </div>
                              <div className="text-center">
                                <p className="text-2xl font-bold text-emerald-600">{data.completedDOs}</p>
                                <p className="text-xs text-gray-500 mt-1">Completed</p>
                              </div>
                              <div className="text-center">
                                <p className="text-2xl font-bold text-purple-600">{data.totalTonnage.toFixed(2)}T</p>
                                <p className="text-xs text-gray-500 mt-1">Planned</p>
                              </div>
                              <div className="text-center">
                                <p className="text-2xl font-bold text-teal-600">{data.completedTonnage.toFixed(2)}T</p>
                                <p className="text-xs text-gray-500 mt-1">Dispatched</p>
                              </div>
                            </div>

                            {/* Tonnage progress bar */}
                            <div className="mt-4">
                              <div className="flex justify-between text-xs text-gray-500 mb-1">
                                <span>Tonnage Progress</span>
                                <span>
                                  {data.totalTonnage > 0
                                    ? `${((data.completedTonnage / data.totalTonnage) * 100).toFixed(0)}%`
                                    : "0%"}
                                </span>
                              </div>
                              <div className="w-full bg-gray-100 rounded-full h-3">
                                <div
                                  className="h-3 rounded-full bg-gradient-to-r from-indigo-500 to-teal-400 transition-all duration-700"
                                  style={{
                                    width: data.totalTonnage > 0
                                      ? `${Math.min(100, (data.completedTonnage / data.totalTonnage) * 100)}%`
                                      : "0%"
                                  }}
                                />
                              </div>
                            </div>

                            {/* DO progress bar */}
                            <div className="mt-3">
                              <div className="flex justify-between text-xs text-gray-500 mb-1">
                                <span>DO Completion</span>
                                <span>{data.completionRate}%</span>
                              </div>
                              <div className="w-full bg-gray-100 rounded-full h-3">
                                <div
                                  className="h-3 rounded-full bg-gradient-to-r from-emerald-500 to-green-400 transition-all duration-700"
                                  style={{ width: `${data.completionRate}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        )}

                        {/* ── Period Summary ── */}
                        {tab !== "today" && (
                          <div className="border border-gray-100 rounded-xl p-4 bg-gradient-to-br from-indigo-50 to-purple-50">
                            <h3 className="text-sm font-semibold text-gray-700 mb-3">
                              {tab === "weekly" ? "Weekly" : "Monthly"} Summary
                            </h3>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                              <div>
                                <p className="text-xs text-gray-500">Total DOs</p>
                                <p className="text-lg font-bold text-gray-900">{data.totalDOs}</p>
                              </div>
                              <div>
                                <p className="text-xs text-gray-500">Completed</p>
                                <p className="text-lg font-bold text-emerald-700">{data.completedDOs}</p>
                              </div>
                              <div>
                                <p className="text-xs text-gray-500">Total Tonnage</p>
                                <p className="text-lg font-bold text-indigo-700">{data.totalTonnage.toFixed(2)} T</p>
                              </div>
                              <div>
                                <p className="text-xs text-gray-500">Completion Rate</p>
                                <p className="text-lg font-bold text-purple-700">{data.completionRate}%</p>
                              </div>
                            </div>
                            {/* Progress bars */}
                            <div className="mt-4 space-y-2">
                              <div>
                                <div className="flex justify-between text-xs text-gray-500 mb-1">
                                  <span>DO Completion Rate</span><span>{data.completionRate}%</span>
                                </div>
                                <div className="w-full bg-white rounded-full h-2.5">
                                  <div className="h-2.5 rounded-full bg-indigo-500 transition-all duration-700"
                                    style={{ width: `${data.completionRate}%` }} />
                                </div>
                              </div>
                              <div>
                                <div className="flex justify-between text-xs text-gray-500 mb-1">
                                  <span>Tonnage Dispatched</span>
                                  <span>
                                    {data.totalTonnage > 0
                                      ? `${((data.completedTonnage / data.totalTonnage) * 100).toFixed(0)}%`
                                      : "0%"}
                                  </span>
                                </div>
                                <div className="w-full bg-white rounded-full h-2.5">
                                  <div className="h-2.5 rounded-full bg-teal-500 transition-all duration-700"
                                    style={{
                                      width: data.totalTonnage > 0
                                        ? `${Math.min(100, (data.completedTonnage / data.totalTonnage) * 100)}%`
                                        : "0%"
                                    }} />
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
    <Suspense fallback={<div className="flex items-center justify-center min-h-screen"><div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" /></div>}>
      <PerformancePageContent />
    </Suspense>
  )
}

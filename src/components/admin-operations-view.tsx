"use client"

import { useEffect, useState, useMemo } from "react"
import Link from "next/link"
import { Badge } from "@/components/ui/badge"
import {
  Truck, Loader2, Package, CheckCircle, Clock, Users,
  ArrowUpFromLine, ArrowDownToLine, Search, X, ChevronRight, HardHat,
  Pencil, Trash2, PauseCircle, AlertTriangle,
} from "lucide-react"
import { fetchAllOperations, type AdminOperation } from "@/utils/loading-data-fetcher"

interface AdminOperationsViewProps {
  dateFilter?: string
}

type TaskTypeFilter = "all" | "loading" | "unloading"
type StatusFilter = "all" | "not-picked" | "in-progress" | "on-hold" | "completed"

export default function AdminOperationsView({ dateFilter }: AdminOperationsViewProps) {
  const [ops, setOps] = useState<AdminOperation[]>([])
  const [loading, setLoading] = useState(true)
  const [deleteTarget, setDeleteTarget] = useState<AdminOperation | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  // ── Filters ────────────────────────────────────────────────────────────────
  const [typeFilter, setTypeFilter] = useState<TaskTypeFilter>("all")
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")
  const [search, setSearch] = useState("")

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      const data = await fetchAllOperations(dateFilter)
      setOps(data)
      setLoading(false)
    }
    load()
  }, [dateFilter])

  // ── Derived counts ──────────────────────────────────────────────────────────
  const counts = useMemo(() => ({
    all: ops.length,
    loading: ops.filter(o => o.task_type === "loading").length,
    unloading: ops.filter(o => o.task_type === "unloading").length,
    completed: ops.filter(o => o.status === "completed").length,
    inProgress: ops.filter(o => o.status === "in-progress").length,
    onHold: ops.filter(o => o.status === "on-hold").length,
    notPicked: ops.filter(o => o.status === "not-picked").length,
  }), [ops])

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    setDeleteError(null)
    try {
      const res = await fetch(`/api/tickets/${deleteTarget.loading_task_id}`, { method: "DELETE" })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setDeleteError(data.error || "Failed to delete operation")
        return
      }
      setOps(prev => prev.filter(o => o.loading_task_id !== deleteTarget.loading_task_id))
      setDeleteTarget(null)
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Network error while deleting")
    } finally {
      setDeleting(false)
    }
  }

  // ── Filtered data ──────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    let list = ops
    if (typeFilter !== "all") list = list.filter(o => o.task_type === typeFilter)
    if (statusFilter !== "all") list = list.filter(o => o.status === statusFilter)
    if (search.trim()) {
      const q = search.toLowerCase().trim()
      list = list.filter(o =>
        o.vehicle_no.toLowerCase().includes(q) ||
        o.supervisor_name.toLowerCase().includes(q) ||
        (o.bay_no?.toLowerCase().includes(q) ?? false)
      )
    }
    return list
  }, [ops, typeFilter, statusFilter, search])

  // ── Helpers ────────────────────────────────────────────────────────────────
  const statusBadge = (status: AdminOperation["status"]) => {
    if (status === "completed") return (
      <Badge className="bg-green-100 text-green-700 border-0 text-xs gap-1">
        <CheckCircle className="h-3 w-3" /> Done
      </Badge>
    )
    if (status === "in-progress") return (
      <Badge className="bg-orange-100 text-orange-700 border-0 text-xs gap-1">
        <Clock className="h-3 w-3" /> Active
      </Badge>
    )
    if (status === "on-hold") return (
      <Badge className="bg-rose-100 text-rose-700 border-0 text-xs gap-1">
        <PauseCircle className="h-3 w-3" /> On Hold
      </Badge>
    )
    return (
      <Badge className="bg-blue-100 text-blue-700 border-0 text-xs gap-1">
        <Package className="h-3 w-3" /> Pending
      </Badge>
    )
  }

  const typeBadge = (type: AdminOperation["task_type"]) =>
    type === "unloading" ? (
      <Badge className="bg-orange-50 text-orange-600 border border-orange-200 text-[10px] gap-1 px-1.5">
        <ArrowDownToLine className="h-2.5 w-2.5" /> Unloading
      </Badge>
    ) : (
      <Badge className="bg-purple-50 text-purple-600 border border-purple-200 text-[10px] gap-1 px-1.5">
        <ArrowUpFromLine className="h-2.5 w-2.5" /> Loading
      </Badge>
    )

  const fmtTime = (iso: string | null) => {
    if (!iso) return "—"
    // planned_start/end_time is stored as IST naive (timestamp without tz)
    // so append +05:30 if no tz info present
    const parsed = (iso.includes('+') || iso.endsWith('Z')) ? iso : iso + '+05:30'
    return new Date(parsed).toLocaleTimeString("en-IN", {
      hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata"
    })
  }

  if (loading) return (
    <div className="flex items-center justify-center py-16">
      <Loader2 className="h-6 w-6 animate-spin text-gray-400 mr-2" />
      <span className="text-gray-500 text-sm">Loading operations...</span>
    </div>
  )

  return (
    <div className="space-y-4">
      {/* ── Search bar ──────────────────────────────────────────────────────── */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search vehicle no, supervisor, bay..."
          className="w-full pl-9 pr-8 py-2.5 rounded-xl border border-gray-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 shadow-sm"
        />
        {search && (
          <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* ── Filter row: Type ────────────────────────────────────────────────── */}
      <div className="flex flex-wrap gap-2 items-center">
        <span className="text-xs text-gray-500 font-medium mr-1">Type:</span>
        {(["all", "loading", "unloading"] as TaskTypeFilter[]).map(t => (
          <button
            key={t}
            onClick={() => setTypeFilter(t)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all border ${
              typeFilter === t
                ? t === "loading"
                  ? "bg-purple-600 text-white border-purple-600 shadow-sm"
                  : t === "unloading"
                    ? "bg-orange-500 text-white border-orange-500 shadow-sm"
                    : "bg-gray-800 text-white border-gray-800 shadow-sm"
                : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
            }`}
          >
            {t === "loading" && <ArrowUpFromLine className="h-3 w-3" />}
            {t === "unloading" && <ArrowDownToLine className="h-3 w-3" />}
            {t === "all" ? `All (${counts.all})` : t === "loading" ? `Loading (${counts.loading})` : `Unloading (${counts.unloading})`}
          </button>
        ))}
      </div>

      {/* ── Filter row: Status ──────────────────────────────────────────────── */}
      <div className="flex flex-wrap gap-2 items-center">
        <span className="text-xs text-gray-500 font-medium mr-1">Status:</span>
        {(["all", "not-picked", "in-progress", "on-hold", "completed"] as StatusFilter[]).map(s => (
          <button
            key={s}
            onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all border ${
              statusFilter === s
                ? s === "completed"
                  ? "bg-green-600 text-white border-green-600"
                  : s === "in-progress"
                    ? "bg-orange-500 text-white border-orange-500"
                    : s === "on-hold"
                      ? "bg-rose-600 text-white border-rose-600"
                      : s === "not-picked"
                        ? "bg-blue-600 text-white border-blue-600"
                        : "bg-gray-800 text-white border-gray-800"
                : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
            }`}
          >
            {s === "all" ? `All (${counts.all})`
              : s === "not-picked" ? `Pending (${counts.notPicked})`
              : s === "in-progress" ? `Active (${counts.inProgress})`
              : s === "on-hold" ? `On Hold (${counts.onHold})`
              : `Done (${counts.completed})`}
          </button>
        ))}
      </div>

      {/* ── Results count ────────────────────────────────────────────────────── */}
      <div className="text-xs text-gray-400">
        Showing <span className="font-semibold text-gray-600">{filtered.length}</span> of {ops.length} operations
      </div>

      {/* ── Empty state ──────────────────────────────────────────────────────── */}
      {filtered.length === 0 && (
        <div className="text-center py-16">
          <div className="w-16 h-16 mx-auto mb-4 bg-gray-100 rounded-full flex items-center justify-center">
            <Package className="h-8 w-8 text-gray-400" />
          </div>
          <p className="text-gray-500 text-sm">No operations match your filters</p>
        </div>
      )}

      {/* ── Desktop Table ────────────────────────────────────────────────────── */}
      <div className="hidden md:block rounded-xl border border-gray-200 overflow-hidden shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="text-left px-4 py-3 font-medium text-gray-500 text-xs uppercase tracking-wide">Type</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500 text-xs uppercase tracking-wide">Vehicle No</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500 text-xs uppercase tracking-wide">Supervisor</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500 text-xs uppercase tracking-wide">Bay</th>
              <th className="text-center px-4 py-3 font-medium text-gray-500 text-xs uppercase tracking-wide">Status</th>
              <th className="text-right px-4 py-3 font-medium text-gray-500 text-xs uppercase tracking-wide">Weight (T)</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500 text-xs uppercase tracking-wide">Time</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500 text-xs uppercase tracking-wide">Team</th>
              <th className="text-left px-4 py-3 font-medium text-gray-500 text-xs uppercase tracking-wide">BOPT</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 bg-white">
            {filtered.map((op) => (
              <tr key={op.id} className="hover:bg-gray-50 transition-colors">
                <td className="px-4 py-3">{typeBadge(op.task_type)}</td>
                <td className="px-4 py-3 font-semibold text-gray-900">{op.vehicle_no}</td>
                <td className="px-4 py-3 text-gray-700">{op.supervisor_name || <span className="text-gray-400 italic">—</span>}</td>
                <td className="px-4 py-3 text-gray-600">
                  {op.bay_no ? (
                    <span className="text-xs font-medium text-gray-700">Bay {op.bay_no}</span>
                  ) : (
                    <span className="text-gray-400 text-xs italic">—</span>
                  )}
                </td>
                <td className="px-4 py-3 text-center">{statusBadge(op.status)}</td>
                <td className="px-4 py-3 text-right font-semibold">
                  {op.weight != null ? (
                    <span className="text-green-700">{(op.weight / 1000).toFixed(3)}</span>
                  ) : (
                    <span className="text-gray-300">—</span>
                  )}
                </td>
                <td className="px-4 py-3 text-xs text-gray-500">
                  <div>{fmtTime(op.start_time)} →</div>
                  <div>{fmtTime(op.end_time)}</div>
                </td>
                <td className="px-4 py-3">
                  {op.loaders.length > 0 ? (
                    <div className="flex items-center gap-1 text-xs text-gray-600">
                      <Users className="h-3 w-3 text-gray-400" />
                      {op.loaders.map(l => l.name).join(", ")}
                    </div>
                  ) : (
                    <span className="text-gray-300 text-xs">—</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {op.bopts && op.bopts.length > 0 ? (
                    <div className="flex items-center gap-1 text-xs text-amber-700">
                      <HardHat className="h-3 w-3 text-amber-400" />
                      {op.bopts.map(b => b.name).join(", ")}
                    </div>
                  ) : (
                    <span className="text-gray-300 text-xs">—</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-2">
                    <Link href={op.status === "completed" ? `/simple-task-detail/${op.loading_task_id}` : `/task-live/${op.loading_task_id}`}>
                      <button type="button" className="inline-flex items-center gap-0.5 text-xs text-blue-600 hover:text-blue-800 font-medium px-2 py-1 rounded-md hover:bg-blue-50 transition-colors">
                        {op.status === "completed" ? "View" : "Live"} <ChevronRight className="h-3 w-3" />
                      </button>
                    </Link>
                    <Link href={`/edit-task/${op.loading_task_id}`}>
                      <button
                        type="button"
                        title="Edit operation"
                        className="inline-flex items-center gap-1 text-xs text-violet-700 hover:text-violet-900 font-medium px-2 py-1 rounded-md bg-violet-50 hover:bg-violet-100 transition-colors"
                      >
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                    </Link>
                    <button
                      type="button"
                      title="Delete operation"
                      onClick={() => { setDeleteError(null); setDeleteTarget(op) }}
                      className="inline-flex items-center gap-1 text-xs text-red-600 hover:text-red-800 font-medium px-2 py-1 rounded-md bg-red-50 hover:bg-red-100 transition-colors"
                    >
                      <Trash2 className="h-3 w-3" /> Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ── Mobile Cards ─────────────────────────────────────────────────────── */}
      <div className="md:hidden space-y-3">
        {filtered.map((op) => (
          <div key={op.id} className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden mb-3">
            <Link href={op.status === "completed" ? `/simple-task-detail/${op.loading_task_id}` : `/task-live/${op.loading_task_id}`} className="block active:bg-gray-50">
              <div className={`h-1 w-full ${
                op.task_type === "unloading" ? "bg-gradient-to-r from-orange-400 to-amber-400"
                : op.status === "completed" ? "bg-gradient-to-r from-green-400 to-emerald-500"
                : op.status === "on-hold" ? "bg-gradient-to-r from-rose-400 to-red-500"
                : op.status === "in-progress" ? "bg-gradient-to-r from-blue-400 to-indigo-500"
                : "bg-gradient-to-r from-gray-300 to-gray-400"
              }`} />
              <div className="p-4 pb-3">
                {/* Row 1: Vehicle + type + status */}
                <div className="flex items-start justify-between mb-2.5">
                  <div className="flex items-center gap-2">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shadow-sm ${
                      op.task_type === "unloading"
                        ? "bg-gradient-to-br from-orange-400 to-amber-500"
                        : "bg-gradient-to-br from-purple-500 to-indigo-600"
                    }`}>
                      <Truck className="h-4 w-4 text-white" />
                    </div>
                    <div>
                      <p className="font-bold text-gray-900 text-sm leading-tight">{op.vehicle_no}</p>
                      <div className="mt-0.5">{typeBadge(op.task_type)}</div>
                    </div>
                  </div>
                  {statusBadge(op.status)}
                </div>

                {/* Row 2: Supervisor + Bay */}
                <div className="grid grid-cols-2 gap-2 text-xs mb-2">
                  <div>
                    <span className="text-gray-400 block">Supervisor</span>
                    <span className="font-medium text-gray-700 truncate block">{op.supervisor_name || "—"}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 block">Bay</span>
                    <span className="font-medium text-gray-700">
                      {op.bay_no ? `Bay ${op.bay_no}` : <span className="italic text-gray-400">—</span>}
                    </span>
                  </div>
                </div>

                {/* Row 3: Time + Weight + Loaders */}
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <span className="text-gray-400 block">Start</span>
                    <span className="font-medium text-gray-700">{fmtTime(op.start_time)}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 block">End</span>
                    <span className="font-medium text-gray-700">{fmtTime(op.end_time)}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 block">Weight</span>
                    <span className={`font-semibold ${op.weight ? "text-green-700" : "text-gray-300"}`}>
                      {op.weight != null ? `${(op.weight / 1000).toFixed(3)} T` : "—"}
                    </span>
                  </div>
                </div>

                {/* Loaders + BOPT */}
                <div className="mt-2 space-y-1">
                  {op.loaders.length > 0 && (
                    <div className="flex items-center gap-1 text-xs text-gray-500">
                      <Users className="h-3 w-3 text-gray-400" />
                      {op.loaders.map(l => l.name).join(", ")}
                    </div>
                  )}
                  {op.bopts && op.bopts.length > 0 && (
                    <div className="flex items-center gap-1 text-xs text-amber-700">
                      <HardHat className="h-3 w-3 text-amber-400" />
                      BOPT: {op.bopts.map(b => b.name).join(", ")}
                    </div>
                  )}
                </div>
              </div>
            </Link>

            {/* Mobile Admin Action Footer */}
            <div className="px-4 py-2.5 bg-gray-50 border-t border-gray-100 flex items-center justify-between gap-2">
              <Link href={op.status === "completed" ? `/simple-task-detail/${op.loading_task_id}` : `/task-live/${op.loading_task_id}`}>
                <button type="button" className="inline-flex items-center gap-1 text-xs text-blue-600 font-semibold px-2.5 py-1.5 rounded-lg bg-blue-50">
                  {op.status === "completed" ? "View Detail" : "Open Live"} <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </Link>
              <div className="flex items-center gap-2">
                <Link href={`/edit-task/${op.loading_task_id}`}>
                  <button type="button" className="inline-flex items-center gap-1 text-xs text-violet-700 font-semibold px-2.5 py-1.5 rounded-lg bg-violet-100">
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </button>
                </Link>
                <button
                  type="button"
                  onClick={() => { setDeleteError(null); setDeleteTarget(op) }}
                  className="inline-flex items-center gap-1 text-xs text-red-600 font-semibold px-2.5 py-1.5 rounded-lg bg-red-100"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ── Delete Confirmation Dialog ──────────────────────────────────────── */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-gray-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">Delete Operation?</h3>
                <p className="text-xs text-gray-600 mt-1">
                  This permanently deletes <span className="font-semibold text-gray-900">{deleteTarget.vehicle_no}</span>{" "}
                  including its bay logs, team sessions, products, and submissions, and frees any locked loaders.
                </p>
              </div>
            </div>

            {deleteError && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {deleteError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => { setDeleteTarget(null); setDeleteError(null) }}
                className="px-3.5 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-xl transition-colors"
              >
                {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                {deleting ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

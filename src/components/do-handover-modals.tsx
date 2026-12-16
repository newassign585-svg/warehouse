"use client"

import { useState, useEffect } from "react"
import {
  AlertTriangle,
  ArrowRightLeft,
  Check,
  ChevronDown,
  ChevronUp,
  HardHat,
  Loader2,
  MapPin,
  PauseCircle,
  Play,
  Plus,
  Search,
  UserCheck,
  Users,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { toast } from "sonner"
import {
  formatShortTimeIST,
  getProductProgress,
  getTaskDoNumbers,
  type LiveDoProductItem,
  type LiveDoTask,
} from "@/types/live-do-types"

const HOLD_REASON_CHIPS = [
  "Material Not Available",
  "Waiting Warehouse Restock",
  "Vehicle / Gate Delay",
  "Space / Staging Issue",
]

interface OptionsResponse {
  currentUserId: number
  supervisors: Array<{ id: number; name: string; empId: string | null }>
  loaders: Array<{ id: number; name: string; status: string; current_task_id: number | null }>
  bopts: Array<{ id: number; name: string }>
  busyBays: Record<string, { taskId: number; label: string }>
}

export function DoHoldModal({
  open,
  onOpenChange,
  task,
  activeProduct,
  onSuccess,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  task: LiveDoTask
  activeProduct: LiveDoProductItem | null
  onSuccess: () => Promise<void>
}) {
  const [reason, setReason] = useState("")
  const [partialQty, setPartialQty] = useState("")
  const [submitting, setSubmitting] = useState(false)

  const progress = activeProduct ? getProductProgress(activeProduct, task.product_runs) : null

  useEffect(() => {
    if (open) {
      setReason("")
      setPartialQty("")
    }
  }, [open])

  const handleConfirmHold = async () => {
    let parsedPartial: number | undefined
    if (activeProduct) {
      const n = Number(partialQty)
      if (partialQty.trim() === "" || !Number.isFinite(n) || n < 0) {
        toast.error(`Enter how much ${activeProduct.product?.name || "product"} was loaded so far (0 or more).`)
        return
      }
      parsedPartial = n
    }

    setSubmitting(true)
    try {
      const res = await fetch(`/api/do-tasks/${task.id}/hold`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          holdReason: reason.trim() || undefined,
          ...(parsedPartial !== undefined ? { partialQuantity: parsedPartial } : {}),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to place DO on hold")
      toast.success("DO placed on Hold. Bay is now free for other trucks.")
      onOpenChange(false)
      await onSuccess()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to hold DO")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold text-gray-900">
            <PauseCircle className="h-5 w-5 text-rose-600" />
            {(task.dos?.length ?? 0) > 1 ? `Put Whole Truck on Hold (${task.dos.length} DOs)` : "Put DO on Hold"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 text-xs">
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-amber-900">
            Putting this DO on hold frees <strong>Bay {task.bay_number || "—"}</strong> and releases your Loaders so other trucks can work. All loaded progress stays safely saved for resume.
          </div>

          {activeProduct && (
            <div className="bg-purple-50 border border-purple-200 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-purple-950 truncate">
                  Active: {activeProduct.product?.name || "Current Product"}
                </span>
                <span className="text-[11px] font-semibold text-purple-700 flex-shrink-0">
                  Remaining: {progress?.remainingQty ?? activeProduct.planned_quantity} {activeProduct.product?.unit || ""}
                </span>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-purple-900 mb-1">
                  Quantity loaded in this run before Hold *
                </label>
                <Input
                  type="number"
                  min="0"
                  placeholder="e.g. 1200 (enter 0 if none)"
                  value={partialQty}
                  onChange={(e) => setPartialQty(e.target.value)}
                  className="h-9 bg-white text-sm font-semibold"
                />
              </div>
            </div>
          )}

          <div className="space-y-2">
            <label className="block font-semibold text-gray-700">
              Reason <span className="text-gray-400 font-normal">(optional)</span>
            </label>
            <div className="flex flex-wrap gap-1.5">
              {HOLD_REASON_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setReason(chip === reason ? "" : chip)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                    reason === chip
                      ? "bg-rose-600 text-white border-rose-600"
                      : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100"
                  }`}
                >
                  {chip}
                </button>
              ))}
            </div>
            <Input
              placeholder="Or type custom hold note (optional)…"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="h-9 text-xs"
            />
          </div>

          <div className="flex gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
              className="flex-1 h-10 rounded-xl"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleConfirmHold}
              disabled={submitting}
              className="flex-1 h-10 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirm Hold"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function DoTransferModal({
  open,
  onOpenChange,
  task,
  activeProduct,
  onSuccess,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  task: LiveDoTask
  activeProduct: LiveDoProductItem | null
  onSuccess: () => Promise<void>
}) {
  const [supervisors, setSupervisors] = useState<OptionsResponse["supervisors"]>([])
  const [loadingOpts, setLoadingOpts] = useState(false)
  const [selectedSupId, setSelectedSupId] = useState<number | null>(null)
  const [partialQty, setPartialQty] = useState("")
  const [note, setNote] = useState("")
  const [submitting, setSubmitting] = useState(false)

  const progress = activeProduct ? getProductProgress(activeProduct, task.product_runs) : null

  useEffect(() => {
    if (!open) return
    setSelectedSupId(null)
    setPartialQty("")
    setNote("")
    setLoadingOpts(true)
    fetch("/api/do-tasks/options", { cache: "no-store" })
      .then((r) => r.json())
      .then((data: OptionsResponse) => {
        const list = (data.supervisors ?? []).filter(
          (s) => s.id !== task.supervisor_id && s.id !== data.currentUserId,
        )
        setSupervisors(list)
      })
      .catch(() => toast.error("Failed to load supervisors"))
      .finally(() => setLoadingOpts(false))
  }, [open, task.supervisor_id])

  const handleConfirmTransfer = async () => {
    if (!selectedSupId) {
      toast.error("Select a loading supervisor to transfer this DO to.")
      return
    }
    let parsedPartial: number | undefined
    if (activeProduct) {
      const n = Number(partialQty)
      if (partialQty.trim() === "" || !Number.isFinite(n) || n < 0) {
        toast.error(`Enter loaded quantity so far (>= 0) for ${activeProduct.product?.name || "active product"}.`)
        return
      }
      parsedPartial = n
    }

    setSubmitting(true)
    try {
      const res = await fetch(`/api/do-tasks/${task.id}/transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetSupervisorId: selectedSupId,
          ...(parsedPartial !== undefined ? { partialQuantity: parsedPartial } : {}),
          note: note.trim() || undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to transfer DO")
      toast.success(`DO transferred to ${data.transferredTo?.name || "next supervisor"}`)
      onOpenChange(false)
      await onSuccess()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to transfer DO")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold text-gray-900">
            <ArrowRightLeft className="h-5 w-5 text-indigo-600" />
            {(task.dos?.length ?? 0) > 1 ? `Transfer Whole Truck (${task.dos.length} DOs)` : "Transfer DO / Handover"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 text-xs">
          <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 text-indigo-950">
            Your loaded quantities and team so far will be permanently credited to you. The next supervisor will pick their own Loaders &amp; BOPT team to continue.
          </div>

          {activeProduct && (
            <div className="bg-purple-50 border border-purple-200 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-purple-950 truncate">
                  Active: {activeProduct.product?.name || "Current Product"}
                </span>
                <span className="text-[11px] font-semibold text-purple-700 flex-shrink-0">
                  Remaining: {progress?.remainingQty ?? activeProduct.planned_quantity} {activeProduct.product?.unit || ""}
                </span>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-purple-900 mb-1">
                  How much have you loaded in this run? *
                </label>
                <Input
                  type="number"
                  min="0"
                  placeholder={`e.g. 3000 out of ${progress?.remainingQty ?? activeProduct.planned_quantity}`}
                  value={partialQty}
                  onChange={(e) => setPartialQty(e.target.value)}
                  className="h-9 bg-white text-sm font-semibold"
                />
                {partialQty.trim() !== "" && Number.isFinite(Number(partialQty)) && Number(partialQty) >= 0 && progress && (
                  <p className="text-[11px] text-purple-800 mt-1">
                    Next supervisor will start with:{" "}
                    <strong>{Math.max(0, progress.remainingQty - Number(partialQty))}</strong>{" "}
                    {activeProduct.product?.unit || "units"} remaining
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <label className="block font-semibold text-gray-700">Select Receiving Loading Supervisor *</label>
            {loadingOpts ? (
              <div className="flex items-center justify-center py-6 text-gray-400">
                <Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading supervisors…
              </div>
            ) : supervisors.length === 0 ? (
              <p className="text-center py-4 text-gray-500 bg-gray-50 rounded-xl">
                No other active Loading Supervisors found.
              </p>
            ) : (
              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                {supervisors.map((sup) => {
                  const selected = selectedSupId === sup.id
                  return (
                    <button
                      key={sup.id}
                      type="button"
                      onClick={() => setSelectedSupId(sup.id)}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-left transition-all ${
                        selected
                          ? "bg-indigo-50 border-indigo-500 ring-2 ring-indigo-100 text-indigo-950"
                          : "bg-white border-gray-200 hover:bg-gray-50 text-gray-800"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div className={`h-7 w-7 rounded-full flex items-center justify-center text-[11px] font-bold ${
                          selected ? "bg-indigo-600 text-white" : "bg-gray-100 text-gray-700"
                        }`}>
                          {sup.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <p className="font-semibold text-xs">{sup.name}</p>
                          {sup.empId && <p className="text-[10px] text-gray-400">ID: {sup.empId}</p>}
                        </div>
                      </div>
                      {selected && <Check className="h-4 w-4 text-indigo-600" />}
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          <div>
            <Input
              placeholder="Handover note (optional)…"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="h-9 text-xs"
            />
          </div>

          <div className="flex gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
              className="flex-1 h-10 rounded-xl"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleConfirmTransfer}
              disabled={submitting || !selectedSupId}
              className="flex-1 h-10 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Transfer DO"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function CollapsibleTeamPicker({
  title,
  icon,
  items,
  selectedIds,
  onToggle,
  searchPlaceholder,
  addButtonLabel,
  emptyLabel,
  chipClass,
  activeRowClass,
  avatarClass,
}: {
  title: string
  icon: React.ReactNode
  items: Array<{ id: number; name: string }>
  selectedIds: number[]
  onToggle: (id: number) => void
  searchPlaceholder: string
  addButtonLabel: string
  emptyLabel: string
  chipClass: string
  activeRowClass: string
  avatarClass: string
}) {
  const [sectionOpen, setSectionOpen] = useState(true)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [query, setQuery] = useState("")

  const getInitials = (name: string) =>
    name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2)

  const filtered = items.filter((item) =>
    item.name.toLowerCase().includes(query.trim().toLowerCase()),
  )

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
      <button
        type="button"
        onClick={() => setSectionOpen((o) => !o)}
        className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-gray-50 transition-colors"
      >
        <span className="flex items-center gap-1.5 text-xs font-semibold text-gray-800">
          {icon}
          {title}
          {selectedIds.length > 0 && (
            <span className="ml-1 bg-gray-100 text-gray-700 text-[10px] font-bold px-1.5 py-0.5 rounded-full">
              {selectedIds.length}
            </span>
          )}
        </span>
        {sectionOpen ? (
          <ChevronUp className="h-3.5 w-3.5 text-gray-400" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
        )}
      </button>

      {sectionOpen && (
        <div className="px-3 pb-3 pt-1.5 border-t border-gray-100 space-y-2">
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {selectedIds.map((id) => {
                const match = items.find((x) => x.id === id)
                return (
                  <span
                    key={id}
                    className={`inline-flex items-center gap-1 border text-[11px] font-medium px-2 py-0.5 rounded-full ${chipClass}`}
                  >
                    {match?.name || `#${id}`}
                    <button type="button" onClick={() => onToggle(id)} aria-label="Remove">
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )
              })}
            </div>
          )}

          {pickerOpen ? (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
                  <Input
                    type="text"
                    placeholder={searchPlaceholder}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    className="h-8 pl-8 pr-2 text-xs bg-gray-50 border-gray-200"
                    autoFocus
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPickerOpen(false)
                    setQuery("")
                  }}
                  className="h-8 px-2.5 rounded-lg border border-gray-200 bg-white text-[11px] font-semibold text-gray-600 hover:bg-gray-50"
                >
                  Done
                </button>
              </div>
              <div className="border border-gray-100 rounded-lg bg-gray-50 p-1.5 max-h-40 overflow-y-auto">
                {filtered.length === 0 ? (
                  <p className="text-[11px] text-gray-400 text-center py-2.5">{emptyLabel}</p>
                ) : (
                  <div className="grid grid-cols-2 gap-1">
                    {filtered.map((item) => {
                      const active = selectedIds.includes(item.id)
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onToggle(item.id)}
                          className={`flex items-center justify-between gap-1.5 px-2 py-1.5 border rounded-lg text-left transition-colors ${
                            active
                              ? activeRowClass
                              : "bg-white hover:bg-gray-100 border-gray-100 text-gray-700"
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`h-5 w-5 rounded-full text-[9px] font-bold flex items-center justify-center flex-shrink-0 ${
                                active ? "bg-white/20 text-white" : avatarClass
                              }`}
                            >
                              {getInitials(item.name)}
                            </span>
                            <span className="text-[11px] font-medium truncate">{item.name}</span>
                          </span>
                          {active && <Check className="h-3.5 w-3.5 flex-shrink-0" />}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPickerOpen(true)}
              className="w-full h-8 border-dashed text-xs border-gray-300 text-gray-600 hover:text-gray-900"
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              {selectedIds.length === 0 ? addButtonLabel : "Add More"}
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

export function DoResumeTeamCard({
  task,
  mode,
  onSuccess,
}: {
  task: LiveDoTask
  mode: "unhold" | "handover" | "claim"
  onSuccess: () => Promise<void>
}) {
  const [opts, setOpts] = useState<OptionsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [bayNumber, setBayNumber] = useState(task.bay_number ?? "")
  const [selectedLoaderIds, setSelectedLoaderIds] = useState<number[]>([])
  const [selectedBoptIds, setSelectedBoptIds] = useState<number[]>([])
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    setBayNumber(task.bay_number ?? "")
    setSelectedLoaderIds([])
    setSelectedBoptIds([])
    setLoading(true)
    fetch("/api/do-tasks/options", { cache: "no-store" })
      .then((r) => r.json())
      .then((data: OptionsResponse) => {
        setOpts(data)
        // If unhold & current bay is busy with another task, prompt user to pick a free bay
        if (
          mode === "unhold" &&
          task.bay_number &&
          data.busyBays[task.bay_number] &&
          data.busyBays[task.bay_number].taskId !== task.id
        ) {
          setBayNumber("")
        }
      })
      .catch(() => toast.error("Failed to load available team options"))
      .finally(() => setLoading(false))
  }, [task.id, task.bay_number, mode])

  const handleSubmit = async () => {
    if (!bayNumber) {
      toast.error("Select a Bay first")
      return
    }
    if (selectedLoaderIds.length === 0) {
      toast.error("Select at least 1 Loader for your team")
      return
    }
    if (selectedBoptIds.length === 0) {
      toast.error("Select at least 1 BOPT operator for your team")
      return
    }

    setSubmitting(true)
    try {
      const endpoint =
        mode === "claim"
          ? `/api/do-tasks/${task.id}/claim`
          : mode === "unhold"
            ? `/api/do-tasks/${task.id}/unhold`
            : `/api/do-tasks/${task.id}/resume-handover`
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bayNumber,
          loaderIds: selectedLoaderIds,
          boptIds: selectedBoptIds,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to resume DO")
      toast.success(
        mode === "claim"
          ? `Claimed & started on Bay ${bayNumber}!`
          : mode === "unhold"
            ? `DO resumed on Bay ${bayNumber}!`
            : "Your team is confirmed — you can now start loading.",
      )
      await onSuccess()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not resume DO")
    } finally {
      setSubmitting(false)
    }
  }

  const toggleLoader = (id: number) => {
    setSelectedLoaderIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  const toggleBopt = (id: number) => {
    setSelectedBoptIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  const availableLoaders = (opts?.loaders ?? []).filter(
    (l) => l.status === "available" || l.current_task_id === task.id,
  )
  const availableBopts = opts?.bopts ?? []

  return (
    <div className="bg-white border-2 border-indigo-200 rounded-2xl p-4 space-y-3 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <Badge
            className={
              mode === "claim"
                ? "bg-emerald-600 text-white"
                : mode === "unhold"
                  ? "bg-rose-600 text-white"
                  : "bg-indigo-600 text-white"
            }
          >
            {mode === "claim"
              ? "Available DO — Pick Bay & Team"
              : mode === "unhold"
                ? "On Hold — Ready to Resume"
                : "DO Handover — Setup Team"}
          </Badge>
          <h3 className="text-sm font-bold text-gray-900 mt-1.5">
            {mode === "claim"
              ? `Select Bay, Loaders & BOPT to Start${getTaskDoNumbers(task).length > 0 ? ` (${getTaskDoNumbers(task).join(", ")})` : ""}`
              : mode === "unhold"
                ? "Unhold Truck & Confirm Bay / Team"
                : `Transferred from ${task.transferred_from_user?.name || "Previous Supervisor"}`}
          </h3>
          {mode === "unhold" && task.hold_reason && (
            <p className="text-xs text-rose-700 mt-0.5">Hold Reason: {task.hold_reason}</p>
          )}
        </div>
      </div>

      {/* Previous Attempts & Teams Summary */}
      {(task.team_sessions.length > 0 || task.product_runs.length > 0) && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-xs">
          <p className="font-bold text-slate-700 text-[11px] uppercase tracking-wide">
            Previous Progress &amp; Teams
          </p>
          {task.team_sessions.map((sess, i) => (
            <div key={sess.id} className="bg-white border border-slate-200 rounded-lg px-2.5 py-2 space-y-0.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-slate-800">
                  Attempt #{i + 1}: {sess.supervisor_name || "Supervisor"}
                </span>
                <span className="text-slate-500">
                  Bay {sess.bay_number || "—"} · {formatShortTimeIST(sess.started_at)}
                  {sess.ended_at ? ` – ${formatShortTimeIST(sess.ended_at)}` : ""}
                </span>
              </div>
              <p className="text-[11px] text-slate-600">
                Loaders: <strong>{sess.loader_names.join(", ") || "—"}</strong> · BOPT:{" "}
                <strong>{sess.bopt_names.join(", ") || "—"}</strong>
              </p>
            </div>
          ))}
          {task.loading_task_products.some((p) => getProductProgress(p, task.product_runs).loadedQty > 0) && (
            <div className="pt-1 space-y-1">
              {task.loading_task_products.map((item) => {
                const { loadedQty, remainingQty } = getProductProgress(item, task.product_runs)
                if (loadedQty <= 0 && item.status === "pending") return null
                return (
                  <div key={item.id} className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-700 truncate font-medium">
                      {item.product?.name || `Product #${item.product_id}`}
                    </span>
                    <span className="font-semibold text-slate-900 flex-shrink-0">
                      Loaded {loadedQty}/{item.planned_quantity} ({remainingQty} left)
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div className="py-6 flex items-center justify-center text-xs text-gray-500">
          <Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading available bays &amp; team…
        </div>
      ) : (
        <div className="space-y-3 text-xs">
          {/* Bay Dropdown (matches sample UI) */}
          <div className="bg-white border border-gray-200 rounded-xl p-3 space-y-1.5">
            <label className="font-semibold text-gray-700 flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-purple-600" />
              {mode === "unhold" || mode === "claim" ? "Bay *" : "Confirm Bay *"}
            </label>
            <Select value={bayNumber} onValueChange={setBayNumber} disabled={submitting}>
              <SelectTrigger className="h-9 text-sm bg-white">
                <SelectValue placeholder="Select bay" />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: 12 }, (_, idx) => String(idx + 1)).map((b) => {
                  const busyInfo = opts?.busyBays[b]
                  const isBusyOther = Boolean(busyInfo && busyInfo.taskId !== task.id)
                  return (
                    <SelectItem key={b} value={b} disabled={isBusyOther}>
                      Bay {b.padStart(2, "0")}{isBusyOther ? ` (Busy: ${busyInfo?.label})` : ""}
                    </SelectItem>
                  )
                })}
              </SelectContent>
            </Select>
            {task.bay_number && opts?.busyBays[task.bay_number] && opts.busyBays[task.bay_number].taskId !== task.id && (
              <p className="text-[11px] text-amber-700 flex items-center gap-1">
                <AlertTriangle className="h-3 w-3" />
                Previous Bay {task.bay_number} is busy with {opts.busyBays[task.bay_number].label}. Pick another bay above.
              </p>
            )}
          </div>

          {/* Loaders Collapsible Accordion */}
          <CollapsibleTeamPicker
            title="Loaders *"
            icon={<Users className="h-3.5 w-3.5 text-purple-600" />}
            items={availableLoaders}
            selectedIds={selectedLoaderIds}
            onToggle={toggleLoader}
            searchPlaceholder="Search loaders…"
            addButtonLabel="Add Loader"
            emptyLabel="No available loaders found"
            chipClass="bg-purple-50 border-purple-200 text-purple-800"
            activeRowClass="bg-purple-600 border-purple-600 text-white"
            avatarClass="bg-purple-100 text-purple-700"
          />

          {/* BOPT Operator Collapsible Accordion */}
          <CollapsibleTeamPicker
            title="BOPT Operator *"
            icon={<HardHat className="h-3.5 w-3.5 text-amber-500" />}
            items={availableBopts}
            selectedIds={selectedBoptIds}
            onToggle={toggleBopt}
            searchPlaceholder="Search BOPT operators…"
            addButtonLabel="Add BOPT Operator"
            emptyLabel="No BOPT operators found"
            chipClass="bg-amber-50 border-amber-200 text-amber-800"
            activeRowClass="bg-amber-600 border-amber-600 text-white"
            avatarClass="bg-amber-100 text-amber-700"
          />

          <Button
            type="button"
            onClick={handleSubmit}
            disabled={submitting || !bayNumber || selectedLoaderIds.length === 0 || selectedBoptIds.length === 0}
            className={`w-full h-11 text-white font-semibold text-sm rounded-xl ${
              mode === "claim" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-indigo-600 hover:bg-indigo-700"
            }`}
          >
            {submitting ? (
              <><Loader2 className="h-4 w-4 animate-spin mr-2" /> Confirming…</>
            ) : mode === "claim" ? (
              <><Play className="h-4 w-4 mr-2 fill-current" /> Claim &amp; Start {task.task_type === "unloading" ? "Unloading" : "Loading"} on Bay {bayNumber || "—"}</>
            ) : mode === "unhold" ? (
              <><Play className="h-4 w-4 mr-2 fill-current" /> Unhold &amp; Resume on Bay {bayNumber || "—"}</>
            ) : (
              <><UserCheck className="h-4 w-4 mr-2" /> Confirm Team &amp; Resume</>
            )}
          </Button>
        </div>
      )}
    </div>
  )
}

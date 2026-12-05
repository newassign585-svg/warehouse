export type LiveTaskStatus = "planned" | "in_progress" | "completed"
export type LiveProductStatus = "pending" | "in_progress" | "completed"
export type DoLiveStage = "pending" | "active" | "paused" | "completed"

export function getDoLiveStage(task: {
  status: LiveTaskStatus | string
  loading_task_products?: Array<{ status: LiveProductStatus | string }>
}): DoLiveStage {
  if (task.status === "completed") return "completed"
  const products = task.loading_task_products ?? []
  if (products.some((p) => p.status === "in_progress")) return "active"
  if (task.status === "in_progress" || products.some((p) => p.status === "completed")) {
    return "paused"
  }
  return "pending"
}

export interface StageStyle {
  stage: DoLiveStage
  label: string
  pillClass: string
  softBadgeClass: string
  borderClass: string
  cardBgClass: string
  dotClass: string
  progressBarClass: string
}

export function getDoStageStyle(
  stage: DoLiveStage,
  taskType: "loading" | "unloading" = "loading",
): StageStyle {
  if (stage === "active") {
    if (taskType === "unloading") {
      return {
        stage,
        label: "Unloading",
        pillClass: "bg-purple-600 text-white",
        softBadgeClass: "bg-purple-100 text-purple-800 border-purple-200",
        borderClass: "border-purple-400",
        cardBgClass: "bg-purple-50/40",
        dotClass: "bg-purple-500 animate-pulse",
        progressBarClass: "bg-purple-600",
      }
    }
    return {
      stage,
      label: "Loading",
      pillClass: "bg-emerald-600 text-white",
      softBadgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
      borderClass: "border-emerald-400",
      cardBgClass: "bg-emerald-50/40",
      dotClass: "bg-emerald-500 animate-pulse",
      progressBarClass: "bg-emerald-600",
    }
  }

  if (stage === "paused") {
    return {
      stage,
      label: "Paused",
      pillClass: "bg-orange-500 text-white",
      softBadgeClass: "bg-orange-100 text-orange-800 border-orange-200",
      borderClass: "border-orange-300",
      cardBgClass: "bg-orange-50/40",
      dotClass: "bg-orange-500",
      progressBarClass: "bg-orange-500",
    }
  }

  if (stage === "completed") {
    return {
      stage,
      label: "Completed",
      pillClass: "bg-violet-600 text-white",
      softBadgeClass: "bg-violet-100 text-violet-800 border-violet-200",
      borderClass: "border-violet-300",
      cardBgClass: "bg-violet-50/30",
      dotClass: "bg-violet-600",
      progressBarClass: "bg-violet-600",
    }
  }

  // pending
  return {
    stage: "pending",
    label: "Pending",
    pillClass: "bg-blue-600 text-white",
    softBadgeClass: "bg-blue-100 text-blue-800 border-blue-200",
    borderClass: "border-blue-300",
    cardBgClass: "bg-blue-50/30",
    dotClass: "bg-blue-500",
    progressBarClass: "bg-blue-500",
  }
}

export interface LiveDoProductItem {
  id: number
  product_id: number
  planned_quantity: number
  actual_quantity: number | null
  status: LiveProductStatus
  started_at: string | null
  completed_at: string | null
  sort_order: number
  product: {
    id: number
    product_code: string
    name: string
    unit: string | null
    unit_weight: number | null
  } | null
}

export interface LiveDoTask {
  id: number
  do_id: number | null
  supervisor_id: number | null
  loading_date: string | null
  description: string | null
  bay_number: string | null
  planned_start_time: string | null
  planned_end_time: string | null
  started_at: string | null
  completed_at: string | null
  status: LiveTaskStatus
  task_type: "loading" | "unloading"
  is_active: boolean | null
  created_at: string | null
  do_master: {
    id: number
    do_number: string
    physical_do_number: string | null
    do_date: string | null
    vehicle_no: string | null
    client: { id: number; name: string } | null
    transporter: { id: number; name: string } | null
  } | null
  users: { id: number; name: string | null } | null
  loading_task_assignments: Array<{
    id: number
    loader_id: number
    status: string | null
    loaders: { id: number; name: string; status?: string | null } | null
  }>
  loading_task_bopt_assignments: Array<{
    bopt_id: number
    bopts: { id: number; name: string } | null
  }>
  loading_task_products: LiveDoProductItem[]
}

export function normalizeOne<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null
  return Array.isArray(val) ? (val[0] ?? null) : val
}

export function normalizeLiveDoTask(raw: Record<string, unknown>): LiveDoTask {
  const rawDo = normalizeOne(raw.do_master as Record<string, unknown> | Record<string, unknown>[] | null)
  const doMaster = rawDo
    ? {
        id: Number(rawDo.id),
        do_number: String(rawDo.do_number ?? ""),
        physical_do_number: (rawDo.physical_do_number as string | null) ?? null,
        do_date: (rawDo.do_date as string | null) ?? null,
        vehicle_no: (rawDo.vehicle_no as string | null) ?? null,
        client: normalizeOne(rawDo.client as { id: number; name: string } | { id: number; name: string }[] | null),
        transporter: normalizeOne(
          rawDo.transporter as { id: number; name: string } | { id: number; name: string }[] | null,
        ),
      }
    : null

  const rawAssignments = (raw.loading_task_assignments as Array<Record<string, unknown>> | null) ?? []
  const loading_task_assignments = rawAssignments.map((a) => ({
    id: Number(a.id),
    loader_id: Number(a.loader_id),
    status: (a.status as string | null) ?? null,
    loaders: normalizeOne(
      a.loaders as { id: number; name: string; status?: string | null } | Array<{ id: number; name: string; status?: string | null }> | null,
    ),
  }))

  const rawBopts = (raw.loading_task_bopt_assignments as Array<Record<string, unknown>> | null) ?? []
  const loading_task_bopt_assignments = rawBopts.map((b) => ({
    bopt_id: Number(b.bopt_id),
    bopts: normalizeOne(b.bopts as { id: number; name: string } | Array<{ id: number; name: string }> | null),
  }))

  const rawProducts = (raw.loading_task_products as Array<Record<string, unknown>> | null) ?? []
  const loading_task_products: LiveDoProductItem[] = rawProducts
    .map((p) => ({
      id: Number(p.id),
      product_id: Number(p.product_id),
      planned_quantity: Number(p.planned_quantity) || 0,
      actual_quantity: p.actual_quantity !== null && p.actual_quantity !== undefined ? Number(p.actual_quantity) : null,
      status: ((p.status as string) || "pending") as LiveProductStatus,
      started_at: (p.started_at as string | null) ?? null,
      completed_at: (p.completed_at as string | null) ?? null,
      sort_order: Number(p.sort_order) || 0,
      product: normalizeOne(
        p.product as LiveDoProductItem["product"] | Array<NonNullable<LiveDoProductItem["product"]>> | null,
      ),
    }))
    .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)

  const desc = (raw.description as string | null) ?? null
  const inferredType =
    raw.task_type === "unloading" || (typeof desc === "string" && desc.startsWith("UNLOADING:"))
      ? "unloading"
      : "loading"

  return {
    id: Number(raw.id),
    do_id: raw.do_id !== null && raw.do_id !== undefined ? Number(raw.do_id) : null,
    supervisor_id: raw.supervisor_id !== null && raw.supervisor_id !== undefined ? Number(raw.supervisor_id) : null,
    loading_date: (raw.loading_date as string | null) ?? null,
    description: desc,
    bay_number: (raw.bay_number as string | null) ?? null,
    planned_start_time: (raw.planned_start_time as string | null) ?? null,
    planned_end_time: (raw.planned_end_time as string | null) ?? null,
    started_at: (raw.started_at as string | null) ?? null,
    completed_at: (raw.completed_at as string | null) ?? null,
    status: ((raw.status as string) || "completed") as LiveTaskStatus,
    task_type: inferredType,
    is_active: (raw.is_active as boolean | null) ?? null,
    created_at: (raw.created_at as string | null) ?? null,
    do_master: doMaster,
    users: normalizeOne(raw.users as { id: number; name: string | null } | Array<{ id: number; name: string | null }> | null),
    loading_task_assignments,
    loading_task_bopt_assignments,
    loading_task_products,
  }
}

export function getTaskVehicleNo(task: Pick<LiveDoTask, "do_master" | "description">): string {
  return task.do_master?.vehicle_no || task.description?.replace(/^UNLOADING:/, "") || "N/A"
}

export function formatTimeIST(iso: string | null | undefined): string {
  if (!iso) return "—"
  const ts = iso.includes("+") || iso.endsWith("Z") ? iso : `${iso}Z`
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return "—"
  return d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  })
}

export function formatShortTimeIST(iso: string | null | undefined): string {
  if (!iso) return "—"
  const ts = iso.includes("+") || iso.endsWith("Z") ? iso : `${iso}Z`
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return "—"
  return d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  })
}

export function formatElapsedSince(startIso: string | null | undefined, nowMs: number, endIso?: string | null): string {
  if (!startIso) return "00:00"
  const startMs = new Date(startIso.includes("+") || startIso.endsWith("Z") ? startIso : `${startIso}Z`).getTime()
  const targetMs = endIso
    ? new Date(endIso.includes("+") || endIso.endsWith("Z") ? endIso : `${endIso}Z`).getTime()
    : nowMs
  if (Number.isNaN(startMs) || Number.isNaN(targetMs) || targetMs < startMs) return "00:00"
  const totalSec = Math.floor((targetMs - startMs) / 1000)
  const hrs = Math.floor(totalSec / 3600)
  const mins = Math.floor((totalSec % 3600) / 60)
  const secs = totalSec % 60
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`
  }
  return `${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`
}

export type LiveTaskStatus = "planned" | "in_progress" | "on_hold" | "completed"
export type LiveProductStatus = "pending" | "in_progress" | "partial" | "completed"
export type DoLiveStage = "pending" | "active" | "paused" | "handover" | "on_hold" | "completed"

export function getDoLiveStage(task: {
  status: LiveTaskStatus | string
  handover_pending?: boolean | null
  loading_task_products?: Array<{ status: LiveProductStatus | string }>
}): DoLiveStage {
  if (task.status === "completed") return "completed"
  if (task.status === "on_hold") return "on_hold"
  if (task.handover_pending) return "handover"
  const products = task.loading_task_products ?? []
  if (products.some((p) => p.status === "in_progress")) return "active"
  if (
    task.status === "in_progress" ||
    products.some((p) => p.status === "completed" || p.status === "partial")
  ) {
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

  if (stage === "on_hold") {
    return {
      stage,
      label: "On Hold",
      pillClass: "bg-rose-600 text-white",
      softBadgeClass: "bg-rose-100 text-rose-800 border-rose-200",
      borderClass: "border-rose-300",
      cardBgClass: "bg-rose-50/40",
      dotClass: "bg-rose-500",
      progressBarClass: "bg-rose-500",
    }
  }

  if (stage === "handover") {
    return {
      stage,
      label: "Handover",
      pillClass: "bg-indigo-600 text-white",
      softBadgeClass: "bg-indigo-100 text-indigo-800 border-indigo-200",
      borderClass: "border-indigo-300",
      cardBgClass: "bg-indigo-50/40",
      dotClass: "bg-indigo-500 animate-pulse",
      progressBarClass: "bg-indigo-500",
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
  do_id: number | null
  product_id: number
  planned_quantity: number
  actual_quantity: number | null
  status: LiveProductStatus
  started_at: string | null
  completed_at: string | null
  sort_order: number
  etc_minutes: number | null
  delay_reason: string | null
  product: {
    id: number
    product_code: string
    name: string
    unit: string | null
    unit_weight: number | null
  } | null
}

export interface LiveDoChildDo {
  id: number
  do_id: number
  sort_order: number
  do_number: string
  physical_do_number: string | null
  vehicle_no: string | null
}

export interface LiveDoProductRun {
  id: number
  loading_task_id: number
  loading_task_product_id: number
  product_id: number
  supervisor_id: number
  supervisor_name: string | null
  team_session_id: number | null
  bay_number: string | null
  operational_date: string | null
  quantity_loaded: number
  status: "in_progress" | "closed"
  end_reason: "completed" | "handover" | "hold" | null
  started_at: string | null
  ended_at: string | null
}

export interface LiveDoTeamSession {
  id: number
  loading_task_id: number
  supervisor_id: number
  supervisor_name: string | null
  bay_number: string | null
  session_type: "initial" | "transfer_resume" | "hold_resume"
  loader_ids: number[]
  loader_names: string[]
  bopt_ids: number[]
  bopt_names: string[]
  started_at: string | null
  ended_at: string | null
  end_reason: "completed" | "handover" | "hold" | null
  is_active: boolean
}

export interface LiveDoEvent {
  id: number
  loading_task_id: number
  event_type: string
  actor_id: number | null
  actor_name: string | null
  from_supervisor_id: number | null
  from_supervisor_name: string | null
  to_supervisor_id: number | null
  to_supervisor_name: string | null
  team_session_id: number | null
  loading_task_product_id: number | null
  product_id: number | null
  product_name: string | null
  bay_number: string | null
  hold_reason: string | null
  quantity: number | null
  metadata: Record<string, unknown> | null
  created_at: string
}

export interface LiveDoTask {
  id: number
  do_id: number | null
  supervisor_id: number | null
  loading_date: string | null
  description: string | null
  bay_number: string | null
  truck_type: string | null
  invoice_signed: boolean
  invoice_signed_at: string | null
  invoice_signed_by: number | null
  unload_reason: string | null
  source_task_id: number | null
  planned_start_time: string | null
  planned_end_time: string | null
  started_at: string | null
  completed_at: string | null
  status: LiveTaskStatus
  task_type: "loading" | "unloading"
  is_active: boolean | null
  created_at: string | null
  hold_reason: string | null
  held_at: string | null
  held_by: number | null
  held_by_user: { id: number; name: string | null } | null
  handover_pending: boolean
  transferred_from_id: number | null
  transferred_from_user: { id: number; name: string | null } | null
  transferred_at: string | null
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
  dos: LiveDoChildDo[]
  loading_task_products: LiveDoProductItem[]
  team_sessions: LiveDoTeamSession[]
  product_runs: LiveDoProductRun[]
  events: LiveDoEvent[]
  linked_unloads?: Array<{
    id: number
    status: string
    unload_reason: string | null
    weight_tonnes: number
  }>
  linked_unloaded_tonnes?: number
  unloaded_by_product?: Record<number, number>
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
      do_id: p.do_id !== null && p.do_id !== undefined ? Number(p.do_id) : doMaster?.id ?? null,
      product_id: Number(p.product_id),
      planned_quantity: Number(p.planned_quantity) || 0,
      actual_quantity: p.actual_quantity !== null && p.actual_quantity !== undefined ? Number(p.actual_quantity) : null,
      status: ((p.status as string) || "pending") as LiveProductStatus,
      started_at: (p.started_at as string | null) ?? null,
      completed_at: (p.completed_at as string | null) ?? null,
      sort_order: Number(p.sort_order) || 0,
      etc_minutes: p.etc_minutes !== null && p.etc_minutes !== undefined ? Number(p.etc_minutes) : null,
      delay_reason: (p.delay_reason as string | null) ?? null,
      product: normalizeOne(
        p.product as LiveDoProductItem["product"] | Array<NonNullable<LiveDoProductItem["product"]>> | null,
      ),
    }))
    .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)

  const rawDos = (raw.loading_task_dos as Array<Record<string, unknown>> | null) ?? []
  let dos: LiveDoChildDo[] = rawDos
    .map((d) => {
      const dm = normalizeOne(
        d.do_master as
          | { id?: number; do_number?: string; physical_do_number?: string | null; vehicle_no?: string | null }
          | Array<{ id?: number; do_number?: string; physical_do_number?: string | null; vehicle_no?: string | null }>
          | null,
      )
      return {
        id: Number(d.id),
        do_id: Number(d.do_id ?? dm?.id ?? 0),
        sort_order: Number(d.sort_order) || 0,
        do_number: String(dm?.do_number ?? ""),
        physical_do_number: dm?.physical_do_number ?? null,
        vehicle_no: dm?.vehicle_no ?? null,
      }
    })
    .filter((d) => d.do_id > 0)
    .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)

  if (dos.length === 0 && doMaster) {
    dos = [
      {
        id: doMaster.id,
        do_id: doMaster.id,
        sort_order: 0,
        do_number: doMaster.do_number,
        physical_do_number: doMaster.physical_do_number,
        vehicle_no: doMaster.vehicle_no,
      },
    ]
  }

  const rawSessions = (raw.loading_task_team_sessions as Array<Record<string, unknown>> | null) ?? []
  const team_sessions: LiveDoTeamSession[] = rawSessions
    .map((s) => {
      const supUser = normalizeOne(
        s.supervisor as { id?: number; name?: string | null } | Array<{ id?: number; name?: string | null }> | null,
      )
      return {
        id: Number(s.id),
        loading_task_id: Number(s.loading_task_id),
        supervisor_id: Number(s.supervisor_id),
        supervisor_name: supUser?.name ?? null,
        bay_number: (s.bay_number as string | null) ?? null,
        session_type: ((s.session_type as string) || "initial") as LiveDoTeamSession["session_type"],
        loader_ids: Array.isArray(s.loader_ids) ? s.loader_ids.map(Number) : [],
        loader_names: Array.isArray(s.loader_names) ? s.loader_names.map(String) : [],
        bopt_ids: Array.isArray(s.bopt_ids) ? s.bopt_ids.map(Number) : [],
        bopt_names: Array.isArray(s.bopt_names) ? s.bopt_names.map(String) : [],
        started_at: (s.started_at as string | null) ?? null,
        ended_at: (s.ended_at as string | null) ?? null,
        end_reason: (s.end_reason as LiveDoTeamSession["end_reason"]) ?? null,
        is_active: s.is_active !== false,
      }
    })
    .sort((a, b) => a.id - b.id)

  const rawRuns = (raw.loading_task_product_runs as Array<Record<string, unknown>> | null) ?? []
  const product_runs: LiveDoProductRun[] = rawRuns
    .map((r) => {
      const supUser = normalizeOne(
        r.supervisor as { id?: number; name?: string | null } | Array<{ id?: number; name?: string | null }> | null,
      )
      return {
        id: Number(r.id),
        loading_task_id: Number(r.loading_task_id),
        loading_task_product_id: Number(r.loading_task_product_id),
        product_id: Number(r.product_id),
        supervisor_id: Number(r.supervisor_id),
        supervisor_name: supUser?.name ?? null,
        team_session_id: r.team_session_id !== null && r.team_session_id !== undefined ? Number(r.team_session_id) : null,
        bay_number: (r.bay_number as string | null) ?? null,
        operational_date: (r.operational_date as string | null) ?? null,
        quantity_loaded: Number(r.quantity_loaded) || 0,
        status: ((r.status as string) || "closed") as "in_progress" | "closed",
        end_reason: (r.end_reason as LiveDoProductRun["end_reason"]) ?? null,
        started_at: (r.started_at as string | null) ?? null,
        ended_at: (r.ended_at as string | null) ?? null,
      }
    })
    .sort((a, b) => a.id - b.id)

  const rawEvents = (raw.loading_task_events as Array<Record<string, unknown>> | null) ?? []
  const events: LiveDoEvent[] = rawEvents
    .filter((ev) => {
      const meta = ev.metadata as Record<string, unknown> | null | undefined
      return !meta?.incharge_type
    })
    .map((ev) => {
      const actor = normalizeOne(ev.actor as { name?: string | null } | Array<{ name?: string | null }> | null)
      const fromSup = normalizeOne(ev.from_supervisor as { name?: string | null } | Array<{ name?: string | null }> | null)
      const toSup = normalizeOne(ev.to_supervisor as { name?: string | null } | Array<{ name?: string | null }> | null)
      const prod = normalizeOne(ev.product as { name?: string | null } | Array<{ name?: string | null }> | null)
      return {
        id: Number(ev.id),
        loading_task_id: Number(ev.loading_task_id),
        event_type: String(ev.event_type ?? ""),
        actor_id: ev.actor_id !== null && ev.actor_id !== undefined ? Number(ev.actor_id) : null,
        actor_name: actor?.name ?? null,
        from_supervisor_id: ev.from_supervisor_id !== null && ev.from_supervisor_id !== undefined ? Number(ev.from_supervisor_id) : null,
        from_supervisor_name: fromSup?.name ?? null,
        to_supervisor_id: ev.to_supervisor_id !== null && ev.to_supervisor_id !== undefined ? Number(ev.to_supervisor_id) : null,
        to_supervisor_name: toSup?.name ?? null,
        team_session_id: ev.team_session_id !== null && ev.team_session_id !== undefined ? Number(ev.team_session_id) : null,
        loading_task_product_id:
          ev.loading_task_product_id !== null && ev.loading_task_product_id !== undefined
            ? Number(ev.loading_task_product_id)
            : null,
        product_id: ev.product_id !== null && ev.product_id !== undefined ? Number(ev.product_id) : null,
        product_name: prod?.name ?? null,
        bay_number: (ev.bay_number as string | null) ?? null,
        hold_reason: (ev.hold_reason as string | null) ?? null,
        quantity: ev.quantity !== null && ev.quantity !== undefined ? Number(ev.quantity) : null,
        metadata: (ev.metadata as Record<string, unknown> | null) ?? null,
        created_at: String(ev.created_at ?? ""),
      }
    })
    .sort((a, b) => a.id - b.id)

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
    truck_type: (raw.truck_type as string | null) ?? null,
    invoice_signed: Boolean(raw.invoice_signed),
    invoice_signed_at: (raw.invoice_signed_at as string | null) ?? null,
    invoice_signed_by:
      raw.invoice_signed_by !== null && raw.invoice_signed_by !== undefined ? Number(raw.invoice_signed_by) : null,
    unload_reason: (raw.unload_reason as string | null) ?? null,
    source_task_id:
      raw.source_task_id !== null && raw.source_task_id !== undefined ? Number(raw.source_task_id) : null,
    planned_start_time: (raw.planned_start_time as string | null) ?? null,
    planned_end_time: (raw.planned_end_time as string | null) ?? null,
    started_at: (raw.started_at as string | null) ?? null,
    completed_at: (raw.completed_at as string | null) ?? null,
    status: ((raw.status as string) || "completed") as LiveTaskStatus,
    task_type: inferredType,
    is_active: (raw.is_active as boolean | null) ?? null,
    created_at: (raw.created_at as string | null) ?? null,
    hold_reason: (raw.hold_reason as string | null) ?? null,
    held_at: (raw.held_at as string | null) ?? null,
    held_by: raw.held_by !== null && raw.held_by !== undefined ? Number(raw.held_by) : null,
    held_by_user: normalizeOne(
      raw.held_by_user as { id: number; name: string | null } | Array<{ id: number; name: string | null }> | null,
    ),
    handover_pending: Boolean(raw.handover_pending),
    transferred_from_id:
      raw.transferred_from_id !== null && raw.transferred_from_id !== undefined
        ? Number(raw.transferred_from_id)
        : null,
    transferred_from_user: normalizeOne(
      raw.transferred_from_user as
        | { id: number; name: string | null }
        | Array<{ id: number; name: string | null }>
        | null,
    ),
    transferred_at: (raw.transferred_at as string | null) ?? null,
    do_master: doMaster,
    dos,
    users: normalizeOne(raw.users as { id: number; name: string | null } | Array<{ id: number; name: string | null }> | null),
    loading_task_assignments,
    loading_task_bopt_assignments,
    loading_task_products,
    team_sessions,
    product_runs,
    events,
    linked_unloads: Array.isArray(raw.linked_unloads)
      ? (raw.linked_unloads as Array<Record<string, unknown>>).map((u) => ({
          id: Number(u.id),
          status: String(u.status ?? "planned"),
          unload_reason: (u.unload_reason as string | null) ?? null,
          weight_tonnes: Number(u.weight_tonnes) || 0,
        }))
      : undefined,
    linked_unloaded_tonnes:
      raw.linked_unloaded_tonnes !== undefined && raw.linked_unloaded_tonnes !== null
        ? Number(raw.linked_unloaded_tonnes) || 0
        : undefined,
    unloaded_by_product:
      raw.unloaded_by_product && typeof raw.unloaded_by_product === "object"
        ? (raw.unloaded_by_product as Record<number, number>)
        : undefined,
  }
}

/** Computes cumulative loaded quantity and remaining quantity for a DO product item. */
export function getProductProgress(
  item: Pick<LiveDoProductItem, "id" | "planned_quantity" | "actual_quantity" | "status">,
  runs: LiveDoProductRun[] = [],
) {
  const closedRuns = runs.filter((r) => r.loading_task_product_id === item.id && r.status === "closed")
  const loadedQty =
    closedRuns.length > 0
      ? closedRuns.reduce((sum, r) => sum + (Number(r.quantity_loaded) || 0), 0)
      : item.status === "completed"
        ? Number(item.actual_quantity ?? item.planned_quantity) || 0
        : item.status === "partial"
          ? Number(item.actual_quantity) || 0
          : 0
  const remainingQty = Math.max(0, (Number(item.planned_quantity) || 0) - loadedQty)
  return { loadedQty, remainingQty, closedRuns }
}

/** Splits closed product runs into locked prior-shift quantity vs editable current-supervisor quantity. */
export function getProductRunBreakdownForOwner(
  item: Pick<LiveDoProductItem, "id" | "planned_quantity" | "actual_quantity">,
  runs: LiveDoProductRun[] = [],
  currentOwnerId: number | null,
) {
  const closedRuns = runs.filter((r) => r.loading_task_product_id === item.id && r.status === "closed")
  if (closedRuns.length === 0) {
    const qty = Number(item.actual_quantity ?? item.planned_quantity) || 0
    return { lockedPriorQty: 0, editableOwnerQty: qty, totalQty: qty, hasPriorLocked: false }
  }
  const hasMultipleSupervisors = new Set(closedRuns.map((r) => r.supervisor_id)).size > 1
  if (!hasMultipleSupervisors || !currentOwnerId) {
    const total = closedRuns.reduce((sum, r) => sum + (Number(r.quantity_loaded) || 0), 0)
    return { lockedPriorQty: 0, editableOwnerQty: total, totalQty: total, hasPriorLocked: false }
  }
  let lockedPriorQty = 0
  let editableOwnerQty = 0
  // Lock runs from previous supervisors (plus any non-final runs if same supervisor returned later)
  const lastRun = closedRuns[closedRuns.length - 1]
  for (const run of closedRuns) {
    if (run.supervisor_id !== currentOwnerId || run.id !== lastRun.id) {
      lockedPriorQty += Number(run.quantity_loaded) || 0
    } else {
      editableOwnerQty += Number(run.quantity_loaded) || 0
    }
  }
  return {
    lockedPriorQty,
    editableOwnerQty,
    totalQty: lockedPriorQty + editableOwnerQty,
    hasPriorLocked: lockedPriorQty > 0,
  }
}

export function getTaskVehicleNo(task: Pick<LiveDoTask, "do_master" | "description">): string {
  return task.do_master?.vehicle_no || task.description?.replace(/^UNLOADING:/, "") || "N/A"
}

/** Returns UI-visible DO numbers (strictly Physical DO Numbers; hides internal DF-... sequences). */
export function getTaskDoNumbers(task: Pick<LiveDoTask, "do_master" | "dos">): string[] {
  const pickVisible = (phys?: string | null, sys?: string | null): string | null => {
    const p = phys?.trim()
    if (p) return p
    const s = sys?.trim()
    if (s && !s.startsWith("DF-")) return s
    return null
  }
  const nums: string[] = []
  const seen = new Set<string>()
  for (const d of task.dos ?? []) {
    const vis = pickVisible(d.physical_do_number, d.do_number)
    if (vis && !seen.has(vis)) {
      seen.add(vis)
      nums.push(vis)
    }
  }
  const masterVis = pickVisible(task.do_master?.physical_do_number, task.do_master?.do_number)
  if (masterVis && !seen.has(masterVis)) {
    nums.push(masterVis)
  }
  return nums
}

/** Matches a truck task against a search query by vehicle, bay, supervisor, truck type, or any Physical DO number. */
export function taskMatchesSearch(task: LiveDoTask, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const qNoSpace = q.replace(/\s+/g, "")
  const veh = getTaskVehicleNo(task).toLowerCase()
  if (veh.includes(q) || veh.replace(/\s+/g, "").includes(qNoSpace)) return true
  if ((task.bay_number ?? "").toLowerCase().includes(q)) return true
  if ((task.users?.name ?? "").toLowerCase().includes(q)) return true
  if ((task.truck_type ?? "").toLowerCase().includes(q)) return true
  if (
    getTaskDoNumbers(task).some((n) => {
      const nl = n.toLowerCase()
      return nl.includes(q) || nl.replace(/\s+/g, "").includes(qNoSpace)
    })
  ) {
    return true
  }
  return false
}

/** Computes total planned tonnage, loaded tonnage, and completion percentage for a DO task. */
export function computeTaskTonnage(task: LiveDoTask) {
  let totalT = 0
  let loadedT = 0
  for (const p of task.loading_task_products) {
    const uw = Number(p.product?.unit_weight) || 0
    const plannedKg = (Number(p.planned_quantity) || 0) * uw
    totalT += plannedKg / 1000
    const { loadedQty } = getProductProgress(p, task.product_runs)
    loadedT += (loadedQty * uw) / 1000
  }
  const pct = totalT > 0
    ? Math.min(100, Math.round((loadedT / totalT) * 100))
    : task.loading_task_products.length > 0
      ? Math.round(
          (task.loading_task_products.filter((p) => p.status === "completed").length /
            task.loading_task_products.length) *
            100,
        )
      : 0
  return { totalT, loadedT, pct }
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

export interface ChildDoSummary {
  index: number
  do_id: number
  do_number: string
  totalCount: number
  doneCount: number
  inProgressCount: number
  partialCount: number
  totalT: number
  loadedT: number
  stage: "completed" | "active" | "partial" | "pending"
}

/** Per-DO breakdown for multi-DO parent trucks (used in execution collapsibles and live previews). */
export function getChildDoSummaries(task: LiveDoTask): ChildDoSummary[] {
  if (!task.dos || task.dos.length === 0) return []
  return task.dos.map((childDo, idx) => {
    const items = task.loading_task_products.filter((p) => p.do_id === childDo.do_id)
    const totalCount = items.length
    const doneCount = items.filter((p) => p.status === "completed").length
    const inProgressCount = items.filter((p) => p.status === "in_progress").length
    const partialCount = items.filter((p) => p.status === "partial").length
    let totalT = 0
    let loadedT = 0
    for (const p of items) {
      const uw = Number(p.product?.unit_weight) || 0
      totalT += ((Number(p.planned_quantity) || 0) * uw) / 1000
      loadedT += ((Number(p.actual_quantity ?? (p.status === "completed" ? p.planned_quantity : 0)) || 0) * uw) / 1000
    }
    const stage: ChildDoSummary["stage"] =
      totalCount > 0 && doneCount === totalCount
        ? "completed"
        : inProgressCount > 0
          ? "active"
          : partialCount > 0 || (doneCount > 0 && doneCount < totalCount)
            ? "partial"
            : "pending"

    const displayNum =
      childDo.physical_do_number?.trim() ||
      (!childDo.do_number.startsWith("DF-") ? childDo.do_number : `DO ${idx + 1}`)

    return {
      index: idx + 1,
      do_id: childDo.do_id,
      do_number: displayNum,
      totalCount,
      doneCount,
      inProgressCount,
      partialCount,
      totalT,
      loadedT,
      stage,
    }
  })
}

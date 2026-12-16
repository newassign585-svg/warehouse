import { NextRequest, NextResponse } from "next/server"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { getOperationalDate } from "@/lib/utils"
import { isEtcExceeded } from "@/lib/reason-masters"

export interface AuthenticatedDbUser {
  id: number
  auth_id: string
  name: string | null
  role: string
  is_active: boolean
}

export function getAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY")
  }
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export function normalizeRole(dbRole: string | null | undefined): string {
  switch ((dbRole ?? "").trim()) {
    case "ReadOnly":
    case "viewer":
      return "viewer"
    case "Loading SV":
    case "loading_supervisor":
      return "loading_supervisor"
    case "DO Supervisor":
    case "do_supervisor":
      return "do_supervisor"
    case "Warehouse Incharge":
    case "warehouse_incharge":
      return "warehouse_incharge"
    case "Loader":
    case "loader":
      return "loader"
    case "Admin":
    case "admin":
      return "admin"
    default:
      return (dbRole ?? "").trim().toLowerCase()
  }
}

export async function getAuthenticatedDbUser(
  req: NextRequest,
  adminClient: SupabaseClient,
): Promise<{ user: AuthenticatedDbUser | null; error?: NextResponse }> {
  const cookieToken = req.cookies.get("auth-token")?.value
  const authHeader = req.headers.get("authorization")
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null
  const token = bearerToken || (cookieToken ? decodeURIComponent(cookieToken) : null)

  let authId: string | null = null

  if (token) {
    const { data, error } = await adminClient.auth.getUser(token)
    if (!error && data?.user) {
      authId = data.user.id
    }
  }

  // Fallback to auth-user cookie only if auth-session is valid & unexpired
  if (!authId) {
    try {
      const userRaw = req.cookies.get("auth-user")?.value
      const sessionRaw = req.cookies.get("auth-session")?.value
      if (userRaw && sessionRaw) {
        const parsedSession = JSON.parse(decodeURIComponent(sessionRaw))
        const parsedUser = JSON.parse(decodeURIComponent(userRaw))
        if (
          parsedSession?.expires_at &&
          Number(parsedSession.expires_at) > Math.floor(Date.now() / 1000) &&
          (parsedUser?.authId || parsedUser?.id)
        ) {
          authId = String(parsedUser.authId || parsedUser.id)
        }
      }
    } catch {
      authId = null
    }
  }

  if (!authId) {
    return {
      user: null,
      error: NextResponse.json({ error: "Unauthorized — please log in again" }, { status: 401 }),
    }
  }

  const { data: dbUser, error: userErr } = await adminClient
    .from("users")
    .select("id, auth_id, name, role, is_active")
    .eq("auth_id", authId)
    .single()

  if (userErr || !dbUser) {
    return {
      user: null,
      error: NextResponse.json({ error: "User profile not found" }, { status: 403 }),
    }
  }

  return {
    user: {
      id: Number(dbUser.id),
      auth_id: String(dbUser.auth_id),
      name: dbUser.name ?? null,
      role: normalizeRole(dbUser.role),
      is_active: dbUser.is_active !== false,
    },
  }
}

export function canManageDoTask(role: string): boolean {
  return role === "loading_supervisor" || role === "admin" || role === "warehouse_incharge"
}

export function canCreateDoTask(role: string): boolean {
  return role === "do_supervisor" || role === "admin" || role === "warehouse_incharge"
}

/**
 * Generates the next sequential Auto DO Number in `DF-YYYYMMDD-NNN` format
 * for the current IST date (e.g. `DF-20261204-001`).
 */
export async function generateNextAutoDoNumber(adminClient: SupabaseClient): Promise<string> {
  const { istDate } = getNowISTParts()
  const compactDate = istDate.replace(/-/g, "")
  const prefix = `DF-${compactDate}-`

  const { data } = await adminClient
    .from("do_master")
    .select("do_number")
    .like("do_number", `${prefix}%`)
    .order("id", { ascending: false })
    .limit(50)

  let maxSeq = 0
  for (const row of data ?? []) {
    const numStr = String(row.do_number ?? "")
    if (!numStr.startsWith(prefix)) continue
    const suffix = numStr.slice(prefix.length)
    const parsed = parseInt(suffix, 10)
    if (!Number.isNaN(parsed) && parsed > maxSeq) {
      maxSeq = parsed
    }
  }

  return `${prefix}${String(maxSeq + 1).padStart(3, "0")}`
}

/**
 * Returns IST calendar date ("YYYY-MM-DD"), IST time ("HH:MM"),
 * naive IST timestamp ("YYYY-MM-DDTHH:MM:SS"), operational date, and UTC ISO string.
 */
export function getNowISTParts(now = new Date()) {
  const istStr = now.toLocaleString("en-CA", {
    timeZone: "Asia/Kolkata",
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  })
  const [datePart, rawTimePart = "00:00:00"] = istStr.split(", ")
  const timePart = rawTimePart.replace(/^24:/, "00:")
  const hhmm = timePart.slice(0, 5)
  return {
    utcIso: now.toISOString(),
    istDate: datePart,
    istTimeHHMM: hhmm,
    istNaiveIso: `${datePart}T${timePart}`,
    operationalDate: getOperationalDate(datePart, hhmm),
  }
}

/** Shared Supabase projection for live & detailed DO task queries. */
export const DO_TASK_FULL_SELECT = `
  id,
  do_id,
  supervisor_id,
  created_by,
  loading_date,
  description,
  bay_number,
  truck_type,
  invoice_signed,
  invoice_signed_at,
  invoice_signed_by,
  unload_reason,
  source_task_id,
  planned_start_time,
  planned_end_time,
  started_at,
  completed_at,
  status,
  task_type,
  is_active,
  shift_id,
  created_at,
  hold_reason,
  held_at,
  held_by,
  handover_pending,
  transferred_from_id,
  transferred_at,
  do_master:do_id (
    id,
    do_number,
    physical_do_number,
    do_date,
    vehicle_no,
    client:client_id ( id, name ),
    transporter:transporter_id ( id, name )
  ),
  users:supervisor_id ( id, name ),
  created_by_user:created_by ( id, name ),
  held_by_user:held_by ( id, name ),
  transferred_from_user:transferred_from_id ( id, name ),
  loading_task_assignments (
    id,
    loader_id,
    status,
    loaders:loader_id ( id, name, status )
  ),
  loading_task_bopt_assignments (
    bopt_id,
    bopts:bopt_id ( id, name )
  ),
  loading_task_dos (
    id,
    do_id,
    sort_order,
    do_master:do_id (
      id,
      do_number,
      physical_do_number,
      do_date,
      vehicle_no
    )
  ),
  loading_task_products (
    id,
    do_id,
    product_id,
    planned_quantity,
    actual_quantity,
    status,
    started_at,
    completed_at,
    sort_order,
    etc_minutes,
    delay_reason,
    product:product_id ( id, product_code, name, unit, unit_weight )
  ),
  loading_task_team_sessions (
    id,
    loading_task_id,
    supervisor_id,
    bay_number,
    session_type,
    loader_ids,
    loader_names,
    bopt_ids,
    bopt_names,
    started_at,
    ended_at,
    end_reason,
    is_active,
    supervisor:supervisor_id ( id, name )
  ),
  loading_task_product_runs (
    id,
    loading_task_id,
    loading_task_product_id,
    product_id,
    supervisor_id,
    team_session_id,
    bay_number,
    operational_date,
    quantity_loaded,
    status,
    end_reason,
    started_at,
    ended_at,
    supervisor:supervisor_id ( id, name )
  ),
  loading_task_events (
    id,
    loading_task_id,
    event_type,
    actor_id,
    from_supervisor_id,
    to_supervisor_id,
    team_session_id,
    loading_task_product_id,
    product_id,
    bay_number,
    hold_reason,
    quantity,
    metadata,
    created_at,
    actor:actor_id ( name ),
    from_supervisor:from_supervisor_id ( name ),
    to_supervisor:to_supervisor_id ( name ),
    product:product_id ( name )
  )
`

/** Checks whether another in_progress DO occupies the given bay. */
export async function checkBayConflict(
  adminClient: SupabaseClient,
  bayNumber: string | null,
  excludeTaskId: number,
): Promise<{ id: number; do_number: string | null; vehicle_no: string | null; message: string } | null> {
  if (!bayNumber) return null
  const { data: bayBusy } = await adminClient
    .from("loading_tasks")
    .select("id, description, do_master:do_id ( do_number, vehicle_no )")
    .eq("bay_number", bayNumber)
    .eq("status", "in_progress")
    .neq("id", excludeTaskId)
    .limit(1)

  if (!bayBusy || bayBusy.length === 0) return null
  const activeDo = bayBusy[0] as unknown as {
    id: number
    description: string | null
    do_master: { do_number?: string; vehicle_no?: string } | { do_number?: string; vehicle_no?: string }[] | null
  }
  const doObj = Array.isArray(activeDo.do_master) ? activeDo.do_master[0] : activeDo.do_master
  const label = doObj?.do_number ? `DO ${doObj.do_number}` : (activeDo.description || `Task #${activeDo.id}`)
  return {
    id: activeDo.id,
    do_number: doObj?.do_number ?? null,
    vehicle_no: doObj?.vehicle_no ?? activeDo.description?.replace(/^UNLOADING:/, "") ?? null,
    message: `Bay ${bayNumber} is currently busy with ${label}. Complete or hold it before using this bay.`,
  }
}

/** Appends a chronological DO lifecycle event for Spectator timeline & audit history. */
export async function recordTaskEvent(
  adminClient: SupabaseClient,
  input: {
    loadingTaskId: number
    eventType:
      | "created"
      | "started"
      | "product_started"
      | "product_partial_ended"
      | "product_completed"
      | "held"
      | "resumed"
      | "transferred"
      | "bay_changed"
      | "completed"
      | "invoice_signed"
    actorId?: number | null
    fromSupervisorId?: number | null
    toSupervisorId?: number | null
    teamSessionId?: number | null
    loadingTaskProductId?: number | null
    productId?: number | null
    bayNumber?: string | null
    holdReason?: string | null
    quantity?: number | null
    metadata?: Record<string, unknown> | null
    createdAt?: string
  },
) {
  await adminClient.from("loading_task_events").insert([
    {
      loading_task_id: input.loadingTaskId,
      event_type: input.eventType,
      actor_id: input.actorId ?? null,
      from_supervisor_id: input.fromSupervisorId ?? null,
      to_supervisor_id: input.toSupervisorId ?? null,
      team_session_id: input.teamSessionId ?? null,
      loading_task_product_id: input.loadingTaskProductId ?? null,
      product_id: input.productId ?? null,
      bay_number: input.bayNumber ?? null,
      hold_reason: input.holdReason ?? null,
      quantity: input.quantity ?? null,
      metadata: input.metadata ?? null,
      ...(input.createdAt ? { created_at: input.createdAt } : {}),
    },
  ])
}

/** Frees all loaders currently locked onto this task. */
export async function releaseTaskLoaders(
  adminClient: SupabaseClient,
  taskId: number,
  nowUtcIso: string,
) {
  const { data: assignments } = await adminClient
    .from("loading_task_assignments")
    .select("loader_id")
    .eq("loading_task_id", taskId)

  const loaderIds = (assignments ?? []).map((a) => Number(a.loader_id)).filter(Boolean)

  await adminClient
    .from("loading_task_assignments")
    .update({ status: "completed", unassigned_at: nowUtcIso })
    .eq("loading_task_id", taskId)

  if (loaderIds.length > 0) {
    await adminClient
      .from("loaders")
      .update({ status: "available", current_task_id: null })
      .in("id", loaderIds)
      .eq("current_task_id", taskId)
  }
}

/** Closes any currently active team session on the task. */
export async function closeActiveTeamSession(
  adminClient: SupabaseClient,
  taskId: number,
  endReason: "completed" | "handover" | "hold",
  nowUtcIso: string,
) {
  await adminClient
    .from("loading_task_team_sessions")
    .update({
      is_active: false,
      ended_at: nowUtcIso,
      end_reason: endReason,
    })
    .eq("loading_task_id", taskId)
    .eq("is_active", true)
}

/** Returns the active team session id for a task, if present. */
export async function getActiveTeamSessionId(
  adminClient: SupabaseClient,
  taskId: number,
): Promise<number | null> {
  const { data } = await adminClient
    .from("loading_task_team_sessions")
    .select("id")
    .eq("loading_task_id", taskId)
    .eq("is_active", true)
    .order("id", { ascending: false })
    .limit(1)
  return data && data.length > 0 ? Number(data[0].id) : null
}

/** Creates a team session snapshot and syncs active loader/BOPT assignments for the task. */
export async function createTeamSessionAndSyncAssignments(
  adminClient: SupabaseClient,
  input: {
    taskId: number
    supervisorId: number
    bayNumber: string | null
    sessionType: "initial" | "transfer_resume" | "hold_resume"
    loaderIds: number[]
    boptIds: number[]
    lockLoaders: boolean
    nowUtcIso: string
  },
): Promise<number> {
  const { loaderIds, boptIds, taskId } = input

  const [{ data: loaderRows }, { data: boptRows }] = await Promise.all([
    loaderIds.length > 0
      ? adminClient.from("loaders").select("id, name").in("id", loaderIds)
      : Promise.resolve({ data: [] as Array<{ id: number; name: string }> }),
    boptIds.length > 0
      ? adminClient.from("bopts").select("id, name").in("id", boptIds)
      : Promise.resolve({ data: [] as Array<{ id: number; name: string }> }),
  ])

  const loaderNameMap = new Map((loaderRows ?? []).map((r) => [Number(r.id), String(r.name)]))
  const boptNameMap = new Map((boptRows ?? []).map((r) => [Number(r.id), String(r.name)]))

  const { data: sessionRow, error: sessErr } = await adminClient
    .from("loading_task_team_sessions")
    .insert([
      {
        loading_task_id: taskId,
        supervisor_id: input.supervisorId,
        bay_number: input.bayNumber,
        session_type: input.sessionType,
        loader_ids: loaderIds,
        loader_names: loaderIds.map((id) => loaderNameMap.get(id) ?? `Loader #${id}`),
        bopt_ids: boptIds,
        bopt_names: boptIds.map((id) => boptNameMap.get(id) ?? `BOPT #${id}`),
        started_at: input.nowUtcIso,
        is_active: true,
      },
    ])
    .select("id")
    .single()

  if (sessErr || !sessionRow) {
    throw new Error(sessErr?.message || "Failed to create team session")
  }

  // Replace current active loader & BOPT rows (history stays permanently in loading_task_team_sessions)
  await adminClient.from("loading_task_assignments").delete().eq("loading_task_id", taskId)
  if (loaderIds.length > 0) {
    const { error: assignErr } = await adminClient.from("loading_task_assignments").insert(
      loaderIds.map((lid) => ({
        loading_task_id: taskId,
        loader_id: lid,
        status: input.lockLoaders ? "active" : "paused",
        ...(input.lockLoaders ? { assigned_at: input.nowUtcIso } : {}),
      })),
    )
    if (assignErr) throw new Error(assignErr.message)

    if (input.lockLoaders) {
      await adminClient
        .from("loaders")
        .update({ status: "busy", current_task_id: taskId })
        .in("id", loaderIds)
    }
  }

  await adminClient.from("loading_task_bopt_assignments").delete().eq("loading_task_id", taskId)
  if (boptIds.length > 0) {
    const { error: boptErr } = await adminClient.from("loading_task_bopt_assignments").insert(
      boptIds.map((bid) => ({
        loading_task_id: taskId,
        bopt_id: bid,
      })),
    )
    if (boptErr) throw new Error(boptErr.message)
  }

  return Number(sessionRow.id)
}

/**
 * Closes any currently open (in_progress) product run & updates parent loading_task_products progress.
 * Shared across product stop (completed/partial), DO hold, and DO shift transfer.
 */
export async function closeActiveProductRun(
  adminClient: SupabaseClient,
  input: {
    taskId: number
    itemId: number
    actorUserId: number
    ownerSupervisorId: number
    bayNumber: string | null
    quantityLoaded: number
    endReason: "completed" | "handover" | "hold"
    now: ReturnType<typeof getNowISTParts>
  },
) {
  const { data: item, error: itemErr } = await adminClient
    .from("loading_task_products")
    .select("id, product_id, planned_quantity, actual_quantity, status, started_at")
    .eq("id", input.itemId)
    .eq("loading_task_id", input.taskId)
    .single()

  if (itemErr || !item) {
    throw new Error("Active product item not found on this task")
  }

  const { data: openRuns } = await adminClient
    .from("loading_task_product_runs")
    .select("id, started_at, supervisor_id, team_session_id, operational_date")
    .eq("loading_task_id", input.taskId)
    .eq("loading_task_product_id", input.itemId)
    .eq("status", "in_progress")
    .limit(1)

  if (openRuns && openRuns.length > 0) {
    const run = openRuns[0]
    const { error: runUpdErr } = await adminClient
      .from("loading_task_product_runs")
      .update({
        quantity_loaded: input.quantityLoaded,
        status: "closed",
        end_reason: input.endReason,
        ended_at: input.now.utcIso,
      })
      .eq("id", run.id)
    if (runUpdErr) throw new Error(runUpdErr.message)
  } else {
    // Fallback if product was already started before runs table existed
    const activeSessId = await getActiveTeamSessionId(adminClient, input.taskId)
    await adminClient.from("loading_task_product_runs").insert([
      {
        loading_task_id: input.taskId,
        loading_task_product_id: input.itemId,
        product_id: item.product_id,
        supervisor_id: input.ownerSupervisorId,
        team_session_id: activeSessId,
        bay_number: input.bayNumber,
        operational_date: input.now.operationalDate,
        quantity_loaded: input.quantityLoaded,
        status: "closed",
        end_reason: input.endReason,
        started_at: item.started_at ?? input.now.utcIso,
        ended_at: input.now.utcIso,
      },
    ])
  }

  // Re-sum closed runs so cumulative actual_quantity stays exact
  const { data: allClosedRuns } = await adminClient
    .from("loading_task_product_runs")
    .select("quantity_loaded")
    .eq("loading_task_product_id", input.itemId)
    .eq("status", "closed")

  const totalLoadedSoFar = (allClosedRuns ?? []).reduce(
    (sum, r) => sum + (Number(r.quantity_loaded) || 0),
    0,
  )
  const plannedQty = Number(item.planned_quantity) || 0

  let nextStatus: "pending" | "partial" | "completed"
  if (input.endReason === "completed" || (plannedQty > 0 && totalLoadedSoFar >= plannedQty)) {
    nextStatus = "completed"
  } else if (totalLoadedSoFar > 0) {
    nextStatus = "partial"
  } else {
    // Zero loaded before holding/transferring: keep partial if prior runs exist, else pending
    nextStatus = (allClosedRuns ?? []).length > 1 ? "partial" : "pending"
  }

  const { error: prodUpdErr } = await adminClient
    .from("loading_task_products")
    .update({
      status: nextStatus,
      actual_quantity: totalLoadedSoFar > 0 || nextStatus === "completed" ? totalLoadedSoFar : null,
      completed_at: nextStatus === "completed" ? input.now.utcIso : null,
      ended_by: input.actorUserId,
    })
    .eq("id", input.itemId)
    .eq("loading_task_id", input.taskId)

  if (prodUpdErr) throw new Error(prodUpdErr.message)

  await recordTaskEvent(adminClient, {
    loadingTaskId: input.taskId,
    eventType: nextStatus === "completed" ? "product_completed" : "product_partial_ended",
    actorId: input.actorUserId,
    loadingTaskProductId: input.itemId,
    productId: Number(item.product_id),
    bayNumber: input.bayNumber,
    quantity: input.quantityLoaded,
    metadata: { end_reason: input.endReason, cumulative_loaded: totalLoadedSoFar },
    createdAt: input.now.utcIso,
  })

  return {
    nextStatus,
    totalLoadedSoFar,
    remainingQty: Math.max(0, plannedQty - totalLoadedSoFar),
    productId: Number(item.product_id),
  }
}

/**
 * Marks a task and its assigned loaders active if the task is still in `planned` state.
 * Shared by both `/start` and product `start` (auto-start convenience).
 */
export async function activateTaskAndLockResources(
  adminClient: SupabaseClient,
  taskId: number,
  bayNumber: string | null,
  actorUserId?: number | null,
) {
  const conflict = await checkBayConflict(adminClient, bayNumber, taskId)
  if (conflict) {
    return { conflictError: conflict.message }
  }

  const now = getNowISTParts()

  const { error: taskUpdateErr } = await adminClient
    .from("loading_tasks")
    .update({
      status: "in_progress",
      is_active: true,
      started_at: now.utcIso,
      planned_start_time: now.istNaiveIso,
      loading_date: now.operationalDate,
    })
    .eq("id", taskId)

  if (taskUpdateErr) {
    if (taskUpdateErr.code === "23505") {
      return {
        conflictError: `Bay ${bayNumber ?? ""} already has an active DO in progress.`,
      }
    }
    throw new Error(taskUpdateErr.message)
  }

  const { data: assignments } = await adminClient
    .from("loading_task_assignments")
    .select("loader_id")
    .eq("loading_task_id", taskId)

  const loaderIds = (assignments ?? []).map((a) => Number(a.loader_id)).filter(Boolean)

  await adminClient
    .from("loading_task_assignments")
    .update({ status: "active", assigned_at: now.utcIso })
    .eq("loading_task_id", taskId)

  if (loaderIds.length > 0) {
    await adminClient
      .from("loaders")
      .update({ status: "busy", current_task_id: taskId })
      .in("id", loaderIds)
  }

  await recordTaskEvent(adminClient, {
    loadingTaskId: taskId,
    eventType: "started",
    actorId: actorUserId ?? null,
    bayNumber,
    createdAt: now.utcIso,
  })

  return { now }
}

/**
 * Checks whether any completed product on the task exceeded ETC (+ grace period)
 * without a recorded delay reason. Used to enforce delay capture before starting
 * the next product or completing the DO.
 */
export async function findProductMissingDelayReason(
  adminClient: SupabaseClient,
  taskId: number,
): Promise<{
  itemId: number
  productName: string
  elapsedMin: number
  etcMin: number
} | null> {
  const { data: items } = await adminClient
    .from("loading_task_products")
    .select("id, product_id, status, started_at, completed_at, etc_minutes, delay_reason, product:product_id ( name )")
    .eq("loading_task_id", taskId)
    .eq("status", "completed")
    .order("sort_order", { ascending: true })

  for (const row of items ?? []) {
    if (row.delay_reason && String(row.delay_reason).trim()) continue
    const etcMin = row.etc_minutes !== null && row.etc_minutes !== undefined ? Number(row.etc_minutes) : 0
    if (!etcMin || etcMin <= 0 || !row.started_at || !row.completed_at) continue

    const cIso = String(row.completed_at)
    const cMs = new Date(cIso.includes("+") || cIso.endsWith("Z") ? cIso : `${cIso}Z`).getTime()
    if (Number.isNaN(cMs)) continue

    const check = isEtcExceeded(String(row.started_at), etcMin, cMs)
    if (check.exceeded) {
      const prodRaw = row.product as { name?: string } | { name?: string }[] | null
      const prodName = (Array.isArray(prodRaw) ? prodRaw[0]?.name : prodRaw?.name) || `Product #${row.product_id}`
      return {
        itemId: Number(row.id),
        productName: prodName,
        elapsedMin: Math.round(check.elapsedMin),
        etcMin: Math.round(etcMin),
      }
    }
  }
  return null
}

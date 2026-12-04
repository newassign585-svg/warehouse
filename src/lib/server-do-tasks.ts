import { NextRequest, NextResponse } from "next/server"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { getOperationalDate } from "@/lib/utils"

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

/**
 * Marks a task and its assigned loaders active if the task is still in `planned` state.
 * Shared by both `/start` and product `start` (auto-start convenience).
 */
export async function activateTaskAndLockResources(
  adminClient: SupabaseClient,
  taskId: number,
  bayNumber: string | null,
) {
  if (bayNumber) {
    const { data: bayBusy } = await adminClient
      .from("loading_tasks")
      .select("id, description, do_master:do_id ( do_number )")
      .eq("bay_number", bayNumber)
      .eq("status", "in_progress")
      .neq("id", taskId)
      .limit(1)

    if (bayBusy && bayBusy.length > 0) {
      const activeDo = bayBusy[0] as unknown as {
        id: number
        description: string | null
        do_master: { do_number: string } | { do_number: string }[] | null
      }
      const doObj = Array.isArray(activeDo.do_master) ? activeDo.do_master[0] : activeDo.do_master
      const label = doObj?.do_number ? `DO ${doObj.do_number}` : (activeDo.description || `Task #${activeDo.id}`)
      return {
        conflictError: `Bay ${bayNumber} is currently busy with ${label}. Complete it before starting another DO on this bay.`,
      }
    }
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

  return { now }
}

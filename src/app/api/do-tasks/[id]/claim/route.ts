import { NextRequest, NextResponse } from "next/server"
import {
  getAdminClient,
  getAuthenticatedDbUser,
  canManageDoTask,
  checkBayConflict,
  createTeamSessionAndSyncAssignments,
  recordTaskEvent,
  getNowISTParts,
} from "@/lib/server-do-tasks"

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params
    const taskId = Number(id)
    if (!id || Number.isNaN(taskId)) {
      return NextResponse.json({ error: "Invalid task ID" }, { status: 400 })
    }

    const adminClient = getAdminClient()
    const { user, error: authErr } = await getAuthenticatedDbUser(req, adminClient)
    if (authErr || !user) return authErr!

    if (!canManageDoTask(user.role)) {
      return NextResponse.json(
        { error: "Forbidden — only loading supervisors or admins can claim DOs" },
        { status: 403 },
      )
    }

    const { data: task, error: fetchErr } = await adminClient
      .from("loading_tasks")
      .select("id, supervisor_id, status, started_at, planned_start_time")
      .eq("id", taskId)
      .single()

    if (fetchErr || !task) {
      return NextResponse.json({ error: "DO task not found" }, { status: 404 })
    }

    if (task.supervisor_id !== null || task.status !== "planned") {
      return NextResponse.json(
        { error: "This DO has already been claimed by another supervisor" },
        { status: 409 },
      )
    }

    let body: { bayNumber?: string; loaderIds?: number[]; boptIds?: number[] } = {}
    try {
      body = await req.json()
    } catch {
      body = {}
    }

    const bayNumber = String(body.bayNumber ?? "").trim()
    const loaderIds = Array.isArray(body.loaderIds)
      ? Array.from(new Set(body.loaderIds.map(Number).filter((n) => Number.isFinite(n) && n > 0)))
      : []
    const boptIds = Array.isArray(body.boptIds)
      ? Array.from(new Set(body.boptIds.map(Number).filter((n) => Number.isFinite(n) && n > 0)))
      : []

    if (!bayNumber) {
      return NextResponse.json({ error: "Please select a Bay" }, { status: 400 })
    }
    if (loaderIds.length === 0) {
      return NextResponse.json({ error: "Select at least one Loader" }, { status: 400 })
    }
    if (boptIds.length === 0) {
      return NextResponse.json({ error: "Select at least one BOPT operator" }, { status: 400 })
    }

    const conflict = await checkBayConflict(adminClient, bayNumber, taskId)
    if (conflict) {
      return NextResponse.json({ error: conflict.message }, { status: 409 })
    }

    const { data: busyLoaders } = await adminClient
      .from("loaders")
      .select("id, name, status, current_task_id")
      .in("id", loaderIds)

    const conflicting = (busyLoaders ?? []).filter(
      (l) => (l.status !== "available" || l.current_task_id !== null) && l.current_task_id !== taskId,
    )
    if (conflicting.length > 0) {
      return NextResponse.json(
        { error: `Loader(s) already busy: ${conflicting.map((l) => l.name).join(", ")}` },
        { status: 409 },
      )
    }

    const now = getNowISTParts()

    const { data: claimedRows, error: claimErr } = await adminClient
      .from("loading_tasks")
      .update({
        supervisor_id: user.id,
        bay_number: bayNumber,
        status: "in_progress",
        is_active: true,
        handover_pending: false,
        loading_date: now.operationalDate,
        started_at: task.started_at || now.utcIso,
        planned_start_time: task.planned_start_time || now.istNaiveIso,
      })
      .eq("id", taskId)
      .is("supervisor_id", null)
      .eq("status", "planned")
      .select("id")

    if (claimErr) {
      if (claimErr.code === "23505") {
        return NextResponse.json(
          { error: `Bay ${bayNumber} already has an active DO in progress.` },
          { status: 409 },
        )
      }
      return NextResponse.json({ error: claimErr.message }, { status: 500 })
    }

    if (!claimedRows || claimedRows.length === 0) {
      return NextResponse.json(
        { error: "Another Loading Supervisor just claimed this DO." },
        { status: 409 },
      )
    }

    const sessionId = await createTeamSessionAndSyncAssignments(adminClient, {
      taskId,
      supervisorId: user.id,
      bayNumber,
      sessionType: "initial",
      loaderIds,
      boptIds,
      lockLoaders: true,
      nowUtcIso: now.utcIso,
    })

    await recordTaskEvent(adminClient, {
      loadingTaskId: taskId,
      eventType: "started",
      actorId: user.id,
      toSupervisorId: user.id,
      teamSessionId: sessionId,
      bayNumber,
      createdAt: now.utcIso,
    })

    return NextResponse.json({
      success: true,
      taskId,
      startedAt: task.started_at || now.utcIso,
    })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to claim DO" },
      { status: 500 },
    )
  }
}

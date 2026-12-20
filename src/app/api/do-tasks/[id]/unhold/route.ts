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
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const { data: task, error: taskErr } = await adminClient
      .from("loading_tasks")
      .select("id, supervisor_id, held_by, transferred_from_id, bay_number, status, started_at")
      .eq("id", taskId)
      .single()

    if (taskErr || !task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 })
    }

    const isPrivileged = user.role === "admin" || user.role === "warehouse_incharge"
    const canUnholdAsHolder = !task.transferred_from_id && task.held_by === user.id
    if (!isPrivileged && task.supervisor_id !== user.id && !canUnholdAsHolder) {
      return NextResponse.json(
        { error: "Only the supervisor who held this DO or the transferee can resume it." },
        { status: 403 },
      )
    }

    if (task.status !== "on_hold") {
      return NextResponse.json({ error: "This DO is not currently on hold" }, { status: 400 })
    }

    let body: { bayNumber?: string; loaderIds?: number[]; boptIds?: number[] } = {}
    try {
      body = await req.json()
    } catch {
      body = {}
    }

    const targetBay = String(body.bayNumber ?? task.bay_number ?? "").trim()
    const loaderIds = Array.isArray(body.loaderIds)
      ? Array.from(new Set(body.loaderIds.map(Number).filter((n) => Number.isFinite(n) && n > 0)))
      : []
    const boptIds = Array.isArray(body.boptIds)
      ? Array.from(new Set(body.boptIds.map(Number).filter((n) => Number.isFinite(n) && n > 0)))
      : []

    if (!targetBay) {
      return NextResponse.json({ error: "Select a Bay to resume this DO" }, { status: 400 })
    }
    if (loaderIds.length === 0) {
      return NextResponse.json({ error: "Select at least one loader to resume" }, { status: 400 })
    }
    if (boptIds.length === 0) {
      return NextResponse.json({ error: "Select at least one BOPT operator to resume" }, { status: 400 })
    }

    const conflict = await checkBayConflict(adminClient, targetBay, taskId)
    if (conflict) {
      return NextResponse.json({ error: conflict.message }, { status: 409 })
    }

    const now = getNowISTParts()
    const nextSupervisorId = isPrivileged ? Number(task.supervisor_id ?? user.id) : user.id
    const bayChanged = task.bay_number !== targetBay

    const { error: updErr } = await adminClient
      .from("loading_tasks")
      .update({
        status: "in_progress",
        is_active: true,
        supervisor_id: nextSupervisorId,
        bay_number: targetBay,
        handover_pending: false,
        hold_reason: null,
        held_at: null,
        held_by: null,
        ...(!task.started_at ? { started_at: now.utcIso, planned_start_time: now.istNaiveIso } : {}),
      })
      .eq("id", taskId)

    if (updErr) {
      if (updErr.code === "23505") {
        return NextResponse.json(
          { error: `Bay ${targetBay} already has an active DO in progress.` },
          { status: 409 },
        )
      }
      return NextResponse.json({ error: updErr.message }, { status: 500 })
    }

    const sessionId = await createTeamSessionAndSyncAssignments(adminClient, {
      taskId,
      supervisorId: nextSupervisorId,
      bayNumber: targetBay,
      sessionType: "hold_resume",
      loaderIds,
      boptIds,
      lockLoaders: true,
      nowUtcIso: now.utcIso,
    })

    if (bayChanged) {
      await recordTaskEvent(adminClient, {
        loadingTaskId: taskId,
        eventType: "bay_changed",
        actorId: user.id,
        bayNumber: targetBay,
        metadata: { previous_bay: task.bay_number, new_bay: targetBay },
        createdAt: now.utcIso,
      })
    }

    await recordTaskEvent(adminClient, {
      loadingTaskId: taskId,
      eventType: "resumed",
      actorId: user.id,
      toSupervisorId: nextSupervisorId,
      teamSessionId: sessionId,
      bayNumber: targetBay,
      metadata: { resume_type: "unhold" },
      createdAt: now.utcIso,
    })

    return NextResponse.json({ success: true, bayNumber: targetBay, teamSessionId: sessionId })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to resume DO from hold" },
      { status: 500 },
    )
  }
}

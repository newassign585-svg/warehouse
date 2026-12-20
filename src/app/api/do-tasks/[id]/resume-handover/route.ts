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
      .select("id, supervisor_id, bay_number, status, handover_pending")
      .eq("id", taskId)
      .single()

    if (taskErr || !task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 })
    }

    const isPrivileged = user.role === "admin" || user.role === "warehouse_incharge"
    if (!isPrivileged && task.supervisor_id !== user.id) {
      return NextResponse.json({ error: "Forbidden — not the assigned supervisor" }, { status: 403 })
    }

    if (task.status === "completed") {
      return NextResponse.json({ error: "Task is already completed" }, { status: 400 })
    }

    if (task.status === "on_hold") {
      return NextResponse.json(
        { error: "Use Unhold to pick a Bay & Team for an On Hold DO." },
        { status: 400 },
      )
    }

    let body: { loaderIds?: number[]; boptIds?: number[]; bayNumber?: string } = {}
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
      return NextResponse.json({ error: "Bay number is required" }, { status: 400 })
    }
    if (loaderIds.length === 0) {
      return NextResponse.json({ error: "Select at least one loader" }, { status: 400 })
    }
    if (boptIds.length === 0) {
      return NextResponse.json({ error: "Select at least one BOPT operator" }, { status: 400 })
    }

    const bayChanged = targetBay !== task.bay_number
    if (bayChanged || task.status === "planned") {
      const conflict = await checkBayConflict(adminClient, targetBay, taskId)
      if (conflict) {
        return NextResponse.json({ error: conflict.message }, { status: 409 })
      }
    }

    const now = getNowISTParts()

    const { error: updErr } = await adminClient
      .from("loading_tasks")
      .update({
        handover_pending: false,
        bay_number: targetBay,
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
      supervisorId: Number(task.supervisor_id ?? user.id),
      bayNumber: targetBay,
      sessionType: "transfer_resume",
      loaderIds,
      boptIds,
      lockLoaders: task.status === "in_progress",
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
      toSupervisorId: Number(task.supervisor_id ?? user.id),
      teamSessionId: sessionId,
      bayNumber: targetBay,
      metadata: { resume_type: "transfer_handover" },
      createdAt: now.utcIso,
    })

    return NextResponse.json({ success: true, teamSessionId: sessionId, bayNumber: targetBay })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to setup team & resume DO" },
      { status: 500 },
    )
  }
}

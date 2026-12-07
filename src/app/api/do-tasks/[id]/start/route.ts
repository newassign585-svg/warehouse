import { NextRequest, NextResponse } from "next/server"
import {
  getAdminClient,
  getAuthenticatedDbUser,
  canManageDoTask,
  activateTaskAndLockResources,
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

    const { data: task, error: fetchErr } = await adminClient
      .from("loading_tasks")
      .select("id, supervisor_id, bay_number, status, started_at, handover_pending")
      .eq("id", taskId)
      .single()

    if (fetchErr || !task) {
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
      return NextResponse.json({ error: "Unhold and select Bay/Team before starting" }, { status: 409 })
    }

    if (task.handover_pending) {
      return NextResponse.json({ error: "Select your Loaders & BOPT team to resume this transferred DO" }, { status: 409 })
    }

    if (task.status === "in_progress") {
      return NextResponse.json({ success: true, alreadyStarted: true, startedAt: task.started_at })
    }

    const res = await activateTaskAndLockResources(adminClient, taskId, task.bay_number, user.id)
    if (res.conflictError) {
      return NextResponse.json({ error: res.conflictError }, { status: 409 })
    }

    return NextResponse.json({ success: true, startedAt: res.now?.utcIso })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to start task" },
      { status: 500 },
    )
  }
}

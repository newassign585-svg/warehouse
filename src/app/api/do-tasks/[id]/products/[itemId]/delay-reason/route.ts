import { NextRequest, NextResponse } from "next/server"
import { getAdminClient, getAuthenticatedDbUser, canManageDoTask } from "@/lib/server-do-tasks"
import { resolveDelayReasonFromPayload } from "@/lib/reason-masters"

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string; itemId: string }> },
) {
  try {
    const { id, itemId } = await context.params
    const taskId = Number(id)
    const productLogId = Number(itemId)
    if (!id || Number.isNaN(taskId) || !itemId || Number.isNaN(productLogId)) {
      return NextResponse.json({ error: "Invalid task or product ID" }, { status: 400 })
    }

    const adminClient = getAdminClient()
    const { user, error: authErr } = await getAuthenticatedDbUser(req, adminClient)
    if (authErr || !user) return authErr!

    if (!canManageDoTask(user.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const { data: task, error: taskErr } = await adminClient
      .from("loading_tasks")
      .select("id, supervisor_id")
      .eq("id", taskId)
      .single()

    if (taskErr || !task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 })
    }

    const isPrivileged = user.role === "admin" || user.role === "warehouse_incharge"
    if (!isPrivileged && task.supervisor_id !== user.id) {
      return NextResponse.json({ error: "Forbidden — not the assigned supervisor" }, { status: 403 })
    }

    const body = await req.json().catch(() => ({}))
    const resolved = resolveDelayReasonFromPayload(body)
    if (!resolved.valid) {
      return NextResponse.json({ error: resolved.error || "Invalid delay reason" }, { status: 400 })
    }

    const { error: updErr } = await adminClient
      .from("loading_task_products")
      .update({ delay_reason: resolved.formatted })
      .eq("id", productLogId)
      .eq("loading_task_id", taskId)

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, delayReason: resolved.formatted })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save delay reason" },
      { status: 500 },
    )
  }
}

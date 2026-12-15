import { NextRequest, NextResponse } from "next/server"
import {
  getAdminClient,
  getAuthenticatedDbUser,
  canCreateDoTask,
  getNowISTParts,
  recordTaskEvent,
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

    if (!canCreateDoTask(user.role)) {
      return NextResponse.json(
        { error: "Forbidden — only DO Supervisors or Admins can sign invoices" },
        { status: 403 },
      )
    }

    const { data: task, error: fetchErr } = await adminClient
      .from("loading_tasks")
      .select("id, status, task_type, invoice_signed, invoice_signed_at")
      .eq("id", taskId)
      .single()

    if (fetchErr || !task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 })
    }

    if (task.task_type === "unloading") {
      return NextResponse.json(
        { error: "Invoice sign-off only applies to loading dispatches" },
        { status: 400 },
      )
    }

    if (task.status !== "completed") {
      return NextResponse.json(
        { error: "Loading must be completed before signing the invoice" },
        { status: 400 },
      )
    }

    if (task.invoice_signed) {
      return NextResponse.json({
        success: true,
        alreadySigned: true,
        invoice_signed_at: task.invoice_signed_at,
      })
    }

    const now = getNowISTParts()

    const { error: updErr } = await adminClient
      .from("loading_tasks")
      .update({
        invoice_signed: true,
        invoice_signed_at: now.utcIso,
        invoice_signed_by: user.id,
      })
      .eq("id", taskId)
      .eq("invoice_signed", false)

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 })
    }

    await recordTaskEvent(adminClient, {
      loadingTaskId: taskId,
      eventType: "invoice_signed",
      actorId: user.id,
      createdAt: now.utcIso,
    })

    return NextResponse.json({
      success: true,
      invoice_signed: true,
      invoice_signed_at: now.utcIso,
    })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to sign invoice" },
      { status: 500 },
    )
  }
}

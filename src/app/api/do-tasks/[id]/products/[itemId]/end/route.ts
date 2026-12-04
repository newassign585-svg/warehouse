import { NextRequest, NextResponse } from "next/server"
import {
  getAdminClient,
  getAuthenticatedDbUser,
  canManageDoTask,
  getNowISTParts,
} from "@/lib/server-do-tasks"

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
      .select("id, supervisor_id, status")
      .eq("id", taskId)
      .single()

    if (taskErr || !task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 })
    }

    const isPrivileged = user.role === "admin" || user.role === "warehouse_incharge"
    if (!isPrivileged && task.supervisor_id !== user.id) {
      return NextResponse.json({ error: "Forbidden — not the assigned supervisor" }, { status: 403 })
    }

    const { data: targetItem, error: itemErr } = await adminClient
      .from("loading_task_products")
      .select("id, loading_task_id, planned_quantity, actual_quantity, status, completed_at")
      .eq("id", productLogId)
      .eq("loading_task_id", taskId)
      .single()

    if (itemErr || !targetItem) {
      return NextResponse.json({ error: "Product item not found on this task" }, { status: 404 })
    }

    if (targetItem.status === "completed") {
      return NextResponse.json({
        success: true,
        alreadyEnded: true,
        completedAt: targetItem.completed_at,
        actualQuantity: targetItem.actual_quantity ?? targetItem.planned_quantity,
      })
    }

    if (targetItem.status !== "in_progress") {
      return NextResponse.json(
        { error: "Start this product before ending it" },
        { status: 400 },
      )
    }

    let body: { actualQuantity?: number } = {}
    try {
      body = await req.json()
    } catch {
      body = {}
    }

    const finalQty =
      body.actualQuantity !== undefined && body.actualQuantity !== null && body.actualQuantity !== ("" as unknown)
        ? Number(body.actualQuantity)
        : Number(targetItem.planned_quantity)

    if (!Number.isFinite(finalQty) || finalQty <= 0) {
      return NextResponse.json({ error: "Quantity must be greater than 0" }, { status: 400 })
    }

    const now = getNowISTParts()

    const { error: updateErr } = await adminClient
      .from("loading_task_products")
      .update({
        status: "completed",
        completed_at: now.utcIso,
        actual_quantity: finalQty,
        ended_by: user.id,
      })
      .eq("id", productLogId)
      .eq("loading_task_id", taskId)

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 })
    }

    return NextResponse.json({
      success: true,
      completedAt: now.utcIso,
      actualQuantity: finalQty,
    })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to end product" },
      { status: 500 },
    )
  }
}

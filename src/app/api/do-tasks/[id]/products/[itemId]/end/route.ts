import { NextRequest, NextResponse } from "next/server"
import {
  getAdminClient,
  getAuthenticatedDbUser,
  canManageDoTask,
  closeActiveProductRun,
  getNowISTParts,
} from "@/lib/server-do-tasks"
import { isEtcExceeded, resolveDelayReasonFromPayload } from "@/lib/reason-masters"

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
      .select("id, supervisor_id, bay_number, status")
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
      .select("id, loading_task_id, planned_quantity, actual_quantity, status, started_at, completed_at, etc_minutes")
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

    let body: {
      actualQuantity?: number
      mode?: "complete" | "partial"
      delayReason?: string
      delayCategory?: string
      delaySubcategory?: string
    } = {}
    try {
      body = await req.json()
    } catch {
      body = {}
    }

    const mode = body.mode === "partial" ? "partial" : "complete"
    const hasDelayInput = Boolean(body.delayCategory || body.delaySubcategory || body.delayReason)
    const parsedDelay = hasDelayInput ? resolveDelayReasonFromPayload(body) : { valid: false, formatted: "" }
    if (hasDelayInput && !parsedDelay.valid) {
      return NextResponse.json(
        { error: parsedDelay.error || "Invalid delay category/subcategory.", requiresDelayReason: true },
        { status: 400 },
      )
    }
    const delayReason = parsedDelay.valid ? parsedDelay.formatted : ""

    // Sum any previously closed runs on this product to calculate remaining planned quantity
    const { data: prevClosed } = await adminClient
      .from("loading_task_product_runs")
      .select("quantity_loaded")
      .eq("loading_task_product_id", productLogId)
      .eq("status", "closed")

    const alreadyLoaded = (prevClosed ?? []).reduce(
      (sum, r) => sum + (Number(r.quantity_loaded) || 0),
      0,
    )
    const remainingPlanned = Math.max(0, Number(targetItem.planned_quantity) - alreadyLoaded)

    const hasExplicitQty =
      body.actualQuantity !== undefined &&
      body.actualQuantity !== null &&
      body.actualQuantity !== ("" as unknown)

    const runQty = hasExplicitQty
      ? Number(body.actualQuantity)
      : mode === "partial"
        ? 0
        : remainingPlanned > 0
          ? remainingPlanned
          : Number(targetItem.planned_quantity)

    if (!Number.isFinite(runQty) || (mode === "partial" ? runQty < 0 : runQty <= 0)) {
      return NextResponse.json(
        { error: mode === "partial" ? "Loaded quantity cannot be negative" : "Quantity must be greater than 0" },
        { status: 400 },
      )
    }

    const now = getNowISTParts()

    const etcMinutes = targetItem.etc_minutes !== null && targetItem.etc_minutes !== undefined
      ? Number(targetItem.etc_minutes)
      : null
    if (mode === "complete") {
      const check = isEtcExceeded(targetItem.started_at ? String(targetItem.started_at) : null, etcMinutes)
      if (check.exceeded && !delayReason) {
        return NextResponse.json(
          {
            error: "Estimated time (ETC + grace period) exceeded. Select a delay category and subcategory.",
            requiresDelayReason: true,
            elapsedMin: Math.round(check.elapsedMin),
            etcMin: Math.round(etcMinutes ?? 0),
          },
          { status: 400 },
        )
      }
    }

    const result = await closeActiveProductRun(adminClient, {
      taskId,
      itemId: productLogId,
      actorUserId: user.id,
      ownerSupervisorId: Number(task.supervisor_id ?? user.id),
      bayNumber: task.bay_number,
      quantityLoaded: runQty,
      endReason: mode === "partial" ? "handover" : "completed",
      now,
    })

    if (delayReason) {
      await adminClient
        .from("loading_task_products")
        .update({ delay_reason: delayReason })
        .eq("id", productLogId)
        .eq("loading_task_id", taskId)
    }

    return NextResponse.json({
      success: true,
      completedAt: result.nextStatus === "completed" ? now.utcIso : null,
      actualQuantity: result.totalLoadedSoFar,
      runQuantity: runQty,
      nextStatus: result.nextStatus,
      remainingQty: result.remainingQty,
    })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to end product" },
      { status: 500 },
    )
  }
}

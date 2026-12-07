import { NextRequest, NextResponse } from "next/server"
import {
  getAdminClient,
  getAuthenticatedDbUser,
  canManageDoTask,
  closeActiveProductRun,
  closeActiveTeamSession,
  releaseTaskLoaders,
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
      .select(`
        id,
        supervisor_id,
        bay_number,
        status,
        loading_task_products ( id, status, product:product_id ( name ) )
      `)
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
      return NextResponse.json({ error: "Cannot hold a completed DO" }, { status: 400 })
    }

    if (task.status === "on_hold") {
      return NextResponse.json({ success: true, alreadyOnHold: true })
    }

    let body: { holdReason?: string; partialQuantity?: number } = {}
    try {
      body = await req.json()
    } catch {
      body = {}
    }

    const holdReason = String(body.holdReason ?? "").trim() || null
    const now = getNowISTParts()

    const products = (task.loading_task_products ?? []) as Array<{
      id: number
      status: string
      product: { name?: string } | Array<{ name?: string }> | null
    }>
    const activeItem = products.find((p) => p.status === "in_progress")

    if (activeItem) {
      const hasQty =
        body.partialQuantity !== undefined &&
        body.partialQuantity !== null &&
        body.partialQuantity !== ("" as unknown)
      const partialQty = hasQty ? Number(body.partialQuantity) : NaN
      if (!Number.isFinite(partialQty) || partialQty < 0) {
        const pObj = Array.isArray(activeItem.product) ? activeItem.product[0] : activeItem.product
        return NextResponse.json(
          {
            error: `Enter loaded quantity (>= 0) for "${pObj?.name || "active product"}" before placing on hold.`,
            activeItemId: activeItem.id,
          },
          { status: 400 },
        )
      }

      await closeActiveProductRun(adminClient, {
        taskId,
        itemId: activeItem.id,
        actorUserId: user.id,
        ownerSupervisorId: Number(task.supervisor_id ?? user.id),
        bayNumber: task.bay_number,
        quantityLoaded: partialQty,
        endReason: "hold",
        now,
      })
    }

    // Close active team session & release loaders immediately so they can work on other bays
    await closeActiveTeamSession(adminClient, taskId, "hold", now.utcIso)
    await releaseTaskLoaders(adminClient, taskId, now.utcIso)

    // Transitioning out of `in_progress` automatically frees `uniq_active_loading_task_per_bay`
    const { error: holdErr } = await adminClient
      .from("loading_tasks")
      .update({
        status: "on_hold",
        is_active: false,
        hold_reason: holdReason,
        held_at: now.utcIso,
        held_by: user.id,
      })
      .eq("id", taskId)

    if (holdErr) {
      return NextResponse.json({ error: holdErr.message }, { status: 500 })
    }

    await recordTaskEvent(adminClient, {
      loadingTaskId: taskId,
      eventType: "held",
      actorId: user.id,
      bayNumber: task.bay_number,
      holdReason,
      metadata: activeItem ? { closed_active_item_id: activeItem.id, partial_quantity: Number(body.partialQuantity) } : null,
      createdAt: now.utcIso,
    })

    return NextResponse.json({ success: true, heldAt: now.utcIso })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to hold DO" },
      { status: 500 },
    )
  }
}

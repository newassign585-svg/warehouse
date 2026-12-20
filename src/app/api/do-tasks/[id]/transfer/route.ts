import { NextRequest, NextResponse } from "next/server"
import {
  getAdminClient,
  getAuthenticatedDbUser,
  canManageDoTask,
  normalizeRole,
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
        held_by,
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
      return NextResponse.json({ error: "Forbidden — only the assigned supervisor can transfer this DO" }, { status: 403 })
    }

    if (task.status === "completed") {
      return NextResponse.json({ error: "Cannot transfer a completed DO" }, { status: 400 })
    }

    let body: { targetSupervisorId?: number; partialQuantity?: number; note?: string } = {}
    try {
      body = await req.json()
    } catch {
      body = {}
    }

    const targetSupervisorId = Number(body.targetSupervisorId)
    if (!Number.isFinite(targetSupervisorId) || targetSupervisorId <= 0) {
      return NextResponse.json({ error: "Select a valid target loading supervisor" }, { status: 400 })
    }

    if (targetSupervisorId === Number(task.supervisor_id)) {
      return NextResponse.json({ error: "Cannot transfer DO to the same supervisor" }, { status: 400 })
    }

    const { data: targetUser, error: targetErr } = await adminClient
      .from("users")
      .select("id, name, role, is_active")
      .eq("id", targetSupervisorId)
      .single()

    if (targetErr || !targetUser || targetUser.is_active === false) {
      return NextResponse.json({ error: "Target supervisor not found or inactive" }, { status: 404 })
    }

    const targetRole = normalizeRole(targetUser.role)
    if (!canManageDoTask(targetRole)) {
      return NextResponse.json({ error: "Target user must be a Loading Supervisor" }, { status: 400 })
    }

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
            error: `Enter loaded quantity (>= 0) for "${pObj?.name || "active product"}" before transferring.`,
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
        endReason: "handover",
        now,
      })
    }

    // Close outgoing team session & release loaders immediately
    await closeActiveTeamSession(adminClient, taskId, "handover", now.utcIso)
    await releaseTaskLoaders(adminClient, taskId, now.utcIso)

    const previousSupervisorId = Number(task.supervisor_id ?? user.id)
    const note = String(body.note ?? "").trim() || null

    const { error: updErr } = await adminClient
      .from("loading_tasks")
      .update({
        supervisor_id: targetSupervisorId,
        handover_pending: true,
        transferred_from_id: previousSupervisorId,
        transferred_at: now.utcIso,
      })
      .eq("id", taskId)

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 })
    }

    await recordTaskEvent(adminClient, {
      loadingTaskId: taskId,
      eventType: "transferred",
      actorId: user.id,
      fromSupervisorId: previousSupervisorId,
      toSupervisorId: targetSupervisorId,
      bayNumber: task.bay_number,
      metadata: {
        note,
        while_on_hold: task.status === "on_hold",
        closed_active_item_id: activeItem?.id ?? null,
        partial_quantity: activeItem ? Number(body.partialQuantity) : null,
      },
      createdAt: now.utcIso,
    })

    return NextResponse.json({
      success: true,
      transferredTo: { id: targetUser.id, name: targetUser.name },
      transferredAt: now.utcIso,
    })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to transfer DO" },
      { status: 500 },
    )
  }
}

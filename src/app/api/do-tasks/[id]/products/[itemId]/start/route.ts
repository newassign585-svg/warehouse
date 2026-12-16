import { NextRequest, NextResponse } from "next/server"
import {
  getAdminClient,
  getAuthenticatedDbUser,
  canManageDoTask,
  activateTaskAndLockResources,
  getActiveTeamSessionId,
  createTeamSessionAndSyncAssignments,
  recordTaskEvent,
  findProductMissingDelayReason,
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
      return NextResponse.json({ error: "Cannot start product on a completed task" }, { status: 400 })
    }

    if (task.status === "on_hold") {
      return NextResponse.json(
        { error: "This DO is currently On Hold. Unhold and pick a Bay/Team before starting." },
        { status: 409 },
      )
    }

    if (task.handover_pending) {
      return NextResponse.json(
        { error: "Select your Loaders & BOPT team to resume this transferred DO first." },
        { status: 409 },
      )
    }

    // Check target product row
    const { data: targetItem, error: itemErr } = await adminClient
      .from("loading_task_products")
      .select("id, loading_task_id, product_id, status, started_at, product:product_id ( name )")
      .eq("id", productLogId)
      .eq("loading_task_id", taskId)
      .single()

    if (itemErr || !targetItem) {
      return NextResponse.json({ error: "Product item not found on this task" }, { status: 404 })
    }

    if (targetItem.status === "completed") {
      return NextResponse.json({ error: "This product is already completed" }, { status: 400 })
    }

    if (targetItem.status === "in_progress") {
      return NextResponse.json({
        success: true,
        alreadyStarted: true,
        startedAt: targetItem.started_at,
      })
    }

    // Enforce strictly 1 product active at a time
    const { data: activeItems } = await adminClient
      .from("loading_task_products")
      .select("id, product:product_id ( name )")
      .eq("loading_task_id", taskId)
      .eq("status", "in_progress")
      .neq("id", productLogId)
      .limit(1)

    if (activeItems && activeItems.length > 0) {
      const activeProdRaw = activeItems[0].product as { name?: string } | { name?: string }[] | null
      const activeName = (Array.isArray(activeProdRaw) ? activeProdRaw[0]?.name : activeProdRaw?.name) || "another product"
      return NextResponse.json(
        { error: `End "${activeName}" before starting a new product.` },
        { status: 409 },
      )
    }

    const missingDelay = await findProductMissingDelayReason(adminClient, taskId)
    if (missingDelay) {
      return NextResponse.json(
        {
          error: `Select delay category & subcategory for "${missingDelay.productName}" before starting the next product.`,
          requiresDelayReason: true,
          missingDelayItemId: missingDelay.itemId,
          missingDelayProductName: missingDelay.productName,
          missingDelayElapsedMin: missingDelay.elapsedMin,
          missingDelayEtcMin: missingDelay.etcMin,
        },
        { status: 409 },
      )
    }

    // If parent task is still `planned`, activate the DO & lock bay/loaders automatically
    if (task.status === "planned") {
      const res = await activateTaskAndLockResources(adminClient, taskId, task.bay_number, user.id)
      if (res.conflictError) {
        return NextResponse.json({ error: res.conflictError }, { status: 409 })
      }
    }

    const now = getNowISTParts()

    // Ensure there is an active team session snapshot to link this run to
    let teamSessionId = await getActiveTeamSessionId(adminClient, taskId)
    if (!teamSessionId) {
      const [{ data: lAssign }, { data: bAssign }] = await Promise.all([
        adminClient.from("loading_task_assignments").select("loader_id").eq("loading_task_id", taskId),
        adminClient.from("loading_task_bopt_assignments").select("bopt_id").eq("loading_task_id", taskId),
      ])
      teamSessionId = await createTeamSessionAndSyncAssignments(adminClient, {
        taskId,
        supervisorId: Number(task.supervisor_id ?? user.id),
        bayNumber: task.bay_number,
        sessionType: "initial",
        loaderIds: (lAssign ?? []).map((a) => Number(a.loader_id)).filter(Boolean),
        boptIds: (bAssign ?? []).map((b) => Number(b.bopt_id)).filter(Boolean),
        lockLoaders: true,
        nowUtcIso: now.utcIso,
      })
    }

    const { error: updateErr } = await adminClient
      .from("loading_task_products")
      .update({
        status: "in_progress",
        ...(!targetItem.started_at ? { started_at: now.utcIso } : {}),
        started_by: user.id,
      })
      .eq("id", productLogId)
      .eq("loading_task_id", taskId)

    if (updateErr) {
      if (updateErr.code === "23505") {
        return NextResponse.json(
          { error: "Another product is already active on this DO. End it first." },
          { status: 409 },
        )
      }
      return NextResponse.json({ error: updateErr.message }, { status: 500 })
    }

    // Open a segment run attributed to current supervisor & team session
    const { error: runErr } = await adminClient.from("loading_task_product_runs").insert([
      {
        loading_task_id: taskId,
        loading_task_product_id: productLogId,
        product_id: targetItem.product_id,
        supervisor_id: Number(task.supervisor_id ?? user.id),
        team_session_id: teamSessionId,
        bay_number: task.bay_number,
        operational_date: now.operationalDate,
        quantity_loaded: 0,
        status: "in_progress",
        started_at: now.utcIso,
      },
    ])

    if (runErr && runErr.code !== "23505") {
      return NextResponse.json({ error: runErr.message }, { status: 500 })
    }

    await recordTaskEvent(adminClient, {
      loadingTaskId: taskId,
      eventType: "product_started",
      actorId: user.id,
      teamSessionId,
      loadingTaskProductId: productLogId,
      productId: Number(targetItem.product_id),
      bayNumber: task.bay_number,
      metadata: { resumed_partial: targetItem.status === "partial" },
      createdAt: now.utcIso,
    })

    return NextResponse.json({ success: true, startedAt: now.utcIso })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to start product" },
      { status: 500 },
    )
  }
}

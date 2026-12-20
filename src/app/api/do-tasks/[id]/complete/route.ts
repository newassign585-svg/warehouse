import { NextRequest, NextResponse } from "next/server"
import {
  getAdminClient,
  getAuthenticatedDbUser,
  canManageDoTask,
  closeActiveTeamSession,
  recordTaskEvent,
  findProductMissingDelayReason,
  getNowISTParts,
} from "@/lib/server-do-tasks"
import { getProductRunBreakdownForOwner, type LiveDoProductRun } from "@/types/live-do-types"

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
        do_id,
        supervisor_id,
        bay_number,
        description,
        status,
        handover_pending,
        task_type,
        started_at,
        planned_start_time,
        do_master:do_id ( id, do_number, physical_do_number, vehicle_no ),
        loading_task_dos ( sort_order, do_master:do_id ( id, do_number ) ),
        loading_task_assignments ( loader_id, loaders:loader_id ( id, name ) ),
        loading_task_bopt_assignments ( bopt_id, bopts:bopt_id ( id, name ) ),
        loading_task_team_sessions (
          id, supervisor_id, loader_names, bopt_names,
          supervisor:supervisor_id ( id, name )
        ),
        loading_task_product_runs (
          id, loading_task_product_id, product_id, supervisor_id,
          quantity_loaded, status, end_reason, started_at, ended_at
        ),
        loading_task_products (
          id,
          product_id,
          planned_quantity,
          actual_quantity,
          status,
          product:product_id ( id, product_code, name, unit, unit_weight )
        )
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
      return NextResponse.json({ success: true, alreadyCompleted: true })
    }

    if (task.status === "planned") {
      return NextResponse.json(
        { error: "Start loading at least one product before completing the DO." },
        { status: 400 },
      )
    }

    if (task.status === "on_hold") {
      return NextResponse.json(
        { error: "DO is On Hold. Unhold and complete remaining products before submitting." },
        { status: 409 },
      )
    }

    if (task.handover_pending) {
      return NextResponse.json(
        { error: "Select your team to resume this transferred DO before completing." },
        { status: 409 },
      )
    }

    const missingDelay = await findProductMissingDelayReason(adminClient, taskId)
    if (missingDelay) {
      return NextResponse.json(
        {
          error: `Select delay category & subcategory for "${missingDelay.productName}" before completing the DO.`,
          requiresDelayReason: true,
          missingDelayItemId: missingDelay.itemId,
          missingDelayProductName: missingDelay.productName,
          missingDelayElapsedMin: missingDelay.elapsedMin,
          missingDelayEtcMin: missingDelay.etcMin,
        },
        { status: 409 },
      )
    }

    const productRows = (task.loading_task_products ?? []) as unknown as Array<{
      id: number
      product_id: number
      planned_quantity: number
      actual_quantity: number | null
      status: string
      product: {
        id: number
        product_code: string
        name: string
        unit: string | null
        unit_weight: number | null
      } | Array<{
        id: number
        product_code: string
        name: string
        unit: string | null
        unit_weight: number | null
      }> | null
    }>

    const stillActive = productRows.find((p) => p.status === "in_progress")
    if (stillActive) {
      const pObj = Array.isArray(stillActive.product) ? stillActive.product[0] : stillActive.product
      return NextResponse.json(
        { error: `Please end "${pObj?.name || "active product"}" before completing the DO.` },
        { status: 409 },
      )
    }

    const stillPending = productRows.filter((p) => p.status === "pending" || p.status === "partial")
    if (stillPending.length > 0) {
      return NextResponse.json(
        { error: `${stillPending.length} product(s) still have remaining quantity to finish.` },
        { status: 400 },
      )
    }

    // Apply optional final Loaded Qty edits (strictly locks prior supervisors' closed runs!)
    let body: { loadedQuantities?: Array<{ id: number; actualQuantity: number }> } = {}
    try {
      body = await req.json()
    } catch {
      body = {}
    }

    const runsList = ((task.loading_task_product_runs ?? []) as unknown as Array<Record<string, unknown>>).map((r) => ({
      id: Number(r.id),
      loading_task_id: taskId,
      loading_task_product_id: Number(r.loading_task_product_id),
      product_id: Number(r.product_id),
      supervisor_id: Number(r.supervisor_id),
      supervisor_name: null,
      team_session_id: null,
      bay_number: null,
      operational_date: null,
      quantity_loaded: Number(r.quantity_loaded) || 0,
      status: ((r.status as string) || "closed") as "in_progress" | "closed",
      end_reason: (r.end_reason as LiveDoProductRun["end_reason"]) ?? null,
      started_at: (r.started_at as string | null) ?? null,
      ended_at: (r.ended_at as string | null) ?? null,
    }))

    const qtyOverrideMap = new Map<number, number>()
    if (Array.isArray(body.loadedQuantities)) {
      for (const item of body.loadedQuantities) {
        const itemId = Number(item.id)
        const qty = Number(item.actualQuantity)
        if (!Number.isFinite(itemId) || !Number.isFinite(qty) || qty <= 0) {
          return NextResponse.json(
            { error: "All loaded quantities must be greater than 0." },
            { status: 400 },
          )
        }
        qtyOverrideMap.set(itemId, qty)
      }
    }

    if (qtyOverrideMap.size > 0) {
      const ownerId = task.supervisor_id ? Number(task.supervisor_id) : user.id
      for (const row of productRows) {
        const updatedQty = qtyOverrideMap.get(row.id)
        if (updatedQty !== undefined) {
          const breakdown = getProductRunBreakdownForOwner(
            { id: row.id, planned_quantity: row.planned_quantity, actual_quantity: row.actual_quantity },
            runsList,
            ownerId,
          )
          if (breakdown.hasPriorLocked && updatedQty < breakdown.lockedPriorQty) {
            const pObj = Array.isArray(row.product) ? row.product[0] : row.product
            return NextResponse.json(
              {
                error: `${pObj?.name || "Product"} has ${breakdown.lockedPriorQty} locked from earlier attempts. Total cannot be below ${breakdown.lockedPriorQty}.`,
              },
              { status: 400 },
            )
          }

          // Update ONLY the final run belonging to current supervisor if runs exist
          const closedForProduct = runsList.filter(
            (r) => r.loading_task_product_id === row.id && r.status === "closed",
          )
          if (closedForProduct.length > 0) {
            const lastRun = closedForProduct[closedForProduct.length - 1]
            if (!breakdown.hasPriorLocked || lastRun.supervisor_id === ownerId) {
              const newFinalRunQty = Math.max(0, updatedQty - breakdown.lockedPriorQty)
              await adminClient
                .from("loading_task_product_runs")
                .update({ quantity_loaded: newFinalRunQty })
                .eq("id", lastRun.id)
            }
          }

          const { error: qtyErr } = await adminClient
            .from("loading_task_products")
            .update({ actual_quantity: updatedQty, ended_by: user.id })
            .eq("id", row.id)
            .eq("loading_task_id", taskId)
          if (qtyErr) {
            return NextResponse.json({ error: qtyErr.message }, { status: 500 })
          }
          row.actual_quantity = updatedQty
        }
      }
    }

    const now = getNowISTParts()

    // Build remark string compatible with existing reports/views
    const doObj = Array.isArray(task.do_master) ? task.do_master[0] : task.do_master
    const vehicleNo =
      (doObj as { vehicle_no?: string } | null)?.vehicle_no ||
      (task.description ?? "").replace(/^UNLOADING:/, "") ||
      "N/A"
    const doNumber = (doObj as { do_number?: string } | null)?.do_number
    const physicalDoNumber = (doObj as { physical_do_number?: string | null } | null)?.physical_do_number
    const childDoNumbers = Array.from(
      new Set(
        ((task as { loading_task_dos?: Array<{ do_master?: { do_number?: string } | Array<{ do_number?: string }> | null }> }).loading_task_dos ?? [])
          .map((d) => {
            const dm = Array.isArray(d.do_master) ? d.do_master[0] : d.do_master
            return dm?.do_number ? String(dm.do_number) : null
          })
          .filter((n): n is string => Boolean(n)),
      ),
    )
    const doSummaryText = childDoNumbers.length > 0 ? childDoNumbers.join(", ") : (doNumber ?? "")

    const loaderNames: string[] = []
    const loaderIds: number[] = []
    for (const a of (task.loading_task_assignments ?? []) as Array<{ loader_id: number; loaders: unknown }>) {
      loaderIds.push(Number(a.loader_id))
      const l = Array.isArray(a.loaders) ? a.loaders[0] : a.loaders
      if (l && (l as { name?: string }).name) loaderNames.push(String((l as { name: string }).name))
    }

    const boptNames: string[] = []
    for (const a of (task.loading_task_bopt_assignments ?? []) as Array<{ bopts: unknown }>) {
      const b = Array.isArray(a.bopts) ? a.bopts[0] : a.bopts
      if (b && (b as { name?: string }).name) boptNames.push(String((b as { name: string }).name))
    }

    let totalQty = 0
    let totalWeightKg = 0
    const productSummaries: string[] = []
    const submissionProducts: Array<{ product_id: number; quantity: number }> = []

    for (const row of productRows) {
      const p = Array.isArray(row.product) ? row.product[0] : row.product
      const qty = Number(row.actual_quantity ?? row.planned_quantity) || 0
      const uw = Number(p?.unit_weight) || 0
      const wtKg = qty * uw
      totalQty += qty
      totalWeightKg += wtKg
      productSummaries.push(
        `${p?.name || p?.product_code || row.product_id} ×${qty} ${p?.unit || ""} (${(wtKg / 1000).toFixed(2)}T)`,
      )
      submissionProducts.push({
        product_id: Number(row.product_id),
        quantity: Math.round(qty),
      })
    }

    const teamSessions = (task.loading_task_team_sessions ?? []) as unknown as Array<{
      loader_names?: string[]
      bopt_names?: string[]
      supervisor?: { name?: string } | Array<{ name?: string }> | null
    }>
    const allSessionSupervisors = Array.from(
      new Set(
        teamSessions
          .map((s) => {
            const sup = Array.isArray(s.supervisor) ? s.supervisor[0] : s.supervisor
            return sup?.name ? String(sup.name) : null
          })
          .filter(Boolean),
      ),
    )
    const allSessionLoaders = Array.from(
      new Set([...loaderNames, ...teamSessions.flatMap((s) => s.loader_names ?? [])]),
    )
    const allSessionBopts = Array.from(
      new Set([...boptNames, ...teamSessions.flatMap((s) => s.bopt_names ?? [])]),
    )

    const totalWtT = totalWeightKg / 1000
    const remark = `${doSummaryText ? `DO: ${doSummaryText} | ` : ""}${physicalDoNumber ? `Physical DO: ${physicalDoNumber} | ` : ""}Vehicle: ${vehicleNo} | Bay: ${task.bay_number ?? ""} | Qty: ${totalQty} | Weight: ${totalWtT.toFixed(2)} T | ${allSessionSupervisors.length > 1 ? `Supervisors: ${allSessionSupervisors.join(" → ")} | ` : ""}Loaders: ${allSessionLoaders.join(", ") || "None"} | BOPT: ${allSessionBopts.join(", ") || "None"} | Products: ${productSummaries.join(", ")}`

    // 1. Ensure submission does not already exist
    const { data: existingSubs } = await adminClient
      .from("loading_task_submissions")
      .select("id")
      .eq("loading_task_id", taskId)
      .limit(1)

    if (!existingSubs || existingSubs.length === 0) {
      const { data: subRow, error: subErr } = await adminClient
        .from("loading_task_submissions")
        .insert([
          {
            loading_task_id: taskId,
            submit_time: now.utcIso,
            remark,
          },
        ])
        .select("id")
        .single()

      if (subErr || !subRow) {
        return NextResponse.json(
          { error: subErr?.message || "Failed to save completion submission" },
          { status: 500 },
        )
      }

      if (submissionProducts.length > 0) {
        const { error: spErr } = await adminClient
          .from("loading_task_submission_products")
          .insert(
            submissionProducts.map((sp) => ({
              loading_task_submission_id: subRow.id,
              product_id: sp.product_id,
              quantity: sp.quantity,
            })),
          )

        if (spErr) {
          return NextResponse.json(
            { error: `Failed to save submission products: ${spErr.message}` },
            { status: 500 },
          )
        }
      }
    }

    // 2. Mark task completed & close final team session + log lifecycle event
    await closeActiveTeamSession(adminClient, taskId, "completed", now.utcIso)

    const { error: updateTaskErr } = await adminClient
      .from("loading_tasks")
      .update({
        status: "completed",
        is_active: false,
        handover_pending: false,
        completed_at: now.utcIso,
        planned_end_time: now.istNaiveIso,
      })
      .eq("id", taskId)

    if (updateTaskErr) {
      return NextResponse.json({ error: updateTaskErr.message }, { status: 500 })
    }

    await recordTaskEvent(adminClient, {
      loadingTaskId: taskId,
      eventType: "completed",
      actorId: user.id,
      bayNumber: task.bay_number,
      quantity: totalQty,
      metadata: { weight_t: Number(totalWtT.toFixed(2)) },
      createdAt: now.utcIso,
    })

    // 3. Release loaders & mark assignments completed
    await adminClient
      .from("loading_task_assignments")
      .update({
        status: "completed",
        unassigned_at: now.utcIso,
      })
      .eq("loading_task_id", taskId)

    if (loaderIds.length > 0) {
      await adminClient
        .from("loaders")
        .update({ status: "available", current_task_id: null })
        .in("id", loaderIds)
        .eq("current_task_id", taskId)
    }

    return NextResponse.json({ success: true, completedAt: now.utcIso })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to complete DO task" },
      { status: 500 },
    )
  }
}

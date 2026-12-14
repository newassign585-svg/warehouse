import { NextRequest, NextResponse } from "next/server"
import {
  getAdminClient,
  getAuthenticatedDbUser,
  DO_TASK_FULL_SELECT,
  checkBayConflict,
  getNowISTParts,
} from "@/lib/server-do-tasks"
import { getOperationalDate } from "@/lib/utils"

// ── 24-hour edit window check (UTC diff is timezone-agnostic) ─────────────────
function withinEditWindow(createdAt: string | null | undefined): boolean {
  if (!createdAt) return false
  const diffMs = Date.now() - new Date(createdAt).getTime()
  return diffMs <= 24 * 60 * 60 * 1000
}

// ── GET: fetch any-stage task + master options for full editing ───────────────
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params
    const taskId = Number(id)
    if (!id || Number.isNaN(taskId)) {
      return NextResponse.json({ error: "Invalid id" }, { status: 400 })
    }

    const adminClient = getAdminClient()
    const { user, error: authErr } = await getAuthenticatedDbUser(req, adminClient)
    if (authErr || !user) return authErr!

    const { data: task, error } = await adminClient
      .from("loading_tasks")
      .select(`
        ${DO_TASK_FULL_SELECT},
        loading_task_submissions (
          id, submit_time, remark,
          loading_task_submission_products (
            id, product_id, quantity,
            product:product_id ( id, product_code, name, unit, unit_weight )
          )
        )
      `)
      .eq("id", taskId)
      .single()

    if (error || !task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 })
    }

    const isAdmin = user.role === "admin"
    const isOwner = task.supervisor_id === user.id
    const isUnclaimedDoCreator =
      user.role === "do_supervisor" &&
      task.supervisor_id === null &&
      task.status === "planned" &&
      (!(task as { created_by?: number | null }).created_by ||
        (task as { created_by?: number | null }).created_by === user.id)

    if (!isAdmin && !isOwner && !isUnclaimedDoCreator) {
      return NextResponse.json({ error: "Forbidden — not the ticket owner" }, { status: 403 })
    }

    const canEdit = isAdmin || isUnclaimedDoCreator || withinEditWindow(task.created_at as string | null)

    // Load master lists alongside task so Edit page has clients, transporters & supervisors reliably
    const [supervisorsRes, clientsRes, transportersRes] = await Promise.all([
      adminClient
        .from("users")
        .select("id, name, role, is_active")
        .neq("is_active", false)
        .order("name"),
      adminClient.from("client").select("id, name").order("name"),
      adminClient.from("transporter").select("id, name").order("name"),
    ])

    const supervisors = (supervisorsRes.data ?? []).filter((u) => {
      const r = String(u.role ?? "").trim().toLowerCase()
      return r === "loading sv" || r === "loading_supervisor" || r === "warehouse incharge" || r === "warehouse_incharge" || r === "admin"
    })

    return NextResponse.json({
      task,
      canEdit,
      isAdmin,
      supervisors: supervisors.map((u) => ({ id: Number(u.id), name: String(u.name ?? `#${u.id}`) })),
      clients: (clientsRes.data ?? []).map((c) => ({ id: Number(c.id), name: String(c.name) })),
      transporters: (transportersRes.data ?? []).map((t) => ({ id: Number(t.id), name: String(t.name) })),
    })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load ticket" },
      { status: 500 },
    )
  }
}

interface EditProductRunPayload {
  id: number
  quantity_loaded?: number
  started_at?: string | null
  ended_at?: string | null
}

interface EditProductPayload {
  id?: number | null
  do_id?: number | null
  product_id: number
  planned_quantity?: number
  quantity: number
  status?: "pending" | "in_progress" | "partial" | "completed"
  started_at?: string | null
  completed_at?: string | null
  runs?: EditProductRunPayload[]
}

// ── PATCH: full update across any stage (planned, in_progress, on_hold, completed) ─
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params
    const taskId = Number(id)
    if (!id || Number.isNaN(taskId)) {
      return NextResponse.json({ error: "Invalid id" }, { status: 400 })
    }

    const adminClient = getAdminClient()
    const { user, error: authErr } = await getAuthenticatedDbUser(req, adminClient)
    if (authErr || !user) return authErr!

    const { data: task, error: fetchErr } = await adminClient
      .from("loading_tasks")
      .select("id, do_id, supervisor_id, created_by, status, bay_number, created_at, started_at, completed_at")
      .eq("id", taskId)
      .single()

    if (fetchErr || !task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 })
    }

    const isAdmin = user.role === "admin"
    const isOwner = task.supervisor_id === user.id
    const isUnclaimedDoCreator =
      user.role === "do_supervisor" &&
      task.supervisor_id === null &&
      task.status === "planned" &&
      (!task.created_by || task.created_by === user.id)

    if (!isAdmin && !isOwner && !isUnclaimedDoCreator) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }
    if (!isAdmin && !isUnclaimedDoCreator && !withinEditWindow(task.created_at as string | null)) {
      return NextResponse.json({ error: "Edit window expired (24 hours)" }, { status: 403 })
    }

    const body = await req.json()
    const {
      task_type,
      vehicle_no,
      description,
      bay_number,
      supervisor_id,
      status: requestedStatus,
      hold_reason,
      loading_date,
      planned_start_time,
      planned_end_time,
      started_at,
      completed_at,
      submit_time,
      remark,
      do_number,
      physical_do_number,
      do_date,
      client_id,
      transporter_id,
      products = [],
      loader_ids = [],
      bopt_ids = [],
      submission_id,
    } = body as {
      task_type?: "loading" | "unloading"
      vehicle_no?: string
      description?: string
      bay_number?: string | null
      supervisor_id?: number | null
      status?: "planned" | "in_progress" | "on_hold" | "completed"
      hold_reason?: string | null
      loading_date?: string | null
      planned_start_time?: string | null
      planned_end_time?: string | null
      started_at?: string | null
      completed_at?: string | null
      submit_time?: string | null
      remark?: string | null
      do_number?: string | null
      physical_do_number?: string | null
      do_date?: string | null
      client_id?: number | null
      transporter_id?: number | null
      products?: EditProductPayload[]
      loader_ids?: number[]
      bopt_ids?: number[]
      submission_id?: number | null
    }

    const finalTaskType: "loading" | "unloading" = task_type === "unloading" ? "unloading" : "loading"
    const cleanVehicle = String(vehicle_no ?? description ?? "").replace(/^UNLOADING:/, "").trim()
    const finalDescription = cleanVehicle
      ? finalTaskType === "unloading"
        ? `UNLOADING:${cleanVehicle}`
        : cleanVehicle
      : description

    const finalStatus: "planned" | "in_progress" | "on_hold" | "completed" =
      isAdmin && requestedStatus && ["planned", "in_progress", "on_hold", "completed"].includes(requestedStatus)
        ? requestedStatus
        : ((task.status as "planned" | "in_progress" | "on_hold" | "completed") || "completed")

    const requireCrew =
      !isUnclaimedDoCreator && (finalStatus === "in_progress" || finalStatus === "completed" || !isAdmin)
    if (requireCrew && (!Array.isArray(loader_ids) || loader_ids.length === 0)) {
      return NextResponse.json({ error: "At least one loader is required" }, { status: 422 })
    }
    if (requireCrew && (!Array.isArray(bopt_ids) || bopt_ids.length === 0)) {
      return NextResponse.json({ error: "At least one BOPT operator is required" }, { status: 422 })
    }

    const validProducts = (Array.isArray(products) ? products : []).filter(
      (p) => Number(p.product_id) > 0 && (Number(p.quantity) >= 0 || Number(p.planned_quantity) > 0),
    )
    if (validProducts.length === 0) {
      return NextResponse.json({ error: "At least one valid product is required" }, { status: 422 })
    }

    const finalBay = isUnclaimedDoCreator
      ? null
      : bay_number !== undefined
        ? bay_number
          ? String(bay_number)
          : null
        : task.bay_number
    const finalSupervisorId: number | null =
      isAdmin && supervisor_id !== undefined
        ? supervisor_id
          ? Number(supervisor_id)
          : null
        : task.supervisor_id
          ? Number(task.supervisor_id)
          : null

    // Enforce bay uniqueness when task is or transitions to in_progress
    if (finalStatus === "in_progress" && finalBay) {
      const conflict = await checkBayConflict(adminClient, finalBay, taskId)
      if (conflict) {
        return NextResponse.json({ error: conflict.message }, { status: 409 })
      }
    }

    const now = getNowISTParts()

    // Compute clean loading_date & timestamps
    const derivedLoadingDate =
      loading_date ||
      (planned_start_time
        ? getOperationalDate(planned_start_time.slice(0, 10), planned_start_time.slice(11, 16))
        : undefined)

    const taskUpdatePayload: Record<string, unknown> = {
      description: finalDescription,
      task_type: finalTaskType,
      bay_number: finalBay,
      status: finalStatus,
      is_active: finalStatus === "in_progress",
      ...(derivedLoadingDate ? { loading_date: derivedLoadingDate } : {}),
      ...(isAdmin ? { supervisor_id: finalSupervisorId } : {}),
    }

    if (planned_start_time !== undefined) taskUpdatePayload.planned_start_time = planned_start_time || null
    if (planned_end_time !== undefined) taskUpdatePayload.planned_end_time = planned_end_time || null
    if (started_at !== undefined) taskUpdatePayload.started_at = started_at || null
    if (completed_at !== undefined) taskUpdatePayload.completed_at = completed_at || null

    if (finalStatus === "on_hold") {
      taskUpdatePayload.hold_reason = hold_reason ?? null
      taskUpdatePayload.held_at = now.utcIso
      taskUpdatePayload.held_by = user.id
    } else if (finalStatus === "completed") {
      taskUpdatePayload.hold_reason = null
      taskUpdatePayload.held_at = null
      taskUpdatePayload.held_by = null
      taskUpdatePayload.handover_pending = false
      if (!completed_at && !task.completed_at) {
        taskUpdatePayload.completed_at = submit_time || now.utcIso
      }
    } else if (finalStatus === "in_progress") {
      taskUpdatePayload.hold_reason = null
      taskUpdatePayload.held_at = null
      taskUpdatePayload.held_by = null
      taskUpdatePayload.handover_pending = false
      if (!started_at && !task.started_at) {
        taskUpdatePayload.started_at = now.utcIso
      }
      if (completed_at === undefined) taskUpdatePayload.completed_at = null
    } else {
      // planned
      taskUpdatePayload.hold_reason = null
      taskUpdatePayload.held_at = null
      taskUpdatePayload.held_by = null
      taskUpdatePayload.completed_at = null
    }

    // 1. Update loading_tasks
    const { error: taskErr } = await adminClient
      .from("loading_tasks")
      .update(taskUpdatePayload)
      .eq("id", taskId)

    if (taskErr) {
      if (taskErr.code === "23505") {
        return NextResponse.json(
          { error: `Bay ${finalBay ?? ""} already has another active DO in progress.` },
          { status: 409 },
        )
      }
      return NextResponse.json({ error: taskErr.message }, { status: 500 })
    }

    // 2. Sync vehicle_no & DO products across linked child DOs
    const { data: taskDoLinks } = await adminClient
      .from("loading_task_dos")
      .select("do_id")
      .eq("loading_task_id", taskId)
    const linkedDoIds = Array.from(
      new Set([
        ...(task.do_id ? [Number(task.do_id)] : []),
        ...((taskDoLinks ?? []).map((r) => Number(r.do_id))),
      ]),
    )

    if (cleanVehicle && (isAdmin || isUnclaimedDoCreator) && linkedDoIds.length > 0) {
      await adminClient.from("do_master").update({ vehicle_no: cleanVehicle }).in("id", linkedDoIds)
    }

    if (task.do_id && isAdmin) {
      const doMasterUpdate: Record<string, unknown> = {
        ...(cleanVehicle ? { vehicle_no: cleanVehicle } : {}),
        ...(do_number !== undefined && do_number ? { do_number: String(do_number).trim() } : {}),
        ...(physical_do_number !== undefined
          ? { physical_do_number: String(physical_do_number ?? "").trim() || null }
          : {}),
        ...(do_date !== undefined ? { do_date: do_date || null } : {}),
        ...(client_id !== undefined ? { client_id: client_id || null } : {}),
        ...(transporter_id !== undefined ? { transporter_id: transporter_id || null } : {}),
      }
      if (Object.keys(doMasterUpdate).length > 0) {
        const { error: dmErr } = await adminClient
          .from("do_master")
          .update(doMasterUpdate)
          .eq("id", task.do_id)
        if (dmErr) return NextResponse.json({ error: dmErr.message }, { status: 500 })
      }

      if (linkedDoIds.length <= 1) {
        await adminClient.from("do_master_products").delete().eq("do_master_id", task.do_id)
        await adminClient.from("do_master_products").insert(
          validProducts.map((p) => ({
            do_master_id: task.do_id,
            product_id: Number(p.product_id),
            quantity: Number(p.planned_quantity ?? p.quantity) || 0,
          })),
        )
      }
    }

    // 3. Sync loading_task_products (preserves existing IDs so child runs aren't orphaned when possible)
    const { data: existingLtp } = await adminClient
      .from("loading_task_products")
      .select("id, product_id, status, started_at, completed_at")
      .eq("loading_task_id", taskId)

    const existingIds = new Set((existingLtp ?? []).map((r) => Number(r.id)))
    const keepIds = new Set<number>()

    // Only allow at most 1 product in_progress (enforce unique index)
    let seenInProgressProduct = false

    for (let idx = 0; idx < validProducts.length; idx++) {
      const p = validProducts[idx]
      const plannedQty = Number(p.planned_quantity ?? p.quantity) || 0
      const actualQty = Number(p.quantity)
      let pStatus: "pending" | "in_progress" | "partial" | "completed" =
        p.status && ["pending", "in_progress", "partial", "completed"].includes(p.status)
          ? p.status
          : finalStatus === "completed"
            ? "completed"
            : "pending"

      if (finalStatus === "completed") {
        pStatus = "completed"
      } else if (pStatus === "in_progress") {
        if (seenInProgressProduct || finalStatus !== "in_progress") {
          pStatus = actualQty > 0 && actualQty < plannedQty ? "partial" : "pending"
        } else {
          seenInProgressProduct = true
        }
      }

      const rowId = p.id ? Number(p.id) : null
      if (rowId && existingIds.has(rowId)) {
        keepIds.add(rowId)
        const existingRow = (existingLtp ?? []).find((r) => Number(r.id) === rowId)

        const resolvedStartedAt =
          p.started_at !== undefined
            ? (p.started_at || null)
            : (existingRow?.started_at ?? (pStatus !== "pending" ? started_at || now.utcIso : null))

        const resolvedCompletedAt =
          p.completed_at !== undefined
            ? (p.completed_at || null)
            : pStatus === "completed"
              ? (existingRow?.completed_at || completed_at || submit_time || now.utcIso)
              : null

        const { error: updProdErr } = await adminClient
          .from("loading_task_products")
          .update({
            product_id: Number(p.product_id),
            planned_quantity: plannedQty,
            actual_quantity: pStatus === "completed" || pStatus === "partial" || actualQty > 0 ? actualQty : null,
            status: pStatus,
            sort_order: idx,
            started_at: resolvedStartedAt,
            completed_at: resolvedCompletedAt,
          })
          .eq("id", rowId)
        if (updProdErr) return NextResponse.json({ error: updProdErr.message }, { status: 500 })

        // Sync loading_task_product_runs so supervisor contribution & lifecycle views reflect edits
        if (Array.isArray(p.runs) && p.runs.length > 0) {
          for (const r of p.runs) {
            if (!r.id) continue
            const runPatch: Record<string, unknown> = {}
            if (r.quantity_loaded !== undefined) runPatch.quantity_loaded = Number(r.quantity_loaded) || 0
            if (r.started_at !== undefined) runPatch.started_at = r.started_at || null
            if (r.ended_at !== undefined) runPatch.ended_at = r.ended_at || null
            if (Object.keys(runPatch).length > 0) {
              await adminClient
                .from("loading_task_product_runs")
                .update(runPatch)
                .eq("id", Number(r.id))
                .eq("loading_task_product_id", rowId)
            }
          }
        } else {
          const { data: existingRuns } = await adminClient
            .from("loading_task_product_runs")
            .select("id")
            .eq("loading_task_product_id", rowId)
          if (existingRuns && existingRuns.length === 1) {
            const singleRunPatch: Record<string, unknown> = {
              product_id: Number(p.product_id),
              quantity_loaded: actualQty,
            }
            if (p.started_at !== undefined) singleRunPatch.started_at = resolvedStartedAt
            if (p.completed_at !== undefined) singleRunPatch.ended_at = resolvedCompletedAt
            await adminClient
              .from("loading_task_product_runs")
              .update(singleRunPatch)
              .eq("id", Number(existingRuns[0].id))
          }
        }
      } else {
        const { data: insertedRow, error: insProdErr } = await adminClient
          .from("loading_task_products")
          .insert([
            {
              loading_task_id: taskId,
              do_id: p.do_id ?? task.do_id ?? null,
              product_id: Number(p.product_id),
              planned_quantity: plannedQty,
              actual_quantity: pStatus === "completed" || pStatus === "partial" || actualQty > 0 ? actualQty : null,
              status: pStatus,
              sort_order: idx,
              started_at: p.started_at !== undefined ? (p.started_at || null) : (pStatus !== "pending" ? started_at || now.utcIso : null),
              completed_at: p.completed_at !== undefined ? (p.completed_at || null) : (pStatus === "completed" ? completed_at || submit_time || now.utcIso : null),
              started_by: user.id,
              ...(pStatus === "completed" ? { ended_by: user.id } : {}),
            },
          ])
          .select("id")
          .single()
        if (insProdErr) return NextResponse.json({ error: insProdErr.message }, { status: 500 })
        if (insertedRow) keepIds.add(Number(insertedRow.id))
      }
    }

    const removeIds = Array.from(existingIds).filter((eid) => !keepIds.has(eid))
    if (removeIds.length > 0) {
      await adminClient.from("loading_task_product_runs").delete().in("loading_task_product_id", removeIds)
      await adminClient.from("loading_task_products").delete().in("id", removeIds)
    }

    // 4. Sync or create submission when completed (or remove submission if admin reopened task)
    if (finalStatus === "completed") {
      let targetSubId = submission_id ? Number(submission_id) : null
      if (!targetSubId) {
        const { data: existingSub } = await adminClient
          .from("loading_task_submissions")
          .select("id")
          .eq("loading_task_id", taskId)
          .limit(1)
        if (existingSub && existingSub.length > 0) {
          targetSubId = Number(existingSub[0].id)
        }
      }

      if (targetSubId) {
        const { error: subErr } = await adminClient
          .from("loading_task_submissions")
          .update({
            ...(submit_time ? { submit_time } : {}),
            ...(remark !== undefined && remark !== null ? { remark } : {}),
          })
          .eq("id", targetSubId)
        if (subErr) return NextResponse.json({ error: subErr.message }, { status: 500 })
      } else {
        const { data: newSub, error: subInsErr } = await adminClient
          .from("loading_task_submissions")
          .insert([
            {
              loading_task_id: taskId,
              submit_time: submit_time || now.utcIso,
              remark: remark || `Vehicle: ${cleanVehicle} | Bay: ${finalBay ?? ""}`,
            },
          ])
          .select("id")
          .single()
        if (subInsErr) return NextResponse.json({ error: subInsErr.message }, { status: 500 })
        targetSubId = newSub ? Number(newSub.id) : null
      }

      if (targetSubId) {
        await adminClient
          .from("loading_task_submission_products")
          .delete()
          .eq("loading_task_submission_id", targetSubId)

        const { error: spErr } = await adminClient
          .from("loading_task_submission_products")
          .insert(
            validProducts.map((p) => ({
              loading_task_submission_id: targetSubId,
              product_id: Number(p.product_id),
              quantity: Math.round(Number(p.quantity) || 0),
            })),
          )
        if (spErr) return NextResponse.json({ error: spErr.message }, { status: 500 })
      }
    } else if (isAdmin) {
      // Reopened from completed -> clear submission rows so reports don't treat it as submitted yet
      const { data: subsToDrop } = await adminClient
        .from("loading_task_submissions")
        .select("id")
        .eq("loading_task_id", taskId)
      for (const s of subsToDrop ?? []) {
        await adminClient.from("loading_task_submission_products").delete().eq("loading_task_submission_id", s.id)
      }
      await adminClient.from("loading_task_submissions").delete().eq("loading_task_id", taskId)
    }

    // 5. Release previously locked loaders and replace assignments
    await adminClient
      .from("loaders")
      .update({ status: "available", current_task_id: null })
      .eq("current_task_id", taskId)

    await adminClient.from("loading_task_assignments").delete().eq("loading_task_id", taskId)
    const assignmentStatus =
      finalStatus === "in_progress"
        ? "active"
        : finalStatus === "planned"
          ? "paused"
          : "completed"

    const uniqueLoaderIds = Array.from(new Set(loader_ids.map(Number).filter((n) => n > 0)))
    if (uniqueLoaderIds.length > 0) {
      await adminClient.from("loading_task_assignments").insert(
        uniqueLoaderIds.map((lid) => ({
          loading_task_id: taskId,
          loader_id: lid,
          status: assignmentStatus,
        })),
      )
      if (finalStatus === "in_progress") {
        await adminClient
          .from("loaders")
          .update({ status: "busy", current_task_id: taskId })
          .in("id", uniqueLoaderIds)
      }
    }

    await adminClient.from("loading_task_bopt_assignments").delete().eq("loading_task_id", taskId)
    const uniqueBoptIds = Array.from(new Set(bopt_ids.map(Number).filter((n) => n > 0)))
    if (uniqueBoptIds.length > 0) {
      await adminClient.from("loading_task_bopt_assignments").insert(
        uniqueBoptIds.map((bid) => ({
          loading_task_id: taskId,
          bopt_id: bid,
        })),
      )
    }

    // 6. Keep team session & single-contributor run quantities synced cleanly when admin edits
    const { data: activeSess } = await adminClient
      .from("loading_task_team_sessions")
      .select("id")
      .eq("loading_task_id", taskId)
      .order("id", { ascending: false })
      .limit(1)

    if (activeSess && activeSess.length > 0 && finalSupervisorId) {
      const [{ data: lRows }, { data: bRows }] = await Promise.all([
        uniqueLoaderIds.length > 0
          ? adminClient.from("loaders").select("id, name").in("id", uniqueLoaderIds)
          : Promise.resolve({ data: [] as Array<{ id: number; name: string }> }),
        uniqueBoptIds.length > 0
          ? adminClient.from("bopts").select("id, name").in("id", uniqueBoptIds)
          : Promise.resolve({ data: [] as Array<{ id: number; name: string }> }),
      ])
      const lMap = new Map((lRows ?? []).map((r) => [Number(r.id), String(r.name)]))
      const bMap = new Map((bRows ?? []).map((r) => [Number(r.id), String(r.name)]))

      await adminClient
        .from("loading_task_team_sessions")
        .update({
          supervisor_id: finalSupervisorId,
          bay_number: finalBay,
          loader_ids: uniqueLoaderIds,
          loader_names: uniqueLoaderIds.map((lid) => lMap.get(lid) ?? `Loader #${lid}`),
          bopt_ids: uniqueBoptIds,
          bopt_names: uniqueBoptIds.map((bid) => bMap.get(bid) ?? `BOPT #${bid}`),
          is_active: finalStatus === "in_progress",
        })
        .eq("id", activeSess[0].id)
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save ticket" },
      { status: 500 },
    )
  }
}

// ── DELETE: remove task cleanly at ANY stage (cascades all children & frees resources) ─
export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params
    const taskId = Number(id)
    if (!id || Number.isNaN(taskId)) {
      return NextResponse.json({ error: "Invalid id" }, { status: 400 })
    }

    const adminClient = getAdminClient()
    const { user, error: authErr } = await getAuthenticatedDbUser(req, adminClient)
    if (authErr || !user) return authErr!

    const { data: task, error: fetchErr } = await adminClient
      .from("loading_tasks")
      .select("id, do_id, supervisor_id, created_by, status, created_at")
      .eq("id", taskId)
      .single()

    if (fetchErr || !task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 })
    }

    const isAdmin = user.role === "admin"
    const isOwner = task.supervisor_id === user.id
    const isUnclaimedDoCreator =
      user.role === "do_supervisor" &&
      task.supervisor_id === null &&
      task.status === "planned" &&
      (!task.created_by || task.created_by === user.id)

    if (!isAdmin && !isOwner && !isUnclaimedDoCreator) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }
    if (!isAdmin && !isUnclaimedDoCreator && !withinEditWindow(task.created_at as string | null)) {
      return NextResponse.json({ error: "Delete window expired (24 hours)" }, { status: 403 })
    }

    // Collect all linked DO IDs before deleting
    const { data: linkedDos } = await adminClient
      .from("loading_task_dos")
      .select("do_id")
      .eq("loading_task_id", taskId)
    const allDoIds = Array.from(
      new Set([
        ...(task.do_id ? [Number(task.do_id)] : []),
        ...((linkedDos ?? []).map((r) => Number(r.do_id))),
      ]),
    )

    // Release any locked loaders first
    await adminClient
      .from("loaders")
      .update({ status: "available", current_task_id: null })
      .eq("current_task_id", taskId)

    // Delete submission products first
    const { data: subs } = await adminClient
      .from("loading_task_submissions")
      .select("id")
      .eq("loading_task_id", taskId)

    for (const sub of subs ?? []) {
      await adminClient
        .from("loading_task_submission_products")
        .delete()
        .eq("loading_task_submission_id", sub.id)
    }

    // Cascade delete child tables in FK order
    await Promise.all([
      adminClient.from("loading_task_events").delete().eq("loading_task_id", taskId),
      adminClient.from("loading_task_product_runs").delete().eq("loading_task_id", taskId),
      adminClient.from("loading_snapshots").delete().eq("loading_task_id", taskId),
      adminClient.from("loader_contributions").delete().eq("loading_task_id", taskId),
    ])

    await adminClient.from("loading_task_team_sessions").delete().eq("loading_task_id", taskId)
    await adminClient.from("loading_task_products").delete().eq("loading_task_id", taskId)
    await adminClient.from("loading_task_dos").delete().eq("loading_task_id", taskId)
    await adminClient.from("loading_task_submissions").delete().eq("loading_task_id", taskId)
    await adminClient.from("loading_task_assignments").delete().eq("loading_task_id", taskId)
    await adminClient.from("loading_task_bopt_assignments").delete().eq("loading_task_id", taskId)

    const { error: delTaskErr } = await adminClient.from("loading_tasks").delete().eq("id", taskId)
    if (delTaskErr) {
      return NextResponse.json({ error: delTaskErr.message }, { status: 500 })
    }

    // Clean up all orphaned auto-created DF-* DO masters or unmark manual DOs as unassigned
    for (const did of allDoIds) {
      const [{ data: siblingsA }, { data: siblingsB }] = await Promise.all([
        adminClient.from("loading_tasks").select("id").eq("do_id", did).limit(1),
        adminClient.from("loading_task_dos").select("id").eq("do_id", did).limit(1),
      ])
      if ((!siblingsA || siblingsA.length === 0) && (!siblingsB || siblingsB.length === 0)) {
        const { data: dm } = await adminClient
          .from("do_master")
          .select("id, do_number")
          .eq("id", did)
          .single()
        if (dm && String(dm.do_number ?? "").startsWith("DF-")) {
          await adminClient.from("do_master_products").delete().eq("do_master_id", dm.id)
          await adminClient.from("do_master").delete().eq("id", dm.id)
        } else if (dm) {
          await adminClient.from("do_master").update({ is_assigned: false }).eq("id", dm.id)
        }
      }
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete ticket" },
      { status: 500 },
    )
  }
}

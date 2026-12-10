import { NextRequest, NextResponse } from "next/server"
import {
  getAdminClient,
  getAuthenticatedDbUser,
  canManageDoTask,
  getNowISTParts,
  generateNextAutoDoNumber,
  DO_TASK_FULL_SELECT,
  createTeamSessionAndSyncAssignments,
  recordTaskEvent,
} from "@/lib/server-do-tasks"
import { formatVehicleNumber, getVehicleValidationError } from "@/utils/vehicle-validation"

interface CreateDoTaskProductInput {
  productCode: string
  quantity: number
}

export async function GET(req: NextRequest) {
  try {
    const adminClient = getAdminClient()
    const { user, error: authErr } = await getAuthenticatedDbUser(req, adminClient)
    if (authErr || !user) return authErr!

    const statusParam = req.nextUrl.searchParams.get("status")
    const mineOnly = req.nextUrl.searchParams.get("mine") === "true"
    const contributedByMe = req.nextUrl.searchParams.get("contributedByMe") === "true"
    const targetDate = req.nextUrl.searchParams.get("date")
    const dateFrom = req.nextUrl.searchParams.get("dateFrom")
    const dateTo = req.nextUrl.searchParams.get("dateTo")
    const includeOpen = req.nextUrl.searchParams.get("includeOpen") !== "false"
    const recentMinutesRaw = Number(req.nextUrl.searchParams.get("includeRecentCompletedMinutes"))
    const recentMinutes =
      Number.isFinite(recentMinutesRaw) && recentMinutesRaw > 0 ? Math.min(120, recentMinutesRaw) : 0
    const recentCutoffIso = recentMinutes > 0
      ? new Date(Date.now() - recentMinutes * 60 * 1000).toISOString()
      : null

    let contributedTaskIds: number[] | null = null
    let dateMatchedRunTaskIds: number[] = []
    if (contributedByMe) {
      const [{ data: runTasks }, { data: sessTasks }] = await Promise.all([
        adminClient
          .from("loading_task_product_runs")
          .select("loading_task_id, operational_date")
          .eq("supervisor_id", user.id),
        adminClient
          .from("loading_task_team_sessions")
          .select("loading_task_id")
          .eq("supervisor_id", user.id),
      ])
      const idSet = new Set<number>()
      const dateSet = new Set<number>()
      for (const r of runTasks ?? []) {
        const tid = Number(r.loading_task_id)
        idSet.add(tid)
        const opDate = r.operational_date ? String(r.operational_date) : null
        if (targetDate && opDate === targetDate) {
          dateSet.add(tid)
        } else if (dateFrom && dateTo && opDate && opDate >= dateFrom && opDate <= dateTo) {
          dateSet.add(tid)
        }
      }
      for (const s of sessTasks ?? []) idSet.add(Number(s.loading_task_id))
      contributedTaskIds = Array.from(idSet)
      dateMatchedRunTaskIds = Array.from(dateSet)
    }

    const selectFields = contributedByMe
      ? `${DO_TASK_FULL_SELECT},
         loading_task_submissions (
           id,
           submit_time,
           remark,
           loading_task_submission_products (
             product_id,
             quantity,
             product:product_id ( unit, unit_weight )
           )
         )`
      : DO_TASK_FULL_SELECT

    let query = adminClient
      .from("loading_tasks")
      .select(selectFields)
      .order("created_at", { ascending: false })

    if (recentCutoffIso) {
      const baseStatuses = statusParam
        ? statusParam.split(",").map((s) => s.trim()).filter((s) => s && s !== "completed")
        : ["planned", "in_progress"]
      const orParts = [
        baseStatuses.length > 0 ? `status.in.(${baseStatuses.join(",")})` : null,
        `and(status.eq.completed,completed_at.gte.${recentCutoffIso})`,
      ].filter(Boolean)
      query = query.or(orParts.join(","))
    } else if (statusParam && statusParam !== "all") {
      const statuses = statusParam.split(",").map((s) => s.trim()).filter(Boolean)
      if (statuses.length === 1) query = query.eq("status", statuses[0])
      else if (statuses.length > 1) query = query.in("status", statuses)
    } else if (!statusParam) {
      query = query.in("status", ["planned", "in_progress"])
    }

    if (contributedTaskIds !== null) {
      if (contributedTaskIds.length > 0) {
        query = query.or(`supervisor_id.eq.${user.id},held_by.eq.${user.id},id.in.(${contributedTaskIds.join(",")})`)
      } else {
        query = query.or(`supervisor_id.eq.${user.id},held_by.eq.${user.id}`)
      }
    } else if (mineOnly) {
      query = query.eq("supervisor_id", user.id)
    }

    if (targetDate) {
      const dateParts = [
        `loading_date.eq.${targetDate}`,
        includeOpen ? `status.in.(planned,in_progress,on_hold)` : null,
        dateMatchedRunTaskIds.length > 0 ? `id.in.(${dateMatchedRunTaskIds.join(",")})` : null,
      ].filter(Boolean)
      query = query.or(dateParts.join(","))
    } else if (dateFrom && dateTo) {
      const rangeCond = `and(loading_date.gte.${dateFrom},loading_date.lte.${dateTo})`
      const rangeParts = [
        rangeCond,
        dateMatchedRunTaskIds.length > 0 ? `id.in.(${dateMatchedRunTaskIds.join(",")})` : null,
      ].filter(Boolean)
      query = query.or(rangeParts.join(","))
    }

    const { data, error } = await query
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ tasks: data ?? [], currentUserId: user.id })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch tasks" },
      { status: 500 },
    )
  }
}

export async function POST(req: NextRequest) {
  let createdDoId: number | null = null
  let createdTaskId: number | null = null

  try {
    const adminClient = getAdminClient()
    const { user, error: authErr } = await getAuthenticatedDbUser(req, adminClient)
    if (authErr || !user) return authErr!

    if (!canManageDoTask(user.role)) {
      return NextResponse.json(
        { error: "Forbidden — only loading supervisors or admins can create DO tasks" },
        { status: 403 },
      )
    }

    const body = await req.json()
    const physicalDoNumber = String(body.physicalDoNumber ?? "").trim() || null
    const requestedDoNumber = String(body.doNumber ?? "").trim()
    const doNumber = requestedDoNumber || (await generateNextAutoDoNumber(adminClient))
    const taskType: "loading" | "unloading" = body.taskType === "unloading" ? "unloading" : "loading"
    const formattedVehicle = formatVehicleNumber(String(body.vehicleNo ?? "").trim())
    const bayNumber = String(body.bayNumber ?? "").trim()
    const clientId = body.clientId ? Number(body.clientId) : null
    const transporterId = body.transporterId ? Number(body.transporterId) : null
    const shiftId = body.shiftId ? Number(body.shiftId) : null
    const requestedSupervisorId = body.supervisorId ? Number(body.supervisorId) : null
    const isPrivileged = user.role === "admin" || user.role === "warehouse_incharge"
    const productsInput: CreateDoTaskProductInput[] = Array.isArray(body.products) ? body.products : []
    const loaderIds: number[] = Array.isArray(body.loaderIds)
      ? Array.from(new Set(body.loaderIds.map(Number).filter((n: number) => n > 0)))
      : []
    const boptIds: number[] = Array.isArray(body.boptIds)
      ? Array.from(new Set(body.boptIds.map(Number).filter((n: number) => n > 0)))
      : []

    if (!formattedVehicle) {
      return NextResponse.json({ error: "Vehicle number is required" }, { status: 400 })
    }
    const vehicleErr = getVehicleValidationError(formattedVehicle)
    if (vehicleErr) {
      return NextResponse.json({ error: `Invalid vehicle number: ${vehicleErr}` }, { status: 400 })
    }
    if (!bayNumber) {
      return NextResponse.json({ error: "Bay number is required" }, { status: 400 })
    }

    if (user.role === "admin" && !requestedSupervisorId) {
      return NextResponse.json({ error: "Please select a supervisor to assign this DO" }, { status: 400 })
    }

    let assignedSupervisorId = user.id
    if (isPrivileged && requestedSupervisorId) {
      const { data: supRow, error: supErr } = await adminClient
        .from("users")
        .select("id, is_active")
        .eq("id", requestedSupervisorId)
        .single()
      if (supErr || !supRow || supRow.is_active === false) {
        return NextResponse.json({ error: "Selected supervisor is invalid or inactive" }, { status: 400 })
      }
      assignedSupervisorId = Number(supRow.id)
    }

    if (!isPrivileged) {
      if (loaderIds.length === 0) {
        return NextResponse.json({ error: "Select at least one loader" }, { status: 400 })
      }
      if (boptIds.length === 0) {
        return NextResponse.json({ error: "Select at least one BOPT operator" }, { status: 400 })
      }
    }

    const needsTeamOnStart = loaderIds.length === 0 || boptIds.length === 0

    const validProducts = productsInput
      .map((p) => ({
        productCode: String(p.productCode ?? "").trim(),
        quantity: Number(p.quantity),
      }))
      .filter((p) => p.productCode && Number.isFinite(p.quantity) && p.quantity > 0)

    if (validProducts.length === 0) {
      return NextResponse.json({ error: "Add at least one product with quantity > 0" }, { status: 400 })
    }

    // Resolve product IDs from product_code
    const codes = Array.from(new Set(validProducts.map((p) => p.productCode)))
    const { data: productRows, error: prodLookupErr } = await adminClient
      .from("product")
      .select("id, product_code")
      .in("product_code", codes)

    if (prodLookupErr) {
      return NextResponse.json({ error: prodLookupErr.message }, { status: 500 })
    }

    const codeToId = new Map<string, number>()
    for (const row of productRows ?? []) {
      codeToId.set(String(row.product_code), Number(row.id))
    }

    const resolvedProducts = validProducts.map((p, idx) => {
      const pid = codeToId.get(p.productCode)
      if (!pid) {
        throw new Error(`Unknown product code: ${p.productCode}`)
      }
      return { product_id: pid, quantity: p.quantity, sort_order: idx }
    })

    const now = getNowISTParts()

    // 1. Insert do_master (regenerate sequence if an auto DO number raced)
    let finalDoNumber = doNumber
    if (finalDoNumber.startsWith("DF-")) {
      const { data: existing } = await adminClient
        .from("do_master")
        .select("id")
        .eq("do_number", finalDoNumber)
        .limit(1)
      if (existing && existing.length > 0) {
        finalDoNumber = await generateNextAutoDoNumber(adminClient)
      }
    }

    const { data: doRow, error: doErr } = await adminClient
      .from("do_master")
      .insert([
        {
          do_number: finalDoNumber,
          physical_do_number: physicalDoNumber,
          do_date: now.istDate,
          vehicle_no: formattedVehicle,
          is_assigned: true,
          ...(clientId ? { client_id: clientId } : {}),
          ...(transporterId ? { transporter_id: transporterId } : {}),
        },
      ])
      .select("id")
      .single()

    if (doErr || !doRow) {
      return NextResponse.json(
        { error: doErr?.message || "Failed to create DO" },
        { status: 500 },
      )
    }
    createdDoId = Number(doRow.id)

    // 2. Insert do_master_products
    const { error: doProdErr } = await adminClient
      .from("do_master_products")
      .insert(
        resolvedProducts.map((p) => ({
          do_master_id: createdDoId,
          product_id: p.product_id,
          quantity: p.quantity,
        })),
      )

    if (doProdErr) {
      throw new Error(`Failed to save DO products: ${doProdErr.message}`)
    }

    // 3. Insert loading_tasks in `planned` state (no start/end timestamp yet)
    const description = taskType === "unloading" ? `UNLOADING:${formattedVehicle}` : formattedVehicle

    const { data: taskRow, error: taskErr } = await adminClient
      .from("loading_tasks")
      .insert([
        {
          do_id: createdDoId,
          supervisor_id: assignedSupervisorId,
          loading_date: now.operationalDate,
          bay_number: bayNumber,
          description,
          task_type: taskType,
          status: "planned",
          is_active: false,
          handover_pending: needsTeamOnStart,
          planned_start_time: null,
          planned_end_time: null,
          started_at: null,
          completed_at: null,
          ...(shiftId ? { shift_id: shiftId } : {}),
        },
      ])
      .select("id")
      .single()

    if (taskErr || !taskRow) {
      throw new Error(taskErr?.message || "Failed to create loading task")
    }
    createdTaskId = Number(taskRow.id)

    // 4. Insert loading_task_products (per-product start/end tracker)
    const { error: ltpErr } = await adminClient
      .from("loading_task_products")
      .insert(
        resolvedProducts.map((p) => ({
          loading_task_id: createdTaskId,
          product_id: p.product_id,
          planned_quantity: p.quantity,
          actual_quantity: null,
          status: "pending",
          started_at: null,
          completed_at: null,
          sort_order: p.sort_order,
        })),
      )

    if (ltpErr) {
      throw new Error(`Failed to initialize product tracking rows: ${ltpErr.message}`)
    }

    // 5. Create initial team session snapshot & active loader/BOPT assignments (if team provided)
    const sessionId =
      loaderIds.length > 0 || boptIds.length > 0
        ? await createTeamSessionAndSyncAssignments(adminClient, {
            taskId: createdTaskId,
            supervisorId: assignedSupervisorId,
            bayNumber,
            sessionType: "initial",
            loaderIds,
            boptIds,
            lockLoaders: false,
            nowUtcIso: now.utcIso,
          })
        : null

    // 6. Log lifecycle creation event
    await recordTaskEvent(adminClient, {
      loadingTaskId: createdTaskId,
      eventType: "created",
      actorId: user.id,
      toSupervisorId: assignedSupervisorId !== user.id ? assignedSupervisorId : null,
      teamSessionId: sessionId,
      bayNumber,
      metadata: {
        do_number: finalDoNumber,
        vehicle_no: formattedVehicle,
        task_type: taskType,
      },
      createdAt: now.utcIso,
    })

    return NextResponse.json({
      success: true,
      taskId: createdTaskId,
      doId: createdDoId,
    })
  } catch (err) {
    // Best-effort rollback on failure
    try {
      const adminClient = getAdminClient()
      if (createdTaskId) {
        await adminClient.from("loading_task_products").delete().eq("loading_task_id", createdTaskId)
        await adminClient.from("loading_task_assignments").delete().eq("loading_task_id", createdTaskId)
        await adminClient.from("loading_task_bopt_assignments").delete().eq("loading_task_id", createdTaskId)
        await adminClient.from("loading_tasks").delete().eq("id", createdTaskId)
      }
      if (createdDoId) {
        await adminClient.from("do_master_products").delete().eq("do_master_id", createdDoId)
        await adminClient.from("do_master").delete().eq("id", createdDoId)
      }
    } catch (rollbackErr) {
      console.error("Rollback error in POST /api/do-tasks:", rollbackErr)
    }

    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create DO task" },
      { status: 500 },
    )
  }
}

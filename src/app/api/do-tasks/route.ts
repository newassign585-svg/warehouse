import { NextRequest, NextResponse } from "next/server"
import {
  getAdminClient,
  getAuthenticatedDbUser,
  canManageDoTask,
  getNowISTParts,
  generateNextAutoDoNumber,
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
    const recentMinutesRaw = Number(req.nextUrl.searchParams.get("includeRecentCompletedMinutes"))
    const recentMinutes =
      Number.isFinite(recentMinutesRaw) && recentMinutesRaw > 0 ? Math.min(120, recentMinutesRaw) : 0
    const recentCutoffIso = recentMinutes > 0
      ? new Date(Date.now() - recentMinutes * 60 * 1000).toISOString()
      : null

    let query = adminClient
      .from("loading_tasks")
      .select(`
        id,
        do_id,
        supervisor_id,
        loading_date,
        description,
        bay_number,
        planned_start_time,
        planned_end_time,
        started_at,
        completed_at,
        status,
        task_type,
        is_active,
        shift_id,
        created_at,
        do_master:do_id (
          id,
          do_number,
          physical_do_number,
          do_date,
          vehicle_no,
          client:client_id ( id, name ),
          transporter:transporter_id ( id, name )
        ),
        users:supervisor_id ( id, name ),
        loading_task_assignments (
          id,
          loader_id,
          status,
          loaders:loader_id ( id, name, status )
        ),
        loading_task_bopt_assignments (
          bopt_id,
          bopts:bopt_id ( id, name )
        ),
        loading_task_products (
          id,
          product_id,
          planned_quantity,
          actual_quantity,
          status,
          started_at,
          completed_at,
          sort_order,
          product:product_id ( id, product_code, name, unit, unit_weight )
        )
      `)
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
    } else if (statusParam) {
      const statuses = statusParam.split(",").map((s) => s.trim()).filter(Boolean)
      if (statuses.length === 1) query = query.eq("status", statuses[0])
      else if (statuses.length > 1) query = query.in("status", statuses)
    } else {
      query = query.in("status", ["planned", "in_progress"])
    }

    if (mineOnly) {
      query = query.eq("supervisor_id", user.id)
    }

    const { data, error } = await query
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({ tasks: data ?? [] })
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
    if (loaderIds.length === 0) {
      return NextResponse.json({ error: "Select at least one loader" }, { status: 400 })
    }
    if (boptIds.length === 0) {
      return NextResponse.json({ error: "Select at least one BOPT operator" }, { status: 400 })
    }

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
          supervisor_id: user.id,
          loading_date: now.operationalDate,
          bay_number: bayNumber,
          description,
          task_type: taskType,
          status: "planned",
          is_active: false,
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

    // 5. Insert loader assignments (marked "paused" until loading actually starts; satisfies DB check constraint)
    const { error: assignErr } = await adminClient
      .from("loading_task_assignments")
      .insert(
        loaderIds.map((lid) => ({
          loading_task_id: createdTaskId,
          loader_id: lid,
          status: "paused",
        })),
      )

    if (assignErr) {
      throw new Error(`Failed to assign loaders: ${assignErr.message}`)
    }

    // 6. Insert BOPT assignments
    const { error: boptErr } = await adminClient
      .from("loading_task_bopt_assignments")
      .insert(
        boptIds.map((bid) => ({
          loading_task_id: createdTaskId,
          bopt_id: bid,
        })),
      )

    if (boptErr) {
      throw new Error(`Failed to assign BOPT operators: ${boptErr.message}`)
    }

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

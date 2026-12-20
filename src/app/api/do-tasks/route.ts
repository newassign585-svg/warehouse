import { NextRequest, NextResponse } from "next/server"
import {
  getAdminClient,
  getAuthenticatedDbUser,
  canCreateDoTask,
  getNowISTParts,
  generateNextAutoDoNumber,
  DO_TASK_FULL_SELECT,
  createTeamSessionAndSyncAssignments,
  recordTaskEvent,
} from "@/lib/server-do-tasks"
import { computeProductEtcMinutes } from "@/lib/truck-types"
import { UNLOAD_REASONS, isValidUnloadReason } from "@/lib/reason-masters"
import { formatVehicleNumber, getVehicleValidationError } from "@/utils/vehicle-validation"

interface CreateDoTaskProductInput {
  productId?: number
  productCode: string
  quantity: number
}

interface CreateDoBlockInput {
  doNumber?: string
  physicalDoNumber?: string
  existingDoId?: number
  products: CreateDoTaskProductInput[]
}

export async function GET(req: NextRequest) {
  try {
    const adminClient = getAdminClient()
    const { user, error: authErr } = await getAuthenticatedDbUser(req, adminClient)
    if (authErr || !user) return authErr!

    const statusParam = req.nextUrl.searchParams.get("status")
    const mineOnly = req.nextUrl.searchParams.get("mine") === "true"
    const unassignedOnly = req.nextUrl.searchParams.get("unassigned") === "true"
    const completedLoadedForUnload = req.nextUrl.searchParams.get("completedLoadedForUnload") === "true"
    const openForVehicleRaw = req.nextUrl.searchParams.get("openForVehicle")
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

    if (completedLoadedForUnload) {
      const { data: loadedTasks, error: ltErr } = await adminClient
        .from("loading_tasks")
        .select(
          `${DO_TASK_FULL_SELECT},
           loading_task_submissions (
             id,
             loading_task_submission_products (
               product_id,
               quantity,
               product:product_id ( id, product_code, name, unit, unit_weight )
             )
           )`,
        )
        .or("task_type.eq.loading,task_type.is.null")
        .eq("status", "completed")
        .order("completed_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: false })
        .limit(500)

      if (ltErr) {
        return NextResponse.json({ error: ltErr.message }, { status: 500 })
      }

      const onlyLoadingTasks = (loadedTasks ?? []).filter(
        (t) => !(typeof t.description === "string" && t.description.startsWith("UNLOADING:")),
      )

      const sourceIds = onlyLoadingTasks.map((t) => Number(t.id))
      const unloadedBySourceProduct = new Map<number, Map<number, number>>()

      if (sourceIds.length > 0) {
        const { data: priorUnloads } = await adminClient
          .from("loading_tasks")
          .select("id, source_task_id, status, loading_task_products ( product_id, planned_quantity, actual_quantity )")
          .in("source_task_id", sourceIds)

        for (const u of priorUnloads ?? []) {
          const sid = Number(u.source_task_id)
          if (!sid) continue
          const prodMap = unloadedBySourceProduct.get(sid) ?? new Map<number, number>()
          const uProds = (u.loading_task_products as Array<{ product_id: number; planned_quantity: number; actual_quantity: number | null }> | null) ?? []
          for (const up of uProds) {
            const qty =
              u.status === "completed" && up.actual_quantity !== null && up.actual_quantity !== undefined
                ? Number(up.actual_quantity) || 0
                : Number(up.planned_quantity) || 0
            prodMap.set(Number(up.product_id), (prodMap.get(Number(up.product_id)) ?? 0) + qty)
          }
          unloadedBySourceProduct.set(sid, prodMap)
        }
      }

      const enriched = onlyLoadingTasks.map((t) => {
        const prodMap = unloadedBySourceProduct.get(Number(t.id))
        const rawLtp = (t.loading_task_products as Array<Record<string, unknown>> | null) ?? []
        const subs = (t.loading_task_submissions as Array<{ loading_task_submission_products?: Array<Record<string, unknown>> }> | null) ?? []
        const fallbackSubProds = subs[0]?.loading_task_submission_products ?? []

        const baseProducts =
          rawLtp.length > 0
            ? rawLtp
            : fallbackSubProds.map((sp, idx) => ({
                id: idx + 1,
                do_id: t.do_id,
                product_id: sp.product_id,
                planned_quantity: sp.quantity,
                actual_quantity: sp.quantity,
                product: sp.product,
              }))

        const products = baseProducts.map((p) => {
          const loadedQty = Number(p.actual_quantity ?? p.planned_quantity) || 0
          const alreadyUnloaded = prodMap?.get(Number(p.product_id)) ?? 0
          return {
            ...p,
            loaded_quantity: loadedQty,
            already_unloaded_quantity: alreadyUnloaded,
            remaining_unloadable_quantity: Math.max(0, loadedQty - alreadyUnloaded),
          }
        })
        return { ...t, loading_task_products: products }
      })

      return NextResponse.json({ tasks: enriched })
    }

    // Lookup existing open dock sessions for a vehicle (used to offer late add-on DO attachment)
    if (openForVehicleRaw) {
      const formattedVeh = formatVehicleNumber(openForVehicleRaw.trim())
      const { data: openData, error: openErr } = await adminClient
        .from("loading_tasks")
        .select(DO_TASK_FULL_SELECT)
        .in("status", ["planned", "in_progress", "on_hold"])
        .order("created_at", { ascending: false })
        .limit(40)

      if (openErr) {
        return NextResponse.json({ error: openErr.message }, { status: 500 })
      }

      const normTarget = formattedVeh.replace(/\s+/g, "").toUpperCase()
      const matches = (openData ?? []).filter((t) => {
        const dm = Array.isArray(t.do_master) ? t.do_master[0] : t.do_master
        const veh =
          (dm as { vehicle_no?: string } | null)?.vehicle_no ||
          String(t.description ?? "").replace(/^UNLOADING:/, "")
        return veh.replace(/\s+/g, "").toUpperCase() === normTarget
      })

      return NextResponse.json({ tasks: matches, currentUserId: user.id })
    }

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

    const includeSubmissions =
      contributedByMe || req.nextUrl.searchParams.get("includeSubmissions") === "true"

    const selectFields = includeSubmissions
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

    if (unassignedOnly) {
      query = query.is("supervisor_id", null)
    } else if (contributedTaskIds !== null) {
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

    const rawTasks = (data ?? []) as unknown as Array<Record<string, unknown>>
    const loadingIds = rawTasks
      .filter((t) => t.task_type !== "unloading")
      .map((t) => Number(t.id))
      .filter((n) => Number.isFinite(n) && n > 0)

    const unloadsBySource = new Map<
      number,
      Array<{ id: number; status: string; unload_reason: string | null; weight_tonnes: number }>
    >()
    const unloadedQtyMapBySource = new Map<number, Record<number, number>>()

    if (loadingIds.length > 0) {
      const { data: linkedRows } = await adminClient
        .from("loading_tasks")
        .select(
          "id, source_task_id, status, unload_reason, loading_task_products ( product_id, planned_quantity, actual_quantity, product:product_id ( unit_weight ) )",
        )
        .in("source_task_id", loadingIds)
        .order("id", { ascending: true })

      for (const u of linkedRows ?? []) {
        const sid = Number(u.source_task_id)
        if (!sid) continue
        const prods =
          (u.loading_task_products as Array<{
            product_id?: number
            planned_quantity: number
            actual_quantity: number | null
            product?: { unit_weight?: number } | Array<{ unit_weight?: number }> | null
          }> | null) ?? []
        const qtyMap = unloadedQtyMapBySource.get(sid) ?? {}
        const wt = prods.reduce((s, p) => {
          const pr = Array.isArray(p.product) ? p.product[0] : p.product
          const q =
            u.status === "completed" && p.actual_quantity !== null && p.actual_quantity !== undefined
              ? Number(p.actual_quantity) || 0
              : Number(p.planned_quantity) || 0
          if (u.status === "completed" && p.product_id) {
            const pid = Number(p.product_id)
            qtyMap[pid] = (qtyMap[pid] ?? 0) + q
          }
          return s + (q * (Number(pr?.unit_weight) || 0)) / 1000
        }, 0)
        unloadedQtyMapBySource.set(sid, qtyMap)
        const list = unloadsBySource.get(sid) ?? []
        list.push({
          id: Number(u.id),
          status: String(u.status ?? "planned"),
          unload_reason: (u.unload_reason as string | null) ?? null,
          weight_tonnes: Math.round(wt * 1000) / 1000,
        })
        unloadsBySource.set(sid, list)
      }
    }

    const enrichedTasks = rawTasks.map((t) => {
      if (t.task_type === "unloading") return t
      const tid = Number(t.id)
      const linked = unloadsBySource.get(tid) ?? []
      const unloadedTonnes = linked
        .filter((u) => u.status === "completed")
        .reduce((s, u) => s + u.weight_tonnes, 0)
      return {
        ...t,
        linked_unloads: linked,
        linked_unloaded_tonnes: Math.round(unloadedTonnes * 1000) / 1000,
        unloaded_by_product: unloadedQtyMapBySource.get(tid) ?? {},
      }
    })

    return NextResponse.json({ tasks: enrichedTasks, currentUserId: user.id })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch tasks" },
      { status: 500 },
    )
  }
}

export async function POST(req: NextRequest) {
  const createdDoIds: number[] = []
  let createdTaskId: number | null = null

  try {
    const adminClient = getAdminClient()
    const { user, error: authErr } = await getAuthenticatedDbUser(req, adminClient)
    if (authErr || !user) return authErr!

    if (!canCreateDoTask(user.role)) {
      return NextResponse.json(
        { error: "Forbidden — only DO Supervisors or Admins can create DOs" },
        { status: 403 },
      )
    }

    const body = await req.json()
    const isDoSupervisor = user.role === "do_supervisor"
    const isPrivileged = user.role === "admin" || user.role === "warehouse_incharge"
    const taskType: "loading" | "unloading" = body.taskType === "unloading" ? "unloading" : "loading"
    const truckType = body.truckType ? String(body.truckType).trim().toUpperCase() : null
    const sourceTaskId = body.sourceTaskId ? Number(body.sourceTaskId) : null
    const unloadReason = String(body.unloadReason ?? "").trim()
    const formattedVehicle = formatVehicleNumber(String(body.vehicleNo ?? "").trim())
    const bayNumber = isDoSupervisor ? "" : String(body.bayNumber ?? "").trim()
    const clientId = isDoSupervisor ? null : body.clientId ? Number(body.clientId) : null
    const transporterId = isDoSupervisor ? null : body.transporterId ? Number(body.transporterId) : null
    const shiftId = body.shiftId ? Number(body.shiftId) : null
    const requestedSupervisorId = isDoSupervisor ? null : body.supervisorId ? Number(body.supervisorId) : null
    const attachToTaskId = body.attachToTaskId ? Number(body.attachToTaskId) : null

    const loaderIds: number[] = isDoSupervisor
      ? []
      : Array.isArray(body.loaderIds)
        ? Array.from(new Set(body.loaderIds.map(Number).filter((n: number) => n > 0)))
        : []
    const boptIds: number[] = isDoSupervisor
      ? []
      : Array.isArray(body.boptIds)
        ? Array.from(new Set(body.boptIds.map(Number).filter((n: number) => n > 0)))
        : []

    if (!formattedVehicle) {
      return NextResponse.json({ error: "Vehicle number is required" }, { status: 400 })
    }
    const vehicleErr = getVehicleValidationError(formattedVehicle)
    if (vehicleErr) {
      return NextResponse.json({ error: `Invalid vehicle number: ${vehicleErr}` }, { status: 400 })
    }

    if (taskType === "unloading") {
      if (!sourceTaskId) {
        return NextResponse.json(
          { error: "Select a completed loaded truck to schedule unloading" },
          { status: 400 },
        )
      }
      if (!unloadReason || !isValidUnloadReason(unloadReason)) {
        return NextResponse.json(
          { error: `Select a valid unloading reason (${UNLOAD_REASONS.join(", ")})` },
          { status: 400 },
        )
      }
    }

    // Normalize single-DO (`products`) vs multi-DO (`dos: [...]`) input uniformly
    const rawDosInput: CreateDoBlockInput[] =
      Array.isArray(body.dos) && body.dos.length > 0
        ? body.dos
        : [
            {
              doNumber: body.doNumber,
              physicalDoNumber: body.physicalDoNumber,
              existingDoId: body.existingDoId ? Number(body.existingDoId) : undefined,
              products: Array.isArray(body.products) ? body.products : [],
            },
          ]

    const normalizedDos = rawDosInput.map((d, idx) => {
      const validItems = (Array.isArray(d.products) ? d.products : [])
        .map((p) => ({
          productId: p.productId ? Number(p.productId) : null,
          productCode: String(p.productCode ?? "").trim(),
          quantity: Number(p.quantity),
        }))
        .filter((p) => ((p.productId && Number.isFinite(p.productId)) || p.productCode) && Number.isFinite(p.quantity) && p.quantity > 0)

      return {
        index: idx,
        requestedDoNumber: isDoSupervisor ? "" : String(d.doNumber ?? "").trim(),
        physicalDoNumber: String(d.physicalDoNumber ?? "").trim() || null,
        existingDoId: d.existingDoId ? Number(d.existingDoId) : null,
        items: validItems,
      }
    })

    if (taskType !== "unloading") {
      const missingPhysDo = normalizedDos.find((d) => !d.physicalDoNumber)
      if (missingPhysDo) {
        return NextResponse.json(
          { error: `DO #${missingPhysDo.index + 1}: DO Number is required` },
          { status: 400 },
        )
      }
    }

    const emptyDo = normalizedDos.find((d) => d.items.length === 0)
    if (emptyDo) {
      return NextResponse.json(
        { error: `DO #${emptyDo.index + 1}: Add at least one product with quantity > 0` },
        { status: 400 },
      )
    }

    // Resolve all unique product IDs / codes + unit metadata
    const allIds = Array.from(
      new Set(normalizedDos.flatMap((d) => d.items.map((p) => p.productId).filter((id): id is number => Boolean(id)))),
    )
    const allCodes = Array.from(
      new Set(normalizedDos.flatMap((d) => d.items.map((p) => p.productCode).filter(Boolean))),
    )

    const idToMeta = new Map<number, { id: number; unit: string | null; unitWeight: number }>()
    const codeToMeta = new Map<string, { id: number; unit: string | null; unitWeight: number }>()

    if (allIds.length > 0) {
      const { data: rowsById, error: idErr } = await adminClient
        .from("product")
        .select("id, product_code, unit, unit_weight")
        .in("id", allIds)
      if (idErr) return NextResponse.json({ error: idErr.message }, { status: 500 })
      for (const row of rowsById ?? []) {
        idToMeta.set(Number(row.id), {
          id: Number(row.id),
          unit: (row.unit as string | null) ?? null,
          unitWeight: Number(row.unit_weight) || 0,
        })
      }
    }

    if (allCodes.length > 0) {
      const { data: rowsByCode, error: codeErr } = await adminClient
        .from("product")
        .select("id, product_code, unit, unit_weight")
        .in("product_code", allCodes)
      if (codeErr) return NextResponse.json({ error: codeErr.message }, { status: 500 })
      for (const row of rowsByCode ?? []) {
        codeToMeta.set(String(row.product_code), {
          id: Number(row.id),
          unit: (row.unit as string | null) ?? null,
          unitWeight: Number(row.unit_weight) || 0,
        })
      }
    }

    const resolvedDos = normalizedDos.map((d) => ({
      ...d,
      items: d.items.map((p) => {
        const meta = (p.productId ? idToMeta.get(p.productId) : undefined) ?? codeToMeta.get(p.productCode)
        if (!meta) throw new Error(`Unknown product: ${p.productCode || p.productId}`)
        const etc_minutes = computeProductEtcMinutes(meta.unit, meta.unitWeight * p.quantity)
        return { product_id: meta.id, quantity: p.quantity, etc_minutes }
      }),
    }))

    // Validate linked unloading quantities & resolve existing DO IDs (never create a new DO for unloading)
    const sourceDoMetaMap = new Map<number, { id: number; doNumber: string }>()
    let sourceDefaultDoId: number | null = null

    if (taskType === "unloading" && sourceTaskId) {
      const { data: srcTask, error: srcErr } = await adminClient
        .from("loading_tasks")
        .select(
          `id, do_id, task_type, status, description,
           do_master:do_id ( id, do_number, physical_do_number ),
           loading_task_dos ( do_id, sort_order, do_master:do_id ( id, do_number, physical_do_number ) ),
           loading_task_products ( product_id, planned_quantity, actual_quantity ),
           loading_task_submissions ( loading_task_submission_products ( product_id, quantity ) )`,
        )
        .eq("id", sourceTaskId)
        .single()

      const isSourceLoading =
        srcTask &&
        (srcTask.task_type === "loading" || srcTask.task_type === null) &&
        !(typeof srcTask.description === "string" && srcTask.description.startsWith("UNLOADING:")) &&
        srcTask.status === "completed"

      if (srcErr || !isSourceLoading) {
        return NextResponse.json({ error: "Source loaded truck not found or not yet completed" }, { status: 400 })
      }

      const primaryDm = Array.isArray(srcTask.do_master) ? srcTask.do_master[0] : srcTask.do_master
      if (srcTask.do_id) {
        sourceDefaultDoId = Number(srcTask.do_id)
        const num = String((primaryDm as { physical_do_number?: string; do_number?: string } | null)?.physical_do_number || (primaryDm as { do_number?: string } | null)?.do_number || srcTask.do_id)
        sourceDoMetaMap.set(sourceDefaultDoId, { id: sourceDefaultDoId, doNumber: num })
      }
      const childLinks = (srcTask.loading_task_dos as Array<{
        do_id: number
        do_master?: { id?: number; do_number?: string; physical_do_number?: string } | { id?: number; do_number?: string; physical_do_number?: string }[] | null
      }> | null) ?? []
      for (const cl of childLinks) {
        const cid = Number(cl.do_id)
        if (!cid) continue
        if (!sourceDefaultDoId) sourceDefaultDoId = cid
        const cdm = Array.isArray(cl.do_master) ? cl.do_master[0] : cl.do_master
        const num = String(cdm?.physical_do_number || cdm?.do_number || cid)
        sourceDoMetaMap.set(cid, { id: cid, doNumber: num })
      }

      const loadedByPid = new Map<number, number>()
      const rawSrcProds = (srcTask.loading_task_products as Array<{ product_id: number; planned_quantity: number; actual_quantity: number | null }> | null) ?? []
      const srcSubs = (srcTask.loading_task_submissions as Array<{ loading_task_submission_products?: Array<{ product_id: number; quantity: number }> }> | null) ?? []
      const fallbackProds = srcSubs[0]?.loading_task_submission_products ?? []

      if (rawSrcProds.length > 0) {
        for (const sp of rawSrcProds) {
          const pid = Number(sp.product_id)
          loadedByPid.set(pid, (loadedByPid.get(pid) ?? 0) + (Number(sp.actual_quantity ?? sp.planned_quantity) || 0))
        }
      } else {
        for (const fp of fallbackProds) {
          const pid = Number(fp.product_id)
          loadedByPid.set(pid, (loadedByPid.get(pid) ?? 0) + (Number(fp.quantity) || 0))
        }
      }

      const { data: priorUnloads } = await adminClient
        .from("loading_tasks")
        .select("status, loading_task_products ( product_id, planned_quantity, actual_quantity )")
        .eq("source_task_id", sourceTaskId)

      const priorUnloadedByPid = new Map<number, number>()
      for (const pu of priorUnloads ?? []) {
        for (const up of (pu.loading_task_products as Array<{ product_id: number; planned_quantity: number; actual_quantity: number | null }> | null) ?? []) {
          const pid = Number(up.product_id)
          const q =
            pu.status === "completed" && up.actual_quantity !== null && up.actual_quantity !== undefined
              ? Number(up.actual_quantity) || 0
              : Number(up.planned_quantity) || 0
          priorUnloadedByPid.set(pid, (priorUnloadedByPid.get(pid) ?? 0) + q)
        }
      }

      const requestedByPid = new Map<number, number>()
      for (const item of resolvedDos.flatMap((d) => d.items)) {
        requestedByPid.set(item.product_id, (requestedByPid.get(item.product_id) ?? 0) + item.quantity)
      }
      for (const [pid, reqQty] of requestedByPid.entries()) {
        const maxAvail = Math.max(0, (loadedByPid.get(pid) ?? 0) - (priorUnloadedByPid.get(pid) ?? 0))
        if (reqQty > maxAvail) {
          return NextResponse.json(
            { error: `Cannot unload ${reqQty} units — only ${maxAvail} remaining on the loaded truck.` },
            { status: 400 },
          )
        }
      }
    }

    // Verify attachToTaskId target OR supervisor assignment
    type AttachTarget = { id: number; status: string; task_type: string | null; bay_number: string | null }
    let targetAttachTask: AttachTarget | null = null
    let existingDosCount = 0
    let existingMaxProductOrder = -1

    if (attachToTaskId) {
      const { data: tRow, error: tErr } = await adminClient
        .from("loading_tasks")
        .select("id, status, task_type, bay_number")
        .eq("id", attachToTaskId)
        .single()
      if (tErr || !tRow) {
        return NextResponse.json({ error: "Target truck task not found for attaching DO" }, { status: 404 })
      }
      if (tRow.status === "completed") {
        return NextResponse.json(
          { error: "That truck dispatch is already completed. Queue as a new trip instead." },
          { status: 409 },
        )
      }
      if (tRow.task_type && tRow.task_type !== taskType) {
        return NextResponse.json(
          { error: `Target truck is ${tRow.task_type}, cannot attach ${taskType} DO.` },
          { status: 409 },
        )
      }
      targetAttachTask = tRow as AttachTarget

      const [{ data: existingDoLinks }, { data: existingProdRows }] = await Promise.all([
        adminClient.from("loading_task_dos").select("sort_order").eq("loading_task_id", attachToTaskId),
        adminClient.from("loading_task_products").select("sort_order").eq("loading_task_id", attachToTaskId),
      ])
      existingDosCount = (existingDoLinks ?? []).length
      existingMaxProductOrder = (existingProdRows ?? []).reduce(
        (m, r) => Math.max(m, Number(r.sort_order ?? 0)),
        -1,
      )
    }

    let assignedSupervisorId: number | null = null
    if (!targetAttachTask && isPrivileged && requestedSupervisorId) {
      const { data: supRow, error: supErr } = await adminClient
        .from("users")
        .select("id, is_active")
        .eq("id", requestedSupervisorId)
        .single()
      if (supErr || !supRow || supRow.is_active === false) {
        return NextResponse.json({ error: "Selected supervisor is invalid or inactive" }, { status: 400 })
      }
      assignedSupervisorId = Number(supRow.id)
      if (!bayNumber) {
        return NextResponse.json({ error: "Bay number is required when assigning a supervisor" }, { status: 400 })
      }
    }

    const now = getNowISTParts()

    // 1. Resolve existing DOs (for Unloading) OR create new do_master + do_master_products (for Loading)
    const createdDos: Array<{
      doId: number
      doNumber: string
      sortOrder: number
      items: Array<{ product_id: number; quantity: number; etc_minutes: number | null }>
    }> = []

    if (taskType === "unloading") {
      for (let i = 0; i < resolvedDos.length; i++) {
        const doBlock = resolvedDos[i]
        const targetDoId =
          doBlock.existingDoId && sourceDoMetaMap.has(doBlock.existingDoId)
            ? doBlock.existingDoId
            : sourceDefaultDoId
        if (!targetDoId) {
          throw new Error("Could not resolve source DO for unloading task")
        }
        const meta = sourceDoMetaMap.get(targetDoId)
        createdDos.push({
          doId: targetDoId,
          doNumber: meta?.doNumber || doBlock.physicalDoNumber || String(targetDoId),
          sortOrder: existingDosCount + i,
          items: doBlock.items,
        })
      }
    } else {
      for (let i = 0; i < resolvedDos.length; i++) {
        const doBlock = resolvedDos[i]
        let finalDoNumber = doBlock.requestedDoNumber || (await generateNextAutoDoNumber(adminClient))
        let doRow: { id: number } | null = null
        let doErr: { message: string; code?: string } | null = null

        for (let attempt = 0; attempt < 5; attempt++) {
          const { data: insDo, error: insErr } = await adminClient
            .from("do_master")
            .insert([
              {
                do_number: finalDoNumber,
                physical_do_number: doBlock.physicalDoNumber,
                do_date: now.istDate,
                vehicle_no: formattedVehicle,
                is_assigned: true,
                ...(clientId ? { client_id: clientId } : {}),
                ...(transporterId ? { transporter_id: transporterId } : {}),
              },
            ])
            .select("id")
            .single()

          if (!insErr && insDo) {
            doRow = { id: Number(insDo.id) }
            doErr = null
            break
          }
          doErr = insErr
          if (insErr?.code === "23505" && !doBlock.requestedDoNumber) {
            finalDoNumber = await generateNextAutoDoNumber(adminClient)
            continue
          }
          break
        }

        if (doErr || !doRow) {
          throw new Error(doErr?.message || `Failed to create DO #${i + 1}`)
        }

        const doId = Number(doRow.id)
        createdDoIds.push(doId)

        const { error: doProdErr } = await adminClient.from("do_master_products").insert(
          doBlock.items.map((p) => ({
            do_master_id: doId,
            product_id: p.product_id,
            quantity: p.quantity,
          })),
        )
        if (doProdErr) {
          throw new Error(`Failed to save DO #${i + 1} products: ${doProdErr.message}`)
        }

        createdDos.push({
          doId,
          doNumber: finalDoNumber,
          sortOrder: existingDosCount + i,
          items: doBlock.items,
        })
      }
    }

    // 2. Attach to existing truck task OR create a new parent truck task
    let finalTaskId: number
    if (targetAttachTask) {
      finalTaskId = targetAttachTask.id
    } else {
      const description = taskType === "unloading" ? `UNLOADING:${formattedVehicle}` : formattedVehicle
      const needsTeamOnStart =
        assignedSupervisorId !== null && (loaderIds.length === 0 || boptIds.length === 0)

      const { data: taskRow, error: taskErr } = await adminClient
        .from("loading_tasks")
        .insert([
          {
            do_id: createdDos[0].doId,
            supervisor_id: assignedSupervisorId,
            created_by: user.id,
            loading_date: now.operationalDate,
            bay_number: bayNumber || null,
            truck_type: truckType,
            unload_reason: taskType === "unloading" ? unloadReason : null,
            source_task_id: taskType === "unloading" ? sourceTaskId : null,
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
      finalTaskId = Number(taskRow.id)
      createdTaskId = finalTaskId
    }

    // 3. Link child DOs in loading_task_dos (deduplicated by do_id)
    const uniqueDoLinks = Array.from(
      new Map(createdDos.map((d) => [d.doId, { loading_task_id: finalTaskId, do_id: d.doId, sort_order: d.sortOrder }])).values(),
    )
    const { error: linkErr } = await adminClient.from("loading_task_dos").upsert(uniqueDoLinks, {
      onConflict: "loading_task_id,do_id",
      ignoreDuplicates: true,
    })
    if (linkErr) {
      throw new Error(`Failed to link DOs to truck task: ${linkErr.message}`)
    }

    // 4. Insert loading_task_products tagged with their do_id
    let prodOrder = existingMaxProductOrder + 1
    const ltpPayload = createdDos.flatMap((d) =>
      d.items.map((p) => ({
        loading_task_id: finalTaskId,
        do_id: d.doId,
        product_id: p.product_id,
        planned_quantity: p.quantity,
        actual_quantity: null,
        status: "pending",
        started_at: null,
        completed_at: null,
        sort_order: prodOrder++,
        etc_minutes: p.etc_minutes,
      })),
    )

    const { error: ltpErr } = await adminClient.from("loading_task_products").insert(ltpPayload)
    if (ltpErr) {
      throw new Error(`Failed to initialize product tracking rows: ${ltpErr.message}`)
    }

    // 5. Initial team session when creating a new task with assigned supervisor + team
    const sessionId =
      !targetAttachTask && assignedSupervisorId !== null && (loaderIds.length > 0 || boptIds.length > 0)
        ? await createTeamSessionAndSyncAssignments(adminClient, {
            taskId: finalTaskId,
            supervisorId: assignedSupervisorId,
            bayNumber: bayNumber || null,
            sessionType: "initial",
            loaderIds,
            boptIds,
            lockLoaders: false,
            nowUtcIso: now.utcIso,
          })
        : null

    // 6. Log lifecycle creation event
    await recordTaskEvent(adminClient, {
      loadingTaskId: finalTaskId,
      eventType: "created",
      actorId: user.id,
      toSupervisorId: assignedSupervisorId && assignedSupervisorId !== user.id ? assignedSupervisorId : null,
      teamSessionId: sessionId,
      bayNumber: (targetAttachTask?.bay_number || bayNumber) || null,
      metadata: {
        do_numbers: createdDos.map((d) => d.doNumber),
        do_number: createdDos[0].doNumber,
        vehicle_no: formattedVehicle,
        task_type: taskType,
        attached: Boolean(targetAttachTask),
      },
      createdAt: now.utcIso,
    })

    return NextResponse.json({
      success: true,
      taskId: finalTaskId,
      doId: createdDos[0].doId,
      doNumber: createdDos[0].doNumber,
      doNumbers: createdDos.map((d) => d.doNumber),
      attached: Boolean(targetAttachTask),
    })
  } catch (err) {
    try {
      const adminClient = getAdminClient()
      if (createdTaskId) {
        await adminClient.from("loading_task_products").delete().eq("loading_task_id", createdTaskId)
        await adminClient.from("loading_task_dos").delete().eq("loading_task_id", createdTaskId)
        await adminClient.from("loading_task_assignments").delete().eq("loading_task_id", createdTaskId)
        await adminClient.from("loading_task_bopt_assignments").delete().eq("loading_task_id", createdTaskId)
        await adminClient.from("loading_tasks").delete().eq("id", createdTaskId)
      }
      if (createdDoIds.length > 0) {
        await adminClient.from("do_master_products").delete().in("do_master_id", createdDoIds)
        await adminClient.from("do_master").delete().in("id", createdDoIds)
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

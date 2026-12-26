import { NextRequest, NextResponse } from "next/server"
import { getAdminClient, getAuthenticatedDbUser } from "@/lib/server-do-tasks"
import { getCurrentOperationalDate } from "@/lib/utils"
import {
  ETC_GRACE_MINUTES,
  resolveDelayReasonFromPayload,
} from "@/lib/reason-masters"
import { computeProductEtcMinutes } from "@/lib/truck-types"

function canAccessIncharge(role: string): boolean {
  return role === "warehouse_incharge" || role === "admin"
}

function parseTsMs(iso: string | null | undefined): number {
  if (!iso) return NaN
  const normalized = iso.includes("+") || iso.endsWith("Z") ? iso : `${iso}Z`
  return new Date(normalized).getTime()
}

function normalizeBayNumber(raw: string | null | undefined): string {
  if (!raw) return ""
  const match = String(raw).trim().match(/(\d+)/)
  return match ? String(Number(match[1])) : String(raw).trim()
}

function normalizeOne<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null
  return Array.isArray(val) ? val[0] ?? null : val
}

function getTaskVehicleAndDos(t: Record<string, unknown>): {
  vehicleNo: string
  doNumbers: string[]
} {
  const dm = normalizeOne(
    t.do_master as { do_number?: string | null; physical_do_number?: string | null; vehicle_no?: string | null } | null,
  )
  const taskDos = (t.loading_task_dos as Array<{
    do_master?: { do_number?: string | null; physical_do_number?: string | null; vehicle_no?: string | null } | null
  }> | null) ?? []

  const doSet = new Set<string>()
  const dmLabel = dm?.physical_do_number || dm?.do_number
  if (dmLabel) doSet.add(String(dmLabel).trim())

  let childVeh = ""
  for (const td of taskDos) {
    const cdm = normalizeOne(td.do_master)
    const label = cdm?.physical_do_number || cdm?.do_number
    if (label) doSet.add(String(label).trim())
    if (!childVeh && cdm?.vehicle_no) childVeh = String(cdm.vehicle_no).trim()
  }

  const desc = typeof t.description === "string" ? t.description : ""
  const vehicleNo =
    dm?.vehicle_no ||
    childVeh ||
    (desc.startsWith("UNLOADING:") ? desc.replace(/^UNLOADING:/, "").trim() : "") ||
    `Task #${t.id}`

  return { vehicleNo, doNumbers: Array.from(doSet) }
}

async function resolveAnchorTaskId(
  adminClient: ReturnType<typeof getAdminClient>,
  options: { taskId?: number | null; bayNumber?: string | null; operationalDate: string },
): Promise<number | null> {
  if (options.taskId && Number.isFinite(options.taskId)) {
    return options.taskId
  }
  if (options.bayNumber) {
    const { data: bayTask } = await adminClient
      .from("loading_tasks")
      .select("id")
      .eq("loading_date", options.operationalDate)
      .eq("bay_number", options.bayNumber)
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle()
    if (bayTask?.id) return Number(bayTask.id)
  }
  const { data: dateTask } = await adminClient
    .from("loading_tasks")
    .select("id")
    .eq("loading_date", options.operationalDate)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle()
  if (dateTask?.id) return Number(dateTask.id)

  const { data: anyTask } = await adminClient
    .from("loading_tasks")
    .select("id")
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle()
  return anyTask?.id ? Number(anyTask.id) : null
}

export async function GET(req: NextRequest) {
  try {
    const adminClient = getAdminClient()
    const { user, error: authErr } = await getAuthenticatedDbUser(req, adminClient)
    if (authErr || !user) return authErr!

    if (!canAccessIncharge(user.role)) {
      return NextResponse.json({ error: "Forbidden — Bay Incharge access required" }, { status: 403 })
    }

    const todayStr = getCurrentOperationalDate()
    const dateParam = req.nextUrl.searchParams.get("date") || todayStr

    // Operational day window in UTC (09:00 IST -> 03:30 UTC of date to 09:00 IST next day -> +24h)
    const [yy, mm, dd] = dateParam.split("-").map(Number)
    const dayStartUtcMs = Date.UTC(yy, (mm || 1) - 1, dd || 1, 3, 30, 0)
    const dayEndUtcMs = dayStartUtcMs + 24 * 60 * 60 * 1000

    const [{ data: tasks, error: tasksErr }, { data: inchargeEvents, error: evErr }] = await Promise.all([
      adminClient
        .from("loading_tasks")
        .select(`
          id, loading_date, status, task_type, bay_number, description,
          started_at, completed_at, held_at, hold_reason, created_at,
          invoice_signed, handover_pending, source_task_id,
          supervisor_id,
          users:users!loading_tasks_supervisor_id_fkey ( id, name ),
          do_master ( do_number, physical_do_number, vehicle_no ),
          loading_task_dos ( do_master ( do_number, physical_do_number, vehicle_no ) ),
          loading_task_products (
            id, product_id, status, planned_quantity, actual_quantity,
            started_at, completed_at, etc_minutes, delay_reason,
            product:product ( id, name, product_code, unit, unit_weight )
          ),
          loading_task_product_runs (
            id, loading_task_product_id, status, started_at, ended_at, quantity_loaded
          ),
          loading_task_team_sessions (
            id, loader_names, bopt_names, is_active
          ),
          loading_task_assignments (
            loaders ( name )
          ),
          loading_task_bopt_assignments (
            bopts ( name )
          )
        `)
        .eq("loading_date", dateParam)
        .order("id", { ascending: false }),
      adminClient
        .from("loading_task_events")
        .select(`
          id, loading_task_id, event_type, actor_id, loading_task_product_id,
          bay_number, hold_reason, metadata, created_at,
          actor:users!loading_task_events_actor_id_fkey ( id, name )
        `)
        .gte("created_at", new Date(dayStartUtcMs - 6 * 3600 * 1000).toISOString())
        .lte("created_at", new Date(dayEndUtcMs + 6 * 3600 * 1000).toISOString())
        .order("id", { ascending: false })
        .limit(500),
    ])

    if (tasksErr) {
      return NextResponse.json({ error: tasksErr.message }, { status: 500 })
    }
    if (evErr) {
      return NextResponse.json({ error: evErr.message }, { status: 500 })
    }

    const filteredInchargeEvents = (inchargeEvents ?? []).filter((ev) => {
      const meta = ev.metadata as Record<string, unknown> | null | undefined
      if (!meta?.incharge_type) return false
      if (meta.operational_date && String(meta.operational_date) !== dateParam) return false
      return true
    })

    const latestReviewByProductId = new Map<
      number,
      {
        decision: "approved" | "disapproved" | "edited"
        reviewedBy: string
        reviewedAt: string
        note: string | null
        previousReason: string | null
        newReason: string | null
      }
    >()

    const inchargeLogs: Array<{
      id: number
      inchargeType: "delay_review" | "bay_idle" | "runtime_note"
      taskId: number
      productLogId: number | null
      bayNumber: string | null
      vehicleNo: string | null
      title: string
      detail: string
      note: string | null
      idleMinutes: number | null
      loggedBy: string
      createdAt: string
    }> = []

    const taskMap = new Map<number, Record<string, unknown>>()
    const unloadedBySourceTaskId = new Map<number, number>()
    for (const t of (tasks ?? []) as unknown as Array<Record<string, unknown>>) {
      taskMap.set(Number(t.id), t)
      if (t.task_type === "unloading" && t.source_task_id && t.status === "completed") {
        const srcId = Number(t.source_task_id)
        const prods = (t.loading_task_products as Array<Record<string, unknown>> | null) ?? []
        let uTon = 0
        for (const p of prods) {
          const prod = normalizeOne(p.product as { unit_weight?: number | null } | null)
          const qty = Number(p.actual_quantity ?? p.planned_quantity) || 0
          uTon += (qty * (Number(prod?.unit_weight) || 0)) / 1000
        }
        unloadedBySourceTaskId.set(srcId, (unloadedBySourceTaskId.get(srcId) ?? 0) + uTon)
      }
    }

    for (const ev of filteredInchargeEvents) {
      const meta = (ev.metadata as Record<string, unknown> | null) ?? {}
      const inchargeType = String(meta.incharge_type) as "delay_review" | "bay_idle" | "runtime_note"
      const actorObj = normalizeOne(ev.actor as { name?: string | null } | null)
      const loggedBy = String(meta.logged_by_name ?? meta.reviewed_by_name ?? actorObj?.name ?? "Incharge")
      const taskRec = taskMap.get(Number(ev.loading_task_id))
      const vehInfo = taskRec ? getTaskVehicleAndDos(taskRec) : null

      if (inchargeType === "delay_review" && ev.loading_task_product_id) {
        const pid = Number(ev.loading_task_product_id)
        if (!latestReviewByProductId.has(pid)) {
          latestReviewByProductId.set(pid, {
            decision: (meta.decision as "approved" | "disapproved" | "edited") || "approved",
            reviewedBy: loggedBy,
            reviewedAt: String(ev.created_at),
            note: meta.note ? String(meta.note) : null,
            previousReason: meta.previous_reason ? String(meta.previous_reason) : null,
            newReason: meta.new_reason ? String(meta.new_reason) : null,
          })
        }
      }

      const bayNum = normalizeBayNumber(
        (meta.bay_number as string | null) ?? (ev.bay_number as string | null),
      ) || null

      let title = "Runtime Note"
      let detail = String(meta.description ?? ev.hold_reason ?? "")
      if (inchargeType === "bay_idle") {
        title = `Bay ${bayNum ? bayNum.padStart(2, "0") : "—"} Idle Reason`
        detail = String(meta.reason ?? ev.hold_reason ?? "")
      } else if (inchargeType === "delay_review") {
        const dec = String(meta.decision ?? "reviewed").toUpperCase()
        title = `Delay Reason ${dec}`
        detail = String(meta.new_reason ?? meta.previous_reason ?? ev.hold_reason ?? "")
      } else if (inchargeType === "runtime_note") {
        const target = meta.target_type === "vehicle" ? "Vehicle" : "Bay"
        title = `${target} Runtime Note`
      }

      inchargeLogs.push({
        id: Number(ev.id),
        inchargeType,
        taskId: Number(ev.loading_task_id),
        productLogId: ev.loading_task_product_id ? Number(ev.loading_task_product_id) : null,
        bayNumber: bayNum,
        vehicleNo: (meta.vehicle_no as string | null) ?? vehInfo?.vehicleNo ?? null,
        title,
        detail,
        note: (meta.note as string | null) ?? (meta.description as string | null) ?? null,
        idleMinutes: meta.idle_minutes !== undefined && meta.idle_minutes !== null ? Number(meta.idle_minutes) : null,
        loggedBy,
        createdAt: String(ev.created_at),
      })
    }

    const nowMs = Date.now()
    const isToday = dateParam === todayStr

    // Build Bay 1..12 activity + Delay review list + Vehicle selector list
    const bayBuckets = new Map<
      string,
      {
        tasks: Array<{
          taskId: number
          vehicleNo: string
          doNumbers: string[]
          status: string
          taskType: string
          handoverPending: boolean
          supervisorName: string
          loaderNames: string[]
          boptNames: string[]
          loadedT: number
          totalEtcMin: number
          elapsedMin: number
          delayMin: number
          startedAt: string | null
          completedAt: string | null
          heldAt: string | null
          holdReason: string | null
          currentProduct: {
            name: string
            startedAt: string | null
            etcMin: number
            elapsedMin: number
          } | null
          totalProducts: number
          completedProducts: number
        }>
        lastActivityMs: number
      }
    >()

    for (let b = 1; b <= 12; b++) {
      bayBuckets.set(String(b), { tasks: [], lastActivityMs: 0 })
    }

    const delayItems: Array<{
      taskId: number
      productLogId: number
      vehicleNo: string
      doNumbers: string[]
      bayNumber: string
      supervisorName: string
      productName: string
      productCode: string | null
      weightT: number
      etcMin: number
      actualMin: number
      excessMin: number
      delayReason: string | null
      reviewStatus: "pending" | "approved" | "disapproved" | "edited"
      reviewedBy: string | null
      reviewedAt: string | null
      reviewNote: string | null
      previousReason: string | null
    }> = []

    const vehicles: Array<{
      taskId: number
      vehicleNo: string
      doNumbers: string[]
      bayNumber: string
      status: string
      supervisorName: string
    }> = []

    let overviewDosTotal = 0
    const vehicleStateMap = new Map<
      string,
      { hasInProgressLoad: boolean; hasInProgressUnload: boolean; hasCompleted: boolean; hasPendingOrHold: boolean }
    >()
    let loadedYetToDispatchT = 0
    let dispatchedT = 0

    for (const t of (tasks ?? []) as unknown as Array<Record<string, unknown>>) {
      const taskId = Number(t.id)
      const bayNumber = normalizeBayNumber(t.bay_number as string | null)
      const { vehicleNo, doNumbers } = getTaskVehicleAndDos(t)
      const sv = normalizeOne(t.users as { id?: number; name?: string | null } | null)
      const supervisorName = sv?.name ?? "Unassigned"
      const status = String(t.status ?? "planned")
      const taskType = t.task_type === "unloading" ? "unloading" : "loading"

      const taskDoCount = Math.max(1, doNumbers.length)
      overviewDosTotal += taskDoCount

      const vehKey =
        vehicleNo && !vehicleNo.startsWith("Task #")
          ? vehicleNo.replace(/\s+/g, "").toUpperCase()
          : `TASK-${taskId}`
      const vState = vehicleStateMap.get(vehKey) ?? {
        hasInProgressLoad: false,
        hasInProgressUnload: false,
        hasCompleted: false,
        hasPendingOrHold: false,
      }
      if (status === "in_progress") {
        if (taskType === "unloading") vState.hasInProgressUnload = true
        else vState.hasInProgressLoad = true
      } else if (status === "completed") {
        vState.hasCompleted = true
      } else {
        vState.hasPendingOrHold = true
      }
      vehicleStateMap.set(vehKey, vState)

      vehicles.push({
        taskId,
        vehicleNo,
        doNumbers,
        bayNumber,
        status,
        supervisorName,
      })

      const products = (t.loading_task_products as Array<Record<string, unknown>> | null) ?? []
      const runs = (t.loading_task_product_runs as Array<Record<string, unknown>> | null) ?? []

      const closedRunMinByProd = new Map<number, number>()
      let openRunProdId: number | null = null
      let openRunStartedAt: string | null = null
      let latestTaskEventMs = 0

      for (const r of runs) {
        const sMs = parseTsMs(r.started_at as string | null)
        const eMs = parseTsMs(r.ended_at as string | null)
        if (!Number.isNaN(eMs) && eMs > latestTaskEventMs) latestTaskEventMs = eMs
        if (!Number.isNaN(sMs) && sMs > latestTaskEventMs) latestTaskEventMs = sMs

        if (r.status === "closed" && r.loading_task_product_id && !Number.isNaN(sMs) && !Number.isNaN(eMs) && eMs > sMs) {
          const pid = Number(r.loading_task_product_id)
          closedRunMinByProd.set(pid, (closedRunMinByProd.get(pid) ?? 0) + (eMs - sMs) / 60000)
        } else if (r.status === "in_progress" && r.loading_task_product_id) {
          openRunProdId = Number(r.loading_task_product_id)
          openRunStartedAt = (r.started_at as string | null) ?? null
        }
      }

      const compMs = parseTsMs(t.completed_at as string | null)
      const startMs = parseTsMs(t.started_at as string | null)
      const createdMs = parseTsMs(t.created_at as string | null)
      for (const ms of [compMs, startMs, createdMs]) {
        if (!Number.isNaN(ms) && ms > latestTaskEventMs) latestTaskEventMs = ms
      }

      let currentProduct: {
        name: string
        startedAt: string | null
        etcMin: number
        elapsedMin: number
      } | null = null
      let completedProducts = 0
      let taskActualT = 0
      let taskLoadedSoFarT = 0
      let taskTotalEtcMin = 0
      let taskRunningMin = 0

      for (const p of products) {
        const pid = Number(p.id)
        const prod = normalizeOne(
          p.product as { name?: string | null; product_code?: string | null; unit?: string | null; unit_weight?: number | null } | null,
        )
        const qty = Number(p.actual_quantity ?? p.planned_quantity) || 0
        const weightKg = qty * (Number(prod?.unit_weight) || 0)
        taskActualT += weightKg / 1000
        const unitWt = Number(prod?.unit_weight) || 0
        if (p.status === "completed" || p.completed_at) {
          taskLoadedSoFarT += ((Number(p.actual_quantity ?? p.planned_quantity) || 0) * unitWt) / 1000
        } else if (Number(p.actual_quantity) > 0) {
          taskLoadedSoFarT += (Number(p.actual_quantity) * unitWt) / 1000
        }
        const etcMin =
          p.etc_minutes !== null && p.etc_minutes !== undefined && Number(p.etc_minutes) > 0
            ? Number(p.etc_minutes)
            : (computeProductEtcMinutes(prod?.unit, weightKg) ?? 0)
        taskTotalEtcMin += etcMin

        if (p.status === "completed" || p.completed_at) {
          completedProducts += 1
        }

        const isActiveProd = openRunProdId === pid || p.status === "in_progress"
        if (isActiveProd && !currentProduct) {
          const sIso = openRunStartedAt || (p.started_at as string | null)
          const sMs = parseTsMs(sIso)
          const priorClosedMin = closedRunMinByProd.get(pid) ?? 0
          const liveMin = !Number.isNaN(sMs) ? Math.max(0, (nowMs - sMs) / 60000) : 0
          currentProduct = {
            name: prod?.name ?? "Product",
            startedAt: sIso,
            etcMin: Math.round(etcMin * 10) / 10,
            elapsedMin: Math.round((priorClosedMin + liveMin) * 10) / 10,
          }
        }

        // Check if this product has a delay reason or exceeded ETC
        let actualMin = closedRunMinByProd.get(pid) ?? 0
        if (!closedRunMinByProd.has(pid) && p.started_at && p.completed_at) {
          const ps = parseTsMs(p.started_at as string)
          const pe = parseTsMs(p.completed_at as string)
          if (!Number.isNaN(ps) && !Number.isNaN(pe) && pe > ps) {
            actualMin = (pe - ps) / 60000
          }
        }
        if (isActiveProd && currentProduct) {
          taskRunningMin += currentProduct.elapsedMin
        } else {
          taskRunningMin += actualMin
        }
        const delayReason = typeof p.delay_reason === "string" && p.delay_reason.trim() ? p.delay_reason.trim() : null
        const excessMin = etcMin > 0 && actualMin > etcMin + ETC_GRACE_MINUTES ? actualMin - etcMin : 0

        if (delayReason || (excessMin > 0.5 && (p.status === "completed" || p.completed_at))) {
          const review = latestReviewByProductId.get(pid)
          delayItems.push({
            taskId,
            productLogId: pid,
            vehicleNo,
            doNumbers,
            bayNumber,
            supervisorName,
            productName: prod?.name ?? "Product",
            productCode: prod?.product_code ?? null,
            weightT: Math.round((weightKg / 1000) * 100) / 100,
            etcMin: Math.round(etcMin * 10) / 10,
            actualMin: Math.round(actualMin * 10) / 10,
            excessMin: Math.round(excessMin * 10) / 10,
            delayReason,
            reviewStatus: review?.decision ?? "pending",
            reviewedBy: review?.reviewedBy ?? null,
            reviewedAt: review?.reviewedAt ?? null,
            reviewNote: review?.note ?? null,
            previousReason: review?.previousReason ?? null,
          })
        }
      }

      if (taskType === "loading" && status === "completed") {
        const linkedUnloadT = unloadedBySourceTaskId.get(taskId) ?? 0
        const netT = Math.max(0, taskActualT - linkedUnloadT)
        if (t.invoice_signed) {
          dispatchedT += netT
        } else {
          loadedYetToDispatchT += netT
        }
      }

      if (bayNumber && bayBuckets.has(bayNumber)) {
        const teamSessions = (t.loading_task_team_sessions as Array<{
          id: number
          loader_names?: string[] | null
          bopt_names?: string[] | null
          is_active?: boolean | null
        }> | null) ?? []
        const activeSess =
          teamSessions.find((s) => s.is_active) ??
          teamSessions.slice().sort((a, b) => b.id - a.id)[0] ??
          null
        const fallbackLoaders = (
          (t.loading_task_assignments as Array<{ loaders?: { name?: string | null } | Array<{ name?: string | null }> | null }> | null) ?? []
        )
          .map((a) => normalizeOne(a.loaders)?.name)
          .filter((n): n is string => Boolean(n && n.trim()))
        const fallbackBopts = (
          (t.loading_task_bopt_assignments as Array<{ bopts?: { name?: string | null } | Array<{ name?: string | null }> | null }> | null) ?? []
        )
          .map((a) => normalizeOne(a.bopts)?.name)
          .filter((n): n is string => Boolean(n && n.trim()))

        const loaderNames =
          activeSess?.loader_names && activeSess.loader_names.length > 0
            ? activeSess.loader_names
            : fallbackLoaders
        const boptNames =
          activeSess?.bopt_names && activeSess.bopt_names.length > 0
            ? activeSess.bopt_names
            : fallbackBopts

        const wallElapsedMin =
          !Number.isNaN(startMs)
            ? Math.max(0, ((status === "completed" && !Number.isNaN(compMs) ? compMs : nowMs) - startMs) / 60000)
            : 0
        const effectiveElapsedMin = taskRunningMin > 0 ? taskRunningMin : wallElapsedMin
        const curDelay =
          currentProduct && currentProduct.etcMin > 0 && currentProduct.elapsedMin > currentProduct.etcMin
            ? currentProduct.elapsedMin - currentProduct.etcMin
            : 0
        const taskDelay =
          taskTotalEtcMin > 0 && effectiveElapsedMin > taskTotalEtcMin
            ? effectiveElapsedMin - taskTotalEtcMin
            : 0

        const bucket = bayBuckets.get(bayNumber)!
        bucket.tasks.push({
          taskId,
          vehicleNo,
          doNumbers,
          status,
          taskType,
          handoverPending: Boolean(t.handover_pending),
          supervisorName,
          loaderNames,
          boptNames,
          loadedT: Math.round(taskLoadedSoFarT * 100) / 100,
          totalEtcMin: Math.round(taskTotalEtcMin),
          elapsedMin: Math.round(effectiveElapsedMin),
          delayMin: Math.round(Math.max(curDelay, taskDelay)),
          startedAt: (t.started_at as string | null) ?? null,
          completedAt: (t.completed_at as string | null) ?? null,
          heldAt: (t.held_at as string | null) ?? null,
          holdReason: (t.hold_reason as string | null) ?? null,
          currentProduct,
          totalProducts: products.length,
          completedProducts,
        })
        if (latestTaskEventMs > bucket.lastActivityMs) {
          bucket.lastActivityMs = latestTaskEventMs
        }
      }
    }

    const bays = Array.from({ length: 12 }, (_, idx) => {
      const bayNumber = String(idx + 1)
      const bucket = bayBuckets.get(bayNumber)!
      const activeTask =
        bucket.tasks.find((t) => t.status === "in_progress" || t.status === "held") ?? null
      const completedCount = bucket.tasks.filter((t) => t.status === "completed").length
      const pendingCount = bucket.tasks.filter((t) => t.status === "pending").length

      let idleMinutes = 0
      if (!activeTask && isToday) {
        const refMs = bucket.lastActivityMs > 0 ? bucket.lastActivityMs : dayStartUtcMs
        if (nowMs > refMs) {
          idleMinutes = Math.round((nowMs - refMs) / 60000)
        }
      }
      const isIdleOver10Min = !activeTask && isToday && idleMinutes > 10

      const bayIdleLogs = inchargeLogs.filter(
        (l) => l.inchargeType === "bay_idle" && l.bayNumber === bayNumber,
      )
      const latestIdleLog = bayIdleLogs[0] ?? null
      const latestIdleLogMs = latestIdleLog ? parseTsMs(latestIdleLog.createdAt) : 0
      const hasLoggedCurrentIdle =
        latestIdleLog !== null &&
        latestIdleLogMs >= (bucket.lastActivityMs > 0 ? bucket.lastActivityMs : dayStartUtcMs)

      const bayNotes = inchargeLogs.filter(
        (l) => l.inchargeType === "runtime_note" && l.bayNumber === bayNumber,
      )

      return {
        bayNumber,
        activeTask,
        completedCount,
        pendingCount,
        totalTasksCount: bucket.tasks.length,
        lastActivityAt: bucket.lastActivityMs > 0 ? new Date(bucket.lastActivityMs).toISOString() : null,
        idleMinutes,
        isIdleOver10Min,
        needsIdleReason: isIdleOver10Min && !hasLoggedCurrentIdle,
        latestIdleLog,
        bayNotesCount: bayNotes.length,
        tasks: bucket.tasks,
      }
    })

    let overviewCompleted = 0
    let overviewPending = 0
    let overviewCurrentlyLoading = 0
    let overviewCurrentlyUnloading = 0
    for (const v of vehicleStateMap.values()) {
      if (v.hasInProgressLoad) overviewCurrentlyLoading += 1
      else if (v.hasInProgressUnload) overviewCurrentlyUnloading += 1
      else if (v.hasCompleted && !v.hasPendingOrHold) overviewCompleted += 1
      else overviewPending += 1
    }

    const activeBaysCount = bays.filter((b) => b.activeTask !== null).length

    return NextResponse.json({
      date: dateParam,
      today: todayStr,
      overview: {
        dosCreated: overviewDosTotal,
        trucksAssigned: vehicleStateMap.size,
        totalTrucks: vehicleStateMap.size,
        completedCount: overviewCompleted,
        pendingCount: overviewPending,
        currentlyLoading: overviewCurrentlyLoading,
        currentlyUnloading: overviewCurrentlyUnloading,
        loadedYetToDispatchT: Math.round(loadedYetToDispatchT * 100) / 100,
        dispatchedT: Math.round(dispatchedT * 100) / 100,
        activeBaysCount,
        totalBaysCount: 12,
      },
      bays,
      delayItems,
      vehicles,
      inchargeLogs,
    })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load Bay Incharge activity" },
      { status: 500 },
    )
  }
}

export async function POST(req: NextRequest) {
  try {
    const adminClient = getAdminClient()
    const { user, error: authErr } = await getAuthenticatedDbUser(req, adminClient)
    if (authErr || !user) return authErr!

    if (!canAccessIncharge(user.role)) {
      return NextResponse.json({ error: "Forbidden — Bay Incharge access required" }, { status: 403 })
    }

    const body = await req.json().catch(() => ({}))
    const action = typeof body.action === "string" ? body.action.trim() : ""
    const operationalDate =
      typeof body.operationalDate === "string" && body.operationalDate.trim()
        ? body.operationalDate.trim()
        : getCurrentOperationalDate()

    if (action === "review_delay_reason") {
      const taskId = Number(body.taskId)
      const productLogId = Number(body.productLogId)
      const decision = typeof body.decision === "string" ? body.decision.trim() : ""
      const note = typeof body.note === "string" ? body.note.trim() : ""

      if (!Number.isFinite(taskId) || !Number.isFinite(productLogId)) {
        return NextResponse.json({ error: "Valid taskId and productLogId are required" }, { status: 400 })
      }
      if (!["approved", "disapproved", "edited"].includes(decision)) {
        return NextResponse.json({ error: "Invalid review decision" }, { status: 400 })
      }

      const { data: prodRow, error: prodErr } = await adminClient
        .from("loading_task_products")
        .select("id, loading_task_id, product_id, delay_reason")
        .eq("id", productLogId)
        .eq("loading_task_id", taskId)
        .single()

      if (prodErr || !prodRow) {
        return NextResponse.json({ error: "Product log not found" }, { status: 404 })
      }

      const { data: taskRow } = await adminClient
        .from("loading_tasks")
        .select("bay_number")
        .eq("id", taskId)
        .single()

      const previousReason = prodRow.delay_reason ? String(prodRow.delay_reason) : null
      let newReason = previousReason

      const hasReplacement =
        Boolean(body.delayCategory) || Boolean(body.delaySubcategory) || Boolean(body.delayReason)

      if (decision === "edited" || hasReplacement) {
        const resolved = resolveDelayReasonFromPayload(body, { allowInchargeReasons: true })
        if (!resolved.valid) {
          return NextResponse.json({ error: resolved.error || "Invalid delay reason" }, { status: 400 })
        }
        newReason = resolved.formatted
        const { error: updErr } = await adminClient
          .from("loading_task_products")
          .update({ delay_reason: newReason })
          .eq("id", productLogId)
          .eq("loading_task_id", taskId)
        if (updErr) {
          return NextResponse.json({ error: updErr.message }, { status: 500 })
        }
      } else if (decision === "disapproved" && !note) {
        return NextResponse.json(
          { error: "Please provide a note or select a corrected reason when disapproving." },
          { status: 400 },
        )
      }

      const { error: evErr } = await adminClient.from("loading_task_events").insert([
        {
          loading_task_id: taskId,
          event_type: "resumed",
          actor_id: user.id,
          loading_task_product_id: productLogId,
          product_id: prodRow.product_id ?? null,
          bay_number: taskRow?.bay_number ?? null,
          hold_reason: note || newReason || decision,
          metadata: {
            incharge_type: "delay_review",
            decision,
            previous_reason: previousReason,
            new_reason: newReason,
            note: note || null,
            reviewed_by_name: user.name,
            operational_date: operationalDate,
          },
        },
      ])

      if (evErr) {
        return NextResponse.json({ error: evErr.message }, { status: 500 })
      }

      return NextResponse.json({
        success: true,
        decision,
        delayReason: newReason,
      })
    }

    if (action === "log_bay_idle") {
      const bayNumber = normalizeBayNumber(body.bayNumber)
      const idleMinutes = Number(body.idleMinutes) || 0
      const reason = typeof body.reason === "string" ? body.reason.trim() : ""
      const description = typeof body.description === "string" ? body.description.trim() : ""

      if (!bayNumber) {
        return NextResponse.json({ error: "Bay number is required" }, { status: 400 })
      }
      if (!reason) {
        return NextResponse.json({ error: "Idle reason is required" }, { status: 400 })
      }

      const anchorTaskId = await resolveAnchorTaskId(adminClient, {
        bayNumber,
        operationalDate,
      })
      if (!anchorTaskId) {
        return NextResponse.json({ error: "No reference task found to attach log" }, { status: 400 })
      }

      const { error: evErr } = await adminClient.from("loading_task_events").insert([
        {
          loading_task_id: anchorTaskId,
          event_type: "held",
          actor_id: user.id,
          bay_number: bayNumber,
          hold_reason: reason,
          metadata: {
            incharge_type: "bay_idle",
            bay_number: bayNumber,
            idle_minutes: Math.round(idleMinutes),
            reason,
            description: description || null,
            logged_by_name: user.name,
            operational_date: operationalDate,
          },
        },
      ])

      if (evErr) {
        return NextResponse.json({ error: evErr.message }, { status: 500 })
      }

      return NextResponse.json({ success: true })
    }

    if (action === "add_runtime_note") {
      const targetType = body.targetType === "vehicle" ? "vehicle" : "bay"
      const bayNumber = normalizeBayNumber(body.bayNumber)
      const taskId = body.taskId ? Number(body.taskId) : null
      const vehicleNo = typeof body.vehicleNo === "string" ? body.vehicleNo.trim() : ""
      const description = typeof body.description === "string" ? body.description.trim() : ""

      if (!description) {
        return NextResponse.json({ error: "Description is required" }, { status: 400 })
      }
      if (targetType === "bay" && !bayNumber) {
        return NextResponse.json({ error: "Select a bay" }, { status: 400 })
      }
      if (targetType === "vehicle" && !taskId && !vehicleNo) {
        return NextResponse.json({ error: "Select a vehicle" }, { status: 400 })
      }

      const anchorTaskId = await resolveAnchorTaskId(adminClient, {
        taskId,
        bayNumber: bayNumber || null,
        operationalDate,
      })
      if (!anchorTaskId) {
        return NextResponse.json({ error: "No reference task found to attach note" }, { status: 400 })
      }

      const { error: evErr } = await adminClient.from("loading_task_events").insert([
        {
          loading_task_id: anchorTaskId,
          event_type: "resumed",
          actor_id: user.id,
          bay_number: bayNumber || null,
          hold_reason: description,
          metadata: {
            incharge_type: "runtime_note",
            target_type: targetType,
            bay_number: bayNumber || null,
            vehicle_no: vehicleNo || null,
            description,
            logged_by_name: user.name,
            operational_date: operationalDate,
          },
        },
      ])

      if (evErr) {
        return NextResponse.json({ error: evErr.message }, { status: 500 })
      }

      return NextResponse.json({ success: true })
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save Bay Incharge action" },
      { status: 500 },
    )
  }
}

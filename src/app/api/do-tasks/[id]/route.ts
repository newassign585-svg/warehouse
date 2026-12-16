import { NextRequest, NextResponse } from "next/server"
import {
  getAdminClient,
  getAuthenticatedDbUser,
  DO_TASK_FULL_SELECT,
  checkBayConflict,
} from "@/lib/server-do-tasks"

export async function GET(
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

    const { data: task, error } = await adminClient
      .from("loading_tasks")
      .select(`
        ${DO_TASK_FULL_SELECT},
        loading_task_submissions (
          id,
          submit_time,
          remark,
          loading_task_submission_products (
            product_id,
            quantity,
            product:product_id ( product_code, name, unit, unit_weight )
          )
        )
      `)
      .eq("id", taskId)
      .single()

    if (error || !task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 })
    }

    // Check if another DO is currently occupying the same bay (for planned, on_hold, or handover tasks)
    let bayOccupiedBy: { id: number; do_number: string | null; vehicle_no: string | null } | null = null
    if (
      task.bay_number &&
      (task.status === "planned" || task.status === "on_hold" || Boolean(task.handover_pending))
    ) {
      const conflict = await checkBayConflict(adminClient, task.bay_number, taskId)
      if (conflict) {
        bayOccupiedBy = {
          id: conflict.id,
          do_number: conflict.do_number,
          vehicle_no: conflict.vehicle_no,
        }
      }
    }

    const isUnload =
      task.task_type === "unloading" ||
      (typeof task.description === "string" && task.description.startsWith("UNLOADING:"))

    let linkedUnloads: Record<string, unknown>[] = []
    let parentLoadingTask: Record<string, unknown> | null = null

    if (!isUnload) {
      const { data: luRows } = await adminClient
        .from("loading_tasks")
        .select(DO_TASK_FULL_SELECT)
        .eq("source_task_id", taskId)
        .order("id", { ascending: true })
      linkedUnloads = (luRows as Record<string, unknown>[] | null) ?? []
    } else if (task.source_task_id) {
      const { data: pRow } = await adminClient
        .from("loading_tasks")
        .select(DO_TASK_FULL_SELECT)
        .eq("id", Number(task.source_task_id))
        .single()
      parentLoadingTask = (pRow as Record<string, unknown> | null) ?? null
    }

    return NextResponse.json({ task, bayOccupiedBy, linkedUnloads, parentLoadingTask })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch task" },
      { status: 500 },
    )
  }
}

import { NextRequest, NextResponse } from "next/server"
import { getAdminClient, getAuthenticatedDbUser } from "@/lib/server-do-tasks"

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
        ),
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

    // Check if another DO is currently occupying the same bay
    let bayOccupiedBy: { id: number; do_number: string | null; vehicle_no: string | null } | null = null
    if (task.bay_number && task.status === "planned") {
      const { data: conflictRows } = await adminClient
        .from("loading_tasks")
        .select("id, description, do_master:do_id ( do_number, vehicle_no )")
        .eq("bay_number", task.bay_number)
        .eq("status", "in_progress")
        .neq("id", taskId)
        .limit(1)

      if (conflictRows && conflictRows.length > 0) {
        const c = conflictRows[0] as unknown as {
          id: number
          description: string | null
          do_master: { do_number?: string; vehicle_no?: string } | { do_number?: string; vehicle_no?: string }[] | null
        }
        const doObj = Array.isArray(c.do_master) ? c.do_master[0] : c.do_master
        bayOccupiedBy = {
          id: c.id,
          do_number: doObj?.do_number ?? null,
          vehicle_no: doObj?.vehicle_no ?? c.description?.replace(/^UNLOADING:/, "") ?? null,
        }
      }
    }

    return NextResponse.json({ task, bayOccupiedBy })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch task" },
      { status: 500 },
    )
  }
}

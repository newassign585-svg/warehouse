import { NextRequest, NextResponse } from "next/server"
import {
  getAdminClient,
  getAuthenticatedDbUser,
  canManageDoTask,
  canCreateDoTask,
} from "@/lib/server-do-tasks"

// DELETE /api/do-tasks/[id]/dos/[doId] — detach an unstarted child DO from a multi-DO truck dispatch
export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string; doId: string }> },
) {
  try {
    const { id, doId: rawDoId } = await context.params
    const taskId = Number(id)
    const doId = Number(rawDoId)
    if (!taskId || !doId || Number.isNaN(taskId) || Number.isNaN(doId)) {
      return NextResponse.json({ error: "Invalid task or DO id" }, { status: 400 })
    }

    const adminClient = getAdminClient()
    const { user, error: authErr } = await getAuthenticatedDbUser(req, adminClient)
    if (authErr || !user) return authErr!

    if (!canManageDoTask(user.role) && !canCreateDoTask(user.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const { data: task } = await adminClient
      .from("loading_tasks")
      .select("id, do_id, supervisor_id, status")
      .eq("id", taskId)
      .single()

    if (!task) return NextResponse.json({ error: "Task not found" }, { status: 404 })
    if (task.status === "completed") {
      return NextResponse.json({ error: "Cannot drop a DO from a completed dispatch" }, { status: 400 })
    }

    const isPrivileged = user.role === "admin" || user.role === "warehouse_incharge" || user.role === "do_supervisor"
    if (!isPrivileged && task.supervisor_id !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const { data: allLinks } = await adminClient
      .from("loading_task_dos")
      .select("id, do_id")
      .eq("loading_task_id", taskId)
      .order("sort_order", { ascending: true })

    if (!allLinks || allLinks.length < 2) {
      return NextResponse.json(
        { error: "At least one DO must remain on the truck. Delete the entire operation instead." },
        { status: 400 },
      )
    }

    const targetLink = allLinks.find((l) => Number(l.do_id) === doId)
    if (!targetLink) {
      return NextResponse.json({ error: "Child DO not linked to this truck" }, { status: 404 })
    }

    const { data: doProducts } = await adminClient
      .from("loading_task_products")
      .select("id, status, actual_quantity")
      .eq("loading_task_id", taskId)
      .eq("do_id", doId)

    const hasProgress = (doProducts ?? []).some(
      (p) => p.status !== "pending" || (Number(p.actual_quantity) || 0) > 0,
    )
    if (hasProgress && !isPrivileged) {
      return NextResponse.json(
        { error: "Cannot drop a DO after loading has started on its items" },
        { status: 409 },
      )
    }

    const itemIds = (doProducts ?? []).map((p) => Number(p.id))
    if (itemIds.length > 0) {
      await adminClient.from("loading_task_product_runs").delete().in("loading_task_product_id", itemIds)
      await adminClient.from("loading_task_products").delete().in("id", itemIds)
    }

    await adminClient.from("loading_task_dos").delete().eq("loading_task_id", taskId).eq("do_id", doId)

    // Re-point primary loading_tasks.do_id if the dropped DO was primary
    const remaining = allLinks.filter((l) => Number(l.do_id) !== doId)
    if (Number(task.do_id) === doId && remaining.length > 0) {
      await adminClient
        .from("loading_tasks")
        .update({ do_id: Number(remaining[0].do_id) })
        .eq("id", taskId)
    }

    // Delete orphaned auto-generated DF-* do_master
    const { data: dm } = await adminClient
      .from("do_master")
      .select("id, do_number")
      .eq("id", doId)
      .single()
    if (dm && String(dm.do_number ?? "").startsWith("DF-")) {
      await adminClient.from("do_master_products").delete().eq("do_master_id", dm.id)
      await adminClient.from("do_master").delete().eq("id", dm.id)
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to remove DO" },
      { status: 500 },
    )
  }
}

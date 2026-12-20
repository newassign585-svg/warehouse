import { NextRequest, NextResponse } from "next/server"
import {
  getAdminClient,
  getAuthenticatedDbUser,
  canCreateDoTask,
  getNowISTParts,
  recordTaskEvent,
} from "@/lib/server-do-tasks"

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

    if (!canCreateDoTask(user.role)) {
      return NextResponse.json(
        { error: "Forbidden — only DO Supervisors or Admins can sign invoices" },
        { status: 403 },
      )
    }

    const { data: task, error: fetchErr } = await adminClient
      .from("loading_tasks")
      .select(
        "id, status, task_type, invoice_signed, invoice_signed_at, loading_task_products ( planned_quantity, actual_quantity, product:product_id ( unit_weight ) )",
      )
      .eq("id", taskId)
      .single()

    if (fetchErr || !task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 })
    }

    if (task.task_type === "unloading") {
      return NextResponse.json(
        { error: "Invoice sign-off only applies to loading dispatches" },
        { status: 400 },
      )
    }

    if (task.status !== "completed") {
      return NextResponse.json(
        { error: "Loading must be completed before signing the invoice" },
        { status: 400 },
      )
    }

    const { data: linkedUnloads } = await adminClient
      .from("loading_tasks")
      .select("id, status, loading_task_products ( planned_quantity, actual_quantity, product:product_id ( unit_weight ) )")
      .eq("source_task_id", taskId)

    const activeUnload = (linkedUnloads ?? []).find((u) => u.status !== "completed")
    if (activeUnload) {
      return NextResponse.json(
        { error: "Unloading for this truck is still pending or in progress. Complete unloading before signing the invoice." },
        { status: 409 },
      )
    }

    const sumTonnes = (
      prods: Array<{ planned_quantity: number; actual_quantity: number | null; product?: { unit_weight?: number } | Array<{ unit_weight?: number }> | null }> | null | undefined,
    ) =>
      (prods ?? []).reduce((s, p) => {
        const pr = Array.isArray(p.product) ? p.product[0] : p.product
        const q = Number(p.actual_quantity ?? p.planned_quantity) || 0
        return s + (q * (Number(pr?.unit_weight) || 0)) / 1000
      }, 0)

    const loadedTonnes = Math.round(sumTonnes(task.loading_task_products as never) * 100) / 100
    const unloadedTonnes = Math.round(
      (linkedUnloads ?? []).reduce((s, u) => s + sumTonnes(u.loading_task_products as never), 0) * 100,
    ) / 100
    const netDispatchedTonnes = Math.max(0, Math.round((loadedTonnes - unloadedTonnes) * 100) / 100)

    if (task.invoice_signed) {
      return NextResponse.json({
        success: true,
        alreadySigned: true,
        invoice_signed_at: task.invoice_signed_at,
        loaded_tonnes: loadedTonnes,
        unloaded_tonnes: unloadedTonnes,
        net_dispatched_tonnes: netDispatchedTonnes,
      })
    }

    const now = getNowISTParts()

    const { error: updErr } = await adminClient
      .from("loading_tasks")
      .update({
        invoice_signed: true,
        invoice_signed_at: now.utcIso,
        invoice_signed_by: user.id,
      })
      .eq("id", taskId)
      .eq("invoice_signed", false)

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 })
    }

    await recordTaskEvent(adminClient, {
      loadingTaskId: taskId,
      eventType: "invoice_signed",
      actorId: user.id,
      metadata: {
        loaded_tonnes: loadedTonnes,
        unloaded_tonnes: unloadedTonnes,
        net_dispatched_tonnes: netDispatchedTonnes,
      },
      createdAt: now.utcIso,
    })

    return NextResponse.json({
      success: true,
      invoice_signed: true,
      invoice_signed_at: now.utcIso,
      loaded_tonnes: loadedTonnes,
      unloaded_tonnes: unloadedTonnes,
      net_dispatched_tonnes: netDispatchedTonnes,
    })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to sign invoice" },
      { status: 500 },
    )
  }
}

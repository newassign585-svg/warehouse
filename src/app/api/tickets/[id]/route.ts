import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

// ── Service-role client ────────────────────────────────────────────────────────
function getAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
}

// ── 24-hour edit window check (UTC diff is timezone-agnostic) ─────────────────
function withinEditWindow(createdAt: string): boolean {
  const diffMs = Date.now() - new Date(createdAt).getTime()
  return diffMs <= 24 * 60 * 60 * 1000
}

// ── GET: fetch ticket for the edit form ───────────────────────────────────────
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params          // ← must await in Next.js 15+
  const taskId = Number(id)
  if (!id || isNaN(taskId)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 })
  }

  const supabase    = getAdminClient()
  const callerDbId  = Number(req.nextUrl.searchParams.get("callerId") ?? "0")
  const callerRole  = req.nextUrl.searchParams.get("callerRole") ?? ""

  const { data: task, error } = await supabase
    .from("loading_tasks")
    .select(`
      id, description, bay_number, loading_date,
      planned_start_time, planned_end_time,
      created_at, supervisor_id,
      users:supervisor_id ( id, name ),
      loading_task_submissions (
        id, submit_time, remark,
        loading_task_submission_products (
          id, product_id, quantity,
          product:product_id ( id, product_code, name, unit, unit_weight )
        )
      ),
      loading_task_assignments ( loader_id, loaders:loader_id ( id, name ) ),
      loading_task_bopt_assignments ( bopt_id, bopts:bopt_id ( id, name ) )
    `)
    .eq("id", taskId)
    .single()

  if (error || !task) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 })
  }

  const isAdmin = callerRole === "admin"
  const isOwner = callerDbId > 0 && task.supervisor_id === callerDbId

  if (!isAdmin && !isOwner) {
    return NextResponse.json({ error: "Forbidden — not the ticket owner" }, { status: 403 })
  }

  const canEdit = isAdmin || withinEditWindow(task.created_at as string)
  return NextResponse.json({ task, canEdit, isAdmin })
}

// ── PATCH: update ticket ──────────────────────────────────────────────────────
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params
  const taskId = Number(id)
  if (!id || isNaN(taskId)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 })
  }

  const supabase = getAdminClient()
  const body = await req.json()
  const { callerDbId, callerRole, ...payload } = body

  // Ownership + window check
  const { data: task, error: fetchErr } = await supabase
    .from("loading_tasks")
    .select("id, supervisor_id, created_at")
    .eq("id", taskId)
    .single()

  if (fetchErr || !task) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 })
  }

  const isAdmin = callerRole === "admin"
  const isOwner = Number(callerDbId) > 0 && task.supervisor_id === Number(callerDbId)

  if (!isAdmin && !isOwner) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }
  if (!isAdmin && !withinEditWindow(task.created_at as string)) {
    return NextResponse.json({ error: "Edit window expired (24 hours)" }, { status: 403 })
  }

  const {
    description, bay_number, loading_date,
    planned_start_time, planned_end_time,
    submit_time, remark,
    products,        // [{ product_id, quantity }]
    loader_ids,      // number[]
    bopt_ids,        // number[]
    submission_id,
  } = payload

  // ── Require at least one loader and one BOPT ───────────────────────────────
  if (!Array.isArray(loader_ids) || loader_ids.length === 0) {
    return NextResponse.json({ error: "At least one loader is required" }, { status: 422 })
  }
  if (!Array.isArray(bopt_ids) || bopt_ids.length === 0) {
    return NextResponse.json({ error: "At least one BOPT operator is required" }, { status: 422 })
  }

  // 1. Update loading_task row
  const { error: taskErr } = await supabase
    .from("loading_tasks")
    .update({ description, bay_number, loading_date, planned_start_time, planned_end_time })
    .eq("id", taskId)
  if (taskErr) return NextResponse.json({ error: taskErr.message }, { status: 500 })

  // 2. Update submission + replace products
  if (submission_id) {
    const { error: subErr } = await supabase
      .from("loading_task_submissions")
      .update({ submit_time, remark })
      .eq("id", submission_id)
    if (subErr) return NextResponse.json({ error: subErr.message }, { status: 500 })

    await supabase
      .from("loading_task_submission_products")
      .delete()
      .eq("loading_task_submission_id", submission_id)

    if (products?.length) {
      const { error: spErr } = await supabase
        .from("loading_task_submission_products")
        .insert(
          products.map((p: { product_id: number; quantity: number }) => ({
            loading_task_submission_id: submission_id,
            product_id: p.product_id,
            quantity: p.quantity,
          }))
        )
      if (spErr) return NextResponse.json({ error: spErr.message }, { status: 500 })
    }
  }

  // 3. Replace loader assignments
  await supabase.from("loading_task_assignments").delete().eq("loading_task_id", taskId)
  if (loader_ids?.length) {
    await supabase.from("loading_task_assignments").insert(
      loader_ids.map((lid: number) => ({
        loading_task_id: taskId,
        loader_id: lid,
        status: "active",
      }))
    )
  }

  // 4. Replace BOPT assignments
  await supabase.from("loading_task_bopt_assignments").delete().eq("loading_task_id", taskId)
  if (bopt_ids?.length) {
    await supabase.from("loading_task_bopt_assignments").insert(
      bopt_ids.map((bid: number) => ({
        loading_task_id: taskId,
        bopt_id: bid,
      }))
    )
  }

  return NextResponse.json({ success: true })
}

// ── DELETE: remove ticket ─────────────────────────────────────────────────────
export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params
  const taskId = Number(id)
  if (!id || isNaN(taskId)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 })
  }

  const supabase = getAdminClient()
  const body = await req.json()
  const { callerDbId, callerRole } = body

  const { data: task, error: fetchErr } = await supabase
    .from("loading_tasks")
    .select("id, supervisor_id, created_at")
    .eq("id", taskId)
    .single()

  if (fetchErr || !task) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 })
  }

  const isAdmin = callerRole === "admin"
  const isOwner = Number(callerDbId) > 0 && task.supervisor_id === Number(callerDbId)

  if (!isAdmin && !isOwner) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }
  if (!isAdmin && !withinEditWindow(task.created_at as string)) {
    return NextResponse.json({ error: "Delete window expired (24 hours)" }, { status: 403 })
  }

  // Cascade delete child records (FK order matters)
  const { data: subs } = await supabase
    .from("loading_task_submissions")
    .select("id")
    .eq("loading_task_id", taskId)

  for (const sub of subs ?? []) {
    await supabase
      .from("loading_task_submission_products")
      .delete()
      .eq("loading_task_submission_id", sub.id)
  }

  await supabase
    .from("loaders")
    .update({ status: "available", current_task_id: null })
    .eq("current_task_id", taskId)

  await supabase.from("loading_task_products").delete().eq("loading_task_id", taskId)
  await supabase.from("loading_task_submissions").delete().eq("loading_task_id", taskId)
  await supabase.from("loading_task_assignments").delete().eq("loading_task_id", taskId)
  await supabase.from("loading_task_bopt_assignments").delete().eq("loading_task_id", taskId)
  await supabase.from("loading_tasks").delete().eq("id", taskId)

  return NextResponse.json({ success: true })
}

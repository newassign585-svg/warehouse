import { NextRequest, NextResponse } from "next/server"
import {
  getAdminClient,
  getAuthenticatedDbUser,
  normalizeRole,
} from "@/lib/server-do-tasks"

export async function GET(req: NextRequest) {
  try {
    const adminClient = getAdminClient()
    const { user, error: authErr } = await getAuthenticatedDbUser(req, adminClient)
    if (authErr || !user) return authErr!

    const [usersRes, loadersRes, boptsRes, activeBaysRes] = await Promise.all([
      adminClient
        .from("users")
        .select("id, name, role, emp_id, is_active")
        .neq("is_active", false)
        .order("name"),
      adminClient
        .from("loaders")
        .select("id, name, status, current_task_id, is_active")
        .eq("is_active", true)
        .order("name"),
      adminClient
        .from("bopts")
        .select("id, name, is_active")
        .eq("is_active", true)
        .order("name"),
      adminClient
        .from("loading_tasks")
        .select("id, bay_number, description, do_master:do_id ( vehicle_no, do_number )")
        .eq("status", "in_progress"),
    ])

    const supervisors = (usersRes.data ?? [])
      .filter((u) => normalizeRole(u.role) === "loading_supervisor")
      .map((u) => ({
        id: Number(u.id),
        name: u.name ? String(u.name) : `Supervisor #${u.id}`,
        empId: u.emp_id ? String(u.emp_id) : null,
      }))

    const busyBays: Record<string, { taskId: number; label: string }> = {}
    for (const row of activeBaysRes.data ?? []) {
      const bay = row.bay_number ? String(row.bay_number) : ""
      if (!bay) continue
      const dm = Array.isArray(row.do_master) ? row.do_master[0] : row.do_master
      const vehicleNo =
        (dm as { vehicle_no?: string } | null)?.vehicle_no ||
        (row.description as string | null)?.replace(/^UNLOADING:/, "") ||
        `Task #${row.id}`
      busyBays[bay] = { taskId: Number(row.id), label: vehicleNo }
    }

    return NextResponse.json({
      currentUserId: user.id,
      supervisors,
      loaders: (loadersRes.data ?? []).map((l) => ({
        id: Number(l.id),
        name: String(l.name),
        status: l.status ?? "available",
        current_task_id: l.current_task_id ? Number(l.current_task_id) : null,
      })),
      bopts: (boptsRes.data ?? []).map((b) => ({
        id: Number(b.id),
        name: String(b.name),
      })),
      busyBays,
    })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load task options" },
      { status: 500 },
    )
  }
}

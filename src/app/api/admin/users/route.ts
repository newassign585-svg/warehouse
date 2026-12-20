import { NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

// Service-role client for privileged auth operations
function getAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

// POST /api/admin/users — create user in Auth + insert into public.users
export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { name, emp_id, phone_number, role, password, is_active, team_priority } = body

    if (!emp_id?.trim() || !password?.trim() || !role?.trim()) {
      return NextResponse.json({ error: "username (emp_id), password, and role are required." }, { status: 400 })
    }

    const adminClient = getAdminClient()
    const username = emp_id.trim().toLowerCase().replace(/[^a-z0-9]/g, "")
    const fakeEmail = `${username}@warehouseincharge.app`

    // Create the Supabase Auth user with fake email derived from username
    const { data: authData, error: authError } = await adminClient.auth.admin.createUser({
      email: fakeEmail,
      password: password.trim(),
      email_confirm: true,
    })

    if (authError) {
      return NextResponse.json({ error: authError.message }, { status: 400 })
    }

    const authId = authData.user.id

    // Insert into public.users — emp_id stores the username
    const { data: userRow, error: dbError } = await adminClient
      .from("users")
      .insert({
        name: name?.trim() || null,
        emp_id: username,           // store plain username, not email
        phone_number: phone_number?.trim() || null,
        role: role.trim(),
        auth_id: authId,
        is_active: is_active ?? true,
        team_priority: team_priority ?? 100,
      })
      .select()
      .single()

    if (dbError) {
      // Rollback: delete the auth user we just created
      await adminClient.auth.admin.deleteUser(authId)
      return NextResponse.json({ error: dbError.message }, { status: 400 })
    }

    return NextResponse.json({ user: userRow }, { status: 201 })
  } catch (err: any) {
    return NextResponse.json({ error: err.message ?? "Unexpected error" }, { status: 500 })
  }
}

// PUT /api/admin/users — update user in public.users (and optionally Auth password)
export async function PUT(req: Request) {
  try {
    const body = await req.json()
    const { id, auth_id, name, phone_number, role, is_active, team_priority, password } = body

    if (!id) {
      return NextResponse.json({ error: "User id is required." }, { status: 400 })
    }

    const adminClient = getAdminClient()

    // Update public.users
    const updatePayload: Record<string, unknown> = {
      name: name?.trim() || null,
      phone_number: phone_number?.trim() || null,
      role: role?.trim() || null,
      is_active: is_active ?? true,
      team_priority: team_priority ?? 100,
    }

    const { error: dbError } = await adminClient
      .from("users")
      .update(updatePayload)
      .eq("id", id)

    if (dbError) {
      return NextResponse.json({ error: dbError.message }, { status: 400 })
    }

    // Optionally update password in Auth
    if (password?.trim() && auth_id) {
      const { error: authError } = await adminClient.auth.admin.updateUserById(auth_id, {
        password: password.trim(),
      })
      if (authError) {
        return NextResponse.json({ error: `Profile updated but password change failed: ${authError.message}` }, { status: 207 })
      }
    }

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message ?? "Unexpected error" }, { status: 500 })
  }
}

// DELETE /api/admin/users — remove from Auth + public.users
export async function DELETE(req: Request) {
  try {
    const { id, auth_id } = await req.json()

    if (!id) {
      return NextResponse.json({ error: "User id is required." }, { status: 400 })
    }

    const adminClient = getAdminClient()

    // Delete from public.users first
    const { error: dbError } = await adminClient.from("users").delete().eq("id", id)
    if (dbError) {
      return NextResponse.json({ error: dbError.message }, { status: 400 })
    }

    // Delete from Supabase Auth if we have auth_id
    if (auth_id) {
      const { error: authError } = await adminClient.auth.admin.deleteUser(auth_id)
      if (authError) {
        // Non-fatal: profile already deleted, just log
        console.error("Auth user deletion failed:", authError.message)
      }
    }

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message ?? "Unexpected error" }, { status: 500 })
  }
}

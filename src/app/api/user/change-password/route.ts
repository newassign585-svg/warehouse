import { NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

function getAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
}

// POST /api/user/change-password
// Verifies current password by re-signing in, then updates to the new password
export async function POST(req: Request) {
  try {
    const { username, currentPassword, newPassword } = await req.json()

    if (!username || !currentPassword || !newPassword) {
      return NextResponse.json({ error: "All fields are required." }, { status: 400 })
    }

    if (newPassword.length < 6) {
      return NextResponse.json({ error: "New password must be at least 6 characters." }, { status: 400 })
    }

    // Build the email used for auth (same logic as login form)
    const isEmail   = username.includes("@")
    const authEmail = isEmail
      ? username.trim()
      : `${username.toLowerCase().trim()}@warehouseincharge.app`

    // Create a regular (non-admin) client to verify current password
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    )

    // Step 1: verify current password by trying to sign in
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email:    authEmail,
      password: currentPassword,
    })

    if (signInError) {
      return NextResponse.json({ error: "Current password is incorrect." }, { status: 401 })
    }

    // Step 2: look up the auth_id from public.users using emp_id (username)
    const admin = getAdminClient()
    const { data: userRow, error: lookupError } = await admin
      .from("users")
      .select("auth_id")
      .eq("emp_id", username.toLowerCase().trim())
      .single()

    if (lookupError || !userRow?.auth_id) {
      // Fallback: try looking up by email prefix
      const prefix = authEmail.split("@")[0]
      const { data: fallbackRow } = await admin
        .from("users")
        .select("auth_id")
        .eq("emp_id", prefix)
        .single()

      if (!fallbackRow?.auth_id) {
        return NextResponse.json({ error: "User account not found." }, { status: 404 })
      }
      userRow.auth_id = fallbackRow.auth_id
    }

    // Step 3: update the password using admin client
    const { error: updateError } = await admin.auth.admin.updateUserById(userRow.auth_id, {
      password: newPassword,
    })

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 })
    }

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message ?? "Unexpected error" }, { status: 500 })
  }
}

import { NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

function getAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
}

/** "Maruti Mirgal" → "marutimirgal" */
function nameToUsername(name: string): string {
  return name
    .toLowerCase()
    .replace(/\s+/g, "")       // remove spaces
    .replace(/[^a-z0-9]/g, "") // keep only alphanumeric
}

// POST /api/admin/migrate-users
// For every user in public.users that has an auth_id:
//  1. Generate username from name
//  2. Update Supabase Auth email → username@warehouseincharge.app
//  3. Update public.users.emp_id → username
export async function POST() {
  const adminClient = getAdminClient()

  // Fetch all app users
  const { data: users, error: fetchError } = await adminClient
    .from("users")
    .select("id, name, emp_id, auth_id")

  if (fetchError) {
    return NextResponse.json({ error: fetchError.message }, { status: 500 })
  }

  const results: { name: string; username: string; status: string }[] = []

  for (const user of users ?? []) {
    if (!user.auth_id || !user.name) {
      results.push({ name: user.name ?? "Unknown", username: "", status: "⚠️ Skipped (no auth_id or name)" })
      continue
    }

    const username = nameToUsername(user.name)
    const fakeEmail = `${username}@warehouseincharge.app`

    // 1. Update Supabase Auth email
    const { error: authError } = await adminClient.auth.admin.updateUserById(user.auth_id, {
      email: fakeEmail,
      email_confirm: true,
    })

    if (authError) {
      results.push({ name: user.name, username, status: `❌ Auth error: ${authError.message}` })
      continue
    }

    // 2. Update public.users.emp_id
    const { error: dbError } = await adminClient
      .from("users")
      .update({ emp_id: username })
      .eq("id", user.id)

    if (dbError) {
      results.push({ name: user.name, username, status: `⚠️ Auth updated but DB error: ${dbError.message}` })
    } else {
      results.push({ name: user.name, username, status: "✅ Migrated" })
    }
  }

  return NextResponse.json({ results })
}

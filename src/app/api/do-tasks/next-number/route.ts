import { NextRequest, NextResponse } from "next/server"
import {
  getAdminClient,
  getAuthenticatedDbUser,
  generateNextAutoDoNumber,
} from "@/lib/server-do-tasks"

export async function GET(req: NextRequest) {
  try {
    const adminClient = getAdminClient()
    const { user, error: authErr } = await getAuthenticatedDbUser(req, adminClient)
    if (authErr || !user) return authErr!

    const autoDoNumber = await generateNextAutoDoNumber(adminClient)
    return NextResponse.json({ autoDoNumber })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate DO number" },
      { status: 500 },
    )
  }
}

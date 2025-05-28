import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { createMiddlewareClient } from "@supabase/auth-helpers-nextjs"

const protectedRoutes = {
  "/create-do": ["do_supervisor"],
  "/do-management": ["do_supervisor"],
  "/loading-form": ["loading_supervisor"],
  "/loading-timer": ["loading_supervisor"],
}

function normalizeRole(dbRole: string): string {
  switch (dbRole.toLowerCase()) {
    case "DO Supervisor":
      return "do_supervisor"
    case "Loading SV":
      return "loading_supervisor"
    case "admin":
      return "admin"
    case "readonly":
      return "viewer"
    case "Warehouse Incharge":
      return "viewer"
    default:
      return "viewer"
  }
}

export async function middleware(request: NextRequest) {
  const res = NextResponse.next()
  const supabase = createMiddlewareClient({ req: request, res })

  const {
    data: { session },
  } = await supabase.auth.getSession()

  if (!session && isProtectedRoute(request.nextUrl.pathname)) {
    return NextResponse.redirect(new URL("/", request.url))
  }

  if (session) {
    const { data: userData, error } = await supabase
      .from("users")
      .select("role")
      .eq("auth_id", session.user.id)
      .single()

    const userRole = normalizeRole(userData?.role || "")

    if (!hasPermission(request.nextUrl.pathname, userRole)) {
      return NextResponse.redirect(new URL("/dashboard", request.url))
    }
  }

  return res
}

function isProtectedRoute(pathname: string): boolean {
  return Object.keys(protectedRoutes).some(
    (route) => pathname === route || pathname.startsWith(route + "/")
  )
}

function hasPermission(pathname: string, userRole: string): boolean {
  const matchingRoute = Object.keys(protectedRoutes).find(
    (route) => pathname === route || pathname.startsWith(route + "/")
  )

  if (!matchingRoute) return true

  return protectedRoutes[matchingRoute].includes(userRole)
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/).*)"],
}

import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"

// Define protected routes and their required roles
const protectedRoutes: { [key: string]: string[] } = {
  "/dashboard": ["do_supervisor", "loading_supervisor", "viewer", "admin", "warehouse_incharge", "loader"],
  "/incharge": ["warehouse_incharge", "admin"],
  "/spectator": ["ReadOnly", "viewer"],  // viewer = legacy pre-rename cookie
  "/create-do": ["do_supervisor", "admin"],
  "/supervisor-create-do": ["do_supervisor", "admin"],
  "/simple-loading-task": ["do_supervisor", "admin"],
  "/simple-unloading-task": ["do_supervisor", "admin"],
  "/do-management": ["do_supervisor", "admin"],
  "/loading-form": ["loading_supervisor", "admin"],
  "/loading-timer": ["loading_supervisor", "admin","warehouse_incharge"],
  "/task-live": ["loading_supervisor", "admin", "warehouse_incharge"],
  "/loading-details": ["loading_supervisor","warehouse_incharge", "admin", "viewer"],
  "/account": ["do_supervisor", "loading_supervisor", "viewer", "admin", "warehouse_incharge", "loader"],
}

// Public routes that should never be protected
const publicRoutes = ["/", "/login", "/signup", "/auth", "/reset-password", "/verify-email", "/debug-cookies"]

// Updated role normalization to match your database schema
// function normalizeRole(dbRole: string): string {
//   if (!dbRole) return "viewer"

//   switch (dbRole) {
//     case "ReadOnly":
//       return "viewer"
//     case "Loading SV":
//       return "loading_supervisor"
//     case "DO Supervisor":
//       return "do_supervisor"
//     case "Warehouse Incharge":
//       return "warehouse_incharge"
//     case "Loader":
//       return "loader"
//     default:
//       console.warn(`Unknown role: ${dbRole}, defaulting to viewer`)
//       return "viewer"
//   }
// }

// Check if route is protected
function isProtectedRoute(pathname: string): boolean {
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    pathname.startsWith("/auth") ||
    pathname.includes(".") ||
    pathname === "/favicon.ico" ||
    pathname.startsWith("/public")
  ) {
    return false
  }

  if (publicRoutes.includes(pathname)) {
    return false
  }

  return Object.keys(protectedRoutes).some((route) => pathname === route || pathname.startsWith(route + "/"))
}

// Check if user has permission for the route
function hasPermission(pathname: string, userRole: string): boolean {
  const matchingRoute = Object.keys(protectedRoutes).find(
    (route) => pathname === route || pathname.startsWith(route + "/"),
  )

  if (!matchingRoute) return true

  const requiredRoles = protectedRoutes[matchingRoute]
  return requiredRoles.includes(userRole)
}

// Helper function to get cookie value
function getCookie(request: NextRequest, name: string): string | null {
  const cookie = request.cookies.get(name)
  return cookie ? decodeURIComponent(cookie.value) : null
}

// Helper function to parse and validate session from cookies
function getSessionFromCookies(request: NextRequest) {
  try {
    const sessionCookie = getCookie(request, "auth-session")
    const userCookie = getCookie(request, "auth-user")
    const tokenCookie = getCookie(request, "auth-token")



    if (!sessionCookie || !userCookie || !tokenCookie) {
      return null
    }

    const session = JSON.parse(sessionCookie)
    const user = JSON.parse(userCookie)

    // Check if session is expired
    if (session.expires_at && session.expires_at < Math.floor(Date.now() / 1000)) {
      return null
    }


    return { session, user }
  } catch (error) {
    console.log(error)
    return null
  }
}

export async function middleware(request: NextRequest) {
  try {
    const pathname = request.nextUrl.pathname


    // Skip middleware for non-protected routes
    if (!isProtectedRoute(pathname)) {
      return NextResponse.next()
    }


    // Log all cookies to see what's available
    // const cookies = request.cookies.getAll()


    // Get session from cookies (no API calls!)
    const authData = getSessionFromCookies(request)

    if (!authData) {
      const redirectUrl = new URL("/", request.url)
      redirectUrl.searchParams.set("redirectTo", pathname)
      return NextResponse.redirect(redirectUrl)
    }

    const { user } = authData


    // Check if user is active (assuming this is stored in the user cookie)
    if (user.isActive === false) {
      const redirectUrl = new URL("/", request.url)
      redirectUrl.searchParams.set("error", "account_inactive")
      return NextResponse.redirect(redirectUrl)
    }

    const userRole = user.role
    console.log(`👤 [MIDDLEWARE] User role: ${userRole}`)

    // Check permissions
    if (!hasPermission(pathname, userRole)) {
      // ReadOnly / viewer (spectator) users can only see /spectator
      if (userRole === "ReadOnly" || userRole === "viewer") {
        return NextResponse.redirect(new URL("/spectator", request.url))
      }
      return NextResponse.redirect(new URL("/dashboard", request.url))
    }


    // Add user info to headers
    const response = NextResponse.next()
    response.headers.set("x-user-role", userRole)
    response.headers.set("x-user-id", user.id)
    response.headers.set("x-user-name", user.name || "")

    return response
  } catch (error) {
    console.log(error)
    const redirectUrl = new URL("/", request.url)
    redirectUrl.searchParams.set("redirectTo", request.nextUrl.pathname)
    return NextResponse.redirect(redirectUrl)
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|public|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
}
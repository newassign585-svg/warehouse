import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { createMiddlewareClient } from "@supabase/auth-helpers-nextjs"

// Define your protected routes and required roles
const protectedRoutes: { [key: string]: string[] } = {
  "/dashboard": ["do_supervisor", "loading_supervisor", "viewer", "admin"], // Added dashboard
  "/create-do": ["do_supervisor"],
  "/do-management": ["do_supervisor"],
  "/loading-form": ["loading_supervisor"],
  "/loading-timer": ["loading_supervisor"],
  "/loading-detail": ["loading_supervisor"], // Added this route
}

function normalizeRole(dbRole: string): string {
  if (!dbRole) return "viewer"
  
  const normalized = dbRole.trim().toLowerCase()
  
  // Direct mapping based on your actual DB roles
  const roleMap: { [key: string]: string } = {
    "loading sv": "loading_supervisor",
    "do supervisor": "do_supervisor", 
    "warehouse incharge": "viewer",
    "readonly": "viewer",
    "admin": "admin"
  }
  
  return roleMap[normalized] || "viewer"
}

export async function middleware(request: NextRequest) {
  // TEMPORARY: Always log to see if middleware runs
  console.log("🚀 MIDDLEWARE RUNNING for:", request.nextUrl.pathname)
  
  // TEMPORARY: Let's see what's in the session
  const res = NextResponse.next()
  const supabase = createMiddlewareClient({ req: request, res })
  
  const { data: { session }, error } = await supabase.auth.getSession()
  
  console.log("📋 Session check:", {
    hasSession: !!session,
    userId: session?.user?.id,
    error: error?.message
  })
  
  // TEMPORARY: Allow everything for now
  return res
  
  /* 
  try {
  // TEMPORARY: Allow everything for now
  return res
  
  /* COMMENTED OUT FOR DEBUGGING
  try {
    const res = NextResponse.next()
    const supabase = createMiddlewareClient({ req: request, res })
    
    const pathname = request.nextUrl.pathname
    console.log("🔍 Checking path:", pathname)
    
    // Check if route needs protection
    if (!isProtectedRoute(pathname)) {
      console.log("✅ Public route, allowing access")
      return res
    }
    
    // Get session
    const { data: { session }, error: sessionError } = await supabase.auth.getSession()
    
    if (sessionError) {
      console.log("❌ Session error:", sessionError)
      return NextResponse.redirect(new URL("/", request.url))
    }
    
    if (!session) {
      console.log("❌ No session, redirecting to login")
      return NextResponse.redirect(new URL("/", request.url))
    }
    
    console.log("✅ Session found for user:", session.user.id)
    
    // Get user role
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("role")
      .eq("auth_id", session.user.id)
      .single()
    
    if (userError || !userData) {
      console.log("❌ User data error:", userError)
      return NextResponse.redirect(new URL("/", request.url))
    }
    
    const rawRole = userData.role
    const normalizedRole = normalizeRole(rawRole)
    
    console.log("👤 Raw role from DB:", rawRole)
    console.log("🔄 Normalized role:", normalizedRole)
    
    // Check permissions
    if (!hasPermission(pathname, normalizedRole)) {
      console.log("❌ No permission for this route")
      return NextResponse.redirect(new URL("/dashboard", request.url))
    }
    
    console.log("✅ Access granted!")
    return res
    
  } catch (error) {
    console.log("💥 Middleware error:", error)
    return NextResponse.redirect(new URL("/", request.url))
  }
  */
}

function isProtectedRoute(pathname: string): boolean {
  return Object.keys(protectedRoutes).some(route => 
    pathname === route || pathname.startsWith(route + "/")
  )
}

function hasPermission(pathname: string, userRole: string): boolean {
  const matchingRoute = Object.keys(protectedRoutes).find(route =>
    pathname === route || pathname.startsWith(route + "/")
  )
  
  if (!matchingRoute) return true
  
  const requiredRoles = protectedRoutes[matchingRoute]
  console.log("🔐 Required roles:", requiredRoles)
  console.log("👤 User role:", userRole)
  
  return requiredRoles.includes(userRole)
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.png$|.*\\.jpg$|.*\\.svg$|api/).*)'
  ]
}
"use client"

import { createContext, useContext, useState, useEffect, type ReactNode } from "react"
import { useRouter, usePathname } from "next/navigation"
import { supabase } from "@/lib/supabaseClient"

type UserRole = "loading_supervisor" | "do_supervisor" | "admin" | "viewer" | "warehouse_incharge" | "loader" | "ReadOnly"

interface User {
  id: string
  name: string
  role: UserRole
  employeeId: string
  shift?: string
  email?: string
  phone?: string
  teamPriority?: number
}

interface UserContextType {
  user: User | null
  setUser: (user: User | null) => void
  isLoadingSupervisor: boolean
  isDOSupervisor: boolean
  isAdmin: boolean
  isViewer: boolean
  isWareHouseIncharge: boolean
  isLoader: boolean
  isSpectator: boolean
  logout: () => Promise<void>
  isLoading: boolean
}

const UserContext = createContext<UserContextType | undefined>(undefined)

// Helper function to get cookie value
function getCookie(name: string): string | null {
  if (typeof window === "undefined") return null
  const value = `; ${document.cookie}`
  const parts = value.split(`; ${name}=`)
  if (parts.length === 2) {
    const cookieValue = parts.pop()?.split(";").shift()
    return cookieValue ? decodeURIComponent(cookieValue) : null
  }
  return null
}

// Helper function to clear auth cookies
function clearAuthCookies() {
  if (typeof window === "undefined") return
  const cookiesToClear = ["auth-session", "auth-user", "auth-token"]
  cookiesToClear.forEach((name) => {
    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`
  })
}

export function UserProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    function getInitialSession() {
      try {
        const userCookie = getCookie("auth-user")
        const sessionCookie = getCookie("auth-session")

        if (userCookie && sessionCookie) {
          const userData = JSON.parse(userCookie)
          const sessionData = JSON.parse(sessionCookie)

          if (sessionData.expires_at && sessionData.expires_at < Math.floor(Date.now() / 1000)) {
            console.log("🕐 [CONTEXT] Session expired, clearing cookies")
            clearAuthCookies()
            setUser(null)
            setIsLoading(false)
            return
          }

          console.log("✅ [CONTEXT] Valid session found, setting user:", userData.name)
          setUser(userData)

          // Redirect based on role
          if (pathname === "/" && !window.location.search.includes("redirectTo")) {
            setTimeout(() => {
              const dest = userData.role === "ReadOnly" ? "/spectator" : "/dashboard"
              router.push(dest)
            }, 100)
          }
        } else {
          console.log("❌ [CONTEXT] No valid session found")
          setUser(null)
        }
      } catch (error) {
        console.error("Error getting initial session:", error)
        clearAuthCookies()
        setUser(null)
      } finally {
        setIsLoading(false)
      }
    }

    getInitialSession()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      console.log("🔄 [CONTEXT] Auth state changed:", event)

      // Only redirect on explicit user-initiated sign-out.
      // We use custom cookie auth — !session is normal and must NOT trigger a redirect
      // or it causes an infinite loop: /spectator → / → /spectator → …
      if (event === "SIGNED_OUT") {
        clearAuthCookies()
        setUser(null)
        if (pathname !== "/") {
          router.push("/")
        }
      }
    })

    return () => {
      subscription.unsubscribe()
    }
  }, [router, pathname])

  // Role-based boolean helpers
  const isLoadingSupervisor = user?.role === "loading_supervisor"
  const isDOSupervisor = user?.role === "do_supervisor"
  const isAdmin = user?.role === "admin"
  const isViewer = user?.role === "viewer"
  const isWareHouseIncharge = user?.role === "warehouse_incharge"
  const isLoader = user?.role === "loader"
  const isSpectator = user?.role === "ReadOnly"

  const logout = async () => {
    try {
      setIsLoading(true)
      console.log("🚪 [CONTEXT] Logging out...")

      // Clear cookies first
      console.log("🍪 [CONTEXT] Cookies before clearing:", document.cookie)
      clearAuthCookies()
      console.log("🍪 [CONTEXT] Cookies after clearing:", document.cookie)

      // Sign out from Supabase
      await supabase.auth.signOut()

      setUser(null)
      router.push("/")
    } catch (error) {
      console.error("Logout error:", error)
      // Force redirect even if there's an error
      router.push("/")
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <UserContext.Provider
      value={{
        user,
        setUser,
        isLoadingSupervisor,
        isDOSupervisor,
        isAdmin,
        isViewer,
        isWareHouseIncharge,
        isLoader,
        isSpectator,
        logout,
        isLoading,
      }}
    >
      {children}
    </UserContext.Provider>
  )
}

export function useUser() {
  const context = useContext(UserContext)
  if (!context) {
    throw new Error("useUser must be used within a UserProvider")
  }
  return context
}

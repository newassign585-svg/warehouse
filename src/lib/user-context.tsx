"use client"

import {
  createContext,
  useContext,
  useState,
  useEffect,
  type ReactNode,
} from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabaseClient"

type UserRole = "loading_supervisor" | "do_supervisor" | "admin" | "viewer" | "Warehouse Incharge"

interface User {
  id: string
  name: string
  role: UserRole
  employeeId: string
  shift?: string
  email?: string
}

interface UserContextType {
  user: User | null
  setUser: (user: User | null) => void
  isLoadingSupervisor: boolean
  isDOSupervisor: boolean
  isAdmin: boolean
  isViewer: boolean
  isWareHouseIncharge: boolean
  logout: () => Promise<void>
  isLoading: boolean
}

const UserContext = createContext<UserContextType | undefined>(undefined)

function normalizeRole(dbRole: string): UserRole {
  switch (dbRole.toLowerCase()) {
    case "do supervisor":
      return "do_supervisor"
    case "loading sv":
      return "loading_supervisor"
    case "admin":
      return "admin"
    case "readonly":
      return "viewer"
    case "warehouse incharge":
      return "Warehouse Incharge" 
    default:
      return "viewer"
  }
}

export function UserProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const router = useRouter()

  useEffect(() => {
    async function getInitialSession() {
      setIsLoading(true)
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession()

        if (session) {
          const { data: userData, error } = await supabase
            .from("users")
            .select("*")
            .eq("auth_id", session.user.id)
            .single()

          if (userData && !error) {
            setUser({
              id: session.user.id,
              name: userData.name || session.user.email?.split("@")[0] || "User",
              role: normalizeRole(userData.role || ""),
              employeeId: userData.emp_id || session.user.email || "",
              email: session.user.email,
              shift: userData.shift,
            })
          } else {
            setUser({
              id: session.user.id,
              name: "User",
              role: "viewer",
              employeeId: session.user.email || "",
              email: session.user.email,
            })
          }
        }
      } catch (error) {
        console.error("Error getting session:", error)
      } finally {
        setIsLoading(false)
      }
    }

    getInitialSession()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event) => {
      if (event === "SIGNED_OUT") {
        setUser(null)
        router.push("/")
      }
    })

    return () => {
      subscription.unsubscribe()
    }
  }, [router])

  const isLoadingSupervisor = user?.role === "loading_supervisor"
  const isDOSupervisor = user?.role === "do_supervisor"
  const isAdmin = user?.role === "admin"
  const isViewer = user?.role === "viewer"
  const isWareHouseIncharge  = user?.role==="Warehouse Incharge"

  const logout = async () => {
    try {
      await supabase.auth.signOut()
      setUser(null)
      router.push("/")
    } catch (error) {
      console.error("Error logging out:", error)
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
        logout,
        isWareHouseIncharge,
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

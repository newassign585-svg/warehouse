"use client"

import { createContext, useContext, useState, type ReactNode } from "react"

type UserRole = "loading_supervisor" | "do_supervisor"

interface User {
  id: string
  name: string
  role: UserRole
  employeeId: string
}

interface UserContextType {
  user: User | null
  setUser: (user: User | null) => void
  isLoadingSupervisor: boolean
  isDOSupervisor: boolean
}

const UserContext = createContext<UserContextType | undefined>(undefined)

export function UserProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>({
    id: "1",
    name: "Loading SV",
    role: "loading_supervisor",
    employeeId: "LS001",
  })

  const isLoadingSupervisor = user?.role === "loading_supervisor"
  const isDOSupervisor = user?.role === "do_supervisor"

  return (
    <UserContext.Provider value={{ user, setUser, isLoadingSupervisor, isDOSupervisor }}>
      {children}
    </UserContext.Provider>
  )
}

export function useUser() {
  const context = useContext(UserContext)
  if (context === undefined) {
    throw new Error("useUser must be used within a UserProvider")
  }
  return context
}

"use client"

import { createContext, useContext } from "react"

interface User {
  id: string
  name: string
  email: string
}

interface UserContextType {
  user: User | null
  isDOSupervisor: boolean
  logout: () => Promise<void>
}

const UserContext = createContext<UserContextType>({
  user: null,
  isDOSupervisor: false,
  logout: async () => {},
})

export const useUser = () => useContext(UserContext)

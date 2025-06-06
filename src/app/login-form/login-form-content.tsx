// "use client"

// import { useState,useEffect } from "react"
// import { useRouter, useSearchParams } from "next/navigation"
// import { z } from "zod"
// import { zodResolver } from "@hookform/resolvers/zod"
// import { useForm } from "react-hook-form"
// import { useUser } from "@/lib/user-context"
// import { toast } from "sonner"

// import { Button } from "@/components/ui/button"
// import { Input } from "@/components/ui/input"
// import { supabase } from "@/lib/supabaseClient"
// import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
// import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

// // const shifts = [
// //   { id: "shift-a", label: "Shift A (7AM to 3PM)" },
// //   { id: "shift-g", label: "Shift G (9PM to 5PM)" },
// //   { id: "shift-b1", label: "Shift B1 (2PM to 10 PM)" },
// //   { id: "shift-b2", label: "Shift B2 (3PM to 11PM)" },
// //   { id: "shift-c", label: "Shift C (11PM to 7AM)" },
// //   { id: "none", label: "None" },
// // ]


// interface ShiftOption {
//   id: string
//   label: string
// }

// interface SupabaseShift {
//   id: number
//   name: string | null
//   start_time: string | null 
//   end_time: string | null
// }



// const formSchema = z.object({
//   employeeId: z.string().min(1, "Employee ID is required"),
//   password: z.string().min(1, "Password is required"),
//   shift: z.string().min(1, "Please select a shift"),
// })

// type UserRole = "loading_supervisor" | "do_supervisor" | "admin" | "viewer" | "warehouse_incharge" | "loader"

// function normalizeRole(dbRole: string): UserRole {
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

// // Helper function to set secure cookies
// function setCookie(name: string, value: string, days = 7) {
//   const expires = new Date()
//   expires.setTime(expires.getTime() + days * 24 * 60 * 60 * 1000)

//   const cookieValue = `${name}=${encodeURIComponent(value)}; expires=${expires.toUTCString()}; path=/; SameSite=Lax; Secure=${window.location.protocol === "https:"}`
//   document.cookie = cookieValue
// }

// // Helper function to clear cookies
// function clearAuthCookies() {
//   const cookiesToClear = ["auth-session", "auth-user", "auth-token"]
//   cookiesToClear.forEach((name) => {
//     document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`
//   })
// }

// // Helper function to get error message from unknown error
// function getErrorMessage(error: unknown): string {
//   if (error instanceof Error) {
//     return error.message
//   }
//   if (typeof error === "string") {
//     return error
//   }
//   return "An unknown error occurred"
// }

// export default function LoginFormContent() {
//   const [isLoading, setIsLoading] = useState(false)
//   const router = useRouter()
//   const searchParams = useSearchParams()
//   const { setUser } = useUser()

//   const form = useForm<z.infer<typeof formSchema>>({
//     resolver: zodResolver(formSchema),
//     defaultValues: {
//       employeeId: "",
//       password: "",
//       shift: "",
//     },
//   })

//   const [shifts, setShifts] = useState<ShiftOption[]>([])

//   useEffect(() => {
//     const fetchShifts = async () => {
//       const { data, error } = await supabase
//         .from('shifts')
//         .select('id, name, start_time, end_time')

//       if (error) {
//         console.error('Error fetching shifts:', error)
//         return
//       }

//       const formatTime = (time: string | null) => {
//         if (!time) return ''
//         const [hour, minute] = time.split(':')
//         const h = parseInt(hour)
//         const suffix = h >= 12 ? 'PM' : 'AM'
//         const hour12 = h % 12 === 0 ? 12 : h % 12
//         return `${hour12}${minute !== '00' ? ':' + minute : ''}${suffix}`
//       }

//       const formattedShifts: ShiftOption[] = data.map((shift: SupabaseShift) => {
//         if (!shift.name || !shift.start_time || !shift.end_time) {
//           return {
//             id: shift.name?.toLowerCase().replace(/\s+/g, '-') || 'none',
//             label: 'None',
//           }
//         }

//         const label = `${shift.name} (${formatTime(shift.start_time)} to ${formatTime(shift.end_time)})`
//         return {
//           id: shift.name.toLowerCase().replace(/\s+/g, '-'), // e.g. "Shift A" -> "shift-a"
//           label,
//         }
//       })

//       setShifts(formattedShifts)
//     }

//     fetchShifts()
//   }, [])


//   async function onSubmit(values: z.infer<typeof formSchema>) {
//     setIsLoading(true)

//     try {
//       clearAuthCookies()

//       const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
//         email: values.employeeId,
//         password: values.password,
//       })

//       if (authError) {
//         throw new Error(authError.message)
//       }

//       if (!authData.user || !authData.session) {
//         throw new Error("No user data or session returned")
//       }

//       // Fetch user profile
//       const { data: userProfile, error: profileError } = await supabase
//         .from("users")
//         .select("*")
//         .eq("auth_id", authData.user.id)
//         .single()

//       if (profileError) {
//         throw new Error("Failed to fetch user profile. Please contact administrator.")
//       }

//       if (!userProfile) {
//         throw new Error("User profile not found. Please contact administrator.")
//       }

//       // Create user data object
//       const userData = {
//         id: authData.user.id,
//         name: userProfile.name || authData.user.email?.split("@")[0] || "User",
//         role: normalizeRole(userProfile.role),
//         employeeId: userProfile.emp_id || authData.user.email || "",
//         shift: values.shift,
//         email: authData.user.email,
//         phone: userProfile.phone_number,
//         teamPriority: userProfile.team_priority,
//       }

//       const sessionData = {
//         user: userData,
//         session: {
//           access_token: authData.session.access_token,
//           refresh_token: authData.session.refresh_token,
//           expires_at: authData.session.expires_at,
//           user_id: authData.user.id,
//         },
//         timestamp: Date.now(),
//       }

//       // Set cookies with session data
//       setCookie("auth-session", JSON.stringify(sessionData.session), 7)
//       setCookie("auth-user", JSON.stringify(userData), 7)
//       setCookie("auth-token", authData.session.access_token, 7)

//       setUser(userData)

//       toast.success("Login Successful!", {
//         description: `Welcome back, ${userData.name}`,
//       })

//       // Get redirect URL
//       const redirectTo = searchParams.get("redirectTo") || "/dashboard"

//       // Small delay to ensure cookies are set
//       await new Promise((resolve) => setTimeout(resolve, 500))

//       // Use router.push for navigation
//       router.push(redirectTo)
//     } catch (error: unknown) {
//       // Clear cookies on error
//       clearAuthCookies()

//       const errorMessage = getErrorMessage(error)
//       let displayMessage = "Please check your credentials and try again."

//       if (errorMessage.includes("Invalid login credentials")) {
//         displayMessage = "Invalid employee ID or password."
//       } else if (errorMessage.includes("Email not confirmed")) {
//         displayMessage = "Please confirm your email address."
//       } else if (errorMessage.includes("Too many requests")) {
//         displayMessage = "Too many login attempts. Please try again later."
//       } else if (errorMessage.includes("Failed to fetch user profile")) {
//         displayMessage = "Account setup incomplete. Please contact administrator."
//       } else if (errorMessage.includes("User profile not found")) {
//         displayMessage = "User profile not found. Please contact administrator."
//       }

//       toast.error("Login Failed", {
//         description: displayMessage,
//       })
//     } finally {
//       setIsLoading(false)
//     }
//   }

//   return (
//     <Form {...form}>
//       <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
//         <FormField
//           control={form.control}
//           name="employeeId"
//           render={({ field }) => (
//             <FormItem>
//               <FormLabel>Name/ Employee ID</FormLabel>
//               <FormControl>
//                 <Input
//                   placeholder="Try 'DOS001' for DO Supervisor or 'LS001' for Loading Supervisor"
//                   {...field}
//                   disabled={isLoading}
//                 />
//               </FormControl>
//               <FormMessage />
//             </FormItem>
//           )}
//         />

//         <FormField
//           control={form.control}
//           name="password"
//           render={({ field }) => (
//             <FormItem>
//               <FormLabel>Password</FormLabel>
//               <FormControl>
//                 <Input type="password" placeholder="Enter your password" {...field} disabled={isLoading} />
//               </FormControl>
//               <FormMessage />
//             </FormItem>
//           )}
//         />

//         <FormField
//           control={form.control}
//           name="shift"
//           render={({ field }) => (
//             <FormItem>
//               <FormLabel>Select Shift</FormLabel>
//               <Select onValueChange={field.onChange} defaultValue={field.value} disabled={isLoading}>
//                 <FormControl>
//                   <SelectTrigger className="w-full">
//                     <SelectValue placeholder="Select Shift" />
//                   </SelectTrigger>
//                 </FormControl>
//                 <SelectContent className="w-full min-w-[var(--radix-select-trigger-width)]">
//                   {shifts.map((shift) => (
//                     <SelectItem key={shift.id} value={shift.id}>
//                       {shift.label}
//                     </SelectItem>
//                   ))}
//                 </SelectContent>
//               </Select>
//               <FormMessage />
//             </FormItem>
//           )}
//         />

//         <Button type="submit" className="w-full bg-gray-700 hover:bg-gray-800" disabled={isLoading}>
//           {isLoading ? "Logging in..." : "Login"}
//         </Button>
//       </form>
//     </Form>
//   )
// }



"use client"

import { useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { z } from "zod"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { useUser } from "@/lib/user-context"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { supabase } from "@/lib/supabaseClient"
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

interface ShiftOption {
  id: string
  label: string
}

interface SupabaseShift {
  id: number
  name: string | null
  start_time: string | null
  end_time: string | null
}

const formSchema = z.object({
  employeeId: z.string().min(1, "Employee ID is required"),
  password: z.string().min(1, "Password is required"),
  shift: z.string().min(1, "Please select a shift"),
})

type UserRole = "loading_supervisor" | "do_supervisor" | "admin" | "viewer" | "warehouse_incharge" | "loader"

function normalizeRole(dbRole: string): UserRole {
  if (!dbRole) return "viewer"

  switch (dbRole) {
    case "ReadOnly":
      return "viewer"
    case "Loading SV":
      return "loading_supervisor"
    case "DO Supervisor":
      return "do_supervisor"
    case "Warehouse Incharge":
      return "warehouse_incharge"
    case "Loader":
      return "loader"
    default:
      console.warn(`Unknown role: ${dbRole}, defaulting to viewer`)
      return "viewer"
  }
}

// Helper function to set secure cookies
function setCookie(name: string, value: string, days = 7) {
  const expires = new Date()
  expires.setTime(expires.getTime() + days * 24 * 60 * 60 * 1000)

  const cookieValue = `${name}=${encodeURIComponent(value)}; expires=${expires.toUTCString()}; path=/; SameSite=Lax; Secure=${window.location.protocol === "https:"}`
  document.cookie = cookieValue
}

// Helper function to clear cookies
function clearAuthCookies() {
  const cookiesToClear = ["auth-session", "auth-user", "auth-token"]
  cookiesToClear.forEach((name) => {
    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`
  })
}

// Helper function to get error message from unknown error
function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  if (typeof error === "string") {
    return error
  }
  return "An unknown error occurred"
}

// Helper function to insert attendance log
async function insertAttendanceLog(userId: number, shiftKey: string, shiftIdMap: Record<string, number>) {
  try {
    const shiftId = shiftIdMap[shiftKey]
    if (!shiftId) {
      console.warn("No shift ID found for shift key:", shiftKey)
      return
    }

    const { error } = await supabase.from("attendance_logs").insert([
      {
        user_id: userId,
        shift_id: shiftId,
        login_time: new Date().toISOString(),
      },
    ])

    if (error) {
      console.error("Error inserting attendance log:", error)
      // Don't throw error here as login should still succeed
    } else {
      console.log("Attendance log inserted successfully")
    }
  } catch (error) {
    console.error("Failed to insert attendance log:", error)
    // Don't throw error here as login should still succeed
  }
}

export default function LoginFormContent() {
  const [isLoading, setIsLoading] = useState(false)
  const router = useRouter()
  const searchParams = useSearchParams()
  const { setUser } = useUser()

const [shifts, setShifts] = useState<ShiftOption[]>([])

  useEffect(() => {
    const fetchShifts = async () => {
      const { data, error } = await supabase
        .from('shifts')
        .select('id, name, start_time, end_time')

      if (error) {
        console.error('Error fetching shifts:', error)
        return
      }

      const formatTime = (time: string | null) => {
        if (!time) return ''
        const [hour, minute] = time.split(':')
        const h = parseInt(hour)
        const suffix = h >= 12 ? 'PM' : 'AM'
        const hour12 = h % 12 === 0 ? 12 : h % 12
        return `${hour12}${minute !== '00' ? ':' + minute : ''}${suffix}`
      }

      const formattedShifts: ShiftOption[] = data.map((shift: SupabaseShift) => {
        if (!shift.name || !shift.start_time || !shift.end_time) {
          return {
            id: shift.name?.toLowerCase().replace(/\s+/g, '-') || 'none',
            label: 'None',
          }
        }

        const label = `${shift.name} (${formatTime(shift.start_time)} to ${formatTime(shift.end_time)})`
        return {
          id: shift.name.toLowerCase().replace(/\s+/g, '-'), // e.g. "Shift A" -> "shift-a"
          label,
        }
      })

      setShifts(formattedShifts)
    }

    fetchShifts()
  }, [])



  const [shiftIdMap, setShiftIdMap] = useState<Record<string, number>>({})

  useEffect(() => {
    const fetchShifts = async () => {
      const { data, error } = await supabase.from("shifts").select("id, name, start_time, end_time")

      if (error) {
        console.error("Error fetching shifts:", error)
        return
      }

      const formatTime = (time: string | null) => {
        if (!time) return ""
        const [hour, minute] = time.split(":")
        const h = Number.parseInt(hour)
        const suffix = h >= 12 ? "PM" : "AM"
        const hour12 = h % 12 === 0 ? 12 : h % 12
        return `${hour12}${minute !== "00" ? ":" + minute : ""}${suffix}`
      }

      const formattedShifts: ShiftOption[] = []
      const idMapping: Record<string, number> = {}

      data.forEach((shift: SupabaseShift) => {
        if (!shift.name || !shift.start_time || !shift.end_time) {
          const shiftKey = "none"
          formattedShifts.push({
            id: shiftKey,
            label: "None",
          })
          idMapping[shiftKey] = shift.id
        } else {
          const shiftKey = shift.name.toLowerCase().replace(/\s+/g, "-")
          const label = `${shift.name} (${formatTime(shift.start_time)} to ${formatTime(shift.end_time)})`
          formattedShifts.push({
            id: shiftKey,
            label,
          })
          idMapping[shiftKey] = shift.id
        }
      })

      setShifts(formattedShifts)
      setShiftIdMap(idMapping)
    }

    fetchShifts()
  }, [])

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      employeeId: "",
      password: "",
      shift: "",
    },
  })

  async function onSubmit(values: z.infer<typeof formSchema>) {
    setIsLoading(true)

    try {
      clearAuthCookies()

      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: values.employeeId,
        password: values.password,
      })

      if (authError) {
        throw new Error(authError.message)
      }

      if (!authData.user || !authData.session) {
        throw new Error("No user data or session returned")
      }

      // Fetch user profile
      const { data: userProfile, error: profileError } = await supabase
        .from("users")
        .select("*")
        .eq("auth_id", authData.user.id)
        .single()

      if (profileError) {
        throw new Error("Failed to fetch user profile. Please contact administrator.")
      }

      if (!userProfile) {
        throw new Error("User profile not found. Please contact administrator.")
      }

      // Create user data object
      const userData = {
        id: authData.user.id,
        name: userProfile.name || authData.user.email?.split("@")[0] || "User",
        role: normalizeRole(userProfile.role),
        employeeId: userProfile.emp_id || authData.user.email || "",
        shift: values.shift,
        email: authData.user.email,
        phone: userProfile.phone_number,
        teamPriority: userProfile.team_priority,
      }

      const sessionData = {
        user: userData,
        session: {
          access_token: authData.session.access_token,
          refresh_token: authData.session.refresh_token,
          expires_at: authData.session.expires_at,
          user_id: authData.user.id,
        },
        timestamp: Date.now(),
      }

      // Set cookies with session data
      setCookie("auth-session", JSON.stringify(sessionData.session), 7)
      setCookie("auth-user", JSON.stringify(userData), 7)
      setCookie("auth-token", authData.session.access_token, 7)

      setUser(userData)

      // Insert attendance log
      await insertAttendanceLog(userProfile.id, values.shift, shiftIdMap)

      toast.success("Login Successful!", {
        description: `Welcome back, ${userData.name}`,
      })

      // Get redirect URL
      const redirectTo = searchParams.get("redirectTo") || "/dashboard"

      // Small delay to ensure cookies are set
      await new Promise((resolve) => setTimeout(resolve, 500))

      // Use router.push for navigation
      router.push(redirectTo)
    } catch (error: unknown) {
      // Clear cookies on error
      clearAuthCookies()

      const errorMessage = getErrorMessage(error)
      let displayMessage = "Please check your credentials and try again."

      if (errorMessage.includes("Invalid login credentials")) {
        displayMessage = "Invalid employee ID or password."
      } else if (errorMessage.includes("Email not confirmed")) {
        displayMessage = "Please confirm your email address."
      } else if (errorMessage.includes("Too many requests")) {
        displayMessage = "Too many login attempts. Please try again later."
      } else if (errorMessage.includes("Failed to fetch user profile")) {
        displayMessage = "Account setup incomplete. Please contact administrator."
      } else if (errorMessage.includes("User profile not found")) {
        displayMessage = "User profile not found. Please contact administrator."
      }

      toast.error("Login Failed", {
        description: displayMessage,
      })
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <FormField
          control={form.control}
          name="employeeId"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Name/ Employee ID</FormLabel>
              <FormControl>
                <Input
                  placeholder="Try 'DOS001' for DO Supervisor or 'LS001' for Loading Supervisor"
                  {...field}
                  disabled={isLoading}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="password"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Password</FormLabel>
              <FormControl>
                <Input type="password" placeholder="Enter your password" {...field} disabled={isLoading} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="shift"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Select Shift</FormLabel>
              <Select onValueChange={field.onChange} defaultValue={field.value} disabled={isLoading}>
                <FormControl>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select Shift" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent className="w-full min-w-[var(--radix-select-trigger-width)]">
                  {shifts.map((shift) => (
                    <SelectItem key={shift.id} value={shift.id}>
                      {shift.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />

        <Button type="submit" className="w-full bg-gray-700 hover:bg-gray-800" disabled={isLoading}>
          {isLoading ? "Logging in..." : "Login"}
        </Button>
      </form>
    </Form>
  )
}

"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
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

const shifts = [
  { id: "shift-a", label: "Shift A (7AM to 3PM)" },
  { id: "shift-g", label: "Shift G (9PM to 5PM)" },
  { id: "shift-b1", label: "Shift B1 (2PM to 10 PM)" },
  { id: "shift-b2", label: "Shift B2 (3PM to 11PM)" },
  { id: "shift-c", label: "Shift C (11PM to 7AM)" },
  { id: "none", label: "None" },
]

const formSchema = z.object({
  employeeId: z.string().min(1, "Employee ID is required"),
  password: z.string().min(1, "Password is required"),
  shift: z.string().min(1, "Please select a shift"),
})

export default function LoginForm() {
  const [isLoading, setIsLoading] = useState(false)
  const router = useRouter()
  const { setUser } = useUser()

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
    const { data, error } = await supabase.auth.signInWithPassword({
      email: values.employeeId,
      password: values.password,
    })

    if (error) throw error

    const { user } = data

    const { data: userProfile, error: userProfileError } = await supabase
      .from("users")
      .select("*")
      .eq("auth_id", user.id)
      .single()

    if (userProfileError) throw userProfileError

    const userData = {
      id: user.id,
      name: userProfile.name,
      role: normalizeRole(userProfile.role),
      employeeId: userProfile.emp_id,
      shift: values.shift,
      phone: userProfile.phone_number,
      teamPriority: userProfile.team_priority,
    }

    setUser(userData)
    console.log("the final user data be",userData)

    toast.success("Login Successful!", {
      description: `Welcome back, ${userData.name}`,
    })

    router.push("/dashboard")
  } catch (error: any) {
    console.error("Login failed:", error)
    toast.error("Login Failed", {
      description: error?.message || "Please check your credentials and try again.",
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
                <Input placeholder="Try 'DOS001' for DO Supervisor or 'LS001' for Loading Supervisor" {...field} />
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
                <Input type="password" placeholder="" {...field} />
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
              <Select onValueChange={field.onChange} defaultValue={field.value}>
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

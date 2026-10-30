"use client"

import { useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { z } from "zod"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { useUser } from "@/lib/user-context"
import { toast } from "sonner"
import { Eye, EyeOff, KeyRound, ArrowLeft, Copy, Check, ShieldAlert } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { supabase } from "@/lib/supabaseClient"
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form"

// ─── Schemas ──────────────────────────────────────────────────────────────────

const loginSchema = z.object({
  username: z.string().min(1, "Username is required"),
  password: z.string().min(1, "Password is required"),
})

const forgotSchema = z.object({
  username: z.string().min(1, "Username is required"),
})

// ─── Types ────────────────────────────────────────────────────────────────────

type UserRole = "loading_supervisor" | "do_supervisor" | "admin" | "viewer" | "warehouse_incharge" | "loader"
type View = "login" | "forgot" | "forgot-confirmed"

// ─── Helpers ──────────────────────────────────────────────────────────────────

function normalizeRole(dbRole: string): UserRole {
  if (!dbRole) return "viewer"
  switch (dbRole) {
    case "ReadOnly": return "viewer"
    case "Loading SV": return "loading_supervisor"
    case "DO Supervisor": return "do_supervisor"
    case "Warehouse Incharge": return "warehouse_incharge"
    case "Loader": return "loader"
    case "admin": return "admin"
    default:
      console.warn(`Unknown role: ${dbRole}, defaulting to viewer`)
      return "viewer"
  }
}

function setCookie(name: string, value: string, days = 7) {
  const expires = new Date()
  expires.setTime(expires.getTime() + days * 24 * 60 * 60 * 1000)
  document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires.toUTCString()}; path=/; SameSite=Lax; Secure=${window.location.protocol === "https:"}`
}

function clearAuthCookies() {
  const cookiesToClear = ["auth-session", "auth-user", "auth-token"]
  cookiesToClear.forEach((name) => {
    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`
  })
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === "string") return error
  return "An unknown error occurred"
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function LoginFormContent() {
  const [isLoading, setIsLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [view, setView] = useState<View>("login")
  const [resetUsername, setResetUsername] = useState("")
  const [copied, setCopied] = useState(false)

  const router = useRouter()
  const searchParams = useSearchParams()
  const { setUser } = useUser()

  // ── Login form ──────────────────────────────────────────────────────────────

  const loginForm = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: "", password: "" },
  })

  const forgotForm = useForm<z.infer<typeof forgotSchema>>({
    resolver: zodResolver(forgotSchema),
    defaultValues: { username: "" },
  })

  const getTodayDateParam = () => {
    const today = new Date()
    const yyyy = today.getFullYear()
    const mm = String(today.getMonth() + 1).padStart(2, "0")
    const dd = String(today.getDate()).padStart(2, "0")
    return `${yyyy}-${mm}-${dd}`
  }

  // ── Submit login ────────────────────────────────────────────────────────────

  async function onLogin(values: z.infer<typeof loginSchema>) {
    setIsLoading(true)
    try {
      clearAuthCookies()

      // Support BOTH email and username:
      //   - "admin@gmail.com"  → used as-is
      //   - "marutimirgal"     → marutimirgal@warehouseincharge.app
      const isEmail = values.username.includes("@")
      const loginEmail = isEmail
        ? values.username.trim()
        : `${values.username.toLowerCase().trim()}@warehouseincharge.app`

      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password: values.password,
      })

      if (authError) throw new Error(authError.message)
      if (!authData.user || !authData.session) throw new Error("No user data or session returned")

      // Fetch user profile
      const { data: userProfile, error: profileError } = await supabase
        .from("users")
        .select("*")
        .eq("auth_id", authData.user.id)
        .single()

      if (profileError) throw new Error("Failed to fetch user profile. Please contact administrator.")
      if (!userProfile) throw new Error("User profile not found. Please contact administrator.")

      const userData = {
        id: authData.user.id,
        name: userProfile.name || authData.user.email?.split("@")[0] || "User",
        role: normalizeRole(userProfile.role),
        employeeId: userProfile.emp_id || authData.user.email || "",
        shift: "",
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

      setCookie("auth-session", JSON.stringify(sessionData.session), 7)
      setCookie("auth-user", JSON.stringify(userData), 7)
      setCookie("auth-token", authData.session.access_token, 7)
      setUser(userData)

      try {
        await supabase.from("users").update({ is_active: true }).eq("id", userProfile.id)
      } catch (e) {
        console.error("Failed to update is_active:", e)
      }

      toast.success("Login Successful!", { description: `Welcome back, ${userData.name}` })

      const redirectTo = searchParams.get("redirectTo") || `/dashboard?date=${getTodayDateParam()}`
      await new Promise((resolve) => setTimeout(resolve, 500))
      router.push(redirectTo)
    } catch (error: unknown) {
      clearAuthCookies()
      const errorMessage = getErrorMessage(error)
      let displayMessage = "Please check your credentials and try again."

      if (errorMessage.includes("Invalid login credentials")) displayMessage = "Invalid username or password."
      else if (errorMessage.includes("Email not confirmed")) displayMessage = "Account not confirmed. Please contact administrator."
      else if (errorMessage.includes("Too many requests")) displayMessage = "Too many login attempts. Please try again later."
      else if (errorMessage.includes("Failed to fetch user")) displayMessage = "Account setup incomplete. Please contact administrator."
      else if (errorMessage.includes("User profile not found")) displayMessage = "User profile not found. Please contact administrator."

      toast.error("Login Failed", { description: displayMessage })
    } finally {
      setIsLoading(false)
    }
  }

  // ── Forgot password submit ─────────────────────────────────────────────────

  function onForgot(values: z.infer<typeof forgotSchema>) {
    const clean = values.username.trim()
    setResetUsername(clean)
    setView("forgot-confirmed")
  }

  // ── Copy to clipboard ──────────────────────────────────────────────────────

  function copyUsername() {
    navigator.clipboard.writeText(resetUsername)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  // ─── RENDER: Login view ────────────────────────────────────────────────────

  if (view === "login") {
    return (
      <div className="space-y-6">
        <Form {...loginForm}>
          <form onSubmit={loginForm.handleSubmit(onLogin)} className="space-y-5">
            {/* Username */}
            <FormField
              control={loginForm.control}
              name="username"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Username / Email</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g. marutimirgal"
                      autoCapitalize="none"
                      autoComplete="username"
                      {...field}
                      disabled={isLoading}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Password */}
            <FormField
              control={loginForm.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <div className="flex items-center justify-between">
                    <FormLabel>Password</FormLabel>
                    <button
                      type="button"
                      onClick={() => { forgotForm.reset(); setView("forgot") }}
                      className="text-xs text-gray-500 hover:text-gray-800 underline underline-offset-2 transition-colors"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <FormControl>
                    <div className="relative">
                      <Input
                        type={showPassword ? "text" : "password"}
                        placeholder="Enter your password"
                        autoComplete="current-password"
                        {...field}
                        disabled={isLoading}
                        className="pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((p) => !p)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                        tabIndex={-1}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button
              type="submit"
              className="w-full bg-gray-700 hover:bg-gray-800"
              disabled={isLoading}
            >
              {isLoading ? "Logging in…" : "Login"}
            </Button>
          </form>
        </Form>
      </div>
    )
  }

  // ─── RENDER: Forgot password — enter username ─────────────────────────────

  if (view === "forgot") {
    return (
      <div className="space-y-5">
        <button
          onClick={() => setView("login")}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to login
        </button>

        <div className="flex items-center gap-2">
          <div className="h-9 w-9 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
            <KeyRound className="h-4 w-4 text-amber-600" />
          </div>
          <div>
            <p className="font-semibold text-gray-800 text-sm">Forgot your password?</p>
            <p className="text-xs text-gray-500">Enter your username and we&apos;ll help you reset it.</p>
          </div>
        </div>

        <Form {...forgotForm}>
          <form onSubmit={forgotForm.handleSubmit(onForgot)} className="space-y-4">
            <FormField
              control={forgotForm.control}
              name="username"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Your Username</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g. marutimirgal"
                      autoCapitalize="none"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button type="submit" className="w-full bg-gray-700 hover:bg-gray-800">
              Continue
            </Button>
          </form>
        </Form>
      </div>
    )
  }

  // ─── RENDER: Forgot password — show instruction card ─────────────────────

  if (view === "forgot-confirmed") {
    return (
      <div className="space-y-5">
        <button
          onClick={() => setView("login")}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to login
        </button>

        {/* Instruction card */}
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-amber-600 flex-shrink-0" />
            <p className="font-semibold text-amber-800 text-sm">Show this to your administrator</p>
          </div>

          <p className="text-xs text-amber-700 leading-relaxed">
            Since passwords are managed by your admin, please show or send this screen to your
            administrator. They will reset your password from the Admin Panel.
          </p>

          {/* Username badge */}
          <div className="rounded-lg border border-amber-300 bg-white px-4 py-3 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs text-gray-500 mb-0.5">Username requesting reset</p>
              <p className="font-mono font-bold text-gray-900 text-base tracking-wide">{resetUsername}</p>
            </div>
            <button
              onClick={copyUsername}
              className="flex items-center gap-1.5 text-xs font-medium text-amber-700 hover:text-amber-900 bg-amber-100 hover:bg-amber-200 px-3 py-1.5 rounded-md transition-colors"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied!" : "Copy"}
            </button>
          </div>

          {/* <p className="text-xs text-amber-600">
            📋 <strong>Admin steps:</strong> Go to Admin Panel → Users →
            find <span className="font-mono font-semibold">{resetUsername}</span> → click 🔑 Reset Password.
          </p> */}
        </div>

        <Button
          variant="outline"
          className="w-full border-gray-300"
          onClick={() => setView("login")}
        >
          Back to Login
        </Button>
      </div>
    )
  }

  return null
}

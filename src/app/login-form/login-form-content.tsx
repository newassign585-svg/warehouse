"use client"

import { useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { z } from "zod"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { useUser } from "@/lib/user-context"
import { toast } from "sonner"
import Image from "next/image"
import {
  Eye, EyeOff, KeyRound, ArrowLeft, Copy, Check,
  ShieldAlert, ChevronRight, Clock, Mail, Lock,
} from "lucide-react"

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

type UserRole =
  | "loading_supervisor"
  | "do_supervisor"
  | "admin"
  | "viewer"
  | "warehouse_incharge"
  | "loader"
  | "ReadOnly"

type View = "login" | "shift-select" | "forgot" | "forgot-confirmed"

interface Shift { id: number; name: string; start_time: string; end_time: string }
interface PendingAuth {
  userData: Record<string, unknown>
  sessionData: Record<string, unknown>
  accessToken: string
  dbUserId: string
  role: UserRole
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function normalizeRole(dbRole: string): UserRole {
  if (!dbRole) return "viewer"
  switch (dbRole) {
    case "ReadOnly":           return "ReadOnly"
    case "Loading SV":         return "loading_supervisor"
    case "DO Supervisor":      return "do_supervisor"
    case "Warehouse Incharge": return "warehouse_incharge"
    case "Loader":             return "loader"
    case "admin":              return "admin"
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

function fmt12(time: string) {
  if (!time) return ""
  const [h, m] = time.split(":").map(Number)
  const ampm = h >= 12 ? "PM" : "AM"
  const h12  = h % 12 || 12
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`
}

// ─── Shared card wrapper ──────────────────────────────────────────────────────

function LoginCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-white/90 backdrop-blur-xl rounded-3xl shadow-xl p-7 w-full border border-white/60">
      {children}
    </div>
  )
}

// ─── Gradient login button ────────────────────────────────────────────────────

function GradientButton({
  type = "button",
  disabled,
  onClick,
  children,
}: {
  type?: "button" | "submit"
  disabled?: boolean
  onClick?: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className="w-full h-12 rounded-xl font-semibold text-white text-base flex items-center justify-center gap-2
        bg-gradient-to-r from-[#1a2f5e] via-[#1a5f7a] to-[#17a085]
        hover:from-[#162648] hover:via-[#154d63] hover:to-[#128068]
        active:scale-[0.98] transition-all duration-200 shadow-md
        disabled:opacity-60 disabled:cursor-not-allowed"
    >
      {children}
    </button>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function LoginFormContent() {
  const [isLoading, setIsLoading]           = useState(false)
  const [showPassword, setShowPassword]     = useState(false)
  const [view, setView]                     = useState<View>("login")
  const [resetUsername, setResetUsername]   = useState("")
  const [copied, setCopied]                 = useState(false)

  const [shifts, setShifts]                 = useState<Shift[]>([])
  const [shiftsLoading, setShiftsLoading]   = useState(false)
  const [selectedShiftId, setSelectedShiftId] = useState<number | null>(null)
  const [pendingAuth, setPendingAuth]       = useState<PendingAuth | null>(null)
  const [isFinishing, setIsFinishing]       = useState(false)

  const router       = useRouter()
  const searchParams = useSearchParams()
  const { setUser }  = useUser()

  useEffect(() => {
    if (view !== "shift-select") return
    setShiftsLoading(true)
    supabase
      .from("shifts")
      .select("id, name, start_time, end_time")
      .order("start_time")
      .then(({ data, error }) => {
        if (!error && data) setShifts(data)
        setShiftsLoading(false)
      })
  }, [view])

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
    return [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, "0"),
      String(today.getDate()).padStart(2, "0"),
    ].join("-")
  }

  async function completeLogin(auth: PendingAuth, shiftId?: number) {
    const userData = { ...auth.userData, shift: shiftId ? String(shiftId) : "" }

    if (shiftId) {
      localStorage.setItem("current_shift_id", String(shiftId))
      localStorage.setItem("current_shift_set_at", new Date().toISOString())
    } else {
      localStorage.removeItem("current_shift_id")
    }

    setCookie("auth-session", JSON.stringify(auth.sessionData), 7)
    setCookie("auth-user",    JSON.stringify(userData), 7)
    setCookie("auth-token",   auth.accessToken, 7)
    setUser(userData as Parameters<typeof setUser>[0])

    try {
      await supabase.from("users").update({ is_active: true }).eq("id", auth.dbUserId)
    } catch (e) {
      console.error("Failed to update is_active:", e)
    }

    if (shiftId && auth.userData.authId) {
      try {
        await supabase.from("supervisor_sessions").upsert(
          { user_id: auth.userData.authId, shift_id: shiftId, login_date: getTodayDateParam() },
          { onConflict: "user_id,shift_id,login_date" }
        )
      } catch (e) {
        console.error("Failed to record supervisor session:", e)
      }
    }

    const dest =
      auth.role === "ReadOnly"
        ? "/spectator"
        : searchParams.get("redirectTo") || `/dashboard?date=${getTodayDateParam()}`

    toast.success("Login Successful!", {
      description: `Welcome back, ${auth.userData.name as string}${
        shiftId && shifts.length
          ? ` · ${shifts.find((s) => s.id === shiftId)?.name ?? ""}`
          : ""
      }`,
    })

    await new Promise((resolve) => setTimeout(resolve, 400))
    router.push(dest)
  }

  async function onLogin(values: z.infer<typeof loginSchema>) {
    setIsLoading(true)
    try {
      clearAuthCookies()
      const isEmail    = values.username.includes("@")
      const loginEmail = isEmail
        ? values.username.trim()
        : `${values.username.toLowerCase().trim()}@warehouseincharge.app`

      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password: values.password,
      })

      if (authError) throw new Error(authError.message)
      if (!authData.user || !authData.session) throw new Error("No user data or session returned")

      const { data: userProfile, error: profileError } = await supabase
        .from("users")
        .select("*")
        .eq("auth_id", authData.user.id)
        .single()

      if (profileError) throw new Error("Failed to fetch user profile.")
      if (!userProfile)  throw new Error("User profile not found.")

      const role = normalizeRole(userProfile.role)
      const userData = {
        id:           authData.user.id,
        authId:       authData.user.id,
        name:         userProfile.name || authData.user.email?.split("@")[0] || "User",
        role,
        employeeId:   userProfile.emp_id || authData.user.email || "",
        shift:        "",
        email:        authData.user.email,
        phone:        userProfile.phone_number,
        teamPriority: userProfile.team_priority,
      }

      const sessionData = {
        access_token:  authData.session.access_token,
        refresh_token: authData.session.refresh_token,
        expires_at:    authData.session.expires_at,
        user_id:       authData.user.id,
      }

      const auth: PendingAuth = {
        userData,
        sessionData,
        accessToken: authData.session.access_token,
        dbUserId:    userProfile.id,
        role,
      }

      if (role === "loading_supervisor") {
        setPendingAuth(auth)
        setView("shift-select")
        return
      }

      await completeLogin(auth)
    } catch (error: unknown) {
      clearAuthCookies()
      const msg = getErrorMessage(error)
      let display = "Please check your credentials and try again."
      if (msg.includes("Invalid login credentials")) display = "Invalid username or password."
      else if (msg.includes("Email not confirmed"))   display = "Account not confirmed. Contact administrator."
      else if (msg.includes("Too many requests"))     display = "Too many login attempts. Try again later."
      toast.error("Login Failed", { description: display })
    } finally {
      setIsLoading(false)
    }
  }

  async function onShiftConfirm() {
    if (!pendingAuth || !selectedShiftId) {
      toast.error("Please select a shift to continue")
      return
    }
    setIsFinishing(true)
    try {
      await completeLogin(pendingAuth, selectedShiftId)
    } catch (e) {
      toast.error("Login error. Please try again.")
      console.error(e)
    } finally {
      setIsFinishing(false)
    }
  }

  function onForgot(values: z.infer<typeof forgotSchema>) {
    setResetUsername(values.username.trim())
    setView("forgot-confirmed")
  }

  function copyUsername() {
    navigator.clipboard.writeText(resetUsername)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  // ─── Card content by view ─────────────────────────────────────────────────

  const cardContent = (() => {
    if (view === "login") return (
      <>
        <div className="mb-6 text-center">
          <h2 className="text-xl font-bold text-gray-900">Welcome Back</h2>
          <p className="text-sm text-gray-500 mt-1">Sign in to access DockFlow</p>
        </div>

        <Form {...loginForm}>
          <form onSubmit={loginForm.handleSubmit(onLogin)} className="space-y-5">
            {/* Username */}
            <FormField
              control={loginForm.control}
              name="username"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="font-semibold text-gray-700 flex items-center gap-1.5">
                    <Mail className="h-4 w-4 text-teal-500" /> Username / Email
                  </FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g. userid"
                      autoCapitalize="none"
                      autoComplete="username"
                      className="h-12 rounded-xl border-gray-200 bg-gray-50 focus-visible:ring-teal-400"
                      disabled={isLoading}
                      {...field}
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
                    <FormLabel className="font-semibold text-gray-700 flex items-center gap-1.5">
                      <Lock className="h-4 w-4 text-teal-500" /> Password
                    </FormLabel>
                    <button
                      type="button"
                      onClick={() => { forgotForm.reset(); setView("forgot") }}
                      className="text-xs text-teal-600 hover:text-teal-800 font-medium underline underline-offset-2 transition-colors"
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
                        className="h-12 rounded-xl border-gray-200 bg-gray-50 focus-visible:ring-teal-400 pr-11"
                        disabled={isLoading}
                        {...field}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((p) => !p)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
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

            <GradientButton type="submit" disabled={isLoading}>
              {isLoading ? (
                <>
                  <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                  </svg>
                  Logging in…
                </>
              ) : (
                <>Login <ChevronRight className="h-5 w-5" /></>
              )}
            </GradientButton>
          </form>
        </Form>
      </>
    )

    if (view === "shift-select") return (
      <div className="space-y-5">
        <div className="flex items-center gap-2.5">
          <div className="h-10 w-10 rounded-full bg-teal-100 flex items-center justify-center flex-shrink-0">
            <Clock className="h-5 w-5 text-teal-600" />
          </div>
          <div>
            <p className="font-semibold text-gray-800 text-sm">Select Your Shift</p>
            <p className="text-xs text-gray-500">Choose the shift you&apos;re working right now</p>
          </div>
        </div>

        {shiftsLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => <div key={i} className="h-16 bg-gray-100 rounded-xl animate-pulse" />)}
          </div>
        ) : shifts.length === 0 ? (
          <div className="rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-700">
            No shifts configured. Please ask your administrator to set up shifts.
          </div>
        ) : (
          <div className="space-y-2">
            {shifts.map((shift) => {
              const isSelected = selectedShiftId === shift.id
              return (
                <button
                  key={shift.id}
                  type="button"
                  onClick={() => setSelectedShiftId(shift.id)}
                  className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border-2 transition-all text-left ${
                    isSelected
                      ? "border-teal-500 bg-teal-50"
                      : "border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50"
                  }`}
                >
                  <div>
                    <p className={`font-semibold text-sm ${isSelected ? "text-teal-800" : "text-gray-800"}`}>{shift.name}</p>
                    <p className={`text-xs mt-0.5 ${isSelected ? "text-teal-600" : "text-gray-400"}`}>
                      {fmt12(shift.start_time)} – {fmt12(shift.end_time)}
                    </p>
                  </div>
                  <div className={`h-5 w-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
                    isSelected ? "border-teal-500 bg-teal-500" : "border-gray-300"
                  }`}>
                    {isSelected && <div className="h-2 w-2 rounded-full bg-white" />}
                  </div>
                </button>
              )
            })}
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            className="flex-1 h-12 rounded-xl border-gray-300"
            onClick={() => { setView("login"); setPendingAuth(null); setSelectedShiftId(null) }}
            disabled={isFinishing}
          >
            <ArrowLeft className="h-4 w-4 mr-1.5" /> Back
          </Button>
          <GradientButton
            disabled={!selectedShiftId || isFinishing || shifts.length === 0}
            onClick={onShiftConfirm}
          >
            {isFinishing ? "Logging in…" : <><span>Confirm</span><ChevronRight className="h-4 w-4" /></>}
          </GradientButton>
        </div>
      </div>
    )

    if (view === "forgot") return (
      <div className="space-y-5">
        <button
          onClick={() => setView("login")}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" /> Back to login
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
                      className="h-12 rounded-xl border-gray-200 bg-gray-50 focus-visible:ring-teal-400"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <GradientButton type="submit">Continue</GradientButton>
          </form>
        </Form>
      </div>
    )

    if (view === "forgot-confirmed") return (
      <div className="space-y-5">
        <button
          onClick={() => setView("login")}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" /> Back to login
        </button>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-amber-600 flex-shrink-0" />
            <p className="font-semibold text-amber-800 text-sm">Show this to your administrator</p>
          </div>
          <p className="text-xs text-amber-700 leading-relaxed">
            Since passwords are managed by your admin, please show or send this screen to your
            administrator. They will reset your password from the Admin Panel.
          </p>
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
        </div>
        <Button variant="outline" className="w-full h-12 rounded-xl border-gray-300" onClick={() => setView("login")}>
          Back to Login
        </Button>
      </div>
    )

    return null
  })()

  // ─── Full-screen layout ───────────────────────────────────────────────────

  return (
    <div className="relative min-h-screen w-full flex flex-col overflow-hidden">

      {/* Mobile background */}
      <div
        className="absolute inset-0 md:hidden bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/loginBKGMbl.jpeg')" }}
      />
      {/* Desktop background */}
      <div
        className="absolute inset-0 hidden md:block bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/loginBKGDeks.jpeg')" }}
      />
      {/* Overlay — lighter at top so logo blends naturally */}
      <div className="absolute inset-0 bg-black/10" />

      {/* Content */}
      <div className="relative z-10 flex flex-col min-h-screen">

        {/* ── MOBILE ── */}
        <div className="flex flex-col items-center md:hidden px-5 pt-12 pb-10 flex-1">
          {/* Brand — tight crop transparent PNG */}
          <div className="flex flex-col items-center mb-6">
            <Image
              src="/loginAppLogin.png"
              alt="DockFlow"
              width={220}
              height={37}
              className="object-contain"
              priority
            />
            <p className="text-sm font-medium tracking-wide mt-2 text-gray-800">Dispatch Management System</p>
          </div>

          {/* Card */}
          <div className="w-full max-w-sm">
            <LoginCard>{cardContent}</LoginCard>
          </div>
        </div>

        {/* ── DESKTOP ── */}
        <div className="hidden md:flex flex-col items-center justify-center min-h-screen px-6">
          {/* Brand — tight crop transparent PNG */}
          <div className="flex flex-col items-center mb-6">
            <Image
              src="/loginAppLogin.png"
              alt="DockFlow"
              width={280}
              height={47}
              className="object-contain"
              priority
            />
            <p className="text-sm font-medium tracking-wide mt-2 text-gray-800">Dispatch Management System</p>
          </div>

          {/* Card */}
          <div className="w-full max-w-md">
            <LoginCard>{cardContent}</LoginCard>
          </div>
        </div>

      </div>
    </div>
  )
}

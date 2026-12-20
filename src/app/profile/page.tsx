"use client"

import { useState } from "react"
import { ArrowLeft, Eye, EyeOff, KeyRound, User, Phone, Briefcase, BadgeCheck, Check, Loader2, ShieldCheck, LogOut, ChevronRight } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useUser } from "@/lib/user-context"
import DoSupervisorNav from "@/components/do-supervisor-nav"
import { toast } from "sonner"

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatRole(role: string): string {
  const map: Record<string, string> = {
    admin:               "Admin",
    loading_supervisor:  "Loading Supervisor",
    do_supervisor:       "DO Supervisor",
    warehouse_incharge:  "Warehouse Incharge",
    viewer:              "Spectator",
    loader:              "Loader",
  }
  return map[role] ?? role
}

function roleBadgeStyle(role: string): string {
  const map: Record<string, string> = {
    admin:               "bg-red-100 text-red-700 border-red-200",
    loading_supervisor:  "bg-emerald-100 text-emerald-700 border-emerald-200",
    do_supervisor:       "bg-blue-100 text-blue-700 border-blue-200",
    warehouse_incharge:  "bg-amber-100 text-amber-700 border-amber-200",
    viewer:              "bg-gray-100 text-gray-600 border-gray-200",
    loader:              "bg-purple-100 text-purple-700 border-purple-200",
  }
  return map[role] ?? "bg-gray-100 text-gray-600 border-gray-200"
}

function roleGradient(role: string): string {
  const map: Record<string, string> = {
    admin:               "from-red-900 to-gray-900",
    loading_supervisor:  "from-emerald-900 to-gray-900",
    do_supervisor:       "from-blue-900 to-gray-900",
    warehouse_incharge:  "from-amber-900 to-gray-900",
    viewer:              "from-gray-700 to-gray-900",
    loader:              "from-purple-900 to-gray-900",
  }
  return map[role] ?? "from-gray-700 to-gray-900"
}

// ─── Password input ───────────────────────────────────────────────────────────

function PwInput({
  id, label, value, onChange, show, onToggle, placeholder = "••••••••", autoComplete, disabled,
}: {
  id: string; label: string; value: string; onChange: (v: string) => void
  show: boolean; onToggle: () => void; placeholder?: string; autoComplete?: string; disabled?: boolean
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm font-medium text-gray-700">{label}</Label>
      <div className="relative">
        <Input
          id={id}
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          disabled={disabled}
          className="pr-10 bg-white border-gray-200 focus:ring-2 focus:ring-gray-900/10 focus:border-gray-400 h-11"
        />
        <button
          type="button"
          onClick={onToggle}
          tabIndex={-1}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
        >
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function ProfilePage() {
  const { user, logout, isDOSupervisor } = useUser()

  const [currentPw,  setCurrentPw]  = useState("")
  const [newPw,      setNewPw]      = useState("")
  const [confirmPw,  setConfirmPw]  = useState("")

  const [showCurrent, setShowCurrent] = useState(false)
  const [showNew,     setShowNew]     = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)

  const [loading,  setLoading]  = useState(false)
  const [error,    setError]    = useState<string | null>(null)
  const [success,  setSuccess]  = useState(false)

  // ── Password strength ─────────────────────────────────────────────────────
  const strength = (() => {
    if (!newPw) return 0
    let s = 0
    if (newPw.length >= 6)           s++
    if (newPw.length >= 10)          s++
    if (/[A-Z]/.test(newPw))         s++
    if (/[0-9]/.test(newPw))         s++
    if (/[^a-zA-Z0-9]/.test(newPw))  s++
    return s
  })()

  const strengthMeta = [
    { label: "",            color: "bg-gray-200",    text: "" },
    { label: "Weak",        color: "bg-red-400",     text: "text-red-500" },
    { label: "Fair",        color: "bg-orange-400",  text: "text-orange-500" },
    { label: "Good",        color: "bg-yellow-400",  text: "text-yellow-600" },
    { label: "Strong",      color: "bg-emerald-400", text: "text-emerald-600" },
    { label: "Very Strong", color: "bg-emerald-500", text: "text-emerald-600" },
  ][strength]

  // ── Submit ────────────────────────────────────────────────────────────────
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccess(false)

    if (!currentPw.trim())  { setError("Current password is required."); return }
    if (!newPw.trim())       { setError("New password is required."); return }
    if (newPw.length < 6)    { setError("New password must be at least 6 characters."); return }
    if (newPw !== confirmPw) { setError("New password and confirmation do not match."); return }
    if (newPw === currentPw) { setError("New password must be different from the current one."); return }

    setLoading(true)
    try {
      const res = await fetch("/api/user/change-password", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({
          username:        user?.employeeId || user?.email || "",
          currentPassword: currentPw,
          newPassword:     newPw,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? "Failed to change password")

      setSuccess(true)
      setCurrentPw(""); setNewPw(""); setConfirmPw("")
      toast.success("Password changed!", { description: "Your new password is active immediately." })
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const gradient = roleGradient(user?.role ?? "")

  return (
    <div className="min-h-screen bg-gray-50 overflow-x-hidden max-w-full pb-24 md:pb-8">
      {/* ── Layout: sidebar offset on desktop, full on mobile ── */}
      <div className="max-w-2xl mx-auto px-4 py-6 md:py-10 space-y-5">

        {/* Back */}
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-gray-900 transition-colors font-medium"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Dashboard
        </Link>

        {/* ── Hero card ─────────────────────────────────────────────────── */}
        <div className="rounded-2xl overflow-hidden border border-gray-200 shadow-sm bg-white">
          {/* Gradient banner */}
          <div className={`h-28 bg-gradient-to-br ${gradient} relative`}>
            <div className="absolute inset-0 opacity-10"
              style={{ backgroundImage: "radial-gradient(circle at 20% 50%, white 1px, transparent 1px), radial-gradient(circle at 80% 20%, white 1px, transparent 1px)", backgroundSize: "40px 40px" }}
            />
          </div>

          {/* Avatar row */}
          <div className="px-5 pb-5">
            <div className="flex items-end justify-between -mt-8 mb-4">
              <div className="h-16 w-16 rounded-2xl border-4 border-white bg-gray-900 flex items-center justify-center shadow-lg">
                <span className="text-2xl font-bold text-white">
                  {user?.name?.charAt(0)?.toUpperCase() ?? "?"}
                </span>
              </div>
              <button
                onClick={logout}
                className="flex items-center gap-1.5 text-xs font-medium text-gray-500 hover:text-red-600 border border-gray-200 hover:border-red-200 hover:bg-red-50 rounded-lg px-3 py-1.5 transition-all"
              >
                <LogOut className="h-3.5 w-3.5" />
                Logout
              </button>
            </div>

            <div className="space-y-1">
              <h1 className="text-xl font-bold text-gray-900">{user?.name ?? "Unknown"}</h1>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-sm text-gray-500">@{user?.employeeId ?? "—"}</span>
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${roleBadgeStyle(user?.role ?? "")}`}>
                  {formatRole(user?.role ?? "")}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* ── Info grid ─────────────────────────────────────────────────── */}
        <div className="rounded-2xl border border-gray-200 shadow-sm bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100">
            <p className="text-sm font-semibold text-gray-900">Account Details</p>
          </div>

          <div className="divide-y divide-gray-100">
            {[
              { icon: <User className="h-4 w-4" />,       label: "Full Name",   value: user?.name },
              { icon: <BadgeCheck className="h-4 w-4" />, label: "Username",    value: user?.employeeId },
              { icon: <Briefcase className="h-4 w-4" />,  label: "Role",        value: formatRole(user?.role ?? "") },
              { icon: <Phone className="h-4 w-4" />,      label: "Phone",       value: user?.phone },
            ].map(({ icon, label, value }) => (
              <div key={label} className="flex items-center gap-4 px-5 py-3.5">
                <div className="h-8 w-8 rounded-lg bg-gray-100 flex items-center justify-center text-gray-500 flex-shrink-0">
                  {icon}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-gray-400 font-medium">{label}</p>
                  <p className="text-sm text-gray-800 font-semibold truncate">{value || "—"}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ── Change password card ───────────────────────────────────────── */}
        <div className="rounded-2xl border border-gray-200 shadow-sm bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-3">
            <div className="h-8 w-8 rounded-lg bg-gray-100 flex items-center justify-center">
              <KeyRound className="h-4 w-4 text-gray-600" />
            </div>
            <div>
              <p className="text-sm font-semibold text-gray-900">Change Password</p>
              <p className="text-xs text-gray-400">Requires your current password</p>
            </div>
          </div>

          <div className="p-5">
            {success ? (
              /* ── Success state ── */
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-6 flex flex-col items-center gap-3 text-center">
                <div className="h-14 w-14 rounded-full bg-emerald-100 flex items-center justify-center">
                  <ShieldCheck className="h-7 w-7 text-emerald-600" />
                </div>
                <div>
                  <p className="font-bold text-emerald-800 text-base">Password updated!</p>
                  <p className="text-sm text-emerald-600 mt-1">Your new password is now active.</p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSuccess(false)}
                  className="border-emerald-300 text-emerald-700 hover:bg-emerald-100 mt-1"
                >
                  Change again
                </Button>
              </div>
            ) : (
              <form onSubmit={handleChangePassword} className="space-y-4">
                <PwInput
                  id="currentPw" label="Current Password"
                  value={currentPw} onChange={setCurrentPw}
                  show={showCurrent} onToggle={() => setShowCurrent(p => !p)}
                  placeholder="Enter current password"
                  autoComplete="current-password" disabled={loading}
                />

                <PwInput
                  id="newPw" label="New Password"
                  value={newPw} onChange={setNewPw}
                  show={showNew} onToggle={() => setShowNew(p => !p)}
                  placeholder="Min. 6 characters"
                  autoComplete="new-password" disabled={loading}
                />

                {/* Strength meter */}
                {newPw && (
                  <div className="space-y-1.5 -mt-1">
                    <div className="flex gap-1">
                      {[1,2,3,4,5].map((i) => (
                        <div
                          key={i}
                          className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
                            i <= strength ? strengthMeta.color : "bg-gray-200"
                          }`}
                        />
                      ))}
                    </div>
                    {strengthMeta.label && (
                      <p className={`text-xs font-semibold ${strengthMeta.text}`}>
                        {strengthMeta.label}
                      </p>
                    )}
                  </div>
                )}

                <PwInput
                  id="confirmPw" label="Confirm New Password"
                  value={confirmPw} onChange={setConfirmPw}
                  show={showConfirm} onToggle={() => setShowConfirm(p => !p)}
                  placeholder="Re-enter new password"
                  autoComplete="new-password" disabled={loading}
                />

                {/* Match indicator */}
                {confirmPw && (
                  <p className={`text-xs font-semibold flex items-center gap-1.5 -mt-1 ${
                    newPw === confirmPw ? "text-emerald-600" : "text-red-500"
                  }`}>
                    {newPw === confirmPw
                      ? <><Check className="h-3.5 w-3.5" />Passwords match</>
                      : "Passwords do not match"}
                  </p>
                )}

                {/* Error */}
                {error && (
                  <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 px-3 py-2.5 text-sm font-medium">
                    {error}
                  </div>
                )}

                {/* Actions */}
                <div className="flex gap-3 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1 border-gray-200 text-gray-600 h-11"
                    onClick={() => { setCurrentPw(""); setNewPw(""); setConfirmPw(""); setError(null) }}
                    disabled={loading}
                  >
                    Clear
                  </Button>
                  <Button
                    type="submit"
                    disabled={loading}
                    className="flex-1 bg-gray-900 hover:bg-gray-800 text-white h-11 font-semibold"
                  >
                    {loading
                      ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Updating…</>
                      : <><KeyRound className="h-4 w-4 mr-2" />Update Password</>
                    }
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>

        {/* ── Quick links ───────────────────────────────────────────────── */}
        <div className="rounded-2xl border border-gray-200 shadow-sm bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100">
            <p className="text-sm font-semibold text-gray-900">Quick Links</p>
          </div>
          <div className="divide-y divide-gray-100">
            {[
              { href: "/dashboard", icon: <Briefcase className="h-4 w-4" />, label: "Dashboard", sub: "Go to your main dashboard" },
              { href: "/performance", icon: <BadgeCheck className="h-4 w-4" />, label: "My Performance", sub: "View your stats" },
            ].map(({ href, icon, label, sub }) => (
              <Link
                key={href}
                href={href}
                className="flex items-center gap-4 px-5 py-3.5 hover:bg-gray-50 transition-colors group"
              >
                <div className="h-8 w-8 rounded-lg bg-gray-100 flex items-center justify-center text-gray-500 flex-shrink-0 group-hover:bg-gray-200 transition-colors">
                  {icon}
                </div>
                <div className="flex-1">
                  <p className="text-sm font-medium text-gray-800">{label}</p>
                  <p className="text-xs text-gray-400">{sub}</p>
                </div>
                <ChevronRight className="h-4 w-4 text-gray-300 group-hover:text-gray-500 transition-colors" />
              </Link>
            ))}
          </div>
        </div>

        <p className="text-center text-xs text-gray-400 pb-4">© 2025 Warehouse Management System</p>
      </div>
      {isDOSupervisor && <DoSupervisorNav />}
    </div>
  )
}

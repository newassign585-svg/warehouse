"use client"
import { useState, useEffect } from "react"
import Link from "next/link"
import Image from "next/image"
import { usePathname, useSearchParams } from "next/navigation"
import {
  LogOut, LayoutDashboard, TrendingUp, User, Plus,
  Menu, X, Database, ChevronRight,
  ShieldCheck, FileText, BarChart3,
} from "lucide-react"
import { useUser } from "@/lib/user-context"

interface SidebarProps {
  onCreateUser?: () => void
  onCreateProduct?: () => void
}

// ─── Role badge colours ───────────────────────────────────────────────────────
function roleMeta(role: string) {
  const map: Record<string, { label: string; color: string; bg: string }> = {
    admin:               { label: "Admin",              color: "text-red-600",     bg: "bg-red-50" },
    loading_supervisor:  { label: "Loading Supervisor", color: "text-emerald-700", bg: "bg-emerald-50" },
    do_supervisor:       { label: "DO Supervisor",      color: "text-blue-700",    bg: "bg-blue-50" },
    warehouse_incharge:  { label: "Warehouse Incharge", color: "text-amber-700",  bg: "bg-amber-50" },
    viewer:              { label: "Spectator",           color: "text-gray-600",    bg: "bg-gray-100" },
    loader:              { label: "Loader",              color: "text-purple-700",  bg: "bg-purple-50" },
  }
  return map[role] ?? { label: role, color: "text-gray-600", bg: "bg-gray-100" }
}

export default function Sidebar({}: SidebarProps = {}) {
  const pathname     = usePathname()
  const searchParams = useSearchParams()
  const { user, isDOSupervisor, isAdmin, isSpectator, isWareHouseIncharge, logout } = useUser()
  const [isMobileOpen, setIsMobileOpen] = useState(false)

  // ── Active item detection ─────────────────────────────────────────────────
  const getActiveItem = () => {
    if (pathname.startsWith("/simple-loading-task"))     return "new-loading"
    if (pathname.startsWith("/simple-unloading-task"))   return "new-unloading"
    if (pathname.startsWith("/supervisor-daily-report")) return "daily-report"
    if (pathname.startsWith("/incharge"))                return "incharge"
    if (pathname.startsWith("/dashboard"))  return "dashboard"
    if (pathname.startsWith("/spectator")) {
      if (searchParams.get("view") === "intelligence" || searchParams.get("tab") === "intelligence") {
        return "management-intelligence"
      }
      return "spectator"
    }
    if (pathname.includes("/performance")) return "performance"
    if (pathname.includes("/profile"))                 return "profile"
    if (pathname.includes("/supervisor-create-do"))    return "supervisor-create-do"
    if (pathname.includes("/create-do"))               return "create-do"
    if (pathname.includes("/edit-do"))                 return "do-management"
    return "dashboard"
  }

  const [activeItem, setActiveItem] = useState(getActiveItem())

  useEffect(() => { setActiveItem(getActiveItem()) }, [pathname, searchParams])
  useEffect(() => { setIsMobileOpen(false) }, [pathname])
  useEffect(() => {
    const handleResize = () => { if (window.innerWidth > 768) setIsMobileOpen(false) }
    window.addEventListener("resize", handleResize)
    return () => window.removeEventListener("resize", handleResize)
  }, [])

  // ── Helpers ───────────────────────────────────────────────────────────────
  const getTodayDateParam = () => {
    const t = new Date()
    return `${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,"0")}-${String(t.getDate()).padStart(2,"0")}`
  }

  const getDashboardUrl = () => {
    if (pathname === "/dashboard") {
      const p = searchParams.toString()
      return p ? `/dashboard?${p}` : `/dashboard?date=${getTodayDateParam()}`
    }
    return `/dashboard?date=${getTodayDateParam()}`
  }

  const handleLogout = async () => {
    setIsMobileOpen(false)
    await logout()
  }

  // ── Profile item (shared across all roles) ────────────────────────────────
  const profileItem = {
    id: "profile", label: "My Profile", icon: User, href: "/profile", isLink: true,
  }

  // ── Nav items per role ────────────────────────────────────────────────────
  const loadingSupervisorItems = [
    { id: "dashboard",    label: "Workspace",       icon: LayoutDashboard, href: getDashboardUrl(),         isLink: true },
    { id: "daily-report", label: "Daily Report",    icon: FileText,        href: "/supervisor-daily-report", isLink: true },
    { id: "performance",  label: "My Performance",  icon: TrendingUp,      href: "/performance",            isLink: true },
    profileItem,
  ]

  const doSupervisorItems = [
    { id: "dashboard",  label: "DO Dashboard",   icon: LayoutDashboard, href: getDashboardUrl(),       isLink: true },
    { id: "create-do",  label: "Create DO",      icon: Plus,            href: "/supervisor-create-do", isLink: true },
    { id: "performance",label: "My Performance", icon: TrendingUp,      href: "/performance",          isLink: true },
    profileItem,
  ]

  const adminItems = [
    { id: "dashboard",               label: "Loading Dashboard",  icon: LayoutDashboard, href: getDashboardUrl(),        isLink: true },
    { id: "incharge",                label: "Bay Incharge",       icon: ShieldCheck,     href: "/incharge",              isLink: true },
    { id: "loader-performance-page", label: "Loader Performance", icon: TrendingUp,      href: "/loader-performance-page", isLink: true },
    { id: "manage",                  label: "Manage Data",        icon: Database,        href: "/dashboard?tab=manage",  isLink: true },
    profileItem,
  ]

  const inchargeItems = [
    { id: "incharge",  label: "Bay Incharge",  icon: ShieldCheck,     href: "/incharge",  isLink: true },
    { id: "dashboard", label: "All Tasks",     icon: LayoutDashboard, href: "/dashboard", isLink: true },
    profileItem,
  ]

  const spectatorItems = [
    { id: "spectator", label: "Dispatch Overview", icon: LayoutDashboard, href: "/spectator?view=live", isLink: true },
    { id: "management-intelligence", label: "Management Intelligence", icon: BarChart3, href: "/spectator?view=intelligence&tab=intelligence", isLink: true },
  ]

  const menuItems = isAdmin
    ? adminItems
    : isWareHouseIncharge
      ? inchargeItems
      : isSpectator
        ? spectatorItems
        : isDOSupervisor
          ? doSupervisorItems
          : loadingSupervisorItems
  const meta = roleMeta(user?.role ?? "")

  // ── Sidebar content ───────────────────────────────────────────────────────
  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-white">

      {/* Brand */}
      <div className="px-4 pt-5 pb-4 border-b border-gray-100">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-lg border border-gray-200 bg-white p-1 flex items-center justify-center flex-shrink-0 shadow-sm overflow-hidden">
            <Image
              src="/icon.png"
              alt="DockFlow Logo"
              width={32}
              height={32}
              className="object-contain"
            />
          </div>
          <div>
            <p className="text-sm font-bold text-gray-900 leading-none">DockFlow</p>
            <p className="text-xs text-gray-400 mt-0.5">Warehouse System</p>
          </div>
        </div>
      </div>

      {/* User card */}
      <Link
        href="/profile"
        className="mx-3 mt-4 rounded-xl border border-gray-100 bg-gray-50 hover:bg-gray-100 transition-colors p-3 flex items-center gap-3 group"
        onClick={() => setIsMobileOpen(false)}
      >
        <div className="h-10 w-10 rounded-lg bg-gray-900 flex items-center justify-center text-white font-bold text-base flex-shrink-0 group-hover:bg-gray-700 transition-colors">
          {user?.name?.charAt(0)?.toUpperCase() ?? "?"}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-gray-800 truncate">{user?.name ?? "User"}</p>
          <span className={`inline-block text-xs font-medium px-1.5 py-0.5 rounded-md mt-0.5 ${meta.bg} ${meta.color}`}>
            {meta.label}
          </span>
        </div>
        <ChevronRight className="h-4 w-4 text-gray-400 group-hover:text-gray-600 transition-colors flex-shrink-0" />
      </Link>

      {/* Nav label */}
      <div className="px-5 pt-5 pb-1.5">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-gray-400">Navigation</p>
      </div>

      {/* Nav items */}
      <nav className="flex-1 px-3 overflow-y-auto space-y-0.5">
        {menuItems.map((item) => {
          const isActive = activeItem === item.id
          const Icon     = item.icon
          return item.isLink ? (
            <Link
              key={item.id}
              href={item.href}
              onClick={() => { setActiveItem(item.id); setIsMobileOpen(false) }}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-all duration-150 ${
                isActive
                  ? "bg-gray-900 text-white font-medium shadow-sm"
                  : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
              }`}
            >
              <Icon className={`h-4 w-4 flex-shrink-0 ${isActive ? "text-white" : "text-gray-400"}`} />
              <span className="truncate">{item.label}</span>
              {isActive && <div className="ml-auto h-1.5 w-1.5 rounded-full bg-white/60" />}
            </Link>
          ) : null
        })}
      </nav>

      {/* Divider + Logout */}
      <div className="px-3 pb-4 pt-2 border-t border-gray-100 mt-2">
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-red-600 hover:bg-red-50 hover:text-red-700 transition-all duration-150 group"
        >
          <LogOut className="h-4 w-4 flex-shrink-0 text-red-400 group-hover:text-red-600" />
          <span>Logout</span>
        </button>
        <p className="text-[10px] text-gray-400 text-center mt-3">© 2025 Warehouse Management</p>
      </div>
    </div>
  )

  return (
    <>
      {/* ── Mobile hamburger ──────────────────────────────────────────────── */}
      <div className="md:hidden fixed top-3 left-3 z-[60]">
        <button
          className="h-9 w-9 bg-white border border-gray-200 shadow-sm rounded-lg flex items-center justify-center text-gray-600 hover:bg-gray-50 transition-colors"
          onClick={() => setIsMobileOpen(!isMobileOpen)}
          aria-label="Toggle menu"
        >
          {isMobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {/* ── Mobile overlay ────────────────────────────────────────────────── */}
      {isMobileOpen && (
        <div
          className="md:hidden fixed inset-0 bg-black/40 backdrop-blur-sm z-[55]"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      {/* ── Sidebar panel ─────────────────────────────────────────────────── */}
      <div
        className={`
          fixed md:static inset-y-0 left-0 z-[56]
          w-64 border-r border-gray-200
          transform transition-transform duration-200 ease-in-out
          min-h-screen shadow-xl md:shadow-none
          ${isMobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}
        `}
      >
        <SidebarContent />
      </div>
    </>
  )
}

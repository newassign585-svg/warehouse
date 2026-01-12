"use client"
import { useState, useEffect } from "react"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { LogOut, LayoutDashboard, TrendingUp, Truck, User, FileText, Plus, Menu, X, Eye, UserPlus, Package } from "lucide-react"
import { useUser } from "@/lib/user-context"
import { Button } from "@/components/ui/button"

interface SidebarProps {
  onCreateUser?: () => void
  onCreateProduct?: () => void
}

export default function Sidebar({ onCreateUser, onCreateProduct }: SidebarProps = {}) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { user, isDOSupervisor, isAdmin, logout } = useUser()
  const [isMobileOpen, setIsMobileOpen] = useState(false)

  const getActiveItem = () => {
    if (pathname === "/dashboard" || pathname.startsWith("/dashboard")) return "dashboard"
    if (pathname === "/spectator" || pathname.startsWith("/spectator")) return "spectator"
    if (pathname.includes("/loader-performance-page")) return "loader-performance-page"
    if (pathname.includes("/performance")) return "performance"
    if (pathname.includes("/profile")) return "profile"
    if (pathname.includes("/do-management")) return "do-management"
    if (pathname.includes("/create-do")) return "create-do"
    if (pathname.includes("/edit-do")) return "do-management"
    if (pathname.includes("/do-details")) return "dashboard"
    return "dashboard"
  }

  const [activeItem, setActiveItem] = useState(getActiveItem())

  useEffect(() => {
    setActiveItem(getActiveItem())
  }, [pathname])

  const getTodayDateParam = () => {
    const today = new Date()
    const yyyy = today.getFullYear()
    const mm = String(today.getMonth() + 1).padStart(2, "0")
    const dd = String(today.getDate()).padStart(2, "0")
    return `${yyyy}-${mm}-${dd}`
  }

  const getDashboardUrl = () => {
    // If coming from dashboard, preserve current state
    if (pathname === "/dashboard") {
      const currentParams = searchParams.toString()
      return currentParams ? `/dashboard?${currentParams}` : `/dashboard?date=${getTodayDateParam()}`
    }
    // Otherwise, default to today's date
    return `/dashboard?date=${getTodayDateParam()}`
  }

  useEffect(() => {
    setIsMobileOpen(false)
  }, [pathname])

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth > 768) {
        setIsMobileOpen(false)
      }
    }
    window.addEventListener("resize", handleResize)
    return () => window.removeEventListener("resize", handleResize)
  }, [])

  const handleLogout = async () => {
    console.log("🚪 [SIDEBAR] Logout button clicked")
    setIsMobileOpen(false)
    await logout()
  }

  const loadingSupervisorItems = [
    {
      id: "dashboard",
      label: "Loading Dashboard",
      icon: LayoutDashboard,
      href: getDashboardUrl(),
      isLink: true,
    },
    {
      id: "spectator",
      label: "Spectator View",
      icon: Eye,
      href: `/spectator?date=${getTodayDateParam()}`,
      isLink: true,
    },
    {
      id: "loader-performance-page",
      label: "Loader Performance",
      icon: TrendingUp,
      href: `/loader-performance-page`,
      isLink: true,
    },
    {
      id: "unloading",
      label: "Unloading Dashboard",
      icon: Truck,
      href: "#",
      isLink: true,
    },
    {
      id: "performance",
      label: "My Performance",
      icon: TrendingUp,
      href: "/performance",
      isLink: true,
    },
    {
      id: "profile",
      label: "Profile",
      icon: User,
      href: "/profile",
      isLink: true,
    },
    {
      id: "logout",
      label: "Logout",
      icon: LogOut,
      href: "/",
      isLink: false,
      action: handleLogout,
    },
  ]

  const doSupervisorItems = [
    {
      id: "dashboard",
      label: "DO Dashboard",
      icon: LayoutDashboard,
      href: getDashboardUrl(),
      isLink: true,
    },
    {
      id: "spectator",
      label: "Spectator View",
      icon: Eye,
      href: `/spectator?date=${getTodayDateParam()}`,
      isLink: true,
    },
    {
      id: "create-do",
      label: "Create DO",
      icon: Plus,
      href: "/create-do",
      isLink: true,
    },
    {
      id: "do-management",
      label: "DO Management",
      icon: FileText,
      href: "/do-management",
      isLink: true,
    },
    {
      id: "performance",
      label: "My Performance",
      icon: TrendingUp,
      href: "/performance",
      isLink: true,
    },
    {
      id: "profile",
      label: "Profile",
      icon: User,
      href: "/profile",
      isLink: true,
    },
    {
      id: "logout",
      label: "Logout",
      icon: LogOut,
      href: "/",
      isLink: false,
      action: handleLogout,
    },
  ]

  // Admin items (includes Create User and Create Product)
  const adminItems = [
    {
      id: "dashboard",
      label: "Loading Dashboard",
      icon: LayoutDashboard,
      href: getDashboardUrl(),
      isLink: true,
    },
    {
      id: "spectator",
      label: "Spectator View",
      icon: Eye,
      href: `/spectator?date=${getTodayDateParam()}`,
      isLink: true,
    },
    {
      id: "loader-performance-page",
      label: "Loader Performance",
      icon: TrendingUp,
      href: `/loader-performance-page`,
      isLink: true,
    },
    {
      id: "create-user",
      label: "Create User",
      icon: UserPlus,
      href: "#",
      isLink: false,
      action: onCreateUser,
    },
    {
      id: "create-product",
      label: "Create Product",
      icon: Package,
      href: "#",
      isLink: false,
      action: onCreateProduct,
    },
    {
      id: "profile",
      label: "Profile",
      icon: User,
      href: "/profile",
      isLink: true,
    },
    {
      id: "logout",
      label: "Logout",
      icon: LogOut,
      href: "/",
      isLink: false,
      action: handleLogout,
    },
  ]

  const menuItems = isAdmin ? adminItems : (isDOSupervisor ? doSupervisorItems : loadingSupervisorItems)

  return (
    <>
      {/* Mobile hamburger menu button */}
      <div className="md:hidden fixed top-4 left-4 z-[60]">
        <Button
          variant="ghost"
          size="sm"
          className="p-2 bg-white border border-gray-200 shadow-sm rounded-md"
          onClick={() => setIsMobileOpen(!isMobileOpen)}
        >
          {isMobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </Button>
      </div>

      {/* Overlay for mobile */}
      {isMobileOpen && (
        <div className="md:hidden fixed inset-0 bg-black/50 z-[55]" onClick={() => setIsMobileOpen(false)} />
      )}

      {/* Sidebar */}
      <div
        className={`fixed md:static inset-y-0 left-0 z-[56] w-64 border-r border-gray-200 bg-white transform transition-transform duration-200 ease-in-out min-h-screen ${isMobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
          }`}
      >
        <div className="flex flex-col h-full">
          <div className="p-4 border-b border-gray-200">
            <div className="text-sm text-gray-500">Logged in as:</div>
            <div className="font-medium">{user?.name}</div>
          </div>

          {/* Navigation */}
          <nav className="flex-1 p-4 overflow-y-auto">
            <ul className="space-y-1">
              {menuItems.map((item, index) => (
                <li key={item.id}>
                  {item.isLink ? (
                    <Link
                      href={item.href}
                      className={`flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${activeItem === item.id
                          ? "bg-gray-100 text-gray-900 font-medium"
                          : "text-gray-700 hover:bg-gray-50"
                        }`}
                      onClick={() => {
                        setActiveItem(item.id)
                        setIsMobileOpen(false)
                      }}
                    >
                      <span className="flex-none">{index + 1}.</span>
                      <item.icon className="h-4 w-4" />
                      <span>{item.label}</span>
                    </Link>
                  ) : (
                    <button
                      className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${activeItem === item.id
                          ? "bg-gray-100 text-gray-900 font-medium"
                          : "text-gray-700 hover:bg-gray-50"
                        }`}
                      onClick={() => {
                        setActiveItem(item.id)
                        if (item.action) {
                          item.action()
                        }
                      }}
                    >
                      <span className="flex-none">{index + 1}.</span>
                      <item.icon className="h-4 w-4" />
                      <span>{item.label}</span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </nav>

          {/* Footer */}
          <div className="p-4 border-t border-gray-200 bg-gray-50">
            <div className="text-xs text-gray-500 text-center">© 2025 Loading Management System</div>
          </div>
        </div>
      </div>
    </>
  )
}

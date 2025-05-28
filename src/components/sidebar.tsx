"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { LogOut, LayoutDashboard, TrendingUp, Truck, User, FileText, Plus } from "lucide-react"
import { useUser } from "@/lib/user-context"

export default function Sidebar() {
  const pathname = usePathname()
  const { user, isLoadingSupervisor, isDOSupervisor, isWareHouseIncharge } = useUser()

  const [activeItem, setActiveItem] = useState(() => {
    if (pathname.includes("/dashboard")) return "dashboard"
    if (pathname.includes("/performance")) return "performance"
    if (pathname.includes("/profile")) return "profile"
    if (pathname.includes("/do-management")) return "do-management"
    if (pathname.includes("/create-do")) return "create-do"
    return "dashboard"
  })

  const loadingSupervisorItems = [
    {
      id: "dashboard",
      label: isWareHouseIncharge ? "Dashboard" : "Loading Dashboard",
      icon: LayoutDashboard,
      href: "/dashboard",
    },
    ...(!isWareHouseIncharge
      ? [
          {
            id: "unloading",
            label: "Unloading Dashboard",
            icon: Truck,
            href: "#",
          },
        ]
      : []),
    {
      id: "performance",
      label: "My Performance",
      icon: TrendingUp,
      href: "/performance",
    },
    {
      id: "profile",
      label: "Profile",
      icon: User,
      href: "/profile",
    },
    {
      id: "logout",
      label: "Logout",
      icon: LogOut,
      href: "/",
    },
  ]

  const doSupervisorItems = [
    {
      id: "dashboard",
      label: "DO Dashboard",
      icon: LayoutDashboard,
      href: "/dashboard",
    },
    {
      id: "create-do",
      label: "Create DO",
      icon: Plus,
      href: "/create-do",
    },
    {
      id: "do-management",
      label: "DO Management",
      icon: FileText,
      href: "/do-management",
    },
    {
      id: "performance",
      label: "My Performance",
      icon: TrendingUp,
      href: "/performance",
    },
    {
      id: "profile",
      label: "Profile",
      icon: User,
      href: "/profile",
    },
    {
      id: "logout",
      label: "Logout",
      icon: LogOut,
      href: "/",
    },
  ]

  const menuItems = isDOSupervisor ? doSupervisorItems : loadingSupervisorItems

  return (
    <div className="w-64 border-r border-gray-200 bg-white">
      <div className="flex flex-col h-full">
        <div className="p-4 border-b border-gray-200">
          <div className="text-sm text-gray-500">Logged in as:</div>
          <div className="font-medium">{user?.name}</div>
        </div>
        <nav className="flex-1 p-4">
          <ul className="space-y-1">
            {menuItems.map((item, index) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  className={`flex items-center gap-3 px-3 py-2 rounded-md text-sm ${
                    activeItem === item.id
                      ? "bg-gray-100 text-gray-900 font-medium"
                      : "text-gray-700 hover:bg-gray-50"
                  }`}
                  onClick={() => setActiveItem(item.id)}
                >
                  <span className="flex-none">{index + 1}.</span>
                  <item.icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  )
}

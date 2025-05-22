"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { LogOut, LayoutDashboard, TrendingUp, Truck, User } from "lucide-react"

export default function Sidebar() {
  const pathname = usePathname()
  const [activeItem, setActiveItem] = useState(() => {
    if (pathname.includes("/dashboard")) return "loading"
    if (pathname.includes("/performance")) return "performance"
    if (pathname.includes("/profile")) return "profile"
    return "loading"
  })

  const menuItems = [
    {
      id: "loading",
      label: "Loading Dashboard",
      icon: LayoutDashboard,
      href: "/dashboard",
    },
    {
      id: "unloading",
      label: "Unloading Dashboard",
      icon: Truck,
      href: "#",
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

  return (
    <div className="w-64 border-r border-gray-200 bg-white">
      <div className="flex flex-col h-full">
        <div className="p-4 border-b border-gray-200">
          <div className="text-sm text-gray-500">Logged in as:</div>
          <div className="font-medium">Loading SV</div>
        </div>
        <nav className="flex-1 p-4">
          <ul className="space-y-1">
            {menuItems.map((item, index) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  className={`flex items-center gap-3 px-3 py-2 rounded-md text-sm ${
                    activeItem === item.id ? "bg-gray-100 text-gray-900 font-medium" : "text-gray-700 hover:bg-gray-50"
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

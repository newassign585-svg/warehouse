'use client'
import { Bell, Info } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import Link from "next/link"
import { useUser } from "@/lib/user-context"


interface DashboardHeaderProps {
  title?: string
}

export default function DashboardHeader({ title = "Loading Dashboard" }: DashboardHeaderProps) {
    const { user, isWareHouseIncharge } = useUser()
    if(isWareHouseIncharge){
      title="Dashboard"
    }
  
  return (
    <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
      <h1 className="text-xl font-semibold text-gray-900">{title}</h1>
      <div className="flex items-center gap-4">
        <button className="relative text-gray-500 hover:text-gray-700">
          <Bell className="h-5 w-5" />
          <Badge className="absolute -top-1 -right-1 h-4 w-4 p-0 flex items-center justify-center text-[10px]">2</Badge>
        </button>
        <Link href="/account" className="text-blue-500 hover:text-blue-700">
          <Info className="h-5 w-5" />
        </Link>
      </div>
    </div>
  )
}

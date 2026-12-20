"use client"

import Image from "next/image"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { Home, FileSpreadsheet, CheckCircle, FileText } from "lucide-react"
import { Suspense } from "react"

/**
 * Shared bottom navigation for Loading Supervisor pages (mobile only).
 * Exact 5-slot layout matching Supervisor App Screen 1:
 *   Home | DOs | [DockFlow centre] | History | Reports
 */
interface LoadingSupervisorNavProps {
  activeTab?: "home" | "dos" | "history" | "report" | "loading" | "unloading"
  onHistoryClick?: () => void
}

function NavInner({ activeTab }: LoadingSupervisorNavProps) {
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const dateParam = searchParams.get("date") ?? ""
  const tabParam = searchParams.get("tab") ?? ""
  const qs = dateParam ? `?date=${dateParam}` : ""

  const derived: string =
    activeTab ??
    (pathname.startsWith("/supervisor-daily-report")
      ? "report"
      : pathname.startsWith("/task-live") || pathname.startsWith("/simple-loading-task") || pathname.startsWith("/simple-unloading-task")
        ? "dos"
        : pathname.startsWith("/dashboard") && tabParam === "completed"
          ? "history"
          : pathname.startsWith("/dashboard") && tabParam === "dos"
            ? "dos"
            : pathname.startsWith("/dashboard")
              ? "home"
              : "")

  const isActive = (key: string) => derived === key

  const tabCls = (key: string) =>
    `flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-semibold transition-colors ${
      isActive(key) ? "text-purple-600" : "text-gray-400"
    }`

  const buildDashHref = (tab?: string) => {
    const p = new URLSearchParams()
    if (tab) p.set("tab", tab)
    if (dateParam) p.set("date", dateParam)
    const str = p.toString()
    return str ? `/dashboard?${str}` : "/dashboard"
  }

  return (
    <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 z-50 shadow-[0_-1px_8px_rgba(0,0,0,0.06)]">
      <div className="flex items-end h-16">
        {/* Home */}
        <Link href={buildDashHref()} className={tabCls("home")}>
          <Home className={`h-5 w-5 transition-transform ${isActive("home") ? "scale-110" : ""}`} />
          Home
          {isActive("home") && <div className="h-0.5 w-5 bg-purple-600 rounded-full mt-0.5" />}
        </Link>

        {/* DOs */}
        <Link href={buildDashHref("dos")} className={tabCls("dos")}>
          <FileSpreadsheet className={`h-5 w-5 transition-transform ${isActive("dos") ? "scale-110" : ""}`} />
          DOs
          {isActive("dos") && <div className="h-0.5 w-5 bg-purple-600 rounded-full mt-0.5" />}
        </Link>

        {/* Centre — floating DockFlow icon */}
        <Link
          href={buildDashHref()}
          className="flex-1 flex flex-col items-center justify-end pb-2 relative"
        >
          <div className="absolute -top-6 w-14 h-14 rounded-full bg-white shadow-[0_4px_20px_rgba(0,0,0,0.18)] border-2 border-gray-100 flex items-center justify-center">
            <Image src="/icon.png" alt="DockFlow" width={34} height={34} className="object-contain" />
          </div>
          <div className="h-6 w-6 opacity-0" />
        </Link>

        {/* History */}
        <Link href={buildDashHref("completed")} className={tabCls("history")}>
          <CheckCircle className={`h-5 w-5 transition-transform ${isActive("history") ? "scale-110" : ""}`} />
          History
          {isActive("history") && <div className="h-0.5 w-5 bg-purple-600 rounded-full mt-0.5" />}
        </Link>

        {/* Reports */}
        <Link href={`/supervisor-daily-report${qs}`} className={tabCls("report")}>
          <FileText className={`h-5 w-5 transition-transform ${isActive("report") ? "scale-110" : ""}`} />
          Reports
          {isActive("report") && <div className="h-0.5 w-5 bg-purple-600 rounded-full mt-0.5" />}
        </Link>
      </div>
    </div>
  )
}

export default function LoadingSupervisorNav(props: LoadingSupervisorNavProps) {
  return (
    <Suspense fallback={null}>
      <NavInner {...props} />
    </Suspense>
  )
}

"use client"

import Image from "next/image"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { CheckCircle, FileText, Truck, ArrowDownToLine } from "lucide-react"
import { Suspense } from "react"

/**
 * Shared bottom navigation for all Loading Supervisor pages (mobile only).
 * Matches the spectator nav style: white bar, teal active underline, floating
 * DockFlow icon in the centre.
 *
 * Layout (5 slots):
 *   Loading | Unloading | [DockFlow centre] | History | Report
 *
 * The ?date=YYYY-MM-DD param is threaded through every link so the selected
 * date is preserved as the supervisor switches between pages.
 */
interface LoadingSupervisorNavProps {
  activeTab?: "loading" | "unloading" | "history" | "report"
  onHistoryClick?: () => void
}

function NavInner({ activeTab, onHistoryClick }: LoadingSupervisorNavProps) {
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()

  // Pick up the date from the current URL (falls back to today)
  const dateParam = searchParams.get("date") ?? ""
  const qs = dateParam ? `?date=${dateParam}` : ""

  // Derive active tab from pathname when not explicitly provided
  const derived: string =
    activeTab ??
    (pathname.startsWith("/simple-loading-task")
      ? "loading"
      : pathname.startsWith("/simple-unloading-task")
      ? "unloading"
      : pathname.startsWith("/supervisor-daily-report")
      ? "report"
      : "")

  const isActive = (key: string) => derived === key

  const tabCls = (key: string) =>
    `flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-semibold transition-colors ${
      isActive(key) ? "text-teal-600" : "text-gray-400"
    }`

  function historyHref() {
    const params = new URLSearchParams()
    params.set("tab", "completed")
    params.set("bottomTab", "do")
    if (dateParam) params.set("date", dateParam)
    return `/dashboard?${params.toString()}`
  }

  return (
    <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 z-50 shadow-[0_-1px_8px_rgba(0,0,0,0.06)]">
      <div className="flex items-end h-16">

        {/* ── Loading ── */}
        <Link href={`/simple-loading-task${qs}`} className={tabCls("loading")}>
          <Truck className={`h-5 w-5 transition-transform ${isActive("loading") ? "scale-110" : ""}`} />
          Loading
          {isActive("loading") && <div className="h-0.5 w-5 bg-teal-500 rounded-full mt-0.5" />}
        </Link>

        {/* ── Unloading ── */}
        <Link href={`/simple-unloading-task${qs}`} className={tabCls("unloading")}>
          <ArrowDownToLine className={`h-5 w-5 transition-transform ${isActive("unloading") ? "scale-110" : ""}`} />
          Unloading
          {isActive("unloading") && <div className="h-0.5 w-5 bg-teal-500 rounded-full mt-0.5" />}
        </Link>

        {/* ── Centre — floating DockFlow icon → dashboard ── */}
        <Link
          href={`/dashboard${qs}`}
          className="flex-1 flex flex-col items-center justify-end pb-2 relative"
        >
          <div className="absolute -top-6 w-14 h-14 rounded-full bg-white shadow-[0_4px_20px_rgba(0,0,0,0.18)] border-2 border-gray-100 flex items-center justify-center">
            <Image src="/icon.png" alt="DockFlow" width={34} height={34} className="object-contain" />
          </div>
          {/* invisible spacer so flex alignment works */}
          <div className="h-6 w-6 opacity-0" />
        </Link>

        {/* ── History ── */}
        <button
          onClick={() => {
            if (onHistoryClick) {
              onHistoryClick()
            } else {
              router.push(historyHref())
            }
          }}
          className={tabCls("history")}
        >
          <CheckCircle className={`h-5 w-5 transition-transform ${isActive("history") ? "scale-110" : ""}`} />
          History
          {isActive("history") && <div className="h-0.5 w-5 bg-teal-500 rounded-full mt-0.5" />}
        </button>

        {/* ── Report ── */}
        <Link href={`/supervisor-daily-report${qs}`} className={tabCls("report")}>
          <FileText className={`h-5 w-5 transition-transform ${isActive("report") ? "scale-110" : ""}`} />
          Report
          {isActive("report") && <div className="h-0.5 w-5 bg-teal-500 rounded-full mt-0.5" />}
        </Link>

      </div>
    </div>
  )
}

export default function LoadingSupervisorNav(props: LoadingSupervisorNavProps) {
  // Wrap in Suspense because useSearchParams() requires it in Next.js App Router
  return (
    <Suspense fallback={null}>
      <NavInner {...props} />
    </Suspense>
  )
}

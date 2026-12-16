"use client"

import Image from "next/image"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { Home, FileSpreadsheet, FileCheck, PlusCircle } from "lucide-react"
import { Suspense, useEffect, useState } from "react"

export type DoSupMainTab = "home" | "dos" | "invoices"

export interface DoSupNavMemory {
  tab?: DoSupMainTab
  date?: string
  op?: "loaded" | "unloaded"
  status?: string
  invoiceView?: "pending" | "signed"
  pendingInvoiceCount?: number
}

const STORAGE_KEY = "dockflow_do_sup_nav_v1"

export function readDoSupNavMemory(): DoSupNavMemory {
  if (typeof window === "undefined") return {}
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === "object" ? (parsed as DoSupNavMemory) : {}
  } catch {
    return {}
  }
}

export function writeDoSupNavMemory(patch: Partial<DoSupNavMemory>) {
  if (typeof window === "undefined") return
  try {
    const prev = readDoSupNavMemory()
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ ...prev, ...patch }))
  } catch {
    // Ignore storage errors (e.g. private mode quota)
  }
}

/**
 * Sticky mobile bottom navigation for DO Supervisor pages.
 * Persists active tab, date filter, and pending invoice count across routes:
 *   Home | DOs | [DockFlow centre] | Invoices | Create DO
 */
interface DoSupervisorNavProps {
  activeTab?: DoSupMainTab | "create"
  pendingInvoiceCount?: number
}

function DoNavInner({ activeTab, pendingInvoiceCount }: DoSupervisorNavProps) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [memory, setMemory] = useState<DoSupNavMemory>({})

  useEffect(() => {
    setMemory(readDoSupNavMemory())
  }, [pathname, searchParams])

  const urlDate = searchParams.get("date")
  const effectiveDate = urlDate !== null ? urlDate : (memory.date ?? "")
  const tabParam = searchParams.get("tab") ?? ""
  const effectiveBadge =
    typeof pendingInvoiceCount === "number" ? pendingInvoiceCount : memory.pendingInvoiceCount

  const derived: string =
    activeTab ??
    (pathname.startsWith("/supervisor-create-do")
      ? "create"
      : pathname.startsWith("/dashboard") && tabParam === "invoices"
        ? "invoices"
        : pathname.startsWith("/dashboard") && tabParam === "dos"
          ? "dos"
          : pathname.startsWith("/dashboard")
            ? "home"
            : memory.tab ?? "dos")

  const isActive = (key: string) => derived === key

  const tabCls = (key: string) =>
    `flex-1 flex flex-col items-center justify-center gap-0.5 h-full text-[10px] font-semibold transition-colors relative ${
      isActive(key) ? "text-purple-600" : "text-gray-400"
    }`

  const buildDashHref = (tab?: DoSupMainTab) => {
    const p = new URLSearchParams()
    if (tab && tab !== "home") p.set("tab", tab)
    if (effectiveDate) p.set("date", effectiveDate)
    const str = p.toString()
    return str ? `/dashboard?${str}` : "/dashboard"
  }

  return (
    <nav
      aria-label="DO Supervisor Navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 z-50 shadow-[0_-1px_8px_rgba(0,0,0,0.06)]"
    >
      <div className="flex items-end h-16">
        {/* Home */}
        <Link
          href={buildDashHref("home")}
          onClick={() => writeDoSupNavMemory({ tab: "home" })}
          className={tabCls("home")}
        >
          <Home className={`h-5 w-5 transition-transform ${isActive("home") ? "scale-110" : ""}`} />
          Home
          {isActive("home") && <div className="h-0.5 w-5 bg-purple-600 rounded-full mt-0.5" />}
        </Link>

        {/* DOs */}
        <Link
          href={buildDashHref("dos")}
          onClick={() => writeDoSupNavMemory({ tab: "dos" })}
          className={tabCls("dos")}
        >
          <FileSpreadsheet className={`h-5 w-5 transition-transform ${isActive("dos") ? "scale-110" : ""}`} />
          DOs
          {isActive("dos") && <div className="h-0.5 w-5 bg-purple-600 rounded-full mt-0.5" />}
        </Link>

        {/* Centre — floating DockFlow icon */}
        <Link
          href={buildDashHref("home")}
          onClick={() => writeDoSupNavMemory({ tab: "home" })}
          className="flex-1 flex flex-col items-center justify-end pb-2 relative"
        >
          <div className="absolute -top-6 w-14 h-14 rounded-full bg-white shadow-[0_4px_20px_rgba(0,0,0,0.18)] border-2 border-gray-100 flex items-center justify-center">
            <Image src="/icon.png" alt="DockFlow" width={34} height={34} className="object-contain" />
          </div>
          <div className="h-6 w-6 opacity-0" />
        </Link>

        {/* Invoices */}
        <Link
          href={buildDashHref("invoices")}
          onClick={() => writeDoSupNavMemory({ tab: "invoices" })}
          className={tabCls("invoices")}
        >
          <div className="relative">
            <FileCheck className={`h-5 w-5 transition-transform ${isActive("invoices") ? "scale-110" : ""}`} />
            {typeof effectiveBadge === "number" && effectiveBadge > 0 && (
              <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[9px] font-black flex items-center justify-center">
                {effectiveBadge > 9 ? "9+" : effectiveBadge}
              </span>
            )}
          </div>
          Invoices
          {isActive("invoices") && <div className="h-0.5 w-5 bg-purple-600 rounded-full mt-0.5" />}
        </Link>

        {/* Create DO */}
        <Link href="/supervisor-create-do" className={tabCls("create")}>
          <PlusCircle className={`h-5 w-5 transition-transform ${isActive("create") ? "scale-110" : ""}`} />
          Create DO
          {isActive("create") && <div className="h-0.5 w-5 bg-purple-600 rounded-full mt-0.5" />}
        </Link>
      </div>
    </nav>
  )
}

export default function DoSupervisorNav(props: DoSupervisorNavProps) {
  return (
    <Suspense fallback={null}>
      <DoNavInner {...props} />
    </Suspense>
  )
}

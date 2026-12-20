"use client"

import type React from "react"
import { useState, useEffect, useCallback, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import DashboardHeader from "@/components/dashboard-header"
import AdminOperationsView from "@/components/admin-operations-view"
import SupervisorTable from "@/components/supervisor-table"
import BayTable from "@/components/bay-table"
import CompactLoaderTable from "@/components/compact-loader-table"
import ComprehensiveStatsDashboard from "@/components/comprehensive-stats-dashboard"
import MasterDataManager from "@/components/master-data-manager"
import LiveBaysBoard from "@/components/live-bays-board"
import Sidebar from "@/components/sidebar"
import { getCurrentOperationalDate } from "@/lib/utils"
import Link from "next/link"
import { Calendar, RotateCcw, Users, MapPin, FileText, Package, Database, Radio } from "lucide-react"
import { CreateUserModal } from "@/components/create-user-modal"
import { CreateProductModal } from "@/components/create-product-modal"

function AdminDashboardContent() {
  const router = useRouter()
  const searchParams = useSearchParams()

  const [dateFilter, setDateFilter] = useState<string>("")
  const [isInitialized, setIsInitialized] = useState(false)
  const [activeTab, setActiveTab] = useState(() => searchParams.get("tab") || "dos")
  const [createUserModalOpen, setCreateUserModalOpen] = useState(false)
  const [createProductModalOpen, setCreateProductModalOpen] = useState(false)

  // Get today's operational date in YYYY-MM-DD format
  // (midnight–4 AM IST maps to previous operational day)
  const getTodayDate = useCallback(() => {
    return getCurrentOperationalDate()
  }, [])

  // Initialize date from URL params only once
  useEffect(() => {
    if (!isInitialized) {
      const dateFromParams = searchParams.get("date")
      if (dateFromParams) {
        setDateFilter(dateFromParams)
      } else {
        const today = getTodayDate()
        setDateFilter(today)
        const params = new URLSearchParams(searchParams.toString())
        params.set("date", today)
        router.replace(`?${params.toString()}`, { scroll: false })
      }
      setIsInitialized(true)
    }
  }, [searchParams, router, getTodayDate, isInitialized])

  // Handle date changes
  const handleDateChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const newDate = event.target.value
      setDateFilter(newDate)
      const params = new URLSearchParams(searchParams.toString())
      if (newDate) {
        params.set("date", newDate)
      } else {
        params.delete("date")
      }
      router.push(`?${params.toString()}`, { scroll: false })
    },
    [router, searchParams],
  )

  // Show all data (remove date filter)
  const showAllData = useCallback(() => {
    setDateFilter("")
    const params = new URLSearchParams(searchParams.toString())
    params.delete("date")
    router.push(`?${params.toString()}`, { scroll: false })
  }, [router, searchParams])

  // Go to today's date
  const goToToday = useCallback(() => {
    const today = getTodayDate()
    setDateFilter(today)
    const params = new URLSearchParams(searchParams.toString())
    params.set("date", today)
    router.push(`?${params.toString()}`, { scroll: false })
  }, [router, searchParams, getTodayDate])

  // Handle tab changes
  const handleTabChange = (newTab: string) => {
    setActiveTab(newTab)
    const params = new URLSearchParams(searchParams.toString())
    params.set("tab", newTab)
    router.replace(`?${params.toString()}`, { scroll: false })
  }

  if (!isInitialized) {
    return (
      <div className="flex min-h-screen bg-gray-50">
        <Sidebar
          onCreateUser={() => setCreateUserModalOpen(true)}
          onCreateProduct={() => setCreateProductModalOpen(true)}
        />
        <main className="flex-1 min-w-0 flex items-center justify-center">
          <div className="text-gray-500">Loading...</div>
        </main>
      </div>
    )
  }

  const adminTabs = [
    { id: "live", label: "Live Bays", icon: Radio },
    { id: "dos", label: "Operations", icon: Package },
    { id: "supervisors", label: "Supervisors", icon: Users },
    { id: "bays", label: "Bays", icon: MapPin },
    { id: "loaders", label: "Loaders", icon: Users },
    { id: "statistics", label: "Statistics", icon: FileText },
    { id: "manage", label: "Manage Data", icon: Database },
  ]

  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar
        onCreateUser={() => setCreateUserModalOpen(true)}
        onCreateProduct={() => setCreateProductModalOpen(true)}
      />
      <main className="flex-1 min-w-0">

        {/* ── Mobile View ──────────────────────────────────────────────────── */}
        <div className="md:hidden bg-gradient-to-b from-white to-gray-50/50 min-h-screen pb-24">

          {/* Sticky Header */}
          <div className="sticky top-0 z-40 bg-white border-b border-gray-200 shadow-sm">
            <div className="flex items-center justify-between px-4 py-3">
              <h1 className="text-base font-bold text-gray-900">Admin Dashboard</h1>
              {/* Date chip + input */}
              <label className="flex items-center gap-1.5 h-9 px-3 rounded-xl border border-gray-200 bg-gray-50 cursor-pointer hover:bg-gray-100 transition-colors">
                <Calendar className="h-3.5 w-3.5 text-gray-500" />
                <span className="text-xs font-medium text-gray-700">
                  {dateFilter
                    ? new Date(dateFilter + "T12:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" })
                    : "All dates"}
                </span>
                <input
                  type="date"
                  value={dateFilter}
                  onChange={handleDateChange}
                  className="sr-only"
                />
              </label>
            </div>

            {/* Show All / Today buttons */}
            <div className="flex gap-2 px-4 pb-2">
              <button
                onClick={showAllData}
                className={`flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium border transition-colors ${!dateFilter ? "bg-green-50 text-green-700 border-green-200" : "bg-gray-100 text-gray-500 border-gray-200"}`}
              >
                <RotateCcw className="h-3 w-3" /> All
              </button>
              <button
                onClick={goToToday}
                className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${dateFilter === getTodayDate() ? "bg-blue-50 text-blue-700 border-blue-200" : "bg-gray-100 text-gray-500 border-gray-200"}`}
              >
                Today
              </button>
            </div>
          </div>

          {/* Content */}
          <div className={activeTab === "manage" ? "px-2 py-2" : "px-3 py-3"}>
            {activeTab === "live" && <LiveBaysBoard />}
            {activeTab === "dos" && <AdminOperationsView dateFilter={dateFilter} />}
            {activeTab === "supervisors" && <SupervisorTable dateFilter={dateFilter} searchQuery="" />}
            {activeTab === "bays" && <BayTable dateFilter={dateFilter} searchQuery="" />}
            {activeTab === "loaders" && <CompactLoaderTable dateFilter={dateFilter} searchQuery="" />}
            {activeTab === "statistics" && <ComprehensiveStatsDashboard selectedDate={dateFilter} />}
            {activeTab === "manage" && <MasterDataManager />}
          </div>

          {/* Floating Create DO Button */}
          <Link href="/simple-loading-task">
            <button className="fixed bottom-20 right-5 w-14 h-14 bg-gradient-to-br from-emerald-500 to-emerald-600 text-white rounded-full shadow-2xl flex items-center justify-center z-40 transition-transform active:scale-95">
              <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
              </svg>
            </button>
          </Link>

          {/* Bottom Navigation */}
          <div className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur border-t border-gray-200 z-30">
            <div className="flex justify-around items-center py-1.5 px-1">
              {adminTabs.map((tab) => {
                const Icon = tab.icon
                const isActive = activeTab === tab.id
                return (
                  <button
                    key={tab.id}
                    onClick={() => handleTabChange(tab.id)}
                    className="flex flex-col items-center gap-0.5 px-2 py-1.5 min-w-[48px]"
                  >
                    {isActive ? (
                      <div className="w-10 h-10 bg-purple-600 rounded-xl flex items-center justify-center shadow-sm">
                        <Icon className="h-5 w-5 text-white" />
                      </div>
                    ) : (
                      <div className="w-10 h-10 flex items-center justify-center">
                        <Icon className="h-5 w-5 text-gray-400" />
                      </div>
                    )}
                    <span className={`text-[9px] font-medium ${isActive ? "text-purple-600" : "text-gray-400"}`}>
                      {tab.label.split(" ")[0]}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* ── Desktop View ──────────────────────────────────────────────────── */}
        <div className="hidden md:block w-full max-w-7xl mx-auto p-4">
          <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
            <DashboardHeader title="Admin Dashboard" />
            <div className="p-6">
              <div className="flex flex-col space-y-6">

                {/* Top Actions + Date Filter */}
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
                  <div className="flex gap-3 flex-wrap">
                    <Link href="/simple-loading-task">
                      <button className="bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 text-white px-5 py-2.5 rounded-lg font-semibold shadow-sm hover:shadow-md transition-all text-sm">
                        + Create New DO
                      </button>
                    </Link>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="relative">
                      <input
                        type="date"
                        value={dateFilter}
                        onChange={handleDateChange}
                        className="border border-gray-300 rounded-lg px-3 py-2 w-40 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white shadow-sm"
                        style={{ colorScheme: "light" }}
                      />
                      <Calendar className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                    </div>
                    {dateFilter ? (
                      <>
                        <button
                          onClick={showAllData}
                          className="flex items-center gap-1 text-gray-600 hover:text-gray-800 text-sm font-medium px-3 py-2 rounded-lg hover:bg-gray-100 transition-colors"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Show All</span>
                        </button>
                        {dateFilter !== getTodayDate() && (
                          <button
                            onClick={goToToday}
                            className="text-blue-600 hover:text-blue-800 text-sm font-medium px-3 py-2 rounded-lg hover:bg-blue-50 transition-colors"
                          >
                            Today
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="text-sm text-green-600 font-medium bg-green-50 px-3 py-1 rounded-full border border-green-200">
                          📊 All Data
                        </span>
                        <button
                          onClick={goToToday}
                          className="text-blue-600 hover:text-blue-800 text-sm font-medium px-3 py-2 rounded-lg hover:bg-blue-50 transition-colors"
                        >
                          Today
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Main Tabs */}
                <div className="border-b border-gray-200">
                  <div className="flex flex-wrap gap-2 sm:gap-0 -mb-px overflow-x-auto">
                    {adminTabs.map((tab) => {
                      const Icon = tab.icon
                      const isActive = activeTab === tab.id
                      return (
                        <button
                          key={tab.id}
                          onClick={() => handleTabChange(tab.id)}
                          className={`flex items-center gap-2 px-4 sm:px-6 py-3 text-sm font-medium transition-colors whitespace-nowrap ${isActive
                            ? "text-blue-600 border-b-2 border-blue-600"
                            : "text-gray-600 hover:text-gray-800 hover:border-b-2 hover:border-gray-300"
                            }`}
                        >
                          <Icon className="h-4 w-4" />
                          {tab.label}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Content */}
                <div className="w-full min-w-0">
                  {activeTab === "live" && <LiveBaysBoard defaultShowAllBays />}
                  {activeTab === "dos" && <AdminOperationsView dateFilter={dateFilter} />}
                  {activeTab === "supervisors" && <SupervisorTable dateFilter={dateFilter} searchQuery="" />}
                  {activeTab === "bays" && <BayTable dateFilter={dateFilter} searchQuery="" />}
                  {activeTab === "loaders" && <CompactLoaderTable dateFilter={dateFilter} searchQuery="" />}
                  {activeTab === "statistics" && <ComprehensiveStatsDashboard selectedDate={dateFilter} />}
                  {activeTab === "manage" && <MasterDataManager />}
                </div>

              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Modals */}
      <CreateUserModal
        open={createUserModalOpen}
        onOpenChange={setCreateUserModalOpen}
        onSuccess={() => console.log("User created")}
      />
      <CreateProductModal
        open={createProductModalOpen}
        onOpenChange={setCreateProductModalOpen}
        onSuccess={() => console.log("Product created")}
      />
    </div>
  )
}

export default function AdminDashboard() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <AdminDashboardContent />
    </Suspense>
  )
}

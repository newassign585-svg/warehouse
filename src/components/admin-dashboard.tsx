"use client"

import type React from "react"
import { useState, useEffect, useCallback, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import DashboardHeader from "@/components/dashboard-header"
import EnhancedDOTable from "@/components/do-table"
import LoadingTable from "@/components/loading-table"
import SupervisorTable from "@/components/supervisor-table"
import BayTable from "@/components/bay-table"
import CompactLoaderTable from "@/components/compact-loader-table"
import ComprehensiveStatsDashboard from "@/components/comprehensive-stats-dashboard"
import Sidebar from "@/components/sidebar"
import Link from "next/link"
import { Calendar, RotateCcw, Users, MapPin, FileText } from "lucide-react"

interface AdminDashboardContentProps {
  isInitialized: boolean
}

function AdminDashboardContent({ isInitialized }: AdminDashboardContentProps) {
  const router = useRouter()
  const searchParams = useSearchParams()

  const [dateFilter, setDateFilter] = useState<string>("")
  const [activeTab, setActiveTab] = useState(() => searchParams.get("tab") || "do-overview")

  // Get today's date in YYYY-MM-DD format
  const getTodayDate = useCallback(() => {
    const today = new Date()
    const yyyy = today.getFullYear()
    const mm = String(today.getMonth() + 1).padStart(2, "0")
    const dd = String(today.getDate()).padStart(2, "0")
    return `${yyyy}-${mm}-${dd}`
  }, [])

  // Initialize date from URL params
  useEffect(() => {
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
  }, [searchParams, router, getTodayDate])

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

  // Format date for display (DD/MM/YYYY)
  const formatDateForDisplay = useCallback((dateString: string) => {
    if (!dateString) return ""
    const date = new Date(dateString)
    return date.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    })
  }, [])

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
        <Sidebar />
        <main className="flex-1 min-w-0 flex items-center justify-center">
          <div className="text-gray-500">Loading...</div>
        </main>
      </div>
    )
  }

  // Tab configuration for admin - all available functions
  const adminTabs = [
    { id: "do-overview", label: "DO Overview", icon: FileText },
    { id: "loading-all", label: "Loading Tasks", icon: FileText },
    { id: "loading-assigned", label: "Assigned Loading", icon: Users },
    { id: "supervisors", label: "Supervisors", icon: Users },
    { id: "bays", label: "Bays", icon: MapPin },
    { id: "loaders", label: "Loaders", icon: Users },
    { id: "statistics", label: "Statistics", icon: FileText },
  ]

  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar />
      <main className="flex-1 min-w-0">
        <div className="w-full max-w-7xl mx-auto p-2 sm:p-4">
          <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
            <DashboardHeader title="Admin Dashboard - Complete Control" />
            <div className="p-4 sm:p-6">
              <div className="flex flex-col space-y-6">
                {/* Top Actions - Create New DO with full edit capabilities */}
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
                  <Link href="/create-do" className="w-full sm:w-auto">
                    <button className="w-full sm:w-auto bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 text-white px-6 py-3 rounded-lg font-semibold shadow-sm hover:shadow-md transition-all duration-200 text-sm sm:text-base">
                      + Create New DO
                    </button>
                  </Link>

                  {/* Date Filter */}
                  <div className="flex items-center gap-3 flex-wrap">
                    <div className="relative">
                      <input
                        type="date"
                        value={dateFilter}
                        onChange={handleDateChange}
                        className="border border-gray-300 rounded-lg px-3 py-2 w-40 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white shadow-sm"
                        style={{
                          colorScheme: "light",
                          direction: "ltr",
                        }}
                      />
                      <Calendar className="absolute right-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                    </div>

                    {/* Filter Actions */}
                    <div className="flex items-center gap-2">
                      {dateFilter ? (
                        <>
                          <span className="text-sm text-blue-600 font-medium bg-blue-50 px-3 py-1 rounded-full border border-blue-200">
                            📅 {formatDateForDisplay(dateFilter)}
                          </span>
                          <button
                            onClick={showAllData}
                            className="text-gray-600 hover:text-gray-800 text-sm font-medium px-3 py-2 rounded-lg hover:bg-gray-100 transition-colors flex items-center gap-1"
                            title="Show all data"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Show All</span>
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
                </div>

                {/* Tabs for different views */}
                <div className="border-b border-gray-200">
                  <div className="flex flex-wrap gap-2 sm:gap-0 -mb-px overflow-x-auto">
                    {adminTabs.map((tab) => {
                      const Icon = tab.icon
                      const isActive = activeTab === tab.id
                      return (
                        <button
                          key={tab.id}
                          onClick={() => handleTabChange(tab.id)}
                          className={`flex items-center gap-2 px-3 sm:px-6 py-3 text-sm sm:text-base font-medium transition-colors whitespace-nowrap ${
                            isActive
                              ? "text-blue-600 border-b-2 border-blue-600"
                              : "text-gray-600 hover:text-gray-800 hover:border-b-2 hover:border-gray-300"
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                          <span className="hidden sm:inline">{tab.label}</span>
                          <span className="sm:hidden text-xs">{tab.label.split(" ")[0]}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Content area with full edit and create capabilities */}
                <div className="w-full min-w-0">
                  {activeTab === "do-overview" && (
                    <div key="do-overview">
                      <EnhancedDOTable key={`${dateFilter}-${Date.now()}`} dateFilter={dateFilter} />
                    </div>
                  )}

                  {activeTab === "loading-all" && (
                    <div key="loading-all">
                      <LoadingTable filterStatus="all" dateFilter={dateFilter} searchQuery="" assignedSubFilter="all" />
                    </div>
                  )}

                  {activeTab === "loading-assigned" && (
                    <div key="loading-assigned">
                      <LoadingTable filterStatus="assigned" dateFilter={dateFilter} searchQuery="" />
                    </div>
                  )}

                  {activeTab === "supervisors" && (
                    <div key="supervisors">
                      <SupervisorTable dateFilter={dateFilter} searchQuery="" />
                    </div>
                  )}

                  {activeTab === "bays" && (
                    <div key="bays">
                      <BayTable dateFilter={dateFilter} searchQuery="" />
                    </div>
                  )}

                  {activeTab === "loaders" && (
                    <div key="loaders">
                      <CompactLoaderTable dateFilter={dateFilter} searchQuery="" />
                    </div>
                  )}

                  {activeTab === "statistics" && (
                    <div key="statistics">
                      <ComprehensiveStatsDashboard selectedDate={dateFilter} />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

export default function AdminDashboard() {
  const [isInitialized, setIsInitialized] = useState(false)

  useEffect(() => {
    setIsInitialized(true)
  }, [])

  return (
    <Suspense fallback={<div>Loading...</div>}>
      <AdminDashboardContent isInitialized={isInitialized} />
    </Suspense>
  )
}

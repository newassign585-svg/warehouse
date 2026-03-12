"use client"

import type React from "react"
import { useState, useEffect, useCallback, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import DashboardHeader from "@/components/dashboard-header"
import EnhancedDOTable from "@/components/do-table"
import Sidebar from "@/components/sidebar"
import Link from "next/link"
import { Calendar, RotateCcw } from "lucide-react"

function DODashboardContent() {
  const router = useRouter()
  const searchParams = useSearchParams()

  // Simplified date state management
  const [dateFilter, setDateFilter] = useState<string>("")
  const [isInitialized, setIsInitialized] = useState(false)

  // Get today's date in YYYY-MM-DD format
  const getTodayDate = useCallback(() => {
    const today = new Date()
    const yyyy = today.getFullYear()
    const mm = String(today.getMonth() + 1).padStart(2, "0")
    const dd = String(today.getDate()).padStart(2, "0")
    return `${yyyy}-${mm}-${dd}`
  }, [])

  // Initialize date from URL params only once
  useEffect(() => {
    if (!isInitialized) {
      const dateFromParams = searchParams.get("date")
      if (dateFromParams) {
        setDateFilter(dateFromParams)
      } else {
        // Set today's date as default
        const today = getTodayDate()
        setDateFilter(today)
        // Update URL with today's date
        const params = new URLSearchParams(searchParams.toString())
        params.set("date", today)
        router.replace(`/dashboard?${params.toString()}`, { scroll: false })
      }
      setIsInitialized(true)
    }
  }, [searchParams, isInitialized, router, getTodayDate])

  // Handle date changes
  const handleDateChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const newDate = event.target.value
      setDateFilter(newDate)

      // Update URL
      const params = new URLSearchParams(searchParams.toString())
      if (newDate) {
        params.set("date", newDate)
      } else {
        params.delete("date")
      }
      router.push(`/dashboard?${params.toString()}`, { scroll: false })
    },
    [router, searchParams],
  )

  // Show all data (remove date filter)
  const showAllData = useCallback(() => {
    setDateFilter("")
    const params = new URLSearchParams(searchParams.toString())
    params.delete("date")
    router.push(`/dashboard?${params.toString()}`, { scroll: false })
  }, [router, searchParams])

  // Go to today's date
  const goToToday = useCallback(() => {
    const today = getTodayDate()
    setDateFilter(today)
    const params = new URLSearchParams(searchParams.toString())
    params.set("date", today)
    router.push(`/dashboard?${params.toString()}`, { scroll: false })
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

  // Don't render until initialized to prevent hydration issues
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

  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar />
      <main className="flex-1 min-w-0">
        <div className="w-full max-w-7xl mx-auto p-2 sm:p-4">
          <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
            <DashboardHeader title="DO Dashboard" />
            <div className="p-4 sm:p-6">
              <div className="flex flex-col space-y-6">
                {/* Enhanced Header Actions */}
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
                  <Link href="/create-do" className="w-full sm:w-auto">
                    <button className="w-full sm:w-auto bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 text-white px-6 py-3 rounded-lg font-semibold shadow-sm hover:shadow-md transition-all duration-200 text-sm sm:text-base">
                      + Create New DO
                    </button>
                  </Link>

                  {/* Enhanced Date Filter */}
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

                    {/* Filter Status and Actions */}
                    <div className="flex items-center gap-2">
                      {dateFilter ? (
                        <>
                          {/* <span className="text-sm text-blue-600 font-medium bg-blue-50 px-3 py-1 rounded-full border border-blue-200">
                            📅 {formatDateForDisplay(dateFilter)}
                          </span> */}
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
                          {/* <span className="text-sm text-green-600 font-medium bg-green-50 px-3 py-1 rounded-full border border-green-200">
                            📊 All Data
                          </span> */}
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

                {/* Enhanced Table Container */}
                <div className="w-full min-w-0 overflow-hidden">
                  <EnhancedDOTable key={`${dateFilter}-${Date.now()}`} dateFilter={dateFilter} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

export default function DODashboard() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <DODashboardContent />
    </Suspense>
  )
}

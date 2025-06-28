"use client"

import type React from "react"

import { useState } from "react"
import DashboardHeader from "@/components/dashboard-header"
import EnhancedDOTable from "@/components/do-table"
import Sidebar from "@/components/sidebar"
import Link from "next/link"
import { Calendar } from "lucide-react"

export default function DODashboard() {
  const now = new Date()
  const [dateFilter, setDateFilter] = useState<string>(now.toISOString().split("T")[0])

  const handleDateChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setDateFilter(event.target.value)
  }

  const clearDateFilter = () => {
    setDateFilter("")
  }

  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar />
      <main className="flex-1 min-w-0">
        <div className="w-full max-w-7xl mx-auto p-2 sm:p-4">
          {/* Notification Badge - Hidden on mobile, responsive positioning */}
          <div className="hidden sm:block absolute top-4 right-4 lg:right-8">
            {/* <div className="flex items-center justify-center w-12 h-12 lg:w-16 lg:h-16 rounded-full border-2 border-gray-300 bg-white shadow-sm">
            </div> */}
          </div>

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
                  <div className="flex items-center gap-3">
                    <div className="relative">
                      <input
                        type="date"
                        value={dateFilter}
                        onChange={handleDateChange}
                        className="border border-gray-300 rounded-lg px-3 py-2 w-40 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white shadow-sm"
                        placeholder="Filter by date"
                      />
                      <Calendar className="absolute right-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                    </div>
                    {dateFilter && (
                      <button
                        onClick={clearDateFilter}
                        className="text-gray-500 hover:text-gray-700 text-sm font-medium px-3 py-2 rounded-lg hover:bg-gray-100 transition-colors"
                      >
                        Show All
                      </button>
                    )}
                  </div>
                </div>

                {/* Enhanced Table Container with Tabs */}
                <div className="w-full min-w-0 overflow-hidden">
                  <EnhancedDOTable dateFilter={dateFilter} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

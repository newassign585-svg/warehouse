"use client"
import DashboardHeader from "@/components/dashboard-header"
import LoadingTable from "@/components/loading-table"
import Sidebar from "@/components/sidebar"
import { useUser } from "@/lib/user-context"
import Link from "next/link"
import { Calendar } from "lucide-react"

export default function LoadingDashboard() {
  const { isWareHouseIncharge } = useUser()

  return (
    <div className="flex min-h-screen bg-gray-50 overflow-hidden">
      <Sidebar />
      <main className="flex-1 min-w-0 overflow-hidden">
        <div className="relative h-full">
          {/* Notification Badge - Fixed positioning */}
          <div className="hidden sm:block fixed top-4 right-4 z-10">
            <div className="flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-full border-2 border-gray-300 bg-white shadow-sm">
              <span className="text-sm sm:text-base font-medium text-gray-700">2</span>
            </div>
          </div>

          <div className="h-full overflow-auto">
            <div className="max-w-full mx-auto p-2 sm:p-4">
              <div className="bg-white border border-gray-200 rounded-lg shadow-sm">
                <DashboardHeader title="Loading Dashboard" />
                <div className="p-3 sm:p-6">
                  <div className="space-y-4 sm:space-y-6">
                    {/* Header Actions */}
                    <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
                      {!isWareHouseIncharge && (
                        <Link href="/loading-form" className="w-full sm:w-auto">
                          <button className="w-full sm:w-auto bg-blue-100 text-blue-800 px-4 py-2 rounded-md font-medium hover:bg-blue-200 transition-colors text-sm">
                            Start New Loading
                          </button>
                        </Link>
                      )}

                      {/* Date Filter */}
                      <div className="flex items-center gap-2 justify-end">
                        <input
                          type="text"
                          defaultValue="1/1/10"
                          className="border border-gray-300 rounded-md px-2 py-1.5 w-20 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                          placeholder="Date"
                        />
                        <button className="border border-gray-300 rounded-md p-1.5 hover:bg-gray-50 transition-colors">
                          <Calendar className="h-4 w-4 text-gray-500" />
                        </button>
                      </div>
                    </div>

                    {/* Table Container */}
                    <LoadingTable />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

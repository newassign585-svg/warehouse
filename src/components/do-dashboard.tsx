import DashboardHeader from "@/components/dashboard-header"
import DOTable from "@/components/do-table"
import Sidebar from "@/components/sidebar"
import Link from "next/link"
import { Calendar } from "lucide-react"

export default function DODashboard() {
  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar />
      <main className="flex-1 min-w-0">
        <div className="w-full max-w-6xl mx-auto p-2 sm:p-4">
          {/* Notification Badge - Hidden on mobile, responsive positioning */}
          <div className="hidden sm:block absolute top-4 right-4 lg:right-8">
            <div className="flex items-center justify-center w-12 h-12 lg:w-16 lg:h-16 rounded-full border-2 border-gray-300 bg-white shadow-sm">
              <span className="text-lg lg:text-xl font-medium text-gray-700">2</span>
            </div>
          </div>

          <div className="bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden">
            <DashboardHeader title="DO Dashboard" />
            <div className="p-3 sm:p-6">
              <div className="flex flex-col space-y-4 sm:space-y-6">
                {/* Header Actions - Responsive layout */}
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 sm:gap-4">
                  <Link href="/create-do" className="w-full sm:w-auto">
                    <button className="w-full sm:w-auto bg-green-100 text-green-800 px-4 sm:px-6 py-2 sm:py-2.5 rounded-md font-medium hover:bg-green-200 transition-colors text-sm sm:text-base">
                      Create New DO
                    </button>
                  </Link>

                  {/* Date Filter - Responsive */}
                  <div className="flex items-center gap-2 justify-end">
                    <div className="relative">
                      <input
                        type="text"
                        defaultValue="1/1/10"
                        className="border border-gray-300 rounded-md px-2 sm:px-3 py-1.5 sm:py-2 w-20 sm:w-24 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                        placeholder="Date"
                      />
                    </div>
                    <button className="border border-gray-300 rounded-md p-1.5 sm:p-2 hover:bg-gray-50 transition-colors">
                      <Calendar className="h-3 w-3 sm:h-4 sm:w-4 text-gray-500" />
                    </button>
                  </div>
                </div>

                {/* Table Container - Responsive */}
                <div className="w-full min-w-0 overflow-hidden">
                  <DOTable />
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

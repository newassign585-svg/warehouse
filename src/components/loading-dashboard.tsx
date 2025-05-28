'use client'
import DashboardHeader from "@/components/dashboard-header"
import LoadingTable from "@/components/loading-table"
import Sidebar from "@/components/sidebar"
import { useUser, } from "@/lib/user-context"
import Link from "next/link"

export default function LoadingDashboard() {
    const { user, isWareHouseIncharge } = useUser()
  
  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar />
      <main className="flex-1">
        <div className="relative w-full max-w-6xl mx-auto p-4">
          <div className="absolute -top-16 right-4">
            <div className="flex items-center justify-center w-16 h-16 rounded-full border-2 border-gray-300 bg-white">
              <span className="text-xl font-medium text-gray-700">2</span>
            </div>
          </div>
          <div className="bg-white border border-gray-200 rounded-lg shadow-sm">
            <DashboardHeader title="Loading Dashboard" />
            <div className="p-6">
              <div className="flex flex-col space-y-6">
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
                  {!isWareHouseIncharge && <Link href="/loading-form">
                    <button className="bg-blue-100 text-blue-800 px-6 py-2 rounded-md font-medium hover:bg-blue-200 transition-colors">
                      Start New Loading
                    </button>
                  </Link>}
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <input
                        type="text"
                        defaultValue="1/1/10"
                        className="border border-gray-300 rounded-md px-3 py-2 w-24 text-sm"
                      />
                    </div>
                    <button className="border border-gray-300 rounded-md p-2">
                      <CalendarIcon className="h-4 w-4 text-gray-500" />
                    </button>
                  </div>
                </div>
                <LoadingTable />
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

function CalendarIcon(props) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
      <line x1="16" x2="16" y1="2" y2="6" />
      <line x1="8" x2="8" y1="2" y2="6" />
      <line x1="3" x2="21" y1="10" y2="10" />
    </svg>
  )
}

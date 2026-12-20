"use client"

import { ArrowLeft } from "lucide-react"
import Link from "next/link"

export default function AccountPage() {
  const today = new Date()
  const formattedDate = today.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
  const formattedTime = today.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  })

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="max-w-md mx-auto bg-white rounded-lg shadow-sm border border-gray-200">
        <div className="p-6">
          <div className="flex items-center gap-2 mb-6">
            <Link href="/dashboard" className="text-gray-500 hover:text-gray-700">
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <h1 className="text-xl font-semibold">Account</h1>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-500 mb-1">Name (Read only)</label>
              <div className="p-2 bg-gray-100 rounded-md text-gray-800">John Doe</div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-500 mb-1">Role (Read only)</label>
              <div className="p-2 bg-gray-100 rounded-md text-gray-800">Loading SV</div>
            </div>

            <div>
             <label className="block text-sm font-medium text-gray-500 mb-1">Today&apos;s Attendance</label>
              <div className="p-2 bg-gray-100 rounded-md text-gray-800">
                {formattedDate} at {formattedTime}
              </div>
            </div>

            <div className="p-3 bg-yellow-50 border border-yellow-200 rounded-md text-yellow-800 text-sm">
              Message: You are late for your shift time.
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

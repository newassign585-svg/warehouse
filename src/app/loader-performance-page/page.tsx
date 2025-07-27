"use client"

import { Suspense } from "react"
import LoaderPerformanceDashboard from "@/components/loader-performance-dashboard"
import Sidebar from "@/components/sidebar"

function LoaderPerformancePageContent() {
  return (
    <div className="flex min-h-screen bg-gradient-to-br from-gray-50 to-blue-50/30">
      <Sidebar />
      <div className="flex-1 md:ml-0">
        <LoaderPerformanceDashboard />
      </div>
    </div>
  )
}

export default function LoaderPerformancePage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <LoaderPerformancePageContent />
    </Suspense>
  )
}

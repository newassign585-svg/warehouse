"use client"

import { Suspense } from "react"
import WarehouseSpectatorDashboard from "@/components/warehouse-spectator-dashboard-v2"

function SpectatorContent() {
  return <WarehouseSpectatorDashboard />
}

export default function SpectatorPage() {
  return (
    <Suspense fallback={
      <div className="flex justify-center items-center min-h-screen bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-500 font-medium">Loading warehouse spectator dashboard...</p>
          <p className="text-gray-400 text-sm mt-1">Fetching warehouse-style operations view</p>
        </div>
      </div>
    }>
      <SpectatorContent />
    </Suspense>
  )
}
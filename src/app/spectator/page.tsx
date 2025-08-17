"use client"

import { Suspense } from "react"
import EnhancedSpectatorDashboard from "@/components/enhanced-spectator-dashboard"

function SpectatorContent() {
  return <EnhancedSpectatorDashboard />
}

export default function SpectatorPage() {
  return (
    <Suspense fallback={
      <div className="flex justify-center items-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-500">Loading spectator view...</p>
        </div>
      </div>
    }>
      <SpectatorContent />
    </Suspense>
  )
}
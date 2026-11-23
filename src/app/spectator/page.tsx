"use client"

import { Suspense } from "react"
import DispatchDashboard from "@/components/dispatch-dashboard"
import AIChatWidget from "@/components/ai-chat-widget"

function Loading() {
  return (
    <div className="flex justify-center items-center min-h-screen bg-gray-50">
      <div className="text-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-800 mx-auto mb-4" />
        <p className="text-gray-500 text-sm font-medium">Loading dispatch overview…</p>
      </div>
    </div>
  )
}

export default function SpectatorPage() {
  return (
    <>
      <Suspense fallback={<Loading />}>
        <DispatchDashboard />
      </Suspense>

      {/* AI Chat — floating button bottom-right, mobile-friendly bottom sheet */}
      <AIChatWidget />
    </>
  )
}
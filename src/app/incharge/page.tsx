"use client"

import { Suspense } from "react"
import BayInchargeDashboard from "@/components/bay-incharge-dashboard"

export default function BayInchargePage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-gray-500">Loading Bay Incharge...</div>}>
      <BayInchargeDashboard />
    </Suspense>
  )
}

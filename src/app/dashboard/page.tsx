"use client"

import AdminDashboard from "@/components/admin-dashboard"
import BayInchargeDashboard from "@/components/bay-incharge-dashboard"
import DODashboard from "@/components/do-dashboard" // Added import for DODashboard
import LoadingDashboard from "@/components/loading-dashboard" // Added import for LoadingDashboard
import { useUser } from "@/lib/user-context"
import { Suspense } from "react" // Added import for Suspense

function DashboardContent() {
  const { isDOSupervisor, isAdmin, isWareHouseIncharge } = useUser()

  if (isAdmin) {
    return <AdminDashboard />
  }

  if (isWareHouseIncharge) {
    return <BayInchargeDashboard />
  }

  if (isDOSupervisor) {
    return <DODashboard />
  }

  return <LoadingDashboard />
}

export default function Dashboard() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <DashboardContent />
    </Suspense>
  )
}

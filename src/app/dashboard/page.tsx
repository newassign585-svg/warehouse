"use client"
import { Suspense } from "react"
import LoadingDashboard from "@/components/loading-dashboard"
import DODashboard from "@/components/do-dashboard"
import { useUser } from "@/lib/user-context"

function DashboardContent() {
  const { isDOSupervisor } = useUser()
  console.log("the user data is ", useUser())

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

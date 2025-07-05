"use client"
import LoadingDashboard from "@/components/loading-dashboard"
import DODashboard from "@/components/do-dashboard"
import { useUser } from "@/lib/user-context"

export default function Dashboard() {
  return <DashboardContent />
}

function DashboardContent() {
  const { isDOSupervisor } = useUser()
  console.log("the user data is ", useUser())

  if (isDOSupervisor) {
    return <DODashboard />
  }

  return <LoadingDashboard />
}

import { Suspense } from "react"
import SupervisorDailyReportContent from "./report-content"

export default function SupervisorDailyReportPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center min-h-screen text-gray-500">Loading…</div>}>
      <SupervisorDailyReportContent />
    </Suspense>
  )
}

import { Suspense } from "react"
import LoadingTimerContent from "./loading-timer-content"

function LoadingTimerLoading() {
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="text-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
        <p className="text-gray-600">Loading task data...</p>
      </div>
    </div>
  )
}

export default function LoadingTimerPage() {
  return (
    <Suspense fallback={<LoadingTimerLoading />}>
      <LoadingTimerContent />
    </Suspense>
  )
}

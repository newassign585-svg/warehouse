import { Suspense } from "react"
import LoadingFormContent from "./loading-form-content"

function LoadingFormLoading() {
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="text-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-4"></div>
        <p className="text-gray-600">Loading form...</p>
      </div>
    </div>
  )
}

export default function LoadingFormPage() {
  return (
    <Suspense fallback={<LoadingFormLoading />}>
      <LoadingFormContent />
    </Suspense>
  )
}

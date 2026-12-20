import { Suspense } from "react"
import LoginFormContent from "./login-form-content"

function LoginFormLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-900">
      <div className="text-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-400 mx-auto mb-4" />
        <p className="text-gray-400 text-sm">Loading…</p>
      </div>
    </div>
  )
}

export default function LoginFormPage() {
  return (
    <Suspense fallback={<LoginFormLoading />}>
      <LoginFormContent />
    </Suspense>
  )
}

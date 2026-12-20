"use client"

import { Suspense } from "react"
import CreateLiveDoForm from "@/components/create-live-do-form"

export default function SupervisorCreateDOPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-gray-50">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-600" />
        </div>
      }
    >
      <CreateLiveDoForm initialTaskType="loading" showProductCode />
    </Suspense>
  )
}

"use client"

import { Suspense } from "react"
import CreateLiveDoForm from "@/components/create-live-do-form"

export default function SimpleUnloadingTaskPage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-orange-600" />
      </div>
    }>
      <CreateLiveDoForm initialTaskType="unloading" />
    </Suspense>
  )
}

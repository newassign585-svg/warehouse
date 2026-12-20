"use client"

import { useState, useMemo } from "react"
import { Package, Search, X } from "lucide-react"
import { AvailableDoCard } from "@/components/available-do-card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { getTaskDoNumbers, getTaskVehicleNo, type LiveDoTask } from "@/types/live-do-types"

function normToken(val: string): string {
  return val.replace(/\s+/g, "").toLowerCase()
}

function matchesExactVehicleOrDo(task: LiveDoTask, query: string): boolean {
  const qNorm = normToken(query)
  if (!qNorm) return false
  if (normToken(getTaskVehicleNo(task)) === qNorm) return true
  return getTaskDoNumbers(task).some((num) => normToken(num) === qNorm)
}

/**
 * Strict DO lookup panel for Loading Supervisors (mobile & desktop).
 * Never shows partial suggestions — renders matching DO(s) only for an exact
 * full Vehicle Number or exact DO Number.
 */
export function DoLookupPanel({
  availablePoolDos,
  gridColsClass = "grid-cols-1",
}: {
  availablePoolDos: LiveDoTask[]
  gridColsClass?: string
}) {
  const [lookupQuery, setLookupQuery] = useState("")
  const [submittedQuery, setSubmittedQuery] = useState("")

  const trimmed = lookupQuery.trim()
  const activeQuery = submittedQuery.trim() || trimmed

  const matchingDos = useMemo(() => {
    if (!activeQuery) return []
    const qNorm = normToken(activeQuery)
    // Live exact match for full vehicle number or exact submitted DO/vehicle;
    // never match partial/prefix substrings.
    return availablePoolDos.filter((job) => {
      if (submittedQuery.trim()) {
        return matchesExactVehicleOrDo(job, submittedQuery)
      }
      if (normToken(getTaskVehicleNo(job)) === qNorm) return true
      return getTaskDoNumbers(job).some((num) => normToken(num) === qNorm)
    })
  }, [availablePoolDos, activeQuery, submittedQuery])

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!trimmed) return
    setSubmittedQuery(trimmed)
  }

  return (
    <div className="bg-white border border-gray-200/90 rounded-2xl p-3.5 sm:p-4 shadow-sm space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
          <Package className="h-4 w-4 text-purple-600" />
          Find &amp; Start DO
        </h3>
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={lookupQuery}
            onChange={(e) => {
              setLookupQuery(e.target.value)
              if (submittedQuery) setSubmittedQuery("")
            }}
            placeholder="Enter full Truck No (e.g. MH 08 AS 6789) or DO No..."
            className="pl-9 pr-9 h-10 text-sm rounded-xl border-2 border-purple-200 focus-visible:ring-purple-400"
          />
          {lookupQuery && (
            <button
              type="button"
              onClick={() => {
                setLookupQuery("")
                setSubmittedQuery("")
              }}
              aria-label="Clear lookup"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <Button
          type="submit"
          disabled={!trimmed}
          className="h-10 px-4 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex-shrink-0"
        >
          Find
        </Button>
      </form>

      {matchingDos.length > 0 ? (
        <div className={`grid gap-3 ${gridColsClass}`}>
          {matchingDos.map((job) => (
            <AvailableDoCard key={job.id} task={job} />
          ))}
        </div>
      ) : (
        submittedQuery.trim() && (
          <p className="text-xs text-gray-500 text-center py-2">
            No pending DO found for &ldquo;{submittedQuery.trim()}&rdquo;. Enter the full Vehicle Number or DO Number.
          </p>
        )
      )}
    </div>
  )
}

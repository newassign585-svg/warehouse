"use client"

import { useState, useMemo } from "react"
import { Package, Search, X } from "lucide-react"
import { AvailableDoCard } from "@/components/available-do-card"
import { Input } from "@/components/ui/input"
import { taskMatchesSearch, type LiveDoTask } from "@/types/live-do-types"

/**
 * Minimalist DO lookup panel for Loading Supervisors (mobile & desktop).
 * Supervisors enter a Truck Number or Physical DO Number to locate and start a DO.
 */
export function DoLookupPanel({
  availablePoolDos,
  gridColsClass = "grid-cols-1",
}: {
  availablePoolDos: LiveDoTask[]
  gridColsClass?: string
}) {
  const [lookupQuery, setLookupQuery] = useState("")

  const trimmed = lookupQuery.trim()

  const matchingDos = useMemo(() => {
    if (!trimmed) return []
    return availablePoolDos.filter((job) => taskMatchesSearch(job, trimmed))
  }, [availablePoolDos, trimmed])

  return (
    <div className="bg-white border border-gray-200/90 rounded-2xl p-3.5 sm:p-4 shadow-sm space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
          <Package className="h-4 w-4 text-purple-600" />
          Find &amp; Start DO
        </h3>
      </div>

      <div className="relative">
        <Search className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input
          value={lookupQuery}
          onChange={(e) => setLookupQuery(e.target.value)}
          placeholder="Enter Truck Number or Physical DO Number..."
          className="pl-9 pr-9 h-10 text-sm rounded-xl border-2 border-purple-200 focus-visible:ring-purple-400"
        />
        {lookupQuery && (
          <button
            type="button"
            onClick={() => setLookupQuery("")}
            aria-label="Clear lookup"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {trimmed &&
        (matchingDos.length === 0 ? (
          <p className="text-xs text-gray-500 text-center py-2">
            No pending DO found for &ldquo;{trimmed}&rdquo;.
          </p>
        ) : (
          <div className={`grid gap-3 ${gridColsClass}`}>
            {matchingDos.map((job) => (
              <AvailableDoCard key={job.id} task={job} />
            ))}
          </div>
        ))}
    </div>
  )
}

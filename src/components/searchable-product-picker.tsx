"use client"

import { useState, useMemo } from "react"
import { Check, ChevronDown, Search, X } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

export interface SearchableProductOption {
  id: number
  value: string
  name: string
}

interface SearchableProductPickerProps {
  options: SearchableProductOption[]
  selectedValue: string
  matchBy: "id" | "value"
  onSelect: (selected: string) => void
  disabled?: boolean
  showProductCode?: boolean
  placeholder?: string
  triggerClassName?: string
  renderTriggerContent?: () => React.ReactNode
}

export default function SearchableProductPicker({
  options,
  selectedValue,
  matchBy,
  onSelect,
  disabled = false,
  showProductCode = false,
  placeholder = "Select…",
  triggerClassName = "",
  renderTriggerContent,
}: SearchableProductPickerProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")

  const selectedOption = useMemo(() => {
    if (!selectedValue) return null
    return (
      options.find((opt) =>
        matchBy === "id" ? String(opt.id) === selectedValue : opt.value === selectedValue,
      ) ?? null
    )
  }, [options, selectedValue, matchBy])

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    return options.filter(
      (opt) => opt.name.toLowerCase().includes(q) || opt.value.toLowerCase().includes(q),
    )
  }, [options, query])

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (!nextOpen) setQuery("")
  }

  const handleChoose = (opt: SearchableProductOption) => {
    onSelect(matchBy === "id" ? String(opt.id) : opt.value)
    setOpen(false)
    setQuery("")
  }

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={`flex items-center justify-between gap-1.5 rounded-md border border-gray-200 bg-white text-left transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 ${triggerClassName}`}
      >
        <div className="min-w-0 flex-1">
          {renderTriggerContent ? (
            renderTriggerContent()
          ) : selectedOption ? (
            <span className="block truncate text-xs font-medium text-gray-800">
              {selectedOption.name}
            </span>
          ) : (
            <span className="block truncate text-xs text-gray-400">{placeholder}</span>
          )}
        </div>
        <ChevronDown className="h-3.5 w-3.5 text-gray-400 flex-shrink-0" />
      </button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="top-4 translate-y-0 sm:top-[50%] sm:translate-y-[-50%] w-[calc(100vw-1.5rem)] max-w-md p-0 gap-0 overflow-hidden rounded-2xl">
          <DialogHeader className="px-4 pt-3.5 pb-2 border-b border-gray-100">
            <DialogTitle className="text-sm font-bold text-gray-900">
              Select Product
            </DialogTitle>
          </DialogHeader>

          <div className="p-3 border-b border-gray-100 bg-gray-50/70">
            <div className="flex items-center gap-2 bg-white border border-gray-200 rounded-xl px-3 py-2 focus-within:border-purple-500 focus-within:ring-1 focus-within:ring-purple-500">
              <Search className="h-4 w-4 text-gray-400 flex-shrink-0" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={showProductCode ? "Search by code or name…" : "Search products…"}
                className="w-full bg-transparent text-base sm:text-sm text-gray-900 outline-none placeholder:text-gray-400"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="p-0.5 text-gray-400 hover:text-gray-600"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-[48vh] sm:max-h-[55vh] overflow-y-auto divide-y divide-gray-100">
            {filteredOptions.length === 0 ? (
              <div className="py-8 text-center text-xs text-gray-400">
                No products match &ldquo;{query}&rdquo;
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected =
                  selectedValue !== "" &&
                  (matchBy === "id" ? String(opt.id) === selectedValue : opt.value === selectedValue)
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleChoose(opt)}
                    className={`w-full px-4 py-3 text-left flex items-center justify-between gap-2 transition-colors ${
                      isSelected ? "bg-purple-50/80" : "hover:bg-gray-50 active:bg-purple-50/50"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-gray-900 truncate">
                        {opt.name}
                      </p>
                      {(showProductCode || opt.value) && opt.value && (
                        <p className="text-[11px] font-mono text-purple-700 truncate mt-0.5">
                          {opt.value}
                        </p>
                      )}
                    </div>
                    {isSelected && (
                      <Check className="h-4 w-4 text-purple-600 flex-shrink-0" />
                    )}
                  </button>
                )
              })
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

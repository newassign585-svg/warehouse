"use client"

import { useState } from "react"
import { Check, ChevronsUpDown } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"

const invoices = [
  { value: "inv-001", label: "INV-001" },
  { value: "inv-002", label: "INV-002" },
  { value: "inv-003", label: "INV-003" },
  { value: "inv-004", label: "INV-004" },
  { value: "inv-005", label: "INV-005" },
]

export function InvoiceSelect() {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState("")
  const [isOffline, setIsOffline] = useState(false)
  const [manualInvoice, setManualInvoice] = useState("")

  // Toggle offline mode for demo purposes
  const toggleOfflineMode = () => {
    setIsOffline(!isOffline)
    if (value) setValue("")
    if (manualInvoice) setManualInvoice("")
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label htmlFor="invoice">Invoice No</Label>
        <button type="button" onClick={toggleOfflineMode} className="text-xs text-blue-600 hover:underline">
          {isOffline ? "Go Online" : "Simulate Offline"}
        </button>
      </div>

      {isOffline ? (
        <Input
          id="manualInvoice"
          value={manualInvoice}
          onChange={(e) => setManualInvoice(e.target.value)}
          placeholder="Enter invoice number manually"
        />
      ) : (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" role="combobox" aria-expanded={open} className="w-full justify-between">
              {value ? invoices.find((invoice) => invoice.value === value)?.label : "Select invoice..."}
              <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-full p-0">
            <Command>
              <CommandInput placeholder="Search invoice..." />
              <CommandList>
                <CommandEmpty>No invoice found.</CommandEmpty>
                <CommandGroup>
                  {invoices.map((invoice) => (
                    <CommandItem
                      key={invoice.value}
                      value={invoice.value}
                      onSelect={(currentValue) => {
                        setValue(currentValue === value ? "" : currentValue)
                        setOpen(false)
                      }}
                    >
                      <Check className={cn("mr-2 h-4 w-4", value === invoice.value ? "opacity-100" : "opacity-0")} />
                      {invoice.label}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}

"use client"

import { useState, useEffect, useCallback } from "react"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { Plus, Pencil, Trash2, X, Check, Loader2, Users, Package, Truck, UserCheck, AlertTriangle, RefreshCw, ChevronDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"

// ─────────────────────────── Types ───────────────────────────────────────────

type EntityType = "client" | "product" | "transporter" | "loader"

interface Client {
  id: number
  name: string
}

interface Product {
  id: number
  name: string
  product_code: string
  unit_weight: number | null
  unit: string | null
}

interface Transporter {
  id: number
  name: string
  phone: string | null
  email: string | null
  address: string | null
}

interface Loader {
  id: number
  name: string
  status: "available" | "busy" | "on_break" | "offline"
  is_active: boolean
}

type AnyEntity = Client | Product | Transporter | Loader

// ─────────────────────────── Config per entity ────────────────────────────────

const ENTITY_CONFIG = {
  client: {
    label: "Clients",
    icon: Users,
    table: "client",
    color: "indigo",
    columns: ["ID", "Name"],
  },
  product: {
    label: "Products",
    icon: Package,
    table: "product",
    color: "emerald",
    columns: ["ID", "Name", "Code", "Unit Weight", "Unit"],
  },
  transporter: {
    label: "Transporters",
    icon: Truck,
    table: "transporter",
    color: "blue",
    columns: ["ID", "Name", "Phone", "Email", "Address"],
  },
  loader: {
    label: "Loaders",
    icon: UserCheck,
    table: "loaders",
    color: "purple",
    columns: ["ID", "Name", "Status", "Active"],
  },
} as const

const STATUS_COLORS: Record<string, string> = {
  available: "bg-emerald-100 text-emerald-700 border-emerald-200",
  busy: "bg-amber-100 text-amber-700 border-amber-200",
  on_break: "bg-blue-100 text-blue-700 border-blue-200",
  offline: "bg-gray-100 text-gray-600 border-gray-200",
}

// ─────────────────────────── Empty form defaults ─────────────────────────────

function emptyForm(entity: EntityType): Record<string, string> {
  switch (entity) {
    case "client":
      return { name: "" }
    case "product":
      return { name: "", product_code: "", unit_weight: "", unit: "" }
    case "transporter":
      return { name: "", phone: "", email: "", address: "" }
    case "loader":
      return { name: "", status: "available", is_active: "true" }
  }
}

function entityToForm(entity: EntityType, row: AnyEntity): Record<string, string> {
  switch (entity) {
    case "client": {
      const r = row as Client
      return { name: r.name }
    }
    case "product": {
      const r = row as Product
      return {
        name: r.name,
        product_code: r.product_code,
        unit_weight: r.unit_weight != null ? String(r.unit_weight) : "",
        unit: r.unit ?? "",
      }
    }
    case "transporter": {
      const r = row as Transporter
      return {
        name: r.name,
        phone: r.phone ?? "",
        email: r.email ?? "",
        address: r.address ?? "",
      }
    }
    case "loader": {
      const r = row as Loader
      return {
        name: r.name,
        status: r.status,
        is_active: String(r.is_active),
      }
    }
  }
}

function formToInsert(entity: EntityType, form: Record<string, string>): Record<string, unknown> {
  switch (entity) {
    case "client":
      return { name: form.name.trim() }
    case "product":
      return {
        name: form.name.trim(),
        product_code: form.product_code.trim(),
        unit_weight: form.unit_weight ? parseFloat(form.unit_weight) : null,
        unit: form.unit || null,
      }
    case "transporter":
      return {
        name: form.name.trim(),
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        address: form.address.trim() || null,
      }
    case "loader":
      return {
        name: form.name.trim(),
        status: form.status,
        is_active: form.is_active === "true",
      }
  }
}

// ─────────────────────────── Form Component ───────────────────────────────────

interface EntityFormProps {
  entity: EntityType
  form: Record<string, string>
  onChange: (key: string, val: string) => void
  loading: boolean
}

function EntityForm({ entity, form, onChange, loading }: EntityFormProps) {
  const inp = (id: string, label: string, type = "text", placeholder = "") => (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm font-medium text-gray-700">{label}</Label>
      <Input
        id={id}
        type={type}
        value={form[id] ?? ""}
        onChange={(e) => onChange(id, e.target.value)}
        placeholder={placeholder}
        disabled={loading}
        className="border-gray-200 focus:ring-2 focus:ring-purple-500/20 focus:border-purple-400"
      />
    </div>
  )

  if (entity === "client") {
    return <>{inp("name", "Client Name *", "text", "e.g., Agarwal Trading Co.")}</>
  }

  if (entity === "product") {
    return (
      <div className="space-y-4">
        {inp("name", "Product Name *", "text", "e.g., Wheat")}
        {inp("product_code", "Product Code *", "text", "e.g., WHT-001")}
        {inp("unit_weight", "Unit Weight (kg)", "number", "e.g., 50")}
        <div className="space-y-1.5">
          <Label className="text-sm font-medium text-gray-700">Unit</Label>
          <Select value={form.unit} onValueChange={(v) => onChange("unit", v)} disabled={loading}>
            <SelectTrigger className="border-gray-200 focus:ring-2 focus:ring-purple-500/20">
              <SelectValue placeholder="Select unit..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Bags">Bags</SelectItem>
              <SelectItem value="Box">Box</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    )
  }

  if (entity === "transporter") {
    return (
      <div className="space-y-4">
        {inp("name", "Transporter Name *", "text", "e.g., Raman Roadways")}
        {inp("phone", "Phone", "tel", "e.g., 9876543210")}
        {inp("email", "Email", "email", "e.g., contact@example.com")}
        {inp("address", "Address", "text", "e.g., Delhi, India")}
      </div>
    )
  }

  if (entity === "loader") {
    return (
      <div className="space-y-4">
        {inp("name", "Loader Name *", "text", "e.g., Ramesh Kumar")}
        <div className="space-y-1.5">
          <Label className="text-sm font-medium text-gray-700">Status</Label>
          <Select value={form.status} onValueChange={(v) => onChange("status", v)} disabled={loading}>
            <SelectTrigger className="border-gray-200 focus:ring-2 focus:ring-purple-500/20">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="available">Available</SelectItem>
              <SelectItem value="busy">Busy</SelectItem>
              <SelectItem value="on_break">On Break</SelectItem>
              <SelectItem value="offline">Offline</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-sm font-medium text-gray-700">Active</Label>
          <Select value={form.is_active} onValueChange={(v) => onChange("is_active", v)} disabled={loading}>
            <SelectTrigger className="border-gray-200 focus:ring-2 focus:ring-purple-500/20">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="true">Yes</SelectItem>
              <SelectItem value="false">No</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    )
  }

  return null
}

// ─────────────────────────── Row rendering ───────────────────────────────────

function renderRow(entity: EntityType, row: AnyEntity, onEdit: () => void, onDelete: () => void) {
  const cell = (content: React.ReactNode) => (
    <td className="px-4 py-3 text-sm text-gray-700 truncate max-w-[200px]">{content ?? <span className="text-gray-400 italic">—</span>}</td>
  )

  let cells: React.ReactNode

  if (entity === "client") {
    const r = row as Client
    cells = <>{cell(r.id)}{cell(r.name)}</>
  } else if (entity === "product") {
    const r = row as Product
    cells = <>{cell(r.id)}{cell(r.name)}{cell(<span className="font-mono text-xs bg-gray-100 px-1.5 py-0.5 rounded">{r.product_code}</span>)}{cell(r.unit_weight)}{cell(r.unit)}</>
  } else if (entity === "transporter") {
    const r = row as Transporter
    cells = <>{cell(r.id)}{cell(r.name)}{cell(r.phone)}{cell(r.email)}{cell(r.address)}</>
  } else {
    const r = row as Loader
    cells = (
      <>
        {cell(r.id)}
        {cell(r.name)}
        {cell(
          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${STATUS_COLORS[r.status]}`}>
            {r.status.replace("_", " ")}
          </span>
        )}
        {cell(
          r.is_active
            ? <span className="text-emerald-600 font-medium">✓ Active</span>
            : <span className="text-gray-400">Inactive</span>
        )}
      </>
    )
  }

  return (
    <tr key={(row as any).id} className="border-b border-gray-100 hover:bg-purple-50/30 transition-colors group">
      {cells}
      <td className="px-4 py-3 text-right">
        <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            onClick={onEdit}
            className="p-1.5 rounded-md hover:bg-blue-50 text-gray-400 hover:text-blue-600 transition-colors"
            title="Edit"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onDelete}
            className="p-1.5 rounded-md hover:bg-red-50 text-gray-400 hover:text-red-600 transition-colors"
            title="Delete"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </td>
    </tr>
  )
}

// ─────────────────────────── Entity Table ────────────────────────────────────

interface EntityTableProps {
  entity: EntityType
}

function EntityTable({ entity }: EntityTableProps) {
  const supabase = createClientComponentClient()
  const config = ENTITY_CONFIG[entity]

  const [rows, setRows] = useState<AnyEntity[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Form state
  const [formOpen, setFormOpen] = useState(false)
  const [editRow, setEditRow] = useState<AnyEntity | null>(null)
  const [form, setForm] = useState<Record<string, string>>(emptyForm(entity))
  const [formLoading, setFormLoading] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  // Delete state
  const [deleteRow, setDeleteRow] = useState<AnyEntity | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)

  // Toast
  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" } | null>(null)

  const showToast = (msg: string, type: "success" | "error" = "success") => {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 3000)
  }

  const fetchData = useCallback(async () => {
    setLoading(true)
    setError(null)
    const { data, error: err } = await supabase
      .from(config.table)
      .select("*")
      .order("id", { ascending: true })
    if (err) setError(err.message)
    else setRows((data ?? []) as AnyEntity[])
    setLoading(false)
  }, [supabase, config.table])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const openAdd = () => {
    setEditRow(null)
    setForm(emptyForm(entity))
    setFormError(null)
    setFormOpen(true)
  }

  const openEdit = (row: AnyEntity) => {
    setEditRow(row)
    setForm(entityToForm(entity, row))
    setFormError(null)
    setFormOpen(true)
  }

  const handleFormChange = (key: string, val: string) => {
    setForm((prev) => ({ ...prev, [key]: val }))
  }

  const handleFormSubmit = async () => {
    if (!form.name?.trim()) {
      setFormError("Name is required.")
      return
    }
    if (entity === "product" && !form.product_code?.trim()) {
      setFormError("Product code is required.")
      return
    }

    setFormLoading(true)
    setFormError(null)

    const payload = formToInsert(entity, form)

    try {
      if (editRow) {
        const { error: err } = await supabase
          .from(config.table)
          .update(payload)
          .eq("id", (editRow as any).id)
        if (err) throw err
        showToast("Updated successfully!")
      } else {
        const { error: err } = await supabase.from(config.table).insert(payload)
        if (err) {
          if (err.code === "23505") throw new Error("A record with that unique value already exists.")
          throw err
        }
        showToast("Created successfully!")
      }
      setFormOpen(false)
      fetchData()
    } catch (err: any) {
      setFormError(err.message ?? "Something went wrong.")
    } finally {
      setFormLoading(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteRow) return
    setDeleteLoading(true)
    const { error: err } = await supabase
      .from(config.table)
      .delete()
      .eq("id", (deleteRow as any).id)
    setDeleteLoading(false)
    setDeleteRow(null)
    if (err) {
      showToast(err.message, "error")
    } else {
      showToast("Deleted successfully!")
      fetchData()
    }
  }

  const Icon = config.icon

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 bg-white">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-gray-700">
            {rows.length} {rows.length === 1 ? "record" : "records"}
          </span>
          <button
            onClick={fetchData}
            className="p-1.5 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
            title="Refresh"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
        <Button
          onClick={openAdd}
          size="sm"
          className="bg-purple-600 hover:bg-purple-700 text-white text-xs h-8 px-3 gap-1.5 shadow-sm"
        >
          <Plus className="h-3.5 w-3.5" />
          Insert row
        </Button>
      </div>

      {/* Table */}
      <div className="overflow-auto flex-1">
        {loading ? (
          <div className="flex flex-col gap-3 p-6">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 bg-gray-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <AlertTriangle className="h-8 w-8 text-red-400" />
            <p className="text-sm text-red-600 font-medium">{error}</p>
            <Button variant="outline" size="sm" onClick={fetchData}>Retry</Button>
          </div>
        ) : (
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200">
                {config.columns.map((col) => (
                  <th key={col} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">
                    {col}
                  </th>
                ))}
                <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider w-24">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={config.columns.length + 1} className="py-16 text-center text-gray-400 text-sm">
                    <Icon className="h-8 w-8 mx-auto mb-2 opacity-30" />
                    No records yet. Click "Insert row" to add one.
                  </td>
                </tr>
              ) : (
                rows.map((row) =>
                  renderRow(entity, row, () => openEdit(row), () => setDeleteRow(row))
                )
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-xl text-sm font-medium transition-all animate-in slide-in-from-bottom-4 ${
            toast.type === "success"
              ? "bg-emerald-600 text-white"
              : "bg-red-600 text-white"
          }`}
        >
          {toast.type === "success" ? <Check className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
          {toast.msg}
        </div>
      )}

      {/* Form Dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-[480px] bg-white">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-gray-900">
              <Icon className="h-5 w-5 text-purple-600" />
              {editRow ? `Edit ${config.label.slice(0, -1)}` : `Add New ${config.label.slice(0, -1)}`}
            </DialogTitle>
          </DialogHeader>

          <div className="py-2">
            <EntityForm
              entity={entity}
              form={form}
              onChange={handleFormChange}
              loading={formLoading}
            />
          </div>

          {formError && (
            <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 px-3 py-2.5 rounded-lg text-sm">
              <AlertTriangle className="h-4 w-4 flex-none" />
              {formError}
            </div>
          )}

          <DialogFooter className="gap-2 pt-2">
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={formLoading} className="border-gray-200 text-gray-700">
              Cancel
            </Button>
            <Button
              onClick={handleFormSubmit}
              disabled={formLoading}
              className="bg-purple-600 hover:bg-purple-700 text-white"
            >
              {formLoading ? (
                <><Loader2 className="h-4 w-4 animate-spin mr-2" /> Saving...</>
              ) : (
                <><Check className="h-4 w-4 mr-2" /> {editRow ? "Save Changes" : "Insert"}</>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm Dialog */}
      <Dialog open={!!deleteRow} onOpenChange={(o) => { if (!o) setDeleteRow(null) }}>
        <DialogContent className="sm:max-w-[400px] bg-white">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-gray-900">
              <Trash2 className="h-5 w-5 text-red-500" />
              Confirm Delete
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-gray-600 py-2">
            Are you sure you want to delete{" "}
            <span className="font-semibold text-gray-900">
              {deleteRow ? (deleteRow as any).name : ""}
            </span>
            ? This action cannot be undone.
          </p>
          <DialogFooter className="gap-2 pt-2">
            <Button variant="outline" onClick={() => setDeleteRow(null)} disabled={deleteLoading} className="border-gray-200 text-gray-700">
              Cancel
            </Button>
            <Button
              onClick={handleDelete}
              disabled={deleteLoading}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {deleteLoading ? (
                <><Loader2 className="h-4 w-4 animate-spin mr-2" /> Deleting...</>
              ) : (
                <><Trash2 className="h-4 w-4 mr-2" /> Delete</>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ─────────────────────────── Main Exported Component ─────────────────────────

export default function MasterDataManager() {
  const [activeEntity, setActiveEntity] = useState<EntityType>("client")

  const entities: { id: EntityType; label: string; icon: React.ElementType; description: string }[] = [
    { id: "client", label: "Clients", icon: Users, description: "Manage client companies" },
    { id: "product", label: "Products", icon: Package, description: "Products & codes" },
    { id: "transporter", label: "Transporters", icon: Truck, description: "Transport companies" },
    { id: "loader", label: "Loaders", icon: UserCheck, description: "Warehouse loaders" },
  ]

  return (
    <div className="flex flex-col gap-0 rounded-xl border border-gray-200 overflow-hidden bg-white shadow-sm min-h-[500px]">
      {/* Sub-tab navigation */}
      <div className="flex items-center border-b border-gray-200 bg-gray-50/50 overflow-x-auto">
        {entities.map((e) => {
          const Icon = e.icon
          const isActive = activeEntity === e.id
          return (
            <button
              key={e.id}
              onClick={() => setActiveEntity(e.id)}
              className={`flex items-center gap-2 px-4 py-3.5 text-sm font-medium whitespace-nowrap transition-all border-b-2 ${
                isActive
                  ? "border-purple-600 text-purple-700 bg-white"
                  : "border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-100/50"
              }`}
            >
              <Icon className="h-4 w-4" />
              {e.label}
              {isActive && (
                <span className="hidden sm:inline text-xs text-gray-400 font-normal">
                  — {e.description}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Entity table */}
      <EntityTable key={activeEntity} entity={activeEntity} />
    </div>
  )
}

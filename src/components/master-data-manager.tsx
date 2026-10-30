"use client"

import { useState, useEffect, useCallback } from "react"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { Plus, Pencil, Trash2, X, Check, Loader2, Users, Package, Truck, UserCheck, AlertTriangle, RefreshCw, ChevronDown, UserCog, Eye, EyeOff, HardHat, KeyRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"

// ─────────────────────────── Types ───────────────────────────────────────────

type EntityType = "client" | "product" | "transporter" | "loader" | "user" | "bopt"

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

interface AppUser {
  id: number
  name: string | null
  emp_id: string | null
  phone_number: string | null
  role: string | null
  is_active: boolean
  team_priority: number | null
  auth_id: string | null
}

interface Bopt {
  id: number
  name: string
  is_active: boolean
}

type AnyEntity = Client | Product | Transporter | Loader | AppUser | Bopt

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
  user: {
    label: "Users",
    icon: UserCog,
    table: "users",
    color: "rose",
    columns: ["ID", "Name", "Email (Emp ID)", "Role", "Active"],
  },
  bopt: {
    label: "BOPTs",
    icon: HardHat,
    table: "bopts",
    color: "amber",
    columns: ["ID", "Name", "Active"],
  },
} as const

const STATUS_COLORS: Record<string, string> = {
  available: "bg-emerald-100 text-emerald-700 border-emerald-200",
  busy: "bg-amber-100 text-amber-700 border-amber-200",
  on_break: "bg-blue-100 text-blue-700 border-blue-200",
  offline: "bg-gray-100 text-gray-600 border-gray-200",
}

const ROLE_COLORS: Record<string, string> = {
  admin: "bg-red-100 text-red-700 border-red-200",
  "DO Supervisor": "bg-blue-100 text-blue-700 border-blue-200",
  "Warehouse Incharge": "bg-amber-100 text-amber-700 border-amber-200",
  "Loading SV": "bg-emerald-100 text-emerald-700 border-emerald-200",
  ReadOnly: "bg-gray-100 text-gray-600 border-gray-200",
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
    case "user":
      return { name: "", emp_id: "", phone_number: "", role: "ReadOnly", password: "" }
    case "bopt":
      return { name: "", is_active: "true" }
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
    case "user": {
      const r = row as AppUser
      return {
        name: r.name ?? "",
        emp_id: r.emp_id ?? "",
        phone_number: r.phone_number ?? "",
        role: r.role ?? "ReadOnly",
        password: "",
      }
    }
    case "bopt": {
      const r = row as Bopt
      return { name: r.name, is_active: String(r.is_active) }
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
    case "user":
      return {
        name: form.name.trim(),
        emp_id: form.emp_id.trim(),
        phone_number: form.phone_number.trim() || null,
        role: form.role,
        password: form.password.trim(),
        is_active: form.is_active === "true",
        team_priority: parseInt(form.team_priority || "100", 10),
      }
    case "bopt":
      return {
        name: form.name.trim(),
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
  isEdit?: boolean
}

function EntityForm({ entity, form, onChange, loading, isEdit }: EntityFormProps) {
  const [showPassword, setShowPassword] = useState(false)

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

  if (entity === "user") {
    return (
      <div className="space-y-4">
        {inp("name", "Full Name *", "text", "e.g., Rajesh Sharma")}

        <div className="space-y-1.5">
          <Label htmlFor="emp_id" className="text-sm font-medium text-gray-700">
            Username (Login ID) *
          </Label>
          <Input
            id="emp_id"
            type="text"
            value={form.emp_id ?? ""}
            onChange={(e) => onChange("emp_id", e.target.value.toLowerCase().replace(/[^a-z0-9]/g, ""))}
            placeholder="e.g., marutimirgal"
            disabled={loading || isEdit}
            className="border-gray-200 focus:ring-2 focus:ring-purple-500/20 focus:border-purple-400 disabled:bg-gray-50 disabled:text-gray-400"
          />
          {isEdit ? (
            <p className="text-xs text-gray-400">Username cannot be changed after account creation.</p>
          ) : (
            <p className="text-xs text-gray-400">Only lowercase letters and numbers. User logs in with this.</p>
          )}
        </div>

        {inp("phone_number", "Phone Number", "tel", "e.g., 9876543210")}

        <div className="space-y-1.5">
          <Label className="text-sm font-medium text-gray-700">Role *</Label>
          <Select value={form.role} onValueChange={(v) => onChange("role", v)} disabled={loading}>
            <SelectTrigger className="border-gray-200 focus:ring-2 focus:ring-purple-500/20">
              <SelectValue placeholder="Select role..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="admin">Admin</SelectItem>
              <SelectItem value="DO Supervisor">DO Supervisor</SelectItem>
              <SelectItem value="Warehouse Incharge">Warehouse Incharge</SelectItem>
              <SelectItem value="Loading SV">Loading SV</SelectItem>
              <SelectItem value="ReadOnly">ReadOnly (Spectator)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="password" className="text-sm font-medium text-gray-700">
            {isEdit ? "New Password (leave blank to keep current)" : "Password *"}
          </Label>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              value={form.password ?? ""}
              onChange={(e) => onChange("password", e.target.value)}
              placeholder={isEdit ? "Leave blank to keep current" : "Set login password"}
              disabled={loading}
              className="border-gray-200 focus:ring-2 focus:ring-purple-500/20 focus:border-purple-400 pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPassword((p) => !p)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              tabIndex={-1}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>


      </div>
    )
  }

  if (entity === "bopt") {
    return (
      <div className="space-y-4">
        {inp("name", "BOPT Name *", "text", "e.g., Rajesh Kumar")}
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

function renderRow(entity: EntityType, row: AnyEntity, onEdit: () => void, onDelete: () => void, onResetPassword?: () => void) {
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
  } else if (entity === "user") {
    const r = row as AppUser
    cells = (
      <>
        {cell(r.id)}
        {cell(<span className="font-medium text-gray-900">{r.name}</span>)}
        {cell(<span className="font-mono text-xs text-blue-600">{r.emp_id}</span>)}
        {cell(
          r.role ? (
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${ROLE_COLORS[r.role] ?? "bg-gray-100 text-gray-600 border-gray-200"}`}>
              {r.role}
            </span>
          ) : null
        )}
        {cell(
          r.is_active
            ? <span className="text-emerald-600 font-medium">✓ Active</span>
            : <span className="text-gray-400">Inactive</span>
        )}
      </>
    )
  } else if (entity === "loader") {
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

  // bopt shares the else branch above only if entity===loader which we handle above;
  // actually need a separate branch:
  if (entity === "bopt") {
    const r = row as Bopt
    cells = (
      <>
        {cell(r.id)}
        {cell(<span className="font-medium text-gray-900">{r.name}</span>)}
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
          {entity === "user" && onResetPassword && (
            <button
              onClick={onResetPassword}
              className="p-1.5 rounded-md hover:bg-amber-50 text-gray-400 hover:text-amber-600 transition-colors"
              title="Reset Password"
            >
              <KeyRound className="h-3.5 w-3.5" />
            </button>
          )}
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

  // Reset-password state
  const [resetRow, setResetRow]           = useState<AppUser | null>(null)
  const [resetPassword, setResetPassword] = useState("")
  const [resetShowPw, setResetShowPw]     = useState(false)
  const [resetLoading, setResetLoading]   = useState(false)
  const [resetError, setResetError]       = useState<string | null>(null)
  const [resetSuccess, setResetSuccess]   = useState(false)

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

  // ── User-specific CRUD via API route ──────────────────────────────────────

  const handleUserCreate = async () => {
    if (!form.name?.trim()) { setFormError("Name is required."); return }
    if (!form.emp_id?.trim()) { setFormError("Username is required."); return }
    if (!form.password?.trim()) { setFormError("Password is required."); return }
    if (!form.role) { setFormError("Role is required."); return }

    setFormLoading(true)
    setFormError(null)
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          emp_id: form.emp_id.trim(),
          phone_number: form.phone_number?.trim() || null,
          role: form.role,
          password: form.password.trim(),
          is_active: true,
          team_priority: 100,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? "Failed to create user")
      showToast("User created successfully!")
      setFormOpen(false)
      fetchData()
    } catch (err: any) {
      setFormError(err.message)
    } finally {
      setFormLoading(false)
    }
  }

  const handleUserEdit = async () => {
    if (!form.name?.trim()) { setFormError("Name is required."); return }
    if (!form.role) { setFormError("Role is required."); return }

    setFormLoading(true)
    setFormError(null)
    try {
      const res = await fetch("/api/admin/users", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: (editRow as AppUser).id,
          auth_id: (editRow as AppUser).auth_id,
          name: form.name.trim(),
          phone_number: form.phone_number?.trim() || null,
          role: form.role,
          is_active: true,
          team_priority: 100,
          password: form.password?.trim() || undefined,
        }),
      })
      const json = await res.json()
      if (!res.ok && res.status !== 207) throw new Error(json.error ?? "Failed to update user")
      if (res.status === 207) showToast(json.error, "error") // partial update
      else showToast("User updated successfully!")
      setFormOpen(false)
      fetchData()
    } catch (err: any) {
      setFormError(err.message)
    } finally {
      setFormLoading(false)
    }
  }

  const handleUserDelete = async () => {
    if (!deleteRow) return
    setDeleteLoading(true)
    try {
      const res = await fetch("/api/admin/users", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: (deleteRow as AppUser).id, auth_id: (deleteRow as AppUser).auth_id }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? "Failed to delete user")
      showToast("User deleted successfully!")
      setDeleteRow(null)
      fetchData()
    } catch (err: any) {
      showToast(err.message, "error")
    } finally {
      setDeleteLoading(false)
    }
  }

  // ── Reset password ────────────────────────────────────────────────────────

  const handleResetPassword = async () => {
    if (!resetRow || !resetPassword.trim()) { setResetError("New password is required."); return }
    if (resetPassword.trim().length < 6) { setResetError("Password must be at least 6 characters."); return }
    setResetLoading(true)
    setResetError(null)
    try {
      const res = await fetch("/api/admin/users", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id:       resetRow.id,
          auth_id:  resetRow.auth_id,
          name:     resetRow.name,
          role:     resetRow.role,
          password: resetPassword.trim(),
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? "Failed to reset password")
      setResetSuccess(true)
      setTimeout(() => {
        setResetRow(null)
        setResetPassword("")
        setResetSuccess(false)
      }, 1800)
    } catch (err: any) {
      setResetError(err.message)
    } finally {
      setResetLoading(false)
    }
  }

  // ── Generic CRUD (for non-user entities) ─────────────────────────────────

  const handleFormSubmit = async () => {
    // Delegate to user-specific handlers
    if (entity === "user") {
      if (editRow) await handleUserEdit()
      else await handleUserCreate()
      return
    }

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
    if (entity === "user") {
      await handleUserDelete()
      return
    }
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

  const [migrateOpen, setMigrateOpen] = useState(false)
  const [migrateLoading, setMigrateLoading] = useState(false)
  const [migrateResults, setMigrateResults] = useState<{ name: string; username: string; status: string }[]>([])

  const handleMigrate = async () => {
    setMigrateLoading(true)
    try {
      const res = await fetch("/api/admin/migrate-users", { method: "POST" })
      const json = await res.json()
      setMigrateResults(json.results ?? [])
      fetchData() // refresh table after migration
    } catch (err: any) {
      setMigrateResults([{ name: "Error", username: "", status: err.message }])
    } finally {
      setMigrateLoading(false)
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
        <div className="flex items-center gap-2">
          {entity === "user" && (
            <>
              <Button
                onClick={() => { setMigrateResults([]); setMigrateOpen(true) }}
                size="sm"
                variant="outline"
                className="border-amber-300 text-amber-700 hover:bg-amber-50 text-xs h-8 px-3 gap-1.5"
              >
                🔄 Migrate to Username Login
              </Button>

              {/* Migration Dialog */}
              <Dialog open={migrateOpen} onOpenChange={setMigrateOpen}>
                <DialogContent className="sm:max-w-[560px] bg-white">
                  <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-gray-900">
                      🔄 Migrate Existing Users to Username Login
                    </DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4">
                    <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm text-amber-800">
                      <p className="font-semibold mb-1">⚠️ What this does:</p>
                      <ul className="list-disc list-inside space-y-1 text-xs">
                        <li>Converts each user&apos;s name into a username (e.g. <strong>Maruti Mirgal → marutimirgal</strong>)</li>
                        <li>Updates their Supabase Auth login to <code>username@warehouseincharge.app</code></li>
                        <li>Saves the username in the <code>emp_id</code> column</li>
                        <li>After this, users log in with their username, <strong>not email</strong></li>
                      </ul>
                    </div>

                    {migrateResults.length === 0 ? (
                      <p className="text-sm text-gray-500 text-center py-4">
                        Click &ldquo;Run Migration&rdquo; to migrate all existing users.
                      </p>
                    ) : (
                      <div className="rounded-lg border border-gray-200 overflow-hidden">
                        <table className="w-full text-xs">
                          <thead className="bg-gray-50">
                            <tr>
                              <th className="px-3 py-2 text-left text-gray-600 font-medium">Name</th>
                              <th className="px-3 py-2 text-left text-gray-600 font-medium">Username</th>
                              <th className="px-3 py-2 text-left text-gray-600 font-medium">Result</th>
                            </tr>
                          </thead>
                          <tbody>
                            {migrateResults.map((r, i) => (
                              <tr key={i} className="border-t border-gray-100">
                                <td className="px-3 py-2 text-gray-800 font-medium">{r.name}</td>
                                <td className="px-3 py-2 font-mono text-blue-600">{r.username}</td>
                                <td className="px-3 py-2">{r.status}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                  <DialogFooter className="gap-2">
                    <Button variant="outline" onClick={() => setMigrateOpen(false)} className="border-gray-300">
                      Close
                    </Button>
                    <Button
                      onClick={handleMigrate}
                      disabled={migrateLoading}
                      className="bg-amber-600 hover:bg-amber-700 text-white"
                    >
                      {migrateLoading ? (
                        <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Running...</>
                      ) : (
                        "Run Migration"
                      )}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </>
          )}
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
            renderRow(
              entity, row,
              () => openEdit(row),
              () => setDeleteRow(row),
              entity === "user" ? () => { setResetRow(row as AppUser); setResetPassword(""); setResetError(null); setResetSuccess(false); setResetShowPw(false) } : undefined
            )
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
        <DialogContent className="sm:max-w-[480px] bg-white max-h-[90vh] overflow-y-auto">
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
              isEdit={!!editRow}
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
              {deleteRow ? ((deleteRow as AppUser).name || (deleteRow as AppUser).emp_id || (deleteRow as any).name) : ""}
            </span>
            ?{entity === "user" && <span className="block mt-1 text-red-600 text-xs font-medium">⚠️ This will also delete their login account.</span>}
            {entity !== "user" && " This action cannot be undone."}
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

      {/* Reset Password Dialog */}
      <Dialog open={!!resetRow} onOpenChange={(o) => { if (!o) { setResetRow(null); setResetPassword(""); setResetError(null); setResetSuccess(false) } }}>
        <DialogContent className="sm:max-w-[400px] bg-white">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-gray-900">
              <KeyRound className="h-5 w-5 text-amber-500" />
              Reset Password
            </DialogTitle>
          </DialogHeader>

          {resetSuccess ? (
            <div className="py-6 flex flex-col items-center gap-3 text-center">
              <div className="h-12 w-12 rounded-full bg-emerald-100 flex items-center justify-center">
                <Check className="h-6 w-6 text-emerald-600" />
              </div>
              <p className="font-semibold text-gray-800">Password reset!</p>
              <p className="text-sm text-gray-500">
                <span className="font-mono font-medium text-gray-700">{resetRow?.emp_id || resetRow?.name}</span> can now log in with the new password.
              </p>
            </div>
          ) : (
            <>
              <div className="py-2 space-y-4">
                <div className="rounded-lg bg-gray-50 border border-gray-200 px-3 py-2.5 flex items-center gap-2">
                  <span className="text-xs text-gray-500">Resetting password for</span>
                  <span className="font-mono font-semibold text-gray-800 text-sm">{resetRow?.emp_id || resetRow?.name}</span>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-sm font-medium text-gray-700">New Password *</Label>
                  <div className="relative">
                    <Input
                      type={resetShowPw ? "text" : "password"}
                      value={resetPassword}
                      onChange={(e) => setResetPassword(e.target.value)}
                      placeholder="Min. 6 characters"
                      disabled={resetLoading}
                      className="pr-10 border-gray-200"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => setResetShowPw((p) => !p)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      tabIndex={-1}
                    >
                      {resetShowPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {resetError && (
                  <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 px-3 py-2.5 rounded-lg text-sm">
                    <AlertTriangle className="h-4 w-4 flex-none" />
                    {resetError}
                  </div>
                )}
              </div>

              <DialogFooter className="gap-2 pt-2">
                <Button variant="outline" onClick={() => setResetRow(null)} disabled={resetLoading} className="border-gray-200 text-gray-700">
                  Cancel
                </Button>
                <Button
                  onClick={handleResetPassword}
                  disabled={resetLoading}
                  className="bg-amber-600 hover:bg-amber-700 text-white"
                >
                  {resetLoading ? (
                    <><Loader2 className="h-4 w-4 animate-spin mr-2" /> Resetting...</>
                  ) : (
                    <><KeyRound className="h-4 w-4 mr-2" /> Reset Password</>
                  )}
                </Button>
              </DialogFooter>
            </>
          )}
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
    { id: "user", label: "Users", icon: UserCog, description: "App user accounts" },
    { id: "bopt", label: "BOPTs", icon: HardHat, description: "BOPT persons" },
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

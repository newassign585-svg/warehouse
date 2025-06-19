// Base entity interfaces
export interface Product {
  id: number
  name: string
  unit_weight: number | null
  product_code: string
}

export interface Transporter {
  id: number
  name: string
  phone: string | null
  email: string | null
  address: string | null
  created_at: string | null
}

export interface User {
  id: number
  name: string
  phone_number: string | null
  role: "ReadOnly" | "Loading SV" | "DO Supervisor" | "Warehouse Incharge" | "Loader"
  emp_id: string | null
  is_active: boolean
}

// DO related interfaces
export interface DOProduct {
  id: number
  product_id: number
  quantity: number
  product: Product
}

export interface LoadingSnapshot {
  product_id: number
  quantity: number
  snapshot_time: string
  product: {
    unit_weight: number
  }
}

export interface LoadingTaskSubmissionProduct {
  quantity: number
  product: {
    unit_weight: number
  }
}

export interface LoadingTaskSubmission {
  loading_task_submission_products: LoadingTaskSubmissionProduct[]
}

export interface LoadingTask {
  id: number
  is_active: boolean
  bay_number: string | null
  users: User | User[] | null
  loading_snapshots: LoadingSnapshot[] | null
  loading_task_submissions: LoadingTaskSubmission[] | null
}

export interface DOData {
  id: number
  do_number: string
  do_date: string | null
  vehicle_no: string | null
  client_name: string | null
  invoice_number: string | null
  transporter_id: number | null
  bay_no: string | null
  is_assigned: boolean | null
  created_at: string | null
  transporter: Transporter | null
  do_master_products: DOProduct[]
  loading_tasks: LoadingTask[] | null
}

export interface DOEntry {
  id: number
  do_number: string
  do_date: string | null
  created_at: string | null
  vehicle_no: string | null
  client_name: string | null
  bay_no: string | null
  is_assigned: boolean | null
  loading_status: "pending" | "in-progress" | "completed"
  total_tonnage: number
  total_quantity: number
  product_count: number
  supervisor_name: string | null
  current_tonnage: number
  products: ProductSummary[]
  transporter_name: string | null
  has_notifications: boolean
  latest_snapshot_time: string | null
}

export interface ProductSummary {
  name: string
  quantity: number
  unit_weight: number
}

export interface ProductFormData {
  product_id: number
  quantity: number
  isNew?: boolean
  tempId?: string
}

export interface NewProductForm {
  product_id: string
  quantity: string
}

export interface FormData {
  do_number: string
  do_date: string
  vehicle_no: string
  client_name: string
  invoice_number: string
  transporter_id: string
}

// Supabase response types
export interface SupabaseError {
  message: string
  details?: string
  hint?: string
  code?: string
}

export interface NotificationRecord {
  do_id: number
  user_id: number
}

export interface LoadingTaskRecord {
  id: number
}

export interface LoadingTaskSubmissionRecord {
  id: number
}

// Component prop interfaces
export interface DOTableProps {
  dateFilter?: string
}

export interface EditDOPageProps {
  params: {
    id: string
  }
}

// API response interfaces
export interface DOUpdateData {
  do_number: string
  do_date: string | null
  vehicle_no: string | null
  client_name: string | null
  invoice_number: string | null
  transporter_id: number | null
}

export interface ProductInsertData {
  do_master_id: number
  product_id: number
  quantity: number
}

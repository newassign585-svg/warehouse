// Raw Supabase response types
export interface SupabaseProduct {
  id: number
  unit_weight: number
}

export interface SupabaseDoMasterProduct {
  quantity: number
  product: SupabaseProduct[]
}

export interface SupabaseSubmissionProduct {
  quantity: number
  product: SupabaseProduct[] | SupabaseProduct
}

export interface SupabaseClient {
  name: string
}

export interface SupabaseDoMaster {
  id: number
  vehicle_no: string
  do_number?: string
  do_master_products: SupabaseDoMasterProduct[]
  client: SupabaseClient[] | SupabaseClient | null
}

export interface SupabaseLoadingTaskSubmission {
  id: string
  submit_time: string
  loading_task_submission_products: SupabaseSubmissionProduct[]
}

// Add loading task assignment interface
export interface SupabaseLoadingTaskAssignment {
  status: "active" | "inactive"
  assigned_at: string
  unassigned_at?: string | null
}

// Add snapshot interface with loading_task_id
export interface SupabaseLoadingSnapshot {
  loading_task_id: number
  quantity: number
  product: SupabaseProduct[] | SupabaseProduct
}

// Add SupabaseDOWithTasks for proper typing
export interface SupabaseDOWithTasks {
  id: number
  do_number: string
  do_date: string
  vehicle_no: string
  is_assigned: boolean
  client: SupabaseClient[] | SupabaseClient | null
  loading_tasks?: {
    id: number
    supervisor_id: number
    bay_number?: string
    planned_start_time?: string
    planned_end_time?: string
    created_at?: string
    loading_task_submissions?: {
      id: string
      submit_time: string
      loading_task_submission_products?: {
        quantity: number
        product: SupabaseProduct[] | SupabaseProduct
      }[]
    }[]
    loading_task_assignments?: {
      status: "active" | "inactive"
      assigned_at: string
    }[]
    loading_snapshots?: {
      quantity: number
      product: SupabaseProduct[] | SupabaseProduct
      snapshot_time: string
    }[]
    users?: {
      name: string
    } | {
      name: string
    }[]
  }[]
}

export interface SupabaseLoadingForm {
  id: number
  supervisor_id: number
  do_id: number
  planned_start_time: string
  planned_end_time: string
  is_active: boolean
  do_master: SupabaseDoMaster[] | SupabaseDoMaster
  loading_task_submissions: SupabaseLoadingTaskSubmission[]
  loading_task_assignments: SupabaseLoadingTaskAssignment[]
}

// Clean interfaces for internal use
export interface Product {
  id: number
  unit_weight: number
}

export interface DoMasterProduct {
  quantity: number
  product: Product
}

export interface DoMaster {
  id: number
  vehicle_no: string
  do_master_products: DoMasterProduct[]
  client_name: string
}

export interface LoadingForm {
  id: number
  supervisor_id: number
  do_id: number
  planned_start_time: string
  planned_end_time: string
  is_active: boolean
  do_master: DoMaster
  submit_time: string | null
  submission_products?: SupabaseSubmissionProduct[]
  progress_snapshots?: SupabaseLoadingSnapshot[]
  loading_task_assignments?: SupabaseLoadingTaskAssignment[]
}

export interface DOEntry {
  id: number
  do_number: string
  do_date: string
  vehicle_no: string
  client_name: string
  bay_no?: string
  is_assigned: boolean
  assigned_to?: string
  supervisor_name?: string
  supervisor_id?: number
  loading_task_id?: number
  task_status?: "not-picked" | "in-progress" | "completed" | "assigned-not-picked" | "new"
  estimated_completion?: string
  time_remaining?: string
  actual_weight?: number
  actual_duration?: string
}

// Fixed LoadingTaskEntry with proper status types
export interface LoadingTaskEntry {
  id: number | string
  vehicleNo: string
  duration: string
  tonage: number
  status: "pending" | "in-progress" | "completed" | "inactive" | "assigned-not-picked"
  clientName: string
  plannedEndTime?: string  // ISO string — used to show expected completion for active tasks
  completedAt?: string     // ISO string — the actual submit_time for completed tasks
}


export interface Supervisor {
  id: number
  name?: string
  email?: string
  role: string
  is_active?: boolean
  auth_id?: string
}

export interface LoadingTableProps {
  filterStatus?: "pending" | "in-progress" | "completed" | "all" | "unassigned" | "assigned" | "assigned-not-picked" | "new"
  searchQuery?: string
  assignedSubFilter?: "all" | "not-picked" | "progress" | "completed"
  dateFilter?: string
}

export interface RawDoMasterResponse {
  id: number
  do_number: string
  do_date: string
  vehicle_no: string
  is_assigned: boolean
  bay_no?: string
  client: { name: string } | { name: string }[] | null
}

// Notification interface
export interface NotificationRow {
  id: string
  user_id: number
  do_id: number
  is_read: boolean
  title: string
  created_at: string
  do_master?: {
    id: number
    do_number: string
    vehicle_no: string
    do_date: string
    is_assigned: boolean
    client: { name: string } | { name: string }[] | null
  }
}

// User interface for database
export interface UserRow {
  id: number
  auth_id: string
  name?: string
  email?: string
  role: string
  is_active: boolean
  created_at: string
  updated_at: string
}

// Complete Database interface - removed export type conflict
export interface DatabaseSchema {
  public: {
    Tables: {
      loading_tasks: {
        Row: {
          id: number
          supervisor_id: number
          do_id: number
          planned_start_time: string
          planned_end_time: string
          is_active: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          supervisor_id: number
          do_id: number
          planned_start_time: string
          planned_end_time: string
          is_active?: boolean
        }
        Update: {
          supervisor_id?: number
          do_id?: number
          planned_start_time?: string
          planned_end_time?: string
          is_active?: boolean
        }
      }
      do_master: {
        Row: {
          id: number
          do_number: string
          do_date: string
          vehicle_no: string
          is_assigned: boolean
          bay_no?: string
          created_at: string
          updated_at: string
        }
        Insert: {
          do_number: string
          do_date: string
          vehicle_no: string
          is_assigned?: boolean
          bay_no?: string
        }
        Update: {
          do_number?: string
          do_date?: string
          vehicle_no?: string
          is_assigned?: boolean
          bay_no?: string
        }
      }
      users: {
        Row: UserRow
        Insert: {
          auth_id: string
          name?: string
          email?: string
          role: string
          is_active?: boolean
        }
        Update: {
          name?: string
          email?: string
          role?: string
          is_active?: boolean
        }
      }
      notifications: {
        Row: {
          id: string
          user_id: number
          do_id: number
          is_read: boolean
          title: string
          created_at: string
        }
        Insert: {
          user_id: number
          do_id: number
          is_read?: boolean
          title: string
        }
        Update: {
          is_read?: boolean
          title?: string
        }
      }
      loading_task_submissions: {
        Row: {
          id: string
          loading_task_id: number
          submit_time: string
          created_at: string
        }
        Insert: {
          loading_task_id: number
          submit_time: string
        }
        Update: {
          submit_time?: string
        }
      }
      loading_task_assignments: {
        Row: {
          id: number
          loading_task_id: number
          status: "active" | "inactive"
          assigned_at: string
          unassigned_at?: string | null
          created_at: string
        }
        Insert: {
          loading_task_id: number
          status: "active" | "inactive"
          assigned_at: string
          unassigned_at?: string | null
        }
        Update: {
          status?: "active" | "inactive"
          assigned_at?: string
          unassigned_at?: string | null
        }
      }
      loading_snapshots: {
        Row: {
          id: number
          loading_task_id: number
          product_id: number
          quantity: number
          created_at: string
        }
        Insert: {
          loading_task_id: number
          product_id: number
          quantity: number
        }
        Update: {
          quantity?: number
        }
      }
      loading_task_submission_products: {
        Row: {
          id: number
          submission_id: string
          product_id: number
          quantity: number
          created_at: string
        }
        Insert: {
          submission_id: string
          product_id: number
          quantity: number
        }
        Update: {
          quantity?: number
        }
      }
      do_master_products: {
        Row: {
          id: number
          do_id: number
          product_id: number
          quantity: number
          created_at: string
        }
        Insert: {
          do_id: number
          product_id: number
          quantity: number
        }
        Update: {
          quantity?: number
        }
      }
      products: {
        Row: {
          id: number
          name: string
          unit_weight: number
          created_at: string
        }
        Insert: {
          name: string
          unit_weight: number
        }
        Update: {
          name?: string
          unit_weight?: number
        }
      }
      client: {
        Row: {
          id: number
          name: string
          created_at: string
        }
        Insert: {
          name: string
        }
        Update: {
          name?: string
        }
      }
    }
  }
}

// Use DatabaseSchema as Database type
export type Database = DatabaseSchema

// Additional interfaces for type safety
export interface LoadingTaskAssignmentData {
  status: "active" | "inactive"
  assigned_at: string
  unassigned_at?: string | null
}

export interface LoadingTaskSubmissionData {
  id: string
  submit_time: string
  remark?: string | null
  loading_task_submission_products: SupabaseSubmissionProduct[]
}

export interface LoadingTaskWithRelations {
  id: number
  supervisor_id: number
  do_id: number
  planned_start_time: string
  planned_end_time: string
  is_active: boolean
  do_master: SupabaseDoMaster[] | SupabaseDoMaster
  loading_task_submissions: LoadingTaskSubmissionData[]
  loading_task_assignments: LoadingTaskAssignmentData[]
}

export interface AllLoadingTasksResponse {
  id: number
  supervisor_id: number
  do_id: number | null
  loading_date: string
  planned_start_time: string
  planned_end_time: string
  is_active: boolean
  description: string | null       // vehicle number for simple (no-DO) tasks
  do_master: SupabaseDoMaster[] | SupabaseDoMaster | null
  loading_task_submissions: LoadingTaskSubmissionData[]
  loading_task_assignments: LoadingTaskAssignmentData[]
  users: { id: number; name: string } | { id: number; name: string }[] | null // supervisor info
}

export interface ProductEntry {
  quantity: number
  product: SupabaseProduct[] | SupabaseProduct
}

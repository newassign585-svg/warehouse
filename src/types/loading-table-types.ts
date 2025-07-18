// Raw Supabase response types
export interface SupabaseProduct {
  unit_weight: number
}

export interface SupabaseDoMasterProduct {
  quantity: number
  product: SupabaseProduct[]
}

export interface SupabaseClient {
  name: string
}

export interface SupabaseDoMaster {
  id: number
  vehicle_no: string
  do_master_products: SupabaseDoMasterProduct[]
  client: SupabaseClient[] | SupabaseClient | null
}

export interface SupabaseLoadingTaskSubmission {
  submit_time: string
}

export interface SupabaseLoadingForm {
  id: number
  supervisor_id: number
  do_id: number
  planned_start_time: string
  planned_end_time: string
  is_active: boolean
  do_master: SupabaseDoMaster[]
  loading_task_submissions: SupabaseLoadingTaskSubmission[]
}

// Clean interfaces for internal use
export interface Product {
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
}

export interface LoadingTaskEntry {
  id: number
  vehicleNo: string
  duration: string
  tonage: number
  status: "in-progress" | "completed"
  clientName: string
}

export interface Supervisor {
  id: number
  name?: string
  email?: string
  role: string
}

export interface LoadingTableProps {
  filterStatus?: "in-progress" | "completed" | "all"
}

export interface RawDoMasterResponse {
  id: number
  do_number: string
  do_date: string
  vehicle_no: string
  is_assigned: boolean
  client: { name: string } | { name: string }[] | null
}

export interface Database {
  public: {
    Tables: {
      loading_tasks: {
        Row: SupabaseLoadingForm
      }
      do_master: {
        Row: RawDoMasterResponse
      }
      users: {
        Row: Supervisor
      }
      notifications: {
        Row: {
          id: number
          user_id: number
          do_id: number
          is_read: boolean
        }
      }
    }
  }
}

// Bay-centric types for warehouse management
// import type { User, Product, Client, Loader } from "./database-schema"

export interface BayLoaderInfo {
  id: number
  name: string
  status: "available" | "busy" | "on_break" | "offline"
  current_task_id: number | null
  is_active: boolean | null
}

export interface BayLoadingTaskInfo {
  id: number
  loading_date: string | null
  planned_start_time: string | null
  planned_end_time: string | null
  is_active: boolean | null
  supervisor_id: number | null
  supervisor_name: string | null
  do_id: number | null
  do_number: string | null
  vehicle_no: string | null
  client_name: string | null
  total_tonnage: number
  completed_tonnage: number
  progress: number
  status: "pending" | "in_progress" | "completed"
  assigned_loaders: BayLoaderInfo[]
  active_loaders_count: number
  loading_start_time: string | null
  last_activity: string | null
  eta: string | null
}

export interface BayTaskData {
  id: string // bay_number used as ID
  bay_number: string
  is_active: boolean
  current_task: BayLoadingTaskInfo | null
  total_tasks: number
  active_tasks: number
  completed_tasks: number
  pending_tasks: number
  total_tonnage_planned: number
  total_tonnage_completed: number
  overall_progress: number
  trucks_in_queue: number
  next_truck: string | null
  next_do_number: string | null
  last_activity: string | null
  all_tasks: BayLoadingTaskInfo[]
  utilization_rate: number
  avg_loading_time: number | null
}

export interface BayDODetails {
  id: number
  do_number: string
  vehicle_no: string | null
  client_name: string | null
  supervisor_name: string | null
  status: "pending" | "in_progress" | "completed"
  tonnage_planned: number
  tonnage_completed: number
  progress: number
  loader_names: string[] | null
  assigned_loaders: number
  active_loaders: number
  loading_start_time: string | null
  estimated_completion: string | null
  last_activity: string | null
  products: BayProductInfo[]
}

export interface BayProductInfo {
  id: number
  name: string
  planned_quantity: number
  completed_quantity: number
  unit_weight: number | null
  unit: string | null
  progress: number
}

export interface BayStatsOverview {
  bay_number: string
  total_tasks_today: number
  completed_tasks_today: number
  active_tasks_now: number
  total_tonnage_planned: number
  total_tonnage_completed: number
  overall_efficiency: number
  avg_task_completion_time: number | null
  peak_utilization_time: string | null
  current_utilization: number
}

export interface BayPerformanceMetrics {
  bay_number: string
  hourly_throughput: Record<string, number>
  daily_statistics: {
    tasks_completed: number
    tonnage_processed: number
    avg_loading_time: number
    efficiency_rating: number
  }
  loader_assignments: {
    loader_name: string
    hours_worked: number
    tonnage_loaded: number
    tasks_completed: number
  }[]
  equipment_utilization: number
}

// API Response types
export interface BayTasksResponse {
  bay_number: string
  loading_tasks: {
    id: number
    loading_date: string | null
    planned_start_time: string | null
    planned_end_time: string | null
    is_active: boolean | null
    supervisor_id: number | null
    do_master: {
      id: number
      do_number: string
      vehicle_no: string | null
      client: {
        name: string
      } | null
      do_master_products: {
        quantity: number
        product: {
          id: number
          name: string
          unit_weight: number | null
          unit: string | null
        } | null
      }[]
    } | null
    users: {
      id: number
      name: string | null
    } | null
    loading_task_assignments: {
      id: number
      status: string | null
      loader_id: number
      assigned_at: string | null
      loaders: {
        id: number
        name: string
        status: string | null
        is_active: boolean | null
      } | null
    }[]
    loading_task_submissions: {
      id: number
      submit_time: string
      loading_task_submission_products: {
        quantity: number
        product: {
          unit_weight: number | null
        } | null
      }[]
    }[]
    loader_contributions: {
      quantity_loaded: number
      recorded_at: string | null
      product: {
        unit_weight: number | null
      } | null
    }[]
  }[]
}

// Component Props
export interface BayTableProps {
  searchQuery?: string
  dateFilter?: string
}

export interface BayDashboardProps {
  selectedDate?: string
}

export interface BayDetailsProps {
  params: {
    bay: string
  }
}

// Filter and sort options
export interface BayFilterOptions {
  status: "all" | "active" | "idle" | "maintenance"
  utilization: "all" | "high" | "medium" | "low"
  dateRange: string
  sortBy: "bay_number" | "utilization" | "throughput" | "efficiency"
  sortOrder: "asc" | "desc"
}

// Utility types for safe typing
export type BayStatus = "active" | "idle" | "maintenance" | "offline"
export type TaskStatus = "pending" | "in_progress" | "completed" | "cancelled"
export type LoaderStatus = "available" | "busy" | "on_break" | "offline"
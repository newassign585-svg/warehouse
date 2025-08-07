// Loader management types based on existing loader performance logic
export interface LoaderContributionData {
  loader_id: number
  quantity_loaded: number
  recorded_at: string
  loading_task_id: number
  product: { name: string; unit_weight: number } | { name: string; unit_weight: number }[]
  shift: { name: string } | { name: string }[]
  loader: { name: string } | { name: string }[]
}

export interface LoaderContribution {
  date: string
  shift: string
  product: string
  quantity: number
  weight: number
  task_id: number
  bay?: string
  supervisor?: string
}

export interface LoaderPerformanceData {
  loader_id: number
  loader_name: string
  total_contributions: number
  total_weight: number
  total_tasks: number
  days_worked: number
  avg_contribution: number
  last_activity: string
  performance_score: number
  current_status: LoaderStatus
  current_task_id: number | null
  contributions: LoaderContribution[]
}

// Intermediate type for processing with Sets
export interface LoaderDataTemp extends Omit<LoaderPerformanceData, "total_tasks" | "days_worked"> {
  total_tasks: Set<number>
  days_worked: Set<string>
}

export interface LoaderCardData {
  loader_id: number
  loader_name: string
  current_status: LoaderStatus
  current_task_info: LoaderCurrentTask | null
  today_performance: {
    weight_loaded: number
    tasks_completed: number
    hours_worked: number
    contributions: number
  }
  recent_performance: {
    avg_daily_weight: number
    avg_daily_tasks: number
    days_active: number
    performance_score: number
  }
  last_activity: string | null
}

// Compact loader data for grid view
export interface CompactLoaderData {
  loader_id: number
  loader_name: string
  bay_number: string | null
  status: LoaderStatus
  supervisor_name: string | null
  vehicle_no: string | null
  do_number: string | null
  client_name: string | null
  assigned_at: string | null
  is_active: boolean
  planned_end_time: string | null
  task_id: number | null
}

export interface LoaderCurrentTask {
  task_id: number
  bay_number: string | null
  vehicle_no: string | null
  do_number: string | null
  supervisor_name: string | null
  client_name: string | null
  assigned_at: string
  estimated_completion: string | null
}

export interface LoaderDetailedInfo {
  loader_id: number
  loader_name: string
  current_status: LoaderStatus
  current_task: LoaderCurrentTask | null
  stats: {
    total_contributions: number
    total_weight: number
    total_tasks: number
    days_worked: number
    avg_contribution: number
    performance_score: number
    efficiency_rating: LoaderEfficiencyRating
  }
  daily_breakdown: LoaderDailyStats[]
  recent_contributions: LoaderContribution[]
  task_history: LoaderTaskHistory[]
}

export interface LoaderDailyStats {
  date: string
  contributions: number
  weight_loaded: number
  tasks_worked: number
  hours_active: number
  shifts: string[]
  performance_score: number
}

export interface LoaderTaskHistory {
  task_id: number
  bay_number: string | null
  vehicle_no: string | null
  do_number: string | null
  supervisor_name: string | null
  client_name: string | null
  assigned_at: string
  completed_at: string | null
  total_weight: number
  total_contributions: number
  duration_hours: number | null
  status: TaskStatus
}

export interface LoaderFilters {
  dateFrom: string
  dateTo: string
  shift: string
  status: LoaderStatus | "all"
  performance: LoaderEfficiencyRating | "all"
  searchQuery: string
}

export interface Shift {
  id: number
  name: string
  start_time: string | null
  end_time: string | null
}

// Enums and Union Types
export type LoaderStatus = "available" | "busy" | "on_break" | "offline"

export type LoaderEfficiencyRating = "excellent" | "good" | "average" | "needs_improvement"

export type TaskStatus = "pending" | "in_progress" | "completed" | "cancelled"

// Component Props
export interface LoaderTableProps {
  searchQuery?: string
  dateFilter?: string
}

export interface CompactLoaderTableProps {
  searchQuery?: string
  dateFilter?: string
}

export interface LoaderDashboardProps {
  selectedDate?: string
}

export interface LoaderDetailsProps {
  params: {
    loaderId: string
  }
}

// API Response Types (following same pattern as supervisor/bay)
export interface LoaderAssignmentResponse {
  id: number
  loading_task_id: number
  loader_id: number
  assigned_at: string | null
  unassigned_at: string | null
  status: string | null
  loading_tasks: {
    id: number
    bay_number: string | null
    do_master: {
      do_number: string
      vehicle_no: string | null
      client: {
        name: string
      } | null
    } | null
    users: {
      name: string | null
    } | null
  } | null
  loaders: {
    id: number
    name: string
    status: string | null
    current_task_id: number | null
    is_active: boolean | null
  } | null
}

export interface LoaderStatsOverview {
  loader_id: number
  loader_name: string
  total_loaders: number
  active_loaders: number
  busy_loaders: number
  available_loaders: number
  total_weight_today: number
  total_tasks_today: number
  avg_performance_score: number
  top_performer: {
    loader_name: string
    performance_score: number
  } | null
}

// Performance Calculation Types
export interface PerformanceMetrics {
  weight_score: number // 0-50 points
  task_score: number // 0-30 points  
  consistency_score: number // 0-20 points
  total_score: number // 0-100 points
  rating: LoaderEfficiencyRating
}

// Utility Functions Types
export type LoaderSortBy = "name" | "performance" | "weight" | "tasks" | "last_activity"
export type SortOrder = "asc" | "desc"

export interface LoaderSortOptions {
  sortBy: LoaderSortBy
  order: SortOrder
}

// Constants for performance calculations
export const PERFORMANCE_THRESHOLDS = {
  EXCELLENT: 80,
  GOOD: 60,
  AVERAGE: 40,
  WEIGHT_MAX_DAILY: 1000, // kg per day for max weight score
  TASKS_MAX_DAILY: 3, // tasks per day for max task score
  CONSISTENCY_MAX_DAYS: 30, // days for max consistency score
} as const

export const LOADER_STATUS_COLORS = {
  available: "text-green-600 bg-green-50",
  busy: "text-blue-600 bg-blue-50", 
  on_break: "text-amber-600 bg-amber-50",
  offline: "text-gray-600 bg-gray-50",
} as const

export const PERFORMANCE_COLORS = {
  excellent: "text-green-600 bg-green-50",
  good: "text-blue-600 bg-blue-50",
  average: "text-amber-600 bg-amber-50", 
  needs_improvement: "text-red-600 bg-red-50",
} as const
// Database schema types based on actual PostgreSQL tables

// Base database types matching your schema exactly
export interface Client {
  id: number
  name: string
}

export interface DoMaster {
  id: number
  do_number: string
  do_date: string | null
  vehicle_no: string | null
  is_assigned: boolean | null
  created_at: string | null
  invoice_number: string | null
  transporter_id: number | null
  client_id: number | null
}

export interface DoMasterProduct {
  id: number
  do_master_id: number | null
  product_id: number | null
  quantity: number
}

export interface Product {
  id: number
  name: string
  unit_weight: number | null
  product_code: string
  unit: string | null
}

export interface LoadingTask {
  id: number
  supervisor_id: number | null
  loading_date: string | null
  do_id: number | null
  slug: string | null
  description: string | null
  planned_start_time: string | null
  planned_end_time: string | null
  is_active: boolean | null
  bay_number: string | null
  invoice_number: string | null
  created_at: string | null
  shift_id: number | null
}

export interface LoadingTaskAssignment {
  id: number
  loading_task_id: number
  loader_id: number
  assigned_at: string | null
  unassigned_at: string | null
  status: string | null
  notes: string | null
}

export interface LoadingTaskSubmission {
  id: number
  loading_task_id: number | null
  submit_time: string
  remark: string | null
  created_at: string | null
}

export interface LoadingTaskSubmissionProduct {
  id: number
  loading_task_submission_id: number | null
  product_id: number | null
  quantity: number
  created_at: string | null
}

export interface LoadingSnapshot {
  id: number
  loading_task_id: number
  product_id: number
  quantity: number
  snapshot_time: string
  shift_id: number | null
  snapshot_date: string | null
}

export interface LoaderContribution {
  id: number
  loading_task_id: number
  loader_id: number
  product_id: number
  quantity_loaded: number
  recorded_at: string | null
  shift_id: number | null
  notes: string | null
}

export interface Loader {
  id: number
  name: string
  is_active: boolean | null
  created_at: string | null
  status: string | null
  current_task_id: number | null
}

export interface User {
  id: number
  name: string | null
  phone_number: string | null
  role: string | null
  emp_id: string | null
  password_hash: string | null
  is_active: boolean | null
  team_priority: number | null
  created_at: string | null
  auth_id: string | null
}

export interface Notification {
  id: number
  user_id: number | null
  do_id: number | null
  is_read: boolean | null
  created_at: string | null
}

export interface Transporter {
  id: number
  name: string
  phone: string | null
  email: string | null
  address: string | null
  created_at: string | null
}

export interface Shift {
  id: number
  name: string | null
  start_time: string | null
  end_time: string | null
}

// Supabase response types (handles array/object inconsistency)
export type SupabaseRelation<T> = T | T[] | null

// Common Supabase response patterns used in your queries
export interface SupabaseDoMasterResponse extends DoMaster {
  client?: SupabaseRelation<Client>
  transporter?: SupabaseRelation<Transporter>
  do_master_products?: SupabaseRelation<SupabaseDoMasterProductResponse>
  loading_tasks?: SupabaseRelation<SupabaseLoadingTaskResponse>
  notifications?: SupabaseRelation<Notification>
}

export interface SupabaseDoMasterProductResponse extends DoMasterProduct {
  product?: SupabaseRelation<Product>
}

export interface SupabaseLoadingTaskResponse extends LoadingTask {
  users?: SupabaseRelation<User>
  do_master?: SupabaseRelation<SupabaseDoMasterResponse>
  loading_task_assignments?: SupabaseRelation<SupabaseLoadingTaskAssignmentResponse>
  loading_task_submissions?: SupabaseRelation<SupabaseLoadingTaskSubmissionResponse>
  loading_snapshots?: SupabaseRelation<SupabaseLoadingSnapshotResponse>
  loader_contributions?: SupabaseRelation<SupabaseLoaderContributionResponse>
}

export interface SupabaseLoadingTaskAssignmentResponse extends LoadingTaskAssignment {
  loader?: SupabaseRelation<Loader>
  loaders?: SupabaseRelation<Loader> // Alternative name used in some queries
}

export interface SupabaseLoadingTaskSubmissionResponse extends LoadingTaskSubmission {
  loading_task_submission_products?: SupabaseRelation<SupabaseLoadingTaskSubmissionProductResponse>
}

export interface SupabaseLoadingTaskSubmissionProductResponse extends LoadingTaskSubmissionProduct {
  product?: SupabaseRelation<Product>
}

export interface SupabaseLoadingSnapshotResponse extends LoadingSnapshot {
  product?: SupabaseRelation<Product>
  shifts?: SupabaseRelation<Shift>
}

export interface SupabaseLoaderContributionResponse extends LoaderContribution {
  product?: SupabaseRelation<Product>
  loader?: SupabaseRelation<Loader>
  loaders?: SupabaseRelation<Loader> // Alternative name
  shift?: SupabaseRelation<Shift>
}

export interface SupabaseNotificationResponse extends Notification {
  do_master?: SupabaseRelation<SupabaseDoMasterResponse>
  users?: SupabaseRelation<User>
}

// Common event data structures
export interface LoadingDataRefreshEvent {
  type: string
  data?: unknown
}

export interface LoaderStatusEvent {
  type: string
  detail?: unknown
}

// Generic record type for unknown structures
export type DatabaseRecord = Record<string, unknown>

// Utility type for safe property access
export function safeGet<T extends DatabaseRecord, K extends keyof T>(obj: T | null | undefined, key: K): T[K] | null {
  return obj?.[key] ?? null
}

// Helper to normalize Supabase relations
export function normalizeSupabaseRelation<T>(relation: SupabaseRelation<T>): T | null {
  if (!relation) return null
  if (Array.isArray(relation)) {
    return relation.length > 0 ? relation[0] : null
  }
  return relation
}

export function normalizeSupabaseArray<T>(relation: SupabaseRelation<T>): T[] {
  if (!relation) return []
  if (Array.isArray(relation)) return relation
  return [relation]
}
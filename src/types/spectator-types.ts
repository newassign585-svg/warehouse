// Comprehensive types for spectator dashboard
export interface SpectatorClient {
  id: number
  name: string
}

export interface SpectatorTransporter {
  id: number
  name: string
  phone: string | null
  email: string | null
  address: string | null
  created_at: string
}

export interface SpectatorProduct {
  id: number
  name: string
  unit_weight: number | null
  product_code: string
  unit: string | null
}

export interface SpectatorShift {
  id: number
  name: string | null
  start_time: string | null
  end_time: string | null
}

export interface SpectatorUser {
  id: number
  name: string | null
  phone_number: string | null
  role: string | null
  emp_id: string | null
  is_active: boolean
  team_priority: number
  created_at: string
}

export interface SpectatorLoader {
  id: number
  name: string
  is_active: boolean
  created_at: string
  status: 'available' | 'busy' | 'on_break' | 'offline'
  current_task_id: number | null
}

export interface SpectatorDOMaster {
  id: number
  do_number: string
  do_date: string | null
  vehicle_no: string | null
  is_assigned: boolean
  created_at: string
  invoice_number: string | null
  transporter_id: number | null
  client_id: number | null
  client: SpectatorClient | null
  transporter: SpectatorTransporter | null
  do_master_products: SpectatorDOMasterProduct[]
}

export interface SpectatorDOMasterProduct {
  id: number
  do_master_id: number
  product_id: number
  quantity: number
  product: SpectatorProduct
}

export interface SpectatorLoadingTask {
  id: number
  supervisor_id: number | null
  loading_date: string | null
  do_id: number | null
  slug: string | null
  description: string | null
  planned_start_time: string | null
  planned_end_time: string | null
  is_active: boolean
  bay_number: string | null
  invoice_number: string | null
  created_at: string
  supervisor: SpectatorUser | null
  do_master: SpectatorDOMaster | null
  loading_task_assignments: SpectatorLoadingTaskAssignment[]
  loading_task_submissions: SpectatorLoadingTaskSubmission[]
  loading_snapshots: SpectatorLoadingSnapshot[]
  loader_contributions: SpectatorLoaderContribution[]
}

export interface SpectatorLoadingTaskAssignment {
  id: number
  loading_task_id: number
  loader_id: number
  assigned_at: string
  unassigned_at: string | null
  status: 'active' | 'paused' | 'completed' | 'removed'
  notes: string | null
  loader: SpectatorLoader
}

export interface SpectatorLoadingTaskSubmission {
  id: number
  loading_task_id: number
  submit_time: string
  remark: string | null
  created_at: string
  loading_task_submission_products: SpectatorLoadingTaskSubmissionProduct[]
}

export interface SpectatorLoadingTaskSubmissionProduct {
  id: number
  loading_task_submission_id: number
  product_id: number
  quantity: number
  created_at: string
  product: SpectatorProduct
}

export interface SpectatorLoadingSnapshot {
  id: number
  loading_task_id: number
  product_id: number
  quantity: number
  snapshot_time: string
  shift_id: number | null
  snapshot_date: string | null
  product: SpectatorProduct
  shift: SpectatorShift | null
}

export interface SpectatorLoaderContribution {
  id: number
  loading_task_id: number
  loader_id: number
  product_id: number
  quantity_loaded: number
  recorded_at: string
  shift_id: number | null
  notes: string | null
  loader: SpectatorLoader
  product: SpectatorProduct
  shift: SpectatorShift | null
}

export interface SpectatorLoaderActivityLog {
  id: number
  loader_id: number
  loading_task_id: number | null
  activity_type: 'assigned' | 'unassigned' | 'break_start' | 'break_end' | 'screenshot_taken' | 'task_completed'
  activity_time: string
  screenshot_url: string | null
  notes: string | null
  created_by: number | null
  loader: SpectatorLoader
  loading_task: SpectatorLoadingTask | null
  created_by_user: SpectatorUser | null
}

export interface SpectatorNotification {
  id: number
  user_id: number | null
  do_id: number | null
  is_read: boolean
  created_at: string
  user: SpectatorUser | null
  do_master: SpectatorDOMaster | null
}

// Comprehensive stats interface
export interface SpectatorDashboardStats {
  // Overall metrics
  totalOperations: number
  activeOperations: number
  completedOperations: number
  pendingOperations: number
  
  // Tonnage metrics
  totalExpectedTonnage: number
  totalCompletedTonnage: number
  totalContributedTonnage: number
  efficiency: number
  
  // Resource metrics
  totalSupervisors: number
  activeSupervisors: number
  totalBays: number
  activeBays: number
  totalLoaders: number
  activeLoaders: number
  busyLoaders: number
  availableLoaders: number
  onBreakLoaders: number
  offlineLoaders: number
  
  // Client & Transporter metrics
  totalClients: number
  activeClients: number
  totalTransporters: number
  activeTransporters: number
  
  // Product metrics
  totalProducts: number
  productsInProgress: number
  
  // Time metrics
  avgTaskDuration: number
  avgLoadingTime: number
  onTimeDeliveries: number
  delayedDeliveries: number
  
  // Activity metrics
  totalActivities: number
  screenshotsTaken: number
  breaksToday: number
  taskCompletions: number
  
  // Performance metrics by shift
  shiftPerformance: ShiftPerformance[]
  
  // Top performers
  topLoaders: TopPerformer[]
  topSupervisors: TopPerformer[]
  topClients: TopPerformer[]
}

export interface ShiftPerformance {
  shiftId: number
  shiftName: string
  startTime: string
  endTime: string
  totalTonnage: number
  completedTonnage: number
  efficiency: number
  activeLoaders: number
  completedTasks: number
}

export interface TopPerformer {
  id: number
  name: string
  metric: number
  unit: string
  rank: number
}

// Operation lifecycle with all details
export interface DetailedOperation {
  // Basic info
  id: number
  doNumber: string
  vehicle: string
  client: string
  transporter: string | null
  supervisor: string
  bay: string | null
  status: 'not-picked' | 'in-progress' | 'completed' | 'delayed'
  priority: 'high' | 'medium' | 'low'
  
  // Timing
  plannedStartTime: string | null
  plannedEndTime: string | null
  actualStartTime: string | null
  actualEndTime: string | null
  eta: string | null
  duration: number | null
  
  // Progress
  expectedTonnage: number
  completedTonnage: number
  contributedTonnage: number
  progress: number
  
  // Resources
  assignedLoaders: LoaderAssignment[]
  activeLoaders: number
  
  // Products
  products: ProductDetail[]
  
  // Activities
  recentActivities: ActivityDetail[]
  screenshots: string[]
  
  // Snapshots
  loadingSnapshots: SnapshotDetail[]
  
  // Performance
  efficiency: number
  onTimeStatus: 'on-time' | 'delayed' | 'early'
  delayMinutes: number | null
}

export interface LoaderAssignment {
  loaderId: number
  loaderName: string
  status: 'active' | 'paused' | 'completed' | 'removed'
  assignedAt: string
  unassignedAt: string | null
  contributedTonnage: number
  efficiency: number
}

export interface ProductDetail {
  productId: number
  productName: string
  productCode: string
  expectedQuantity: number
  completedQuantity: number
  contributedQuantity: number
  unitWeight: number
  unit: string
  progress: number
}

export interface ActivityDetail {
  id: number
  loaderId: number
  loaderName: string
  activityType: string
  activityTime: string
  notes: string | null
  screenshotUrl: string | null
}

export interface SnapshotDetail {
  id: number
  productName: string
  quantity: number
  snapshotTime: string
  shiftName: string | null
}

// Chart data interfaces
export interface ChartData {
  labels: string[]
  datasets: ChartDataset[]
}

export interface ChartDataset {
  label: string
  data: number[]
  backgroundColor?: string | string[]
  borderColor?: string
  borderWidth?: number
  fill?: boolean
}

// Dashboard view modes
export type SpectatorViewMode = 'overview' | 'operations' | 'analytics' | 'realtime' | 'resources' | 'activities'
export type SpectatorFilterStatus = 'all' | 'active' | 'completed' | 'delayed' | 'pending'
export type SpectatorTimeRange = 'today' | 'week' | 'month' | 'custom'
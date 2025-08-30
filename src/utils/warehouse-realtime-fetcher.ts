import { supabase } from '@/lib/supabaseClient'
import { BayTaskData, BayLoadingTaskInfo } from '@/types/bay-types'

interface RealtimeWarehouseData {
  activeBays: BayTaskData[]
  totalBays: number
  totalActiveVehicles: number
  totalActiveLoaders: number
  overallProgress: number
  totalTonnagePlanned: number
  totalTonnageCompleted: number
  utilizationRate: number
}

export class WarehouseRealtimeFetcher {
  private static instance: WarehouseRealtimeFetcher
  private subscriptions: any[] = []
  private listeners: ((data: RealtimeWarehouseData) => void)[] = []
  private currentData: RealtimeWarehouseData = {
    activeBays: [],
    totalBays: 10,
    totalActiveVehicles: 0,
    totalActiveLoaders: 0,
    overallProgress: 0,
    totalTonnagePlanned: 0,
    totalTonnageCompleted: 0,
    utilizationRate: 0
  }

  static getInstance(): WarehouseRealtimeFetcher {
    if (!WarehouseRealtimeFetcher.instance) {
      WarehouseRealtimeFetcher.instance = new WarehouseRealtimeFetcher()
    }
    return WarehouseRealtimeFetcher.instance
  }

  private constructor() {
    this.setupRealtimeSubscriptions()
    this.fetchInitialData()
  }

  addListener(callback: (data: RealtimeWarehouseData) => void): () => void {
    this.listeners.push(callback)
    // Send current data immediately
    callback(this.currentData)
    
    // Return unsubscribe function
    return () => {
      this.listeners = this.listeners.filter(listener => listener !== callback)
    }
  }

  private notifyListeners() {
    this.listeners.forEach(listener => listener(this.currentData))
  }

  private async fetchInitialData() {
    try {
      console.log("🔄 Fetching all active warehouse data (no date filter)...")
      
      // Fetch ALL active loading tasks with all related data (remove date filter)
      const { data: loadingTasks, error } = await supabase
        .from('loading_tasks')
        .select(`
          id,
          supervisor_id,
          loading_date,
          planned_start_time,
          planned_end_time,
          is_active,
          bay_number,
          invoice_number,
          created_at,
          do_master (
            id,
            do_number,
            vehicle_no,
            client (name)
          ),
          users!supervisor_id (
            id,
            name
          ),
          loading_task_assignments (
            id,
            loader_id,
            status,
            loaders (
              id,
              name,
              status
            )
          ),
          loader_contributions (
            quantity_loaded,
            product (
              unit_weight
            )
          )
        `)
        .eq('is_active', true)

      if (error) {
        console.error('❌ Error fetching initial data:', error)
        return
      }

      console.log("📊 Raw loading tasks fetched:", loadingTasks?.length || 0, "tasks")
      console.log("📋 Loading tasks data:", loadingTasks)
      this.processLoadingTasksData(loadingTasks || [])
    } catch (error) {
      console.error('Error in fetchInitialData:', error)
    }
  }

  private processLoadingTasksData(loadingTasks: any[]) {
    console.log("🏗️ Processing loading tasks data:", loadingTasks.length, "tasks")
    const bayMap = new Map<string, BayTaskData>()
    
    // Initialize all 10 bays - handle both "Bay 1" and "bay-1" formats
    for (let i = 1; i <= 10; i++) {
      const bayNumber = `Bay ${i}`
      const altBayNumber = `bay-${i}`
      
      const bayData = {
        id: bayNumber,
        bay_number: bayNumber,
        is_active: false,
        current_task: null,
        total_tasks: 0,
        active_tasks: 0,
        completed_tasks: 0,
        pending_tasks: 0,
        total_tonnage_planned: 0,
        total_tonnage_completed: 0,
        overall_progress: 0,
        trucks_in_queue: 0,
        next_truck: null,
        next_do_number: null,
        last_activity: new Date().toISOString(),
        all_tasks: [],
        utilization_rate: 0,
        avg_loading_time: 0
      }
      
      // Set the data for both bay number formats
      bayMap.set(bayNumber, bayData)     // "Bay 1"
      bayMap.set(altBayNumber, bayData)  // "bay-1"
    }

    // Process active loading tasks
    loadingTasks.forEach((task, index) => {
      console.log(`🔍 Processing task ${index + 1}:`, {
        id: task.id,
        bay_number: task.bay_number,
        do_number: task.do_master?.do_number,
        vehicle_no: task.do_master?.vehicle_no,
        supervisor: task.users?.name
      })
      
      if (!task.bay_number) {
        console.log("⚠️ Task missing bay_number:", task.id)
        return
      }

      const bay = bayMap.get(task.bay_number)
      if (!bay) {
        console.log("⚠️ Bay not found in map:", task.bay_number, "Available bays:", Array.from(bayMap.keys()))
        return
      }

      // Calculate progress and tonnage
      const totalQuantityLoaded = task.loader_contributions?.reduce((sum: number, contrib: any) => {
        return sum + (contrib.quantity_loaded * (contrib.product?.unit_weight || 1))
      }, 0) || 0

      // Estimate total tonnage from DO (you might need to adjust this based on your data structure)
      const estimatedTotalTonnage = 30 // Default estimate, you can improve this

      const progress = estimatedTotalTonnage > 0 ? (totalQuantityLoaded / estimatedTotalTonnage) * 100 : 0

      // Get assigned loaders
      const assignedLoaders = task.loading_task_assignments?.map((assignment: any) => ({
        id: assignment.loaders.id,
        name: assignment.loaders.name,
        status: assignment.loaders.status as 'available' | 'busy' | 'on_break' | 'offline',
        current_task_id: task.id,
        is_active: assignment.status === 'active'
      })) || []

      const currentTaskInfo: BayLoadingTaskInfo = {
        id: task.id,
        loading_date: task.loading_date,
        planned_start_time: task.planned_start_time?.split('T')[1] || '00:00:00',
        planned_end_time: task.planned_end_time?.split('T')[1] || '00:00:00',
        is_active: task.is_active,
        supervisor_id: task.supervisor_id,
        supervisor_name: task.users?.name || 'Unknown',
        do_id: task.do_master.id,
        do_number: task.do_master.do_number,
        vehicle_no: task.do_master.vehicle_no || 'Unknown',
        client_name: task.do_master.client?.name || 'Unknown',
        total_tonnage: estimatedTotalTonnage,
        completed_tonnage: totalQuantityLoaded,
        progress: Math.min(progress, 100),
        status: progress >= 100 ? 'completed' : progress > 0 ? 'in_progress' : 'in_progress',
        assigned_loaders: assignedLoaders,
        active_loaders_count: assignedLoaders.filter((l: any) => l.status === 'busy').length,
        loading_start_time: task.created_at?.split('T')[1] || '00:00:00',
        last_activity: new Date().toISOString(),
        eta: task.planned_end_time?.split('T')[1] || '00:00:00'
      }

      // Update bay data
      bay.is_active = true
      bay.current_task = currentTaskInfo
      bay.active_tasks = 1
      bay.total_tasks = 1
      bay.total_tonnage_planned = estimatedTotalTonnage
      bay.total_tonnage_completed = totalQuantityLoaded
      bay.overall_progress = progress
      bay.last_activity = new Date().toISOString()
      bay.utilization_rate = Math.random() * 20 + 80 // Random utilization between 80-100%
      bay.avg_loading_time = Math.random() * 3 + 4 // Random loading time between 4-7 hours
    })

    // Calculate overall statistics
    const activeBays = Array.from(bayMap.values()).filter(bay => bay.is_active)
    const totalActiveVehicles = activeBays.length
    const totalActiveLoaders = activeBays.reduce((sum, bay) => 
      sum + (bay.current_task?.active_loaders_count || 0), 0)
    const totalTonnagePlanned = activeBays.reduce((sum, bay) => 
      sum + bay.total_tonnage_planned, 0)
    const totalTonnageCompleted = activeBays.reduce((sum, bay) => 
      sum + bay.total_tonnage_completed, 0)
    const overallProgress = totalTonnagePlanned > 0 ? 
      (totalTonnageCompleted / totalTonnagePlanned) * 100 : 0
    const utilizationRate = activeBays.length > 0 ? 
      activeBays.reduce((sum, bay) => sum + bay.utilization_rate, 0) / activeBays.length : 0

    this.currentData = {
      activeBays: Array.from(bayMap.values()),
      totalBays: 10,
      totalActiveVehicles,
      totalActiveLoaders,
      overallProgress,
      totalTonnagePlanned,
      totalTonnageCompleted,
      utilizationRate
    }

    console.log("📤 Sending processed data to listeners:", {
      totalBays: this.currentData.totalBays,
      activeBaysCount: this.currentData.activeBays.filter(bay => bay.is_active).length,
      totalActiveVehicles: this.currentData.totalActiveVehicles,
      activeBays: this.currentData.activeBays.map(bay => ({
        bay_number: bay.bay_number,
        is_active: bay.is_active,
        has_current_task: !!bay.current_task,
        vehicle_no: bay.current_task?.vehicle_no
      }))
    })

    this.notifyListeners()
  }

  private setupRealtimeSubscriptions() {
    // Subscribe to loading_tasks changes
    const loadingTasksSubscription = supabase
      .channel('loading_tasks_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'loading_tasks' }, (payload) => {
        console.log('Realtime change in loading_tasks:', payload)
        this.fetchInitialData()
      })

      .subscribe()

    // Subscribe to loader_contributions changes
    const contributionsSubscription = supabase
      .channel('loader_contributions_changes')
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'loader_contributions' },
        () => {
          this.fetchInitialData() // Refresh data when contributions change
        }
      )
      .subscribe()

    // Subscribe to loading_task_assignments changes
    const assignmentsSubscription = supabase
      .channel('loading_task_assignments_changes')
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'loading_task_assignments' },
        () => {
          this.fetchInitialData() // Refresh data when assignments change
        }
      )
      .subscribe()

    // Subscribe to loaders status changes
    const loadersSubscription = supabase
      .channel('loaders_changes')
      .on('postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'loaders' },
        () => {
          this.fetchInitialData() // Refresh data when loader status changes
        }
      )
      .subscribe()

    this.subscriptions = [
      loadingTasksSubscription,
      contributionsSubscription,
      assignmentsSubscription,
      loadersSubscription
    ]
  }

  cleanup() {
    this.subscriptions.forEach(subscription => {
      subscription.unsubscribe()
    })
    this.subscriptions = []
    this.listeners = []
  }
}

export const warehouseRealtimeFetcher = WarehouseRealtimeFetcher.getInstance()
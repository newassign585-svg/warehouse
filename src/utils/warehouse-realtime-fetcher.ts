import { supabase } from "@/lib/supabaseClient"
import type { RealtimeChannel, RealtimePostgresChangesPayload } from "@supabase/supabase-js"
import type { BayTaskData, BayLoadingTaskInfo, BayLoaderInfo, LoaderStatus } from "@/types/bay-types"

/**
 * Added explicit DB row types based on your SQL schema and removed all any/unknown usage.
 * We also type the Supabase select via .returns<RawLoadingTaskRow[]>() and the map callback parameter.
 */

// Database row types (from your schema)
type DBRowLoadingTasks = {
  id: number
  supervisor_id: number | null
  loading_date: string | null // date -> string
  do_id: number | null
  slug: string | null
  description: string | null
  planned_start_time: string | null // timestamp -> string
  planned_end_time: string | null // timestamp -> string
  is_active: boolean | null
  bay_number: string | null
  invoice_number: string | null
  created_at: string | null // timestamp -> string
}

type DBRowLoaderContributions = {
  id: number
  loading_task_id: number
  loader_id: number
  product_id: number
  quantity_loaded: number
  recorded_at: string | null
  shift_id: number | null
  notes: string | null
}

type DBRowLoadingTaskAssignments = {
  id: number
  loading_task_id: number
  loader_id: number
  assigned_at: string | null
  unassigned_at: string | null
  status: "active" | "paused" | "completed" | "removed" | null
  notes: string | null
}

type DBRowLoaders = {
  id: number
  name: string
  is_active: boolean | null
  created_at: string | null
  status: "available" | "busy" | "on_break" | "offline" | null
  current_task_id: number | null
}

// Realtime payload shape consumed by UI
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

// Flattened record used inside processing logic
type LoadingTaskRecord = {
  id: number
  supervisor_id: number | null
  loading_date: string | null
  planned_start_time: string | null
  planned_end_time: string | null
  is_active: boolean | null
  bay_number: string | null
  invoice_number: string | null
  created_at: string | null
  do_master: {
    id: number
    do_number: string
    vehicle_no: string | null
    client: {
      name: string
    } | null
  } | null
  users: {
    id: number
    name: string | null
  } | null
  loading_task_assignments: {
    id: number
    loader_id: number
    status: "active" | "paused" | "completed" | "removed" | null
    loaders: {
      id: number
      name: string
      status: LoaderStatus | null
      is_active: boolean | null
    } | null
  }[]
  loader_contributions: {
    quantity_loaded: number
    product: {
      unit_weight: number | null
    } | null
  }[]
  loading_task_submissions: {
    id: number
    submit_time: string
  }[]
}

// Raw Supabase shape (nested arrays for joins)
type RawLoadingTaskRow = {
  id: number
  supervisor_id: number | null
  loading_date: string | null
  planned_start_time: string | null
  planned_end_time: string | null
  is_active: boolean | null
  bay_number: string | null
  invoice_number: string | null
  created_at: string | null
  do_master: {
    id: number
    do_number: string
    vehicle_no: string | null
    client: {
      name: string
    } | null
  } | null
  users: {
    id: number
    name: string | null
  } | null
  loading_task_assignments: Array<{
    id: number
    loader_id: number
    status: "active" | "paused" | "completed" | "removed" | null
    loaders: {
      id: number
      name: string
      status: LoaderStatus | null
      is_active: boolean | null
    } | null
  }> | null
  loader_contributions: Array<{
    quantity_loaded: number
    product: {
      unit_weight: number | null
    } | null
  }> | null
  loading_task_submissions: Array<{
    id: number
    submit_time: string
  }> | null
}

// Normalize arrays from Supabase joins into a flat record
function normalizeLoadingTask(raw: RawLoadingTaskRow): LoadingTaskRecord {
  const doMaster = raw.do_master ?? null
  const client = doMaster?.client ?? null
  const user = raw.users ?? null

  const assignments =
    raw.loading_task_assignments?.map((a) => {
      const loader = a.loaders ?? null
      return {
        id: a.id,
        loader_id: a.loader_id,
        status: a.status,
        loaders: loader
          ? {
              id: loader.id,
              name: loader.name,
              status: loader.status,
              is_active: loader.is_active,
            }
          : null,
      }
    }) ?? []

  const contributions =
    raw.loader_contributions?.map((c) => {
      const product = c.product ?? null
      return {
        quantity_loaded: c.quantity_loaded,
        product: product ? { unit_weight: product.unit_weight } : null,
      }
    }) ?? []

  const submissions =
    raw.loading_task_submissions?.map((s) => ({
      id: s.id,
      submit_time: s.submit_time,
    })) ?? []

  return {
    id: raw.id,
    supervisor_id: raw.supervisor_id,
    loading_date: raw.loading_date,
    planned_start_time: raw.planned_start_time,
    planned_end_time: raw.planned_end_time,
    is_active: raw.is_active,
    bay_number: raw.bay_number,
    invoice_number: raw.invoice_number,
    created_at: raw.created_at,
    do_master: doMaster
      ? {
          id: doMaster.id,
          do_number: doMaster.do_number,
          vehicle_no: doMaster.vehicle_no,
          client: client ? { name: client.name } : null,
        }
      : null,
    users: user ? { id: user.id, name: user.name } : null,
    loading_task_assignments: assignments,
    loader_contributions: contributions,
    loading_task_submissions: submissions,
  }
}

export class WarehouseRealtimeFetcher {
  private static instance: WarehouseRealtimeFetcher
  private subscriptions: RealtimeChannel[] = []
  private listeners: Array<(data: RealtimeWarehouseData) => void> = []
  private currentData: RealtimeWarehouseData = {
    activeBays: [],
    totalBays: 10,
    totalActiveVehicles: 0,
    totalActiveLoaders: 0,
    overallProgress: 0,
    totalTonnagePlanned: 0,
    totalTonnageCompleted: 0,
    utilizationRate: 0,
  }
  private currentDate: string | null = null

  static getInstance(): WarehouseRealtimeFetcher {
    if (!WarehouseRealtimeFetcher.instance) {
      WarehouseRealtimeFetcher.instance = new WarehouseRealtimeFetcher()
    }
    return WarehouseRealtimeFetcher.instance
  }

  private constructor() {
    this.setupRealtimeSubscriptions()
    this.fetchInitialData().catch((err) => {
      console.error("Error in constructor fetchInitialData:", err)
    })
  }

  addListener(callback: (data: RealtimeWarehouseData) => void, selectedDate?: string): () => void {
    this.listeners.push(callback)
    
    // Update the current date if provided and different from current
    if (selectedDate && selectedDate !== this.currentDate) {
      this.setDate(selectedDate)
    } else {
      // Send current data immediately if no date change
    callback(this.currentData)
    }

    // Return unsubscribe function
    return () => {
      this.listeners = this.listeners.filter((listener) => listener !== callback)
    }
  }

  setDate(selectedDate: string | null) {
    console.log("🗓️ Setting warehouse date filter to:", selectedDate)
    this.currentDate = selectedDate
    this.fetchInitialData().catch((err) => {
      console.error("Error in setDate fetchInitialData:", err)
    })
  }

  private notifyListeners() {
    this.listeners.forEach((listener) => listener(this.currentData))
  }

  private async fetchInitialData() {
    try {
      const dateFilter = this.currentDate
      console.log("🔄 Fetching warehouse data", dateFilter ? `for date: ${dateFilter}` : "(no date filter)")

      let query = supabase
        .from("loading_tasks")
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
              status,
              is_active
            )
          ),
          loader_contributions (
            quantity_loaded,
            product (
              unit_weight
            )
          ),
          loading_task_submissions (
            id,
            submit_time
          )
        `)

      // Add date filter if provided
      if (dateFilter) {
        query = query.eq("loading_date", dateFilter)
        // Exclude tasks that have submissions (completed) - we'll fetch them separately if they were completed on dateFilter
        query = query.is("loading_task_submissions", null)
      } else {
        // If no date filter, only get active tasks
        query = query.eq("is_active", true)
      }

      const { data, error } = await query.returns<RawLoadingTaskRow[]>()

      if (error) {
        console.error("❌ Error fetching initial data:", error)
        return
      }

      let allRows: RawLoadingTaskRow[] = data ?? []

      // If we have a date filter, also fetch completed tasks from other dates that were completed on the target date
      if (dateFilter) {
        const startOfDay = new Date(`${dateFilter}T00:00:00+05:30`).toISOString()
        const endOfDay = new Date(`${dateFilter}T23:59:59.999+05:30`).toISOString()
        
        // First, get all loading_task_submissions that were submitted on the target date
        const { data: submissionsOnDate, error: submissionsError } = await supabase
          .from("loading_task_submissions")
          .select("loading_task_id")
          .gte("submit_time", startOfDay)
          .lte("submit_time", endOfDay)

        if (submissionsError) {
          console.error("❌ Error fetching submissions on date:", submissionsError)
        } else if (submissionsOnDate && submissionsOnDate.length > 0) {
          const completedTaskIds = submissionsOnDate.map(sub => sub.loading_task_id).filter(id => id !== null)
          
          if (completedTaskIds.length > 0) {
            const completedTasksQuery = supabase
              .from("loading_tasks")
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
                    status,
                    is_active
                  )
                ),
                loader_contributions (
                  quantity_loaded,
                  product (
                    unit_weight
                  )
                ),
                loading_task_submissions (
                  id,
                  submit_time
                )
              `)
              .in("id", completedTaskIds)
              .not("loading_date", "eq", dateFilter) // Exclude tasks we already fetched

            const { data: completedTasks, error: completedError } = await completedTasksQuery.returns<RawLoadingTaskRow[]>()

            if (!completedError && completedTasks) {
              // Merge completed tasks from other dates
              allRows = [...allRows, ...completedTasks]
              console.log("✅ Fetched completed tasks from other dates:", completedTasks.length)
            }
          }
        }
      }

      const loadingTasks: LoadingTaskRecord[] = allRows.map((row: RawLoadingTaskRow) => normalizeLoadingTask(row))

      console.log("📊 Raw loading tasks fetched:", loadingTasks.length, "tasks")
      console.log("📋 Loading tasks data:", loadingTasks)
      this.processLoadingTasksData(loadingTasks)
    } catch (error) {
      console.error("Error in fetchInitialData:", error)
    }
  }

  private processLoadingTasksData(loadingTasks: LoadingTaskRecord[]) {
    console.log("🏗️ Processing loading tasks data:", loadingTasks.length, "tasks")

    const bayMap = new Map<string, BayTaskData>()

    // Initialize all 10 bays - handle both "Bay 1" and "bay-1" formats
    for (let i = 1; i <= 10; i++) {
      const bayNumber = `Bay ${i}`
      const altBayNumber = `bay-${i}`

      const bayData: BayTaskData = {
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
        avg_loading_time: 0,
      }

      // Set the data for both bay number formats
      bayMap.set(bayNumber, bayData) // "Bay 1"
      bayMap.set(altBayNumber, bayData) // "bay-1"
    }

    // Process active loading tasks
    loadingTasks.forEach((task, index) => {
      console.log(`🔍 Processing task ${index + 1}:`, {
        id: task.id,
        bay_number: task.bay_number,
        do_number: task.do_master?.do_number ?? null,
        vehicle_no: task.do_master?.vehicle_no ?? null,
        supervisor: task.users?.name ?? null,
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
      const totalQuantityLoaded =
        task.loader_contributions?.reduce((sum: number, contrib: LoadingTaskRecord["loader_contributions"][number]) => {
          const unitWeight = contrib.product?.unit_weight ?? 1
          return sum + contrib.quantity_loaded * unitWeight
        }, 0) ?? 0

      // Estimate total tonnage from DO (placeholder - adjust as needed)
      const estimatedTotalTonnage = 30

      const progress = estimatedTotalTonnage > 0 ? (totalQuantityLoaded / estimatedTotalTonnage) * 100 : 0

      // Get assigned loaders
      const assignedLoaders: BayLoaderInfo[] =
        task.loading_task_assignments?.map(
          (assignment: LoadingTaskRecord["loading_task_assignments"][number]): BayLoaderInfo => ({
            id: assignment.loaders?.id ?? assignment.loader_id,
            name: assignment.loaders?.name ?? "Unknown",
            status: (assignment.loaders?.status ?? "available") as LoaderStatus,
            current_task_id: task.id,
            is_active: assignment.status === "active",
          }),
        ) ?? []

      const currentTaskInfo: BayLoadingTaskInfo = {
        id: task.id,
        loading_date: task.loading_date,
        planned_start_time: task.planned_start_time?.split("T")[1] ?? "00:00:00",
        planned_end_time: task.planned_end_time?.split("T")[1] ?? "00:00:00",
        is_active: task.is_active,
        supervisor_id: task.supervisor_id,
        supervisor_name: task.users?.name ?? "Unknown",
        do_id: task.do_master?.id ?? null,
        do_number: task.do_master?.do_number ?? null,
        vehicle_no: task.do_master?.vehicle_no ?? "Unknown",
        client_name: task.do_master?.client?.name ?? "Unknown",
        total_tonnage: estimatedTotalTonnage,
        completed_tonnage: totalQuantityLoaded,
        progress: Math.min(progress, 100),
        status: progress >= 100 ? "completed" : progress > 0 ? "in_progress" : "in_progress",
        assigned_loaders: assignedLoaders,
        active_loaders_count: assignedLoaders.filter((l: BayLoaderInfo) => l.status === "busy").length,
        loading_start_time: task.created_at?.split("T")[1] ?? "00:00:00",
        last_activity: new Date().toISOString(),
        eta: task.planned_end_time?.split("T")[1] ?? "00:00:00",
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
    const activeBays = Array.from(bayMap.values()).filter((bay) => bay.is_active)
    const totalActiveVehicles = activeBays.length
    const totalActiveLoaders = activeBays.reduce((sum, bay) => sum + (bay.current_task?.active_loaders_count ?? 0), 0)
    const totalTonnagePlanned = activeBays.reduce((sum, bay) => sum + bay.total_tonnage_planned, 0)
    const totalTonnageCompleted = activeBays.reduce((sum, bay) => sum + bay.total_tonnage_completed, 0)
    const overallProgress = totalTonnagePlanned > 0 ? (totalTonnageCompleted / totalTonnagePlanned) * 100 : 0
    const utilizationRate =
      activeBays.length > 0 ? activeBays.reduce((sum, bay) => sum + bay.utilization_rate, 0) / activeBays.length : 0

    this.currentData = {
      activeBays: Array.from(bayMap.values()),
      totalBays: 10,
      totalActiveVehicles,
      totalActiveLoaders,
      overallProgress,
      totalTonnagePlanned,
      totalTonnageCompleted,
      utilizationRate,
    }

    console.log("📤 Sending processed data to listeners:", {
      totalBays: this.currentData.totalBays,
      activeBaysCount: this.currentData.activeBays.filter((bay) => bay.is_active).length,
      totalActiveVehicles: this.currentData.totalActiveVehicles,
      activeBays: this.currentData.activeBays.map((bay) => ({
        bay_number: bay.bay_number,
        is_active: bay.is_active,
        has_current_task: !!bay.current_task,
        vehicle_no: bay.current_task?.vehicle_no,
      })),
    })

    this.notifyListeners()
  }

  private setupRealtimeSubscriptions() {
    // Subscribe to loading_tasks changes
    const loadingTasksSubscription: RealtimeChannel = supabase
      .channel("loading_tasks_changes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "loading_tasks" },
        (payload: RealtimePostgresChangesPayload<DBRowLoadingTasks>) => {
          console.log("Realtime change in loading_tasks:", payload)
          // Only refresh if the change affects our current date filter
          if (this.shouldRefreshOnChange(payload)) {
          this.fetchInitialData().catch((err) => console.error(err))
          }
        },
      )
      .subscribe()

    // Subscribe to loader_contributions changes
    const contributionsSubscription: RealtimeChannel = supabase
      .channel("loader_contributions_changes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "loader_contributions" },
        (payload: RealtimePostgresChangesPayload<DBRowLoaderContributions>) => {
          console.log("Realtime change in loader_contributions:", payload)
          // Always refresh for contributions as they affect progress
          this.fetchInitialData().catch((err) => console.error(err))
        },
      )
      .subscribe()

    // Subscribe to loading_task_assignments changes
    const assignmentsSubscription: RealtimeChannel = supabase
      .channel("loading_task_assignments_changes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "loading_task_assignments" },
        (payload: RealtimePostgresChangesPayload<DBRowLoadingTaskAssignments>) => {
          console.log("Realtime change in loading_task_assignments:", payload)
          // Always refresh for assignments as they affect loader status
          this.fetchInitialData().catch((err) => console.error(err))
        },
      )
      .subscribe()

    // Subscribe to loaders status changes
    const loadersSubscription: RealtimeChannel = supabase
      .channel("loaders_changes")
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "loaders" },
        (payload: RealtimePostgresChangesPayload<DBRowLoaders>) => {
          console.log("Realtime change in loaders:", payload)
          // Always refresh for loader status changes
          this.fetchInitialData().catch((err) => console.error(err))
        },
      )
      .subscribe()

    this.subscriptions = [
      loadingTasksSubscription,
      contributionsSubscription,
      assignmentsSubscription,
      loadersSubscription,
    ]
  }

  private shouldRefreshOnChange(payload: RealtimePostgresChangesPayload<DBRowLoadingTasks>): boolean {
    // If no date filter, always refresh
    if (!this.currentDate) {
      return true
    }
    
    // Check if the changed record affects our current date
    const record = payload.new || payload.old
    if (record && 'loading_date' in record) {
      return record.loading_date === this.currentDate
    }
    
    // If we can't determine the date, refresh to be safe
    return true
  }

  cleanup() {
    this.subscriptions.forEach((subscription) => {
      subscription.unsubscribe()
    })
    this.subscriptions = []
    this.listeners = []
  }
}

export const warehouseRealtimeFetcher = WarehouseRealtimeFetcher.getInstance()
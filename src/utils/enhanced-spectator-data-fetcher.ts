import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import type { 
  SpectatorDashboardStats, 
  DetailedOperation, 
  SpectatorLoadingTask,
  SpectatorClient,
  SpectatorTransporter,
  SpectatorProduct,
  SpectatorShift,
  SpectatorLoader,
  SpectatorDOMasterProduct,
  SpectatorLoadingTaskAssignment,
  SpectatorLoadingTaskSubmission,
  SpectatorLoadingTaskSubmissionProduct,
  SpectatorLoaderContribution,
  SpectatorLoaderActivityLog,
  SpectatorNotification,
  ShiftPerformance,
  TopPerformer,
  LoaderAssignment,
  ProductDetail,
  ActivityDetail,
  SnapshotDetail
} from "@/types/spectator-types"

const supabase = createClientComponentClient()

export async function fetchEnhancedSpectatorDashboardData(selectedDate: string): Promise<{
  stats: SpectatorDashboardStats
  operations: DetailedOperation[]
}> {
  console.log("🔍 [Enhanced Spectator] Fetching comprehensive dashboard data for:", selectedDate)

  try {
    // Fetch all data in parallel for better performance
    const [
      loadingTasksData,
      loadersData,
      clientsData,
      transportersData,
      productsData,
      shiftsData,
      activitiesData,
      notificationsData,
      doMasterData
    ] = await Promise.all([
      fetchDetailedLoadingTasks(selectedDate),
      fetchDetailedLoaders(),
      fetchClients(),
      fetchTransporters(),
      fetchProducts(),
      fetchShifts(),
      fetchLoaderActivities(selectedDate),
      fetchNotifications(selectedDate),
      fetchDOMasterData(selectedDate)
    ])

    // Process data and calculate comprehensive stats
    const stats = calculateEnhancedStats({
      loadingTasks: loadingTasksData as unknown as SpectatorLoadingTask[],
      loaders: loadersData as SpectatorLoader[],
      clients: clientsData as SpectatorClient[],
      transporters: transportersData as SpectatorTransporter[],
      products: productsData as SpectatorProduct[],
      shifts: shiftsData as SpectatorShift[],
      activities: activitiesData as unknown as SpectatorLoaderActivityLog[],
      notifications: notificationsData as unknown as SpectatorNotification[],
      doMasters: doMasterData
    })

    // Process operations with enhanced details
    const operations = processEnhancedDetailedOperations(
      loadingTasksData as unknown as SpectatorLoadingTask[],
      doMasterData,
      activitiesData as unknown as SpectatorLoaderActivityLog[]
    )

    console.log("✅ [Enhanced Spectator] Dashboard data processed successfully")
    console.log("📊 Enhanced Stats:", stats)
    console.log("🔄 Enhanced Operations:", operations.length)

    return { stats, operations }

  } catch (error) {
    console.error("❌ [Enhanced Spectator] Error fetching dashboard data:", error)
    throw error
  }
}

async function fetchDetailedLoadingTasks(selectedDate: string): Promise<Record<string, unknown>[]> {
  // Complex filter: 
  // 1. Tasks with submissions (completed) - filter by submit_time date
  // 2. Tasks without submissions (pending/in-progress) - filter by loading_date
  // IST day boundaries (UTC+5:30) so midnight-to-midnight IST is fully captured
  const startOfDay = new Date(`${selectedDate}T00:00:00+05:30`).toISOString()
  const endOfDay = new Date(`${selectedDate}T23:59:59.999+05:30`).toISOString()
  
  const { data, error } = await supabase
    .from("loading_tasks")
    .select(`
      id,
      supervisor_id,
      loading_date,
      do_id,
      slug,
      description,
      planned_start_time,
      planned_end_time,
      is_active,
      bay_number,
      invoice_number,
      created_at,
      users!loading_tasks_supervisor_id_fkey (
        id,
        name,
        phone_number,
        role,
        emp_id,
        is_active,
        team_priority,
        created_at
      ),
      do_master!loading_tasks_do_id_fkey (
        id,
        do_number,
        do_date,
        vehicle_no,
        is_assigned,
        created_at,
        invoice_number,
        transporter_id,
        client_id,
        client (
          id,
          name
        ),
        transporter (
          id,
          name,
          phone,
          email,
          address,
          created_at
        ),
        do_master_products (
          id,
          do_master_id,
          product_id,
          quantity,
          product (
            id,
            name,
            unit_weight,
            product_code,
            unit
          )
        )
      ),
      loading_task_assignments (
        id,
        loading_task_id,
        loader_id,
        assigned_at,
        unassigned_at,
        status,
        notes,
        loaders (
          id,
          name,
          is_active,
          created_at,
          status,
          current_task_id
        )
      ),
      loading_task_submissions (
        id,
        loading_task_id,
        submit_time,
        remark,
        created_at,
        loading_task_submission_products (
          id,
          loading_task_submission_id,
          product_id,
          quantity,
          created_at,
          product (
            id,
            name,
            unit_weight,
            product_code,
            unit
          )
        )
      ),
      loading_snapshots (
        id,
        loading_task_id,
        product_id,
        quantity,
        snapshot_time,
        shift_id,
        snapshot_date,
        product (
          id,
          name,
          unit_weight,
          product_code,
          unit
        ),
        shifts (
          id,
          name,
          start_time,
          end_time
        )
      ),
      loader_contributions (
        id,
        loading_task_id,
        loader_id,
        product_id,
        quantity_loaded,
        recorded_at,
        shift_id,
        notes,
        loaders (
          id,
          name,
          is_active,
          created_at,
          status,
          current_task_id
        ),
        product (
          id,
          name,
          unit_weight,
          product_code,
          unit
        ),
        shifts (
          id,
          name,
          start_time,
          end_time
        )
      )
    `)
    .eq("loading_date", selectedDate)
    .is("loading_task_submissions", null) // Exclude completed tasks - we'll fetch them separately
    .order("created_at", { ascending: false })

  if (error) {
    console.error("❌ Error fetching detailed loading tasks:", error)
    throw error
  }

  let allTasks = data || []

  // Also fetch completed tasks from other dates that were completed on the selected date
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
      const { data: completedTasks, error: completedError } = await supabase
        .from("loading_tasks")
        .select(`
          id,
          supervisor_id,
          loading_date,
          do_id,
          slug,
          description,
          planned_start_time,
          planned_end_time,
          is_active,
          bay_number,
          invoice_number,
          created_at,
          users!loading_tasks_supervisor_id_fkey (
            id,
            name,
            phone_number,
            role,
            emp_id,
            is_active,
            team_priority,
            created_at
          ),
          do_master!loading_tasks_do_id_fkey (
            id,
            do_number,
            do_date,
            vehicle_no,
            is_assigned,
            created_at,
            invoice_number,
            transporter_id,
            client_id,
            client (
              id,
              name
            ),
            transporter (
              id,
              name,
              phone,
              email,
              address,
              created_at
            ),
            do_master_products (
              id,
              do_master_id,
              product_id,
              quantity,
              product (
                id,
                name,
                unit_weight,
                product_code,
                unit
              )
            )
          ),
          loading_task_assignments (
            id,
            loading_task_id,
            loader_id,
            assigned_at,
            unassigned_at,
            status,
            notes,
            loaders (
              id,
              name,
              is_active,
              created_at,
              status,
              current_task_id
            )
          ),
          loading_task_submissions (
            id,
            loading_task_id,
            submit_time,
            remark,
            created_at,
            loading_task_submission_products (
              id,
              loading_task_submission_id,
              product_id,
              quantity,
              created_at,
              product (
                id,
                name,
                unit_weight,
                product_code,
                unit
              )
            )
          ),
          loading_snapshots (
            id,
            loading_task_id,
            product_id,
            quantity,
            snapshot_time,
            shift_id,
            snapshot_date,
            product (
              id,
              name,
              unit_weight,
              product_code,
              unit
            ),
            shifts (
              id,
              name,
              start_time,
              end_time
            )
          ),
          loader_contributions (
            id,
            loading_task_id,
            loader_id,
            product_id,
            quantity_loaded,
            recorded_at,
            shift_id,
            notes,
            loaders (
              id,
              name,
              is_active,
              created_at,
              status,
              current_task_id
            ),
            product (
              id,
              name,
              unit_weight,
              product_code,
              unit
            ),
            shifts (
              id,
              name,
              start_time,
              end_time
            )
          )
        `)
        .in("id", completedTaskIds)
        .not("loading_date", "eq", selectedDate) // Exclude tasks we already fetched

      if (!completedError && completedTasks) {
        // Merge completed tasks from other dates
        allTasks = [...allTasks, ...completedTasks]
        console.log("✅ Fetched completed tasks from other dates:", completedTasks.length)
      }
    }
  }

  return allTasks
}

async function fetchDetailedLoaders() {
  const { data, error } = await supabase
    .from("loaders")
    .select(`
      id,
      name,
      is_active,
      created_at,
      status,
      current_task_id,
      loading_tasks!loaders_current_task_id_fkey (
        id,
        bay_number,
        do_master (
          do_number,
          vehicle_no,
          client (name)
        )
      )
    `)
    .eq("is_active", true)
    .order("name")

  if (error) {
    console.error("❌ Error fetching detailed loaders:", error)
    return []
  }

  return data || []
}

async function fetchDOMasterData(selectedDate: string) {
  const { data, error } = await supabase
    .from("do_master")
    .select(`
      id,
      do_number,
      do_date,
      vehicle_no,
      is_assigned,
      created_at,
      invoice_number,
      transporter_id,
      client_id,
      client (
        id,
        name
      ),
      transporter (
        id,
        name,
        phone,
        email,
        address
      ),
      do_master_products (
        id,
        do_master_id,
        product_id,
        quantity,
        product (
          id,
          name,
          unit_weight,
          product_code,
          unit
        )
      ),
      loading_tasks (
        id,
        supervisor_id,
        loading_date,
        bay_number,
        planned_start_time,
        planned_end_time,
        is_active,
        users!loading_tasks_supervisor_id_fkey (
          id,
          name,
          role
        )
      )
    `)
    .gte("created_at", new Date(`${selectedDate}T00:00:00+05:30`).toISOString())
    .lte("created_at", new Date(`${selectedDate}T23:59:59.999+05:30`).toISOString())
    .order("created_at", { ascending: false })

  if (error) {
    console.error("❌ Error fetching DO master data:", error)
    return []
  }

  return data || []
}

async function fetchClients() {
  const { data, error } = await supabase
    .from("client")
    .select("id, name")
    .order("name")

  if (error) {
    console.error("❌ Error fetching clients:", error)
    return []
  }

  return data || []
}

async function fetchTransporters() {
  const { data, error } = await supabase
    .from("transporter")
    .select(`
      id,
      name,
      phone,
      email,
      address,
      created_at
    `)
    .order("name")

  if (error) {
    console.error("❌ Error fetching transporters:", error)
    return []
  }

  return data || []
}

async function fetchProducts() {
  const { data, error } = await supabase
    .from("product")
    .select(`
      id,
      name,
      unit_weight,
      product_code,
      unit
    `)
    .order("name")

  if (error) {
    console.error("❌ Error fetching products:", error)
    return []
  }

  return data || []
}

async function fetchShifts() {
  const { data, error } = await supabase
    .from("shifts")
    .select(`
      id,
      name,
      start_time,
      end_time
    `)
    .order("start_time")

  if (error) {
    console.error("❌ Error fetching shifts:", error)
    return []
  }

  return data || []
}

async function fetchLoaderActivities(selectedDate: string) {
  const { data, error } = await supabase
    .from("loader_activity_logs")
    .select(`
      id,
      loader_id,
      loading_task_id,
      activity_type,
      activity_time,
      screenshot_url,
      notes,
      created_by,
      loaders (
        id,
        name,
        is_active,
        status
      ),
      loading_tasks (
        id,
        do_id,
        bay_number,
        do_master (
          do_number,
          vehicle_no,
          client (name)
        )
      ),
      created_by_user:created_by (
        id,
        name,
        role
      )
    `)
    .gte("activity_time", new Date(`${selectedDate}T00:00:00+05:30`).toISOString())
    .lte("activity_time", new Date(`${selectedDate}T23:59:59.999+05:30`).toISOString())
    .order("activity_time", { ascending: false })
    .limit(2000)

  if (error) {
    console.error("❌ Error fetching loader activities:", error)
    return []
  }

  return data || []
}

async function fetchNotifications(selectedDate: string) {
  const { data, error } = await supabase
    .from("notifications")
    .select(`
      id,
      user_id,
      do_id,
      is_read,
      created_at,
      users (
        id,
        name,
        role
      ),
      do_master (
        id,
        do_number,
        vehicle_no,
        client (name)
      )
    `)
    .gte("created_at", new Date(`${selectedDate}T00:00:00+05:30`).toISOString())
    .lte("created_at", new Date(`${selectedDate}T23:59:59.999+05:30`).toISOString())
    .order("created_at", { ascending: false })

  if (error) {
    console.error("❌ Error fetching notifications:", error)
    return []
  }

  return data || []
}

function calculateEnhancedStats(data: {
  loadingTasks: SpectatorLoadingTask[]
  loaders: SpectatorLoader[]
  clients: SpectatorClient[]
  transporters: SpectatorTransporter[]
  products: SpectatorProduct[]
  shifts: SpectatorShift[]
  activities: SpectatorLoaderActivityLog[]
  notifications: SpectatorNotification[]
  doMasters: Record<string, unknown>[]
}): SpectatorDashboardStats {
  const { loadingTasks, loaders, clients, transporters, products, shifts, activities } = data

  // Calculate operation metrics
  const totalOperations = loadingTasks.length
  const completedOperations = loadingTasks.filter(task => 
    task.loading_task_submissions && task.loading_task_submissions.length > 0
  ).length
  const activeOperations = loadingTasks.filter(task => 
    task.loading_task_assignments && 
    task.loading_task_assignments.some((assignment: SpectatorLoadingTaskAssignment) => assignment.status === 'active') &&
    (!task.loading_task_submissions || task.loading_task_submissions.length === 0)
  ).length
  const pendingOperations = totalOperations - activeOperations - completedOperations

  // Enhanced tonnage calculations
  let totalExpectedTonnage = 0
  let totalCompletedTonnage = 0
  let totalContributedTonnage = 0

  loadingTasks.forEach(task => {
    if (task.do_master?.do_master_products) {
      const expectedTonnage = task.do_master.do_master_products.reduce((sum: number, product: SpectatorDOMasterProduct) => {
        return sum + (product.quantity * (product.product?.unit_weight || 0))
      }, 0)
      totalExpectedTonnage += expectedTonnage

      // Calculate completed tonnage from submissions
      if (task.loading_task_submissions) {
        const completedTonnage = task.loading_task_submissions.reduce((sum: number, submission: SpectatorLoadingTaskSubmission) => {
          return sum + (submission.loading_task_submission_products?.reduce((subSum: number, product: SpectatorLoadingTaskSubmissionProduct) => {
            return subSum + (product.quantity * (product.product?.unit_weight || 0))
          }, 0) || 0)
        }, 0)
        totalCompletedTonnage += completedTonnage
      }

      // Calculate contributed tonnage from loader contributions
      if (task.loader_contributions) {
        const contributedTonnage = task.loader_contributions.reduce((sum: number, contribution: SpectatorLoaderContribution) => {
          return sum + (contribution.quantity_loaded * (contribution.product?.unit_weight || 0))
        }, 0)
        totalContributedTonnage += contributedTonnage
      }
    }
  })

  const efficiency = totalExpectedTonnage > 0 ? Math.round((totalCompletedTonnage / totalExpectedTonnage) * 100) : 0

  // Enhanced resource metrics
  const totalSupervisors = new Set(loadingTasks.map(task => task.supervisor_id).filter(Boolean)).size
  const activeSupervisors = new Set(
    loadingTasks
      .filter(task => task.loading_task_assignments?.some((assignment: SpectatorLoadingTaskAssignment) => assignment.status === 'active'))
      .map(task => task.supervisor_id)
      .filter(Boolean)
  ).size

  const totalBays = new Set(loadingTasks.map(task => task.bay_number).filter(Boolean)).size
  const activeBays = new Set(
    loadingTasks
      .filter(task => task.loading_task_assignments?.some((assignment: SpectatorLoadingTaskAssignment) => assignment.status === 'active'))
      .map(task => task.bay_number)
      .filter(Boolean)
  ).size

  // Enhanced loader metrics
  const totalLoaders = loaders.length
  const activeLoaders = loaders.filter((loader: SpectatorLoader) => loader.status === 'busy').length
  const busyLoaders = loaders.filter((loader: SpectatorLoader) => loader.status === 'busy').length
  const availableLoaders = loaders.filter((loader: SpectatorLoader) => loader.status === 'available').length
  const onBreakLoaders = loaders.filter((loader: SpectatorLoader) => loader.status === 'on_break').length
  const offlineLoaders = loaders.filter((loader: SpectatorLoader) => loader.status === 'offline').length

  // Enhanced client & transporter metrics
  const activeClientIds = new Set(
    loadingTasks.map(task => task.do_master?.client_id).filter(Boolean)
  )
  const activeTransporterIds = new Set(
    loadingTasks.map(task => task.do_master?.transporter_id).filter(Boolean)
  )

  // Enhanced activity metrics
  const totalActivities = activities.length
  const screenshotsTaken = activities.filter((activity: SpectatorLoaderActivityLog) => activity.activity_type === 'screenshot_taken').length
  const breaksToday = activities.filter((activity: SpectatorLoaderActivityLog) => 
    activity.activity_type === 'break_start' || activity.activity_type === 'break_end'
  ).length
  const taskCompletions = activities.filter((activity: SpectatorLoaderActivityLog) => activity.activity_type === 'task_completed').length

  // Enhanced time metrics
  const completedTasksWithTiming = loadingTasks.filter(task => 
    task.planned_start_time && task.loading_task_submissions?.[0]?.submit_time
  )
  
  const taskDurations = completedTasksWithTiming.map(task => {
    const startTime = new Date(task.planned_start_time!).getTime()
    const endTime = new Date(task.loading_task_submissions![0].submit_time).getTime()
    return (endTime - startTime) / (1000 * 60 * 60) // Convert to hours
  })

  const avgTaskDuration = taskDurations.length > 0 
    ? taskDurations.reduce((sum, duration) => sum + duration, 0) / taskDurations.length 
    : 0

  // Enhanced shift performance
  const shiftPerformance: ShiftPerformance[] = shifts.map((shift: SpectatorShift) => {
    const shiftContributions = loadingTasks.flatMap(task => 
      task.loader_contributions?.filter((contribution: SpectatorLoaderContribution) => contribution.shift_id === shift.id) || []
    )
    
    const shiftTonnage = shiftContributions.reduce((sum: number, contribution: SpectatorLoaderContribution) => {
      return sum + (contribution.quantity_loaded * (contribution.product?.unit_weight || 0))
    }, 0)

    const shiftLoaders = new Set(shiftContributions.map((contribution: SpectatorLoaderContribution) => contribution.loader_id)).size

    return {
      shiftId: shift.id,
      shiftName: shift.name || `Shift ${shift.id}`,
      startTime: shift.start_time || '00:00',
      endTime: shift.end_time || '23:59',
      totalTonnage: shiftTonnage,
      completedTonnage: shiftTonnage,
      efficiency: 100, // Simplified for now
      activeLoaders: shiftLoaders,
      completedTasks: shiftContributions.length
    }
  })

  // Enhanced top performers
  const loaderPerformance = new Map<number, { name: string, tonnage: number }>()
  loadingTasks.forEach(task => {
    task.loader_contributions?.forEach((contribution: SpectatorLoaderContribution) => {
      const loaderId = contribution.loader_id
      const loaderName = contribution.loader?.name || 'Unknown'
      const tonnage = contribution.quantity_loaded * (contribution.product?.unit_weight || 0)
      
      if (loaderPerformance.has(loaderId)) {
        loaderPerformance.get(loaderId)!.tonnage += tonnage
      } else {
        loaderPerformance.set(loaderId, { name: loaderName, tonnage })
      }
    })
  })

  const topLoaders: TopPerformer[] = Array.from(loaderPerformance.entries())
    .sort((a, b) => b[1].tonnage - a[1].tonnage)
    .slice(0, 5)
    .map(([id, data], index) => ({
      id,
      name: data.name,
      metric: Math.round(data.tonnage * 100) / 100,
      unit: 'T',
      rank: index + 1
    }))

  const supervisorPerformance = new Map<number, { name: string, tasks: number }>()
  loadingTasks.forEach(task => {
    if (task.supervisor_id && task.supervisor) {
      const supervisorId = task.supervisor_id
      const supervisorName = task.supervisor?.name || 'Unknown'
      
      if (supervisorPerformance.has(supervisorId)) {
        supervisorPerformance.get(supervisorId)!.tasks += 1
      } else {
        supervisorPerformance.set(supervisorId, { name: supervisorName, tasks: 1 })
      }
    }
  })

  const topSupervisors: TopPerformer[] = Array.from(supervisorPerformance.entries())
    .sort((a, b) => b[1].tasks - a[1].tasks)
    .slice(0, 5)
    .map(([id, data], index) => ({
      id,
      name: data.name,
      metric: data.tasks,
      unit: 'tasks',
      rank: index + 1
    }))

  const clientPerformance = new Map<number, { name: string, tonnage: number }>()
  loadingTasks.forEach(task => {
    if (task.do_master?.client_id && task.do_master.client) {
      const clientId = task.do_master.client_id
      const clientName = task.do_master.client.name
      
      const taskTonnage = task.do_master.do_master_products?.reduce((sum: number, product: SpectatorDOMasterProduct) => {
        return sum + (product.quantity * (product.product?.unit_weight || 0))
      }, 0) || 0
      
      if (clientPerformance.has(clientId)) {
        clientPerformance.get(clientId)!.tonnage += taskTonnage
      } else {
        clientPerformance.set(clientId, { name: clientName, tonnage: taskTonnage })
      }
    }
  })

  const topClients: TopPerformer[] = Array.from(clientPerformance.entries())
    .sort((a, b) => b[1].tonnage - a[1].tonnage)
    .slice(0, 5)
    .map(([id, data], index) => ({
      id,
      name: data.name,
      metric: Math.round(data.tonnage * 100) / 100,
      unit: 'T',
      rank: index + 1
    }))

  return {
    totalOperations,
    activeOperations,
    completedOperations,
    pendingOperations,
    totalExpectedTonnage: Math.round(totalExpectedTonnage * 100) / 100,
    totalCompletedTonnage: Math.round(totalCompletedTonnage * 100) / 100,
    totalContributedTonnage: Math.round(totalContributedTonnage * 100) / 100,
    efficiency,
    totalSupervisors,
    activeSupervisors,
    totalBays,
    activeBays,
    totalLoaders,
    activeLoaders,
    busyLoaders,
    availableLoaders,
    onBreakLoaders,
    offlineLoaders,
    totalClients: clients.length,
    activeClients: activeClientIds.size,
    totalTransporters: transporters.length,
    activeTransporters: activeTransporterIds.size,
    totalProducts: products.length,
    productsInProgress: new Set(loadingTasks.flatMap(task => 
      task.do_master?.do_master_products?.map((product: SpectatorDOMasterProduct) => product.product_id) || []
    )).size,
    avgTaskDuration: Math.round(avgTaskDuration * 100) / 100,
    avgLoadingTime: Math.round(avgTaskDuration * 100) / 100,
    onTimeDeliveries: completedOperations, // Simplified
    delayedDeliveries: 0, // Simplified
    totalActivities,
    screenshotsTaken,
    breaksToday: Math.floor(breaksToday / 2), // Divide by 2 since break_start and break_end are separate
    taskCompletions,
    shiftPerformance,
    topLoaders,
    topSupervisors,
    topClients
  }
}

function processEnhancedDetailedOperations(
  loadingTasks: SpectatorLoadingTask[], 
  doMasters: Record<string, unknown>[], 
  activities: SpectatorLoaderActivityLog[]
): DetailedOperation[] {
  return loadingTasks.map(task => {
    // Calculate basic metrics
    const expectedTonnage = task.do_master?.do_master_products?.reduce((sum: number, product: SpectatorDOMasterProduct) => {
      return sum + (product.quantity * (product.product?.unit_weight || 0))
    }, 0) || 0

    const completedTonnage = task.loading_task_submissions?.reduce((sum: number, submission: SpectatorLoadingTaskSubmission) => {
      return sum + (submission.loading_task_submission_products?.reduce((subSum: number, product: SpectatorLoadingTaskSubmissionProduct) => {
        return subSum + (product.quantity * (product.product?.unit_weight || 0))
      }, 0) || 0)
    }, 0) || 0

    const contributedTonnage = task.loader_contributions?.reduce((sum: number, contribution: SpectatorLoaderContribution) => {
      return sum + (contribution.quantity_loaded * (contribution.product?.unit_weight || 0))
    }, 0) || 0

    const progress = expectedTonnage > 0 ? Math.round((completedTonnage / expectedTonnage) * 100) : 0

    // Enhanced status determination
    let status: 'not-picked' | 'in-progress' | 'completed' | 'delayed' = 'not-picked'
    if (task.loading_task_submissions && task.loading_task_submissions.length > 0) {
      status = 'completed'
    } else if (task.loading_task_assignments?.some(assignment => assignment.status === 'active')) {
      status = 'in-progress'
      
      // Check if delayed
      if (task.planned_end_time) {
        const now = new Date()
        const plannedEnd = new Date(task.planned_end_time)
        if (now > plannedEnd) {
          status = 'delayed'
        }
      }
    }

    // Enhanced priority calculation
    const priority: 'high' | 'medium' | 'low' = 
      expectedTonnage > 1000 ? 'high' : expectedTonnage > 500 ? 'medium' : 'low'

    // Enhanced loader assignments
    const assignedLoaders: LoaderAssignment[] = task.loading_task_assignments?.map(assignment => {
      const loaderContributions = task.loader_contributions?.filter(
        contribution => contribution.loader_id === assignment.loader_id
      ) || []
      
      const loaderTonnage = loaderContributions.reduce((sum: number, contribution: SpectatorLoaderContribution) => {
        return sum + (contribution.quantity_loaded * (contribution.product?.unit_weight || 0))
      }, 0)

      return {
        loaderId: assignment.loader_id,
        loaderName: assignment.loader?.name || 'Unknown',
        status: assignment.status,
        assignedAt: assignment.assigned_at,
        unassignedAt: assignment.unassigned_at,
        contributedTonnage: Math.round(loaderTonnage * 100) / 100,
        efficiency: expectedTonnage > 0 ? Math.round((loaderTonnage / expectedTonnage) * 100) : 0
      }
    }) || []

    // Enhanced products with detailed tracking
    const products: ProductDetail[] = task.do_master?.do_master_products?.map(product => {
      const productCompletedQuantity = task.loading_task_submissions?.reduce((sum: number, submission: SpectatorLoadingTaskSubmission) => {
        const productSubmissions = submission.loading_task_submission_products?.filter(
          (subProduct: SpectatorLoadingTaskSubmissionProduct) => subProduct.product_id === product.product_id
        ) || []
        return sum + productSubmissions.reduce((subSum: number, subProduct: SpectatorLoadingTaskSubmissionProduct) => subSum + subProduct.quantity, 0)
      }, 0) || 0

      const productContributedQuantity = task.loader_contributions?.filter(
        contribution => contribution.product_id === product.product_id
      ).reduce((sum: number, contribution: SpectatorLoaderContribution) => sum + contribution.quantity_loaded, 0) || 0

      return {
        productId: product.product_id,
        productName: product.product?.name || 'Unknown',
        productCode: product.product?.product_code || '',
        expectedQuantity: product.quantity,
        completedQuantity: productCompletedQuantity,
        contributedQuantity: productContributedQuantity,
        unitWeight: product.product?.unit_weight || 0,
        unit: product.product?.unit || '',
        progress: product.quantity > 0 ? Math.round((productCompletedQuantity / product.quantity) * 100) : 0
      }
    }) || []

    // Enhanced activities with better filtering
    const taskActivities = activities.filter(activity => 
      activity.loading_task_id === task.id
    ).slice(0, 10)

    const recentActivities: ActivityDetail[] = taskActivities.map(activity => ({
      id: activity.id,
      loaderId: activity.loader_id,
      loaderName: activity.loader?.name || 'Unknown',
      activityType: activity.activity_type,
      activityTime: activity.activity_time,
      notes: activity.notes,
      screenshotUrl: activity.screenshot_url
    }))

    // Enhanced snapshots
    const loadingSnapshots: SnapshotDetail[] = task.loading_snapshots?.map(snapshot => ({
      id: snapshot.id,
      productName: snapshot.product?.name || 'Unknown',
      quantity: snapshot.quantity,
      snapshotTime: snapshot.snapshot_time,
      shiftName: snapshot.shift?.name || null
    })) || []

    // Enhanced ETC calculation
    let eta: string | null = null
    if (status === 'in-progress' && task.planned_end_time) {
      eta = new Date(task.planned_end_time).toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      })
    }

    // Enhanced duration and delay calculation
    let duration: number | null = null
    let delayMinutes: number | null = null
    let onTimeStatus: 'on-time' | 'delayed' | 'early' = 'on-time'

    if (status === 'completed' && task.planned_start_time && task.loading_task_submissions?.[0]) {
      const startTime = new Date(task.planned_start_time).getTime()
      const endTime = new Date(task.loading_task_submissions[0].submit_time).getTime()
      duration = Math.round((endTime - startTime) / (1000 * 60)) // Duration in minutes

      if (task.planned_end_time) {
        const plannedEndTime = new Date(task.planned_end_time).getTime()
        delayMinutes = Math.round((endTime - plannedEndTime) / (1000 * 60))
        
        if (delayMinutes > 0) {
          onTimeStatus = 'delayed'
        } else if (delayMinutes < -30) { // Early by more than 30 minutes
          onTimeStatus = 'early'
        }
      }
    }

    return {
      id: task.id,
      doNumber: task.do_master?.do_number || 'N/A',
      vehicle: task.do_master?.vehicle_no || 'N/A',
      client: task.do_master?.client?.name || 'N/A',
      transporter: task.do_master?.transporter?.name || null,
      supervisor: task.supervisor?.name || 'N/A',
      bay: task.bay_number,
      status,
      priority,
      plannedStartTime: task.planned_start_time,
      plannedEndTime: task.planned_end_time,
      actualStartTime: task.loading_task_assignments?.[0]?.assigned_at || null,
      actualEndTime: task.loading_task_submissions?.[0]?.submit_time || null,
      eta,
      duration,
      expectedTonnage: Math.round(expectedTonnage * 100) / 100,
      completedTonnage: Math.round(completedTonnage * 100) / 100,
      contributedTonnage: Math.round(contributedTonnage * 100) / 100,
      progress,
      assignedLoaders,
      activeLoaders: assignedLoaders.filter(loader => loader.status === 'active').length,
      products,
      recentActivities,
      screenshots: taskActivities
        .filter(activity => activity.screenshot_url)
        .map(activity => activity.screenshot_url!)
        .slice(0, 5),
      loadingSnapshots,
      efficiency: progress,
      onTimeStatus,
      delayMinutes
    }
  })
}
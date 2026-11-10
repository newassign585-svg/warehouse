import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import type {
  LoaderCardData,
  LoaderDetailedInfo,
  LoaderContributionData,
  LoaderDataTemp,
  LoaderPerformanceData,
  LoaderCurrentTask,
  LoaderDailyStats,
  LoaderTaskHistory,
  Shift,
  LoaderStatus,
  LoaderEfficiencyRating,
  TaskStatus,
} from "../types/loader-types"
import { PERFORMANCE_THRESHOLDS } from "../types/loader-types"
import { normalizeSupabaseRelation, normalizeSupabaseArray } from "../types/database-schema"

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

// Complete Supabase response interfaces for type safety
interface LoaderResponse {
  id: number
  name: string
  status: string
  current_task_id: number | null
  is_active: boolean
}

interface SupabaseTaskAssignmentResponse {
  loader_id: number
  loading_task_id: number
  assigned_at: string
  status: string
  loading_tasks: {
    id: number
    bay_number: string | null
    loading_date: string | null
    do_master: {
      do_number: string
      vehicle_no: string | null
      client: {
        name: string
      }[]
    }[]
    users: {
      name: string | null
    }[]
  }[]
}

interface SupabaseContributionResponse {
  loader_id: number
  quantity_loaded: number
  recorded_at: string
  loading_task_id: number
  product: {
    name: string
    unit_weight: number
  }[]
  shift: {
    name: string
  }[]
}

interface SupabaseTaskHistoryResponse {
  loading_task_id: number
  assigned_at: string
  unassigned_at: string | null
  status: string
  loading_tasks: {
    id: number
    bay_number: string | null
    planned_start_time: string | null
    planned_end_time: string | null
    do_master: {
      do_number: string
      vehicle_no: string | null
      client: {
        name: string
      }[]
    }[]
    users: {
      name: string | null
    }[]
    loading_task_submissions: {
      submit_time: string
    }[]
  }[]
}

// New compact data fetcher for grid view
export async function fetchCompactLoaderData(selectedDate: string): Promise<CompactLoaderData[]> {
  const supabase = createClientComponentClient()

  try {
    console.log("🔍 Fetching compact loader data for date:", selectedDate)

    // Get all active loaders with their current task assignments for the selected date
    const { data: loadersData, error: loadersError } = await supabase
      .from("loaders")
      .select(`
        id,
        name,
        status,
        is_active,
        loading_task_assignments (
          id,
          loading_task_id,
          assigned_at,
          unassigned_at,
          status,
          loading_tasks (
            id,
            bay_number,
            loading_date,
            supervisor_id,
            do_id,
            planned_end_time,
            users!loading_tasks_supervisor_id_fkey (
              id,
              name
            ),
            do_master (
              id,
              do_number,
              vehicle_no,
              client (
                name
              )
            )
          )
        )
      `)
      .eq("is_active", true)
      .order("name")

    if (loadersError) {
      console.error("Error fetching loaders:", loadersError)
      return []
    }

    console.log("📋 Raw loaders data:", loadersData?.length || 0)

    const compactData: CompactLoaderData[] = []

    // Minimal type to safely inspect assignment shape without using `any`
    type AssignmentForSelectedDate = {
      status: string
      assigned_at?: string | null
      loading_tasks?: { loading_date: string | null } | { loading_date: string | null }[] | null
    }

    for (const loader of loadersData || []) {
      // Find active assignment for the selected date
      const activeAssignment = loader.loading_task_assignments?.find((assignment: AssignmentForSelectedDate) => {
        const loadingTasks = assignment.loading_tasks
        const loadingDate = Array.isArray(loadingTasks)
          ? loadingTasks[0]?.loading_date
          : loadingTasks?.loading_date

        return assignment.status === "active" && loadingDate === selectedDate
      })

      const taskInfo = normalizeSupabaseRelation(activeAssignment?.loading_tasks)
      const supervisor = normalizeSupabaseRelation(taskInfo?.users)
      const doMaster = normalizeSupabaseRelation(taskInfo?.do_master)
      const client = normalizeSupabaseRelation(doMaster?.client)

      compactData.push({
        loader_id: loader.id,
        loader_name: loader.name,
        bay_number: taskInfo?.bay_number || null,
        status: loader.status as LoaderStatus,
        supervisor_name: supervisor?.name || null,
        vehicle_no: doMaster?.vehicle_no || null,
        do_number: doMaster?.do_number || null,
        client_name: client?.name || null,
        assigned_at: activeAssignment?.assigned_at || null,
        is_active: activeAssignment ? true : false,
        planned_end_time: taskInfo?.planned_end_time || null,
        task_id: taskInfo?.id || null
      })
    }

    console.log("✅ Processed compact loader data:", compactData.length)
    return compactData

  } catch (error) {
    console.error("❌ Error in fetchCompactLoaderData:", error)
    return []
  }
}

export async function fetchLoaderDashboardData(selectedDate: string): Promise<LoaderCardData[]> {
  const supabase = createClientComponentClient()

  try {
    console.log("🔍 Fetching loader data for date:", selectedDate)

    // Fetch loaders with their current task assignments for the selected date
    const { data: loadersWithTasks } = await supabase
      .from("loaders")
      .select(`
        id,
        name,
        status,
        current_task_id,
        is_active,
        loading_task_assignments!inner (
          id,
          loading_task_id,
          assigned_at,
          unassigned_at,
          status,
          loading_tasks!inner (
            id,
            bay_number,
            loading_date,
            supervisor_id,
            do_id,
            users!loading_tasks_supervisor_id_fkey (
              id,
              name
            ),
            do_master (
              id,
              do_number,
              vehicle_no,
              client (
                name
              )
            )
          )
        )
      `)
      .eq("is_active", true)
      .eq("loading_task_assignments.status", "active")
      .eq("loading_task_assignments.loading_tasks.loading_date", selectedDate)
      .order("name")

    console.log("📋 Found loaders with tasks:", loadersWithTasks?.length || 0)

    // Also fetch loaders without current tasks for the date
    const { data: allLoaders, error: allLoadersError } = await supabase
      .from("loaders")
      .select("id, name, status, current_task_id, is_active")
      .eq("is_active", true)
      .order("name")

    if (allLoadersError) {
      console.error("Error fetching all loaders:", allLoadersError)
      return []
    }

    // Fetch contributions for selected date and recent period
    const dateStart = `${selectedDate}T00:00:00`
    const dateEnd = `${selectedDate}T23:59:59`
    const recentDate = new Date(new Date(selectedDate).getTime() - 7 * 24 * 60 * 60 * 1000)
      .toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })

    // Get contributions for the selected date first
    const { data: todayContributions, error: todayContributionsError } = await supabase
      .from("loader_contributions")
      .select(`
        loader_id,
        quantity_loaded,
        recorded_at,
        loading_task_id,
        product:product_id (name, unit_weight),
        shift:shift_id (name)
      `)
      .gte("recorded_at", dateStart)
      .lte("recorded_at", dateEnd)
      .order("recorded_at", { ascending: false })

    if (todayContributionsError) {
      console.error("Error fetching today's contributions:", todayContributionsError)
      return []
    }

    // Get recent contributions for performance calculation (last 7 days)
    const { data: recentContributions, error: recentContributionsError } = await supabase
      .from("loader_contributions")
      .select(`
        loader_id,
        quantity_loaded,
        recorded_at,
        loading_task_id,
        product:product_id (name, unit_weight),
        shift:shift_id (name)
      `)
      .gte("recorded_at", `${recentDate}T00:00:00`)
      .lte("recorded_at", dateEnd)
      .order("recorded_at", { ascending: false })

    if (recentContributionsError) {
      console.error("Error fetching recent contributions:", recentContributionsError)
    }

    console.log(`📊 Found contributions for ${selectedDate}:`, todayContributions?.length || 0)
    console.log("📊 Found recent contributions (7 days):", recentContributions?.length || 0)

    // Fetch active task assignments for the selected date
    const { data: activeAssignments, error: assignmentsError } = await supabase
      .from("loading_task_assignments")
      .select(`
        loader_id,
        loading_task_id,
        assigned_at,
        status,
        loading_tasks (
          id,
          bay_number,
          loading_date,
          do_master!loading_tasks_do_id_fkey (
            do_number,
            vehicle_no,
            client (name)
          ),
          users!loading_tasks_supervisor_id_fkey (name)
        )
      `)
      .eq("status", "active")

    if (assignmentsError) {
      console.error("Error fetching task assignments:", assignmentsError)
    }

    console.log(`📋 Found active assignments (filtered for ${selectedDate}):`, activeAssignments?.length || 0)

    // Process loader data
    const loaderCards: LoaderCardData[] = (allLoaders || []).map((loader: LoaderResponse) => {
      const loaderId = loader.id
      const loaderName = loader.name || `Loader ${loader.id}`

      // Get current task info for this loader (filter by selected date)
      const loaderAssignment = (activeAssignments as SupabaseTaskAssignmentResponse[] || [])
        .find((assignment: SupabaseTaskAssignmentResponse) => {
          if (assignment.loader_id !== loaderId) return false
          
          // Check if the loading task is for the selected date
          const task = normalizeSupabaseRelation(assignment.loading_tasks)
          if (task?.loading_date) {
            return task.loading_date === selectedDate
          }
          
          // If no loading_date, check if assignment was made on or before selected date
          return assignment.assigned_at <= dateEnd
        })

      let currentTask: LoaderCurrentTask | null = null
      if (loaderAssignment?.loading_tasks) {
        const task = normalizeSupabaseRelation(loaderAssignment.loading_tasks)
        const doMaster = normalizeSupabaseRelation(task?.do_master)
        const supervisor = normalizeSupabaseRelation(task?.users)
        const client = normalizeSupabaseRelation(doMaster?.client)

        if (task) {
          currentTask = {
            task_id: task.id,
            bay_number: task.bay_number,
            vehicle_no: doMaster?.vehicle_no || null,
            do_number: doMaster?.do_number || null,
            supervisor_name: supervisor?.name || null,
            client_name: client?.name || null,
            assigned_at: loaderAssignment.assigned_at,
            estimated_completion: null, // Could be calculated if needed
          }
        }
      }

      // Filter contributions for this loader
      const loaderTodayContribs = (todayContributions as SupabaseContributionResponse[] || []).filter(
        (contrib: SupabaseContributionResponse) => contrib.loader_id === loaderId
      )

      const loaderRecentContribs = (recentContributions as SupabaseContributionResponse[] || []).filter(
        (contrib: SupabaseContributionResponse) => contrib.loader_id === loaderId
      )

      // Calculate today's performance (selected date only)
      const todayWeight = loaderTodayContribs.reduce((sum: number, contrib: SupabaseContributionResponse) => {
        const product = normalizeSupabaseRelation(contrib.product)
        return sum + contrib.quantity_loaded * (product?.unit_weight || 0)
      }, 0)

      const todayTasks = new Set(
        loaderTodayContribs.map((contrib: SupabaseContributionResponse) => contrib.loading_task_id)
      ).size

      // Calculate recent performance (last 7 days for context)
      const recentWeight = loaderRecentContribs.reduce((sum: number, contrib: SupabaseContributionResponse) => {
        const product = normalizeSupabaseRelation(contrib.product)
        return sum + contrib.quantity_loaded * (product?.unit_weight || 0)
      }, 0)

      const recentTasksSet = new Set(
        loaderRecentContribs.map((contrib: SupabaseContributionResponse) => contrib.loading_task_id)
      )
      const recentDaysSet = new Set(
        loaderRecentContribs.map((contrib: SupabaseContributionResponse) => contrib.recorded_at.split("T")[0])
      )

      const daysActive = recentDaysSet.size
      const avgDailyWeight = daysActive > 0 ? recentWeight / daysActive : 0
      const avgDailyTasks = daysActive > 0 ? recentTasksSet.size / daysActive : 0

      // Calculate performance score
      const performanceScore = calculatePerformanceScore(recentWeight, recentTasksSet.size, daysActive)

      // Get last activity from today's contributions first, fallback to recent
      const lastActivity = loaderTodayContribs.length > 0 
        ? loaderTodayContribs[0].recorded_at 
        : (loaderRecentContribs.length > 0 ? loaderRecentContribs[0].recorded_at : null)

      return {
        loader_id: loaderId,
        loader_name: loaderName,
        current_status: (loader.status as LoaderStatus) || "offline",
        current_task_info: currentTask,
        today_performance: {
          weight_loaded: Math.round(todayWeight * 100) / 100,
          tasks_completed: todayTasks,
          hours_worked: 0, // Would need time tracking for this
          contributions: loaderTodayContribs.length,
        },
        recent_performance: {
          avg_daily_weight: Math.round(avgDailyWeight * 100) / 100,
          avg_daily_tasks: Math.round(avgDailyTasks * 100) / 100,
          days_active: daysActive,
          performance_score: performanceScore,
        },
        last_activity: lastActivity,
      }
    })

    console.log("✅ Processed loader cards:", loaderCards.length)
    return loaderCards.sort((a, b) => b.recent_performance.performance_score - a.recent_performance.performance_score)

  } catch (error) {
    console.error("❌ Error in fetchLoaderDashboardData:", error)
    return []
  }
}

export async function fetchLoaderDetails(loaderId: string, selectedDate: string): Promise<LoaderDetailedInfo | null> {
  const supabase = createClientComponentClient()

  try {
    console.log("🔍 Fetching detailed loader data for:", loaderId, "Date:", selectedDate)

    // Use the same logic as the performance dashboard for detailed data
    const dateFrom = new Date(new Date(selectedDate).getTime() - 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split("T")[0]
    const dateTo = selectedDate

    const { data: contributions, error } = await supabase
      .from("loader_contributions")
      .select(`
        loader_id,
        quantity_loaded,
        recorded_at,
        loading_task_id,
        product:product_id (name, unit_weight),
        shift:shift_id (name),
        loader:loader_id (name)
      `)
      .eq("loader_id", loaderId)
      .gte("recorded_at", `${dateFrom}T00:00:00`)
      .lte("recorded_at", `${dateTo}T23:59:59`)
      .order("recorded_at", { ascending: false })

    if (error) {
      console.error("Error fetching loader details:", error)
      return null
    }

    if (!contributions || contributions.length === 0) {
      return null
    }

    // Process using the same logic as the performance dashboard
    const loaderData = processLoaderPerformanceData(contributions as LoaderContributionData[])

    if (loaderData.length === 0) {
      return null
    }

    const loader = loaderData[0]

    // Get current task info
    const { data: currentAssignment } = await supabase
      .from("loading_task_assignments")
      .select(`
        loading_task_id,
        assigned_at,
        status,
        loading_tasks (
          id,
          bay_number,
          do_master!loading_tasks_do_id_fkey (
            do_number,
            vehicle_no,
            client (name)
          ),
          users!loading_tasks_supervisor_id_fkey (name)
        )
      `)
      .eq("loader_id", loaderId)
      .eq("status", "active")
      .maybeSingle()

    let currentTask: LoaderCurrentTask | null = null
    if (currentAssignment?.loading_tasks) {
      const task = normalizeSupabaseRelation(currentAssignment.loading_tasks)
      const doMaster = normalizeSupabaseRelation(task?.do_master)
      const supervisor = normalizeSupabaseRelation(task?.users)
      const client = normalizeSupabaseRelation(doMaster?.client)

      if (task) {
        currentTask = {
          task_id: task.id,
          bay_number: task.bay_number,
          vehicle_no: doMaster?.vehicle_no || null,
          do_number: doMaster?.do_number || null,
          supervisor_name: supervisor?.name || null,
          client_name: client?.name || null,
          assigned_at: currentAssignment.assigned_at,
          estimated_completion: null,
        }
      }
    }

    // Generate daily breakdown
    const dailyBreakdown = generateDailyBreakdown(loader.contributions)

    // Generate task history
    const taskHistory = await fetchLoaderTaskHistory(loaderId, dateFrom, dateTo)

    return {
      loader_id: loader.loader_id,
      loader_name: loader.loader_name,
      current_status: "available", // Would need to fetch from loaders table
      current_task: currentTask,
      stats: {
        total_contributions: loader.total_contributions,
        total_weight: loader.total_weight,
        total_tasks: loader.total_tasks,
        days_worked: loader.days_worked,
        avg_contribution: loader.avg_contribution,
        performance_score: loader.performance_score,
        efficiency_rating: getEfficiencyRating(loader.performance_score),
      },
      daily_breakdown: dailyBreakdown,
      recent_contributions: loader.contributions,
      task_history: taskHistory,
    }

  } catch (error) {
    console.error("❌ Error in fetchLoaderDetails:", error)
    return null
  }
}

// Helper function using the same logic as the performance dashboard
function processLoaderPerformanceData(contributions: LoaderContributionData[]): LoaderPerformanceData[] {
  const loaderMap = new Map<number, LoaderDataTemp>()

  contributions.forEach((contrib) => {
    const loaderId = contrib.loader_id
    const loaderName = Array.isArray(contrib.loader) ? contrib.loader[0]?.name : contrib.loader?.name
    const product = Array.isArray(contrib.product) ? contrib.product[0] : contrib.product
    const shift = Array.isArray(contrib.shift) ? contrib.shift[0] : contrib.shift
    const weight = contrib.quantity_loaded * (product?.unit_weight || 1)

    if (!loaderMap.has(loaderId)) {
      loaderMap.set(loaderId, {
        loader_id: loaderId,
        loader_name: loaderName || `Loader ${loaderId}`,
        total_contributions: 0,
        total_weight: 0,
        total_tasks: new Set(),
        days_worked: new Set(),
        avg_contribution: 0,
        last_activity: contrib.recorded_at,
        performance_score: 0,
        current_status: "available",
        current_task_id: null,
        contributions: [],
      } as LoaderDataTemp)
    }

    const loaderData = loaderMap.get(loaderId)!
    loaderData.total_contributions += contrib.quantity_loaded
    loaderData.total_weight += weight
    loaderData.total_tasks.add(contrib.loading_task_id)
    loaderData.days_worked.add(contrib.recorded_at.split("T")[0])
    loaderData.contributions.push({
      date: contrib.recorded_at.split("T")[0],
      shift: shift?.name || "Unknown",
      product: product?.name || "Unknown Product",
      quantity: contrib.quantity_loaded,
      weight: weight,
      task_id: contrib.loading_task_id,
    })

    if (contrib.recorded_at > loaderData.last_activity) {
      loaderData.last_activity = contrib.recorded_at
    }
  })

  // Convert sets to numbers and calculate performance scores
  return Array.from(loaderMap.values()).map((loader) => {
    const totalTasks = (loader.total_tasks as Set<number>).size
    const daysWorked = (loader.days_worked as Set<string>).size
    return {
      ...loader,
      total_tasks: totalTasks,
      days_worked: daysWorked,
      avg_contribution: daysWorked > 0 ? loader.total_contributions / daysWorked : 0,
      performance_score: calculatePerformanceScore(loader.total_weight, totalTasks, daysWorked),
    }
  })
}

// Same performance calculation as the dashboard
export function calculatePerformanceScore(totalWeight: number, totalTasks: number, daysWorked: number): number {
  if (daysWorked === 0) return 0
  const avgWeightPerDay = totalWeight / daysWorked
  const avgTasksPerDay = totalTasks / daysWorked

  // Normalize scores using the same logic
  const weightScore = Math.min(avgWeightPerDay / PERFORMANCE_THRESHOLDS.WEIGHT_MAX_DAILY, 1) * 50
  const taskScore = Math.min(avgTasksPerDay / PERFORMANCE_THRESHOLDS.TASKS_MAX_DAILY, 1) * 30
  const consistencyScore = Math.min(daysWorked / PERFORMANCE_THRESHOLDS.CONSISTENCY_MAX_DAYS, 1) * 20

  return Math.round(weightScore + taskScore + consistencyScore)
}

export function getEfficiencyRating(score: number): LoaderEfficiencyRating {
  if (score >= PERFORMANCE_THRESHOLDS.EXCELLENT) return "excellent"
  if (score >= PERFORMANCE_THRESHOLDS.GOOD) return "good"
  if (score >= PERFORMANCE_THRESHOLDS.AVERAGE) return "average"
  return "needs_improvement"
}

function generateDailyBreakdown(contributions: { date: string; quantity: number; weight: number; task_id: number; shift: string }[]): LoaderDailyStats[] {
  const dailyMap = new Map<string, {
    contributions: number
    weight: number
    tasks: Set<number>
    shifts: Set<string>
  }>()

  contributions.forEach((contrib) => {
    const date = contrib.date
    if (!dailyMap.has(date)) {
      dailyMap.set(date, {
        contributions: 0,
        weight: 0,
        tasks: new Set(),
        shifts: new Set(),
      })
    }

    const daily = dailyMap.get(date)!
    daily.contributions += contrib.quantity
    daily.weight += contrib.weight
    daily.tasks.add(contrib.task_id)
    daily.shifts.add(contrib.shift)
  })

  return Array.from(dailyMap.entries())
    .map(([date, data]) => ({
      date,
      contributions: data.contributions,
      weight_loaded: Math.round(data.weight * 100) / 100,
      tasks_worked: data.tasks.size,
      hours_active: 8, // Default value, would need time tracking
      shifts: Array.from(data.shifts),
      performance_score: calculatePerformanceScore(data.weight, data.tasks.size, 1),
    }))
    .sort((a, b) => b.date.localeCompare(a.date))
}

async function fetchLoaderTaskHistory(loaderId: string, dateFrom: string, dateTo: string): Promise<LoaderTaskHistory[]> {
  const supabase = createClientComponentClient()

  const { data: assignments, error } = await supabase
    .from("loading_task_assignments")
    .select(`
      loading_task_id,
      assigned_at,
      unassigned_at,
      status,
      loading_tasks (
        id,
        bay_number,
        planned_start_time,
        planned_end_time,
        do_master!loading_tasks_do_id_fkey (
          do_number,
          vehicle_no,
          client (name)
        ),
        users!loading_tasks_supervisor_id_fkey (name),
        loading_task_submissions (
          submit_time
        )
      )
    `)
    .eq("loader_id", loaderId)
    .gte("assigned_at", `${dateFrom}T00:00:00`)
    .lte("assigned_at", `${dateTo}T23:59:59`)
    .order("assigned_at", { ascending: false })

  if (error || !assignments) {
    return []
  }

  return (assignments as SupabaseTaskHistoryResponse[]).map((assignment: SupabaseTaskHistoryResponse) => {
    const task = normalizeSupabaseRelation(assignment.loading_tasks)
    const doMaster = normalizeSupabaseRelation(task?.do_master)
    const supervisor = normalizeSupabaseRelation(task?.users)
    const client = normalizeSupabaseRelation(doMaster?.client)
    const submissions = normalizeSupabaseArray(task?.loading_task_submissions)

    const completedAt = submissions && submissions.length > 0 ? submissions[0]?.submit_time || null : assignment.unassigned_at || null
    const durationHours = assignment.assigned_at && completedAt
      ? (new Date(completedAt).getTime() - new Date(assignment.assigned_at).getTime()) / (1000 * 60 * 60)
      : null

    let status: TaskStatus = "pending"
    if (submissions && submissions.length > 0) {
      status = "completed"
    } else if (assignment.status === "active") {
      status = "in_progress"
    } else if (assignment.status === "removed") {
      status = "cancelled"
    }

    return {
      task_id: assignment.loading_task_id,
      bay_number: task?.bay_number || null,
      vehicle_no: doMaster?.vehicle_no || null,
      do_number: doMaster?.do_number || null,
      supervisor_name: supervisor?.name || null,
      client_name: client?.name || null,
      assigned_at: assignment.assigned_at,
      completed_at: completedAt,
      total_weight: 0, // Would need to calculate from contributions
      total_contributions: 0, // Would need to calculate from contributions
      duration_hours: durationHours ? Math.round(durationHours * 100) / 100 : null,
      status,
    }
  })
}

export async function fetchShifts(): Promise<Shift[]> {
  const supabase = createClientComponentClient()
  
  const { data, error } = await supabase
    .from("shifts")
    .select("*")
    .order("start_time")

  if (error) {
    console.error("Error fetching shifts:", error)
    return []
  }

  return data || []
}
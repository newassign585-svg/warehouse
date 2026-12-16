import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import dayjs from "dayjs"
import { getDoLiveStage, type DoLiveStage } from "@/types/live-do-types"

// Helper: parse a timestamp that may be naive IST (timestamp without tz) or UTC with tz
// If no tz info, append +05:30 so dayjs treats it as IST
const parseIST = (ts: string | null | undefined): ReturnType<typeof dayjs> => {
  if (!ts) return dayjs()
  const withTz = (ts.includes('+') || ts.endsWith('Z')) ? ts : ts + '+05:30'
  return dayjs(withTz)
}
import type {
  Database,
  LoadingTaskEntry,
  LoadingForm,
  DoMasterProduct,
  DOEntry,
  RawDoMasterResponse,
  Supervisor,
  SupabaseLoadingSnapshot,
  SupabaseSubmissionProduct,
  LoadingTaskWithRelations,
  LoadingTaskAssignmentData,
  AllLoadingTasksResponse,
  ProductEntry,
} from "../types/loading-table-types"


// Event emitter for data synchronization
class DataSyncEmitter extends EventTarget {
  emit(eventType: string, data?: unknown) {
    this.dispatchEvent(new CustomEvent(eventType, { detail: data }))
  }
}

export const dataSyncEmitter = new DataSyncEmitter()

// Data refresh events
export const DATA_REFRESH_EVENTS = {
  DO_ASSIGNED: 'do_assigned',
  LOADING_TASK_CREATED: 'loading_task_created',
  LOADING_PROGRESS_UPDATED: 'loading_progress_updated',
  NOTIFICATION_READ: 'notification_read'
} as const

// Helper function to standardize date filtering
export const getDateFilterQuery = (supabase: { or: (filter: string) => unknown }, selectedDate: string) => {
  const startOfDay = `${selectedDate}T00:00:00.000Z`
  const endOfDay = `${selectedDate}T23:59:59.999Z`

  return supabase.or(
    `do_date.gte.${selectedDate},and(do_date.is.null,created_at.gte.${startOfDay},created_at.lte.${endOfDay})`
  )
}

// Helper function to check if a loader is available for assignment
export const isLoaderAvailable = async (loaderId: number): Promise<boolean> => {
  const supabase = createClientComponentClient<Database>()

  const { data, error } = await supabase
    .from("loaders")
    .select("status, current_task_id, is_active")
    .eq("id", loaderId)
    .single()

  if (error) {
    console.error("Error checking loader availability:", error)
    return false
  }

  return data.is_active && data.status === "available" && data.current_task_id === null
}

// Helper function to get all available loaders
export const fetchAvailableLoaders = async () => {
  const supabase = createClientComponentClient<Database>()

  const { data, error } = await supabase
    .from("loaders")
    .select("*")
    .eq("is_active", true)
    .eq("status", "available")
    .is("current_task_id", null)
    .order("name")

  if (error) {
    console.error("Error fetching available loaders:", error)
    return []
  }

  return data || []
}

// Define client type for better type safety
type ClientData = { name: string } | { name: string }[] | null | undefined


// Helper function to format duration
export const formatDuration = (minutes: number): string => {
  if (minutes < 0) return "N/A"
  if (minutes < 60) {
    return `${minutes}m`
  } else {
    const hours = Math.floor(minutes / 60)
    const remainingMinutes = minutes % 60
    return `${hours}h ${remainingMinutes}m`
  }
}

// Helper function to safely extract client name
const extractClientName = (client: ClientData): string => {
  if (!client) return "N/A"
  if (Array.isArray(client)) {
    return client.length > 0 && client[0]?.name ? client[0].name : "N/A"
  }
  if (typeof client === "object" && "name" in client && client.name) {
    return client.name
  }
  return "N/A"
}

export const fetchLoadingData = async (supervisorId: number, targetDate?: string): Promise<LoadingTaskEntry[]> => {
  const supabase = createClientComponentClient<Database>()

  // First, get the loading tasks with all related data
  let query = supabase
    .from("loading_tasks")
    .select(`
      id,
      supervisor_id,
      do_id,
      loading_date,
      planned_start_time,
      planned_end_time,
      is_active,
      do_master:do_id (
        id,
        vehicle_no,
        do_master_products (
          quantity,
          product (
            id,
            unit_weight
          )
        ),
        client (name)
      ),
      loading_task_submissions (
        id,
        submit_time,
        loading_task_submission_products (
          quantity,
          product (
            id,
            unit_weight
          )
        )
      ),
      loading_task_assignments (
        status,
        assigned_at,
        unassigned_at
      )
    `)
    .eq("supervisor_id", supervisorId)

  // Add date filter if provided - we'll filter by loading_date and exclude completed tasks
  if (targetDate) {
    query = query.eq("loading_date", targetDate)
    // Exclude tasks that have submissions (completed) - we'll fetch them separately if they were completed on targetDate
    query = query.is("loading_task_submissions", null)
  }

  const { data: loadingForms, error: loadingError } = await query

  if (loadingError) {
    console.error("Error fetching loading forms:", loadingError)
    return []
  }

  let allLoadingForms = loadingForms || []

  // If we have a target date, also fetch completed tasks from other dates that were completed on the target date
  if (targetDate) {
    // IST start/end converted to UTC ISO strings for timestamp comparison
    const startOfDayIST = new Date(`${targetDate}T00:00:00+05:30`).toISOString()
    const endOfDayIST = new Date(`${targetDate}T23:59:59.999+05:30`).toISOString()

    const completedTasksQuery = supabase
      .from("loading_tasks")
      .select(`
        id,
        supervisor_id,
        do_id,
        loading_date,
        planned_start_time,
        planned_end_time,
        is_active,
        do_master:do_id (
          id,
          vehicle_no,
          do_master_products (
            quantity,
            product (
              id,
              unit_weight
            )
          ),
          client (name)
        ),
        loading_task_submissions (
          id,
          submit_time,
          loading_task_submission_products (
            quantity,
            product (
              id,
              unit_weight
            )
          )
        ),
        loading_task_assignments (
          status,
          assigned_at,
          unassigned_at
        )
      `)
      .eq("supervisor_id", supervisorId)
      .not("loading_task_submissions", "is", null) // Only get tasks with submissions
      .gte("loading_task_submissions.submit_time", startOfDayIST)
      .lte("loading_task_submissions.submit_time", endOfDayIST)

    const { data: completedTasks, error: completedError } = await completedTasksQuery

    if (!completedError && completedTasks) {
      // Merge completed tasks from other dates, ensuring no duplicates
      const existingIds = new Set((allLoadingForms || []).map(t => t.id))
      const uniqueCompleted = completedTasks.filter(t => !existingIds.has(t.id))
      allLoadingForms = [...(allLoadingForms || []), ...uniqueCompleted]
    }
  }

  if (!allLoadingForms || allLoadingForms.length === 0) {
    console.log("No loading forms found for supervisor:", supervisorId)
    return []
  }

  // Cast to proper type
  const typedLoadingForms = allLoadingForms as LoadingTaskWithRelations[]

  // Now fetch snapshots separately for better control
  const taskIds = typedLoadingForms.map((form) => form.id)
  const { data: snapshotsData, error: snapshotsError } = await supabase
    .from("loading_snapshots")
    .select(`
      loading_task_id,
      quantity,
      product:product_id (
        id,
        unit_weight
      )
    `)
    .in("loading_task_id", taskIds)

  if (snapshotsError) {
    console.error("Error fetching snapshots:", snapshotsError)
  }

  console.log("Snapshots data:", snapshotsData)

  // Group snapshots by loading_task_id
  const snapshotsByTask: Record<number, SupabaseLoadingSnapshot[]> = {}
  snapshotsData?.forEach((snapshot) => {
    if (!snapshotsByTask[snapshot.loading_task_id]) {
      snapshotsByTask[snapshot.loading_task_id] = []
    }
    snapshotsByTask[snapshot.loading_task_id].push(snapshot)
  })

  console.log("Snapshots by task:", snapshotsByTask)

  // Transform the data
  const transformedForms: LoadingForm[] = typedLoadingForms
    .filter((form) => {
      if (!form) return false
      if (!form.do_master) return false
      if (Array.isArray(form.do_master) && form.do_master.length === 0) return false
      return true
    })
    .map((form) => {
      const doMaster = Array.isArray(form.do_master) ? form.do_master[0] : form.do_master

      // Transform products with proper ID handling
      const transformedProducts: DoMasterProduct[] = (doMaster.do_master_products || [])
        .filter((productEntry) => {
          return (
            productEntry.product &&
            Array.isArray(productEntry.product) &&
            productEntry.product.length > 0 &&
            typeof productEntry.product[0].unit_weight === "number" &&
            typeof productEntry.product[0].id === "number"
          )
        })
        .map((productEntry) => ({
          quantity: productEntry.quantity || 0,
          product: {
            id: productEntry.product[0].id,
            unit_weight: productEntry.product[0].unit_weight,
          },
        }))

      const submitTime =
        form.loading_task_submissions && form.loading_task_submissions.length > 0
          ? form.loading_task_submissions[0].submit_time
          : null

      // Get actual submission products for completed tasks
      const submissionProducts =
        form.loading_task_submissions && form.loading_task_submissions.length > 0
          ? form.loading_task_submissions[0].loading_task_submission_products || []
          : []

      // Get progress snapshots for this specific task
      const progressSnapshots = snapshotsByTask[form.id] || []

      // Extract client name from the correct relationship
      const clientName = extractClientName(doMaster.client as ClientData)

      return {
        id: form.id,
        supervisor_id: form.supervisor_id,
        do_id: form.do_id,
        planned_start_time: form.planned_start_time,
        planned_end_time: form.planned_end_time,
        is_active: form.is_active,
        do_master: {
          id: doMaster.id,
          vehicle_no: doMaster.vehicle_no || "N/A",
          do_master_products: transformedProducts,
          client_name: clientName,
        },
        submit_time: submitTime,
        submission_products: submissionProducts,
        progress_snapshots: progressSnapshots,
        loading_task_assignments: form.loading_task_assignments || [],
      }
    })

  // Convert to LoadingTaskEntry format
  const loadingData = transformedForms.map((form) => {
    const {
      do_master: doMaster,
      planned_start_time,
      planned_end_time,
      is_active,
      submit_time,
      submission_products,
      progress_snapshots,
      loading_task_assignments,
    } = form

    let tonage = 0

    // Determine status using proper type annotation
    let status: "pending" | "in-progress" | "completed" | "inactive"

    // Check if task has submissions (completed)
    if (submit_time) {
      status = "completed"
    }
    // Check if task has active assignments (in-progress)
    else if (
      loading_task_assignments &&
      loading_task_assignments.some((assignment: LoadingTaskAssignmentData) => assignment.status === "active")
    ) {
      status = "in-progress"
    }
    // Check if task is inactive
    else if (!is_active) {
      status = "inactive"
    }
    // Otherwise it's pending
    else {
      status = "pending"
    }

    console.log(`Task ${form.id} - Status: ${status}, Snapshots: ${progress_snapshots?.length || 0}`)

    // Calculate tonnage based on status
    if (status === "completed" && submission_products && submission_products.length > 0) {
      // For completed tasks, use actual submission products
      submission_products.forEach((productEntry: SupabaseSubmissionProduct) => {
        let weight = 0
        if (Array.isArray(productEntry.product)) {
          weight = productEntry.product[0]?.unit_weight ?? 0
        } else {
          weight = productEntry.product?.unit_weight ?? 0
        }
        const quantity = productEntry.quantity ?? 0
        tonage += weight * quantity
      })
    } else if (status === "in-progress" && progress_snapshots && progress_snapshots.length > 0) {
      // For in-progress tasks, sum up all snapshot quantities
      console.log(`Processing ${progress_snapshots.length} snapshots for task ${form.id}`)
      progress_snapshots.forEach((snapshot) => {
        // Handle both array and single object for product relation
        const product = Array.isArray(snapshot.product) ? snapshot.product[0] : snapshot.product
        const weight = product?.unit_weight ?? 0
        const quantity = snapshot.quantity ?? 0
        console.log(`Snapshot: quantity=${quantity}, weight=${weight}, total=${quantity * weight}`)
        tonage += weight * quantity
      })
    } else {
      // For pending tasks or when no progress data, use planned products from DO master
      if (doMaster?.do_master_products) {
        doMaster.do_master_products.forEach((productEntry) => {
          const weight = productEntry.product?.unit_weight ?? 0
          const quantity = productEntry.quantity ?? 0
          tonage += weight * quantity
        })
      }
    }

    console.log(`Task ${form.id} - Final tonnage: ${tonage}`)

    // Calculate duration
    let durationMinutes: number
    if (status === "completed" && submit_time) {
      const start = parseIST(planned_start_time)
      const end = dayjs(submit_time)
      durationMinutes = end.diff(start, "minute")
    } else if (status === "in-progress") {
      const start = parseIST(planned_start_time)
      const now = dayjs()
      durationMinutes = now.diff(start, "minute")
    } else {
      // For pending tasks, show planned duration
      const start = parseIST(planned_start_time)
      const end = parseIST(planned_end_time)
      durationMinutes = end.diff(start, "minute")
    }

    return {
      id: form.id,
      vehicleNo: doMaster?.vehicle_no ?? "N/A",
      duration: formatDuration(durationMinutes),
      tonage: Math.round(tonage * 100) / 100,
      status,
      clientName: doMaster?.client_name ?? "N/A",
      plannedEndTime: planned_end_time || undefined,
      completedAt: (status === "completed" && submit_time) ? submit_time : undefined,
    }
  })

  console.log("Final loading data:", loadingData)
  return loadingData
}

// New function for warehouse incharge to fetch all loading tasks
export const fetchAllLoadingTasks = async (targetDate?: string): Promise<LoadingTaskEntry[]> => {
  const supabase = createClientComponentClient<Database>()

  try {
    let query = supabase
      .from("loading_tasks")
      .select(`
        id,
        supervisor_id,
        do_id,
        loading_date,
        planned_start_time,
        planned_end_time,
        is_active,
        description,
        do_master:do_id (
          id,
          do_number,
          vehicle_no,
          do_master_products (
            quantity,
            product (
              id,
              unit_weight
            )
          ),
          client (name)
        ),
        loading_task_submissions (
          id,
          submit_time,
          remark,
          loading_task_submission_products (
            quantity,
            product (
              id,
              unit_weight
            )
          )
        ),
        loading_task_assignments (
          status,
          assigned_at,
          unassigned_at
        ),
        users:supervisor_id (
          id,
          name
        )
      `)

    // Add date filter if provided - we'll filter by loading_date and exclude completed tasks
    if (targetDate) {
      query = query.eq("loading_date", targetDate)
      // Exclude tasks that have submissions (completed) - we'll fetch them separately if they were completed on targetDate
      query = query.is("loading_task_submissions", null)
    }

    const { data, error } = await query.order("created_at", { ascending: false })

    if (error) {
      console.error("Error fetching all loading tasks:", error)
      return []
    }

    let allTasksData = data || []

    // If we have a target date, also fetch completed tasks from other dates that were completed on the target date
    if (targetDate) {
      // IST start/end converted to UTC ISO strings for timestamp comparison
      const startOfDayIST = new Date(`${targetDate}T00:00:00+05:30`).toISOString()
      const endOfDayIST = new Date(`${targetDate}T23:59:59.999+05:30`).toISOString()

      const completedTasksQuery = supabase
        .from("loading_tasks")
        .select(`
          id,
          supervisor_id,
          do_id,
          loading_date,
          planned_start_time,
          planned_end_time,
          is_active,
          description,
          do_master:do_id (
            id,
            do_number,
            vehicle_no,
            do_master_products (
              quantity,
              product (
                id,
                unit_weight
              )
            ),
            client (name)
          ),
          loading_task_submissions (
            id,
            submit_time,
            remark,
            loading_task_submission_products (
              quantity,
              product (
                id,
                unit_weight
              )
            )
          ),
          loading_task_assignments (
            status,
            assigned_at,
            unassigned_at
          ),
          users:supervisor_id (
            id,
            name
          )
        `)
        .not("loading_task_submissions", "is", null) // Only get tasks with submissions
        .gte("loading_task_submissions.submit_time", startOfDayIST)
        .lte("loading_task_submissions.submit_time", endOfDayIST)

      const { data: completedTasks, error: completedError } = await completedTasksQuery

      if (!completedError && completedTasks) {
        // Merge completed tasks from other dates, ensuring no duplicates
        const existingIds = new Set(allTasksData.map(t => t.id))
        const uniqueCompleted = completedTasks.filter(t => !existingIds.has(t.id))
        allTasksData = [...allTasksData, ...uniqueCompleted]
      }
    }

    // Cast to proper type
    const typedData = allTasksData as AllLoadingTasksResponse[]

    // Now fetch snapshots for all tasks
    const taskIds = typedData?.map((task) => task.id) || []
    const { data: snapshotsData, error: snapshotsError } = await supabase
      .from("loading_snapshots")
      .select(`
      loading_task_id,
        quantity,
        product: product_id(
          id,
          unit_weight
        )
          `)
      .in("loading_task_id", taskIds)

    if (snapshotsError) {
      console.error("Error fetching snapshots:", snapshotsError)
    }

    // Group snapshots by loading_task_id
    const snapshotsByTask: Record<number, SupabaseLoadingSnapshot[]> = {}
    snapshotsData?.forEach((snapshot) => {
      if (!snapshotsByTask[snapshot.loading_task_id]) {
        snapshotsByTask[snapshot.loading_task_id] = []
      }
      snapshotsByTask[snapshot.loading_task_id].push(snapshot)
    })

    // Transform data to match LoadingTaskEntry format and derive status
    const transformedData: LoadingTaskEntry[] =
      typedData?.map((task: AllLoadingTasksResponse) => {
        const doMaster = Array.isArray(task.do_master) ? task.do_master[0] : task.do_master
        const progressSnapshots = snapshotsByTask[task.id] || []
        // Simple task = no DO master (description field holds vehicle number)
        const isSimpleTask = !doMaster
        const description = task.description
        const submissionRemark = task.loading_task_submissions?.[0]?.remark ?? null

        // Supervisor name from joined users
        const supervisorUser = task.users
        const supervisorName = supervisorUser
          ? Array.isArray(supervisorUser) ? (supervisorUser[0]?.name ?? '') : supervisorUser.name
          : ''

        // Derive status from related data with proper typing
        let status: "pending" | "in-progress" | "completed" | "inactive"

        // Check if task has submissions (completed)
        if (task.loading_task_submissions && task.loading_task_submissions.length > 0) {
          status = "completed"
        }
        // Check if task has active assignments (in-progress)
        else if (
          task.loading_task_assignments &&
          task.loading_task_assignments.some((assignment: LoadingTaskAssignmentData) => assignment.status === "active")
        ) {
          status = "in-progress"
        }
        // Check if task is inactive
        else if (!task.is_active) {
          status = "inactive"
        }
        // Otherwise it's pending
        else {
          status = "pending"
        }

        // Calculate tonnage
        let tonage = 0
        const submissionProducts = task.loading_task_submissions?.[0]?.loading_task_submission_products || []

        if (isSimpleTask) {
          // For simple tasks: parse weight from remark "Weight: X.XX T"
          const wMatch = submissionRemark?.match(/Weight:\s*([\d.]+)/)
          if (wMatch) tonage = parseFloat(wMatch[1]) || 0
        } else if (status === "completed" && submissionProducts.length > 0) {
          // For completed DO tasks, use actual submission products
          submissionProducts.forEach((productEntry: SupabaseSubmissionProduct) => {
            let weight = 0
            if (Array.isArray(productEntry.product)) {
              weight = productEntry.product[0]?.unit_weight ?? 0
            } else {
              weight = productEntry.product?.unit_weight ?? 0
            }
            const quantity = productEntry.quantity ?? 0
            tonage += weight * quantity
          })
        } else if (status === "in-progress" && progressSnapshots.length > 0) {
          // For in-progress tasks, sum up all snapshot quantities
          progressSnapshots.forEach((snapshot) => {
            const product = Array.isArray(snapshot.product) ? snapshot.product[0] : snapshot.product
            const weight = product?.unit_weight ?? 0
            const quantity = snapshot.quantity ?? 0
            tonage += weight * quantity
          })
        } else {
          // For pending tasks, use planned products from DO master
          if (doMaster?.do_master_products) {
            doMaster.do_master_products.forEach((productEntry: ProductEntry) => {
              let weight = 0
              if (Array.isArray(productEntry.product)) {
                weight = productEntry.product[0]?.unit_weight ?? 0
              } else {
                weight = productEntry.product?.unit_weight ?? 0
              }
              const quantity = productEntry.quantity ?? 0
              tonage += weight * quantity
            })
          }
        }

        // Calculate duration
        let durationMinutes: number
        const submitTime = task.loading_task_submissions?.[0]?.submit_time

        if (status === "completed" && submitTime) {
          const start = parseIST(task.planned_start_time)
          const end = dayjs(submitTime)
          durationMinutes = end.diff(start, "minute")
        } else if (status === "in-progress") {
          const start = parseIST(task.planned_start_time)
          const now = dayjs()
          durationMinutes = now.diff(start, "minute")
        } else {
          // For pending tasks, show planned duration
          const start = parseIST(task.planned_start_time)
          const end = parseIST(task.planned_end_time)
          durationMinutes = end.diff(start, "minute")
        }

        // vehicleNo: prefer DO master, fallback to description (simple task)
        // For simple tasks, description may be "UNLOADING:MH12AB1234" — strip prefix
        const isUnloading = isSimpleTask && typeof description === 'string' && description.startsWith('UNLOADING:')
        const rawVehicle = isSimpleTask && typeof description === 'string'
          ? (isUnloading ? description.replace(/^UNLOADING:/, '') : description)
          : null
        const vehicleNo = doMaster?.vehicle_no || rawVehicle || "N/A"
        // clientName: prefer DO master client, fallback to type label for simple tasks
        const taskLabel = isUnloading ? 'Unloading' : 'Loading'
        const clientName = isSimpleTask
          ? (supervisorName ? `${taskLabel} · ${supervisorName}` : taskLabel)
          : extractClientName(doMaster?.client)

        return {
          id: task.id,
          vehicleNo,
          clientName,
          duration: formatDuration(durationMinutes),
          tonage: Math.round(tonage * 100) / 100,
          status: status,
          plannedEndTime: task.planned_end_time || undefined,
          completedAt: (status === "completed" && submitTime) ? submitTime : undefined,
        }
      }) || []

    return transformedData
  } catch (error) {
    console.error("Error fetching loading tasks for warehouse:", error)
    return []
  }
}

export const fetchDOData = async (): Promise<DOEntry[]> => {
  const supabase = createClientComponentClient<Database>()

  const { data, error } = await supabase.from("do_master").select(`
      id,
        do_number,
        do_date,
        vehicle_no,
        is_assigned,
        client(name)
          `)

  if (error) {
    console.error("Error fetching DOs:", error.message)
    return []
  }

  if (!data) return []

  const rawData = data as RawDoMasterResponse[]

  return rawData.map((item) => ({
    id: item.id,
    do_number: item.do_number,
    do_date: item.do_date,
    vehicle_no: item.vehicle_no,
    is_assigned: item.is_assigned,
    client_name: extractClientName(item.client as ClientData),
  }))
}

export const fetchSupervisors = async (): Promise<Supervisor[]> => {
  const supabase = createClientComponentClient<Database>()

  const { data, error } = await supabase.from("users").select("*").eq("role", "Loading SV").eq("is_active", true)

  if (error) {
    console.error("Error fetching supervisors:", error.message)
    return []
  }

  return (data as Supervisor[]) || []
}

export const assignDOToSupervisor = async (doId: number, supervisorId: number): Promise<boolean> => {
  const supabase = createClientComponentClient<Database>()

  const { error: updateError } = await supabase.from("do_master").update({ is_assigned: true }).eq("id", doId)

  if (updateError) {
    console.error("Assignment failed:", updateError.message)
    return false
  }

  const { error: notifError } = await supabase.from("notifications").insert([
    {
      user_id: supervisorId,
      do_id: doId,
      is_read: false,
      // title: `New DO assigned: ${ doId } `,
    },
  ])

  if (notifError) {
    console.error("Notification creation failed:", notifError.message)
  }

  // Emit data refresh event for real-time updates
  dataSyncEmitter.emit(DATA_REFRESH_EVENTS.DO_ASSIGNED, { doId, supervisorId })

  return true
}

// Define proper types for the Supabase response
// interface SupabaseTaskUser {
//   name: string
// }

// interface SupabaseTaskAssignment {
//   status: string
// }

// interface SupabaseTaskSubmission {
//   id: string
// }

// interface SupabaseLoadingTask {
//   id: number
//   supervisor_id: number
//   loading_task_submissions: SupabaseTaskSubmission[]
//   loading_task_assignments: SupabaseTaskAssignment[]
//   users: SupabaseTaskUser | SupabaseTaskUser[] | null
// }

// FIXED: Add function to fetch DO data with supervisor information
import { dateUtils } from "@/lib/utils"

export const fetchDODataWithSupervisors = async (targetDate?: string): Promise<DOEntry[]> => {
  const supabase = createClientComponentClient<Database>()


  let query = supabase.from("do_master").select(`
      id,
        do_number,
        do_date,
        vehicle_no,
        is_assigned,
        created_at,
        client(name),
        notifications(
          user_id,
          users: user_id(
            id,
            name
          )
        ),
        loading_tasks(
          id,
          supervisor_id,
          bay_number,
          planned_start_time,
          planned_end_time,
          created_at,
          loading_task_submissions(
            id,
            submit_time,
            loading_task_submission_products(
              quantity,
              product(
                unit_weight
              )
            )
          ),
          loading_task_assignments(
            status,
            assigned_at
          ),
          loading_snapshots(
            quantity,
            product(
              unit_weight
            ),
            snapshot_time
          ),
          users: supervisor_id(
            id,
            name
          )
        )
          `)

  // Only filter by date if targetDate is provided (for "Show All" functionality)
  if (targetDate) {
    const startUTC = new Date(`${targetDate}T00:00:00+05:30`).toISOString()
    const endUTC = new Date(`${targetDate}T23:59:59.999+05:30`).toISOString()
    query = query.or(`and(do_date.gte.${startUTC},do_date.lte.${endUTC}),and(do_date.is.null,created_at.gte.${startUTC},created_at.lte.${endUTC})`)
  }

  const { data, error } = await query.order('created_at', { ascending: false }) // Latest first

  if (error) {
    console.error("Error fetching DOs with supervisors:", error.message)
    return []
  }

  if (!data) return []



  // Process the data without strict casting first
  return data.map((item) => {
    const typedItem = item as {
      id: number
      do_number: string
      do_date: string
      vehicle_no: string
      is_assigned: boolean
      client: { name: string } | { name: string }[] | null
      notifications?: {
        user_id: number
        users?: { id: number; name: string } | { id: number; name: string }[]
      }[]
      loading_tasks?: {
        id: number
        supervisor_id: number
        bay_number?: string
        planned_start_time?: string
        planned_end_time?: string
        loading_task_submissions?: {
          id: string
          submit_time: string
          loading_task_submission_products?: {
            quantity: number
            product: { unit_weight: number }
          }[]
        }[]
        loading_task_assignments?: {
          status: string
          assigned_at: string
        }[]
        loading_snapshots?: {
          quantity: number
          product: { unit_weight: number }
          snapshot_time: string
        }[]
        users?: { name: string } | { name: string }[]
      }[]
    }



    let taskStatus: "not-picked" | "in-progress" | "completed" = "not-picked"
    let supervisorName = ""
    let supervisorId: number | undefined = undefined
    let loadingTaskId: number | undefined = undefined
    let bayNo: string | undefined = undefined
    let estimatedCompletion: string | undefined = undefined
    let timeRemaining: string | undefined = undefined
    let actualWeight: number | undefined = undefined
    let actualDuration: string | undefined = undefined

    // Check if there's a loading task
    if (typedItem.loading_tasks && typedItem.loading_tasks.length > 0) {
      const task = typedItem.loading_tasks[0]


      loadingTaskId = task.id
      supervisorId = task.supervisor_id
      bayNo = task.bay_number

      // Get supervisor name - handle both single object and array
      if (task.users) {
        if (Array.isArray(task.users)) {
          supervisorName = task.users.length > 0 ? task.users[0].name : ""
        } else {
          supervisorName = task.users.name
        }
      }

      // Determine task status and calculate additional data
      if (task.loading_task_submissions && task.loading_task_submissions.length > 0) {
        taskStatus = "completed"

        const submission = task.loading_task_submissions[0]

        // Calculate actual weight from submission
        let totalWeight = 0
        if (submission.loading_task_submission_products) {
          submission.loading_task_submission_products.forEach((prod) => {
            const weight = Array.isArray(prod.product) ? prod.product[0]?.unit_weight : prod.product?.unit_weight
            totalWeight += (weight || 0) * prod.quantity
          })
        }
        actualWeight = Math.round(totalWeight * 100) / 100

        // Calculate actual duration
        if (task.planned_start_time && submission.submit_time) {
          const start = parseIST(task.planned_start_time)
          const end = dayjs(submission.submit_time)
          const durationMinutes = end.diff(start, 'minute')
          actualDuration = formatDuration(durationMinutes)
        }

      } else if (
        task.loading_task_assignments &&
        task.loading_task_assignments.some((assignment) => assignment.status === "active")
      ) {
        taskStatus = "in-progress"


        // Calculate current loaded weight from snapshots
        let currentWeight = 0
        if (task.loading_snapshots) {
          task.loading_snapshots.forEach((snapshot) => {
            const weight = Array.isArray(snapshot.product) ? snapshot.product[0]?.unit_weight : snapshot.product?.unit_weight
            currentWeight += (weight || 0) * snapshot.quantity
          })
        }
        actualWeight = Math.round(currentWeight * 100) / 100

        // Calculate estimated completion and time remaining
        if (task.planned_end_time) {
          estimatedCompletion = parseIST(task.planned_end_time).format('HH:mm')
          const now = dayjs()
          const endTime = parseIST(task.planned_end_time)
          const remainingMinutes = endTime.diff(now, 'minute')

          if (remainingMinutes > 0) {
            timeRemaining = formatDuration(remainingMinutes) + " left"
          } else {
            timeRemaining = "Late by " + formatDuration(Math.abs(remainingMinutes))
          }
        }

      } else {
        taskStatus = "not-picked"

      }
    }

    // If no supervisor name found from loading_tasks but DO is assigned, check notifications
    if (!supervisorName && typedItem.is_assigned && typedItem.notifications && typedItem.notifications.length > 0) {
      const notification = typedItem.notifications[0]
      if (notification.users) {
        if (Array.isArray(notification.users)) {
          supervisorName = notification.users.length > 0 ? notification.users[0].name : ""
          supervisorId = notification.users.length > 0 ? notification.users[0].id : undefined
        } else {
          supervisorName = notification.users.name
          supervisorId = notification.users.id
        }

      }
    }

    return {
      id: typedItem.id,
      do_number: typedItem.do_number,
      do_date: typedItem.do_date,
      vehicle_no: typedItem.vehicle_no,
      is_assigned: typedItem.is_assigned,
      client_name: extractClientName(typedItem.client as ClientData),
      supervisor_name: supervisorName,
      supervisor_id: supervisorId,
      loading_task_id: loadingTaskId,
      task_status: taskStatus,
      bay_no: bayNo,
      estimated_completion: estimatedCompletion,
      time_remaining: timeRemaining,
      actual_weight: actualWeight,
      actual_duration: actualDuration,
    }
  })
}

/**
 * Fetch loading tasks created via the simplified workflow (no do_id).
 * These are tasks where do_id IS NULL – created by the simple-loading-task form.
 */
export interface SimpleLoadingTaskSummary {
  id: number
  do_number: string | null
  bay_number: string | null
  status: "planned" | "in_progress" | "on_hold" | "completed"
  live_stage: DoLiveStage
  vehicle_no: string | null
  is_unloading: boolean
  /** Quantities grouped by unit, e.g. [{unit:"BAGS",qty:120},{unit:"BOXES",qty:30}] */
  quantityByUnit: { unit: string; qty: number }[]
  /** Supervisor's personal contributed quantities when DO was shared across shifts */
  myQuantityByUnit: { unit: string; qty: number }[]
  weight: string | null
  /** Supervisor's personal contributed weight in tonnes */
  myWeight: string | null
  hasLoadedContribution: boolean
  isPartialContribution: boolean
  isHandedOver: boolean
  holdReason: string | null
  heldAt: string | null
  handoverPending: boolean
  delayReasons?: string[]
  /** ISO timestamp of task creation (loading_tasks.created_at) */
  created_at: string | null
  started_at: string | null
  start_time: string | null
  end_time: string | null
  duration: string
  supervisor_id: number | null
  loaders: { name: string; id: number }[]
  loading_date: string | null
  active_product_name: string | null
  products_count: number
  products_done_count: number
}

export const fetchSimpleLoadingTasks = async (
  supervisorId?: number,
  targetDate?: string
): Promise<SimpleLoadingTaskSummary[]> => {
  let rowsData: Array<Record<string, unknown>> = []
  let resolvedSupervisorId = supervisorId

  // Fetch via server API route (uses service_role so new tables like product_runs & team_sessions bypass browser RLS)
  if (typeof window !== "undefined") {
    try {
      const params = new URLSearchParams({
        status: "planned,in_progress,on_hold,completed",
        contributedByMe: "true",
      })
      if (targetDate) params.set("date", targetDate)
      const res = await fetch(`/api/do-tasks?${params.toString()}`, { cache: "no-store" })
      if (res.ok) {
        const json = await res.json()
        rowsData = (json.tasks as Array<Record<string, unknown>>) ?? []
        if (!resolvedSupervisorId && json.currentUserId) {
          resolvedSupervisorId = Number(json.currentUserId)
        }
      }
    } catch (err) {
      console.error("Failed fetching /api/do-tasks for supervisor history:", err)
    }
  }

  const data = rowsData
  const effSupervisorId = resolvedSupervisorId

  return (data || []).map((task) => {
    const tRec = task as unknown as Record<string, unknown>
    const doRaw = tRec.do_master
    const doObj = (Array.isArray(doRaw) ? doRaw[0] : doRaw) as { do_number?: string; physical_do_number?: string | null; vehicle_no?: string } | null
    const taskDosRaw = ((tRec.loading_task_dos as Array<{ sort_order?: number; do_master?: { do_number?: string; physical_do_number?: string | null } | Array<{ do_number?: string; physical_do_number?: string | null }> | null }> | null) ?? [])
      .slice()
      .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))
    const pickVisDo = (phys?: string | null, sys?: string | null) =>
      phys?.trim() || (sys && !sys.startsWith("DF-") ? sys : null)
    const allDoNums = taskDosRaw
      .map((r) => {
        const dm = Array.isArray(r.do_master) ? r.do_master[0] : r.do_master
        return pickVisDo(dm?.physical_do_number, dm?.do_number)
      })
      .filter((v): v is string => Boolean(v))
    const joinedDoNumber = allDoNums.length > 0 ? allDoNums.join(", ") : pickVisDo(doObj?.physical_do_number, doObj?.do_number)

    const submission = (tRec.loading_task_submissions as unknown as {
      id: number
      submit_time: string
      remark: string | null
      loading_task_submission_products: {
        quantity: number
        product: { unit: string | null; unit_weight: number | null } | { unit: string | null; unit_weight: number | null }[] | null
      }[]
    }[] | null)?.[0]

    const taskProducts = (tRec.loading_task_products as Array<{
      id: number
      planned_quantity: number
      actual_quantity: number | null
      status: string
      delay_reason?: string | null
      product: { name?: string; unit?: string | null; unit_weight?: number | null } | Array<{ name?: string; unit?: string | null; unit_weight?: number | null }> | null
    }> | null) ?? []

    const taskRuns = (tRec.loading_task_product_runs as Array<{
      id: number
      supervisor_id: number
      product_id: number
      operational_date: string | null
      quantity_loaded: number
      started_at: string | null
      ended_at: string | null
      status: string
    }> | null) ?? []

    const taskSessions = (tRec.loading_task_team_sessions as Array<{
      id: number
      supervisor_id: number
      loader_ids: number[] | null
      loader_names: string[] | null
      started_at: string | null
      ended_at: string | null
    }> | null) ?? []

    // Map product_id -> { unit, unit_weight } from taskProducts for fast lookup on runs
    const productMetaById = new Map<number, { unit: string | null; unit_weight: number | null }>()
    for (const tp of taskProducts as Array<{ product_id?: number; product?: unknown }>) {
      const pid = Number(tp.product_id)
      const pObj = Array.isArray(tp.product) ? tp.product[0] : (tp.product as { unit?: string | null; unit_weight?: number | null } | null)
      if (pid && pObj) {
        productMetaById.set(pid, { unit: pObj.unit ?? null, unit_weight: pObj.unit_weight ?? null })
      }
    }

    // Derive status cleanly
    const rawStatus = tRec.status as string | undefined
    const status: "planned" | "in_progress" | "on_hold" | "completed" =
      submission || rawStatus === "completed"
        ? "completed"
        : rawStatus === "on_hold"
          ? "on_hold"
          : rawStatus === "in_progress"
            ? "in_progress"
            : rawStatus === "planned"
              ? "planned"
              : "completed"

    // Parse loaders strictly from this supervisor's own sessions when sessions exist (keeps transferred teammates private)
    const loaders: { name: string; id: number }[] = []
    const mySessions = effSupervisorId
      ? taskSessions.filter((s) => Number(s.supervisor_id) === effSupervisorId)
      : []

    if (effSupervisorId && mySessions.length > 0) {
      const seenLoader = new Set<number>()
      for (const s of mySessions) {
        const lids = Array.isArray(s.loader_ids) ? s.loader_ids : []
        const lnames = Array.isArray(s.loader_names) ? s.loader_names : []
        lids.forEach((lid, idx) => {
          const numId = Number(lid)
          if (!numId || seenLoader.has(numId)) return
          seenLoader.add(numId)
          loaders.push({ id: numId, name: String(lnames[idx] ?? `Loader #${numId}`) })
        })
      }
    } else {
      const assignments = tRec.loading_task_assignments as unknown as {
        loader_id: number
        status: string
        loaders: { id: number; name: string } | { id: number; name: string }[] | null
      }[] | null
      if (assignments) {
        assignments.forEach((a) => {
          if (!a.loaders) return
          const loader = Array.isArray(a.loaders) ? a.loaders[0] : a.loaders
          if (loader) loaders.push({ id: loader.id, name: loader.name })
        })
      }
    }

    // Build total DO quantity grouped by unit
    const quantityByUnit: { unit: string; qty: number }[] = []
    const unitMap = new Map<string, number>()
    let computedWeightKg = 0

    if (submission?.loading_task_submission_products?.length) {
      for (const sp of submission.loading_task_submission_products) {
        const prod = Array.isArray(sp.product) ? sp.product[0] : sp.product
        const u = (prod?.unit ?? "").toUpperCase() || "UNITS"
        const q = Number(sp.quantity) || 0
        unitMap.set(u, (unitMap.get(u) ?? 0) + q)
        computedWeightKg += q * (Number(prod?.unit_weight) || 0)
      }
    } else if (taskProducts.length > 0) {
      for (const tp of taskProducts) {
        const prod = Array.isArray(tp.product) ? tp.product[0] : tp.product
        const u = (prod?.unit ?? "").toUpperCase() || "UNITS"
        const q = Number(tp.actual_quantity ?? tp.planned_quantity) || 0
        unitMap.set(u, (unitMap.get(u) ?? 0) + q)
        computedWeightKg += q * (Number(prod?.unit_weight) || 0)
      }
    }
    for (const [u, qty] of unitMap) {
      quantityByUnit.push({ unit: u, qty })
    }

    // Build this supervisor's personal contributed quantity & weight from runs
    const closedRuns = taskRuns.filter((r) => r.status === "closed")
    const myAllRuns = effSupervisorId ? closedRuns.filter((r) => Number(r.supervisor_id) === effSupervisorId) : []
    const myRuns = targetDate
      ? myAllRuns.filter((r) => !r.operational_date || r.operational_date === targetDate)
      : myAllRuns
    const hasOtherSupervisorRuns = effSupervisorId
      ? closedRuns.some((r) => Number(r.supervisor_id) !== effSupervisorId)
      : false
    const hasOtherSupervisorSessions = effSupervisorId
      ? taskSessions.some((s) => Number(s.supervisor_id) !== effSupervisorId)
      : false
    const isHandedOver = Boolean(effSupervisorId && Number(tRec.supervisor_id) !== effSupervisorId)

    let myWeightKg = 0
    const myUnitMap = new Map<string, number>()
    if (closedRuns.length > 0 || status !== "completed") {
      for (const r of myRuns) {
        const prod = productMetaById.get(Number(r.product_id))
        const u = (prod?.unit ?? "").toUpperCase() || "UNITS"
        const q = Number(r.quantity_loaded) || 0
        myUnitMap.set(u, (myUnitMap.get(u) ?? 0) + q)
        myWeightKg += q * (Number(prod?.unit_weight) || 0)
      }
    } else if (!isHandedOver) {
      // Legacy completed task created before runs tracking
      for (const [u, q] of unitMap) myUnitMap.set(u, q)
      myWeightKg = computedWeightKg
    }

    const myQuantityByUnit: { unit: string; qty: number }[] = []
    for (const [u, qty] of myUnitMap) {
      myQuantityByUnit.push({ unit: u, qty })
    }

    // Total weight from remark or computed from products
    let weight: string | null = computedWeightKg > 0 ? (computedWeightKg / 1000).toFixed(2) : null
    if (submission?.remark) {
      const wMatch = submission.remark.match(/Weight:\s*([\d.]+)/)
      if (wMatch) weight = wMatch[1]
    }
    const myWeight: string | null =
      closedRuns.length > 0 || status !== "completed"
        ? (myWeightKg / 1000).toFixed(2)
        : weight

    const hasLoadedContribution =
      myRuns.some((r) => (Number(r.quantity_loaded) || 0) > 0) ||
      (closedRuns.length === 0 && status === "completed" && !isHandedOver)

    const isPartialContribution =
      isHandedOver ||
      hasOtherSupervisorRuns ||
      hasOtherSupervisorSessions ||
      taskProducts.some((tp) => tp.status === "partial") ||
      (status !== "completed" && myRuns.some((r) => (Number(r.quantity_loaded) || 0) > 0))

    const rawDesc = tRec.description as string | null
    const isUnloading =
      tRec.task_type === "unloading" || (typeof rawDesc === "string" && rawDesc.startsWith("UNLOADING:"))
    const vehicleNo = doObj?.vehicle_no || (isUnloading ? rawDesc!.replace(/^UNLOADING:/, "") : rawDesc)

    const activeTp = taskProducts.find((tp) => tp.status === "in_progress")
    const activeProdObj = activeTp ? (Array.isArray(activeTp.product) ? activeTp.product[0] : activeTp.product) : null

    const createdAt = tRec.created_at as string | null
    const startedAt = (tRec.started_at as string | null) ?? null

    // Scope Start/End/Duration strictly to this supervisor's runs when multi-contributor runs exist
    const myRunStarts = myRuns.map((r) => r.started_at).filter(Boolean) as string[]
    const myRunEnds = myRuns.map((r) => r.ended_at).filter(Boolean) as string[]
    const startISO =
      closedRuns.length > 0 && myRunStarts.length > 0
        ? myRunStarts[0]
        : (tRec.planned_start_time as string | null) || startedAt
    const endISO =
      closedRuns.length > 0 && myRunEnds.length > 0
        ? myRunEnds[myRunEnds.length - 1]
        : (submission?.submit_time || (tRec.completed_at as string | null) || (tRec.planned_end_time as string | null))

    let duration = "N/A"
    if (closedRuns.length > 0 && myRuns.length > 0) {
      let totalRunMs = 0
      for (const r of myRuns) {
        if (!r.started_at || !r.ended_at) continue
        const sMs = new Date(r.started_at.includes("+") || r.started_at.endsWith("Z") ? r.started_at : `${r.started_at}Z`).getTime()
        const eMs = new Date(r.ended_at.includes("+") || r.ended_at.endsWith("Z") ? r.ended_at : `${r.ended_at}Z`).getTime()
        if (!Number.isNaN(sMs) && !Number.isNaN(eMs) && eMs >= sMs) totalRunMs += eMs - sMs
      }
      duration = formatDuration(Math.round(totalRunMs / 60000))
    } else if (startISO && endISO) {
      const sIso = startISO.includes("+") || startISO.endsWith("Z") ? startISO : `${startISO}+05:30`
      const eIso = endISO.includes("+") || endISO.endsWith("Z") ? endISO : `${endISO}Z`
      const mins = Math.round((new Date(eIso).getTime() - new Date(sIso).getTime()) / 60000)
      if (mins >= 0) duration = formatDuration(mins)
    }

    const live_stage = getDoLiveStage({
      status,
      handover_pending: Boolean(tRec.handover_pending),
      loading_task_products: taskProducts.map((tp) => ({ status: tp.status })),
    })

    return {
      id: Number(tRec.id),
      do_number: joinedDoNumber,
      bay_number: (tRec.bay_number as string | null) ?? null,
      status,
      live_stage,
      vehicle_no: vehicleNo,
      is_unloading: isUnloading,
      quantityByUnit,
      myQuantityByUnit,
      weight,
      myWeight,
      hasLoadedContribution,
      isPartialContribution,
      isHandedOver,
      holdReason: (tRec.hold_reason as string | null) ?? null,
      heldAt: (tRec.held_at as string | null) ?? null,
      handoverPending: Boolean(tRec.handover_pending),
      delayReasons: Array.from(
        new Set(
          taskProducts
            .map((tp) => (tp.delay_reason ? String(tp.delay_reason).trim() : ""))
            .filter(Boolean),
        ),
      ),
      created_at: createdAt,
      started_at: startedAt,
      start_time: startISO,
      end_time: endISO,
      duration,
      supervisor_id: tRec.supervisor_id as number | null,
      loaders,
      loading_date: tRec.loading_date as string | null,
      active_product_name: activeProdObj?.name ?? null,
      products_count: taskProducts.length,
      products_done_count: taskProducts.filter((tp) => tp.status === "completed").length,
    }
  })
}


// ─────────────────────────────────────────────────────────────────────────────
// Unified Operations View – for Admin Panel
// Returns both DO-based loading tasks AND simple no-DO loading/unloading tasks.
// ─────────────────────────────────────────────────────────────────────────────
export interface AdminOperation {
  id: number
  task_type: 'loading' | 'unloading'
  vehicle_no: string
  supervisor_name: string
  supervisor_id: number | null
  bay_no: string | null
  status: 'not-picked' | 'in-progress' | 'on-hold' | 'completed'
  loading_task_id: number | null
  do_number: string | null
  weight: number | null
  start_time: string | null
  end_time: string | null
  loading_date: string | null
  loaders: { id: number; name: string }[]
  bopts: { id: number; name: string }[]
}

export const fetchAllOperations = async (targetDate?: string): Promise<AdminOperation[]> => {
  const supabase = createClientComponentClient<Database>()

  const extractSup = (users: unknown): { name: string; id: number | null } => {
    if (!users) return { name: '', id: null }
    if (Array.isArray(users)) return { name: (users[0] as { name: string })?.name ?? '', id: (users[0] as { id: number })?.id ?? null }
    const u = users as { name: string; id: number }
    return { name: u.name ?? '', id: u.id ?? null }
  }

  const extractLoaders = (assignments: unknown): { id: number; name: string }[] => {
    if (!Array.isArray(assignments)) return []
    const result: { id: number; name: string }[] = []
    for (const a of assignments as { loaders?: unknown }[]) {
      if (!a.loaders) continue
      const l = Array.isArray(a.loaders) ? a.loaders[0] : a.loaders
      if (l) result.push({ id: (l as { id: number }).id, name: (l as { name: string }).name })
    }
    return result
  }

  const extractBopts = (boptAssignments: unknown): { id: number; name: string }[] => {
    if (!Array.isArray(boptAssignments)) return []
    const result: { id: number; name: string }[] = []
    for (const a of boptAssignments as { bopts?: unknown }[]) {
      if (!a.bopts) continue
      const b = Array.isArray(a.bopts) ? a.bopts[0] : a.bopts
      if (b) result.push({ id: (b as { id: number }).id, name: (b as { name: string }).name })
    }
    return result
  }

  const deriveStatus = (taskStatus: unknown, assignments: unknown, submissions: unknown): 'not-picked' | 'in-progress' | 'on-hold' | 'completed' => {
    const subs = Array.isArray(submissions) ? submissions : []
    if (subs.length > 0 || taskStatus === 'completed') return 'completed'
    if (taskStatus === 'on_hold') return 'on-hold'
    if (taskStatus === 'in_progress') return 'in-progress'
    if (taskStatus === 'planned') return 'not-picked'
    const asns = Array.isArray(assignments) ? assignments as { status: string }[] : []
    if (asns.some(a => a.status === 'active')) return 'in-progress'
    return 'not-picked'
  }

  const calcWeight = (submissionProds: unknown, taskProds?: unknown): number | null => {
    const subList = Array.isArray(submissionProds) ? submissionProds as { quantity: number; product: unknown }[] : []
    if (subList.length > 0) {
      let w = 0
      subList.forEach(p => {
        const uw = Array.isArray(p.product)
          ? (p.product[0] as { unit_weight: number })?.unit_weight
          : (p.product as { unit_weight: number })?.unit_weight
        w += (uw || 0) * (p.quantity || 0)
      })
      return Math.round(w * 100) / 100
    }
    const tpList = Array.isArray(taskProds) ? taskProds as { actual_quantity: number | null; product: unknown }[] : []
    const loaded = tpList.filter((tp) => Number(tp.actual_quantity) > 0)
    if (loaded.length > 0) {
      let w = 0
      loaded.forEach(p => {
        const uw = Array.isArray(p.product)
          ? (p.product[0] as { unit_weight: number })?.unit_weight
          : (p.product as { unit_weight: number })?.unit_weight
        w += (uw || 0) * (Number(p.actual_quantity) || 0)
      })
      return Math.round(w * 100) / 100
    }
    return null
  }

  const baseFields = `
    id, description, loading_date, planned_start_time, planned_end_time, started_at, completed_at, bay_number, supervisor_id, status, task_type,
    users:supervisor_id ( id, name ),
    loading_task_assignments ( status, loader_id, loaders:loader_id ( id, name ) ),
    loading_task_bopt_assignments ( bopt_id, bopts:bopt_id ( id, name ) ),
    loading_task_products ( actual_quantity, product:product_id ( unit_weight ) ),
    loading_task_submissions (
      id, submit_time, remark,
      loading_task_submission_products ( quantity, product ( unit_weight ) )
    )
  `

  let doQ = supabase.from('loading_tasks').select(baseFields + ', do_master:do_id ( id, do_number, physical_do_number, vehicle_no ), loading_task_dos ( sort_order, do_master:do_id ( do_number, physical_do_number ) )').not('do_id', 'is', null)
  if (targetDate) doQ = doQ.eq('loading_date', targetDate)
  const { data: doTasks } = await doQ.order('created_at', { ascending: false })

  let simQ = supabase.from('loading_tasks').select(baseFields).is('do_id', null)
  if (targetDate) simQ = simQ.eq('loading_date', targetDate)
  const { data: simpleTasks } = await simQ.order('created_at', { ascending: false })

  const ops: AdminOperation[] = []

  for (const task of ((doTasks || []) as unknown as Record<string, unknown>[]) ) {
    const sup = extractSup(task.users)
    const doMaster = Array.isArray(task.do_master) ? task.do_master[0] : (task.do_master as Record<string, unknown> | null)
    const taskDosRaw = ((task.loading_task_dos as Array<{ sort_order?: number; do_master?: { do_number?: string; physical_do_number?: string | null } | Array<{ do_number?: string; physical_do_number?: string | null }> | null }> | null) ?? [])
      .slice()
      .sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0))
    const pickVisDo = (phys?: string | null, sys?: string | null) =>
      phys?.trim() || (sys && !sys.startsWith("DF-") ? sys : null)
    const allDoNums = taskDosRaw
      .map((r) => {
        const dm = Array.isArray(r.do_master) ? r.do_master[0] : r.do_master
        return pickVisDo(dm?.physical_do_number, dm?.do_number)
      })
      .filter((v): v is string => Boolean(v))
    const joinedDoNumber = allDoNums.length > 0 ? allDoNums.join(', ') : pickVisDo(doMaster?.physical_do_number as string | null, doMaster?.do_number as string | null)
    const submissions = (task.loading_task_submissions as Record<string, unknown>[] | null) || []
    const submissionProds = (submissions[0]?.loading_task_submission_products as unknown) ?? []
    const status = deriveStatus(task.status, task.loading_task_assignments, task.loading_task_submissions)
    const desc = task.description as string | null
    const isUnloading = task.task_type === 'unloading' || (typeof desc === 'string' && desc.startsWith('UNLOADING:'))
    ops.push({
      id: task.id as number,
      task_type: isUnloading ? 'unloading' : 'loading',
      vehicle_no: (doMaster?.vehicle_no as string) || 'N/A',
      supervisor_name: sup.name,
      supervisor_id: sup.id,
      bay_no: task.bay_number as string | null,
      status,
      loading_task_id: task.id as number,
      do_number: joinedDoNumber,
      weight: calcWeight(submissionProds, task.loading_task_products),
      start_time: (task.planned_start_time as string | null) || (task.started_at as string | null),
      end_time: (task.planned_end_time as string | null) || (task.completed_at as string | null),
      loading_date: task.loading_date as string | null,
      loaders: extractLoaders(task.loading_task_assignments),
      bopts: extractBopts(task.loading_task_bopt_assignments),
    })
  }

  for (const task of (simpleTasks || []) as Record<string, unknown>[]) {
    const desc = task.description as string | null
    const isUnloading = typeof desc === 'string' && desc.startsWith('UNLOADING:')
    const vehicleRaw = isUnloading ? (desc as string).replace(/^UNLOADING:/, '') : desc
    const sup = extractSup(task.users)
    const submissions = (task.loading_task_submissions as Record<string, unknown>[] | null) || []
    const submissionProds = (submissions[0]?.loading_task_submission_products as unknown) ?? []
    const status = deriveStatus(task.status, task.loading_task_assignments, task.loading_task_submissions)
    ops.push({
      id: task.id as number,
      task_type: isUnloading ? 'unloading' : 'loading',
      vehicle_no: vehicleRaw || 'N/A',
      supervisor_name: sup.name,
      supervisor_id: sup.id,
      bay_no: task.bay_number as string | null,
      status,
      loading_task_id: task.id as number,
      do_number: null,
      weight: calcWeight(submissionProds, task.loading_task_products),
      start_time: (task.planned_start_time as string | null) || (task.started_at as string | null),
      end_time: (task.planned_end_time as string | null) || (task.completed_at as string | null),
      loading_date: task.loading_date as string | null,
      loaders: extractLoaders(task.loading_task_assignments),
      bopts: extractBopts(task.loading_task_bopt_assignments),
    })
  }

  return ops
}

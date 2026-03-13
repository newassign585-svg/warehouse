import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import type {
  SupabaseLoadingTaskResponse,
  SupabaseNotificationResponse,
  // SupabaseDoMasterResponse,
} from "../types/database-schema"
import { normalizeSupabaseRelation, normalizeSupabaseArray } from "../types/database-schema"

export type SupervisorTaskData = {
  id: number
  supervisorName: string
  supervisorId: number
  bay: string
  expectedTonnage: number
  completedTonnage: number
  currentVehicle: string
  currentDoNumber: string
  clientName: string
  status: "active" | "completed" | "pending"
  eta: string | null
  nextTruck: string | null
  nextDoNumber: string | null
  progress: number
  activeLoaders: number
  totalLoaders: number
  loadingStartTime: string | null
  lastActivity: string | null
  // New fields for grouped data
  totalTasks: number
  activeTasks: number
  completedTasks: number
  pendingTasks: number
  // Multiple vehicles data
  allActiveVehicles: Array<{
    vehicleNo: string
    doNumber: string
    status: "active" | "completed" | "pending"
    progress: number
    clientName: string
    eta: string | null
    bayNo: string | null
    loaderNames: string[]
  }>
}

export async function fetchSupervisorDashboardData(selectedDate: string): Promise<SupervisorTaskData[]> {
  const supabase = createClientComponentClient()

  try {
    // Fetch loading tasks with related data for the selected date
    const { data: loadingTasks, error: tasksError } = await supabase
      .from("loading_tasks")
      .select(`
        id,
        bay_number,
        planned_start_time,
        planned_end_time,
        created_at,
        is_active,
        loading_date,
        supervisor_id,
        users!loading_tasks_supervisor_id_fkey (
          id,
          name
        ),
        do_master!loading_tasks_do_id_fkey (
          id,
          do_number,
          vehicle_no,
          client (
            name
          ),
          do_master_products (
            quantity,
            product (
              unit_weight
            )
          )
        ),
        loading_task_assignments!inner (
          id,
          status,
          loader_id,
          assigned_at,
          loaders (
            id,
            name,
            status
          )
        ),
        loading_task_submissions (
          id,
          submit_time,
          loading_task_submission_products (
            quantity,
            product (
              unit_weight
            )
          )
        ),
        loader_contributions (
          quantity_loaded,
          recorded_at,
          product (
            unit_weight
          )
        )
      `)
      .eq("loading_date", selectedDate)
      .eq("is_active", true)

    if (tasksError) {
      console.error("Error fetching supervisor tasks:", tasksError)
      return []
    }

    if (!loadingTasks?.length) {
      return []
    }

    const typedLoadingTasks = loadingTasks as SupabaseLoadingTaskResponse[]

    // Fetch pending tasks (assigned but not picked) from notifications
    const supervisorIds = typedLoadingTasks.map((task) => task.supervisor_id).filter((id): id is number => id !== null)

    const { data: pendingNotifications, error: pendingError } = await supabase
      .from("notifications")
      .select(`
        id,
        user_id,
        do_id,
        is_read,
        do_master (
          id,
          do_number,
          vehicle_no,
          client (
            name
          )
        )
      `)
      .in("user_id", supervisorIds)
      .eq("is_read", false)

    if (pendingError) {
      console.error("Error fetching pending notifications:", pendingError)
    }

    const typedPendingNotifications = pendingNotifications as SupabaseNotificationResponse[] | null

    // Get next pending DOs for each supervisor
    const { error: nextDOsError } = await supabase
      .from("do_master")
      .select(`
        id,
        do_number,
        vehicle_no,
        client (
          name
        ),
        loading_tasks (
          supervisor_id,
          is_active
        )
      `)
      .eq("is_assigned", true)
      .is("loading_tasks.id", null) // DOs that don't have loading tasks yet
      .order("created_at", { ascending: true })

    if (nextDOsError) {
      console.error("Error fetching next DOs:", nextDOsError)
    }

    // const typedNextDOs = nextDOs as SupabaseDoMasterResponse[] | null

    // Group tasks by supervisor
    const supervisorGroups = new Map<number, SupabaseLoadingTaskResponse[]>()

    typedLoadingTasks.forEach((task) => {
      const supervisorId = task.supervisor_id
      if (!supervisorId) return

      if (!supervisorGroups.has(supervisorId)) {
        supervisorGroups.set(supervisorId, [])
      }
      supervisorGroups.get(supervisorId)!.push(task)
    })

    // Process grouped data - One card per supervisor with all active vehicles
    const supervisorData: SupervisorTaskData[] = Array.from(supervisorGroups.entries()).map(([supervisorId, tasks]) => {
      const supervisor = normalizeSupabaseRelation(tasks[0]?.users)

      // Calculate aggregated statistics across all tasks for this supervisor
      let activeTasks = 0
      let completedTasks = 0

      tasks.forEach((task) => {
        const taskAssignments = normalizeSupabaseArray(task.loading_task_assignments)
        const taskSubmissions = normalizeSupabaseArray(task.loading_task_submissions)

        // Count task status
        if (taskSubmissions.length > 0) {
          completedTasks++
        } else if (taskAssignments.some((a) => a?.status === "active")) {
          activeTasks++
        }
      })

      // Get all active tasks (assigned to loaders and in progress)
      const activeTasks_list = tasks.filter((task) => {
        const assignments = normalizeSupabaseArray(task.loading_task_assignments)
        const submissions = normalizeSupabaseArray(task.loading_task_submissions)
        return submissions.length === 0 && assignments.some((a) => a?.status === "active")
      })

      // Get the primary task (most recent active or first task)
      const primaryTask = activeTasks_list.length > 0 ? activeTasks_list[0] : tasks[0]

      // Collect all active vehicles data
      const allActiveVehicles = activeTasks_list.map((task) => {
        const doMaster = normalizeSupabaseRelation(task?.do_master)
        const assignments = normalizeSupabaseArray(task?.loading_task_assignments)
        const submissions = normalizeSupabaseArray(task?.loading_task_submissions)
        const contributions = normalizeSupabaseArray(task?.loader_contributions)
        const client = normalizeSupabaseRelation(doMaster?.client)

        // Calculate expected tonnage for this task
        const doMasterProducts = normalizeSupabaseArray(doMaster?.do_master_products)
        const expectedTonnage = doMasterProducts.reduce((total, product) => {
          const productData = normalizeSupabaseRelation(product?.product)
          const quantity = product?.quantity || 0
          const unitWeight = productData?.unit_weight || 0
          return total + quantity * unitWeight / 1000
        }, 0)

        // Calculate completed tonnage for this task
        let completedTonnage = 0
        if (submissions.length > 0) {
          completedTonnage = submissions.reduce((total, submission) => {
            const submissionProducts = normalizeSupabaseArray(submission?.loading_task_submission_products)
            return (
              total +
              submissionProducts.reduce((subTotal, product) => {
                const productData = normalizeSupabaseRelation(product?.product)
                const quantity = product?.quantity || 0
                const unitWeight = productData?.unit_weight || 0
                return subTotal + quantity * unitWeight / 1000
              }, 0)
            )
          }, 0)
        } else {
          completedTonnage = contributions.reduce((total, contribution) => {
            const productData = normalizeSupabaseRelation(contribution?.product)
            const quantityLoaded = contribution?.quantity_loaded || 0
            const unitWeight = productData?.unit_weight || 0
            return total + quantityLoaded * unitWeight
          }, 0)
        }

        const progress = expectedTonnage > 0 ? Math.round((completedTonnage / expectedTonnage) * 100) : 0

        // Determine status for this specific task
        let status: "active" | "completed" | "pending" = "pending"
        if (submissions.length > 0) {
          status = "completed"
        } else if (assignments.some((a) => a?.status === "active")) {
          status = "active"
        }

        // Calculate individual ETC for this vehicle
        let vehicleEta: string | null = null
        if (status === "active" && progress > 0 && progress < 100) {
          const startTime = task.planned_start_time
            ? new Date(task.planned_start_time)
            : new Date(task.created_at || Date.now())
          const currentTime = new Date()
          const elapsedHours = (currentTime.getTime() - startTime.getTime()) / (1000 * 60 * 60)

          if (elapsedHours > 0) {
            const remainingProgress = 100 - progress
            const estimatedRemainingHours = (elapsedHours * remainingProgress) / progress
            const etaTime = new Date(currentTime.getTime() + estimatedRemainingHours * 60 * 60 * 1000)
            vehicleEta = etaTime.toLocaleTimeString("en-US", {
              hour: "2-digit",
              minute: "2-digit",
              hour12: true,
            })
          }
        }

        const loaderNames: string[] = assignments
          .map((a) => {
            const loader = normalizeSupabaseRelation(a?.loaders)
            return loader?.name as string | undefined
          })
          .filter((n): n is string => Boolean(n))

        return {
          vehicleNo: doMaster?.vehicle_no || "N/A",
          doNumber: doMaster?.do_number || "N/A",
          status,
          progress,
          clientName: client?.name || "N/A",
          eta: vehicleEta,
          bayNo: task.bay_number || null,
          loaderNames
        }
      })

      // Use primary task for main card data
      const doMaster = normalizeSupabaseRelation(primaryTask?.do_master)
      // const assignments = normalizeSupabaseArray(primaryTask?.loading_task_assignments)
      // const submissions = normalizeSupabaseArray(primaryTask?.loading_task_submissions)
      // const contributions = normalizeSupabaseArray(primaryTask?.loader_contributions)

      // Calculate aggregated expected and completed tonnage across all tasks
      let totalExpectedTonnage = 0
      let totalCompletedTonnage = 0

      tasks.forEach((task) => {
        const taskDoMaster = normalizeSupabaseRelation(task?.do_master)
        const taskSubmissions = normalizeSupabaseArray(task?.loading_task_submissions)
        const taskContributions = normalizeSupabaseArray(task?.loader_contributions)

        const taskDoMasterProducts = normalizeSupabaseArray(taskDoMaster?.do_master_products)
        const taskExpectedTonnage = taskDoMasterProducts.reduce((total, product) => {
          const productData = normalizeSupabaseRelation(product?.product)
          const quantity = product?.quantity || 0
          const unitWeight = productData?.unit_weight || 0
          return total + quantity * unitWeight / 1000
        }, 0)

        totalExpectedTonnage += taskExpectedTonnage

        // Calculate completed tonnage for this task
        if (taskSubmissions.length > 0) {
          totalCompletedTonnage += taskSubmissions.reduce((total, submission) => {
            const submissionProducts = normalizeSupabaseArray(submission?.loading_task_submission_products)
            return (
              total +
              submissionProducts.reduce((subTotal, product) => {
                const productData = normalizeSupabaseRelation(product?.product)
                const quantity = product?.quantity || 0
                const unitWeight = productData?.unit_weight || 0
                return subTotal + quantity * unitWeight / 1000
              }, 0)
            )
          }, 0)
        } else {
          totalCompletedTonnage += taskContributions.reduce((total, contribution) => {
            const productData = normalizeSupabaseRelation(contribution?.product)
            const quantityLoaded = contribution?.quantity_loaded || 0
            const unitWeight = productData?.unit_weight || 0
            return total + quantityLoaded * unitWeight
          }, 0)
        }
      })

      const overallProgress = totalExpectedTonnage > 0 ? Math.round((totalCompletedTonnage / totalExpectedTonnage) * 100) : 0

      // Determine overall status
      let overallStatus: "active" | "completed" | "pending" = "pending"
      if (activeTasks > 0) {
        overallStatus = "active"
      } else if (completedTasks > 0) {
        overallStatus = "completed"
      }

      // Count active loaders across all tasks
      const allActiveLoaders = tasks.reduce((count, task) => {
        const taskAssignments = normalizeSupabaseArray(task.loading_task_assignments)
        return count + taskAssignments.filter((a) => {
          const loaderData = normalizeSupabaseRelation(a?.loaders)
          return a?.status === "active" && loaderData?.status === "busy"
        }).length
      }, 0)

      const allTotalLoaders = tasks.reduce((count, task) => {
        const taskAssignments = normalizeSupabaseArray(task.loading_task_assignments)
        return count + taskAssignments.length
      }, 0)

      // Calculate ETC based on overall progress
      let eta: string | null = null
      if (overallStatus === "active" && overallProgress > 0 && overallProgress < 100) {
        const startTime = primaryTask.planned_start_time
          ? new Date(primaryTask.planned_start_time)
          : new Date(primaryTask.created_at || Date.now())
        const currentTime = new Date()
        const elapsedHours = (currentTime.getTime() - startTime.getTime()) / (1000 * 60 * 60)

        if (elapsedHours > 0) {
          const remainingProgress = 100 - overallProgress
          const estimatedRemainingHours = (elapsedHours * remainingProgress) / overallProgress
          const etaTime = new Date(currentTime.getTime() + estimatedRemainingHours * 60 * 60 * 1000)
          eta = etaTime.toLocaleTimeString("en-US", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
          })
        }
      }

      // Find next truck for this supervisor - vehicles that are assigned but not picked (from notifications)
      let nextTruck: string | null = null
      let nextDoNumber: string | null = null

      if (typedPendingNotifications && supervisor?.id) {
        // Get the first pending notification for this supervisor
        const pendingNotif = typedPendingNotifications.find((notif) => notif.user_id === supervisorId)
        if (pendingNotif?.do_master) {
          const doMaster = normalizeSupabaseRelation(pendingNotif.do_master)
          nextTruck = doMaster?.vehicle_no || null
          nextDoNumber = doMaster?.do_number || null
        }
      }

      // Get last activity time across all tasks
      const allContributions = tasks
        .flatMap((task) => normalizeSupabaseArray(task.loader_contributions))
        .filter((contribution): contribution is NonNullable<typeof contribution> => contribution != null)

      const lastActivity =
        allContributions.length > 0
          ? allContributions
            .sort((a, b) => {
              const aTime = new Date(a.recorded_at || "").getTime()
              const bTime = new Date(b.recorded_at || "").getTime()
              return bTime - aTime
            })
            .find((contribution) => contribution.recorded_at)?.recorded_at || null
          : null

      // Count pending tasks from notifications
      const pendingCount = typedPendingNotifications?.filter((notif) => notif.user_id === supervisorId).length || 0

      const client = normalizeSupabaseRelation(doMaster?.client)

      return {
        id: primaryTask.id || 0,
        supervisorName: supervisor?.name || "Unknown Supervisor",
        supervisorId: supervisor?.id || 0,
        bay: primaryTask.bay_number || "N/A",
        expectedTonnage: Math.round(totalExpectedTonnage * 100) / 100,
        completedTonnage: Math.round(totalCompletedTonnage * 100) / 100,
        currentVehicle: doMaster?.vehicle_no || "N/A",
        currentDoNumber: doMaster?.do_number || "N/A",
        clientName: client?.name || "N/A",
        status: overallStatus,
        eta,
        nextTruck,
        nextDoNumber,
        progress: overallProgress,
        activeLoaders: allActiveLoaders,
        totalLoaders: allTotalLoaders,
        loadingStartTime: primaryTask.planned_start_time || primaryTask.created_at,
        lastActivity,
        // Aggregated fields for this supervisor
        totalTasks: tasks.length,
        activeTasks,
        completedTasks,
        pendingTasks: pendingCount,
        // All active vehicles
        allActiveVehicles
      }
    })

    return supervisorData
  } catch (error) {
    console.error("Error in fetchSupervisorDashboardData:", error)
    return []
  }
}
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import type {
  SupabaseLoadingTaskResponse,
  // SupabaseDoMasterResponse,
  // SupabaseRelation,
} from "../types/database-schema"
import { normalizeSupabaseRelation, normalizeSupabaseArray } from "../types/database-schema"
import type {
  BayTaskData,
  BayLoadingTaskInfo,
  BayLoaderInfo,
  BayDODetails,
  BayProductInfo,
  BayStatsOverview,
  TaskStatus,
  LoaderStatus,
} from "../types/bay-types"

export async function fetchBayDashboardData(selectedDate: string): Promise<BayTaskData[]> {
  const supabase = createClientComponentClient()

  try {
    // Fetch all loading tasks with bay information for the selected date
    const { data: loadingTasks, error: tasksError } = await supabase
      .from("loading_tasks")
      .select(`
        id,
        bay_number,
        loading_date,
        planned_start_time,
        planned_end_time,
        created_at,
        is_active,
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
              id,
              name,
              unit_weight,
              unit
            )
          )
        ),
        loading_task_assignments (
          id,
          status,
          loader_id,
          assigned_at,
          loaders (
            id,
            name,
            status,
            is_active,
            current_task_id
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
          ),
          loader_id,
          loaders (
            id,
            name,
            status
          )
        )
      `)
      .eq("loading_date", selectedDate)
      .order("created_at", { ascending: false })

    if (tasksError) {
      console.error("Error fetching bay tasks:", tasksError)
      return []
    }

    console.log("🔍 Found loading tasks:", loadingTasks?.length || 0)

    // Fetch unassigned DOs that could be next trucks
    const { data: unassignedDOs, error: unassignedError } = await supabase
      .from("do_master")
      .select(`
        id,
        do_number,
        vehicle_no,
        client (name),
        created_at
      `)
      .eq("is_assigned", true)
      .is("loading_tasks.id", null) // DOs that don't have loading tasks yet
      .order("created_at", { ascending: true })
      .limit(20) // Limit to avoid too many results

    if (unassignedError) {
      console.error("Error fetching unassigned DOs:", unassignedError)
    }

    console.log("🚛 Found unassigned DOs for next trucks:", unassignedDOs?.length || 0)

    if (!loadingTasks?.length) {
      console.log("⚠️ No loading tasks found for date:", selectedDate)
      return []
    }

    const typedLoadingTasks = loadingTasks as SupabaseLoadingTaskResponse[]
    console.log("📋 Processing loading tasks for bay grouping:", typedLoadingTasks.length)

    // Group tasks by bay
    const bayGroups = new Map<string, SupabaseLoadingTaskResponse[]>()

    typedLoadingTasks.forEach((task) => {
      const bayNumber = task.bay_number || "Unassigned"
      console.log(`🏭 Task ${task.id} assigned to bay: ${bayNumber}`)

      if (!bayGroups.has(bayNumber)) {
        bayGroups.set(bayNumber, [])
      }
      bayGroups.get(bayNumber)!.push(task)
    })

    console.log("🔢 Bay groups created:", Array.from(bayGroups.keys()))

    // Process each bay's data
    const bayData: BayTaskData[] = Array.from(bayGroups.entries()).map(([bayNumber, tasks]) => {
      let totalTonnagePlanned = 0
      let totalTonnageCompleted = 0
      let activeTasks = 0
      let completedTasks = 0
      let pendingTasks = 0
      const allTasksInfo: BayLoadingTaskInfo[] = []
      let lastActivity: string | null = null
      let nextTruck: string | null = null
      let nextDoNumber: string | null = null

      // Find the most recent active task for current display
      let currentTask: BayLoadingTaskInfo | null = null
      let activeTaskFound = false

      tasks.forEach((task) => {
        const doMaster = normalizeSupabaseRelation(task.do_master)
        const supervisor = normalizeSupabaseRelation(task.users)
        const assignments = normalizeSupabaseArray(task.loading_task_assignments)
        const submissions = normalizeSupabaseArray(task.loading_task_submissions)
        const contributions = normalizeSupabaseArray(task.loader_contributions)

        // Calculate planned tonnage from DO products
        const doMasterProducts = normalizeSupabaseArray(doMaster?.do_master_products)
        const taskPlannedTonnage = doMasterProducts.reduce((total, product) => {
          const productData = normalizeSupabaseRelation(product?.product)
          const quantity = product?.quantity || 0
          const unitWeight = productData?.unit_weight || 0
          return total + quantity * unitWeight / 1000
        }, 0)

        totalTonnagePlanned += taskPlannedTonnage

        // Calculate completed tonnage
        let taskCompletedTonnage = 0
        if (submissions.length > 0) {
          taskCompletedTonnage = submissions.reduce((total, submission) => {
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
          taskCompletedTonnage = contributions.reduce((total, contribution) => {
            const productData = normalizeSupabaseRelation(contribution?.product)
            const quantityLoaded = contribution?.quantity_loaded || 0
            const unitWeight = productData?.unit_weight || 0
            return total + quantityLoaded * unitWeight / 1000
          }, 0)
        }

        totalTonnageCompleted += taskCompletedTonnage

        // Determine task status
        let taskStatus: TaskStatus = "pending"
        if (submissions.length > 0) {
          taskStatus = "completed"
          completedTasks++
        } else if (assignments.some((a) => a?.status === "active")) {
          taskStatus = "in_progress"
          activeTasks++
        } else {
          pendingTasks++
        }

        // Get assigned loaders for this task
        const assignedLoaders: BayLoaderInfo[] = assignments
          .filter((assignment) => assignment?.status === "active")
          .map((assignment) => {
            const loader = normalizeSupabaseRelation(assignment?.loaders)
            return {
              id: loader?.id || 0,
              name: loader?.name || "Unknown",
              status: (loader?.status as LoaderStatus) || "offline",
              current_task_id: loader?.current_task_id || null,
              is_active: loader?.is_active || false,
            }
          })

        const activeLoadersCount = assignedLoaders.filter((loader) => loader.status === "busy").length

        // Calculate progress
        const progress = taskPlannedTonnage > 0 ? Math.round((taskCompletedTonnage / taskPlannedTonnage) * 100) : 0

        // Calculate ETC
        let eta: string | null = null
        if (taskStatus === "in_progress" && progress > 0 && progress < 100) {
          const startTime = task.planned_start_time ? new Date(task.planned_start_time) : new Date(task.created_at || Date.now())
          const currentTime = new Date()
          const elapsedHours = (currentTime.getTime() - startTime.getTime()) / (1000 * 60 * 60)

          if (elapsedHours > 0) {
            const remainingProgress = 100 - progress
            const estimatedRemainingHours = (elapsedHours * remainingProgress) / progress
            const etaTime = new Date(currentTime.getTime() + estimatedRemainingHours * 60 * 60 * 1000)
            eta = etaTime.toLocaleTimeString("en-US", {
              hour: "2-digit",
              minute: "2-digit",
              hour12: true,
            })
          }
        }

        // Get last activity time
        const taskLastActivity = contributions
          .filter((c) => c?.recorded_at)
          .sort((a, b) => {
            const aTime = new Date(a?.recorded_at || "").getTime()
            const bTime = new Date(b?.recorded_at || "").getTime()
            return bTime - aTime
          })[0]?.recorded_at || null

        if (taskLastActivity && (!lastActivity || new Date(taskLastActivity) > new Date(lastActivity))) {
          lastActivity = taskLastActivity
        }

        // Create task info
        const taskInfo: BayLoadingTaskInfo = {
          id: task.id,
          loading_date: task.loading_date,
          planned_start_time: task.planned_start_time,
          planned_end_time: task.planned_end_time,
          is_active: task.is_active,
          supervisor_id: task.supervisor_id,
          supervisor_name: supervisor?.name || null,
          do_id: doMaster?.id || null,
          do_number: doMaster?.do_number || null,
          vehicle_no: doMaster?.vehicle_no || null,
          client_name: normalizeSupabaseRelation(doMaster?.client)?.name || null,
          total_tonnage: Math.round(taskPlannedTonnage * 100) / 100,
          completed_tonnage: Math.round(taskCompletedTonnage * 100) / 100,
          progress,
          status: taskStatus,
          assigned_loaders: assignedLoaders,
          active_loaders_count: activeLoadersCount,
          loading_start_time: task.planned_start_time || task.created_at,
          last_activity: taskLastActivity,
          eta,
        }

        allTasksInfo.push(taskInfo)

        // Set current task (prioritize active tasks, then most recent)
        if (taskStatus === "in_progress" && !activeTaskFound) {
          currentTask = taskInfo
          activeTaskFound = true
        } else if (!currentTask || (!activeTaskFound && new Date(task.created_at || 0) > new Date(currentTask.loading_start_time || 0))) {
          currentTask = taskInfo
        }

        // Find next truck (next pending task)
        if (taskStatus === "pending" && !nextTruck) {
          nextTruck = doMaster?.vehicle_no || null
          nextDoNumber = doMaster?.do_number || null
        }
      })

      // If no next truck found in pending tasks, check unassigned DOs
      if (!nextTruck && unassignedDOs && unassignedDOs.length > 0) {
        // For now, assign first unassigned DO to first bay that doesn't have a next truck
        // In a real system, you might have more sophisticated bay assignment logic
        const firstUnassigned = unassignedDOs[0]
        nextTruck = firstUnassigned.vehicle_no || null
        nextDoNumber = firstUnassigned.do_number || null
        console.log(`🎯 Assigned next truck ${nextTruck} to bay ${bayNumber}`)
      }

      // Calculate overall progress
      const overallProgress = totalTonnagePlanned > 0 ? Math.round((totalTonnageCompleted / totalTonnagePlanned) * 100) : 0

      // Calculate utilization rate (percentage of time bay is active)
      const utilizationRate = tasks.length > 0 ? Math.round((activeTasks / tasks.length) * 100) : 0

      // Calculate average loading time
      const completedTasksWithTimes = allTasksInfo.filter((task) => task.status === "completed" && task.planned_start_time && task.last_activity)
      let avgLoadingTime: number | null = null
      if (completedTasksWithTimes.length > 0) {
        const totalLoadingTime = completedTasksWithTimes.reduce((total, task) => {
          const start = new Date(task.planned_start_time!).getTime()
          const end = new Date(task.last_activity!).getTime()
          return total + (end - start) / (1000 * 60 * 60) // Convert to hours
        }, 0)
        avgLoadingTime = Math.round((totalLoadingTime / completedTasksWithTimes.length) * 100) / 100
      }

      return {
        id: bayNumber,
        bay_number: bayNumber,
        is_active: activeTasks > 0,
        current_task: currentTask,
        total_tasks: tasks.length,
        active_tasks: activeTasks,
        completed_tasks: completedTasks,
        pending_tasks: pendingTasks,
        total_tonnage_planned: Math.round(totalTonnagePlanned * 100) / 100,
        total_tonnage_completed: Math.round(totalTonnageCompleted * 100) / 100,
        overall_progress: overallProgress,
        trucks_in_queue: pendingTasks,
        next_truck: nextTruck,
        next_do_number: nextDoNumber,
        last_activity: lastActivity,
        all_tasks: allTasksInfo,
        utilization_rate: utilizationRate,
        avg_loading_time: avgLoadingTime,
      }
    })

    // Sort by bay number
    return bayData.sort((a, b) => a.bay_number.localeCompare(b.bay_number))
  } catch (error) {
    console.error("Error in fetchBayDashboardData:", error)
    return []
  }
}

export async function fetchBayDetails(bayNumber: string, selectedDate: string): Promise<BayDODetails[]> {
  const supabase = createClientComponentClient()

  try {
    const { data: loadingTasks, error } = await supabase
      .from("loading_tasks")
      .select(`
        id,
        loading_date,
        planned_start_time,
        planned_end_time,
        supervisor_id,
        users!loading_tasks_supervisor_id_fkey (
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
            id,
            quantity,
            product (
              id,
              name,
              unit_weight,
              unit
            )
          )
        ),
        loading_task_assignments (
          status,
          loaders (
            name,
            status
          )
        ),
        loading_task_submissions (
          submit_time,
          loading_task_submission_products (
            quantity,
            product (
              id,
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
      .eq("bay_number", bayNumber)
      .eq("loading_date", selectedDate)
      .order("created_at", { ascending: false })

    if (error) {
      console.error("Error fetching bay details:", error)
      return []
    }

    if (!loadingTasks?.length) {
      return []
    }

    const typedLoadingTasks = loadingTasks as SupabaseLoadingTaskResponse[]

    return typedLoadingTasks.map((task) => {
      const doMaster = normalizeSupabaseRelation(task.do_master)
      const supervisor = normalizeSupabaseRelation(task.users)
      const assignments = normalizeSupabaseArray(task.loading_task_assignments)
      const submissions = normalizeSupabaseArray(task.loading_task_submissions)
      const contributions = normalizeSupabaseArray(task.loader_contributions)

      // Calculate tonnage and status
      const doMasterProducts = normalizeSupabaseArray(doMaster?.do_master_products)
      const tonnagePlanned = doMasterProducts.reduce((total, product) => {
        const productData = normalizeSupabaseRelation(product?.product)
        const quantity = product?.quantity || 0
        const unitWeight = productData?.unit_weight || 0
        return total + quantity * unitWeight / 1000
      }, 0)

      let tonnageCompleted = 0
      let status: TaskStatus = "pending"

      if (submissions.length > 0) {
        status = "completed"
        tonnageCompleted = submissions.reduce((total, submission) => {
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
      } else if (assignments.some((a) => a?.status === "active")) {
        status = "in_progress"
        tonnageCompleted = contributions.reduce((total, contribution) => {
          const productData = normalizeSupabaseRelation(contribution?.product)
          const quantityLoaded = contribution?.quantity_loaded || 0
          const unitWeight = productData?.unit_weight || 0
          return total + quantityLoaded * unitWeight / 1000
        }, 0)
      }

      const progress = tonnagePlanned > 0 ? Math.round((tonnageCompleted / tonnagePlanned) * 100) : 0

      // Process products
      const products: BayProductInfo[] = doMasterProducts.map((product) => {
        const productData = normalizeSupabaseRelation(product?.product)
        const plannedQuantity = product?.quantity || 0

        // Get completed quantity for this product
        let completedQuantity = 0
        if (submissions.length > 0) {
          const submissionProducts = submissions
            .flatMap((s) => normalizeSupabaseArray(s?.loading_task_submission_products))
            .filter((p) => {
              const pData = normalizeSupabaseRelation(p?.product)
              return pData?.id === productData?.id
            })
          completedQuantity = submissionProducts.reduce((total, p) => total + (p?.quantity || 0), 0)
        } else {
          const productContributions = contributions.filter((c) => {
            const pData = normalizeSupabaseRelation(c?.product)
            return pData && productData && (pData as unknown as { id: number }).id === productData.id
          })
          completedQuantity = productContributions.reduce((total, c) => total + (c?.quantity_loaded || 0), 0)
        }

        const productProgress = plannedQuantity > 0 ? Math.round((completedQuantity / plannedQuantity) * 100) : 0

        return {
          id: productData?.id || 0,
          name: productData?.name || "Unknown Product",
          planned_quantity: plannedQuantity,
          completed_quantity: completedQuantity,
          unit_weight: productData?.unit_weight || null,
          unit: productData?.unit || null,
          progress: productProgress,
        }
      })

      // Count loaders and extract names
      const assignedLoadersCount = assignments.filter((a) => a?.status === "active").length
      const activeLoadersCount = assignments.filter((a) => {
        const loader = normalizeSupabaseRelation(a?.loaders)
        return a?.status === "active" && loader?.status === "busy"
      }).length
      const loaderNames: string[] = assignments
        .filter((a) => a?.status === "active")
        .map((a) => normalizeSupabaseRelation(a?.loaders)?.name || "Unknown Loader")
        .filter(name => name !== "Unknown Loader") // Filter out unknown names

      // Calculate estimated completion
      let estimatedCompletion: string | null = null
      if (status === "in_progress" && progress > 0 && progress < 100) {
        const startTime = task.planned_start_time ? new Date(task.planned_start_time) : new Date()
        const currentTime = new Date()
        const elapsedHours = (currentTime.getTime() - startTime.getTime()) / (1000 * 60 * 60)

        if (elapsedHours > 0) {
          const remainingProgress = 100 - progress
          const estimatedRemainingHours = (elapsedHours * remainingProgress) / progress
          const completionTime = new Date(currentTime.getTime() + estimatedRemainingHours * 60 * 60 * 1000)
          estimatedCompletion = completionTime.toLocaleTimeString("en-US", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
          })
        }
      }

      // Get last activity
      const lastActivity = contributions
        .filter((c) => c?.recorded_at)
        .sort((a, b) => {
          const aTime = new Date(a?.recorded_at || "").getTime()
          const bTime = new Date(b?.recorded_at || "").getTime()
          return bTime - aTime
        })[0]?.recorded_at || null

      return {
        id: task.id,
        do_number: doMaster?.do_number || "N/A",
        vehicle_no: doMaster?.vehicle_no || null,
        client_name: normalizeSupabaseRelation(doMaster?.client)?.name || null,
        supervisor_name: supervisor?.name || null,
        status,
        tonnage_planned: Math.round(tonnagePlanned * 100) / 100,
        tonnage_completed: Math.round(tonnageCompleted * 100) / 100,
        progress,
        assigned_loaders: assignedLoadersCount,
        active_loaders: activeLoadersCount,
        loader_names: loaderNames.length > 0 ? loaderNames : null, // Populate loader names
        loading_start_time: task.planned_start_time,
        estimated_completion: estimatedCompletion,
        last_activity: lastActivity,
        products,
      }
    })
  } catch (error) {
    console.error("Error in fetchBayDetails:", error)
    return []
  }
}

export async function fetchBayStatsOverview(bayNumber: string, selectedDate: string): Promise<BayStatsOverview | null> {
  const supabase = createClientComponentClient()

  try {
    const { data: tasks, error } = await supabase
      .from("loading_tasks")
      .select(`
        id,
        planned_start_time,
        planned_end_time,
        loading_task_submissions (
          submit_time
        ),
        loader_contributions (
          recorded_at
        )
      `)
      .eq("bay_number", bayNumber)
      .eq("loading_date", selectedDate)

    if (error) {
      console.error("Error fetching bay stats:", error)
      return null
    }

    const bayData = await fetchBayDashboardData(selectedDate)
    const bayInfo = bayData.find((bay) => bay.bay_number === bayNumber)

    if (!bayInfo) {
      return null
    }

    // Calculate additional metrics
    const completedTasksWithTimes = tasks?.filter((task) => {
      const submissions = task.loading_task_submissions as { submit_time: string }[]
      return submissions && submissions.length > 0
    }) || []

    let avgTaskCompletionTime: number | null = null
    if (completedTasksWithTimes.length > 0) {
      const totalCompletionTime = completedTasksWithTimes.reduce((total, task) => {
        const start = new Date(task.planned_start_time || "").getTime()
        const submissions = task.loading_task_submissions as { submit_time: string }[]
        const end = new Date(submissions[0].submit_time).getTime()
        return total + (end - start) / (1000 * 60 * 60) // Convert to hours
      }, 0)
      avgTaskCompletionTime = Math.round((totalCompletionTime / completedTasksWithTimes.length) * 100) / 100
    }

    // Calculate peak utilization time (hour with most activity)
    let peakUtilizationTime: string | null = null
    if (tasks?.length) {
      const hourlyActivity: Record<string, number> = {}

      tasks.forEach((task) => {
        const contributions = (task.loader_contributions as { recorded_at: string }[]) || []
        contributions.forEach((contribution) => {
          if (contribution.recorded_at) {
            const hour = new Date(contribution.recorded_at).getHours()
            const hourKey = `${hour}:00`
            hourlyActivity[hourKey] = (hourlyActivity[hourKey] || 0) + 1
          }
        })
      })
      const peakHour = Object.entries(hourlyActivity).reduce((max, [hour, count]) => count > max.count ? { hour, count } : max, { hour: "", count: 0 })
      peakUtilizationTime = peakHour.hour || null
    }

    const efficiency = bayInfo.total_tonnage_planned > 0 ? Math.round((bayInfo.total_tonnage_completed / bayInfo.total_tonnage_planned) * 100) : 0
    const currentUtilization = bayInfo.active_tasks > 0 ? 100 : 0

    return {
      bay_number: bayNumber,
      total_tasks_today: bayInfo.total_tasks,
      completed_tasks_today: bayInfo.completed_tasks,
      active_tasks_now: bayInfo.active_tasks,
      total_tonnage_planned: bayInfo.total_tonnage_planned,
      total_tonnage_completed: bayInfo.total_tonnage_completed,
      overall_efficiency: efficiency,
      avg_task_completion_time: avgTaskCompletionTime,
      peak_utilization_time: peakUtilizationTime,
      current_utilization: currentUtilization,
    }
  } catch (error) {
    console.error("Error in fetchBayStatsOverview:", error)
    return null
  }
}
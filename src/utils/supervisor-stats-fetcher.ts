import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import dayjs from "dayjs"
import type { Database } from "../types/loading-table-types"

// Database relation types
interface ClientRelation {
  name: string
}

interface ProductRelation {
  id: number
  name: string
  unit: string
  unit_weight: number
}

interface DOProductEntry {
  quantity: number
  product_id: number
  product: ProductRelation | ProductRelation[] | null
}

interface SubmissionProductEntry {
  quantity: number
  product_id: number
  product: ProductRelation | ProductRelation[] | null
}

interface LoadingTaskSubmission {
  id: string
  submit_time: string
  loading_task_submission_products: SubmissionProductEntry[] | null
}

interface LoadingTaskAssignment {
  id: string
  loader_id: number
  status: "active" | "inactive"
  assigned_at: string
  unassigned_at: string | null
}

interface DORelation {
  id: number
  do_number: string
  vehicle_no: string | null
  client_id: number
  client: ClientRelation | ClientRelation[] | null
  do_master_products: DOProductEntry[] | null
}

interface LoadingTaskWithRelations {
  id: number
  supervisor_id: number
  loading_date: string
  planned_start_time: string | null
  planned_end_time: string | null
  bay_number: string | null
  is_active: boolean
  do_id: number
  do_master: DORelation | DORelation[] | null
  loading_task_submissions: LoadingTaskSubmission[] | null
  loading_task_assignments: LoadingTaskAssignment[] | null
}

interface NotPickedDO {
  id: number
  do_number: string
  vehicle_no: string | null
  do_date: string
  client_id: number
  client: ClientRelation | ClientRelation[] | null
  do_master_products: DOProductEntry[] | null
}

// Types for supervisor stats
export interface SupervisorStats {
  supervisor_id: number
  supervisor_name: string
  supervisor_phone: string | null
  total_dos: number
  completed_dos: number
  in_progress_dos: number
  not_picked_dos: number
  total_tonnage_completed: number
  total_tonnage_in_progress: number
  total_tonnage_planned: number
  avg_completion_time: number // in minutes
  efficiency_percentage: number
  dos_by_bay: Record<string, number>
  dos_by_client: Record<string, number>
  daily_performance: {
    date: string
    completed: number
    in_progress: number
    tonnage: number
  }[]
}

export interface DOStatsDetail {
  do_id: number
  do_number: string
  vehicle_no: string
  client_name: string
  bay_number: string | null
  status: "not-picked" | "in-progress" | "completed"
  planned_tonnage: number
  actual_tonnage: number
  planned_start: string | null
  planned_end: string | null
  actual_start: string | null
  actual_end: string | null
  duration_minutes: number | null
  efficiency: number // percentage
  loaders_assigned: number
  products: {
    name: string
    planned_quantity: number
    actual_quantity: number
    unit: string
    unit_weight: number
  }[]
}

// Helper function to safely extract client name
const extractClientName = (client: ClientRelation | ClientRelation[] | null): string => {
  if (!client) return "N/A"
  if (Array.isArray(client)) {
    return client.length > 0 && client[0]?.name ? client[0].name : "N/A"
  }
  if (typeof client === "object" && "name" in client && client.name) {
    return client.name
  }
  return "N/A"
}

// Helper function to normalize Supabase relations
const normalizeRelation = <T,>(data: T | T[] | null): T | null => {
  if (Array.isArray(data)) {
    return data.length > 0 ? data[0] : null
  }
  return data
}

export const fetchSupervisorStats = async (date?: string): Promise<SupervisorStats[]> => {
  const supabase = createClientComponentClient<Database>()

  // Default to today if no date provided
  const targetDate = date || dayjs().format("YYYY-MM-DD")
  console.log("🔍 Fetching supervisor stats for date:", targetDate)

  try {
    // Step 1: Get all supervisors
    const { data: supervisors, error: supervisorError } = await supabase
      .from("users")
      .select("id, name, phone_number")
      .eq("role", "Loading SV")
      .eq("is_active", true)

    if (supervisorError) {
      console.error("❌ Error fetching supervisors:", supervisorError)
      return []
    }

    console.log("✅ Found supervisors:", supervisors?.length, supervisors)

    if (!supervisors || supervisors.length === 0) {
      console.log("⚠️ No supervisors found")
      return []
    }

    // Step 2: Get ALL loading tasks for the date with related data
    const { data: loadingTasksWithData, error: loadingTasksError } = await supabase
      .from("loading_tasks")
      .select(`
        id,
        supervisor_id,
        loading_date,
        planned_start_time,
        planned_end_time,
        bay_number,
        is_active,
        do_id,
        do_master:do_id (
          id,
          do_number,
          vehicle_no,
          client_id,
          client:client_id (name),
          do_master_products (
            quantity,
            product_id,
            product:product_id (id, name, unit, unit_weight)
          )
        ),
        loading_task_submissions (
          id,
          submit_time,
          loading_task_submission_products (
            quantity,
            product_id,
            product:product_id (id, name, unit, unit_weight)
          )
        ),
        loading_task_assignments (
          id,
          loader_id,
          status,
          assigned_at,
          unassigned_at
        )
      `)
      .eq("loading_date", targetDate)
      .eq("is_active", true)

    if (loadingTasksError) {
      console.error("❌ Error fetching loading tasks:", loadingTasksError)
      return []
    }

    const typedLoadingTasks = loadingTasksWithData as LoadingTaskWithRelations[] | null
    console.log("✅ Found loading tasks with data:", typedLoadingTasks?.length, typedLoadingTasks)

    // Step 3: Get assigned DOs without loading tasks (not-picked)
    const loadingTaskDOIds = typedLoadingTasks?.map((task) => task.do_id).filter(Boolean) || []

    let notPickedDOs: NotPickedDO[] = []
    if (loadingTaskDOIds.length > 0) {
      const { data: allAssignedDOs, error: assignedDOsError } = await supabase
        .from("do_master")
        .select(`
          id,
          do_number,
          vehicle_no,
          do_date,
          client_id,
          client:client_id (name),
          do_master_products (
            quantity,
            product_id,
            product:product_id (id, name, unit, unit_weight)
          )
        `)
        .eq("is_assigned", true)
        .gte("do_date", `${targetDate}T00:00:00`)
        .lte("do_date", `${targetDate}T23:59:59`)
        .not("id", "in", `(${loadingTaskDOIds.join(",")})`)

      if (assignedDOsError) {
        console.error("❌ Error fetching not-picked DOs:", assignedDOsError)
      } else {
        notPickedDOs = (allAssignedDOs as NotPickedDO[]) || []
      }
    } else {
      // If no loading tasks, get all assigned DOs
      const { data: allAssignedDOs, error: assignedDOsError } = await supabase
        .from("do_master")
        .select(`
          id,
          do_number,
          vehicle_no,
          do_date,
          client_id,
          client:client_id (name),
          do_master_products (
            quantity,
            product_id,
            product:product_id (id, name, unit, unit_weight)
          )
        `)
        .eq("is_assigned", true)
        .gte("do_date", `${targetDate}T00:00:00`)
        .lte("do_date", `${targetDate}T23:59:59`)

      if (assignedDOsError) {
        console.error("❌ Error fetching assigned DOs:", assignedDOsError)
      } else {
        notPickedDOs = (allAssignedDOs as NotPickedDO[]) || []
      }
    }

    console.log("📋 Not-picked DOs:", notPickedDOs.length, notPickedDOs)

    const supervisorStats: SupervisorStats[] = []

    // Process each supervisor
    for (const supervisor of supervisors) {
      console.log(`👤 Processing supervisor: ${supervisor.name} (ID: ${supervisor.id})`)

      // Get loading tasks for this supervisor
      const supervisorLoadingTasks = typedLoadingTasks?.filter((task) => task.supervisor_id === supervisor.id) || []
      console.log(`📝 Loading tasks for ${supervisor.name}:`, supervisorLoadingTasks.length)

      // Calculate stats
      let totalDOs = supervisorLoadingTasks.length
      let completedDOs = 0
      let inProgressDOs = 0
      let totalTonnageCompleted = 0
      let totalTonnageInProgress = 0
      let totalTonnagePlanned = 0
      let totalCompletionTime = 0
      let completedTasksCount = 0
      const dosByBay: Record<string, number> = {}
      const dosByClient: Record<string, number> = {}

      // Process each loading task for this supervisor
      for (const task of supervisorLoadingTasks) {
        console.log(`  📋 Processing task ${task.id} for DO ${task.do_id}`)

        const doMaster = normalizeRelation(task.do_master)
        if (!doMaster) {
          console.log(`  ⚠️ No DO data found for task ${task.id}`)
          continue
        }

        const client = normalizeRelation(doMaster.client)
        const clientName = extractClientName(client)

        // Count by client
        dosByClient[clientName] = (dosByClient[clientName] || 0) + 1

        // Count by bay
        if (task.bay_number) {
          dosByBay[task.bay_number] = (dosByBay[task.bay_number] || 0) + 1
        }

        // Calculate planned tonnage
        let plannedTonnage = 0
        if (doMaster.do_master_products) {
          doMaster.do_master_products.forEach((productEntry: DOProductEntry) => {
            const product = normalizeRelation(productEntry.product)
            if (product && product.unit_weight) {
              plannedTonnage += productEntry.quantity * product.unit_weight
            }
          })
        }

        // Always add to total planned tonnage
        totalTonnagePlanned += plannedTonnage
        console.log(`  📊 Planned tonnage for task ${task.id}: ${plannedTonnage}`)

        // Check status based on submissions and assignments
        const submissions = task.loading_task_submissions || []
        const assignments = task.loading_task_assignments || []
        const activeAssignments = assignments.filter(
          (assignment: LoadingTaskAssignment) => assignment.status === "active",
        )

        if (submissions.length > 0) {
          // Task is completed (has submissions)
          completedDOs++
          console.log(`  ✅ Task ${task.id} is completed (has ${submissions.length} submissions)`)

          // Calculate actual tonnage from submissions
          let actualTonnage = 0
          const submission = submissions[0]
          if (submission.loading_task_submission_products) {
            submission.loading_task_submission_products.forEach((productEntry: SubmissionProductEntry) => {
              const product = normalizeRelation(productEntry.product)
              if (product && product.unit_weight) {
                actualTonnage += productEntry.quantity * product.unit_weight
              }
            })
          }

          // Add actual tonnage to completed tonnage
          totalTonnageCompleted += actualTonnage
          console.log(`  📊 Actual tonnage for task ${task.id}: ${actualTonnage}`)

          // Calculate completion time
          if (task.planned_start_time && submission.submit_time) {
            const startTime = dayjs(task.planned_start_time)
            const endTime = dayjs(submission.submit_time)
            const duration = endTime.diff(startTime, "minute")
            if (duration > 0) {
              totalCompletionTime += duration
              completedTasksCount++
            }
          }
        } else if (activeAssignments.length > 0) {
          // Task is in progress (has active assignments but no submissions)
          inProgressDOs++
          // For in-progress tasks, use planned tonnage as in-progress tonnage
          totalTonnageInProgress += plannedTonnage
          console.log(`  🔄 Task ${task.id} is in progress (has ${activeAssignments.length} active assignments)`)
          console.log(`  📊 In-progress tonnage for task ${task.id}: ${plannedTonnage}`)
        } else {
          // Task exists but no assignments yet (not started)
          console.log(`  ⏸️ Task ${task.id} is not started (no active assignments)`)
          // For not-started tasks, also add planned tonnage to in-progress
          totalTonnageInProgress += plannedTonnage
          console.log(`  📊 Not-started tonnage for task ${task.id}: ${plannedTonnage}`)
        }
      }

      // Add not-picked DOs (distribute equally among supervisors for now)
      const notPickedCount = Math.floor(notPickedDOs.length / supervisors.length)
      const supervisorNotPickedDOs = notPickedDOs.slice(
        supervisors.indexOf(supervisor) * notPickedCount,
        (supervisors.indexOf(supervisor) + 1) * notPickedCount,
      )

      totalDOs += supervisorNotPickedDOs.length

      // Calculate additional tonnage from not-picked DOs
      supervisorNotPickedDOs.forEach((doMaster: NotPickedDO) => {
        const client = normalizeRelation(doMaster.client)
        const clientName = extractClientName(client)
        dosByClient[clientName] = (dosByClient[clientName] || 0) + 1

        // Calculate planned tonnage
        let plannedTonnage = 0
        if (doMaster.do_master_products) {
          doMaster.do_master_products.forEach((productEntry: DOProductEntry) => {
            const product = normalizeRelation(productEntry.product)
            if (product && product.unit_weight) {
              plannedTonnage += productEntry.quantity * product.unit_weight
            }
          })
        }
        totalTonnagePlanned += plannedTonnage
      })

      const avgCompletionTime = completedTasksCount > 0 ? totalCompletionTime / completedTasksCount : 0
      const efficiencyPercentage = totalTonnagePlanned > 0 ? (totalTonnageCompleted / totalTonnagePlanned) * 100 : 0

      console.log(`📊 Final stats for ${supervisor.name}:`, {
        totalDOs,
        completedDOs,
        inProgressDOs,
        notPickedCount: supervisorNotPickedDOs.length,
        totalTonnageCompleted: totalTonnageCompleted.toFixed(2),
        totalTonnagePlanned: totalTonnagePlanned.toFixed(2),
        efficiencyPercentage: efficiencyPercentage.toFixed(2),
      })

      supervisorStats.push({
        supervisor_id: supervisor.id,
        supervisor_name: supervisor.name || "Unknown",
        supervisor_phone: supervisor.phone_number,
        total_dos: totalDOs,
        completed_dos: completedDOs,
        in_progress_dos: inProgressDOs,
        not_picked_dos: supervisorNotPickedDOs.length,
        total_tonnage_completed: Math.round(totalTonnageCompleted * 100) / 100,
        total_tonnage_in_progress: Math.round(totalTonnageInProgress * 100) / 100,
        total_tonnage_planned: Math.round(totalTonnagePlanned * 100) / 100,
        avg_completion_time: Math.round(avgCompletionTime),
        efficiency_percentage: Math.round(efficiencyPercentage * 100) / 100,
        dos_by_bay: dosByBay,
        dos_by_client: dosByClient,
        daily_performance: [
          {
            date: targetDate,
            completed: completedDOs,
            in_progress: inProgressDOs,
            tonnage: totalTonnageCompleted,
          },
        ],
      })
    }

    console.log("🎯 Final supervisor stats:", supervisorStats.length, "supervisors processed")
    return supervisorStats.sort((a, b) => b.total_dos - a.total_dos)
  } catch (error) {
    console.error("💥 Error fetching supervisor stats:", error)
    return []
  }
}

export const fetchSupervisorDODetails = async (supervisorId: number, date?: string): Promise<DOStatsDetail[]> => {
  const supabase = createClientComponentClient<Database>()
  const targetDate = date || dayjs().format("YYYY-MM-DD")

  console.log(`🔍 Fetching DO details for supervisor ${supervisorId} on ${targetDate}`)

  try {
    // Get loading tasks for this supervisor with all related data
    const { data: loadingTasks, error: loadingTasksError } = await supabase
      .from("loading_tasks")
      .select(`
        id,
        loading_date,
        planned_start_time,
        planned_end_time,
        bay_number,
        do_id,
        do_master:do_id (
          id,
          do_number,
          vehicle_no,
          client:client_id (name),
          do_master_products (
            quantity,
            product:product_id (id, name, unit, unit_weight)
          )
        ),
        loading_task_submissions (
          id,
          submit_time,
          loading_task_submission_products (
            quantity,
            product:product_id (id, name, unit, unit_weight)
          )
        ),
        loading_task_assignments (
          id,
          loader_id,
          status,
          assigned_at,
          unassigned_at
        )
      `)
      .eq("supervisor_id", supervisorId)
      .eq("loading_date", targetDate)
      .eq("is_active", true)

    if (loadingTasksError) {
      console.error("❌ Error fetching supervisor loading tasks:", loadingTasksError)
      return []
    }

    const typedLoadingTasks = loadingTasks as LoadingTaskWithRelations[] | null
    console.log(`✅ Found ${typedLoadingTasks?.length || 0} loading tasks for supervisor ${supervisorId}`)

    const doDetails: DOStatsDetail[] = []

    // Process each loading task
    if (typedLoadingTasks && typedLoadingTasks.length > 0) {
      for (const task of typedLoadingTasks) {
        const doMaster = normalizeRelation(task.do_master)
        if (!doMaster) {
          console.error(`❌ No DO data found for task ${task.id}`)
          continue
        }

        const client = normalizeRelation(doMaster.client)
        const clientName = extractClientName(client)

        // Calculate planned tonnage and products
        let plannedTonnage = 0
        const products: DOStatsDetail["products"] = []
        if (doMaster.do_master_products) {
          doMaster.do_master_products.forEach((productEntry: DOProductEntry) => {
            const product = normalizeRelation(productEntry.product)
            if (product) {
              const weight = product.unit_weight || 0
              plannedTonnage += productEntry.quantity * weight / 1000
              products.push({
                name: product.name,
                planned_quantity: productEntry.quantity,
                actual_quantity: 0, // Will be updated below
                unit: product.unit || "units",
                unit_weight: weight,
              })
            }
          })
        }

        // Determine status and calculate actual tonnage
        const submissions = task.loading_task_submissions || []
        const assignments = task.loading_task_assignments || []
        const activeAssignments = assignments.filter(
          (assignment: LoadingTaskAssignment) => assignment.status === "active",
        )

        let status: "not-picked" | "in-progress" | "completed" = "not-picked"
        let actualTonnage = 0
        let actualStart: string | null = null
        let actualEnd: string | null = null
        let durationMinutes: number | null = null

        if (submissions.length > 0) {
          // Task is completed
          status = "completed"
          const submission = submissions[0]
          actualEnd = submission.submit_time

          // Calculate actual tonnage and update products
          if (submission.loading_task_submission_products) {
            submission.loading_task_submission_products.forEach((productEntry: SubmissionProductEntry) => {
              const product = normalizeRelation(productEntry.product)
              if (product) {
                const weight = product.unit_weight || 0
                actualTonnage += productEntry.quantity * weight / 1000

                // Update actual quantity in products array
                const productIndex = products.findIndex((p) => p.name === product.name)
                if (productIndex >= 0) {
                  products[productIndex].actual_quantity = productEntry.quantity
                }
              }
            })
          }

          // Calculate duration
          if (task.planned_start_time && actualEnd) {
            const startTime = dayjs(task.planned_start_time)
            const endTime = dayjs(actualEnd)
            durationMinutes = endTime.diff(startTime, "minute")
            actualStart = task.planned_start_time
          }
        } else if (activeAssignments.length > 0) {
          // Task is in progress
          status = "in-progress"
          // Get actual start time from first active assignment
          const firstActiveAssignment = activeAssignments[0]
          if (firstActiveAssignment) {
            actualStart = firstActiveAssignment.assigned_at
          }
        }
        // If no submissions and no active assignments, status remains "not-picked"

        const loadersAssigned = activeAssignments.length
        const efficiency = plannedTonnage > 0 ? (actualTonnage / plannedTonnage) * 100 : 0

        doDetails.push({
          do_id: doMaster.id,
          do_number: doMaster.do_number,
          vehicle_no: doMaster.vehicle_no || "N/A",
          client_name: clientName,
          bay_number: task.bay_number,
          status,
          planned_tonnage: Math.round(plannedTonnage * 100) / 100,
          actual_tonnage: Math.round(actualTonnage * 100) / 100,
          planned_start: task.planned_start_time,
          planned_end: task.planned_end_time,
          actual_start: actualStart,
          actual_end: actualEnd,
          duration_minutes: durationMinutes,
          efficiency: Math.round(efficiency * 100) / 100,
          loaders_assigned: loadersAssigned,
          products,
        })
      }
    }

    console.log(`📋 Returning ${doDetails.length} DO details`)
    return doDetails.sort((a, b) => {
      // Sort by status priority: in-progress, not-picked, completed
      const statusPriority = { "in-progress": 0, "not-picked": 1, completed: 2 }
      return statusPriority[a.status] - statusPriority[b.status]
    })
  } catch (error) {
    console.error("💥 Error fetching supervisor DO details:", error)
    return []
  }
}

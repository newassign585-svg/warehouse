import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"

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

    // Get next pending DOs for each supervisor
    const supervisorIds = loadingTasks.map(task => task.users?.id).filter(Boolean)
    
    const { data: nextDOs, error: nextDOsError } = await supabase
      .from("do_master")
      .select(`
        id,
        do_number,
        vehicle_no,
        client (name),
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

    // Process the data
    const supervisorData: SupervisorTaskData[] = loadingTasks.map(task => {
      const supervisor = task.users
      const doMaster = task.do_master
      const assignments = task.loading_task_assignments || []
      const submissions = task.loading_task_submissions || []
      const contributions = task.loader_contributions || []

      // Calculate expected tonnage from DO products
      const expectedTonnage = doMaster?.do_master_products?.reduce((total: number, product: any) => {
        return total + (product.quantity * (product.product?.unit_weight || 0))
      }, 0) || 0

      // Calculate completed tonnage from submissions
      let completedTonnage = 0
      if (submissions.length > 0) {
        // If submitted, use submission data
        completedTonnage = submissions.reduce((total: number, submission: any) => {
          return total + (submission.loading_task_submission_products?.reduce((subTotal: number, product: any) => {
            return subTotal + (product.quantity * (product.product?.unit_weight || 0))
          }, 0) || 0)
        }, 0)
      } else {
        // Otherwise use loader contributions
        completedTonnage = contributions.reduce((total: number, contribution: any) => {
          return total + (contribution.quantity_loaded * (contribution.product?.unit_weight || 0))
        }, 0)
      }

      // Calculate progress percentage
      const progress = expectedTonnage > 0 ? Math.round((completedTonnage / expectedTonnage) * 100) : 0

      // Determine status
      let status: "active" | "completed" | "pending" = "pending"
      if (submissions.length > 0) {
        status = "completed"
      } else if (assignments.some(a => a.status === "active")) {
        status = "active"
      }

      // Count active loaders
      const activeLoaders = assignments.filter(a => 
        a.status === "active" && a.loaders?.status === "busy"
      ).length
      const totalLoaders = assignments.length

      // Calculate ETA (rough estimate based on current progress rate)
      let eta: string | null = null
      if (status === "active" && progress > 0 && progress < 100) {
        const startTime = task.planned_start_time ? new Date(task.planned_start_time) : new Date(task.created_at)
        const currentTime = new Date()
        const elapsedHours = (currentTime.getTime() - startTime.getTime()) / (1000 * 60 * 60)
        
        if (elapsedHours > 0) {
          const remainingProgress = 100 - progress
          const estimatedRemainingHours = (elapsedHours * remainingProgress) / progress
          const etaTime = new Date(currentTime.getTime() + estimatedRemainingHours * 60 * 60 * 1000)
          eta = etaTime.toLocaleTimeString('en-US', { 
            hour: '2-digit', 
            minute: '2-digit',
            hour12: true 
          })
        }
      }

      // Find next truck for this supervisor
      let nextTruck: string | null = null
      let nextDoNumber: string | null = null
      if (nextDOs && supervisor?.id) {
        const nextDO = nextDOs.find(ndo => 
          // This logic might need adjustment based on how you assign supervisors
          ndo.loading_tasks?.some((lt: any) => lt.supervisor_id === supervisor.id) ||
          // Or if no specific assignment, get the next available
          !ndo.loading_tasks?.length
        )
        if (nextDO) {
          nextTruck = nextDO.vehicle_no
          nextDoNumber = nextDO.do_number
        }
      }

      // Get last activity time
      const lastActivity = contributions.length > 0 
        ? contributions.sort((a: any, b: any) => new Date(b.recorded_at).getTime() - new Date(a.recorded_at).getTime())[0].recorded_at
        : null

      return {
        id: task.id,
        supervisorName: supervisor?.name || "Unknown Supervisor",
        supervisorId: supervisor?.id || 0,
        bay: task.bay_number || "N/A",
        expectedTonnage: Math.round(expectedTonnage * 100) / 100,
        completedTonnage: Math.round(completedTonnage * 100) / 100,
        currentVehicle: doMaster?.vehicle_no || "N/A",
        currentDoNumber: doMaster?.do_number || "N/A",
        clientName: Array.isArray(doMaster?.client) 
          ? doMaster.client[0]?.name || "N/A"
          : (doMaster?.client as any)?.name || "N/A",
        status,
        eta,
        nextTruck,
        nextDoNumber,
        progress,
        activeLoaders,
        totalLoaders,
        loadingStartTime: task.planned_start_time || task.created_at,
        lastActivity
      }
    })

    return supervisorData

  } catch (error) {
    console.error("Error in fetchSupervisorDashboardData:", error)
    return []
  }
} 
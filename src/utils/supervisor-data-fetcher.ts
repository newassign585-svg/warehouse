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
  // New fields for grouped data
  totalTasks: number
  activeTasks: number
  completedTasks: number
  pendingTasks: number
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

    // Fetch pending tasks (assigned but not picked) from notifications
    const supervisorIds = loadingTasks.map(task => task.supervisor_id).filter(Boolean)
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
          client (name)
        )
      `)
      .in("user_id", supervisorIds)
      .eq("is_read", false)

    if (pendingError) {
      console.error("Error fetching pending notifications:", pendingError)
    }

    // Get next pending DOs for each supervisor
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

    // Group tasks by supervisor
    const supervisorGroups = new Map<number, any[]>()
    
    loadingTasks.forEach(task => {
      const supervisorId = task.supervisor_id
      if (!supervisorId) return
      
      if (!supervisorGroups.has(supervisorId)) {
        supervisorGroups.set(supervisorId, [])
      }
      supervisorGroups.get(supervisorId)!.push(task)
    })

    // Process grouped data
    const supervisorData: SupervisorTaskData[] = Array.from(supervisorGroups.entries()).map(([supervisorId, tasks]) => {
      const supervisor = Array.isArray(tasks[0]?.users) ? tasks[0]?.users[0] : tasks[0]?.users
      
      // Get the most recent active task for display
             const activeTask = tasks.find(task => {
         const assignments = task.loading_task_assignments || []
         const submissions = task.loading_task_submissions || []
         return submissions.length === 0 && assignments.some((a: any) => a.status === "active")
       }) || tasks[0]

       const doMaster = Array.isArray(activeTask?.do_master) ? activeTask?.do_master[0] : activeTask?.do_master
      const assignments = activeTask?.loading_task_assignments || []
      const submissions = activeTask?.loading_task_submissions || []
      const contributions = activeTask?.loader_contributions || []

      // Calculate aggregated statistics across all tasks
      let totalExpectedTonnage = 0
      let totalCompletedTonnage = 0
      let activeTasks = 0
      let completedTasks = 0
      let totalActiveLoaders = 0
      let totalLoaders = 0

      tasks.forEach(task => {
        const taskAssignments = task.loading_task_assignments || []
        const taskSubmissions = task.loading_task_submissions || []
        const taskContributions = task.loader_contributions || []

                 // Calculate expected tonnage from DO products
         const taskDoMaster = Array.isArray(task.do_master) ? task.do_master[0] : task.do_master
         const expectedTonnage = taskDoMaster?.do_master_products?.reduce((total: number, product: any) => {
           const productData = Array.isArray(product.product) ? product.product[0] : product.product
           return total + (product.quantity * (productData?.unit_weight || 0))
         }, 0) || 0

         // Calculate completed tonnage
         let completedTonnage = 0
         if (taskSubmissions.length > 0) {
           completedTonnage = taskSubmissions.reduce((total: number, submission: any) => {
             return total + (submission.loading_task_submission_products?.reduce((subTotal: number, product: any) => {
               const productData = Array.isArray(product.product) ? product.product[0] : product.product
               return subTotal + (product.quantity * (productData?.unit_weight || 0))
             }, 0) || 0)
           }, 0)
         } else {
           completedTonnage = taskContributions.reduce((total: number, contribution: any) => {
             const productData = Array.isArray(contribution.product) ? contribution.product[0] : contribution.product
             return total + (contribution.quantity_loaded * (productData?.unit_weight || 0))
           }, 0)
         }

         totalExpectedTonnage += expectedTonnage
         totalCompletedTonnage += completedTonnage

         // Count task status
         if (taskSubmissions.length > 0) {
           completedTasks++
         } else if (taskAssignments.some((a: any) => a.status === "active")) {
           activeTasks++
         }

         // Count loaders
         totalActiveLoaders += taskAssignments.filter((a: any) => {
           const loaderData = Array.isArray(a.loaders) ? a.loaders[0] : a.loaders
           return a.status === "active" && loaderData?.status === "busy"
         }).length
        totalLoaders += taskAssignments.length
      })

      // Calculate progress percentage for the current active task
      const expectedTonnage = doMaster?.do_master_products?.reduce((total: number, product: any) => {
        return total + (product.quantity * (product.product?.unit_weight || 0))
      }, 0) || 0

      let completedTonnage = 0
      if (submissions.length > 0) {
        completedTonnage = submissions.reduce((total: number, submission: any) => {
          return total + (submission.loading_task_submission_products?.reduce((subTotal: number, product: any) => {
            return subTotal + (product.quantity * (product.product?.unit_weight || 0))
          }, 0) || 0)
        }, 0)
      } else {
        completedTonnage = contributions.reduce((total: number, contribution: any) => {
          return total + (contribution.quantity_loaded * (contribution.product?.unit_weight || 0))
        }, 0)
      }

      const progress = expectedTonnage > 0 ? Math.round((completedTonnage / expectedTonnage) * 100) : 0

      // Determine current status based on the active task
      let status: "active" | "completed" | "pending" = "pending"
      if (submissions.length > 0) {
        status = "completed"
      } else if (assignments.some((a: any) => a.status === "active")) {
        status = "active"
      }

             // Count active loaders for current task
       const activeLoaders = assignments.filter((a: any) => {
         const loaderData = Array.isArray(a.loaders) ? a.loaders[0] : a.loaders
         return a.status === "active" && loaderData?.status === "busy"
       }).length

       // Calculate ETA (rough estimate based on current progress rate)
       let eta: string | null = null
       if (status === "active" && progress > 0 && progress < 100) {
         const startTime = activeTask.planned_start_time ? new Date(activeTask.planned_start_time) : new Date(activeTask.created_at)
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
           ndo.loading_tasks?.some((lt: any) => lt.supervisor_id === supervisor.id) ||
           !ndo.loading_tasks?.length
         )
         if (nextDO) {
           nextTruck = nextDO.vehicle_no
           nextDoNumber = nextDO.do_number
         }
       }

       // Get last activity time across all tasks
       const allContributions = tasks.flatMap(task => task.loader_contributions || [])
       const lastActivity = allContributions.length > 0 
         ? allContributions.sort((a: any, b: any) => new Date(b.recorded_at).getTime() - new Date(a.recorded_at).getTime())[0].recorded_at
         : null

      // Count pending tasks from notifications
      const pendingCount = pendingNotifications?.filter(notif => notif.user_id === supervisorId).length || 0

      return {
        id: activeTask.id,
        supervisorName: supervisor?.name || "Unknown Supervisor",
        supervisorId: supervisor?.id || 0,
        bay: activeTask.bay_number || "N/A",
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
        totalLoaders: assignments.length,
        loadingStartTime: activeTask.planned_start_time || activeTask.created_at,
        lastActivity,
        // New grouped fields
        totalTasks: tasks.length,
        activeTasks,
        completedTasks,
        pendingTasks: pendingCount
      }
    })

    return supervisorData

  } catch (error) {
    console.error("Error in fetchSupervisorDashboardData:", error)
    return []
  }
} 
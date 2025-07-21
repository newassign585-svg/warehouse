import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import dayjs from "dayjs"
import type {
  Database,
  LoadingTaskEntry,
  LoadingForm,
  DoMasterProduct,
  DOEntry,
  RawDoMasterResponse,
  Supervisor,
  SupabaseLoadingSnapshot,
  SupabaseSubmissionProduct
} from "../types/loading-table-types"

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

export const fetchLoadingData = async (supervisorId: number): Promise<LoadingTaskEntry[]> => {
  const supabase = createClientComponentClient<Database>()

  // First, get the loading tasks
  const { data: loadingForms, error: loadingError } = await supabase
    .from("loading_tasks")
    .select(`
      id,
      supervisor_id,
      do_id,
      planned_start_time,
      planned_end_time,
      is_active,
      do_master:do_id (
        id,
        vehicle_no,
        do_master_products (
          quantity,
          product (
            unit_weight
          )
        ),
        client (name)
      ),
      loading_task_submissions (
        submit_time,
        loading_task_submission_products (
          quantity,
          product (
            unit_weight
          )
        )
      )
    `)
    .eq("supervisor_id", supervisorId)

  if (loadingError) {
    console.error("Error fetching loading forms:", loadingError)
    return []
  }

  if (!loadingForms || loadingForms.length === 0) {
    console.log("No loading forms found for supervisor:", supervisorId)
    return []
  }

  // Now fetch snapshots separately for better control
  const taskIds = loadingForms.map((form) => form.id)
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
  const transformedForms: LoadingForm[] = loadingForms
    .filter((form) => {
      if (!form) return false
      if (!form.do_master) return false
      if (Array.isArray(form.do_master) && form.do_master.length === 0) return false
      return true
    })
    .map((form) => {
      const doMaster = Array.isArray(form.do_master) ? form.do_master[0] : form.do_master

      // Transform products
      const transformedProducts: DoMasterProduct[] = (doMaster.do_master_products || [])
        .filter((productEntry) => {
          return (
            productEntry.product &&
            Array.isArray(productEntry.product) &&
            productEntry.product.length > 0 &&
            typeof productEntry.product[0].unit_weight === "number"
          )
        })
        .map((productEntry) => ({
          quantity: productEntry.quantity || 0,
          product: productEntry.product[0],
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
    } = form

    let tonage = 0

    // Determine status first
    let status: "pending" | "in-progress" | "completed"

    if (!is_active && submit_time) {
      // Task is completed
      status = "completed"
    } else if (is_active && progress_snapshots && progress_snapshots.length > 0) {
      // Task is active and has progress snapshots - in progress
      status = "in-progress"
    } else if (is_active) {
      // Task is active but no progress yet - pending
      status = "pending"
    } else {
      // Fallback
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
      const start = dayjs(planned_start_time)
      const end = dayjs(submit_time)
      durationMinutes = end.diff(start, "minute")
    } else if (status === "in-progress") {
      const start = dayjs(planned_start_time)
      const now = dayjs()
      durationMinutes = now.diff(start, "minute")
    } else {
      // For pending tasks, show planned duration
      const start = dayjs(planned_start_time)
      const end = dayjs(planned_end_time)
      durationMinutes = end.diff(start, "minute")
    }

    return {
      id: form.id,
      vehicleNo: doMaster?.vehicle_no ?? "N/A",
      duration: formatDuration(durationMinutes),
      tonage: Math.round(tonage * 100) / 100, // Round to 2 decimal places
      status,
      clientName: doMaster?.client_name ?? "N/A",
    }
  })

  console.log("Final loading data:", loadingData)
  return loadingData
}

export const fetchDOData = async (): Promise<DOEntry[]> => {
  const supabase = createClientComponentClient<Database>()

  const { data, error } = await supabase.from("do_master").select(`
    id,
    do_number,
    do_date,
    vehicle_no,
    is_assigned,
    client (name)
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
    },
  ])

  if (notifError) {
    console.error("Notification creation failed:", notifError.message)
  }

  return true
}

"use client"

import type React from "react"

import { useEffect, useState, useCallback } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { ArrowLeft, X, Plus, Users, Bell, User, Package, Clock, PlayCircle, CheckCircle } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { ScrollArea } from "@/components/ui/scroll-area"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { toast } from "sonner"
import { useUser } from "@/lib/user-context"
import { dataSyncEmitter, DATA_REFRESH_EVENTS } from "@/utils/loading-data-fetcher"
import { getOperationalDate } from "@/lib/utils"

interface Loader {
  id: number
  name: string
  phone?: string
  email?: string
  is_active: boolean
  status?: string
  current_task_id?: number | null
}

interface DoData {
  id: number
  do_number: string
  // invoice_number?: string
  vehicle_no?: string
  client_name?: string
  do_date: string
  [key: string]: unknown // For any additional fields
}

interface DoProduct {
  product_id: number
  quantity: number
  product: {
    unit: string
    unit_weight: number
  }
}

interface FormData {
  doNumber: string
  // invoiceNumber: string
  vehicleNo: string
  bayNumber: string
}

export default function LoadingFormContent() {
  const { user } = useUser()
  const searchParams = useSearchParams()
  const router = useRouter()
  const doId = searchParams.get("do_id")
  const [loading, setLoading] = useState(false)
  const [doData, setDoData] = useState<DoData | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [dbUser, setDbUser] = useState<number | null>(null)
  const [doProducts, setDoProducts] = useState<DoProduct[]>([])
  const [estimatedDurationMins, setEstimatedDurationMins] = useState<number | null>(null)

  // Loaders state
  const [loaders, setLoaders] = useState<Loader[]>([])
  const [selectedLoaders, setSelectedLoaders] = useState<Loader[]>([])
  const [loadersLoading, setLoadersLoading] = useState(false)
  const [showLoaderSelector, setShowLoaderSelector] = useState(false)

  // Form data state
  const [formData, setFormData] = useState<FormData>({
    doNumber: "",
    // invoiceNumber: "",
    vehicleNo: "",
    bayNumber: "",
  })
  const supabase = createClientComponentClient()

  // Get today's date in the format DD-Mon-YYYY
  // const today = new Date().toLocaleDateString("en-GB", {
  //   day: "2-digit",
  //   month: "short",
  //   year: "numeric",
  // })

  // Fetch DO data and its products for duration calculation
  const fetchDO = useCallback(async () => {
    if (!doId) return

    setLoading(true)
    const { data, error } = await supabase.from("do_master").select("*").eq("id", doId).single()

    if (error) {
      console.error("Error fetching DO data:", error.message)
    } else {
      setDoData(data as DoData)
      setFormData((prev) => ({
        ...prev,
        doNumber: data.do_number || "",
        vehicleNo: data.vehicle_no || "",
      }))

      // Fetch products for this DO to calculate estimated loading duration
      const { data: productRows, error: productError } = await supabase
        .from("do_master_products")
        .select(`
          product_id,
          quantity,
          product:product_id (unit, unit_weight)
        `)
        .eq("do_master_id", data.id)

      if (productError) {
        console.error("Error fetching DO products:", productError.message)
      } else if (productRows) {
        const products = productRows.map((row) => ({
          product_id: row.product_id,
          quantity: row.quantity,
          product: Array.isArray(row.product) ? row.product[0] : row.product,
        })) as DoProduct[]

        setDoProducts(products)

        // Calculate estimated duration
        // Box: 3 min/ton, Bag: 4.5 min/ton
        const totalMins = products.reduce((sum, p) => {
          if (!p.product) return sum
          const tons = (p.quantity * p.product.unit_weight) / 1000
          const unit = (p.product.unit || "").toLowerCase()
          const rate = unit === "bag" || unit === "bags" ? 4.5 : 3 // default Box rate
          return sum + tons * rate
        }, 0)

        setEstimatedDurationMins(Math.ceil(totalMins))
      }
    }
    setLoading(false)
  }, [doId, supabase])

  useEffect(() => {
    fetchDO()
  }, [fetchDO])

  // Fetch DB user with useCallback
  const fetchDbUser = useCallback(async () => {
    if (!user) return

    const { data, error } = await supabase.from("users").select("*").eq("auth_id", user.id).single()

    if (error) {
      console.error("Error fetching DB user:", error)
    } else {
      setDbUser(data.id)
    }
  }, [user, supabase])

  useEffect(() => {
    fetchDbUser()
  }, [fetchDbUser])

  // Fetch loaders with useCallback - only show available loaders
  const fetchLoaders = useCallback(async () => {
    setLoadersLoading(true)
    
    // Only fetch loaders that are active and available (not busy)
    const { data, error } = await supabase
      .from("loaders")
      .select("*")
      .eq("is_active", true)
      .eq("status", "available") // Only available loaders
      .is("current_task_id", null) // Not assigned to any current task
      .order("name")

    if (error) {
      console.error("Error fetching available loaders:", error)
      toast.error("Failed to load available team members")
    } else {
      console.log("Available loaders fetched:", data?.length)
      setLoaders(data || [])
    }
    setLoadersLoading(false)
  }, [supabase])

  useEffect(() => {
    fetchLoaders()

    // Listen for loader status changes and refresh available loaders
    const handleLoaderStatusChange = (event: Event) => {
      console.log('Loader status change event received:', event.type, (event as CustomEvent).detail)
      fetchLoaders() // Refresh available loaders when any loader status changes
    }

    // Add listeners for loader status change events
    dataSyncEmitter.addEventListener(DATA_REFRESH_EVENTS.LOADING_PROGRESS_UPDATED, handleLoaderStatusChange)

    return () => {
      // Cleanup event listeners
      dataSyncEmitter.removeEventListener(DATA_REFRESH_EVENTS.LOADING_PROGRESS_UPDATED, handleLoaderStatusChange)
    }
  }, [fetchLoaders])

  const handleInputChange = (field: keyof FormData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
  }

  const addLoader = (loader: Loader) => {
    if (!selectedLoaders.find((l) => l.id === loader.id)) {
      setSelectedLoaders([...selectedLoaders, loader])
    }
    setShowLoaderSelector(false)
  }

  const removeLoader = (loaderId: number) => {
    setSelectedLoaders(selectedLoaders.filter((l) => l.id !== loaderId))
  }

  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2)
  }

  const handleSubmit = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault()

    // Validate required fields
    if (!formData.bayNumber || selectedLoaders.length === 0) {
      toast.error("Validation Error", {
        description:
          selectedLoaders.length === 0
            ? "Please select at least one team member."
            : "Please select a bay.",
      })
      return
    }

    if (!doId) {
      toast.error("Error", {
        description: "No delivery order selected.",
      })
      return
    }

    setIsSubmitting(true)
    let loadingTaskId: number | null = null
    try {
      // Start time = now in IST (Asia/Kolkata, UTC+5:30)
      const nowIST = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }))
      // Store as UTC ISO string (offset already baked in via toLocaleString conversion)
      const startDateTime = new Date(nowIST.getTime() - nowIST.getTimezoneOffset() * 60000)

      // End time = start + estimated duration
      const durationMins = estimatedDurationMins ?? 0
      const endDateTime = new Date(startDateTime.getTime() + durationMins * 60 * 1000)

      // Compute IST calendar date and time for operational date logic
      const istCalendarDate = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
      const istTimeStr = new Date().toLocaleTimeString("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })

      // Step 1: Create loading task without team
      const { data: loadingTaskData, error: loadingTaskError } = await supabase
        .from("loading_tasks")
        .insert([
          {
            do_id: Number(doId),
            loading_date: getOperationalDate(istCalendarDate, istTimeStr),
            // invoice_number: formData.invoiceNumber,
            bay_number: formData.bayNumber,
            planned_start_time: startDateTime.toISOString(),
            planned_end_time: endDateTime.toISOString(),
            is_active: true,
            supervisor_id: dbUser,
          },
        ])
        .select("id")
        .single()

      if (loadingTaskError) {
        throw new Error(`Failed to create loading task: ${loadingTaskError.message}`)
      }
      loadingTaskId = loadingTaskData.id

      // Step 2: Insert selected loaders into loading_task_assignments table and update loader status
      const loaderAssignments = selectedLoaders.map((loader) => ({
        loading_task_id: loadingTaskId,
        loader_id: loader.id,
        status: "active", // Added status field for consistency with loading_task_assignments schema
      }))

      console.log("Attempting to assign loaders:", loaderAssignments) // Debugging log

      const { error: loadersError } = await supabase.from("loading_task_assignments").insert(loaderAssignments)

      if (loadersError) {
        console.error("Failed to assign loaders:", loadersError.message)
        toast.error("Warning", {
          description: `Loading task created, but team members could not be assigned: ${loadersError.message}. Please check your database RLS policies for 'loading_task_assignments'.`,
          duration: 8000,
        })
      } else {
        // Step 2b: Update loader status to 'busy' and set current_task_id
        const loaderUpdates = selectedLoaders.map((loader) => 
          supabase
            .from("loaders")
            .update({ 
              status: "busy", 
              current_task_id: loadingTaskId 
            })
            .eq("id", loader.id)
        )

        // Execute all loader updates
        const updateResults = await Promise.allSettled(loaderUpdates)
        
        // Check for any failed updates
        const failedUpdates = updateResults.filter(result => result.status === 'rejected')
        if (failedUpdates.length > 0) {
          console.error("Some loader status updates failed:", failedUpdates)
          toast.error("Warning", {
            description: "Team members assigned but some status updates failed. Please check manually.",
            duration: 5000,
          })
        } else {
          console.log(`Successfully updated status for ${selectedLoaders.length} loaders to busy`)
        }

        toast.success("Loading task created successfully", {
          description: `Assigned ${selectedLoaders.length} team member(s). Redirecting to loading timer...`,
        })
      }

      // Step 3: Mark notification as read
      const { error: notificationReadError } = await supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("do_id", Number(doId))
      if (notificationReadError) {
        console.error("Failed to mark notification as read:", notificationReadError.message)
      } else {
        // Emit notification read event for real-time updates
        dataSyncEmitter.emit(DATA_REFRESH_EVENTS.NOTIFICATION_READ, { doId: Number(doId) })
      }

      // Emit loading task created event for real-time updates
      dataSyncEmitter.emit(DATA_REFRESH_EVENTS.LOADING_TASK_CREATED, { 
        loadingTaskId, 
        doId: Number(doId),
        supervisorId: dbUser,
        loadersCount: selectedLoaders.length
      })

      setTimeout(() => {
        router.push(`/loading-timer?id=${loadingTaskId}`)
      }, 1000)
    } catch (error) {
      console.error("Unexpected error:", error)
      toast.error("Failed to create loading task", {
        description: error instanceof Error ? error.message : "An unexpected error occurred.",
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-20 md:pb-0">
      <div className="relative max-w-md mx-auto p-4">
        <div className="absolute -top-16 left-1/2 -translate-x-1/2">
          <div className="flex items-center justify-center w-16 h-16 rounded-full border-2 border-gray-300 bg-white">
            <span className="text-xl font-medium text-gray-700">2.1</span>
          </div>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg shadow-sm">
          <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
            <div className="flex items-center gap-2">
              <Link href="/dashboard" className="text-gray-500 hover:text-gray-700 md:hidden">
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <h1 className="text-xl font-semibold text-gray-900">Loading Task</h1>
            </div>
            <div className="flex items-center gap-4">
              <button className="relative text-gray-500 hover:text-gray-700">
                <Bell className="h-5 w-5" />
                <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-red-500 flex items-center justify-center text-[10px] text-white">
                  2
                </span>
              </button>
              <Link href="/account" className="text-blue-500 hover:text-blue-700">
                <User className="h-5 w-5" />
              </Link>
            </div>
          </div>
          <div className="p-6 space-y-6">
            {/* DO Details Card */}
            {doId && doData && (
              <Card className="bg-blue-50 border-blue-200">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center space-x-2">
                    <span>📋</span>
                    <span>Assigned Delivery Order</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0">
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <span className="text-gray-600">DO Number:</span>
                      <p className="font-medium">{doData.do_number}</p>
                    </div>
                    <div>
                      <span className="text-gray-600">Vehicle:</span>
                      <p className="font-medium">{doData.vehicle_no || "N/A"}</p>
                    </div>
                    <div>
                      <span className="text-gray-600">Client Name:</span>
                      <p className="font-medium">{doData.client_name || "N/A"}</p>
                    </div>
                    <div>
                      <span className="text-gray-600">DO Date:</span>
                      <p className="font-medium">{new Date(doData.do_date).toLocaleDateString()}</p>
                    </div>
                  </div>
                  <Badge className="mt-3 bg-green-100 text-green-800 hover:bg-green-100">Ready for Loading</Badge>
                </CardContent>
              </Card>
            )}
            {/* Loading state */}
            {loading && (
              <div className="flex items-center justify-center p-4">
                <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600"></div>
                <span className="ml-2 text-gray-600">Loading DO details...</span>
              </div>
            )}
            <div className="space-y-4">
              <div>
                <Label htmlFor="bayNumber">Select Bay</Label>
                <Select
                  value={formData.bayNumber}
                  onValueChange={(value) => handleInputChange("bayNumber", value)}
                  disabled={isSubmitting}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select Bay" />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((bay) => (
                      <SelectItem key={bay} value={String(bay)}>
                        {bay}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {/* Estimated Duration Info Card */}
              {estimatedDurationMins !== null && (
                <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm">
                  <div className="flex items-center gap-2 text-blue-800">
                    <span>⏱️</span>
                    <span className="font-medium">Estimated Loading Duration:</span>
                    <span className="font-bold">
                      {estimatedDurationMins >= 60
                        ? `${Math.floor(estimatedDurationMins / 60)}h ${estimatedDurationMins % 60}m`
                        : `${estimatedDurationMins} min`}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-blue-600">
                    Start time will be set automatically when you click &quot;Start&quot;.
                  </p>
                  {doProducts.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {doProducts.map((p) => {
                        if (!p.product) return null
                        const tons = (p.quantity * p.product.unit_weight) / 1000
                        const unit = (p.product.unit || "").toLowerCase()
                        const rate = unit === "bag" || unit === "bags" ? 4.5 : 3
                        return (
                          <div key={p.product_id} className="text-xs text-blue-700">
                            {p.quantity} {p.product.unit} ({tons.toFixed(2)} T) × {rate} min/ton
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}
              {estimatedDurationMins === null && !loading && doProducts.length === 0 && doData && (
                <div className="rounded-lg border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
                  ⚠️ No products found for this DO. Duration will default to 0 minutes.
                </div>
              )}
              {/* Team Selection */}
              <div>
                <Label className="flex items-center gap-2">
                  <Users className="h-4 w-4" />
                  Select Team Members<span className="text-red-500">*</span>
                </Label>
                {/* Selected Loaders Display */}
                <div className="mt-2 space-y-2">
                  {selectedLoaders.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {selectedLoaders.map((loader) => (
                        <Badge key={loader.id} variant="secondary" className="flex items-center gap-2 px-3 py-1">
                          <Avatar className="h-5 w-5">
                            <AvatarFallback className="text-xs">{getInitials(loader.name)}</AvatarFallback>
                          </Avatar>
                          <span className="text-sm">{loader.name}</span>
                          <button
                            onClick={() => removeLoader(loader.id)}
                            className="ml-1 hover:bg-gray-200 rounded-full p-0.5"
                            disabled={isSubmitting}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </Badge>
                      ))}
                    </div>
                  )}
                  {/* Add Team Member Button */}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowLoaderSelector(!showLoaderSelector)}
                    disabled={isSubmitting || loadersLoading}
                    className="w-full justify-center"
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    {selectedLoaders.length === 0 ? "Add Team Members" : "Add More Members"}
                  </Button>
                  {/* Loader Selector */}
                  {showLoaderSelector && (
                    <Card className="border-2 border-blue-200">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm">Available Team Members</CardTitle>
                      </CardHeader>
                      <CardContent className="pt-0">
                        <ScrollArea className="h-48">
                          {loadersLoading ? (
                            <div className="flex items-center justify-center p-4">
                              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
                              <span className="ml-2 text-sm text-gray-600">Loading team members...</span>
                            </div>
                          ) : loaders.length === 0 ? (
                            <p className="text-sm text-gray-500 text-center p-4">No team members available</p>
                          ) : (
                            <div className="space-y-2">
                              {loaders
                                .filter((loader) => !selectedLoaders.find((sl) => sl.id === loader.id))
                                .map((loader) => (
                                  <button
                                    key={loader.id}
                                    onClick={() => addLoader(loader)}
                                    className="w-full flex items-center gap-3 p-2 hover:bg-gray-50 rounded-lg transition-colors"
                                  >
                                    <Avatar className="h-8 w-8">
                                      <AvatarFallback className="text-sm">{getInitials(loader.name)}</AvatarFallback>
                                    </Avatar>
                                    <div className="flex-1 text-left">
                                      <p className="text-sm font-medium">{loader.name}</p>
                                      {loader.phone && <p className="text-xs text-gray-500">{loader.phone}</p>}
                                    </div>
                                  </button>
                                ))}
                            </div>
                          )}
                        </ScrollArea>
                      </CardContent>
                    </Card>
                  )}
                  {selectedLoaders.length > 0 && (
                    <p className="text-xs text-gray-500">{selectedLoaders.length} team member(s) selected</p>
                  )}
                </div>
              </div>
            </div>
            <div className="flex justify-center pt-4">
              <Button
                className="w-32 rounded-full"
                onClick={handleSubmit}
                disabled={isSubmitting || selectedLoaders.length === 0}
              >
                {isSubmitting ? "Starting..." : "Start"}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Supervisor Mobile Footer Nav — same style as dashboard */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-lg border-t border-gray-200/50 px-1 py-2 shadow-2xl z-50">
        <div className="flex justify-around items-center max-w-full mx-auto gap-1">
          <Link
            href="/dashboard?tab=all"
            className="flex flex-col items-center py-2 px-1 rounded-2xl transition-all duration-300 min-w-[60px] max-w-[70px] text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          >
            <Package className="h-4 w-4 mb-1" />
            <span className="text-[9px] font-medium leading-tight">All</span>
          </Link>
          <Link
            href="/dashboard?tab=pending"
            className="flex flex-col items-center py-2 px-1 rounded-2xl transition-all duration-300 min-w-[60px] max-w-[70px] bg-gradient-to-t from-amber-500 to-amber-600 text-white shadow-lg scale-105"
          >
            <Clock className="h-4 w-4 mb-1" />
            <span className="text-[9px] font-medium leading-tight">Pending</span>
          </Link>
          <Link
            href="/dashboard?tab=active"
            className="flex flex-col items-center py-2 px-1 rounded-2xl transition-all duration-300 min-w-[60px] max-w-[70px] text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          >
            <PlayCircle className="h-4 w-4 mb-1" />
            <span className="text-[9px] font-medium leading-tight">Active</span>
          </Link>
          <Link
            href="/dashboard?tab=completed"
            className="flex flex-col items-center py-2 px-1 rounded-2xl transition-all duration-300 min-w-[60px] max-w-[70px] text-gray-500 hover:text-gray-700 hover:bg-gray-100"
          >
            <CheckCircle className="h-4 w-4 mb-1" />
            <span className="text-[9px] font-medium leading-tight">Completed</span>
          </Link>
        </div>
      </div>
    </div>
  )
}

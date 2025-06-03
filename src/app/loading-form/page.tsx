"use client"

import type React from "react"

import { useEffect, useState } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { ArrowLeft, X, Plus, Users } from "lucide-react"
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

interface Loader {
  id: number
  name: string
  phone?: string
  email?: string
  is_active: boolean
}

export default function LoadingForm() {
  const { user, isWareHouseIncharge } = useUser()
  const searchParams = useSearchParams()
  const router = useRouter()
  const doId = searchParams.get("do_id")
  const [loading, setLoading] = useState(false)
  const [doData, setDoData] = useState<any>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [dbUser, setDbUser] = useState(null)

  // Loaders state
  const [loaders, setLoaders] = useState<Loader[]>([])
  const [selectedLoaders, setSelectedLoaders] = useState<Loader[]>([])
  const [loadersLoading, setLoadersLoading] = useState(false)
  const [showLoaderSelector, setShowLoaderSelector] = useState(false)

  // Form data state
  const [formData, setFormData] = useState({
    doNumber: "",
    invoiceNumber: "",
    vehicleNo: "",
    bayNumber: "",
    plannedStartTime: "",
    plannedEndTime: "",
  })

  const supabase = createClientComponentClient()

  // Get today's date in the format DD-Mon-YYYY
  const today = new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })

  useEffect(() => {
    if (!doId) return

    const fetchDO = async () => {
      setLoading(true)
      const { data, error } = await supabase.from("do_master").select("*").eq("id", doId).single()

      if (error) {
        console.error("Error fetching DO data:", error.message)
      } else {
        setDoData(data)
        // Pre-fill form data when DO data is loaded
        setFormData((prev) => ({
          ...prev,
          doNumber: data.do_number || "",
          vehicleNo: data.vehicle_no || "",
          invoiceNumber: data.invoice_number || "",
        }))
      }
      setLoading(false)
    }

    fetchDO()
  }, [doId, supabase])

  useEffect(() => {
    const fetchDbUser = async () => {
      if (!user) return

      const { data, error } = await supabase.from("users").select("*").eq("auth_id", user.id).single()

      if (error) {
        console.error("Error fetching DB user:", error)
      } else {
        setDbUser(data.id)
      }
    }

    fetchDbUser()
  }, [user])

  // Fetch loaders from database
  useEffect(() => {
    const fetchLoaders = async () => {
      setLoadersLoading(true)
      const { data, error } = await supabase.from("loaders").select("*").eq("is_active", true).order("name")

      if (error) {
        console.error("Error fetching loaders:", error)
        toast.error("Failed to load team members")
      } else {
        setLoaders(data || [])
      }
      setLoadersLoading(false)
    }

    fetchLoaders()
  }, [supabase])

  const handleInputChange = (field: string, value: string) => {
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

  const handleSubmit = async (e: React.MouseEvent) => {
    e.preventDefault()

    // Validate required fields
    if (
      !formData.doNumber ||
      !formData.invoiceNumber ||
      !formData.vehicleNo ||
      !formData.bayNumber ||
      !formData.plannedStartTime ||
      !formData.plannedEndTime ||
      selectedLoaders.length === 0
    ) {
      toast.error("Validation Error", {
        description:
          selectedLoaders.length === 0
            ? "Please select at least one team member."
            : "Please fill in all required fields.",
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

    try {
      const today = new Date()
      const startTime = new Date(today.toDateString() + " " + formData.plannedStartTime)
      const startDateTime = new Date(startTime.getTime() - startTime.getTimezoneOffset() * 60000)

      const endTime = new Date(today.toDateString() + " " + formData.plannedEndTime)
      const endDateTime = new Date(endTime.getTime() - endTime.getTimezoneOffset() * 60000)

      // Step 1: Create loading task without team
      const { data: loadingTaskData, error: loadingTaskError } = await supabase
        .from("loading_tasks")
        .insert([
          {
            do_id: Number(doId),
            loading_date: new Date(),
            invoice_number: formData.invoiceNumber,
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
        throw new Error(loadingTaskError.message)
      }

      const loadingTaskId = loadingTaskData.id

      // Step 2: Insert selected loaders into loading_task_loaders table
      const loaderAssignments = selectedLoaders.map((loader) => ({
        loading_task_id: loadingTaskId,
        loader_id: loader.id,
      }))

      const { error: loadersError } = await supabase.from("loading_task_loaders").insert(loaderAssignments)

      if (loadersError) {
        // If loader assignment fails, we should ideally rollback the loading task
        // For now, we'll just log the error and continue
        console.error("Failed to assign loaders:", loadersError.message)
        toast.error("Warning", {
          description: "Loading task created but some team members couldn't be assigned.",
        })
      }

      toast.success("Loading task created successfully", {
        description: `Assigned ${selectedLoaders.length} team member(s). Redirecting to loading timer...`,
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
    <div className="min-h-screen bg-gray-50">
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
                <BellIcon className="h-5 w-5" />
                <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-red-500 flex items-center justify-center text-[10px] text-white">
                  2
                </span>
              </button>
              <Link href="/account" className="text-blue-500 hover:text-blue-700">
                <UserIcon className="h-5 w-5" />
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
                      <p className="font-medium">{doData.vehicle_no}</p>
                    </div>
                    <div>
                      <span className="text-gray-600">Client Name:</span>
                      <p className="font-medium">{doData.client_name}</p>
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
                <Label htmlFor="date">Date</Label>
                <Input id="date" value={today} readOnly className="bg-gray-50 cursor-not-allowed" />
              </div>

              <div>
                <Label htmlFor="doNumber">DO number</Label>
                {doData ? (
                  <Input id="doNumber" value={formData.doNumber} readOnly className="bg-gray-50 cursor-not-allowed" />
                ) : (
                  <Select value={formData.doNumber} onValueChange={(value) => handleInputChange("doNumber", value)}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select DO number" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="do-123">DO-123</SelectItem>
                      <SelectItem value="do-124">DO-124</SelectItem>
                      <SelectItem value="do-125">DO-125</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </div>

              <div>
                <Label htmlFor="invoiceNumber">Invoice No</Label>
                <Input
                  id="invoiceNumber"
                  value={formData.invoiceNumber}
                  onChange={(e) => handleInputChange("invoiceNumber", e.target.value)}
                  placeholder="Enter invoice number"
                  readOnly={!!doData}
                  className={doData ? "bg-gray-50 cursor-not-allowed" : ""}
                  disabled={isSubmitting}
                />
              </div>

              <div>
                <Label htmlFor="vehicleNo">Vehicle No</Label>
                <Input
                  id="vehicleNo"
                  value={formData.vehicleNo}
                  onChange={(e) => handleInputChange("vehicleNo", e.target.value)}
                  placeholder="Enter vehicle number"
                  readOnly={!!doData}
                  className={doData ? "bg-gray-50 cursor-not-allowed" : ""}
                  disabled={isSubmitting}
                />
              </div>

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
                    <SelectItem value="bay-1">Bay 1</SelectItem>
                    <SelectItem value="bay-2">Bay 2</SelectItem>
                    <SelectItem value="bay-3">Bay 3</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="plannedStartTime">Planned Start Time</Label>
                  <Input
                    id="plannedStartTime"
                    type="time"
                    value={formData.plannedStartTime}
                    onChange={(e) => handleInputChange("plannedStartTime", e.target.value)}
                    disabled={isSubmitting}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="plannedEndTime">Planned End Time</Label>
                  <Input
                    id="plannedEndTime"
                    type="time"
                    value={formData.plannedEndTime}
                    onChange={(e) => handleInputChange("plannedEndTime", e.target.value)}
                    disabled={isSubmitting}
                    required
                  />
                </div>
              </div>

              {/* Team Selection */}
              <div>
                <Label className="flex items-center gap-2">
                  <Users className="h-4 w-4" />
                  Select Team Members
                  <span className="text-red-500">*</span>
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
    </div>
  )
}

function BellIcon(props) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  )
}

function UserIcon(props) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  )
}

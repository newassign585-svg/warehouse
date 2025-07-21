"use client"

import DashboardHeader from "@/components/dashboard-header"
import LoadingTable from "@/components/loading-table"
import Sidebar from "@/components/sidebar"
import { useUser } from "@/lib/user-context"
import Link from "next/link"
import { CalendarIcon, CheckCircle, Clock, Package, Plus, BarChart3, AlertCircle } from "lucide-react"
import { useState, useEffect } from "react"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { format } from "date-fns"
import { cn } from "@/lib/utils"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Calendar as CalendarComponent } from "@/components/ui/calendar"

type Notification = {
  id: string
  title: string
  createdAt: string
  do_master?: {
    id: number
    do_number: string
    vehicle_no: string
    client: { name: string } | { name: string }[] | null // Updated to match actual structure
    do_date: string
    is_assigned: boolean
  }
}

// Helper function to safely extract client name (same as in other components)
const extractClientName = (client: { name: string } | { name: string }[] | null | undefined): string => {
  if (!client) return "N/A"
  if (Array.isArray(client)) {
    return client.length > 0 && client[0]?.name ? client[0].name : "N/A"
  }
  if (typeof client === "object" && "name" in client && client.name) {
    return client.name
  }
  return "N/A"
}

export default function LoadingDashboard() {
  const { user } = useUser()
  const [activeTab, setActiveTab] = useState("all")
  const [notifications, setNotifications] = useState<Notification[]>([])
  const supabase = createClientComponentClient()
  const [date, setDate] = useState<Date>(new Date())

  useEffect(() => {
    const fetchNotifications = async () => {
      if (!user?.id) return

      const { data: publicUser, error: userError } = await supabase
        .from("users")
        .select("id")
        .eq("auth_id", user.id)
        .single()

      if (userError) {
        console.error("Error fetching user from public.users:", userError.message)
        return
      }

      const publicUserId = publicUser.id

      // Updated query to properly fetch client relationship
      const { data: notifications, error: notifError } = await supabase
        .from("notifications")
        .select(`
          *,
          do_master (
            id,
            do_number,
            vehicle_no,
            do_date,
            is_assigned,
            client (name)
          )
        `)
        .eq("user_id", publicUserId)
        .eq("is_read", false)
        .order("created_at", { ascending: false })

      if (notifError) {
        console.error("Error fetching notifications:", notifError.message)
      } else {
        console.log("Raw notifications data:", notifications) // Debug log
        setNotifications(notifications || [])
      }
    }

    fetchNotifications()
  }, [user?.id, supabase])

  // const formatDate = (dateString: string) => {
  //   // Add validation for date string
  //   if (!dateString) return "N/A"
  //   const date = new Date(dateString)
  //   if (isNaN(date.getTime())) return "Invalid Date"

  //   return date.toLocaleDateString("en-US", {
  //     month: "short",
  //     day: "numeric",
  //     hour: "2-digit",
  //     minute: "2-digit",
  //   })
  // }

  const renderPendingContent = () => (
    <div className="space-y-4 p-4 bg-gradient-to-b from-amber-50/30 to-white min-h-screen">
      {notifications.length === 0 ? (
        <div className="text-center py-16">
          <div className="w-24 h-24 mx-auto mb-6 bg-gradient-to-br from-amber-100 to-yellow-200 rounded-full flex items-center justify-center">
            <Package className="h-12 w-12 text-amber-600" />
          </div>
          <h3 className="text-lg font-semibold text-gray-800 mb-2">All Caught Up!</h3>
          <p className="text-gray-500 text-sm">No pending tasks at the moment</p>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-gray-800">Pending Tasks</h2>
            <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">{notifications.length} New</Badge>
          </div>
          {notifications.map((note: Notification) => (
            <Card
              key={note.id}
              className="bg-white border-0 shadow-lg hover:shadow-xl transition-all duration-300 rounded-2xl overflow-hidden"
            >
              <CardContent className="p-0">
                <div className="relative">
                  <div className="absolute top-0 left-0 w-1 h-full bg-gradient-to-b from-amber-400 to-yellow-500"></div>
                  <div className="p-5 pl-6">
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex items-center space-x-4">
                        <div className="w-14 h-14 bg-gradient-to-br from-amber-400 to-yellow-500 rounded-2xl flex items-center justify-center shadow-lg">
                          <Package className="h-7 w-7 text-white" />
                        </div>
                        <div>
                          <h3 className="font-bold text-gray-900 text-base">{note.title}</h3>
                        </div>
                      </div>
                      <Badge className="bg-gradient-to-r from-red-100 to-pink-100 text-red-700 border-0 shadow-sm">
                        <AlertCircle className="h-3 w-3 mr-1" />
                        Urgent
                      </Badge>
                    </div>
                    {note.do_master && (
                      <div className="bg-gradient-to-r from-gray-50 to-blue-50/50 rounded-2xl p-4 mb-4 border border-gray-100">
                        <div className="grid grid-cols-2 gap-3 text-sm">
                          <div className="space-y-1">
                            <span className="text-gray-500 text-xs font-medium">DO Number</span>
                            <p className="font-bold text-gray-900">{note.do_master.do_number}</p>
                          </div>
                          <div className="space-y-1">
                            <span className="text-gray-500 text-xs font-medium">Vehicle</span>
                            <p className="font-bold text-blue-700">{note.do_master.vehicle_no}</p>
                          </div>
                          <div className="space-y-1">
                            <span className="text-gray-500 text-xs font-medium">Client</span>
                            {/* Fixed: Use extractClientName helper function */}
                            <p className="font-semibold text-gray-900 truncate">
                              {extractClientName(note.do_master.client)}
                            </p>
                          </div>
                          <div className="space-y-1">
                            <span className="text-gray-500 text-xs font-medium">Date</span>
                            <p className="font-semibold text-gray-900">
                              {note.do_master.do_date
                                ? new Date(note.do_master.do_date).toLocaleDateString("en-US", {
                                    month: "short",
                                    day: "numeric",
                                    year: "numeric",
                                  })
                                : "N/A"}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                    <Link
                      href={`/loading-form?do_id=${note.do_master?.id}`}
                      // onClick={() => handleStartLoading(note?.do_master!.id)}
                    >
                      <Button className="w-full bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 text-white rounded-2xl py-3 font-semibold shadow-lg hover:shadow-xl transition-all duration-300">
                        <Plus className="h-5 w-5 mr-2" />
                        Start Loading Process
                      </Button>
                    </Link>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </>
      )}
    </div>
  )

  const renderTabContent = () => {
    switch (activeTab) {
      case "all":
        return <LoadingTable filterStatus="all" />
      case "pending":
        return renderPendingContent()
      case "progress":
        return <LoadingTable filterStatus="in-progress" />
      case "completed":
        return <LoadingTable filterStatus="completed" />
      default:
        return <LoadingTable filterStatus="all" />
    }
  }

  return (
    <div className="flex min-h-screen bg-gradient-to-br from-gray-50 to-blue-50/30">
      <Sidebar />
      <main className="flex-1 min-w-0">
        <div className="relative h-full">
          <div className="h-full overflow-auto pb-20 md:pb-0">
            <div className="max-w-full mx-auto">
              <div className="bg-white border-b border-gray-200 shadow-sm">
                <DashboardHeader title="Loading Dashboard" notificationCount={notifications.length} />
              </div>

              {/* Desktop View */}
              <div className="hidden md:block p-6">
                <div className="bg-white border border-gray-200 rounded-2xl shadow-lg overflow-hidden">
                  <div className="bg-gradient-to-r from-blue-600 to-indigo-700 p-6 text-white">
                    <h2 className="text-2xl font-bold mb-2">Dashboard Overview</h2>
                    <p className="text-blue-100">Manage your loading operations efficiently</p>
                  </div>
                  <div className="p-6">
                    <div className="space-y-6">
                      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
                        <div className="flex items-center gap-3">
                          <Popover>
                            <PopoverTrigger asChild>
                              <Button
                                variant="outline"
                                className={cn(
                                  "w-[240px] justify-start text-left font-normal bg-white border border-gray-300 rounded-xl px-4 py-2 shadow-sm hover:bg-gray-50",
                                  !date && "text-muted-foreground",
                                )}
                              >
                                <CalendarIcon className="mr-2 h-4 w-4 text-gray-500" />
                                {date ? format(date, "PPP") : <span>Pick a date</span>}
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                              <CalendarComponent
                                mode="single"
                                selected={date}
                                onSelect={(newDate) => newDate && setDate(newDate)}
                                initialFocus
                              />
                            </PopoverContent>
                          </Popover>
                        </div>
                      </div>
                      <LoadingTable />
                    </div>
                  </div>
                </div>
              </div>

              {/* Mobile View */}
              <div className="md:hidden bg-gradient-to-b from-white to-gray-50/50 min-h-screen">
                {renderTabContent()}
              </div>
            </div>
          </div>

          {/* Enhanced Mobile Bottom Navigation */}
          <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-lg border-t border-gray-200/50 px-2 py-2 shadow-2xl">
            <div className="flex justify-around items-center max-w-md mx-auto">
              <button
                onClick={() => setActiveTab("all")}
                className={`flex flex-col items-center py-2 px-4 rounded-2xl transition-all duration-300 ${
                  activeTab === "all"
                    ? "bg-gradient-to-t from-blue-500 to-blue-600 text-white shadow-lg scale-105"
                    : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
                }`}
              >
                <BarChart3 className="h-5 w-5 mb-1" />
                <span className="text-xs font-medium">All</span>
              </button>

              <button
                onClick={() => setActiveTab("pending")}
                className={`flex flex-col items-center py-2 px-4 rounded-2xl transition-all duration-300 relative ${
                  activeTab === "pending"
                    ? "bg-gradient-to-t from-amber-400 to-yellow-500 text-white shadow-lg scale-105"
                    : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
                }`}
              >
                <div className="relative">
                  <Clock className="h-5 w-5 mb-1" />
                  {notifications.length > 0 && (
                    <div className="absolute -top-2 -right-2 w-5 h-5 bg-gradient-to-r from-red-500 to-pink-600 rounded-full flex items-center justify-center shadow-lg">
                      <span className="text-[10px] font-bold text-white">
                        {notifications.length > 9 ? "9+" : notifications.length}
                      </span>
                    </div>
                  )}
                </div>
                <span className="text-xs font-medium">Pending</span>
              </button>

              <button
                onClick={() => setActiveTab("progress")}
                className={`flex flex-col items-center py-2 px-4 rounded-2xl transition-all duration-300 ${
                  activeTab === "progress"
                    ? "bg-gradient-to-t from-orange-400 to-amber-500 text-white shadow-lg scale-105"
                    : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
                }`}
              >
                <Package className="h-5 w-5 mb-1" />
                <span className="text-xs font-medium">Progress</span>
              </button>

              <button
                onClick={() => setActiveTab("completed")}
                className={`flex flex-col items-center py-2 px-4 rounded-2xl transition-all duration-300 ${
                  activeTab === "completed"
                    ? "bg-gradient-to-t from-green-500 to-emerald-600 text-white shadow-lg scale-105"
                    : "text-gray-500 hover:text-gray-700 hover:bg-gray-100"
                }`}
              >
                <CheckCircle className="h-5 w-5 mb-1" />
                <span className="text-xs font-medium">Completed</span>
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

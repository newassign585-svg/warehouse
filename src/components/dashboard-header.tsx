"use client"

import { Bell, Info, Calendar, Package, Truck, Play } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import Link from "next/link"
import { useUser } from "@/lib/user-context"
import { useEffect, useState } from "react"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"

interface DashboardHeaderProps {
  title?: string
  notificationCount?: number
}

type Notification = {
  id: string
  title: string
  createdAt: string
  do_master?: {
    id: number
    do_number: string
    vehicle_no: string
    client: { name: string } | null // Allow client to be null
    do_date: string
    is_assigned: boolean
  }
}

export default function DashboardHeader({ title = "Loading Dashboard" }: DashboardHeaderProps) {
  const { user, isWareHouseIncharge } = useUser()
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [showModal, setShowModal] = useState(false)
  const supabase = createClientComponentClient()

  useEffect(() => {
    const fetchNotifications = async () => {
      if (!user?.id) return

      // Step 1: Get the user from public.users using auth_id
      const { data: publicUser, error: userError } = await supabase
        .from("users") // public.users
        .select("id")
        .eq("auth_id", user.id)
        .single()

      if (userError) {
        console.error("Error fetching user from public.users:", userError.message)
        setNotifications([]) // Ensure notifications are cleared on user fetch error
        return
      }

      const publicUserId = publicUser.id
      console.log("the public user id is", publicUserId)

      // Step 2: Get notifications for that user
      const { data: notificationsData, error: notifError } = await supabase
        .from("notifications")
        .select(`
          *,
          do_master (id, do_number, vehicle_no, do_date, is_assigned, client (name))
        `) // Removed the comment from here
        .eq("user_id", publicUserId)
        .eq("is_read", false)
        .order("created_at", { ascending: false })

      if (notifError) {
        console.error("Error fetching notifications:", notifError.message)
        setNotifications([]) // Explicitly set to empty array on error
      } else {
        // Cast notificationsData to Notification[] to ensure type correctness
        setNotifications((notificationsData as Notification[]) || [])
      }
    }
    fetchNotifications()
  }, [user?.id, supabase])

  if (isWareHouseIncharge) {
    title = "Dashboard"
  }

  const formatDate = (dateString: string) => {
    // Ensure dateString is valid before creating a Date object
    if (!dateString) return "N/A"
    const date = new Date(dateString)
    if (isNaN(date.getTime())) return "Invalid Date" // Check for invalid date
    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })
  }

  const handleStartLoading = async (doMasterId: number) => {
    console.log("the doMasterId is", doMasterId)
    try {
      // Uncomment and use this if you want to mark as read on start loading
      // const { error } = await supabase.from("notifications").update({ is_read: true }).eq("do_id", doMasterId)
      // if (error) {
      //   console.error("Failed to mark notification as read:", error.message)
      // }
    } catch (err) {
      console.error("Error updating notification:", err)
    } finally {
      setShowModal(false)
    }
  }

  return (
    <div className="flex items-center justify-between px-4 py-4 sm:px-6 sm:py-5 bg-white border-b border-gray-200">
      {/* Left spacer to balance the right-aligned buttons for centering the title */}
      <div className="w-20 sm:w-24 flex-shrink-0"></div>
      {/* Centered Title and Subtitle */}
      <div className="flex-1 text-center min-w-0 px-2">
        <h1 className="text-xl sm:text-2xl font-bold bg-gradient-to-r from-gray-900 to-gray-700 bg-clip-text text-transparent whitespace-nowrap overflow-hidden text-ellipsis">
          {title}
        </h1>
        <p className="text-sm text-gray-500 mt-1 whitespace-nowrap overflow-hidden text-ellipsis">
          Manage your operations efficiently
        </p>
      </div>
      {/* Right-aligned buttons (keep existing content) */}
      <div className="flex items-center gap-3 flex-shrink-0">
        {/* Enhanced Notification Bell with Modal */}
        <Dialog open={showModal} onOpenChange={setShowModal}>
          <DialogTrigger asChild>
            <div className="relative">
              <Button
                variant="ghost"
                size="sm"
                className="relative text-gray-500 hover:text-gray-700 p-3 rounded-2xl hover:bg-gradient-to-r hover:from-blue-50 hover:to-indigo-50 transition-all duration-300 group"
              >
                <Bell className="h-5 w-5 group-hover:scale-110 transition-transform duration-200" />
                {notifications.length > 0 && (
                  <div className="absolute -top-1 -right-1 min-w-[20px] h-5 bg-gradient-to-r from-red-500 to-pink-600 rounded-full flex items-center justify-center shadow-lg animate-pulse">
                    <span className="text-[10px] font-bold text-white px-1">
                      {notifications.length > 99 ? "99+" : notifications.length}
                    </span>
                  </div>
                )}
              </Button>
            </div>
          </DialogTrigger>
          <DialogContent className="sm:max-w-3xl max-h-[85vh] rounded-2xl overflow-hidden">
            <DialogHeader className="space-y-4 bg-gradient-to-r from-blue-600 to-indigo-700 text-white p-6 -m-6 mb-4">
              <DialogTitle className="flex items-center space-x-3 text-xl">
                <div className="w-10 h-10 bg-white/20 rounded-2xl flex items-center justify-center">
                  <Bell className="h-5 w-5" />
                </div>
                <span>Pending Tasks</span>
                {notifications.length > 0 && (
                  <Badge className="bg-white/20 text-white hover:bg-white/20 border-0">
                    {notifications.length} New
                  </Badge>
                )}
              </DialogTitle>
              <p className="text-blue-100 text-sm">Review and manage your pending loading tasks</p>
            </DialogHeader>
            <ScrollArea className="max-h-[55vh] pr-4">
              {notifications.length === 0 ? (
                <div className="text-center py-16">
                  <div className="w-20 h-20 mx-auto mb-6 bg-gradient-to-br from-blue-100 to-indigo-200 rounded-full flex items-center justify-center">
                    <Bell className="h-10 w-10 text-blue-600" />
                  </div>
                  <h3 className="text-lg font-semibold text-gray-800 mb-2">All Caught Up!</h3>
                  <p className="text-gray-500 text-sm">No pending notifications at the moment</p>
                  <p className="text-gray-400 text-xs mt-1">You&apos;re doing great!</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {notifications.map((note: Notification, index: number) => (
                    <Card
                      key={note.id}
                      className="hover:shadow-lg transition-all duration-300 rounded-2xl border-0 shadow-sm overflow-hidden"
                    >
                      <div className="relative">
                        <div className="absolute top-0 left-0 w-1 h-full bg-gradient-to-b from-amber-400 to-yellow-500"></div>
                        <CardHeader className="pb-3 pl-6">
                          <div className="flex items-start justify-between">
                            <CardTitle className="text-base font-bold text-gray-900 flex items-center space-x-3">
                              <div className="w-10 h-10 bg-gradient-to-br from-amber-400 to-yellow-500 rounded-xl flex items-center justify-center">
                                <Package className="h-5 w-5 text-white" />
                              </div>
                              <span>{note.title}</span>
                            </CardTitle>
                            <div className="flex items-center space-x-2 text-xs text-gray-500 bg-gray-50 px-3 py-1 rounded-full">
                              <Calendar className="h-3 w-3" />
                              <span>{formatDate(note.createdAt)}</span>
                            </div>
                          </div>
                        </CardHeader>
                        <CardContent className="pt-0 pl-6">
                          {note.do_master && (
                            <div className="bg-gradient-to-r from-gray-50 to-blue-50/50 rounded-2xl p-4 space-y-4 border border-gray-100">
                              <div className="flex items-center space-x-2 text-sm font-semibold text-gray-700">
                                <Truck className="h-4 w-4 text-blue-600" />
                                <span>Delivery Order Details</span>
                              </div>
                              <div className="grid grid-cols-2 gap-4 text-sm">
                                <div className="space-y-1">
                                  <span className="text-gray-500 text-xs font-medium">DO Number</span>
                                  <p className="font-bold text-gray-900">{note.do_master.do_number}</p>
                                </div>
                                <div className="space-y-1">
                                  <span className="text-gray-500 text-xs font-medium">Vehicle</span>
                                  <p className="font-bold text-blue-700">{note.do_master.vehicle_no}</p>
                                </div>
                                <div className="space-y-1">
                                  <span className="text-gray-500 text-xs font-medium">Client Name</span>
                                  {/* Corrected: Access client name from nested object */}
                                  <p className="font-semibold text-gray-900">{note.do_master.client?.name || "N/A"}</p>
                                </div>
                                <div className="space-y-1">
                                  <span className="text-gray-500 text-xs font-medium">Date</span>
                                  {/* Corrected: Use formatDate for do_date */}
                                  <p className="font-semibold text-gray-900">
                                    {note.do_master.do_date
                                      ? new Date(note.do_master.do_date).toLocaleDateString()
                                      : "N/A"}
                                  </p>
                                </div>
                                {note.do_master.is_assigned && (
                                  <div className="col-span-2">
                                    <Badge className="bg-gradient-to-r from-green-100 to-emerald-100 text-green-700 border-0">
                                      Assigned
                                    </Badge>
                                  </div>
                                )}
                              </div>
                              {/* Enhanced Start Loading Button */}
                              <div className="pt-3 border-t border-gray-200">
                                <Link
                                  href={`/loading-form?do_id=${note.do_master.id}`}
                                  onClick={() => handleStartLoading(note?.do_master!.id)}
                                >
                                  <Button className="w-full bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 text-white rounded-xl py-2 font-semibold shadow-lg hover:shadow-xl transition-all duration-300">
                                    <Play className="h-4 w-4 mr-2" />
                                    Start Loading Process
                                  </Button>
                                </Link>
                              </div>
                            </div>
                          )}
                        </CardContent>
                      </div>
                      {index < notifications.length - 1 && <Separator className="mt-4 mx-6" />}
                    </Card>
                  ))}
                </div>
              )}
            </ScrollArea>
            <div className="flex justify-between items-center pt-4 border-t border-gray-200">
              <div className="text-sm text-gray-500">
                {notifications.length > 0 ? `${notifications.length} pending tasks` : "No pending tasks"}
              </div>
              <Button variant="outline" onClick={() => setShowModal(false)} className="rounded-xl font-medium">
                Close
              </Button>
            </div>
          </DialogContent>
        </Dialog>
        {/* Enhanced Account Button */}
        <Link href="/account">
          <Button
            variant="ghost"
            size="sm"
            className="text-blue-500 hover:text-blue-700 hover:bg-gradient-to-r hover:from-blue-50 hover:to-indigo-50 p-3 rounded-2xl transition-all duration-300 group"
          >
            <Info className="h-5 w-5 group-hover:scale-110 transition-transform duration-200" />
          </Button>
        </Link>
        {/* Premium Badge
        <div className="hidden sm:flex items-center bg-gradient-to-r from-amber-100 to-yellow-100 text-amber-700 px-3 py-2 rounded-2xl border border-amber-200">
          <Sparkles className="h-4 w-4 mr-2" />
          <span className="text-xs font-semibold">Pro</span>
        </div> */}
      </div>
    </div>
  )
}

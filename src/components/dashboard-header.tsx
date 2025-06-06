"use client"

import { Bell, Info, Calendar, Package, Truck, Play } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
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
}

type Notification = {
  id: string
  title: string
  createdAt: string
  do_master?: {
    id: number
    do_number: string
    vehicle_no: string
    client_name: string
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
    // const fetchNotifications = async () => {
    //   if (!user?.id) return

    //   const { data, error } = await supabase
    //     .from("notifications")
    //     .select(`
    //       *,
    //       do_master (*)
    //     `)
    //     .eq("userId", user.id)
    //     .order("createdAt", { ascending: false })

    //   if (error) {
    //     console.error("Error fetching notifications:", error.message)
    //   } else {
    //     setNotifications(data || [])
    //   }
    // }
    

        const fetchNotifications = async () => {
      if (!user?.id) return

      // Step 1: Get the user from public.users using auth_id
      const { data: publicUser, error: userError } = await supabase
        .from('users') // public.users
        .select('id')
        .eq('auth_id', user.id)
        .single()

      if (userError) {
        console.error('Error fetching user from public.users:', userError.message)
        return
      }

      const publicUserId = publicUser.id
      console.log("the public user is is",publicUserId)

      // Step 2: Get notifications for that user
      const { data: notifications, error: notifError } = await supabase
        .from('notifications')
        .select(`
          *,
          do_master (*)
        `)
        .eq('user_id', publicUserId)
        .eq('is_read',false)
        .order('created_at', { ascending: false })

      if (notifError) {
        console.error('Error fetching notifications:', notifError.message)
      } else {
        setNotifications(notifications || [])
      }
    }

    fetchNotifications()
  }, [user?.id, supabase])

  if (isWareHouseIncharge) {
    title = "Dashboard"
  }

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })
  }

const handleStartLoading = async ( notificationId: number) => {
  console.log(" the notificationId is ",notificationId)
  try {
    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("do_id", notificationId)

    if (error) {
      console.error("Failed to mark notification as read:", error.message)
    }
  } catch (err) {
    console.error("Error updating notification:", err)
  } finally {
    setShowModal(false) 
  }
}

  return (
    <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4 bg-white">
      <h1 className="text-xl font-semibold text-gray-900">{title}</h1>
      <div className="flex items-center gap-4">
        <Dialog open={showModal} onOpenChange={setShowModal}>
          <DialogTrigger asChild>
            <Button variant="ghost" size="sm" className="relative text-gray-500 hover:text-gray-700 p-2">
              <Bell className="h-5 w-5" />
              {notifications.length > 0 && (
                <Badge className="absolute -top-1 -right-1 h-5 w-5 p-0 flex items-center justify-center text-[10px] bg-red-500 hover:bg-red-500">
                  {notifications.length > 99 ? "99+" : notifications.length}
                </Badge>
              )}
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-2xl max-h-[80vh]">
            <DialogHeader className="space-y-3">
              <DialogTitle className="flex items-center space-x-2 text-lg">
                <Bell className="h-5 w-5 text-blue-600" />
                <span>Notifications</span>
                {notifications.length > 0 && (
                  <Badge variant="secondary" className="ml-2">
                    {notifications.length}
                  </Badge>
                )}
              </DialogTitle>
            </DialogHeader>

            <ScrollArea className="max-h-[60vh] pr-4">
              {notifications.length === 0 ? (
                <div className="text-center py-12">
                  <Bell className="h-12 w-12 mx-auto mb-4 text-gray-300" />
                  <p className="text-gray-500 text-sm">No notifications found</p>
                  <p className="text-gray-400 text-xs mt-1">You&apos;re all caught up!</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {notifications.map((note: Notification, index: number) => (
                    <Card key={note.id} className="hover:shadow-sm transition-shadow">
                      <CardHeader className="pb-3">
                        <div className="flex items-start justify-between">
                          <CardTitle className="text-base font-medium text-gray-900 flex items-center space-x-2">
                            <Package className="h-4 w-4 text-blue-600" />
                            <span>{note.title}</span>
                          </CardTitle>
                          <div className="flex items-center space-x-2 text-xs text-gray-500">
                            <Calendar className="h-3 w-3" />
                            <span>{formatDate(note.createdAt)}</span>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="pt-0">
                        {note.do_master && (
                          <div className="bg-gray-50 rounded-lg p-4 space-y-3">
                            <div className="flex items-center space-x-2 text-sm font-medium text-gray-700">
                              <Truck className="h-4 w-4" />
                              <span>Delivery Order Details</span>
                            </div>
                            <div className="grid grid-cols-2 gap-4 text-sm">
                              <div>
                                <span className="text-gray-500">DO Number:</span>
                                <p className="font-medium">{note.do_master.do_number}</p>
                              </div>
                              <div>
                                <span className="text-gray-500">Vehicle:</span>
                                <p className="font-medium">{note.do_master.vehicle_no}</p>
                              </div>
                              <div>
                                <span className="text-gray-500">Client Name:</span>
                                <p className="font-medium">{note.do_master.client_name}</p>
                              </div>
                              <div>
                                <span className="text-gray-500">Date:</span>
                                <p className="font-medium">{new Date(note.do_master.do_date).toLocaleDateString()}</p>
                              </div>
                              {note.do_master.is_assigned && (
                                <div className="col-span-2">
                                  <span className="text-gray-500">Status:</span>
                                  <Badge className="ml-2 bg-green-100 text-green-800 hover:bg-green-100">
                                    Assigned
                                  </Badge>
                                </div>
                              )}
                            </div>

                            {/* Start New Loading Button */}
                            <div className="pt-3 border-t border-gray-200">
                              <Link
                                href={`/loading-form?do_id=${note.do_master.id}`}
                                onClick={() => handleStartLoading(note?.do_master!.id)}
                              >
                                <Button className="w-full bg-green-600 hover:bg-green-700 text-white" size="sm">
                                  <Play className="h-4 w-4 mr-2" />
                                  Start New Loading
                                </Button>
                              </Link>
                            </div>
                          </div>
                        )}
                      </CardContent>
                      {index < notifications.length - 1 && <Separator className="mt-4" />}
                    </Card>
                  ))}
                </div>
              )}
            </ScrollArea>

            <div className="flex justify-end pt-4 border-t">
              <Button variant="outline" onClick={() => setShowModal(false)}>
                Close
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        <Link href="/account">
          <Button variant="ghost" size="sm" className="text-blue-500 hover:text-blue-700 hover:bg-blue-50 p-2">
            <Info className="h-5 w-5" />
          </Button>
        </Link>
      </div>
    </div>
  )
}

"use client"

import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { InvoiceSelect } from "./invoice-select"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"

export default function LoadingForm() {
  const searchParams = useSearchParams()
  const doId = searchParams.get("do_id")
  const [loading, setLoading] = useState(false)
  const [doData, setDoData] = useState<any>(null)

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
      }
      setLoading(false)
    }

    fetchDO()
  }, [doId, supabase])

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
            {/* DO Details Card - Show if DO ID is provided and data is loaded */}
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
                      <span className="text-gray-600">Bay:</span>
                      <p className="font-medium">{doData.bay_no}</p>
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
                  <Input id="doNumber" value={doData.do_number} readOnly className="bg-gray-50 cursor-not-allowed" />
                ) : (
                  <Select>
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

              <InvoiceSelect />

              <div>
                <Label htmlFor="vehicleNo">Vehicle No</Label>
                <Input
                  id="vehicleNo"
                  placeholder="Enter vehicle number"
                  defaultValue={doData?.vehicle_no || ""}
                  readOnly={!!doData}
                  className={doData ? "bg-gray-50 cursor-not-allowed" : ""}
                />
              </div>

              <div>
                <Label htmlFor="bayNo">Bay No</Label>
                <Input
                  id="bayNo"
                  placeholder="Enter bay number"
                  defaultValue={doData?.bay_no || ""}
                  readOnly={!!doData}
                  className={doData ? "bg-gray-50 cursor-not-allowed" : ""}
                />
              </div>

              <div>
                <Label htmlFor="team">Select Team</Label>
                <Select>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select team" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="team-a">Team A</SelectItem>
                    <SelectItem value="team-b">Team B</SelectItem>
                    <SelectItem value="team-c">Team C</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex justify-center pt-4">
              <Link href="/loading-timer">
                <Button className="w-32 rounded-full">Start</Button>
              </Link>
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

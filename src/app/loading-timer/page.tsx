import { ArrowLeft, Plus, Edit, Clock } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"

export default function LoadingTimer() {
  return (
    <div className="min-h-screen bg-gray-50">
      <div className="relative max-w-3xl mx-auto p-4">
        <div className="absolute -top-16 left-1/2 -translate-x-1/2">
          <div className="flex items-center justify-center w-16 h-16 rounded-full border-2 border-gray-300 bg-white">
            <span className="text-xl font-medium text-gray-700">2.2</span>
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-lg shadow-sm">
          <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
            <div className="flex items-center gap-2">
              <Link href="/loading-form" className="text-gray-500 hover:text-gray-700 md:hidden">
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <h1 className="text-xl font-semibold text-gray-900">Loading Task: Timer</h1>
            </div>
            <div className="flex items-center gap-4">
              <Link href="/account" className="text-blue-500 hover:text-blue-700">
                <UserIcon className="h-5 w-5" />
              </Link>
            </div>
          </div>

          <div className="p-6 space-y-6">
            {/* Info Section */}
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              <div>
                <Label className="text-xs text-gray-500">Date</Label>
                <p className="text-sm font-medium">6th Dec 2022</p>
              </div>
              <div>
                <Label className="text-xs text-gray-500">Start Time</Label>
                <div className="flex items-center gap-1">
                  <p className="text-sm font-medium">12AM</p>
                  <Clock className="h-3.5 w-3.5 text-blue-500" />
                </div>
              </div>
              <div>
                <Label className="text-xs text-gray-500">DO No</Label>
                <div className="flex items-center gap-1">
                  <p className="text-sm font-medium">X123</p>
                  <Edit className="h-3.5 w-3.5 text-gray-500" />
                </div>
              </div>
              <div>
                <Label className="text-xs text-gray-500">Vehicle No</Label>
                <div className="flex items-center gap-1">
                  <p className="text-sm font-medium">MH 12 FX 3535</p>
                  <Edit className="h-3.5 w-3.5 text-gray-500" />
                </div>
              </div>
              <div>
                <Label className="text-xs text-gray-500">Status</Label>
                <Badge variant="outline" className="bg-yellow-50 text-yellow-700 border-yellow-200 mt-1">
                  In progress
                </Badge>
              </div>
              <div className="flex items-end">
                <Button variant="outline" size="sm" className="text-xs h-7 gap-1">
                  <Plus className="h-3.5 w-3.5" /> Add member
                </Button>
              </div>
            </div>

            {/* Dispatch Details */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-base font-medium">Dispatch Details</h2>
                <Button variant="ghost" size="sm" className="h-7 text-xs text-blue-600">
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add row
                </Button>
              </div>
              <div className="border rounded-md overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 border-b">
                      <th className="px-3 py-2 text-left font-medium text-gray-500">Product</th>
                      <th className="px-3 py-2 text-left font-medium text-gray-500">Qty</th>
                      <th className="px-3 py-2 text-left font-medium text-gray-500">Unit</th>
                      <th className="px-3 py-2 text-left font-medium text-gray-500">Tonnage</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b">
                      <td className="px-3 py-2">
                        <Input value="Steel" className="h-8 text-sm" />
                      </td>
                      <td className="px-3 py-2">
                        <Input type="number" value="5" className="h-8 text-sm w-16" />
                      </td>
                      <td className="px-3 py-2">
                        <Input value="Box" className="h-8 text-sm w-16" />
                      </td>
                      <td className="px-3 py-2">
                        <Input value="35" className="h-8 text-sm w-20" />
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2">
                        <Input value="Viro" className="h-8 text-sm" />
                      </td>
                      <td className="px-3 py-2">
                        <Input type="number" value="1" className="h-8 text-sm w-16" />
                      </td>
                      <td className="px-3 py-2">
                        <Input value="Box" className="h-8 text-sm w-16" />
                      </td>
                      <td className="px-3 py-2">
                        <Input value="31" className="h-8 text-sm w-20" />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Timer Display */}
            <div className="bg-blue-50 border border-blue-100 rounded-md p-3 flex items-center justify-center">
              <div className="text-center">
                <p className="text-sm text-blue-700 mb-1">Elapsed Time</p>
                <p className="text-2xl font-bold text-blue-800">00:45:12</p>
              </div>
            </div>

            {/* Remark */}
            <div>
              <Label htmlFor="remark">Remark</Label>
              <Textarea id="remark" placeholder="Add any remarks here..." className="min-h-[80px]" />
            </div>

            {/* Action Buttons */}
            <div className="flex justify-center gap-4 pt-2">
              <Link href="/dashboard">
                <Button variant="outline" className="w-28">
                  Submit
                </Button>
              </Link>
              <Link href="/dashboard">
                <Button className="w-28">Complete</Button>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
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

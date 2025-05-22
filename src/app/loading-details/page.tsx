import { ArrowLeft, Edit } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"

export default function LoadingDetails() {
  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-4xl mx-auto p-4">
        <div className="bg-white border border-gray-200 rounded-lg shadow-sm">
          <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
            <div className="flex items-center gap-2">
              <Link href="/dashboard" className="text-gray-500 hover:text-gray-700">
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <h1 className="text-xl font-semibold text-gray-900">Loading Details</h1>
            </div>
            <div className="flex items-center gap-4">
              <button className="relative text-gray-500 hover:text-gray-700">
                <BellIcon className="h-5 w-5" />
                <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-red-500 flex items-center justify-center text-[10px] text-white">
                  1
                </span>
              </button>
              <Link href="/account" className="text-blue-500 hover:text-blue-700">
                <UserIcon className="h-5 w-5" />
              </Link>
            </div>
          </div>

          <div className="p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
              <div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="text-gray-500 text-xs">DO Date</Label>
                    <p className="text-sm font-medium">6th Dec 2022</p>
                  </div>
                  <div>
                    <Label className="text-gray-500 text-xs">DO No</Label>
                    <p className="text-sm font-medium">X123</p>
                  </div>
                  <div>
                    <Label className="text-gray-500 text-xs">Loading Date</Label>
                    <p className="text-sm font-medium">10th Dec 2022</p>
                  </div>
                  <div className="relative">
                    <Label className="text-gray-500 text-xs">Vehicle No</Label>
                    <div className="flex items-center">
                      <Input value="MH 12 FX 3535" className="h-7 py-1 text-sm font-medium" />
                      <Edit className="h-3.5 w-3.5 text-gray-500 absolute right-2" />
                    </div>
                  </div>
                </div>
              </div>
              <div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="text-gray-500 text-xs">Start Time</Label>
                    <p className="text-sm font-medium">12PM</p>
                  </div>
                  <div>
                    <Label className="text-gray-500 text-xs">End Time</Label>
                    <p className="text-sm font-medium">1PM</p>
                  </div>
                  <div>
                    <Label className="text-gray-500 text-xs">Status</Label>
                    <p className="text-sm font-medium">Shutdown</p>
                  </div>
                  <div className="relative">
                    <Label className="text-gray-500 text-xs">Bay No</Label>
                    <div className="flex items-center">
                      <Input value="5" className="h-7 py-1 text-sm font-medium" />
                      <Edit className="h-3.5 w-3.5 text-gray-500 absolute right-2" />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="border rounded-md mb-8">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-gray-50">
                    <th className="px-4 py-2 text-left font-medium text-gray-500">Product</th>
                    <th className="px-4 py-2 text-left font-medium text-gray-500">Invoice Qty</th>
                    <th className="px-4 py-2 text-left font-medium text-gray-500">Loading Qty</th>
                    <th className="px-4 py-2 text-left font-medium text-gray-500">Unit</th>
                    <th className="px-4 py-2 text-left font-medium text-gray-500">Tonnage</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b">
                    <td className="px-4 py-3">Steel Coil 7kg</td>
                    <td className="px-4 py-3">5</td>
                    <td className="px-4 py-3">5</td>
                    <td className="px-4 py-3">Box</td>
                    <td className="px-4 py-3">35</td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3">Viro Bar</td>
                    <td className="px-4 py-3">1</td>
                    <td className="px-4 py-3">1</td>
                    <td className="px-4 py-3">Box</td>
                    <td className="px-4 py-3">31</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="mb-8">
              <div className="flex items-center gap-2 mb-2">
                <Label className="text-gray-700">Remark</Label>
                <Edit className="h-4 w-4 text-gray-500" />
              </div>
              <Textarea defaultValue="Truck was late as team member was sick" className="min-h-[80px] text-sm" />
            </div>

            <div className="flex justify-center gap-4">
              <Link href="/dashboard">
                <Button variant="outline" className="w-24">
                  Cancel
                </Button>
              </Link>
              <Link href="/dashboard">
                <Button className="w-24">Submit</Button>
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

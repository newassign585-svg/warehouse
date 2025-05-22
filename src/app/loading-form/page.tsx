import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export default function LoadingForm() {
  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="max-w-2xl mx-auto bg-white rounded-lg shadow-sm border border-gray-200">
        <div className="p-6">
          <div className="flex items-center gap-2 mb-6">
            <Link href="/dashboard" className="text-gray-500 hover:text-gray-700">
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <h1 className="text-xl font-semibold">New Loading (Form 2.1)</h1>
          </div>

          <form className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <Label htmlFor="vehicleNo">Vehicle Number</Label>
                <Input id="vehicleNo" placeholder="Enter vehicle number" />
              </div>

              <div className="space-y-2">
                <Label htmlFor="invoiceNo">Invoice Number</Label>
                <Input id="invoiceNo" placeholder="Enter invoice number" />
              </div>

              <div className="space-y-2">
                <Label htmlFor="driver">Driver Name</Label>
                <Input id="driver" placeholder="Enter driver name" />
              </div>

              <div className="space-y-2">
                <Label htmlFor="tonage">Tonage</Label>
                <Input id="tonage" type="number" placeholder="Enter tonage" />
              </div>

              <div className="space-y-2">
                <Label htmlFor="startTime">Start Time</Label>
                <Input id="startTime" type="time" />
              </div>

              <div className="space-y-2">
                <Label htmlFor="estimatedEnd">Estimated End Time</Label>
                <Input id="estimatedEnd" type="time" />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="notes">Notes</Label>
              <textarea
                id="notes"
                rows={3}
                className="w-full min-h-[80px] rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Additional notes"
              ></textarea>
            </div>

            <div className="flex justify-end space-x-4 pt-4">
              <Link href="/dashboard">
                <Button variant="outline">Cancel</Button>
              </Link>
              <Link href="/dashboard">
                <Button>Start Loading</Button>
              </Link>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}

"use client"

import { useState } from "react"
import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "sonner"
import { supabase } from "@/lib/supabaseClient" 


export default function CreateDO() {
  const [formData, setFormData] = useState({
    doNumber: "",
    doDate: new Date().toISOString().split("T")[0],
    vehicleNo: "",
    bayNo: "",
  })
  const [isSubmitting, setIsSubmitting] = useState(false)
  const router = useRouter()




const handleSubmit = async (e) => {
  e.preventDefault()

  const { data, error } = await supabase
    .from("do_master")
    .insert([
      {
        do_number: formData.doNumber,
        do_date: formData.doDate,
        vehicle_no: formData.vehicleNo,
        bay_no: formData.bayNo,
      },
    ])

      if (error) {
        console.error("Error creating DO:", error)
        toast.error("Error Creating DO", {
          description: error.message || "Failed to create DO. Please try again.",
        })
      } else {
        console.log("DO created:", data)
        toast.success("DO Created Successfully!", {
          description: `DO ${formData.doNumber} has been created and will be assigned to an available Loading Supervisor.`,
        })
        router.push("/dashboard")
      }
}


  const handleInputChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="relative max-w-2xl mx-auto p-4">
        <div className="absolute -top-16 left-1/2 -translate-x-1/2">
          <div className="flex items-center justify-center w-16 h-16 rounded-full border-2 border-gray-300 bg-white">
            <span className="text-xl font-medium text-gray-700">1</span>
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-lg shadow-sm">
          <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
            <div className="flex items-center gap-2">
              <Link href="/dashboard" className="text-gray-500 hover:text-gray-700">
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <h1 className="text-xl font-semibold text-gray-900">Create New DO</h1>
            </div>
          </div>

          <div className="p-6">
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <Label htmlFor="doNumber">DO Number</Label>
                  <Input
                    id="doNumber"
                    value={formData.doNumber}
                    onChange={(e) => handleInputChange("doNumber", e.target.value)}
                    placeholder="Enter DO number"
                    required
                    disabled={isSubmitting}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="doDate">DO Date</Label>
                  <Input
                    id="doDate"
                    type="date"
                    value={formData.doDate}
                    onChange={(e) => handleInputChange("doDate", e.target.value)}
                    required
                    disabled={isSubmitting}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="vehicleNo">Vehicle Number</Label>
                  <Input
                    id="vehicleNo"
                    value={formData.vehicleNo}
                    onChange={(e) => handleInputChange("vehicleNo", e.target.value)}
                    placeholder="Enter vehicle number"
                    required
                    disabled={isSubmitting}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="bayNo">Bay Number</Label>
                  <Select
                    onValueChange={(value) => handleInputChange("bayNo", value)}
                    disabled={isSubmitting}
                    value={formData.bayNo}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select bay number" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="B1">Bay 1</SelectItem>
                      <SelectItem value="B2">Bay 2</SelectItem>
                      <SelectItem value="B3">Bay 3</SelectItem>
                      <SelectItem value="B4">Bay 4</SelectItem>
                      <SelectItem value="B5">Bay 5</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="bg-blue-50 border border-blue-100 rounded-md p-4">
                <h3 className="text-sm font-medium text-blue-800 mb-2">Assignment Information</h3>
                <p className="text-sm text-blue-700">
                  This DO will be automatically assigned to the next available Loading Supervisor once created.
                </p>
              </div>

              <div className="flex justify-end space-x-4 pt-4">
                <Link href="/dashboard">
                  <Button variant="outline" disabled={isSubmitting}>
                    Cancel
                  </Button>
                </Link>
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? "Creating DO..." : "Create DO"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}

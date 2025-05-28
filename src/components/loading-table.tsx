'use client'

import { useEffect, useState } from "react"
import { useUser } from "@/lib/user-context"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import Link from "next/link"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"

type DOEntry = {
  id: number
  do_number: string
  do_date: string
  vehicle_no: string
  bay_no: string
  is_assigned: boolean
}

const loadingData = [
  {
    vehicleNo: "MH12 FX 3520",
    invoiceNo: "AC5123",
    duration: "59m",
    tonage: "30",
    status: "completed",
  },
  {
    vehicleNo: "MH12 FX 3535",
    invoiceNo: "AC5133",
    duration: "61m",
    tonage: "33",
    status: "in-progress",
  },
  {
    vehicleNo: "MH12 FX 3540",
    invoiceNo: "AC5143",
    duration: "55m",
    tonage: "30",
    status: "completed",
  },
  {
    vehicleNo: "MH12 FX 3545",
    invoiceNo: "AC5153",
    duration: "58m",
    tonage: "30",
    status: "completed",
  },
]

export default function LoadingTable() {
  const { user, isWareHouseIncharge } = useUser()
  const supabase = createClientComponentClient()
  const [warehouseDOData, setWarehouseDOData] = useState<DOEntry[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const fetchDOs = async () => {
      if (!isWareHouseIncharge) return

      setLoading(true)
      const { data, error } = await supabase.from("do_master").select("*")

      if (error) {
        console.error("Error fetching DOs:", error.message)
      } else {
        setWarehouseDOData(data as DOEntry[])
      }

      setLoading(false)
    }

    fetchDOs()
  }, [isWareHouseIncharge])

  if (!user) {
    return <div className="p-4 text-gray-500">Loading user...</div>
  }

  return (
    <div className="border border-gray-200 rounded-md overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow className="bg-gray-50">
            {isWareHouseIncharge ? (
              <>
                <TableHead>DO Number</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Vehicle No</TableHead>
                <TableHead>Bay No</TableHead>
                <TableHead>Status</TableHead>
              </>
            ) : (
              <>
                <TableHead>Vehicle No</TableHead>
                <TableHead>Invoice No</TableHead>
                <TableHead>Duration</TableHead>
                <TableHead>Tonage</TableHead>
                <TableHead>Status</TableHead>
              </>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {isWareHouseIncharge
            ? warehouseDOData.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{row.do_number}</TableCell>
                  <TableCell>{new Date(row.do_date).toLocaleString()}</TableCell>
                  <TableCell>
                    <Link
                      href={row.is_assigned ? "/loading-timer" : "/loading-details"}
                      className="text-blue-600 hover:underline"
                    >
                      {row.vehicle_no}
                    </Link>
                  </TableCell>
                  <TableCell>{row.bay_no}</TableCell>
                  <TableCell>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        row.is_assigned ? "bg-green-100 text-green-800" : "bg-yellow-100 text-yellow-800"
                      }`}
                    >
                      {row.is_assigned ? "Assigned" : "Not Assigned"}
                    </span>

                  </TableCell>
                </TableRow>
              ))
            : loadingData.map((row, index) => (
                <TableRow key={index}>
                  <TableCell>
                    <Link
                      href={row.status === "in-progress" ? "/loading-timer" : "/loading-details"}
                      className="text-blue-600 hover:underline"
                    >
                      {row.vehicleNo}
                    </Link>
                  </TableCell>
                  <TableCell>{row.invoiceNo}</TableCell>
                  <TableCell>{row.duration}</TableCell>
                  <TableCell>{row.tonage}</TableCell>
                  <TableCell>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        row.status === "in-progress"
                          ? "bg-yellow-100 text-yellow-800"
                          : "bg-green-100 text-green-800"
                      }`}
                    >
                      {row.status === "in-progress" ? "In Progress" : "Completed"}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
        </TableBody>
      </Table>
      {isWareHouseIncharge && loading && (
        <div className="p-4 text-sm text-gray-500">Loading DOs from Supabase...</div>
      )}
    </div>
  )
}

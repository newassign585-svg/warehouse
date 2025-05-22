import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import Link from "next/link"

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
  return (
    <div className="border border-gray-200 rounded-md overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow className="bg-gray-50">
            <TableHead className="font-medium">Vehicle No</TableHead>
            <TableHead className="font-medium">Invoice No</TableHead>
            <TableHead className="font-medium">Duration</TableHead>
            <TableHead className="font-medium">Tonage</TableHead>
            <TableHead className="font-medium">Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loadingData.map((row, index) => (
            <TableRow key={index}>
              <TableCell>
                {row.status === "in-progress" ? (
                  <Link href="/loading-timer" className="text-blue-600 hover:underline">
                    {row.vehicleNo}
                  </Link>
                ) : (
                  <Link href="/loading-details" className="text-blue-600 hover:underline">
                    {row.vehicleNo}
                  </Link>
                )}
              </TableCell>
              <TableCell>{row.invoiceNo}</TableCell>
              <TableCell>{row.duration}</TableCell>
              <TableCell>{row.tonage}</TableCell>
              <TableCell>
                {row.status === "in-progress" ? (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800">
                    In Progress
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                    Completed
                  </span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

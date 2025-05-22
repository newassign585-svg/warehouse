import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import Link from "next/link"

const loadingData = [
  {
    vehicleNo: "MH12 FX 3520",
    invoiceNo: "AC5123",
    duration: "59m",
    tonage: "30",
  },
  {
    vehicleNo: "MH12 FX 3535",
    invoiceNo: "AC5133",
    duration: "61m",
    tonage: "33",
  },
  {
    vehicleNo: "MH12 FX 3540",
    invoiceNo: "AC5143",
    duration: "55m",
    tonage: "30",
  },
  {
    vehicleNo: "MH12 FX 3545",
    invoiceNo: "AC5153",
    duration: "58m",
    tonage: "30",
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
          </TableRow>
        </TableHeader>
        <TableBody>
          {loadingData.map((row, index) => (
            <TableRow key={index}>
              <TableCell>
                <Link href="/loading-details" className="text-blue-600 hover:underline">
                  {row.vehicleNo}
                </Link>
              </TableCell>
              <TableCell>{row.invoiceNo}</TableCell>
              <TableCell>{row.duration}</TableCell>
              <TableCell>{row.tonage}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

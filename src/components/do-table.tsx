import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import Link from "next/link"

const doData = [
  {
    doNumber: "DO-001",
    doDate: "2024-01-15",
    vehicleNo: "MH12 FX 3520",
    bayNo: "B1",
    isAssigned: true,
    assignedTo: "Loading SV 1",
    status: "In Progress",
  },
  {
    doNumber: "DO-002",
    doDate: "2024-01-15",
    vehicleNo: "MH12 FX 3535",
    bayNo: "B2",
    isAssigned: false,
    assignedTo: null,
    status: "Pending Assignment",
  },
  {
    doNumber: "DO-003",
    doDate: "2024-01-14",
    vehicleNo: "MH12 FX 3540",
    bayNo: "B3",
    isAssigned: true,
    assignedTo: "Loading SV 2",
    status: "Completed",
  },
  {
    doNumber: "DO-004",
    doDate: "2024-01-14",
    vehicleNo: "MH12 FX 3545",
    bayNo: "B1",
    isAssigned: true,
    assignedTo: "Loading SV 1",
    status: "Completed",
  },
]

export default function DOTable() {
  return (
    <div className="border border-gray-200 rounded-md overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow className="bg-gray-50">
            <TableHead className="font-medium">DO Number</TableHead>
            <TableHead className="font-medium">DO Date</TableHead>
            <TableHead className="font-medium">Vehicle No</TableHead>
            <TableHead className="font-medium">Bay No</TableHead>
            <TableHead className="font-medium">Assigned To</TableHead>
            <TableHead className="font-medium">Status</TableHead>
            <TableHead className="font-medium">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {doData.map((row, index) => (
            <TableRow key={index}>
              <TableCell>
                <Link href={`/do-details/${row.doNumber}`} className="text-blue-600 hover:underline">
                  {row.doNumber}
                </Link>
              </TableCell>
              <TableCell>{row.doDate}</TableCell>
              <TableCell>{row.vehicleNo}</TableCell>
              <TableCell>{row.bayNo}</TableCell>
              <TableCell>{row.assignedTo || "Not Assigned"}</TableCell>
              <TableCell>
                {row.status === "In Progress" ? (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800">
                    In Progress
                  </span>
                ) : row.status === "Completed" ? (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                    Completed
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
                    Pending Assignment
                  </span>
                )}
              </TableCell>
              <TableCell>
                {!row.isAssigned && <button className="text-blue-600 hover:underline text-sm">Assign</button>}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

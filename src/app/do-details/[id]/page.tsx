"use client"

import { useEffect, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { Button } from "@/components/ui/button"
import { ArrowLeft, Printer, Loader2, AlertCircle } from "lucide-react"
import dayjs from "dayjs"
import Sidebar from "@/components/sidebar"

interface DODetails {
  id: number
  do_number: string
  do_date: string | null
  created_at: string | null
  vehicle_no: string | null
  client_name: string | null
  transporter_name: string | null
}

interface ProductData {
  id: number
  name: string
  product_code: string
  unit_weight: number
  planned_quantity: number
  unit: string
}

interface DoMasterProductData {
  product_id: number
  quantity: number
  product:
  | { id: number; name: string; product_code: string; unit_weight: number; unit: string | null }
  | Array<{ id: number; name: string; product_code: string; unit_weight: number; unit: string | null }>
}

export default function DODetailsPage() {
  const params = useParams()
  const router = useRouter()
  const doId = params.id as string
  const [doDetails, setDoDetails] = useState<DODetails | null>(null)
  const [products, setProducts] = useState<ProductData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [printing, setPrinting] = useState(false)
  const supabase = createClientComponentClient()

  useEffect(() => {
    async function fetchDODetails() {
      if (!doId) return
      setLoading(true)
      try {
        const { data: doData, error: doError } = await supabase
          .from("do_master")
          .select(`
            id, do_number, do_date, vehicle_no, created_at,
            client:client_id ( name ),
            transporter:transporter_id ( name ),
            do_master_products (
              product_id,
              quantity,
              product:product_id ( id, name, product_code, unit_weight, unit )
            )
          `)
          .eq("id", doId)
          .single()

        if (doError) throw doError
        if (!doData) { setError("DO not found"); return }

        const clientObj = Array.isArray(doData.client) ? doData.client[0] : doData.client
        const transporterObj = Array.isArray(doData.transporter) ? doData.transporter[0] : doData.transporter

        const processedProducts: ProductData[] = []
        if (doData.do_master_products && doData.do_master_products.length > 0) {
          doData.do_master_products.forEach((item: DoMasterProductData) => {
            const product = Array.isArray(item.product) ? item.product[0] : item.product
            if (product) {
              processedProducts.push({
                id: product.id,
                name: product.name,
                product_code: product.product_code || "",
                unit_weight: product.unit_weight || 0,
                planned_quantity: item.quantity,
                unit: product.unit || "Bags",
              })
            }
          })
        }

        setDoDetails({
          id: doData.id,
          do_number: doData.do_number,
          do_date: doData.do_date,
          created_at: doData.created_at,
          vehicle_no: doData.vehicle_no,
          client_name: clientObj?.name || null,
          transporter_name: transporterObj?.name || null,
        })
        setProducts(processedProducts)
      } catch (err) {
        console.error("Error fetching DO details:", err)
        setError(err instanceof Error ? err.message : "Failed to fetch DO details")
      } finally {
        setLoading(false)
      }
    }
    fetchDODetails()
  }, [doId, supabase])

  const handlePrint = async () => {
    setPrinting(true)
    try {
      const res = await fetch("/api/generate-slip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ doId: Number(doId) }),
      })
      if (!res.ok) throw new Error("Failed to generate PDF")
      const blob = await res.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `loading-slip-${doDetails?.do_number || doId}.pdf`
      a.click()
      window.URL.revokeObjectURL(url)
    } catch (err) {
      console.error("PDF download error:", err)
    } finally {
      setPrinting(false)
    }
  }

  const doDate = doDetails?.do_date ? dayjs(doDetails.do_date).format("DD/MM/YYYY") : ""
  const letters = "abcdefgh"

  // Checklist items for page 2
  const leftChecklist = [
    "1) Any broken wooden Plank/Platform.",
    "2) Any sharp Nail, Angle, Projecting Out.",
    "3) Any bad smell of chemical, fish etc.",
    "4) Is Lorry / Tanker body clean?",
    "5) Is body / Tarpaulin dry & clean?",
    "6) Is Tarpaulin quality OK?",
    "7) Is Tarpaulin sizes sufficient?",
    "8) Rope is thick & its quality OK?",
    "9) Reverse Horn is provided and working properly (Audible)",
    "10) Broken / Damage wheel nuts",
    "11) Condition of Cab Mountings, Door, Floor and Steps",
    "12) Is Lorry used earlier for Coal, Oil, Chemical, fish, Mud?",
    "13) Main horn is provided and working properly (Audible)",
    "14) All Tyres must be in good condition (Tread depth min 1.6mm)",
  ]

  const rightChecklist = [
    { text: "16) Headlights, side indicators and backlights are provided & functioning properly" },
    { text: "17) The Main brakes & hand brakes are in good condition" },
    { text: "18) Are mirrors available and in good condition" },
    { text: "19) Availability of reflective stickers over the Vehicle (Front: White, Side: Yellow, back: red) min. 50 mm width along with breakdown Triangle" },
    { text: "20) Are windshield intact and wipers working?" },
    { text: "21) Vehicle documents (DL, FC, PUC, RC) ETC." },
  ]

  const docChecks = ["Driving License", "Lorry Permit", "Insurance Receipt", "Tax Receipts", "Lorry Fitness Cert", "RTO Permit", "PUC Certificate", "", ""]
  const secLeftLabels = ["Lorry No", "Transporter", "Driver Name", "Cleaner Name", "Taken on - Date", "Taken on - Time", "", "", ""]
  const secRightLabels = ["Lorry Checked By -", "", "Security Officer/Supervisor", "", "Any Other Remarks", "", "", "", ""]

  if (loading) {
    return (
      <div className="flex h-screen bg-gray-50">
        <Sidebar />
        <div className="flex-1 flex items-center justify-center">
          <div className="flex items-center space-x-3">
            <Loader2 className="h-6 w-6 animate-spin text-blue-500" />
            <span className="text-gray-600 font-medium">Loading...</span>
          </div>
        </div>
      </div>
    )
  }

  if (error || !doDetails) {
    return (
      <div className="flex h-screen bg-gray-50">
        <Sidebar />
        <div className="flex-1 flex items-center justify-center">
          <div className="bg-white p-6 rounded-lg shadow-sm border text-center max-w-md">
            <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
            <p className="text-gray-600 mb-4">{error || "DO not found"}</p>
            <Button onClick={() => router.back()} variant="outline">
              <ArrowLeft className="h-4 w-4 mr-2" /> Go Back
            </Button>
          </div>
        </div>
      </div>
    )
  }

  const doTime = doDetails.created_at 
    ? new Date(doDetails.created_at).toLocaleTimeString("en-IN", { 
        hour: "2-digit", 
        minute: "2-digit", 
        hour12: true, 
        timeZone: "Asia/Kolkata" 
      }).toLowerCase() 
    : ""

  const secLeftVals = [
    doDetails.vehicle_no || "",
    doDetails.transporter_name || "",
    "", "", "", "", "", "", "",
  ]

  return (
    <div className="flex min-h-screen bg-gray-100">
      <div className="print:hidden min-h-screen">
        <Sidebar />
      </div>

      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top bar */}
        <div className="print:hidden bg-white border-b border-gray-200 px-6 py-3 flex-shrink-0">
          <div className="flex items-center justify-between">
            <Button onClick={() => router.back()} variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4 mr-2" /> Back
            </Button>
            <Button onClick={handlePrint} disabled={printing} className="flex items-center gap-2">
              {printing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
              {printing ? "Generating..." : "Print Slip"}
            </Button>
          </div>
        </div>

        {/* Scrollable slip preview */}
        <div className="flex-1 overflow-y-auto py-6 px-4">
          {/* ═══ PAGE 1 — FINISHED GOODS LOADING SLIP ═══ */}
          <div className="mx-auto bg-white shadow-lg border border-gray-300" style={{ width: "217mm", minHeight: "288mm", padding: "7mm 7mm", fontFamily: "Helvetica, Arial, sans-serif", fontSize: "9px" }}>

            {/* Header */}
            <div className="text-center mb-1">
              <div style={{ fontSize: "14px", fontWeight: "bold" }}>HINDUSTAN UNILEVER LIMITED</div>
              <div style={{ fontSize: "11px", fontWeight: "bold" }}>FINISHED GOODS LOADING SLIP</div>
            </div>

            {/* Loading Slip No / Date */}
            <table className="w-full border border-black" style={{ borderCollapse: "collapse", marginBottom: "0" }}>
              <tbody>
                <tr>
                  <td className="border border-black px-2 py-1" style={{ fontSize: "9px", fontWeight: "bold" }}>
                    LOADING SLIP NO.: <span style={{ fontSize: "13px", marginLeft: "12px" }}>{doDetails.do_number}</span>
                  </td>
                  <td className="border border-black px-2 py-1 text-right" style={{ fontSize: "9px", fontWeight: "bold", width: "35%" }}>
                    DATE: <span style={{ fontWeight: "normal", marginLeft: "8px" }}>{doDate}</span>
                  </td>
                </tr>
              </tbody>
            </table>

            {/* A) Security Dept */}
            <table className="w-full border border-black" style={{ borderCollapse: "collapse", marginTop: "-1px" }}>
              <tbody>
                <tr>
                  <td colSpan={4} className="border border-black px-2 py-0.5" style={{ fontSize: "9px", fontWeight: "bold" }}>
                    A) Security Dept
                  </td>
                </tr>
                {secLeftLabels.slice(0, 7).map((label, i) => (
                  <tr key={i}>
                    <td className="border border-black px-2 py-0.5" style={{ fontSize: "8px", width: "30%" }}>
                      {label && <><span>{label}</span>{secLeftVals[i] && <span className="ml-3">{secLeftVals[i]}</span>}</>}
                    </td>
                    <td className="border border-black px-2 py-0.5" style={{ fontSize: "7.5px", width: "25%" }}>
                      {docChecks[i] || ""}
                    </td>
                    <td className="border border-black px-2 py-0.5" style={{ fontSize: "7.5px", width: "12%" }}>
                      {docChecks[i] ? "Yes / No" : ""}
                    </td>
                    <td className="border border-black px-2 py-0.5" style={{ fontSize: "7.5px", width: "33%" }}>
                      {secRightLabels[i]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* REMARKS */}
            <table className="w-full border border-black" style={{ borderCollapse: "collapse", marginTop: "-1px" }}>
              <tbody>
                <tr>
                  <td className="border border-black px-2 py-1" style={{ fontSize: "9px", fontWeight: "bold", height: "18px" }}>
                    REMARKS :
                  </td>
                </tr>
              </tbody>
            </table>

            {/* B) Depot / RS Name */}
            <table className="w-full border border-black" style={{ borderCollapse: "collapse", marginTop: "-1px" }}>
              <tbody>
                <tr>
                  <td colSpan={3} className="border border-black px-2 py-0.5" style={{ fontSize: "9px", fontWeight: "bold" }}>
                    B) Depot / RS Name : <span style={{ fontWeight: "normal", marginLeft: "12px" }}>{doDetails.client_name || ""}</span>
                  </td>
                </tr>
                <tr>
                  <td colSpan={3} className="border border-black px-2 py-0.5" style={{ fontSize: "8px" }}>
                    L  R  No :
                  </td>
                </tr>
                <tr>
                  <td className="border border-black px-2 py-0.5" style={{ fontSize: "8px", fontWeight: "bold", width: "50%" }}>
                    Finished goods to be loaded :
                  </td>
                  <td className="border border-black px-2 py-0.5 text-center" style={{ fontSize: "8px", fontWeight: "bold", width: "25%" }}>
                    UM (Bags / CLDs)
                  </td>
                  <td className="border border-black px-2 py-0.5 text-center" style={{ fontSize: "8px", fontWeight: "bold", width: "25%" }}>
                    Qty (MT / Kgs.)
                  </td>
                </tr>
                {Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i}>
                    <td className="border border-black px-2 py-0.5" style={{ fontSize: "8px" }}>
                      {letters[i]}) {i < products.length ? (
                        <><span style={{ fontWeight: "bold" }}>{products[i].product_code}</span> - {products[i].name}</>
                      ) : ""}
                    </td>
                    <td className="border border-black px-2 py-0.5 text-center" style={{ fontSize: "8px" }}>
                      {i < products.length ? `${products[i].planned_quantity} ${products[i].unit}` : ""}
                    </td>
                    <td className="border border-black px-2 py-0.5 text-center" style={{ fontSize: "8px" }}>
                      {i < products.length ? `${(products[i].planned_quantity * products[i].unit_weight / 1000).toFixed(2)} MT` : ""}
                    </td>
                  </tr>
                ))}
                <tr>
                  <td className="border border-black px-2 py-1" style={{ fontSize: "7.5px" }}>
                    Sign by Despatch Clerk:
                  </td>
                  <td colSpan={2} className="border border-black px-2 py-1 text-right" style={{ fontSize: "7.5px" }}>
                    Date / Time of Slip Issued: <span className="ml-4">{doDate} {doTime}</span>
                  </td>
                </tr>
              </tbody>
            </table>

            {/* C) BSR Dept - Top */}
            <table className="w-full border border-black" style={{ borderCollapse: "collapse", marginTop: "-1px" }}>
              <tbody>
                <tr>
                  <td colSpan={4} className="border border-black px-2 py-0.5" style={{ fontSize: "9px", fontWeight: "bold" }}>
                    C) BSR Dept.
                  </td>
                </tr>
                <tr>
                  <td className="border border-black px-2 py-0.5 text-center" style={{ fontSize: "7.5px", fontWeight: "bold", width: "15%" }}>BSR</td>
                  <td className="border border-black px-2 py-0.5 text-center" style={{ fontSize: "7.5px", fontWeight: "bold", width: "25%" }}>Loading Started at</td>
                  <td className="border border-black px-2 py-0.5 text-center" style={{ fontSize: "7.5px", fontWeight: "bold", width: "25%" }}>Loading Finished</td>
                  <td className="border border-black px-2 py-0.5 text-center" style={{ fontSize: "7.5px", fontWeight: "bold", width: "35%" }}>Name of Loading Contractor</td>
                </tr>
                <tr><td className="border border-black px-2 py-2" /><td className="border border-black" /><td className="border border-black" /><td className="border border-black" /></tr>
                <tr><td className="border border-black px-2 py-2" /><td className="border border-black" /><td className="border border-black" /><td className="border border-black" /></tr>
                <tr><td className="border border-black px-2 py-2" /><td className="border border-black" /><td className="border border-black" /><td className="border border-black" /></tr>
                <tr><td className="border border-black px-2 py-2" /><td className="border border-black" /><td className="border border-black" /><td className="border border-black" /></tr>
              </tbody>
            </table>

            {/* BSR Product Detail Table */}
            <table className="w-full border border-black" style={{ borderCollapse: "collapse", marginTop: "-1px" }}>
              <thead>
                <tr>
                  <td className="border border-black px-1 py-0.5 text-center" style={{ fontSize: "7px", fontWeight: "bold", width: "8%" }}>BSR</td>
                  <td className="border border-black px-1 py-0.5 text-center" style={{ fontSize: "7px", fontWeight: "bold", width: "18%" }}>PRODUCT</td>
                  <td className="border border-black px-1 py-0.5 text-center" style={{ fontSize: "7px", fontWeight: "bold", width: "9%" }}>BAGS</td>
                  <td className="border border-black px-1 py-0.5 text-center" style={{ fontSize: "7px", fontWeight: "bold", width: "15%" }}>DATE/SHIFT</td>
                  <td className="border border-black px-1 py-0.5 text-center" style={{ fontSize: "7px", fontWeight: "bold", width: "18%" }}>PRODUCT</td>
                  <td className="border border-black px-1 py-0.5 text-center" style={{ fontSize: "7px", fontWeight: "bold", width: "9%" }}>BAGS</td>
                  <td className="border border-black px-1 py-0.5 text-center" style={{ fontSize: "7px", fontWeight: "bold", width: "23%" }}>DATE/SHIFT</td>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: Math.max(products.length, 13) }).map((_, i) => (
                  <tr key={i} style={{ height: "16px" }}>
                    <td className="border border-black" style={{ fontSize: "7px" }} />
                    <td className="border border-black" style={{ fontSize: "7px" }} />
                    <td className="border border-black" style={{ fontSize: "7px" }} />
                    <td className="border border-black" style={{ fontSize: "7px" }} />
                    <td className="border border-black" style={{ fontSize: "7px" }} />
                    <td className="border border-black" style={{ fontSize: "7px" }} />
                    <td className="border border-black" style={{ fontSize: "7px" }} />
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Signatures */}
            <table className="w-full border border-black" style={{ borderCollapse: "collapse", marginTop: "-1px" }}>
              <tbody>
                <tr>
                  <td className="border border-black px-2 py-0.5 text-center" style={{ fontSize: "7.5px", width: "28%" }}>LOADING SUPERVISOR</td>
                  <td className="border border-black px-2 py-0.5 text-center" style={{ fontSize: "7.5px", width: "20%" }}>SECURITY</td>
                  <td className="border border-black px-2 py-0.5 text-center" style={{ fontSize: "7.5px", width: "26%" }}>Transporter Sign.</td>
                  <td className="border border-black px-2 py-0.5 text-center" style={{ fontSize: "7.5px", width: "26%" }}>Driver&apos;s Sign.</td>
                </tr>
                <tr>
                  <td className="border border-black" style={{ height: "28px" }} />
                  <td className="border border-black" />
                  <td className="border border-black" />
                  <td className="border border-black" />
                </tr>
              </tbody>
            </table>

            {/* D) FG Loading */}
            <table className="w-full border border-black" style={{ borderCollapse: "collapse", marginTop: "-1px" }}>
              <tbody>
                <tr>
                  <td className="border border-black px-2 py-1" style={{ fontSize: "7.5px", width: "33%" }}>
                    <div style={{ fontWeight: "bold" }}>D) FG Loading as per Slip :</div>
                    <div>Checked / Found</div>
                    <div>Correct</div>
                  </td>
                  <td className="border border-black px-2 py-1" style={{ fontSize: "7.5px", width: "33%" }}>
                    <div>Invoice Prepared &amp;</div>
                    <div>released at</div>
                  </td>
                  <td className="border border-black px-2 py-1" style={{ fontSize: "7.5px", width: "34%" }}>
                    <div>Invoice / Annx. No.</div>
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="mt-1" style={{ fontSize: "6.5px", fontWeight: "bold" }}>
              Note : ** To be used for Loading of Finished Goods, DFA, Pitch, Low Volatile &amp; Cr Glycerine.
            </div>
          </div>

          {/* ═══ PAGE 2 — LORRY / TANKER CHECKING SLIP ═══ */}
          <div className="mx-auto bg-white shadow-lg border border-gray-300 mt-6" style={{ width: "217mm", minHeight: "288mm", padding: "6mm 7mm", fontFamily: "Helvetica, Arial, sans-serif", fontSize: "9px" }}>

            {/* Top grid table */}
            <table className="w-full border border-black" style={{ borderCollapse: "collapse" }}>
              <tbody>
                {Array.from({ length: 22 }).map((_, r) => (
                  <tr key={r}>
                    {Array.from({ length: 7 }).map((_, c) => (
                      <td key={c} className="border border-black" style={{ height: "18px", width: `${100 / 7}%` }} />
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Lorry / Tanker Checking Slip */}
            <div className="mt-3" style={{ fontSize: "11px", fontWeight: "bold", marginBottom: "8px" }}>
              Lorry / Tanker Checking Slip
            </div>

            <div className="flex gap-4">
              {/* Left checklist */}
              <div style={{ width: "55%" }}>
                {leftChecklist.map((item, i) => (
                  <div key={i} className="flex justify-between" style={{ fontSize: "7px", lineHeight: "1.7" }}>
                    <span>{item}</span>
                    <span className="ml-2 whitespace-nowrap">Yes / No</span>
                  </div>
                ))}
              </div>

              {/* Right checklist */}
              <div style={{ width: "45%" }}>
                {rightChecklist.map((item, i) => (
                  <div key={i} className="flex justify-between" style={{ fontSize: "7px", lineHeight: "1.7", marginBottom: "2px" }}>
                    <span>{item.text}</span>
                    <span className="ml-2 whitespace-nowrap">Yes / No</span>
                  </div>
                ))}

                <div className="mt-4" style={{ fontSize: "8px" }}>
                  <div className="flex items-center gap-2 mb-3">
                    <span style={{ fontWeight: "bold" }}>Validity upto :</span>
                    <span className="flex-1 border-b border-black" />
                  </div>
                  <div className="flex items-center gap-2">
                    <span style={{ fontWeight: "bold" }}>Signature :</span>
                    <span className="flex-1 border-b border-black" />
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom signatures */}
            <div className="flex justify-between mt-8 px-8">
              <div className="text-center">
                <div className="border-t border-black" style={{ width: "140px", marginBottom: "4px" }} />
                <span style={{ fontSize: "9px", fontWeight: "bold" }}>Security Guard</span>
              </div>
              <div className="text-center">
                <div className="border-t border-black" style={{ width: "140px", marginBottom: "4px" }} />
                <span style={{ fontSize: "9px", fontWeight: "bold" }}>Loading Supervisor</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

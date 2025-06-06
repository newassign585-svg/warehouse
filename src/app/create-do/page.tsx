"use client"

import { useState,useEffect } from "react"
import { ArrowLeft, Plus, Trash2, Package } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { toast } from "sonner"
import { supabase } from "@/lib/supabaseClient" 


interface Product {
  id: number
  productCode: string
  quantity: string
}

interface FormData {
  doNumber: string
  doDate: string
  vehicleNo: string
  clientName: string
  invoiceNumber: string
}

interface SupabaseProductRow {
  id: number
  product_code: string
}



const useProductCodes = () => {
  const [productCodes, setProductCodes] = useState<{ value: string, label: string }[]>([])

  useEffect(() => {
    const fetchProductCodes = async () => {
      const { data, error } = await supabase
        .from('product')
        .select('product_code, name')

      if (error) {
        console.error('Error fetching product codes:', error)
        return
      }

      const formatted = data.map((product: { product_code: string, name: string }) => ({
        value: product.product_code,
        label: product.name
      }))

      setProductCodes(formatted)
    }

    fetchProductCodes()
  }, [])

  return productCodes
}

export default function CreateDO() {
    const productCodes = useProductCodes()

  const [formData, setFormData] = useState({
    doNumber: "",
    doDate: new Date().toISOString().split("T")[0],
    vehicleNo: "",
    clientName: "",
    invoiceNumber:""
  })

  const [products, setProducts] = useState([{ id: 1, productCode: "", quantity: "" }])

  const [isSubmitting, setIsSubmitting] = useState(false)
  const router = useRouter()


const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
  e.preventDefault()
  setIsSubmitting(true)

  const validProducts = products.filter(
    (p: Product) => p.productCode && p.quantity
  )
  if (validProducts.length === 0) {
    toast.error("Validation Error", {
      description: "Please add at least one product with quantity.",
    })
    setIsSubmitting(false)
    return
  }

  try {
    // Step 1: Insert into do_master
    const { data: doMasterData, error: doMasterError } = await supabase
      .from("do_master")
      .insert([
        {
          do_number: formData.doNumber,
          do_date: formData.doDate,
          vehicle_no: formData.vehicleNo,
          client_name: formData.clientName,
          invoice_number: formData.invoiceNumber,
        },
      ])
      .select()

    if (doMasterError) {
      throw doMasterError
    }

    const doMasterId: number = doMasterData?.[0]?.id

    // Step 2: Get product_id for each productCode
    const productCodes = validProducts.map((p) => p.productCode)
    const { data: productData, error: productError } = await supabase
      .from("product")
      .select("id, product_code")
      .in("product_code", productCodes)

    if (productError) {
      throw productError
    }

    const productCodeToIdMap: Record<string, number> = {}
    ;(productData as SupabaseProductRow[]).forEach((product) => {
      productCodeToIdMap[product.product_code] = product.id
    })

    const doMasterProductsData = validProducts.map((p) => ({
      do_master_id: doMasterId,
      product_id: productCodeToIdMap[p.productCode],
      quantity: Number(p.quantity),
    }))

    // Step 3: Insert into do_master_products
    const { error: joinInsertError } = await supabase
      .from("do_master_products")
      .insert(doMasterProductsData)

    if (joinInsertError) {
      throw joinInsertError
    }

    // Step 4: Success
    toast.success("DO Created Successfully!", {
      description: `DO ${formData.doNumber} has been created with ${validProducts.length} product(s).`,
    })

    // Reset form
    setFormData({
      doNumber: "",
      doDate: new Date().toISOString().split("T")[0],
      vehicleNo: "",
      clientName: "",
      invoiceNumber: "",
    })

    setProducts([{ id: 1, productCode: "", quantity: "" }])

    // Redirect after a short delay
    setTimeout(() => {
      router.push("/dashboard")
    }, 1500)
  } catch (error: unknown) {
    console.error("Unexpected error:", error)
    toast.error("Error Creating DO", {
      description:"An unexpected error occurred. Please try again.",
    })
  } finally {
    setIsSubmitting(false)
  }
}



  const handleInputChange = (field: keyof FormData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
  }

  const addProduct = () => {
    const newId = Math.max(...products.map((p) => p.id)) + 1
    setProducts([...products, { id: newId, productCode: "", quantity: "" }])
  }

  const removeProduct = (id:number) => {
    if (products.length > 1) {
      setProducts(products.filter((p) => p.id !== id))
    }
  }

  const updateProduct = (
    id: number,
    field: keyof Product,
    value: string
  ) => {
    setProducts(products.map((p) =>
      p.id === id ? { ...p, [field]: value } : p
    ))
  }


  return (
    <div className="min-h-screen bg-gray-50">
      <div className="relative max-w-4xl mx-auto p-4">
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
            <form onSubmit={handleSubmit} className="space-y-8">
              {/* Basic Information */}
              <div>
                <h2 className="text-lg font-medium text-gray-900 mb-4">Basic Information</h2>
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
                    <Label htmlFor="clientName">Client Name</Label>
                    <Input
                      id="clientName"
                      value={formData.clientName}
                      onChange={(e) => handleInputChange("clientName", e.target.value)}
                      placeholder="Enter client name"
                      required
                      disabled={isSubmitting}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="invoiceNumber">Invoice Number</Label>
                    <Input
                      id="Invoice Number"
                      value={formData.invoiceNumber}
                      onChange={(e) => handleInputChange("invoiceNumber", e.target.value)}
                      placeholder="Enter invoice number"
                      required
                      disabled={isSubmitting}
                    />
                  </div>
                </div>
              </div>

              {/* Products Section */}
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-medium text-gray-900 flex items-center gap-2">
                    <Package className="h-5 w-5" />
                    Products
                  </h2>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addProduct}
                    disabled={isSubmitting}
                    className="flex items-center gap-2"
                  >
                    <Plus className="h-4 w-4" />
                    Add Product
                  </Button>
                </div>

                <div className="space-y-4">
                  {products.map((product, index) => (
                    <Card key={product.id} className="border border-gray-200">
                      <CardHeader className="pb-3">
                        <CardTitle className="text-sm font-medium text-gray-700 flex items-center justify-between">
                          <span>Product {index + 1}</span>
                          {products.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => removeProduct(product.id)}
                              disabled={isSubmitting}
                              className="text-red-500 hover:text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="pt-0">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <Label htmlFor={`productCode-${product.id}`}>Product Code</Label>
                            <Select
                              value={product.productCode}
                              onValueChange={(value) => updateProduct(product.id, "productCode", value)}
                              disabled={isSubmitting}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Select product code" />
                              </SelectTrigger>
                              <SelectContent>
                                {productCodes.map((code) => (
                                  <SelectItem key={code.value} value={code.value}>
                                    <div className="flex flex-col">
                                      <span className="font-medium">{code.value}</span>
                                      <span className="text-xs text-gray-500">{code.label}</span>
                                    </div>
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="space-y-2">
                            <Label htmlFor={`quantity-${product.id}`}>Quantity</Label>
                            <Input
                              id={`quantity-${product.id}`}
                              type="number"
                              min="1"
                              value={product.quantity}
                              onChange={(e) => updateProduct(product.id, "quantity", e.target.value)}
                              placeholder="Enter quantity"
                              disabled={isSubmitting}
                            />
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>


              {/* Action Buttons */}
              <div className="flex justify-end space-x-4 pt-4 border-t border-gray-200">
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

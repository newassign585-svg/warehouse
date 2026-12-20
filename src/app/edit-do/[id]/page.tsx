"use client"

import { useEffect, useState, Suspense } from "react"
import { useRouter, useParams, useSearchParams } from "next/navigation"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Loader2, Save, ArrowLeft, Plus, Trash2, Package, AlertCircle, Info } from "lucide-react"
import { toast } from "@/hooks/use-toast"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import Sidebar from "@/components/sidebar"
import type {
  DOData,
  Product,
  Transporter,
  ProductFormData,
  NewProductForm,
  FormData,
  DOUpdateData,
  ProductInsertData,
} from "@/types/do-types"

interface DoMasterProduct {
  id: number
  quantity: number
  product_id: Product
}

interface Client {
  id: number
  name: string
}

function EditDOPageContent() {
  const router = useRouter()
  const params = useParams()
  const doId = params.id as string
  const [loading, setLoading] = useState<boolean>(true)
  const [saving, setSaving] = useState<boolean>(false)
  const [doData, setDoData] = useState<DOData | null>(null)
  const [availableProducts, setAvailableProducts] = useState<Product[]>([])
  const [availableTransporters, setAvailableTransporters] = useState<Transporter[]>([])
  const [availableClients, setAvailableClients] = useState<Client[]>([])
  const [error, setError] = useState<string | null>(null)
  const [addProductDialogOpen, setAddProductDialogOpen] = useState<boolean>(false)

  // Form state
  const [formData, setFormData] = useState<FormData>({
    do_number: "",
    do_date: "",
    vehicle_no: "",
    client_id: "",
    transporter_id: "",
  })

  const searchParams = useSearchParams()

  // Enhanced navigation function that preserves date filter
  const navigateWithDateFilter = (path: string) => {
    const dateFilter = searchParams.get("date")
    if (dateFilter) {
      const separator = path.includes("?") ? "&" : "?"
      router.push(`${path}${separator}date=${dateFilter}`)
    } else {
      router.push(path)
    }
  }

  const [products, setProducts] = useState<ProductFormData[]>([])
  const [newProduct, setNewProduct] = useState<NewProductForm>({
    product_id: "",
    quantity: "",
  })

  const supabase = createClientComponentClient()

  // Fetch DO data and related information
  const fetchDOData = async (): Promise<void> => {
    try {
      setLoading(true)

      // Fetch DO data with related products and transporter
      const { data: doData, error: doError } = await supabase
        .from("do_master")
        .select(`
          *,
          client (
            id,
            name
          ),
          transporter (
            id,
            name,
            phone,
            email
          ),
          do_master_products (
            id,
            product_id,
            quantity,
            product (
              id,
              name,
              unit_weight,
              product_code
            )
          )
        `)
        .eq("id", doId)
        .single()

      if (doError) throw doError

      // Fetch all available products
      const { data: productsData, error: productsError } = await supabase.from("product").select("*").order("name")

      if (productsError) throw productsError

      // Fetch all available transporters
      const { data: transportersData, error: transportersError } = await supabase
        .from("transporter")
        .select("*")
        .order("name")

      if (transportersError) throw transportersError

      // Fetch all available clients
      const { data: clientsData, error: clientsError } = await supabase
        .from("client")
        .select("*")
        .order("name")

      if (clientsError) throw clientsError

      setDoData(doData as DOData)
      setAvailableProducts(productsData || [])
      setAvailableTransporters(transportersData || [])
      setAvailableClients(clientsData || [])

      // Populate form data
      setFormData({
        do_number: doData.do_number || "",
        do_date: doData.do_date ? new Date(doData.do_date).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : "",
        vehicle_no: doData.vehicle_no || "",
        client_id: doData.client_id ? doData.client_id.toString() : "",
        transporter_id: doData.transporter_id ? doData.transporter_id.toString() : "",
      })

      // Populate products
      setProducts(
        doData.do_master_products.map((item: DoMasterProduct) => ({
          product_id: item.product_id,
          quantity: item.quantity,
        })),
      )
    } catch (err) {
      console.error("Error fetching DO data:", err)
      const errorMessage = err instanceof Error ? err.message : "Failed to fetch DO data"
      setError(errorMessage)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (doId) {
      fetchDOData()
    }
  }, [doId])

  const handleInputChange = (field: keyof FormData, value: string): void => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }))
  }

  const handleProductQuantityChange = (index: number, quantity: number): void => {
    setProducts((prev) => prev.map((product, i) => (i === index ? { ...product, quantity } : product)))
  }

  const handleRemoveProduct = (index: number): void => {
    setProducts((prev) => prev.filter((_, i) => i !== index))
  }

  const handleAddProduct = (): void => {
    if (!newProduct.product_id || !newProduct.quantity) {
      toast({
        title: "Error",
        description: "Please select a product and enter quantity",
        variant: "destructive",
      })
      return
    }

    const productId = Number.parseInt(newProduct.product_id)
    const quantity = Number.parseInt(newProduct.quantity)

    // Check if product already exists
    if (products.some((p) => p.product_id === productId)) {
      toast({
        title: "Error",
        description: "This product is already added to the DO",
        variant: "destructive",
      })
      return
    }

    setProducts((prev) => [
      ...prev,
      {
        product_id: productId,
        quantity,
        isNew: true,
        tempId: `temp_${Date.now()}`,
      },
    ])

    setNewProduct({ product_id: "", quantity: "" })
    setAddProductDialogOpen(false)
  }

  const handleSave = async (): Promise<void> => {
    try {
      setSaving(true)

      // Validate required fields
      if (!formData.do_number.trim()) {
        toast({
          title: "Error",
          description: "DO Number is required",
          variant: "destructive",
        })
        return
      }

      if (products.length === 0) {
        toast({
          title: "Error",
          description: "At least one product is required",
          variant: "destructive",
        })
        return
      }

      // Update DO master data
      const updateData: DOUpdateData = {
        do_number: formData.do_number.trim(),
        do_date: formData.do_date || null,
        vehicle_no: formData.vehicle_no.trim() || null,
        client_id:
          formData.client_id && formData.client_id !== "" && formData.client_id !== "none"
            ? Number.parseInt(formData.client_id)
            : null,
        transporter_id:
          formData.transporter_id && formData.transporter_id !== "" && formData.transporter_id !== "none"
            ? Number.parseInt(formData.transporter_id)
            : null,
      }

      const { error: updateError } = await supabase.from("do_master").update(updateData).eq("id", doId)

      if (updateError) throw updateError

      // Delete existing products
      const { error: deleteError } = await supabase.from("do_master_products").delete().eq("do_master_id", doId)

      if (deleteError) throw deleteError

      // Insert updated products
      const productsToInsert: ProductInsertData[] = products.map((product) => ({
        do_master_id: Number.parseInt(doId),
        product_id: product.product_id,
        quantity: product.quantity,
      }))

      const { error: insertError } = await supabase.from("do_master_products").insert(productsToInsert)

      if (insertError) throw insertError

      toast({
        title: "Success",
        description: "DO updated successfully",
      })

      navigateWithDateFilter("/dashboard")
    } catch (err) {
      console.error("Error updating DO:", err)
      const errorMessage = err instanceof Error ? err.message : "Failed to update DO"
      toast({
        title: "Error",
        description: errorMessage,
        variant: "destructive",
      })
    } finally {
      setSaving(false)
    }
  }

  const getProductName = (productId: number): string => {
    const product = availableProducts.find((p) => p.id === productId)
    return product ? `${product.product_code} - ${product.name}` : "Unknown Product"
  }

  const getProductWeight = (productId: number): number => {
    const product = availableProducts.find((p) => p.id === productId)
    return product?.unit_weight || 0
  }

  const calculateTotalTonnage = (): number => {
    return products.reduce((total, product) => {
      const weight = getProductWeight(product.product_id)
      return total + product.quantity * weight
    }, 0)
  }

  if (loading) {
    return (
      <div className="flex min-h-screen bg-gray-50">
        <Sidebar />
        <div className="flex-1 flex items-center justify-center">
          <div className="flex items-center space-x-3">
            <Loader2 className="h-6 w-6 animate-spin text-blue-500" />
            <span className="text-gray-600 font-medium">Loading DO data...</span>
          </div>
        </div>
      </div>
    )
  }

  if (error || !doData) {
    return (
      <div className="flex min-h-screen bg-gray-50">
        <Sidebar />
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <AlertCircle className="h-16 w-16 mx-auto mb-4 text-red-400" />
            <h1 className="text-2xl font-bold text-gray-900 mb-2">Error Loading DO</h1>
            <p className="text-gray-600 mb-4">{error || "DO not found"}</p>
            <Button variant="outline" onClick={() => navigateWithDateFilter("/dashboard")}>
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Dashboard
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen bg-gray-50">
      {/* Sidebar */}
      <Sidebar />

      {/* Main Content */}
      <div className="flex-1 overflow-hidden">
        <div className="h-full overflow-y-auto">
          <div className="container mx-auto px-6 py-8 max-w-6xl">
            {/* Header */}
            <div className="mb-6">
              <h1 className="text-2xl md:text-3xl font-bold text-gray-900">Edit Delivery Order</h1>
              <p className="text-sm md:text-base text-gray-600 mt-1">Update DO details and products</p>
              <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 mt-2">
                DO ID: {doId}
              </Badge>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Main Form */}
              <div className="lg:col-span-2 space-y-6">
                {/* Basic Information */}
                <Card>
                  <CardHeader>
                    <CardTitle>Basic Information</CardTitle>
                    <CardDescription>Update the basic details of the delivery order</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <Label htmlFor="do_number">DO Number *</Label>
                        <Input
                          id="do_number"
                          value={formData.do_number}
                          onChange={(e) => handleInputChange("do_number", e.target.value)}
                          placeholder="Enter DO number"
                        />
                      </div>
                      <div>
                        <Label htmlFor="do_date">DO Date</Label>
                        <Input
                          id="do_date"
                          type="date"
                          value={formData.do_date}
                          onChange={(e) => handleInputChange("do_date", e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <Label htmlFor="vehicle_no">Vehicle Number</Label>
                        <Input
                          id="vehicle_no"
                          value={formData.vehicle_no}
                          onChange={(e) => handleInputChange("vehicle_no", e.target.value)}
                          placeholder="Enter vehicle number"
                        />
                      </div>
                      <div>
                        <Label htmlFor="client">Client Name</Label>
                        <Select
                          value={formData.client_id || ""}
                          onValueChange={(value) => handleInputChange("client_id", value)}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select client" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">No Client</SelectItem>
                            {availableClients.map((client) => (
                              <SelectItem key={client.id} value={client.id.toString()}>
                                {client.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label htmlFor="transporter">Transporter</Label>
                        <Select
                          value={formData.transporter_id || ""}
                          onValueChange={(value) => handleInputChange("transporter_id", value)}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select transporter" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">No Transporter</SelectItem>
                            {availableTransporters.map((transporter) => (
                              <SelectItem key={transporter.id} value={transporter.id.toString()}>
                                {transporter.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Products */}
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <div>
                        <CardTitle>Products</CardTitle>
                        <CardDescription>Manage products for this delivery order</CardDescription>
                      </div>
                      <Dialog open={addProductDialogOpen} onOpenChange={setAddProductDialogOpen}>
                        <DialogTrigger asChild>
                          <Button size="sm">
                            <Plus className="h-4 w-4 mr-2" />
                            Add Product
                          </Button>
                        </DialogTrigger>
                        <DialogContent>
                          <DialogHeader>
                            <DialogTitle>Add Product</DialogTitle>
                          </DialogHeader>
                          <div className="space-y-4">
                            <div>
                              <Label htmlFor="new_product">Product</Label>
                              <Select
                                value={newProduct.product_id}
                                onValueChange={(value) => setNewProduct((prev) => ({ ...prev, product_id: value }))}
                              >
                                <SelectTrigger>
                                  <SelectValue placeholder="Select product" />
                                </SelectTrigger>
                                <SelectContent>
                                  {availableProducts
                                    .filter((product) => !products.some((p) => p.product_id === product.id))
                                    .map((product) => (
                                      <SelectItem key={product.id} value={product.id.toString()}>
                                        {product.product_code} - {product.name}
                                      </SelectItem>
                                    ))}
                                </SelectContent>
                              </Select>
                            </div>
                            <div>
                              <Label htmlFor="new_quantity">Quantity</Label>
                              <Input
                                id="new_quantity"
                                type="number"
                                min="1"
                                value={newProduct.quantity}
                                onChange={(e) => setNewProduct((prev) => ({ ...prev, quantity: e.target.value }))}
                                placeholder="Enter quantity"
                              />
                            </div>
                            <Button onClick={handleAddProduct} className="w-full">
                              Add Product
                            </Button>
                          </div>
                        </DialogContent>
                      </Dialog>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {products.length === 0 ? (
                      <div className="text-center py-8 text-gray-500">
                        <Package className="h-12 w-12 mx-auto mb-4 text-gray-300" />
                        <p>No products added yet</p>
                        <p className="text-sm">Click &quot;Add Product&quot; to get started</p>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {products.map((product, index) => (
                          <div
                            key={`${product.product_id}-${index}`}
                            className="flex items-center space-x-4 p-4 border rounded-lg"
                          >
                            <div className="flex-1">
                              <div className="font-medium">{getProductName(product.product_id)}</div>
                              <div className="text-sm text-gray-500">
                                Unit Weight: {(getProductWeight(product.product_id) / 1000).toFixed(2)}T
                              </div>
                            </div>
                            <div className="w-32">
                              <Label htmlFor={`quantity-${index}`} className="sr-only">
                                Quantity
                              </Label>
                              <Input
                                id={`quantity-${index}`}
                                type="number"
                                min="1"
                                value={product.quantity}
                                onChange={(e) =>
                                  handleProductQuantityChange(index, Number.parseInt(e.target.value) || 0)
                                }
                              />
                            </div>
                            <div className="text-sm text-gray-600 w-20 text-right">
                              {(product.quantity * getProductWeight(product.product_id) / 1000).toFixed(2)}T
                            </div>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleRemoveProduct(index)}
                              className="text-red-600 border-red-200 hover:bg-red-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Summary Sidebar */}
              <div className="space-y-6">
                <Card>
                  <CardHeader>
                    <CardTitle>Summary</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex justify-between">
                      <span className="text-gray-600">Total Products:</span>
                      <span className="font-medium">{products.length}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-600">Total Quantity:</span>
                      <span className="font-medium">{products.reduce((sum, p) => sum + p.quantity, 0)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-600">Total Weight:</span>
                      <span className="font-medium">{(calculateTotalTonnage() / 1000).toFixed(2)} T</span>
                    </div>
                    <div className="flex justify-between border-t pt-4">
                      <span className="text-gray-600">Total Items:</span>
                      <span className="font-bold text-lg">{products.reduce((sum, p) => sum + p.quantity, 0)}</span>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Actions</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <Button onClick={handleSave} disabled={saving} className="w-full">
                      {saving ? (
                        <>
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          Updating...
                        </>
                      ) : (
                        <>
                          <Save className="h-4 w-4 mr-2" />
                          Update DO
                        </>
                      )}
                    </Button>
                    <Button
                      variant="outline"
                      className="w-full bg-transparent"
                      onClick={() => navigateWithDateFilter("/dashboard")}
                    >
                      Cancel
                    </Button>
                  </CardContent>
                </Card>

                {/* Current Status */}
                <Card>
                  <CardHeader>
                    <CardTitle>Current Status</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      <div className="flex justify-between">
                        <span className="text-gray-600">Created:</span>
                        <span className="text-sm">
                          {doData.created_at ? new Date(doData.created_at).toLocaleDateString() : "N/A"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-600">Assignment Status:</span>
                        {doData.is_assigned ? (
                          <Badge variant="outline" className="bg-green-100 text-green-800 border-green-200">
                            Assigned
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="bg-gray-100 text-gray-600">
                            Not Assigned
                          </Badge>
                        )}
                      </div>
                      {doData.loading_tasks && doData.loading_tasks.length > 0 && (
                        <div className="flex justify-between">
                          <span className="text-gray-600">Loading Status:</span>
                          {doData.loading_tasks[doData.loading_tasks.length - 1].is_active ? (
                            <Badge variant="outline" className="bg-blue-100 text-blue-800 border-blue-200">
                              In Progress
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="bg-emerald-100 text-emerald-800 border-emerald-200">
                              Completed
                            </Badge>
                          )}
                        </div>
                      )}
                      {doData.bay_no && (
                        <div className="flex justify-between">
                          <span className="text-gray-600">Bay Number:</span>
                          <span className="font-medium">{doData.bay_no}</span>
                        </div>
                      )}
                      <button
                        onClick={() => navigateWithDateFilter(`/do-details/${doId}`)}
                        className="text-blue-600 hover:text-blue-800 text-sm font-medium hover:underline flex items-center"
                      >
                        <Info className="h-3.5 w-3.5 mr-1" />
                        View full DO details
                      </button>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function EditDOPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <EditDOPageContent />
    </Suspense>
  )
}

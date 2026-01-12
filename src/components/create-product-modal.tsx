"use client"

import { useState } from "react"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Loader2, Package } from "lucide-react"

interface CreateProductModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    onSuccess?: () => void
}

export function CreateProductModal({ open, onOpenChange, onSuccess }: CreateProductModalProps) {
    const supabase = createClientComponentClient()
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [success, setSuccess] = useState(false)

    const [formData, setFormData] = useState({
        name: "",
        productCode: "",
        unitWeight: "",
        unit: ""
    })

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError(null)
        setSuccess(false)

        // Validation
        if (!formData.name || !formData.productCode) {
            setError("Product name and code are required")
            return
        }

        if (formData.unitWeight && isNaN(parseFloat(formData.unitWeight))) {
            setError("Unit weight must be a valid number")
            return
        }

        setLoading(true)

        try {
            const { error: dbError } = await supabase
                .from("product")
                .insert({
                    name: formData.name,
                    product_code: formData.productCode,
                    unit_weight: formData.unitWeight ? parseFloat(formData.unitWeight) : null,
                    unit: formData.unit || null
                })

            if (dbError) {
                if (dbError.code === "23505") {
                    throw new Error("Product code already exists")
                }
                throw new Error(`Database error: ${dbError.message}`)
            }

            setSuccess(true)
            setFormData({
                name: "",
                productCode: "",
                unitWeight: "",
                unit: ""
            })

            // Close modal after 2 seconds
            setTimeout(() => {
                onOpenChange(false)
                setSuccess(false)
                onSuccess?.()
            }, 2000)

        } catch (err: any) {
            setError(err.message || "Failed to create product")
        } finally {
            setLoading(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[450px] bg-white">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-gray-900">
                        <Package className="h-5 w-5 text-gray-700" />
                        Create New Product
                    </DialogTitle>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-4">
                    {/* Product Name */}
                    <div className="space-y-2">
                        <Label htmlFor="productName">Product Name *</Label>
                        <Input
                            id="productName"
                            value={formData.name}
                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                            placeholder="Enter product name"
                            disabled={loading}
                        />
                    </div>

                    {/* Product Code */}
                    <div className="space-y-2">
                        <Label htmlFor="productCode">Product Code *</Label>
                        <Input
                            id="productCode"
                            value={formData.productCode}
                            onChange={(e) => setFormData({ ...formData, productCode: e.target.value })}
                            placeholder="Enter unique product code"
                            disabled={loading}
                        />
                    </div>

                    {/* Unit Weight */}
                    <div className="space-y-2">
                        <Label htmlFor="unitWeight">Unit Weight</Label>
                        <Input
                            id="unitWeight"
                            type="number"
                            step="0.01"
                            value={formData.unitWeight}
                            onChange={(e) => setFormData({ ...formData, unitWeight: e.target.value })}
                            placeholder="Enter unit weight (e.g., 50)"
                            disabled={loading}
                        />
                    </div>

                    {/* Unit */}
                    <div className="space-y-2">
                        <Label htmlFor="unit">Unit *</Label>
                        <Select
                            value={formData.unit}
                            onValueChange={(value) => setFormData({ ...formData, unit: value })}
                            disabled={loading}
                        >
                            <SelectTrigger>
                                <SelectValue placeholder="Select unit" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="Bags">Bags</SelectItem>
                                <SelectItem value="Box">Box</SelectItem>
                                <SelectItem value="tons">Tons</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    {/* Error Message */}
                    {error && (
                        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
                            {error}
                        </div>
                    )}

                    {/* Success Message */}
                    {success && (
                        <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg text-sm">
                            ✓ Product created successfully!
                        </div>
                    )}

                    {/* Submit Button */}
                    <div className="flex gap-3 pt-4">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                            disabled={loading}
                            className="flex-1 border-gray-300 text-gray-700 hover:bg-gray-50"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={loading}
                            className="flex-1 bg-gray-900 hover:bg-gray-800 text-white"
                        >
                            {loading ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Creating...
                                </>
                            ) : (
                                <>
                                    <Package className="mr-2 h-4 w-4" />
                                    Create Product
                                </>
                            )}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    )
}

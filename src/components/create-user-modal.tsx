"use client"

import { useState } from "react"
import { createClientComponentClient } from "@supabase/auth-helpers-nextjs"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Loader2, UserPlus } from "lucide-react"
import { createNewUser } from "@/app/actions/admin-actions"

interface CreateUserModalProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    onSuccess?: () => void
}

// ... (props interface remains same)

const ROLE_MAPPING = {
    "Admin": "admin",
    "DO Supervisor": "DO Supervisor",
    "Warehouse Incharge": "Warehouse Incharge",
    "Loading SV": "Loading SV",
    "Spectator": "ReadOnly"
}

export function CreateUserModal({ open, onOpenChange, onSuccess }: CreateUserModalProps) {
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [success, setSuccess] = useState(false)

    const [formData, setFormData] = useState({
        name: "",
        username: "",
        phoneNumber: "",
        role: "",
        password: ""
    })

    // Auto-generate username from name: "Maruti Mirgal" → "marutimirgal"
    const handleNameChange = (value: string) => {
        const generatedUsername = value
            .toLowerCase()
            .replace(/\s+/g, "")  // remove all spaces
            .replace(/[^a-z0-9]/g, "") // keep only alphanumeric
        setFormData({ ...formData, name: value, username: generatedUsername })
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError(null)
        setSuccess(false)

        // Validation
        if (!formData.name || !formData.username || !formData.role || !formData.password) {
            setError("Name, username, role, and password are required")
            return
        }

        if (formData.password.length < 6) {
            setError("Password must be at least 6 characters")
            return
        }

        setLoading(true)

        try {
            // Get the DB role value
            const dbRole = ROLE_MAPPING[formData.role as keyof typeof ROLE_MAPPING]

            // Call Server Action
            const result = await createNewUser({
                username: formData.username,
                password: formData.password,
                name: formData.name,
                role: dbRole,
                phoneNumber: formData.phoneNumber
            })

            if (!result.success) {
                throw new Error(result.error)
            }

            setSuccess(true)
            setFormData({
                name: "",
                username: "",
                phoneNumber: "",
                role: "",
                password: ""
            })

            // Close modal after 2 seconds
            setTimeout(() => {
                onOpenChange(false)
                setSuccess(false)
                onSuccess?.()
            }, 2000)

        } catch (err: any) {
            setError(err.message || "Failed to create user")
        } finally {
            setLoading(false)
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[500px] bg-white">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-gray-900">
                        <UserPlus className="h-5 w-5 text-gray-700" />
                        Create New User
                    </DialogTitle>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-4">
                    {/* Name */}
                    <div className="space-y-2">
                        <Label htmlFor="name">Full Name *</Label>
                        <Input
                            id="name"
                            value={formData.name}
                            onChange={(e) => handleNameChange(e.target.value)}
                            placeholder="e.g. Maruti Mirgal"
                            disabled={loading}
                        />
                    </div>

                    {/* Username (auto-generated, editable) */}
                    <div className="space-y-2">
                        <Label htmlFor="username">Username (Login) *</Label>
                        <Input
                            id="username"
                            value={formData.username}
                            onChange={(e) => setFormData({ ...formData, username: e.target.value.toLowerCase().replace(/[^a-z0-9]/g, "") })}
                            placeholder="Auto-generated from name"
                            disabled={loading}
                        />
                        <p className="text-xs text-gray-500">Auto-generated from name. User will log in with this.</p>
                    </div>

                    {/* Password */}
                    <div className="space-y-2">
                        <Label htmlFor="password">Password *</Label>
                        <Input
                            id="password"
                            type="password"
                            value={formData.password}
                            onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                            placeholder="Minimum 6 characters"
                            disabled={loading}
                        />
                        <p className="text-xs text-gray-500">Must be at least 6 characters</p>
                    </div>

                    {/* Phone Number */}
                    <div className="space-y-2">
                        <Label htmlFor="phone">Phone Number</Label>
                        <Input
                            id="phone"
                            type="tel"
                            value={formData.phoneNumber}
                            onChange={(e) => setFormData({ ...formData, phoneNumber: e.target.value })}
                            placeholder="Enter phone number"
                            disabled={loading}
                        />
                    </div>

                    {/* Role */}
                    <div className="space-y-2">
                        <Label htmlFor="role">Role *</Label>
                        <Select
                            value={formData.role}
                            onValueChange={(value) => setFormData({ ...formData, role: value })}
                            disabled={loading}
                        >
                            <SelectTrigger>
                                <SelectValue placeholder="Select role" />
                            </SelectTrigger>
                            <SelectContent>
                                {Object.keys(ROLE_MAPPING).map((role) => (
                                    <SelectItem key={role} value={role}>
                                        {role}
                                    </SelectItem>
                                ))}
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
                            ✓ User created successfully!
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
                                    <UserPlus className="mr-2 h-4 w-4" />
                                    Create User
                                </>
                            )}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    )
}

"use client"

import { useState } from "react"
import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export default function ProfilePage() {
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [passwordError, setPasswordError] = useState("")

  const validatePasswords = () => {
    if (newPassword !== confirmPassword) {
      setPasswordError("Passwords do not match")
      return false
    }
    if (newPassword.length < 6) {
      setPasswordError("Password must be at least 6 characters")
      return false
    }
    setPasswordError("")
    return true
  }

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (validatePasswords()) {
      // Submit form logic would go here
      console.log("Password updated successfully")
      // Reset fields
      setNewPassword("")
      setConfirmPassword("")
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="relative max-w-md mx-auto p-4">
        <div className="absolute -top-16 left-1/2 -translate-x-1/2">
          <div className="flex items-center justify-center w-16 h-16 rounded-full border-2 border-gray-300 bg-white">
            <span className="text-xl font-medium text-gray-700">4</span>
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-lg shadow-sm">
          <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
            <div className="flex items-center gap-2">
              <Link href="/dashboard" className="text-gray-500 hover:text-gray-700">
                <ArrowLeft className="h-5 w-5" />
              </Link>
              <h1 className="text-xl font-semibold text-gray-900">User</h1>
            </div>
          </div>

          <div className="p-6">
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-4">
                <div className="grid grid-cols-3 items-center">
                  <Label htmlFor="empId" className="text-sm font-medium">
                    Emp ID:
                  </Label>
                  <div className="col-span-2">
                    <Input id="empId" value="123" readOnly className="bg-gray-50" />
                  </div>
                </div>

                <div className="grid grid-cols-3 items-center">
                  <Label htmlFor="contact" className="text-sm font-medium">
                    Contact:
                  </Label>
                  <div className="col-span-2">
                    <Input id="contact" value="7878121234" readOnly className="bg-gray-50" />
                  </div>
                </div>

                <div className="grid grid-cols-3 items-center">
                  <Label htmlFor="role" className="text-sm font-medium">
                    Role:
                  </Label>
                  <div className="col-span-2">
                    <Input id="role" value="Loading Supervisor" readOnly className="bg-gray-50" />
                  </div>
                </div>

                <div className="grid grid-cols-3 items-center">
                  <Label htmlFor="newPassword" className="text-sm font-medium">
                    New Password:
                  </Label>
                  <div className="col-span-2">
                    <Input
                      id="newPassword"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 items-center">
                  <Label htmlFor="confirmPassword" className="text-sm font-medium">
                    Confirm Password:
                  </Label>
                  <div className="col-span-2">
                    <Input
                      id="confirmPassword"
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                  </div>
                </div>

                {passwordError && <p className="text-sm text-red-500 mt-1">{passwordError}</p>}
              </div>

              <div className="flex justify-center gap-4 pt-4">
                <Link href="/dashboard">
                  <Button type="button" variant="outline" className="w-24">
                    Cancel
                  </Button>
                </Link>
                <Button type="submit" className="w-24">
                  Submit
                </Button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}

"use client"

import { useState, Suspense } from "react"
import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import Sidebar from "@/components/sidebar"

function PerformancePageContent() {
  const [activeTab, setActiveTab] = useState("today")

  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar />
      <main className="flex-1">
        <div className="relative w-full max-w-6xl mx-auto p-4">
          <div className="absolute -top-16 right-4">
            <div className="flex items-center justify-center w-16 h-16 rounded-full border-2 border-gray-300 bg-white">
              <span className="text-xl font-medium text-gray-700">3</span>
            </div>
          </div>
          <div className="bg-white border border-gray-200 rounded-lg shadow-sm">
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <div className="flex items-center gap-2">
                <Link href="/dashboard" className="text-gray-500 hover:text-gray-700 md:hidden">
                  <ArrowLeft className="h-5 w-5" />
                </Link>
                <h1 className="text-xl font-semibold text-gray-900">My Performance</h1>
              </div>
              <div className="flex items-center gap-4">
                <Link href="/profile" className="text-blue-500 hover:text-blue-700">
                  <UserIcon className="h-5 w-5" />
                </Link>
              </div>
            </div>

            <div className="p-6">
              <Tabs defaultValue="today" className="w-full" onValueChange={setActiveTab}>
                <TabsList className="grid w-full grid-cols-3 mb-8">
                  <TabsTrigger
                    value="today"
                    className={
                      activeTab === "today"
                        ? "bg-green-500 text-white data-[state=active]:bg-green-500 data-[state=active]:text-white"
                        : ""
                    }
                  >
                    Today
                  </TabsTrigger>
                  <TabsTrigger
                    value="weekly"
                    className={
                      activeTab === "weekly"
                        ? "bg-green-500 text-white data-[state=active]:bg-green-500 data-[state=active]:text-white"
                        : ""
                    }
                  >
                    Weekly
                  </TabsTrigger>
                  <TabsTrigger
                    value="monthly"
                    className={
                      activeTab === "monthly"
                        ? "bg-green-500 text-white data-[state=active]:bg-green-500 data-[state=active]:text-white"
                        : ""
                    }
                  >
                    Monthly
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="today" className="mt-0">
                  <div className="space-y-6">
                    <div className="flex flex-col md:flex-row md:justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <div className="w-3 h-3 rounded-full bg-green-500"></div>
                          <p className="text-sm text-gray-700">
                            In time: <span className="font-medium">10:03AM</span>
                          </p>
                        </div>
                        {/* <p className="text-sm text-gray-700 mt-2">
                          Invoice Count: <span className="font-medium">5</span>
                        </p> */}
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1">
                          <div className="w-3 h-3 rounded-full bg-green-500"></div>
                          <p className="text-xs text-gray-600">On time</p>
                        </div>
                        <div className="flex items-center gap-1">
                          <div className="w-3 h-3 rounded-full bg-red-500"></div>
                          <p className="text-xs text-gray-600">Late</p>
                        </div>
                      </div>
                    </div>

                    <div className="flex justify-center py-6">
                      <div className="relative w-48 h-48">
                        <svg className="w-full h-full" viewBox="0 0 100 100">
                          <circle
                            className="text-gray-200"
                            strokeWidth="10"
                            stroke="currentColor"
                            fill="transparent"
                            r="40"
                            cx="50"
                            cy="50"
                          />
                          <circle
                            className="text-indigo-500"
                            strokeWidth="10"
                            strokeDasharray="251.2"
                            strokeDashoffset="50"
                            strokeLinecap="round"
                            stroke="currentColor"
                            fill="transparent"
                            r="40"
                            cx="50"
                            cy="50"
                          />
                        </svg>
                        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-center">
                          <p className="text-2xl font-bold">30 tons</p>
                        </div>
                      </div>
                    </div>

                    <div className="bg-gray-50 p-4 rounded-md">
                      <h3 className="text-sm font-medium mb-2">Summary</h3>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <p className="text-xs text-gray-500">Total Tonnage for the day</p>
                          <p className="text-sm font-medium">30 tons</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500">Total loading hours</p>
                          <p className="text-sm font-medium">4.5 hours</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="weekly" className="mt-0">
                  <div className="space-y-6">
                    <div className="h-64 flex items-end justify-center gap-16">
                      <div className="flex flex-col items-center">
                        <div className="flex gap-2">
                          <div className="w-12 h-40 bg-gray-200 rounded-t-md"></div>
                          <div className="w-12 h-24 bg-gray-400 rounded-t-md"></div>
                        </div>
                        <p className="text-sm mt-2">9/12</p>
                      </div>
                      <div className="flex flex-col items-center">
                        <div className="flex gap-2">
                          <div className="w-12 h-56 bg-gray-200 rounded-t-md"></div>
                          <div className="w-12 h-40 bg-gray-400 rounded-t-md"></div>
                        </div>
                        <p className="text-sm mt-2">10/12</p>
                      </div>
                    </div>

                    <div className="bg-gray-50 p-4 rounded-md">
                      <h3 className="text-sm font-medium mb-2">Weekly Summary</h3>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <p className="text-xs text-gray-500">Total Tonnage for the week</p>
                          <p className="text-sm font-medium">210 tons</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500">Total loading hours</p>
                          <p className="text-sm font-medium">32 hours</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="monthly" className="mt-0">
                  <div className="space-y-6">
                    <div className="h-64 flex items-center justify-center">
                      <svg viewBox="0 0 300 100" className="w-full h-full">
                        <polyline
                          points="0,80 50,70 100,80 150,40 200,60 250,20 300,40"
                          fill="none"
                          stroke="#10b981"
                          strokeWidth="2"
                        />
                        <polyline
                          points="0,90 50,85 100,60 150,65 200,40 250,50 300,35"
                          fill="none"
                          stroke="#6366f1"
                          strokeWidth="2"
                        />
                      </svg>
                    </div>

                    <div className="bg-gray-50 p-4 rounded-md">
                      <h3 className="text-sm font-medium mb-2">Monthly Summary</h3>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <p className="text-xs text-gray-500">Total Tonnage for the month</p>
                          <p className="text-sm font-medium">850 tons</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-500">Total loading hours</p>
                          <p className="text-sm font-medium">128 hours</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </TabsContent>
              </Tabs>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

function UserIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  )
}

export default function PerformancePage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <PerformancePageContent />
    </Suspense>
  )
}

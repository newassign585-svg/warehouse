"use client"

import { useEffect, useState } from "react"
import { Calendar, User, Weight, Clock, TrendingUp, Award, Filter, Download } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Progress } from "@/components/ui/progress"
import { supabase } from "@/lib/supabaseClient"
import { toast } from "sonner"

interface Shift {
  id: number
  name: string
}

interface LoaderPerformance {
  loader_id: number
  loader_name: string
  total_contributions: number
  total_weight: number
  total_tasks: number // Here it's a number
  days_worked: number // Here it's a number
  avg_contribution: number
  last_activity: string
  performance_score: number
  contributions: {
    date: string
    shift: string
    product: string
    quantity: number
    weight: number
    task_id: number
  }[]
}

// Intermediate type for processing, using Sets for aggregation
interface LoaderDataTemp extends Omit<LoaderPerformance, "total_tasks" | "days_worked"> {
  total_tasks: Set<number>
  days_worked: Set<string>
}

interface ContributionData {
  loader_id: number
  quantity_loaded: number
  recorded_at: string
  loading_task_id: number
  product: { name: string; unit_weight: number } | { name: string; unit_weight: number }[]
  shift: { name: string } | { name: string }[]
  loader: { name: string } | { name: string }[]
}

interface PerformanceFilters {
  dateFrom: string
  dateTo: string
  shift: string
  loader: string
}

export default function LoaderPerformanceDashboard() {
  const [performanceData, setPerformanceData] = useState<LoaderPerformance[]>([])
  const [loading, setLoading] = useState(true)
  const [filters, setFilters] = useState<PerformanceFilters>({
    dateFrom: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }), // Last 30 days
    dateTo: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }),
    shift: "all",
    loader: "all",
  })
  const [shifts, setShifts] = useState<Shift[]>([])
  const [selectedLoader, setSelectedLoader] = useState<LoaderPerformance | null>(null)

  // Fetch shifts for filter
  const fetchShifts = async () => {
    const { data, error } = await supabase.from("shifts").select("*").order("start_time")
    if (!error && data) {
      setShifts(data)
    }
  }

  // Fetch loader performance data
  const fetchPerformanceData = async () => {
    setLoading(true)
    try {
      let query = supabase
        .from("loader_contributions")
        .select(`
          loader_id,
          quantity_loaded,
          recorded_at,
          loading_task_id,
          product:product_id (name, unit_weight),
          shift:shift_id (name),
          loader:loader_id (name)
        `)
        .gte("recorded_at", `${filters.dateFrom}T00:00:00`)
        .lte("recorded_at", `${filters.dateTo}T23:59:59`)

      if (filters.shift !== "all") {
        query = query.eq("shift_id", filters.shift)
      }
      if (filters.loader !== "all") {
        query = query.eq("loader_id", filters.loader)
      }

      const { data: contributions, error } = await query.order("recorded_at", { ascending: false })

      if (error) {
        console.error("Error fetching performance data:", error)
        toast.error("Failed to load performance data")
        return
      }

      // Process and group data by loader
      const loaderMap = new Map<number, LoaderDataTemp>() // Explicitly type loaderMap here
      contributions?.forEach((contrib: ContributionData) => {
        const loaderId = contrib.loader_id
        const loaderName = Array.isArray(contrib.loader) ? contrib.loader[0]?.name : contrib.loader?.name
        const product = Array.isArray(contrib.product)
          ? Array.isArray(contrib.product)
            ? contrib.product[0]
            : contrib.product
          : null
        const shift = Array.isArray(contrib.shift)
          ? Array.isArray(contrib.shift)
            ? contrib.shift[0]
            : contrib.shift
          : null
        const weight = contrib.quantity_loaded * (product?.unit_weight || 1) / 1000

        if (!loaderMap.has(loaderId)) {
          loaderMap.set(loaderId, {
            loader_id: loaderId,
            loader_name: loaderName || `Loader ${loaderId}`,
            total_contributions: 0,
            total_weight: 0,
            total_tasks: new Set(),
            days_worked: new Set(),
            avg_contribution: 0,
            last_activity: contrib.recorded_at,
            performance_score: 0,
            contributions: [],
          } as LoaderDataTemp)
        }

        const loaderData = loaderMap.get(loaderId)!
        loaderData.total_contributions += contrib.quantity_loaded
        loaderData.total_weight += weight
        loaderData.total_tasks.add(contrib.loading_task_id)
        loaderData.days_worked.add(contrib.recorded_at.split("T")[0])
        loaderData.contributions.push({
          date: contrib.recorded_at.split("T")[0],
          shift: shift?.name || "Unknown",
          product: product?.name || "Unknown Product",
          quantity: contrib.quantity_loaded,
          weight: weight,
          task_id: contrib.loading_task_id,
        })

        // Update last activity if more recent
        if (contrib.recorded_at > loaderData.last_activity) {
          loaderData.last_activity = contrib.recorded_at
        }
      })

      // Convert sets to numbers and calculate performance scores
      const processedData: LoaderPerformance[] = Array.from(loaderMap.values())
        .map((loader) => {
          const totalTasks = (loader.total_tasks as Set<number>).size
          const daysWorked = (loader.days_worked as Set<string>).size
          return {
            ...loader,
            total_tasks: totalTasks,
            days_worked: daysWorked,
            avg_contribution: daysWorked > 0 ? loader.total_contributions / daysWorked : 0,
            performance_score: calculatePerformanceScore(loader.total_weight, totalTasks, daysWorked),
          }
        })
        .sort((a, b) => b.performance_score - a.performance_score)

      setPerformanceData(processedData)
    } catch (error) {
      console.error("Error processing performance data:", error)
      toast.error("Failed to process performance data")
    } finally {
      setLoading(false)
    }
  }

  // Calculate performance score (0-100)
  const calculatePerformanceScore = (totalWeight: number, totalTasks: number, daysWorked: number) => {
    if (daysWorked === 0) return 0
    const avgWeightPerDay = totalWeight / daysWorked
    const avgTasksPerDay = totalTasks / daysWorked

    // Normalize scores (adjust these values based on your standards)
    const weightScore = Math.min(avgWeightPerDay / 1000, 1) * 50 // Max 50 points for weight
    const taskScore = Math.min(avgTasksPerDay / 3, 1) * 30 // Max 30 points for tasks
    const consistencyScore = Math.min(daysWorked / 30, 1) * 20 // Max 20 points for consistency

    return Math.round(weightScore + taskScore + consistencyScore)
  }

  // Get performance color based on score
  const getPerformanceColor = (score: number) => {
    if (score >= 80) return "text-green-600 bg-green-100"
    if (score >= 60) return "text-blue-600 bg-blue-100"
    if (score >= 40) return "text-yellow-600 bg-yellow-100"
    return "text-red-600 bg-red-100"
  }

  // Get performance label
  const getPerformanceLabel = (score: number) => {
    if (score >= 80) return "Excellent"
    if (score >= 60) return "Good"
    if (score >= 40) return "Average"
    return "Needs Improvement"
  }

  // Export data to CSV
  const exportToCSV = () => {
    const csvData = performanceData.map((loader) => ({
      "Loader Name": loader.loader_name,
      "Total Contributions": loader.total_contributions,
      "Total Weight (T)": loader.total_weight.toFixed(2),
      "Total Tasks": loader.total_tasks,
      "Days Worked": loader.days_worked,
      "Avg Contribution/Day": loader.avg_contribution.toFixed(2),
      "Performance Score": loader.performance_score,
      "Performance Grade": getPerformanceLabel(loader.performance_score),
      "Last Activity": new Date(loader.last_activity).toLocaleDateString(),
    }))

    const csv = [Object.keys(csvData[0]).join(","), ...csvData.map((row) => Object.values(row).join(","))].join("\n")
    const blob = new Blob([csv], { type: "text/csv" })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `loader-performance-${filters.dateFrom}-to-${filters.dateTo}.csv`
    a.click()
    window.URL.revokeObjectURL(url)
  }

  useEffect(() => {
    fetchShifts()
  }, [])

  useEffect(() => {
    fetchPerformanceData()
  }, [filters]) // [^1][^2]

  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2)
  }

  return (
    <div className="space-y-6 p-6 bg-gradient-to-br from-gray-50 to-blue-50/30 min-h-screen">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Loader Performance Dashboard</h1>
          <p className="text-gray-600 mt-1">Track individual loader contributions and performance metrics</p>
        </div>
        <Button
          onClick={exportToCSV}
          className="bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700"
        >
          <Download className="h-4 w-4 mr-2" />
          Export CSV
        </Button>
      </div>

      {/* Filters */}
      <Card className="bg-white/80 backdrop-blur-sm border-0 shadow-lg">
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2">
            <Filter className="h-5 w-5 text-blue-600" />
            Filters
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="text-sm font-medium text-gray-700 mb-2 block">From Date</label>
              <Input
                type="date"
                value={filters.dateFrom}
                onChange={(e) => setFilters((prev) => ({ ...prev, dateFrom: e.target.value }))}
                className="border-2 border-gray-200"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-2 block">To Date</label>
              <Input
                type="date"
                value={filters.dateTo}
                onChange={(e) => setFilters((prev) => ({ ...prev, dateTo: e.target.value }))}
                className="border-2 border-gray-200"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-2 block">Shift</label>
              <Select
                value={filters.shift}
                onValueChange={(value) => setFilters((prev) => ({ ...prev, shift: value }))}
              >
                <SelectTrigger className="border-2 border-gray-200">
                  <SelectValue placeholder="All Shifts" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Shifts</SelectItem>
                  {shifts.map((shift) => (
                    <SelectItem key={shift.id} value={shift.id.toString()}>
                      {shift.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 mb-2 block">Loader</label>
              <Select
                value={filters.loader}
                onValueChange={(value) => setFilters((prev) => ({ ...prev, loader: value }))}
              >
                <SelectTrigger className="border-2 border-gray-200">
                  <SelectValue placeholder="All Loaders" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Loaders</SelectItem>
                  {performanceData.map((loader) => (
                    <SelectItem key={loader.loader_id} value={loader.loader_id.toString()}>
                      {loader.loader_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <div className="flex items-center justify-center p-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mr-4"></div>
          <span className="text-gray-600">Loading performance data...</span>
        </div>
      ) : (
        <>
          {/* Summary Stats */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Card className="bg-gradient-to-r from-blue-500 to-blue-600 text-white border-0 shadow-lg">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-blue-100 text-sm font-medium">Total Loaders</p>
                    <p className="text-3xl font-bold">{performanceData.length}</p>
                  </div>
                  <User className="h-8 w-8 text-blue-200" />
                </div>
              </CardContent>
            </Card>
            <Card className="bg-gradient-to-r from-green-500 to-green-600 text-white border-0 shadow-lg">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-green-100 text-sm font-medium">Total Weight</p>
                    <p className="text-3xl font-bold">
                      {performanceData.reduce((sum, loader) => sum + loader.total_weight, 0).toFixed(0)}
                      <span className="text-lg ml-1">T</span>
                    </p>
                  </div>
                  <Weight className="h-8 w-8 text-green-200" />
                </div>
              </CardContent>
            </Card>
            <Card className="bg-gradient-to-r from-purple-500 to-purple-600 text-white border-0 shadow-lg">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-purple-100 text-sm font-medium">Total Tasks</p>
                    <p className="text-3xl font-bold">
                      {performanceData.reduce((sum, loader) => sum + loader.total_tasks, 0)}
                    </p>
                  </div>
                  <TrendingUp className="h-8 w-8 text-purple-200" />
                </div>
              </CardContent>
            </Card>
            <Card className="bg-gradient-to-r from-orange-500 to-orange-600 text-white border-0 shadow-lg">
              <CardContent className="p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-orange-100 text-sm font-medium">Avg Performance</p>
                    <p className="text-3xl font-bold">
                      {performanceData.length > 0
                        ? Math.round(
                          performanceData.reduce((sum, loader) => sum + loader.performance_score, 0) /
                          performanceData.length,
                        )
                        : 0}
                      <span className="text-lg ml-1">%</span>
                    </p>
                  </div>
                  <Award className="h-8 w-8 text-orange-200" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Loader Performance Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
            {performanceData.map((loader) => (
              <Card
                key={loader.loader_id}
                className="bg-white/80 backdrop-blur-sm border-0 shadow-lg hover:shadow-xl transition-all duration-300 cursor-pointer transform hover:scale-[1.02]"
                onClick={() => setSelectedLoader(loader)}
              >
                <CardHeader className="pb-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <Avatar className="h-12 w-12 ring-2 ring-white shadow-md">
                        <AvatarFallback className="bg-gradient-to-r from-blue-500 to-purple-600 text-white font-bold">
                          {getInitials(loader.loader_name)}
                        </AvatarFallback>
                      </Avatar>
                      <div>
                        <h3 className="font-bold text-gray-900">{loader.loader_name}</h3>
                        <p className="text-sm text-gray-500">ID: {loader.loader_id}</p>
                      </div>
                    </div>
                    <Badge className={`${getPerformanceColor(loader.performance_score)} border-0 font-bold`}>
                      {loader.performance_score}%
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Performance Score Bar */}
                  <div>
                    <div className="flex justify-between text-sm mb-2">
                      <span className="text-gray-600">Performance</span>
                      <span className={`font-bold ${getPerformanceColor(loader.performance_score).split(" ")[0]}`}>
                        {getPerformanceLabel(loader.performance_score)}
                      </span>
                    </div>
                    <Progress value={loader.performance_score} className="h-2" />
                  </div>

                  {/* Key Metrics */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-lg p-3 border border-blue-100">
                      <div className="text-xs text-blue-600 font-medium mb-1">Total Weight</div>
                      <div className="font-bold text-blue-800">{loader.total_weight.toFixed(1)} T</div>
                    </div>
                    <div className="bg-gradient-to-r from-green-50 to-emerald-50 rounded-lg p-3 border border-green-100">
                      <div className="text-xs text-green-600 font-medium mb-1">Tasks</div>
                      <div className="font-bold text-green-800">{loader.total_tasks}</div>
                    </div>
                    <div className="bg-gradient-to-r from-purple-50 to-indigo-50 rounded-lg p-3 border border-purple-100">
                      <div className="text-xs text-purple-600 font-medium mb-1">Days Worked</div>
                      <div className="font-bold text-purple-800">{loader.days_worked}</div>
                    </div>
                    <div className="bg-gradient-to-r from-orange-50 to-amber-50 rounded-lg p-3 border border-orange-100">
                      <div className="text-xs text-orange-600 font-medium mb-1">Avg/Day</div>
                      <div className="font-bold text-orange-800">{loader.avg_contribution.toFixed(1)}</div>
                    </div>
                  </div>

                  {/* Last Activity */}
                  <div className="flex items-center gap-2 text-sm text-gray-500 pt-2 border-t border-gray-100">
                    <Clock className="h-4 w-4" />
                    <span>Last activity: {new Date(loader.last_activity).toLocaleDateString()}</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {performanceData.length === 0 && (
            <Card className="bg-white/80 backdrop-blur-sm border-0 shadow-lg">
              <CardContent className="p-12 text-center">
                <User className="h-16 w-16 text-gray-400 mx-auto mb-4" />
                <h3 className="text-lg font-semibold text-gray-900 mb-2">No Performance Data Found</h3>
                <p className="text-gray-500">No loader contributions found for the selected filters.</p>
              </CardContent>
            </Card>
          )}
        </>
      )}

      {/* Detailed View Modal */}
      {selectedLoader && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <Card className="bg-white w-full max-w-4xl max-h-[90vh] overflow-hidden">
            <CardHeader className="bg-gradient-to-r from-blue-600 to-indigo-700 text-white">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Avatar className="h-12 w-12 ring-2 ring-white">
                    <AvatarFallback className="bg-white/20 text-white font-bold">
                      {getInitials(selectedLoader.loader_name)}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <CardTitle className="text-xl">{selectedLoader.loader_name} - Detailed Performance</CardTitle>
                    <p className="text-blue-100">
                      Performance Score: {selectedLoader.performance_score}% (
                      {getPerformanceLabel(selectedLoader.performance_score)})
                    </p>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedLoader(null)}
                  className="text-white hover:bg-white/20"
                >
                  ✕
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-6">
              {/* Summary Stats */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                <div className="text-center p-4 bg-blue-50 rounded-lg border border-blue-200">
                  <div className="text-2xl font-bold text-blue-600">{selectedLoader.total_contributions}</div>
                  <div className="text-sm text-blue-600 font-medium">Total Units</div>
                </div>
                <div className="text-center p-4 bg-green-50 rounded-lg border border-green-200">
                  <div className="text-2xl font-bold text-green-600">{selectedLoader.total_weight.toFixed(1)}</div>
                  <div className="text-sm text-green-600 font-medium">Total Weight (T)</div>
                </div>
                <div className="text-center p-4 bg-purple-50 rounded-lg border border-purple-200">
                  <div className="text-2xl font-bold text-purple-600">{selectedLoader.total_tasks}</div>
                  <div className="text-sm text-purple-600 font-medium">Tasks Completed</div>
                </div>
                <div className="text-center p-4 bg-orange-50 rounded-lg border border-orange-200">
                  <div className="text-2xl font-bold text-orange-600">{selectedLoader.days_worked}</div>
                  <div className="text-sm text-orange-600 font-medium">Days Worked</div>
                </div>
              </div>

              {/* Detailed Contributions */}
              <div>
                <h4 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                  <Calendar className="h-5 w-5 text-blue-600" />
                  Detailed Contributions ({selectedLoader.contributions.length} entries)
                </h4>
                <ScrollArea className="h-64 border rounded-lg">
                  <div className="p-4 space-y-3">
                    {selectedLoader.contributions.map((contrib, index) => (
                      <div key={index} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg border">
                        <div className="flex-1">
                          <div className="font-medium text-gray-900">{contrib.product}</div>
                          <div className="text-sm text-gray-500">
                            {contrib.date} • {contrib.shift} • Task #{contrib.task_id}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-bold text-gray-900">{contrib.quantity} units</div>
                          <div className="text-sm text-blue-600 font-medium">{contrib.weight.toFixed(1)} T</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}

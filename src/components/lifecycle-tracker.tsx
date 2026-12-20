"use client"

import React from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Package,
  Users,
  MapPin,
  Clock,
  CheckCircle,
  PlayCircle,
  AlertCircle,
  ArrowRight,
  Building2,
  User,
  Weight,
  Activity,
  Truck,
} from "lucide-react"
import { format } from "date-fns"
import { cn } from "@/lib/utils"
import type { DetailedOperation } from "@/types/spectator-types"

interface LifecycleTrackerProps {
  operations: DetailedOperation[]
  onViewDetails: (operationId: number) => void
}

export default function LifecycleTracker({ operations, onViewDetails }: LifecycleTrackerProps) {
  // Group operations by lifecycle stage
  const lifecycleStages = {
    created: operations.filter((op) => op.status === "not-picked"),
    assigned: operations.filter((op) => op.status === "in-progress" && op.progress < 10),
    loading: operations.filter((op) => op.status === "in-progress" && op.progress >= 10),
    completed: operations.filter((op) => op.status === "completed"),
    delayed: operations.filter((op) => op.status === "delayed"),
  }

  const renderLifecycleStage = (
    title: string,
    operations: DetailedOperation[],
    icon: React.ElementType,
    color: string,
    bgColor: string,
  ) => (
    <div className="bg-white rounded-2xl shadow-lg overflow-hidden">
      {/* Stage Header */}
      <div className={cn("px-4 py-3 border-b", bgColor)}>
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            {React.createElement(icon, { className: cn("h-5 w-5", color) })}
            <h3 className="font-semibold text-gray-900">{title}</h3>
          </div>
          <Badge variant="secondary" className="bg-white/80">
            {operations.length}
          </Badge>
        </div>
      </div>

      {/* Operations List */}
      <div className="max-h-96 overflow-y-auto">
        {operations.length === 0 ? (
          <div className="p-6 text-center text-gray-500">
            <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-gray-100 flex items-center justify-center">
              {React.createElement(icon, { className: "h-6 w-6 text-gray-400" })}
            </div>
            <p className="text-sm">No operations in this stage</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {operations.map((operation) => (
              <div key={operation.id} className="p-4 hover:bg-gray-50 transition-colors">
                {/* Operation Header */}
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center space-x-2">
                    <span className="font-semibold text-blue-600 text-sm">{operation.doNumber}</span>
                    <Badge
                      className={cn(
                        "text-xs px-2 py-0.5",
                        operation.priority === "high"
                          ? "bg-red-100 text-red-700"
                          : operation.priority === "medium"
                            ? "bg-yellow-100 text-yellow-700"
                            : "bg-blue-100 text-blue-700",
                      )}
                    >
                      {operation.priority}
                    </Badge>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-xs h-6 px-2 bg-transparent"
                    onClick={() => onViewDetails(operation.id)}
                  >
                    View
                  </Button>
                </div>

                {/* Key Information Grid */}
                <div className="grid grid-cols-2 gap-3 mb-3 text-xs">
                  <div className="flex items-center space-x-1">
                    <Truck className="h-3 w-3 text-gray-400" />
                    <span className="text-gray-600 truncate">{operation.vehicle}</span>
                  </div>
                  <div className="flex items-center space-x-1">
                    <Building2 className="h-3 w-3 text-blue-500" />
                    <span className="text-gray-600 truncate">{operation.client}</span>
                  </div>
                  <div className="flex items-center space-x-1">
                    <User className="h-3 w-3 text-green-500" />
                    <span className="text-gray-600 truncate">{operation.supervisor}</span>
                  </div>
                  <div className="flex items-center space-x-1">
                    <MapPin className="h-3 w-3 text-purple-500" />
                    <span className="text-gray-600">{operation.bay || "Not assigned"}</span>
                  </div>
                </div>

                {/* Progress Information */}
                <div className="space-y-2">
                  {/* Tonnage Progress */}
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center space-x-1">
                      <Weight className="h-3 w-3 text-indigo-500" />
                      <span className="text-gray-600">Progress</span>
                    </div>
                    <span className="font-medium text-indigo-600">
                      {operation.completedTonnage}T / {operation.expectedTonnage}T ({operation.progress}%)
                    </span>
                  </div>

                  {/* Progress Bar */}
                  <div className="w-full bg-gray-200 rounded-full h-1.5">
                    <div
                      className={cn(
                        "h-1.5 rounded-full transition-all duration-300",
                        operation.status === "completed"
                          ? "bg-green-500"
                          : operation.status === "delayed"
                            ? "bg-red-500"
                            : "bg-blue-500",
                      )}
                      style={{ width: `${operation.progress}%` }}
                    ></div>
                  </div>

                  {/* Loader Information */}
                  {operation.assignedLoaders && operation.assignedLoaders.length > 0 && (
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center space-x-1">
                        <Users className="h-3 w-3 text-blue-500" />
                        <span className="text-gray-600">Loaders</span>
                      </div>
                      <div className="flex items-center space-x-1">
                        <span className="font-medium">{operation.activeLoaders} active</span>
                        <span className="text-gray-400">of {operation.assignedLoaders.length}</span>
                      </div>
                    </div>
                  )}

                  {/* Timing Information */}
                  {operation.eta && (
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center space-x-1">
                        <Clock className="h-3 w-3 text-orange-500" />
                        <span className="text-gray-600">ETC</span>
                      </div>
                      <span className="font-medium text-orange-600">{operation.eta}</span>
                    </div>
                  )}

                  {/* Recent Activity */}
                  {operation.recentActivities && operation.recentActivities.length > 0 && (
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center space-x-1">
                        <Activity className="h-3 w-3 text-green-500" />
                        <span className="text-gray-600">Last Activity</span>
                      </div>
                      <span className="text-gray-500">
                        {format(new Date(operation.recentActivities[0].activityTime), "HH:mm")}
                      </span>
                    </div>
                  )}
                </div>

                {/* Status-specific Information */}
                {operation.status === "completed" && operation.actualEndTime && (
                  <div className="mt-2 p-2 bg-green-50 rounded-lg">
                    <div className="flex items-center space-x-2 text-xs">
                      <CheckCircle className="h-3 w-3 text-green-600" />
                      <span className="text-green-700 font-medium">
                        Completed at {format(new Date(operation.actualEndTime), "MMM dd, HH:mm")}
                      </span>
                    </div>
                  </div>
                )}

                {operation.status === "delayed" && (
                  <div className="mt-2 p-2 bg-red-50 rounded-lg">
                    <div className="flex items-center space-x-2 text-xs">
                      <AlertCircle className="h-3 w-3 text-red-600" />
                      <span className="text-red-700 font-medium">Delayed - Expected completion passed</span>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )

  return (
    <div className="space-y-6">
      {/* Lifecycle Flow Header */}
      <div className="bg-white rounded-2xl shadow-lg p-6">
        <h2 className="text-xl font-bold text-gray-900 mb-4">Complete Lifecycle Tracking</h2>

        {/* Flow Visualization */}
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center">
              <Package className="h-4 w-4 text-gray-600" />
            </div>
            <span className="text-sm font-medium text-gray-700">Created</span>
            <span className="text-xs text-gray-500">({lifecycleStages.created.length})</span>
          </div>

          <ArrowRight className="h-4 w-4 text-gray-400" />

          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center">
              <Users className="h-4 w-4 text-blue-600" />
            </div>
            <span className="text-sm font-medium text-gray-700">Assigned</span>
            <span className="text-xs text-gray-500">({lifecycleStages.assigned.length})</span>
          </div>

          <ArrowRight className="h-4 w-4 text-gray-400" />

          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-full bg-orange-100 flex items-center justify-center">
              <PlayCircle className="h-4 w-4 text-orange-600" />
            </div>
            <span className="text-sm font-medium text-gray-700">Loading</span>
            <span className="text-xs text-gray-500">({lifecycleStages.loading.length})</span>
          </div>

          <ArrowRight className="h-4 w-4 text-gray-400" />

          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-full bg-green-100 flex items-center justify-center">
              <CheckCircle className="h-4 w-4 text-green-600" />
            </div>
            <span className="text-sm font-medium text-gray-700">Completed</span>
            <span className="text-xs text-gray-500">({lifecycleStages.completed.length})</span>
          </div>

          {lifecycleStages.delayed.length > 0 && (
            <>
              <div className="w-px h-8 bg-gray-300"></div>
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-full bg-red-100 flex items-center justify-center">
                  <AlertCircle className="h-4 w-4 text-red-600" />
                </div>
                <span className="text-sm font-medium text-gray-700">Delayed</span>
                <span className="text-xs text-gray-500">({lifecycleStages.delayed.length})</span>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Lifecycle Stages Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {renderLifecycleStage("Created DOs", lifecycleStages.created, Package, "text-gray-600", "bg-gray-50")}

        {renderLifecycleStage("Assigned Tasks", lifecycleStages.assigned, Users, "text-blue-600", "bg-blue-50")}

        {renderLifecycleStage("Active Loading", lifecycleStages.loading, PlayCircle, "text-orange-600", "bg-orange-50")}

        {renderLifecycleStage("Completed", lifecycleStages.completed, CheckCircle, "text-green-600", "bg-green-50")}
      </div>

      {/* Delayed Operations - Special Section */}
      {lifecycleStages.delayed.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4">
          <div className="flex items-center space-x-2 mb-4">
            <AlertCircle className="h-5 w-5 text-red-600" />
            <h3 className="font-semibold text-red-900">Delayed Operations - Requires Attention</h3>
            <Badge className="bg-red-100 text-red-800">{lifecycleStages.delayed.length}</Badge>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {lifecycleStages.delayed.map((operation) => (
              <div key={operation.id} className="bg-white rounded-lg p-3 border border-red-200">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold text-red-700">{operation.doNumber}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-xs h-6 px-2 border-red-300 text-red-700 bg-transparent"
                    onClick={() => onViewDetails(operation.id)}
                  >
                    Urgent Review
                  </Button>
                </div>
                <div className="text-xs text-gray-600 space-y-1">
                  <div>Client: {operation.client}</div>
                  <div>
                    Progress: {operation.progress}% ({operation.completedTonnage}T / {operation.expectedTonnage}T)
                  </div>
                  <div>Supervisor: {operation.supervisor}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

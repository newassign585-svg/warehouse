"use client"

import Link from "next/link"
import { ArrowDownToLine, ArrowUpFromLine, ChevronRight, Clock, Layers, Package, Play, Truck } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import {
  computeTaskTonnage,
  formatShortTimeIST,
  getTaskDoNumbers,
  getTaskVehicleNo,
  type LiveDoTask,
} from "@/types/live-do-types"

export function AvailableDoCard({ task }: { task: LiveDoTask }) {
  const isUnload = task.task_type === "unloading"
  const { totalT } = computeTaskTonnage(task)
  const doNumbers = getTaskDoNumbers(task)
  const vehicleNo = getTaskVehicleNo(task)
  const productsCount = task.loading_task_products.length

  return (
    <Link href={`/task-live/${task.id}`} className="block group">
      <div className="h-full bg-white border-2 border-blue-200 hover:border-purple-400 rounded-2xl p-3.5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-2.5">
        <div className="space-y-2">
          {/* DO Numbers + Type + Pending Pill */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1 flex-wrap min-w-0">
              {doNumbers.slice(0, 2).map((num) => (
                <span
                  key={num}
                  className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded-md border ${
                    isUnload
                      ? "bg-orange-50 text-orange-800 border-orange-200"
                      : "bg-blue-50 text-blue-700 border-blue-200"
                  }`}
                >
                  {isUnload ? `Ref DO: ${num}` : `DO: ${num}`}
                </span>
              ))}
              {task.truck_type && (
                <span className="text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200 px-1.5 py-0.5 rounded">
                  {task.truck_type}
                </span>
              )}
              {doNumbers.length > 2 && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 rounded-md">
                  <Layers className="h-2.5 w-2.5" /> +{doNumbers.length - 2} DO{doNumbers.length - 2 > 1 ? "s" : ""}
                </span>
              )}
              <Badge
                className={`text-[10px] px-1.5 py-0 border ${
                  isUnload
                    ? "bg-orange-50 text-orange-700 border-orange-200"
                    : "bg-purple-50 text-purple-700 border-purple-200"
                }`}
              >
                {isUnload ? (
                  <><ArrowDownToLine className="h-2.5 w-2.5 mr-0.5" /> Unloading</>
                ) : (
                  <><ArrowUpFromLine className="h-2.5 w-2.5 mr-0.5" /> Loading</>
                )}
              </Badge>
            </div>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 flex-shrink-0">
              <Clock className="h-2.5 w-2.5" /> Pending
            </span>
          </div>

          {/* Vehicle */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div
                className={`h-8 w-8 rounded-xl flex items-center justify-center flex-shrink-0 ${
                  isUnload ? "bg-orange-100 text-orange-700" : "bg-purple-100 text-purple-700"
                }`}
              >
                <Truck className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-black text-gray-900 truncate leading-tight">{vehicleNo}</p>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  {doNumbers.length > 1 ? `${doNumbers.length} DOs · ` : ""}
                  {productsCount} item{productsCount !== 1 ? "s" : ""} ·{" "}
                  <strong className="text-gray-700">{totalT.toFixed(2)} T</strong>
                </p>
              </div>
            </div>
            {task.created_at && (
              <span className="text-[10px] text-gray-400 flex-shrink-0">
                {formatShortTimeIST(task.created_at)}
              </span>
            )}
          </div>

          {/* Product Preview */}
          {isUnload && task.unload_reason && (
            <p className="text-[11px] text-orange-800 bg-orange-50 border border-orange-100 rounded-lg px-2 py-1 truncate">
              <strong>Reason:</strong> {task.unload_reason}
            </p>
          )}
          {task.loading_task_products.length > 0 && (
            <div className="bg-gray-50 border border-gray-100 rounded-xl px-2.5 py-1.5 space-y-0.5">
              {task.loading_task_products.slice(0, 3).map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-2 text-[11px] text-gray-700">
                  <span className="truncate flex items-center gap-1">
                    <Package className="h-3 w-3 text-gray-400 flex-shrink-0" />
                    <span className="truncate">{item.product?.name || item.product?.product_code || `Item #${item.product_id}`}</span>
                  </span>
                  <span className="font-mono font-semibold text-gray-900 flex-shrink-0">
                    {item.planned_quantity} {item.product?.unit || ""}
                  </span>
                </div>
              ))}
              {task.loading_task_products.length > 3 && (
                <p className="text-[10px] text-gray-400">+{task.loading_task_products.length - 3} more product(s)</p>
              )}
            </div>
          )}
        </div>

        {/* Footer CTA */}
        <div
          className={`w-full py-2 px-3 rounded-xl text-xs font-bold text-white flex items-center justify-between transition-colors ${
            isUnload
              ? "bg-orange-600 group-hover:bg-orange-700"
              : "bg-gradient-to-r from-purple-600 to-indigo-600 group-hover:from-purple-700 group-hover:to-indigo-700"
          }`}
        >
          <span className="flex items-center gap-1.5">
            <Play className="h-3.5 w-3.5 fill-current" />
            Pick Bay &amp; Start {isUnload ? "Unloading" : "Loading"}
          </span>
          <ChevronRight className="h-4 w-4" />
        </div>
      </div>
    </Link>
  )
}

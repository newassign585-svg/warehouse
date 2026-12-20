"use client"

import React from "react"
import { cn } from "@/lib/utils"

interface SimpleBarChartProps {
  data: { label: string; value: number; color?: string }[]
  height?: number
  className?: string
}

export function SimpleBarChart({ data, height = 200, className }: SimpleBarChartProps) {
  const maxValue = Math.max(...data.map(d => d.value))
  
  return (
    <div className={cn("w-full", className)} style={{ height }}>
      <div className="flex items-end justify-between h-full space-x-2">
        {data.map((item, index) => (
          <div key={index} className="flex-1 flex flex-col items-center space-y-2">
            <div className="flex-1 flex items-end w-full">
              <div
                className={cn(
                  "w-full rounded-t-md transition-all duration-500",
                  item.color || "bg-blue-500"
                )}
                style={{ 
                  height: `${maxValue > 0 ? (item.value / maxValue) * 100 : 0}%`,
                  minHeight: item.value > 0 ? "4px" : "0px"
                }}
              />
            </div>
            <div className="text-center">
              <p className="text-xs font-medium text-gray-900">{item.value}</p>
              <p className="text-xs text-gray-500 truncate max-w-[60px]">{item.label}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

interface SimplePieChartProps {
  data: { label: string; value: number; color: string }[]
  size?: number
  className?: string
}

export function SimplePieChart({ data, size = 120, className }: SimplePieChartProps) {
  const total = data.reduce((sum, item) => sum + item.value, 0)
  
  if (total === 0) {
    return (
      <div className={cn("flex items-center justify-center", className)} style={{ width: size, height: size }}>
        <div className="w-full h-full rounded-full bg-gray-200 flex items-center justify-center">
          <span className="text-xs text-gray-500">No Data</span>
        </div>
      </div>
    )
  }

  let currentAngle = 0
  const segments = data.map(item => {
    const percentage = (item.value / total) * 100
    const angle = (item.value / total) * 360
    const segment = {
      ...item,
      percentage,
      startAngle: currentAngle,
      endAngle: currentAngle + angle
    }
    currentAngle += angle
    return segment
  })

  const radius = size / 2 - 4
  const centerX = size / 2
  const centerY = size / 2

  return (
    <div className={cn("relative", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="transform -rotate-90">
        {segments.map((segment, index) => {
          const startAngle = (segment.startAngle * Math.PI) / 180
          const endAngle = (segment.endAngle * Math.PI) / 180
          
          const x1 = centerX + radius * Math.cos(startAngle)
          const y1 = centerY + radius * Math.sin(startAngle)
          const x2 = centerX + radius * Math.cos(endAngle)
          const y2 = centerY + radius * Math.sin(endAngle)
          
          const largeArcFlag = segment.endAngle - segment.startAngle > 180 ? 1 : 0
          
          const pathData = [
            `M ${centerX} ${centerY}`,
            `L ${x1} ${y1}`,
            `A ${radius} ${radius} 0 ${largeArcFlag} 1 ${x2} ${y2}`,
            'Z'
          ].join(' ')
          
          return (
            <path
              key={index}
              d={pathData}
              fill={segment.color}
              className="transition-all duration-300 hover:opacity-80"
            />
          )
        })}
      </svg>
      
      {/* Legend */}
      <div className="absolute -right-2 top-1/2 transform translate-x-full -translate-y-1/2 space-y-1">
        {segments.map((segment, index) => (
          <div key={index} className="flex items-center space-x-2 text-xs">
            <div 
              className="w-2 h-2 rounded-full" 
              style={{ backgroundColor: segment.color }}
            />
            <span className="text-gray-600">{segment.label}</span>
            <span className="font-medium">{segment.percentage.toFixed(1)}%</span>
          </div>
        ))}
      </div>
    </div>
  )
}

interface SimpleLineChartProps {
  data: { label: string; value: number }[]
  height?: number
  color?: string
  className?: string
}

export function SimpleLineChart({ data, height = 120, color = "rgb(59, 130, 246)", className }: SimpleLineChartProps) {
  if (data.length === 0) return null

  const maxValue = Math.max(...data.map(d => d.value))
  const minValue = Math.min(...data.map(d => d.value))
  const range = maxValue - minValue || 1

  const width = 300
  const padding = 20

  const points = data.map((item, index) => {
    const x = padding + (index / (data.length - 1)) * (width - 2 * padding)
    const y = height - padding - ((item.value - minValue) / range) * (height - 2 * padding)
    return { x, y, ...item }
  })

  const pathData = points.map((point, index) => 
    `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`
  ).join(' ')

  return (
    <div className={cn("w-full", className)} style={{ height }}>
      <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
        {/* Grid lines */}
        <defs>
          <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#f3f4f6" strokeWidth="1"/>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#grid)" opacity="0.5" />
        
        {/* Line */}
        <path
          d={pathData}
          fill="none"
          stroke={color}
          strokeWidth="2"
          className="transition-all duration-500"
        />
        
        {/* Area under line */}
        <path
          d={`${pathData} L ${points[points.length - 1].x} ${height - padding} L ${padding} ${height - padding} Z`}
          fill={color}
          fillOpacity="0.1"
          className="transition-all duration-500"
        />
        
        {/* Data points */}
        {points.map((point, index) => (
          <circle
            key={index}
            cx={point.x}
            cy={point.y}
            r="3"
            fill={color}
            className="transition-all duration-300 hover:r-4"
          />
        ))}
        
        {/* Labels */}
        {points.map((point, index) => (
          <g key={index}>
            <text
              x={point.x}
              y={height - 5}
              textAnchor="middle"
              className="text-xs fill-gray-500"
            >
              {point.label}
            </text>
            <text
              x={point.x}
              y={point.y - 8}
              textAnchor="middle"
              className="text-xs fill-gray-900 font-medium"
            >
              {point.value}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}

interface SimpleGaugeProps {
  value: number
  max: number
  label: string
  color?: string
  size?: number
  className?: string
}

export function SimpleGauge({ value, max, label, color = "rgb(59, 130, 246)", size = 100, className }: SimpleGaugeProps) {
  const percentage = Math.min((value / max) * 100, 100)
  const strokeWidth = 8
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const strokeDasharray = circumference
  const strokeDashoffset = circumference - (percentage / 100) * circumference

  return (
    <div className={cn("relative flex flex-col items-center", className)} style={{ width: size, height: size + 30 }}>
      <svg width={size} height={size} className="transform -rotate-90">
        {/* Background circle */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#e5e7eb"
          strokeWidth={strokeWidth}
        />
        
        {/* Progress circle */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={strokeDasharray}
          strokeDashoffset={strokeDashoffset}
          className="transition-all duration-500 ease-out"
        />
      </svg>
      
      {/* Center text */}
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-lg font-bold text-gray-900">{value}</span>
        <span className="text-xs text-gray-500">of {max}</span>
      </div>
      
      {/* Label */}
      <p className="text-xs text-gray-600 text-center mt-2 font-medium">{label}</p>
    </div>
  )
}
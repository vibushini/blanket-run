import type { LucideIcon } from 'lucide-react'
import { Card } from '../ui/Card'

type MetricAccent = 'orange' | 'navy' | 'emerald' | 'danger'

export interface MetricCardProps {
  label: string
  value: number
  helperText: string
  icon: LucideIcon
  accent?: MetricAccent
}

const ACCENT_CLASSES: Record<MetricAccent, string> = {
  orange: 'border-orange-200 bg-cream text-primary-hover',
  navy: 'border-border bg-dashboard text-navy',
  emerald: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  danger: 'border-red-200 bg-red-50 text-danger',
}

export function MetricCard({
  label,
  value,
  helperText,
  icon: Icon,
  accent = 'navy',
}: MetricCardProps) {
  return (
    <Card tone="surface" padding="sm" className="flex flex-col justify-between gap-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">
          {label}
        </p>
        <span
          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${ACCENT_CLASSES[accent]}`}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>

      <div>
        <p className="text-2xl font-bold tracking-tight text-navy tabular-nums sm:text-3xl">
          {value.toLocaleString()}
        </p>
        <p className="mt-1 text-xs leading-relaxed text-muted">{helperText}</p>
      </div>
    </Card>
  )
}

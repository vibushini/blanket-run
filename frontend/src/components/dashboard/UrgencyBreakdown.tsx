import type { UrgencyBreakdownItem } from '../../types/dashboard'
import type { UrgencyLevel } from '../../types/relief'
import { Badge } from '../ui/Badge'
import { Card } from '../ui/Card'

export interface UrgencyBreakdownProps {
  items: readonly UrgencyBreakdownItem[]
  totalActiveRequests: number
}

const URGENCY_BAR_CLASSES: Record<UrgencyLevel, string> = {
  critical: 'bg-danger',
  high: 'bg-primary',
  medium: 'bg-warning',
  low: 'bg-slate-500',
}

const URGENCY_BADGE_VARIANT: Record<
  UrgencyLevel,
  'danger' | 'warning' | 'neutral'
> = {
  critical: 'danger',
  high: 'warning',
  medium: 'warning',
  low: 'neutral',
}

export function UrgencyBreakdown({
  items,
  totalActiveRequests,
}: UrgencyBreakdownProps) {
  return (
    <Card tone="surface" className="flex flex-col justify-between space-y-5">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-navy sm:text-lg">
            Self-Reported Request Urgency
          </h2>
          <Badge variant="neutral">Not AI Assessed</Badge>
        </div>
        <p className="text-xs leading-relaxed text-muted sm:text-sm">
          Breakdown of requester-selected urgency across active relief requests.
          These figures reflect self-reported intake, not AI priority scores.
        </p>
      </div>

      {totalActiveRequests === 0 ? (
        <div className="rounded-control border border-dashed border-border bg-dashboard px-4 py-8 text-center text-sm text-muted">
          No active relief requests available to categorize by urgency yet.
        </div>
      ) : (
        <div className="space-y-3.5">
          {items.map((item) => (
            <div key={item.level} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-sm">
                <div className="flex items-center gap-2">
                  <Badge variant={URGENCY_BADGE_VARIANT[item.level]}>
                    {item.label}
                  </Badge>
                </div>
                <span className="font-mono text-xs font-semibold text-navy tabular-nums">
                  {item.count.toLocaleString()} ({item.percentage}%)
                </span>
              </div>

              <div
                className="h-2.5 w-full overflow-hidden rounded-pill bg-slate-200"
                role="img"
                aria-label={`${item.label} urgency: ${item.count} requests (${item.percentage}%)`}
              >
                <div
                  className={`h-full rounded-pill transition-all ${URGENCY_BAR_CLASSES[item.level]}`}
                  style={{ width: `${item.percentage}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

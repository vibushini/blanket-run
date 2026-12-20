import type { ResourceComparisonItem } from '../../types/dashboard'
import { Badge } from '../ui/Badge'
import { Card } from '../ui/Card'

export interface ResourceComparisonProps {
  items: readonly ResourceComparisonItem[]
}

export function ResourceComparison({ items }: ResourceComparisonProps) {
  const maxQuantity = Math.max(
    1,
    ...items.flatMap((item) => [item.requestedQuantity, item.pledgedQuantity]),
  )

  const hasAnyQuantity = items.some(
    (item) => item.requestedQuantity > 0 || item.pledgedQuantity > 0,
  )

  return (
    <Card tone="surface" className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-navy sm:text-lg">
            Resource Demand vs. Unallocated Supply
          </h2>
          <p className="text-xs leading-relaxed text-muted sm:text-sm">
            Potential comparison across outstanding requests and unallocated
            donations (pledged, received, and verified; excluding cancelled and
            allocated). Pledged or unverified items are not confirmed inventory
            and do not guarantee fulfillment.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-navy">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-xs bg-navy"
              aria-hidden="true"
            />
            <span>Requested</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-xs bg-primary"
              aria-hidden="true"
            />
            <span>Unallocated Supply</span>
          </span>
        </div>
      </div>

      {!hasAnyQuantity ? (
        <div className="rounded-control border border-dashed border-border bg-dashboard px-4 py-6 text-center text-sm text-muted">
          No active requested or pledged item quantities recorded yet. All
          supported categories are shown at 0.
        </div>
      ) : null}

      <div className="space-y-4">
        {items.map((item) => {
          const requestedPercent =
            item.requestedQuantity === 0
              ? 0
              : Math.max((item.requestedQuantity / maxQuantity) * 100, 2)
          const pledgedPercent =
            item.pledgedQuantity === 0
              ? 0
              : Math.max((item.pledgedQuantity / maxQuantity) * 100, 2)

          return (
            <div
              key={item.itemType}
              className="space-y-2 rounded-control border border-border bg-dashboard/50 p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-navy">
                    {item.label}
                  </h3>
                  <p className="text-xs text-muted">{item.description}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {item.shortfall > 0 ? (
                    <Badge variant="danger">
                      Potential Shortfall: {item.shortfall.toLocaleString()}
                    </Badge>
                  ) : null}
                  {item.surplus > 0 ? (
                    <Badge variant="success">
                      Potential Surplus: {item.surplus.toLocaleString()}
                    </Badge>
                  ) : null}
                  {item.shortfall === 0 && item.surplus === 0 ? (
                    <Badge variant="neutral">Balanced (0 gap)</Badge>
                  ) : null}
                </div>
              </div>

              <div
                className="space-y-1.5"
                role="img"
                aria-label={`${item.label}: ${item.requestedQuantity} requested, ${item.pledgedQuantity} pledged, potential shortfall ${item.shortfall}, potential surplus ${item.surplus}`}
              >
                <div className="flex items-center gap-3">
                  <span className="w-20 shrink-0 text-xs font-medium text-slate-700">
                    Requested
                  </span>
                  <div className="h-3 flex-1 overflow-hidden rounded-pill bg-slate-200">
                    <div
                      className="h-full rounded-pill bg-navy transition-all"
                      style={{ width: `${requestedPercent}%` }}
                    />
                  </div>
                  <span className="w-12 shrink-0 text-right font-mono text-xs font-semibold text-navy tabular-nums">
                    {item.requestedQuantity.toLocaleString()}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <span className="w-20 shrink-0 text-xs font-medium text-slate-700">
                    Supply
                  </span>
                  <div className="h-3 flex-1 overflow-hidden rounded-pill bg-slate-200">
                    <div
                      className="h-full rounded-pill bg-primary transition-all"
                      style={{ width: `${pledgedPercent}%` }}
                    />
                  </div>
                  <span className="w-12 shrink-0 text-right font-mono text-xs font-semibold text-primary-hover tabular-nums">
                    {item.pledgedQuantity.toLocaleString()}
                  </span>
                </div>

                <p className="pt-0.5 text-[11px] text-muted">
                  Breakdown — Pledged:{' '}
                  <span className="font-mono font-medium text-navy">
                    {item.pledgedUnits.toLocaleString()}
                  </span>{' '}
                  • Received (unverified):{' '}
                  <span className="font-mono font-medium text-navy">
                    {item.receivedUnverifiedUnits.toLocaleString()}
                  </span>{' '}
                  • Verified available:{' '}
                  <span className="font-mono font-medium text-emerald-800">
                    {item.verifiedAvailableUnits.toLocaleString()}
                  </span>
                </p>
              </div>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

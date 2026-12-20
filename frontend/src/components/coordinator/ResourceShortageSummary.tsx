import type { ResourceShortageSummaryItem } from '../../types/recommendation'
import { Badge } from '../ui/Badge'
import { Card } from '../ui/Card'

export interface ResourceShortageSummaryProps {
  items: readonly ResourceShortageSummaryItem[]
}

export function ResourceShortageSummary({
  items,
}: ResourceShortageSummaryProps) {
  return (
    <Card tone="surface" className="space-y-4">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-navy sm:text-lg">
            Resource Shortage Summary
          </h2>
          <p className="text-xs leading-relaxed text-muted sm:text-sm">
            Grouped by resource type across active non-stale recommendations.
            Pledged and received unverified donations are shown separately and
            never counted as verified available inventory.
          </p>
        </div>
        <Badge variant="neutral">Verified Stock Only</Badge>
      </div>

      {/* Mobile cards */}
      <div className="grid gap-3 md:hidden">
        {items.map((item) => (
          <div
            key={item.item_type}
            className="space-y-2.5 rounded-control border border-border bg-dashboard/60 p-3.5"
          >
            <div>
              <h3 className="text-sm font-semibold text-navy">{item.label}</h3>
              <p className="text-xs text-muted">{item.description}</p>
            </div>
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-control border border-emerald-200 bg-emerald-50/60 px-2.5 py-1.5">
                <dt className="text-emerald-900">Verified Available</dt>
                <dd className="font-mono text-sm font-bold text-emerald-800 tabular-nums">
                  {item.verified_available_units.toLocaleString()}
                </dd>
              </div>
              <div className="rounded-control border border-border bg-surface px-2.5 py-1.5">
                <dt className="text-muted">Proposed Matched</dt>
                <dd className="font-mono text-sm font-semibold text-navy tabular-nums">
                  {item.proposed_matched_units.toLocaleString()}
                </dd>
              </div>
              <div className="rounded-control border border-red-200 bg-red-50/60 px-2.5 py-1.5">
                <dt className="text-red-900">Remaining Unmet</dt>
                <dd className="font-mono text-sm font-bold text-danger tabular-nums">
                  {item.remaining_unmet_demand_units.toLocaleString()}
                </dd>
              </div>
              <div className="rounded-control border border-border bg-surface px-2.5 py-1.5">
                <dt className="text-muted">Pledged (Unverified)</dt>
                <dd className="font-mono text-sm font-semibold text-amber-800 tabular-nums">
                  {item.pledged_unverified_units.toLocaleString()}
                </dd>
              </div>
            </dl>
          </div>
        ))}
      </div>

      {/* Desktop table */}
      <div className="hidden md:block">
        <table className="w-full table-fixed border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border text-xs font-semibold tracking-wide text-muted uppercase">
              <th className="w-[32%] py-2.5 pr-3">Resource Type</th>
              <th className="w-[17%] py-2.5 pr-3 text-right">
                Verified Available
              </th>
              <th className="w-[17%] py-2.5 pr-3 text-right">
                Proposed Matched
              </th>
              <th className="w-[17%] py-2.5 pr-3 text-right">
                Remaining Unmet
              </th>
              <th className="w-[17%] py-2.5 text-right">
                Pledged (Unverified)
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {items.map((item) => (
              <tr key={item.item_type}>
                <td className="py-3 pr-3">
                  <p className="font-semibold text-navy">{item.label}</p>
                  <p className="text-xs text-muted">{item.description}</p>
                </td>
                <td className="py-3 pr-3 text-right font-mono font-bold text-emerald-800 tabular-nums">
                  {item.verified_available_units.toLocaleString()}
                </td>
                <td className="py-3 pr-3 text-right font-mono font-semibold text-navy tabular-nums">
                  {item.proposed_matched_units.toLocaleString()}
                </td>
                <td className="py-3 pr-3 text-right font-mono font-bold text-danger tabular-nums">
                  {item.remaining_unmet_demand_units.toLocaleString()}
                </td>
                <td className="py-3 text-right font-mono font-semibold text-amber-800 tabular-nums">
                  {item.pledged_unverified_units.toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

import type { InventorySummary } from '../../types/inventory'
import { Badge } from '../ui/Badge'
import { Card } from '../ui/Card'

export interface InventoryBreakdownProps {
  inventory: InventorySummary
}

export function InventoryBreakdown({ inventory }: InventoryBreakdownProps) {
  return (
    <Card tone="surface" className="space-y-4">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-navy sm:text-lg">
            Resource Inventory Breakdown
          </h2>
          <p className="text-xs leading-relaxed text-muted sm:text-sm">
            Mutually exclusive unit counts derived from donation statuses and
            the distribution allocation ledger. Cancelled pledges and cancelled
            distributions are excluded from active consumption. Browser-local
            verification does not represent real physical stock.
          </p>
        </div>
        <Badge variant="neutral">Mutually Exclusive Buckets</Badge>
      </div>

      {/* Mobile cards */}
      <div className="grid gap-3 md:hidden">
        {inventory.categories.map((category) => (
          <div
            key={category.itemType}
            className="space-y-2.5 rounded-control border border-border bg-dashboard/60 p-3.5"
          >
            <div>
              <h3 className="text-sm font-semibold text-navy">
                {category.label}
              </h3>
              <p className="text-xs text-muted">{category.description}</p>
            </div>
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-control border border-border bg-surface px-2.5 py-1.5">
                <dt className="text-muted">Pledged</dt>
                <dd className="font-mono text-sm font-semibold text-amber-800 tabular-nums">
                  {category.pledgedUnits.toLocaleString()}
                </dd>
              </div>
              <div className="rounded-control border border-border bg-surface px-2.5 py-1.5">
                <dt className="text-muted">Received (Unverified)</dt>
                <dd className="font-mono text-sm font-semibold text-sky-800 tabular-nums">
                  {category.receivedUnverifiedUnits.toLocaleString()}
                </dd>
              </div>
              <div className="rounded-control border border-emerald-200 bg-emerald-50/60 px-2.5 py-1.5">
                <dt className="text-emerald-900">Verified Available</dt>
                <dd className="font-mono text-sm font-bold text-emerald-800 tabular-nums">
                  {category.verifiedAvailableUnits.toLocaleString()}
                </dd>
              </div>
              <div className="rounded-control border border-orange-200 bg-cream px-2.5 py-1.5">
                <dt className="text-primary-hover">Allocated</dt>
                <dd className="font-mono text-sm font-semibold text-primary-hover tabular-nums">
                  {category.allocatedUnits.toLocaleString()}
                </dd>
              </div>
              <div className="rounded-control border border-border bg-surface px-2.5 py-1.5">
                <dt className="text-muted">Dispatched</dt>
                <dd className="font-mono text-sm font-semibold text-navy tabular-nums">
                  {category.dispatchedUnits.toLocaleString()}
                </dd>
              </div>
              <div className="rounded-control border border-border bg-surface px-2.5 py-1.5">
                <dt className="text-muted">Delivered</dt>
                <dd className="font-mono text-sm font-semibold text-emerald-800 tabular-nums">
                  {category.deliveredUnits.toLocaleString()}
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
              <th className="w-[28%] py-2.5 pr-3">Resource Category</th>
              <th className="w-[12%] py-2.5 pr-3 text-right">Pledged</th>
              <th className="w-[14%] py-2.5 pr-3 text-right">
                Received (Unverified)
              </th>
              <th className="w-[14%] py-2.5 pr-3 text-right">
                Verified Available
              </th>
              <th className="w-[11%] py-2.5 pr-3 text-right">Allocated</th>
              <th className="w-[11%] py-2.5 pr-3 text-right">Dispatched</th>
              <th className="w-[10%] py-2.5 text-right">Delivered</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {inventory.categories.map((category) => (
              <tr key={category.itemType}>
                <td className="py-3 pr-3">
                  <p className="font-semibold text-navy">{category.label}</p>
                  <p className="text-xs text-muted">{category.description}</p>
                </td>
                <td className="py-3 pr-3 text-right font-mono font-semibold text-amber-800 tabular-nums">
                  {category.pledgedUnits.toLocaleString()}
                </td>
                <td className="py-3 pr-3 text-right font-mono font-semibold text-sky-800 tabular-nums">
                  {category.receivedUnverifiedUnits.toLocaleString()}
                </td>
                <td className="py-3 pr-3 text-right font-mono font-bold text-emerald-800 tabular-nums">
                  {category.verifiedAvailableUnits.toLocaleString()}
                </td>
                <td className="py-3 pr-3 text-right font-mono font-semibold text-primary-hover tabular-nums">
                  {category.allocatedUnits.toLocaleString()}
                </td>
                <td className="py-3 pr-3 text-right font-mono font-semibold text-navy tabular-nums">
                  {category.dispatchedUnits.toLocaleString()}
                </td>
                <td className="py-3 text-right font-mono font-semibold text-emerald-800 tabular-nums">
                  {category.deliveredUnits.toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

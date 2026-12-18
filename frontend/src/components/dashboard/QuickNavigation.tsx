import type { LucideIcon } from 'lucide-react'
import {
  ArrowRight,
  ClipboardList,
  Package,
  Sparkles,
  Truck,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge } from '../ui/Badge'
import { Card } from '../ui/Card'

interface QuickNavLinkItem {
  title: string
  description: string
  to: string
  icon: LucideIcon
  statusLabel: string
  statusVariant: 'info' | 'neutral'
}

const QUICK_NAV_ITEMS: readonly QuickNavLinkItem[] = [
  {
    title: 'Relief Requests Queue',
    description:
      'Review, filter, inspect, and update statuses for incoming relief requests.',
    to: '/coordinator/requests',
    icon: ClipboardList,
    statusLabel: 'Active • Local Demo',
    statusVariant: 'info',
  },
  {
    title: 'Donations & Inventory',
    description:
      'Manage donation pledges, verify receipts, and inspect inventory status buckets.',
    to: '/coordinator/donations',
    icon: Package,
    statusLabel: 'Active • Local Demo',
    statusVariant: 'info',
  },
  {
    title: 'AI Recommendations',
    description:
      'Planned human-reviewed triage and matching workspace (AI not connected).',
    to: '/coordinator/ai-recommendations',
    icon: Sparkles,
    statusLabel: 'Scaffold • Upcoming',
    statusVariant: 'neutral',
  },
  {
    title: 'Distribution Tracking',
    description:
      'Planned dispatch and delivery milestone tracker (dispatch not active).',
    to: '/coordinator/distributions',
    icon: Truck,
    statusLabel: 'Scaffold • Upcoming',
    statusVariant: 'neutral',
  },
]

export function QuickNavigation() {
  return (
    <Card tone="surface" className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-navy sm:text-lg">
          Quick Navigation
        </h2>
        <p className="text-xs text-muted sm:text-sm">
          Navigate to other coordinator workspace sections. Overview, Relief
          Requests, and Donations &amp; Inventory run on browser-local demo
          data; AI Recommendations and Distribution Tracking remain upcoming
          scaffolds.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {QUICK_NAV_ITEMS.map((item) => {
          const Icon = item.icon
          return (
            <Link
              key={item.to}
              to={item.to}
              className="group flex flex-col justify-between gap-3 rounded-control border border-border bg-dashboard/60 p-4 transition-colors hover:border-primary/50 hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-navy group-hover:border-orange-200 group-hover:text-primary-hover">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <Badge variant={item.statusVariant}>{item.statusLabel}</Badge>
                </div>

                <h3 className="text-sm font-semibold text-navy">
                  {item.title}
                </h3>
                <p className="text-xs leading-relaxed text-muted">
                  {item.description}
                </p>
              </div>

              <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary-hover group-hover:text-navy">
                <span>Open Route</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </Link>
          )
        })}
      </div>
    </Card>
  )
}

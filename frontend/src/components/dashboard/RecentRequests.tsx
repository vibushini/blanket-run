import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { ReliefRequest, RequestStatus, UrgencyLevel } from '../../types/relief'
import { formatDisplayDate } from '../../utils/formatDate'
import { Badge } from '../ui/Badge'
import { Card } from '../ui/Card'

export interface RecentRequestsProps {
  requests: readonly ReliefRequest[]
}

const URGENCY_LABEL: Record<UrgencyLevel, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
}

const URGENCY_BADGE: Record<UrgencyLevel, 'danger' | 'warning' | 'neutral'> = {
  critical: 'danger',
  high: 'warning',
  medium: 'warning',
  low: 'neutral',
}

const STATUS_BADGE: Record<
  RequestStatus,
  'neutral' | 'info' | 'success' | 'warning' | 'danger'
> = {
  submitted: 'info',
  in_review: 'warning',
  approved: 'success',
  dispatched: 'info',
  completed: 'success',
  cancelled: 'danger',
}

function formatStatusLabel(status: RequestStatus): string {
  return status.replace(/_/g, ' ')
}

export function RecentRequests({ requests }: RecentRequestsProps) {
  return (
    <Card tone="surface" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-navy sm:text-lg">
            Recent Relief Requests
          </h2>
          <p className="text-xs text-muted">
            Up to 5 most recent demonstration requests ordered by creation time.
          </p>
        </div>

        <Link
          to="/coordinator/requests"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-hover transition-colors hover:text-navy"
        >
          <span>View All Requests</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      {requests.length === 0 ? (
        <div className="rounded-control border border-dashed border-border bg-dashboard px-4 py-6 text-center text-sm text-muted">
          No demonstration relief requests stored yet.{' '}
          <Link
            to="/request-relief"
            className="font-semibold text-primary-hover underline-offset-2 hover:underline"
          >
            Submit a synthetic request
          </Link>{' '}
          to see it reflected here.
        </div>
      ) : (
        <>
          {/* Mobile stacked cards */}
          <ul className="space-y-3 md:hidden">
            {requests.map((request) => (
              <li
                key={request.id}
                className="space-y-2.5 rounded-control border border-border bg-dashboard/60 p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-navy">
                      {request.requester_name}
                    </p>
                    <p className="break-all font-mono text-[11px] text-muted">
                      {request.id}
                    </p>
                  </div>
                  <Badge variant={URGENCY_BADGE[request.urgency]}>
                    {URGENCY_LABEL[request.urgency]}
                  </Badge>
                </div>

                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <dt className="text-muted">Location</dt>
                    <dd className="font-medium text-navy">
                      {request.locality}, {request.city}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">People</dt>
                    <dd className="font-semibold text-navy tabular-nums">
                      {request.people_count}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Status</dt>
                    <dd className="mt-0.5 capitalize">
                      <Badge variant={STATUS_BADGE[request.status]}>
                        {formatStatusLabel(request.status)}
                      </Badge>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Created</dt>
                    <dd className="font-medium text-navy">
                      {formatDisplayDate(request.created_at)}
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>

          {/* Desktop table */}
          <div className="hidden md:block">
            <table className="w-full table-fixed border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs font-semibold tracking-wide text-muted uppercase">
                  <th className="w-[18%] py-2.5 pr-3">Reference</th>
                  <th className="w-[22%] py-2.5 pr-3">Requester</th>
                  <th className="w-[20%] py-2.5 pr-3">Location</th>
                  <th className="w-[9%] py-2.5 pr-3">People</th>
                  <th className="w-[11%] py-2.5 pr-3">Urgency</th>
                  <th className="w-[10%] py-2.5 pr-3">Status</th>
                  <th className="w-[10%] py-2.5 text-right">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {requests.map((request) => (
                  <tr key={request.id} className="align-top">
                    <td className="py-3 pr-3 font-mono text-xs break-all text-muted">
                      {request.id}
                    </td>
                    <td className="py-3 pr-3 font-medium break-words text-navy">
                      {request.requester_name}
                    </td>
                    <td className="py-3 pr-3 break-words text-slate-700">
                      {request.locality}, {request.city}
                    </td>
                    <td className="py-3 pr-3 font-semibold text-navy tabular-nums">
                      {request.people_count}
                    </td>
                    <td className="py-3 pr-3">
                      <Badge variant={URGENCY_BADGE[request.urgency]}>
                        {URGENCY_LABEL[request.urgency]}
                      </Badge>
                    </td>
                    <td className="py-3 pr-3 capitalize">
                      <Badge variant={STATUS_BADGE[request.status]}>
                        {formatStatusLabel(request.status)}
                      </Badge>
                    </td>
                    <td className="py-3 text-right text-xs text-muted">
                      {formatDisplayDate(request.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  )
}

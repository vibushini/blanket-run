import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { sumItemQuantities } from '../../services/dashboardService'
import type {
  Donation,
  DonationAvailability,
  DonationStatus,
} from '../../types/donation'
import { formatDisplayDate } from '../../utils/formatDate'
import { Badge } from '../ui/Badge'
import { Card } from '../ui/Card'

export interface RecentDonationsProps {
  donations: readonly Donation[]
}

const AVAILABILITY_LABEL: Record<DonationAvailability, string> = {
  available_now: 'Available Now',
  within_3_days: 'Within 3 Days',
  within_7_days: 'Within 7 Days',
}

const STATUS_BADGE: Record<
  DonationStatus,
  'neutral' | 'info' | 'success' | 'warning' | 'danger'
> = {
  pledged: 'warning',
  received: 'info',
  verified: 'success',
  allocated: 'info',
  cancelled: 'danger',
}

export function RecentDonations({ donations }: RecentDonationsProps) {
  return (
    <Card tone="surface" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-navy sm:text-lg">
            Recent Donation Pledges
          </h2>
          <p className="text-xs text-muted">
            Up to 5 most recent pledges ordered by creation time. Pledged items
            are unverified offers, not received inventory.
          </p>
        </div>

        <Link
          to="/coordinator/donations"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-hover transition-colors hover:text-navy"
        >
          <span>View All Donations</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      {donations.length === 0 ? (
        <div className="rounded-control border border-dashed border-border bg-dashboard px-4 py-6 text-center text-sm text-muted">
          No demonstration donation pledges stored yet.{' '}
          <Link
            to="/donate"
            className="font-semibold text-primary-hover underline-offset-2 hover:underline"
          >
            Submit a synthetic pledge
          </Link>{' '}
          to see it reflected here.
        </div>
      ) : (
        <>
          {/* Mobile stacked cards */}
          <ul className="space-y-3 md:hidden">
            {donations.map((donation) => {
              const totalQty = sumItemQuantities(donation.items)
              return (
                <li
                  key={donation.id}
                  className="space-y-2.5 rounded-control border border-border bg-dashboard/60 p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-navy">
                        {donation.donor_name}
                      </p>
                      <p className="break-all font-mono text-[11px] text-muted">
                        {donation.id}
                      </p>
                    </div>
                    <Badge variant={STATUS_BADGE[donation.status]}>
                      <span className="capitalize">{donation.status}</span>
                    </Badge>
                  </div>

                  <dl className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <dt className="text-muted">Location</dt>
                      <dd className="font-medium text-navy">
                        {donation.locality}, {donation.city}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">Total Pledged Qty</dt>
                      <dd className="font-semibold text-navy tabular-nums">
                        {totalQty.toLocaleString()}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">Availability</dt>
                      <dd className="font-medium text-navy">
                        {AVAILABILITY_LABEL[donation.availability]}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">Created</dt>
                      <dd className="font-medium text-navy">
                        {formatDisplayDate(donation.created_at)}
                      </dd>
                    </div>
                  </dl>
                </li>
              )
            })}
          </ul>

          {/* Desktop table */}
          <div className="hidden md:block">
            <table className="w-full table-fixed border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs font-semibold tracking-wide text-muted uppercase">
                  <th className="w-[22%] py-2.5 pr-3">Reference</th>
                  <th className="w-[20%] py-2.5 pr-3">Donor</th>
                  <th className="w-[18%] py-2.5 pr-3">Location</th>
                  <th className="w-[10%] py-2.5 pr-3">Pledged Qty</th>
                  <th className="w-[12%] py-2.5 pr-3">Availability</th>
                  <th className="w-[9%] py-2.5 pr-3">Status</th>
                  <th className="w-[9%] py-2.5 text-right">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {donations.map((donation) => {
                  const totalQty = sumItemQuantities(donation.items)
                  return (
                    <tr key={donation.id} className="align-top">
                      <td className="py-3 pr-3 font-mono text-xs break-all text-muted">
                        {donation.id}
                      </td>
                      <td className="py-3 pr-3 font-medium break-words text-navy">
                        {donation.donor_name}
                      </td>
                      <td className="py-3 pr-3 break-words text-slate-700">
                        {donation.locality}, {donation.city}
                      </td>
                      <td className="py-3 pr-3 font-semibold text-navy tabular-nums">
                        {totalQty.toLocaleString()}
                      </td>
                      <td className="py-3 pr-3 text-xs text-slate-700">
                        {AVAILABILITY_LABEL[donation.availability]}
                      </td>
                      <td className="py-3 pr-3 capitalize">
                        <Badge variant={STATUS_BADGE[donation.status]}>
                          {donation.status}
                        </Badge>
                      </td>
                      <td className="py-3 text-right text-xs text-muted">
                        {formatDisplayDate(donation.created_at)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  )
}

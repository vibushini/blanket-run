import { useState } from 'react'
import { AlertCircle, CheckCircle2, Info } from 'lucide-react'
import type { Donation, DonationStatus } from '../../types/donation'
import {
  AVAILABILITY_LABEL,
  CONDITION_LABEL,
  DONATION_STATUS_BADGE,
  DONATION_STATUS_LABEL,
  DONOR_TYPE_LABEL,
  HANDOVER_LABEL,
  ITEM_LABEL_BY_TYPE,
} from '../../utils/coordinatorLabels'
import { formatDisplayDateTime } from '../../utils/formatDate'
import { getAllowedDonationTransitions } from '../../utils/statusTransitions'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { ModalDialog } from '../ui/ModalDialog'

export interface DonationDetailModalProps {
  donation: Donation | null
  isUpdating: boolean
  updateError: string | null
  updateSuccess: string | null
  onClose: () => void
  onUpdateStatus: (id: string, nextStatus: DonationStatus) => Promise<void>
}

export function DonationDetailModal({
  donation,
  isUpdating,
  updateError,
  updateSuccess,
  onClose,
  onUpdateStatus,
}: DonationDetailModalProps) {
  const [pendingConfirmStatus, setPendingConfirmStatus] =
    useState<DonationStatus | null>(null)

  if (!donation) {
    return null
  }

  const allowedTransitions = getAllowedDonationTransitions(donation.status)

  function handleClose() {
    if (isUpdating) {
      return
    }
    setPendingConfirmStatus(null)
    onClose()
  }

  async function handleConfirmTransition() {
    if (!donation || !pendingConfirmStatus || isUpdating) {
      return
    }
    const targetStatus = pendingConfirmStatus
    setPendingConfirmStatus(null)
    await onUpdateStatus(donation.id, targetStatus)
  }

  return (
    <ModalDialog
      open={Boolean(donation)}
      onClose={handleClose}
      title="Donation Pledge Details"
      subtitle={`Reference: ${donation.id}`}
      disableClose={isUpdating}
      footer={
        <div className="space-y-3">
          {pendingConfirmStatus ? (
            <div
              role="alertdialog"
              aria-label="Confirm donation status change"
              className="space-y-3 rounded-control border border-orange-300 bg-cream p-3.5 text-sm"
            >
              <p className="font-semibold text-navy">
                {pendingConfirmStatus === 'received'
                  ? 'Confirm marking donation as Received?'
                  : pendingConfirmStatus === 'verified'
                    ? 'Confirm complete donation verification?'
                    : 'Confirm pledge cancellation?'}
              </p>
              <p className="text-xs leading-relaxed text-slate-700">
                {pendingConfirmStatus === 'received'
                  ? 'Marks this synthetic pledge as received in local demonstration storage (still unverified and excluded from verified available inventory).'
                  : pendingConfirmStatus === 'verified'
                    ? 'Verification confirms the complete recorded donation quantities and condition. If actual quantities or condition differ, do not verify—partial receipt and reconciliation are not supported yet.'
                    : 'Cancelling marks this pledge as cancelled and excludes it from active supply. The record remains stored.'}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant={
                    pendingConfirmStatus === 'cancelled' ? 'danger' : 'primary'
                  }
                  size="sm"
                  disabled={isUpdating}
                  onClick={() => void handleConfirmTransition()}
                >
                  {isUpdating
                    ? 'Updating...'
                    : pendingConfirmStatus === 'received'
                      ? 'Confirm Received'
                      : pendingConfirmStatus === 'verified'
                        ? 'Confirm Complete Verification'
                        : 'Confirm Cancellation'}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isUpdating}
                  onClick={() => setPendingConfirmStatus(null)}
                >
                  Keep Current Status
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-2">
                {allowedTransitions.includes('received') ? (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={isUpdating}
                    onClick={() => setPendingConfirmStatus('received')}
                  >
                    Mark Received
                  </Button>
                ) : null}
                {allowedTransitions.includes('verified') ? (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={isUpdating}
                    onClick={() => setPendingConfirmStatus('verified')}
                  >
                    Verify Complete Pledge
                  </Button>
                ) : null}
                {allowedTransitions.includes('cancelled') ? (
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={isUpdating}
                    onClick={() => setPendingConfirmStatus('cancelled')}
                  >
                    Cancel Pledge
                  </Button>
                ) : null}
                {allowedTransitions.length === 0 ? (
                  <span className="text-xs text-muted">
                    No Phase 5E manual transitions available from{' '}
                    <span className="font-semibold">
                      {DONATION_STATUS_LABEL[donation.status]}
                    </span>
                    .
                  </span>
                ) : null}
              </div>

              <Button
                variant="outline"
                size="sm"
                disabled={isUpdating}
                onClick={handleClose}
              >
                Close
              </Button>
            </div>
          )}
        </div>
      }
    >
      <div className="space-y-5">
        {updateError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-control border border-red-200 bg-red-50 p-3 text-sm text-red-900"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-danger"
              aria-hidden="true"
            />
            <p>{updateError}</p>
          </div>
        ) : null}

        {updateSuccess ? (
          <div
            role="status"
            aria-live="polite"
            className="flex items-start gap-2.5 rounded-control border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
          >
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <p>{updateSuccess}</p>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={DONATION_STATUS_BADGE[donation.status]}>
            Status: {DONATION_STATUS_LABEL[donation.status]}
          </Badge>
          <Badge variant="neutral">
            Condition: {CONDITION_LABEL[donation.condition]}
          </Badge>
        </div>

        <dl className="grid gap-3 rounded-control border border-border bg-dashboard/60 p-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted">Donor Name</dt>
            <dd className="font-semibold text-navy">{donation.donor_name}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Donor Type</dt>
            <dd className="font-medium text-navy">
              {DONOR_TYPE_LABEL[donation.donor_type]}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">City / District</dt>
            <dd className="font-medium text-navy">{donation.city}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Locality / Neighborhood</dt>
            <dd className="font-medium text-navy">{donation.locality}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Availability</dt>
            <dd className="font-medium text-navy">
              {AVAILABILITY_LABEL[donation.availability]}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Handover Preference</dt>
            <dd className="font-medium text-navy">
              {HANDOVER_LABEL[donation.handover_preference]}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Created</dt>
            <dd className="font-medium text-navy">
              {formatDisplayDateTime(donation.created_at)}
            </dd>
          </div>
          {donation.updated_at ? (
            <div>
              <dt className="text-xs text-muted">Last Updated</dt>
              <dd className="font-medium text-navy">
                {formatDisplayDateTime(donation.updated_at)}
              </dd>
            </div>
          ) : null}
        </dl>

        <div className="space-y-2">
          <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">
            Pledged Resources &amp; Quantities
          </h3>
          <ul className="grid gap-2 sm:grid-cols-2">
            {donation.items.map((item) => (
              <li
                key={item.item_type}
                className="flex items-center justify-between rounded-control border border-border bg-surface px-3 py-2 text-sm"
              >
                <span className="font-medium text-navy">
                  {ITEM_LABEL_BY_TYPE[item.item_type]}
                </span>
                <span className="font-mono font-semibold text-primary-hover tabular-nums">
                  × {item.quantity.toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-1.5">
          <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">
            Notes
          </h3>
          <div className="rounded-control border border-border bg-surface p-3 text-sm whitespace-pre-wrap break-words text-slate-700">
            {donation.notes ? donation.notes : 'No additional notes provided.'}
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-control border border-border bg-dashboard px-3.5 py-2.5 text-xs text-slate-700">
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-primary-hover"
            aria-hidden="true"
          />
          <p>
            A pledged donation is not confirmed inventory. Only complete pledges
            marked <span className="font-semibold">Verified</span> appear in
            verified available inventory, and browser-local verification does
            not represent real physical stock.
          </p>
        </div>
      </div>
    </ModalDialog>
  )
}

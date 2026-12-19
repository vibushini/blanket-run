import { useId, useState } from 'react'
import { AlertCircle, CheckCircle2, Info } from 'lucide-react'
import type { Distribution, DistributionStatus } from '../../types/distribution'
import {
  DISTRIBUTION_STATUS_BADGE,
  DISTRIBUTION_STATUS_LABEL,
  ITEM_LABEL_BY_TYPE,
} from '../../utils/coordinatorLabels'
import { formatDisplayDateTime } from '../../utils/formatDate'
import { getAllowedDistributionTransitions } from '../../utils/statusTransitions'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { ModalDialog } from '../ui/ModalDialog'

export interface DistributionDetailModalProps {
  distribution: Distribution | null
  isUpdating: boolean
  updateError: string | null
  updateSuccess: string | null
  onClose: () => void
  onUpdateStatus: (
    id: string,
    nextStatus: DistributionStatus,
    notes?: string,
  ) => Promise<void>
}

export function DistributionDetailModal({
  distribution,
  isUpdating,
  updateError,
  updateSuccess,
  onClose,
  onUpdateStatus,
}: DistributionDetailModalProps) {
  const notesInputId = useId()
  const [pendingStatus, setPendingStatus] = useState<DistributionStatus | null>(
    null,
  )
  const [transitionNotes, setTransitionNotes] = useState('')
  const [reasonError, setReasonError] = useState<string | null>(null)

  if (!distribution) {
    return null
  }

  const allowedTransitions = getAllowedDistributionTransitions(
    distribution.status,
  )

  function handleClose() {
    if (isUpdating) {
      return
    }
    setPendingStatus(null)
    setTransitionNotes('')
    setReasonError(null)
    onClose()
  }

  async function handleConfirmTransition() {
    if (!distribution || !pendingStatus || isUpdating) {
      return
    }
    const trimmed = transitionNotes.trim()
    if (pendingStatus === 'cancelled' && !trimmed) {
      setReasonError('Enter a reason before cancelling this distribution.')
      return
    }

    const targetStatus = pendingStatus
    setPendingStatus(null)
    setReasonError(null)
    await onUpdateStatus(distribution.id, targetStatus, trimmed || undefined)
    setTransitionNotes('')
  }

  return (
    <ModalDialog
      open={Boolean(distribution)}
      onClose={handleClose}
      title="Distribution Details & Timeline"
      subtitle={`Distribution: ${distribution.id}`}
      disableClose={isUpdating}
      maxWidthClass="max-w-3xl"
      footer={
        <div className="space-y-3">
          {pendingStatus ? (
            <div
              role="alertdialog"
              aria-label="Confirm distribution status update"
              className="space-y-3 rounded-control border border-orange-300 bg-cream p-4 text-sm"
            >
              <p className="font-semibold text-navy">
                {pendingStatus === 'dispatched'
                  ? 'Confirm dispatching this distribution?'
                  : pendingStatus === 'delivered'
                    ? 'Confirm delivery completion?'
                    : 'Confirm cancelling this pre-dispatch distribution?'}
              </p>
              <p className="text-xs leading-relaxed text-slate-700">
                {pendingStatus === 'dispatched'
                  ? 'Dispatched updates the effective relief request status to Dispatched and keeps allocated quantities consumed. Post-dispatch cancellation is not permitted.'
                  : pendingStatus === 'delivered'
                    ? 'Delivered records delivery completion, updates the effective relief request status to Completed, and permanently retains consumed inventory.'
                    : 'Pre-dispatch cancellation releases the allocated item quantities back to verified available inventory while preserving this cancelled distribution in history and leaving the underlying request Approved.'}
              </p>

              <div className="space-y-1.5">
                <label
                  htmlFor={notesInputId}
                  className="block text-xs font-medium text-navy"
                >
                  {pendingStatus === 'cancelled' ? (
                    <>
                      Cancellation Reason{' '}
                      <span className="text-danger" aria-hidden="true">
                        *
                      </span>
                    </>
                  ) : (
                    'Status Update Notes (Optional)'
                  )}
                </label>
                <textarea
                  id={notesInputId}
                  rows={2}
                  maxLength={300}
                  value={transitionNotes}
                  onChange={(event) => {
                    setTransitionNotes(event.target.value)
                    setReasonError(null)
                  }}
                  placeholder={
                    pendingStatus === 'cancelled'
                      ? 'Required reason for releasing pre-dispatch allocation...'
                      : 'Optional dispatch or handoff note...'
                  }
                  aria-invalid={reasonError ? true : undefined}
                  className={`w-full rounded-control border bg-surface px-3 py-2 text-xs text-navy placeholder:text-muted focus:outline-none focus:ring-2 ${
                    reasonError
                      ? 'border-danger focus:border-danger focus:ring-danger/20'
                      : 'border-border focus:border-primary focus:ring-primary/20'
                  }`}
                />
                {reasonError ? (
                  <p role="alert" className="text-xs font-medium text-danger">
                    {reasonError}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  variant={pendingStatus === 'cancelled' ? 'danger' : 'primary'}
                  size="sm"
                  disabled={isUpdating}
                  onClick={() => void handleConfirmTransition()}
                >
                  {isUpdating
                    ? 'Updating...'
                    : pendingStatus === 'dispatched'
                      ? 'Confirm Dispatch'
                      : pendingStatus === 'delivered'
                        ? 'Confirm Delivery'
                        : 'Confirm Cancellation'}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isUpdating}
                  onClick={() => {
                    setPendingStatus(null)
                    setReasonError(null)
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                {allowedTransitions.includes('dispatched') ? (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={isUpdating}
                    onClick={() => setPendingStatus('dispatched')}
                  >
                    Mark Dispatched
                  </Button>
                ) : null}
                {allowedTransitions.includes('delivered') ? (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={isUpdating}
                    onClick={() => setPendingStatus('delivered')}
                  >
                    Confirm Delivery
                  </Button>
                ) : null}
                {allowedTransitions.includes('cancelled') ? (
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={isUpdating}
                    onClick={() => setPendingStatus('cancelled')}
                  >
                    Cancel Before Dispatch
                  </Button>
                ) : null}
                {allowedTransitions.length === 0 ? (
                  <span className="text-xs text-muted">
                    Terminal status:{' '}
                    <span className="font-semibold text-navy">
                      {DISTRIBUTION_STATUS_LABEL[distribution.status]}
                    </span>
                    . No further transitions permitted.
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
          <Badge variant={DISTRIBUTION_STATUS_BADGE[distribution.status]}>
            Status: {DISTRIBUTION_STATUS_LABEL[distribution.status]}
          </Badge>
          <Badge variant="neutral">
            Total Units: {distribution.total_allocated_units.toLocaleString()}
          </Badge>
        </div>

        <dl className="grid gap-3 rounded-control border border-border bg-dashboard/60 p-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted">Requester</dt>
            <dd className="font-semibold text-navy">
              {distribution.requester_name}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Location &amp; People</dt>
            <dd className="font-medium text-navy">
              {distribution.locality}, {distribution.city} •{' '}
              {distribution.people_count} people
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Relief Request Reference</dt>
            <dd className="font-mono text-xs text-navy">
              {distribution.request_id}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Recommendation Reference</dt>
            <dd className="font-mono text-xs text-navy">
              {distribution.recommendation_id}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Created (Allocated)</dt>
            <dd className="font-medium text-navy">
              {formatDisplayDateTime(distribution.created_at)}
            </dd>
          </div>
          {distribution.dispatched_at ? (
            <div>
              <dt className="text-xs text-muted">Dispatched At</dt>
              <dd className="font-medium text-navy">
                {formatDisplayDateTime(distribution.dispatched_at)}
              </dd>
            </div>
          ) : null}
          {distribution.delivered_at ? (
            <div>
              <dt className="text-xs text-muted">Delivered At</dt>
              <dd className="font-medium text-navy">
                {formatDisplayDateTime(distribution.delivered_at)}
              </dd>
            </div>
          ) : null}
          {distribution.cancelled_at ? (
            <div>
              <dt className="text-xs text-muted">Cancelled At</dt>
              <dd className="font-medium text-navy">
                {formatDisplayDateTime(distribution.cancelled_at)}
              </dd>
            </div>
          ) : null}
        </dl>

        {/* Allocated Items */}
        <div className="space-y-2">
          <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">
            Allocated Resources &amp; Source Donations
          </h3>
          <ul className="space-y-2">
            {distribution.allocation_items.map((item) => (
              <li
                key={`${item.source_donation_id}-${item.item_type}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-surface px-3.5 py-2.5 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-navy">
                    {ITEM_LABEL_BY_TYPE[item.item_type]}
                  </p>
                  <p className="break-all text-xs text-muted">
                    Source: {item.donor_name} (
                    <span className="font-mono">{item.source_donation_id}</span>)
                  </p>
                </div>
                <span className="font-mono font-semibold text-primary-hover tabular-nums">
                  × {item.allocated_quantity.toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {distribution.coordinator_notes ? (
          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">
              Coordinator Notes
            </h3>
            <div className="rounded-control border border-border bg-surface p-3 text-sm whitespace-pre-wrap break-words text-slate-700">
              {distribution.coordinator_notes}
            </div>
          </div>
        ) : null}

        {distribution.cancellation_reason ? (
          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold tracking-wider text-danger uppercase">
              Cancellation Reason
            </h3>
            <div className="rounded-control border border-red-200 bg-red-50/70 p-3 text-sm whitespace-pre-wrap break-words text-red-950">
              {distribution.cancellation_reason}
            </div>
          </div>
        ) : null}

        {/* Status History Timeline */}
        <div className="space-y-2">
          <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">
            Status Timeline
          </h3>
          <ol className="space-y-2">
            {distribution.status_history.map((entry, idx) => (
              <li
                key={`${entry.status}-${entry.timestamp}-${idx}`}
                className="flex items-start justify-between gap-3 rounded-control border border-border bg-dashboard/40 px-3.5 py-2.5 text-xs"
              >
                <div className="space-y-1">
                  <Badge variant={DISTRIBUTION_STATUS_BADGE[entry.status]}>
                    {DISTRIBUTION_STATUS_LABEL[entry.status]}
                  </Badge>
                  {entry.notes ? (
                    <p className="whitespace-pre-wrap break-words text-slate-700">
                      {entry.notes}
                    </p>
                  ) : null}
                </div>
                <span className="shrink-0 text-muted">
                  {formatDisplayDateTime(entry.timestamp)}
                </span>
              </li>
            ))}
          </ol>
        </div>

        <div className="flex items-start gap-2.5 rounded-control border border-border bg-dashboard px-3.5 py-2.5 text-xs text-slate-700">
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-primary-hover"
            aria-hidden="true"
          />
          <p>
            Local demonstration distribution workflow. Cancellation is only
            allowed prior to dispatch; delivered supplies remain permanently
            consumed in the allocation ledger.
          </p>
        </div>
      </div>
    </ModalDialog>
  )
}

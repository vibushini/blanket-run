import { useState } from 'react'
import { AlertCircle, CheckCircle2, Info } from 'lucide-react'
import type { Distribution } from '../../types/distribution'
import type { ReliefRequest, RequestStatus } from '../../types/relief'
import {
  DISTRIBUTION_STATUS_BADGE,
  DISTRIBUTION_STATUS_LABEL,
  ITEM_LABEL_BY_TYPE,
  REQUESTER_TYPE_LABEL,
  REQUEST_STATUS_BADGE,
  REQUEST_STATUS_LABEL,
  URGENCY_BADGE_VARIANT,
  URGENCY_LABEL,
} from '../../utils/coordinatorLabels'
import { formatDisplayDateTime } from '../../utils/formatDate'
import { getAllowedRequestTransitions } from '../../utils/statusTransitions'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { ModalDialog } from '../ui/ModalDialog'

export interface RequestDetailModalProps {
  request: ReliefRequest | null
  activeDistribution?: Distribution | null
  isUpdating: boolean
  updateError: string | null
  updateSuccess: string | null
  onClose: () => void
  onUpdateStatus: (id: string, nextStatus: RequestStatus) => Promise<void>
}

export function RequestDetailModal({
  request,
  activeDistribution = null,
  isUpdating,
  updateError,
  updateSuccess,
  onClose,
  onUpdateStatus,
}: RequestDetailModalProps) {
  const [pendingConfirmStatus, setPendingConfirmStatus] =
    useState<RequestStatus | null>(null)

  if (!request) {
    return null
  }

  const hasActiveAllocation = Boolean(activeDistribution)
  const allowedTransitions = hasActiveAllocation
    ? []
    : getAllowedRequestTransitions(request)

  function handleClose() {
    if (isUpdating) {
      return
    }
    setPendingConfirmStatus(null)
    onClose()
  }

  async function handleActionClick(nextStatus: RequestStatus) {
    if (isUpdating) {
      return
    }
    if (nextStatus === 'approved' || nextStatus === 'cancelled') {
      setPendingConfirmStatus(nextStatus)
      return
    }
    setPendingConfirmStatus(null)
    await onUpdateStatus(request!.id, nextStatus)
  }

  async function handleConfirmTransition() {
    if (!request || !pendingConfirmStatus || isUpdating) {
      return
    }
    const targetStatus = pendingConfirmStatus
    setPendingConfirmStatus(null)
    await onUpdateStatus(request.id, targetStatus)
  }

  return (
    <ModalDialog
      open={Boolean(request)}
      onClose={handleClose}
      title="Relief Request Details"
      subtitle={`Reference: ${request.id}`}
      disableClose={isUpdating}
      footer={
        <div className="space-y-3">
          {pendingConfirmStatus ? (
            <div
              role="alertdialog"
              aria-label="Confirm relief request status change"
              className="space-y-3 rounded-control border border-orange-300 bg-cream p-3.5 text-sm"
            >
              <p className="font-semibold text-navy">
                {pendingConfirmStatus === 'approved'
                  ? 'Confirm request approval?'
                  : 'Confirm request cancellation?'}
              </p>
              <p className="text-xs leading-relaxed text-slate-700">
                {pendingConfirmStatus === 'approved'
                  ? 'Approval records coordinator review in local demo storage. It does not automatically allocate inventory or guarantee assistance.'
                  : 'Cancelling marks this request as cancelled and excludes it from active demand. The record remains stored for audit visibility.'}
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
                    : pendingConfirmStatus === 'approved'
                      ? 'Confirm Approval'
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
                {allowedTransitions.includes('in_review') ? (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={isUpdating}
                    onClick={() => void handleActionClick('in_review')}
                  >
                    {isUpdating ? 'Updating...' : 'Mark In Review'}
                  </Button>
                ) : null}
                {allowedTransitions.includes('approved') ? (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={isUpdating}
                    onClick={() => void handleActionClick('approved')}
                  >
                    Approve Request
                  </Button>
                ) : null}
                {allowedTransitions.includes('cancelled') ? (
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={isUpdating}
                    onClick={() => void handleActionClick('cancelled')}
                  >
                    Cancel Request
                  </Button>
                ) : null}
                {allowedTransitions.length === 0 ? (
                  <span className="text-xs text-muted">
                    {activeDistribution
                      ? `Blocked by active distribution (${activeDistribution.id}: ${DISTRIBUTION_STATUS_LABEL[activeDistribution.status]}). Cancel pre-dispatch distribution first to modify request status.`
                      : `No manual status transitions available from ${REQUEST_STATUS_LABEL[request.status]}.`}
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
          <Badge variant={REQUEST_STATUS_BADGE[request.status]}>
            Status: {REQUEST_STATUS_LABEL[request.status]}
          </Badge>
          {activeDistribution ? (
            <Badge variant={DISTRIBUTION_STATUS_BADGE[activeDistribution.status]}>
              Distribution: {DISTRIBUTION_STATUS_LABEL[activeDistribution.status]}{' '}
              ({activeDistribution.id})
            </Badge>
          ) : null}
          <Badge variant={URGENCY_BADGE_VARIANT[request.urgency]}>
            Self-Reported Urgency: {URGENCY_LABEL[request.urgency]}
          </Badge>
        </div>

        <dl className="grid gap-3 rounded-control border border-border bg-dashboard/60 p-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted">Requester Name</dt>
            <dd className="font-semibold text-navy">
              {request.requester_name}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Requester Type</dt>
            <dd className="font-medium text-navy">
              {REQUESTER_TYPE_LABEL[request.requester_type]}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">City / District</dt>
            <dd className="font-medium text-navy">{request.city}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Locality / Neighborhood</dt>
            <dd className="font-medium text-navy">{request.locality}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">People Represented</dt>
            <dd className="font-semibold text-navy tabular-nums">
              {request.people_count}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Created</dt>
            <dd className="font-medium text-navy">
              {formatDisplayDateTime(request.created_at)}
            </dd>
          </div>
          {request.updated_at ? (
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted">Last Updated</dt>
              <dd className="font-medium text-navy">
                {formatDisplayDateTime(request.updated_at)}
              </dd>
            </div>
          ) : null}
        </dl>

        <div className="space-y-2">
          <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">
            Requested Resources &amp; Quantities
          </h3>
          <ul className="grid gap-2 sm:grid-cols-2">
            {request.items.map((item) => (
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
            {request.notes ? request.notes : 'No additional notes provided.'}
          </div>
        </div>

        <div className="flex items-start gap-2.5 rounded-control border border-border bg-dashboard px-3.5 py-2.5 text-xs text-slate-700">
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-primary-hover"
            aria-hidden="true"
          />
          <p>
            Urgency shown here is self-reported by the requester. Automated AI
            assessment is not connected in this phase, and dispatch/completion
            transitions are reserved for Phase 5G.
          </p>
        </div>
      </div>
    </ModalDialog>
  )
}

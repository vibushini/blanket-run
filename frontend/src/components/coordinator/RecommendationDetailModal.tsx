import { useId, useState } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react'
import type {
  AiRecommendation,
  RecommendationReviewStatus,
} from '../../types/recommendation'
import type { RequestStatus } from '../../types/relief'
import {
  COVERAGE_STATUS_BADGE,
  COVERAGE_STATUS_LABEL,
  DISTRIBUTION_STATUS_BADGE,
  DISTRIBUTION_STATUS_LABEL,
  ITEM_LABEL_BY_TYPE,
  RECOMMENDATION_SOURCE_LABEL,
  REQUESTER_TYPE_LABEL,
  REQUEST_STATUS_BADGE,
  REQUEST_STATUS_LABEL,
  REVIEW_STATUS_BADGE,
  REVIEW_STATUS_LABEL,
  URGENCY_BADGE_VARIANT,
  URGENCY_LABEL,
} from '../../utils/coordinatorLabels'
import { formatDisplayDateTime } from '../../utils/formatDate'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { ModalDialog } from '../ui/ModalDialog'

export interface RecommendationDetailModalProps {
  recommendation: AiRecommendation | null
  currentRequestStatus?: RequestStatus
  isReviewing: boolean
  reviewError: string | null
  reviewSuccess: string | null
  onClose: () => void
  onReview: (
    id: string,
    decision: Exclude<RecommendationReviewStatus, 'pending'>,
    notes?: string,
  ) => Promise<void>
}

export function RecommendationDetailModal({
  recommendation,
  currentRequestStatus,
  isReviewing,
  reviewError,
  reviewSuccess,
  onClose,
  onReview,
}: RecommendationDetailModalProps) {
  const notesInputId = useId()
  const [pendingDecision, setPendingDecision] = useState<Exclude<
    RecommendationReviewStatus,
    'pending'
  > | null>(null)
  const [reviewNotes, setReviewNotes] = useState('')

  if (!recommendation) {
    return null
  }

  const effectiveRequestStatus =
    currentRequestStatus ?? recommendation.request_status_at_generation
  const isEligibleRequest = ['submitted', 'in_review', 'approved', 'dispatched'].includes(effectiveRequestStatus)
  const isPendingReview = recommendation.review_status === 'pending'
  const canAccept =
    isPendingReview &&
    !recommendation.is_stale &&
    isEligibleRequest &&
    recommendation.total_matched_units > 0

  function handleClose() {
    if (isReviewing) {
      return
    }
    setPendingDecision(null)
    setReviewNotes('')
    onClose()
  }

  async function handleConfirmDecision() {
    if (!recommendation || !pendingDecision || isReviewing) {
      return
    }
    const targetDecision = pendingDecision
    const trimmedNotes = reviewNotes.trim()
    setPendingDecision(null)
    await onReview(
      recommendation.id,
      targetDecision,
      trimmedNotes || undefined,
    )
    setReviewNotes('')
  }

  return (
    <ModalDialog
      open={Boolean(recommendation)}
      onClose={handleClose}
      title="Recommendation Details & Human Review"
      subtitle={`Recommendation: ${recommendation.id} • Request: ${recommendation.request_id}`}
      disableClose={isReviewing}
      maxWidthClass="max-w-3xl"
      footer={
        <div className="space-y-3">
          {pendingDecision ? (
            <div
              role="alertdialog"
              aria-label="Confirm recommendation review decision"
              className="space-y-3 rounded-control border border-orange-300 bg-cream p-4 text-sm"
            >
              <p className="font-semibold text-navy">
                {pendingDecision === 'accepted'
                  ? 'Confirm accepting this proposed matching plan?'
                  : 'Confirm rejecting this recommendation?'}
              </p>
              <p className="text-xs leading-relaxed text-slate-700">
                {pendingDecision === 'accepted'
                  ? 'Accepting this plan authorizes the backend to validate and reserve verified inventory and create an allocation. Dispatch and delivery require separate coordinator actions.'
                  : 'Rejecting records your human decision and keeps this item in review history without modifying the request or donations.'}
              </p>

              <div className="space-y-1.5">
                <label
                  htmlFor={notesInputId}
                  className="block text-xs font-medium text-navy"
                >
                  {pendingDecision === 'rejected'
                    ? 'Rejection Reason / Reviewer Notes (Optional)'
                    : 'Reviewer Notes (Optional)'}
                </label>
                <textarea
                  id={notesInputId}
                  rows={2}
                  maxLength={300}
                  value={reviewNotes}
                  onChange={(event) => setReviewNotes(event.target.value)}
                  placeholder={
                    pendingDecision === 'rejected'
                      ? 'Optional reason for rejecting this proposed match...'
                      : 'Optional notes for coordinator audit log...'
                  }
                  className="w-full rounded-control border border-border bg-surface px-3 py-2 text-xs text-navy placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  variant={
                    pendingDecision === 'rejected' ? 'danger' : 'primary'
                  }
                  size="sm"
                  disabled={isReviewing}
                  onClick={() => void handleConfirmDecision()}
                >
                  {isReviewing
                    ? 'Saving Decision...'
                    : pendingDecision === 'accepted'
                      ? 'Confirm Accept Plan'
                      : 'Confirm Reject Plan'}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isReviewing}
                  onClick={() => setPendingDecision(null)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                {isPendingReview ? (
                  <>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={isReviewing || !canAccept}
                      onClick={() => setPendingDecision('accepted')}
                    >
                      Accept Plan
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={isReviewing}
                      onClick={() => setPendingDecision('rejected')}
                    >
                      Reject Plan
                    </Button>
                  </>
                ) : (
                  <span className="text-xs text-muted">
                    Decision recorded as{' '}
                    <span className="font-semibold text-navy">
                      {REVIEW_STATUS_LABEL[recommendation.review_status]}
                    </span>
                    . Review transitions cannot be reversed.
                  </span>
                )}
              </div>

              <Button
                variant="outline"
                size="sm"
                disabled={isReviewing}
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
        {reviewError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-control border border-red-200 bg-red-50 p-3 text-sm text-red-900"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-danger"
              aria-hidden="true"
            />
            <p>{reviewError}</p>
          </div>
        ) : null}

        {reviewSuccess ? (
          <div
            role="status"
            aria-live="polite"
            className="flex items-start gap-2.5 rounded-control border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
          >
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <p>{reviewSuccess}</p>
          </div>
        ) : null}

        {recommendation.is_stale ? (
          <div
            role="alert"
            className={`flex items-start gap-2.5 rounded-control border p-3.5 text-sm ${
              !isEligibleRequest
                ? 'border-red-300 bg-red-50 text-red-950'
                : 'border-amber-300 bg-amber-50 text-amber-950'
            }`}
          >
            <AlertTriangle
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                !isEligibleRequest ? 'text-danger' : 'text-amber-700'
              }`}
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-semibold">
                {!isEligibleRequest
                  ? `Currently Ineligible (Request is ${REQUEST_STATUS_LABEL[effectiveRequestStatus]}) — Stale Recommendation`
                  : 'Stale Recommendation — Revalidation Required'}
              </p>
              <p className="text-xs leading-relaxed">
                {recommendation.stale_reason ??
                  'Underlying request or verified inventory changed since generation.'}{' '}
                This historical recommendation cannot be accepted or treated as
                allocation-ready without regeneration.
              </p>
            </div>
          </div>
        ) : null}

        {isPendingReview && !recommendation.is_stale && !isEligibleRequest ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-control border border-orange-300 bg-cream p-3.5 text-xs text-slate-800"
          >
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-primary-hover"
              aria-hidden="true"
            />
            <div className="space-y-0.5">
              <p className="font-semibold text-navy">
                Currently Ineligible for Acceptance — Informational Match Only
              </p>
              <p className="leading-relaxed">
                Acceptance is blocked because the underlying relief request is
                currently{' '}
                <span className="font-semibold">
                  {REQUEST_STATUS_LABEL[effectiveRequestStatus]}
                </span>
                . This request is not eligible for allocation. Review its status and
                regenerate recommendations if appropriate.
              </p>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={REVIEW_STATUS_BADGE[recommendation.review_status]}>
            {REVIEW_STATUS_LABEL[recommendation.review_status]}
          </Badge>
          <Badge variant={COVERAGE_STATUS_BADGE[recommendation.coverage_status]}>
            {COVERAGE_STATUS_LABEL[recommendation.coverage_status]} (
            {recommendation.coverage_percentage}%)
          </Badge>
          <Badge variant={REQUEST_STATUS_BADGE[effectiveRequestStatus]}>
            Request: {REQUEST_STATUS_LABEL[effectiveRequestStatus]}
          </Badge>
          {recommendation.linked_distribution_status ? (
            <Badge
              variant={
                DISTRIBUTION_STATUS_BADGE[
                  recommendation.linked_distribution_status
                ]
              }
            >
              Distribution:{' '}
              {
                DISTRIBUTION_STATUS_LABEL[
                  recommendation.linked_distribution_status
                ]
              }{' '}
              ({recommendation.linked_distribution_id})
            </Badge>
          ) : null}
          {recommendation.is_stale ? (
            <Badge variant="warning">Stale</Badge>
          ) : null}
        </div>

        {/* Metadata */}
        <dl className="grid gap-3 rounded-control border border-border bg-dashboard/60 p-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted">Requester</dt>
            <dd className="font-semibold text-navy">
              {recommendation.requester_name} (
              {REQUESTER_TYPE_LABEL[recommendation.requester_type]})
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Location &amp; People</dt>
            <dd className="font-medium text-navy">
              {recommendation.locality}, {recommendation.city} •{' '}
              {recommendation.people_count} people
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Self-Reported Urgency</dt>
            <dd className="mt-0.5">
              <Badge
                variant={
                  URGENCY_BADGE_VARIANT[recommendation.self_reported_urgency]
                }
              >
                {URGENCY_LABEL[recommendation.self_reported_urgency]}
              </Badge>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Suggested Urgency</dt>
            <dd className="mt-0.5">
              <Badge
                variant={
                  URGENCY_BADGE_VARIANT[recommendation.suggested_urgency]
                }
              >
                {URGENCY_LABEL[recommendation.suggested_urgency]}
              </Badge>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Source</dt>
            <dd className="font-medium text-navy">
              {RECOMMENDATION_SOURCE_LABEL[recommendation.source]}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Generated At</dt>
            <dd className="font-medium text-navy">
              {formatDisplayDateTime(recommendation.generated_at)}
            </dd>
          </div>
          {recommendation.reviewed_at ? (
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted">Reviewed At</dt>
              <dd className="font-medium text-navy">
                {formatDisplayDateTime(recommendation.reviewed_at)}
              </dd>
            </div>
          ) : null}
        </dl>

        {/* Explanations */}
        <div className="space-y-3">
          <div className="rounded-control border border-border bg-surface p-3.5">
            <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">
              Urgency Assessment Explanation
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
              {recommendation.urgency_explanation}
            </p>
          </div>

          <div className="rounded-control border border-border bg-surface p-3.5">
            <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">
              {recommendation.is_stale
                ? 'Original Recommendation Explanation'
                : 'Resource Matching Explanation'}
            </h3>
            {recommendation.is_stale ? (
              <p className="mt-1 text-[11px] text-muted">
                Historical text recorded at generation time (when request status
                was{' '}
                <span className="font-semibold text-navy">
                  {
                    REQUEST_STATUS_LABEL[
                      recommendation.request_status_at_generation
                    ]
                  }
                </span>
                ).
              </p>
            ) : null}
            <p className="mt-1.5 text-sm leading-relaxed text-slate-700">
              {recommendation.explanation}
            </p>
            <p className="mt-2 text-xs text-muted">
              Unit Coverage: {recommendation.total_matched_units} of{' '}
              {recommendation.total_requested_units} requested resource units (
              {recommendation.coverage_percentage}%). Coverage measures resource
              units, not a percentage of people guaranteed assistance.
            </p>
          </div>
        </div>

        {/* Item Matches & Proposed Source Donations */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">
            Proposed Resource Matches &amp; Source Donations
          </h3>
          <div className="space-y-2.5">
            {recommendation.item_matches.map((item) => (
              <div
                key={item.item_type}
                className="rounded-control border border-border bg-dashboard/40 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-navy">
                    {ITEM_LABEL_BY_TYPE[item.item_type]}
                  </p>
                  <div className="flex flex-wrap gap-2 font-mono text-xs">
                    <span className="text-slate-700">
                      Requested: {item.requested_quantity}
                    </span>
                    <span className="font-semibold text-emerald-800">
                      Matched: {item.matched_quantity}
                    </span>
                    <span
                      className={
                        item.shortage_quantity > 0
                          ? 'font-semibold text-danger'
                          : 'text-muted'
                      }
                    >
                      Shortage: {item.shortage_quantity}
                    </span>
                  </div>
                </div>

                {item.source_donations.length > 0 ? (
                  <ul className="mt-2.5 space-y-1 border-t border-border pt-2 text-xs text-slate-700">
                    {item.source_donations.map((source) => (
                      <li
                        key={`${source.donation_id}-${source.item_type}`}
                        className="flex flex-wrap items-center justify-between gap-2"
                      >
                        <span className="min-w-0 break-all">
                          <span className="font-medium text-navy">
                            {source.donor_name}
                          </span>{' '}
                          <span className="font-mono text-muted">
                            ({source.donation_id})
                          </span>
                        </span>
                        <span className="font-mono font-semibold text-primary-hover">
                          Proposes × {source.proposed_quantity}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 border-t border-border pt-2 text-xs text-muted">
                    No verified inventory available for this resource category.
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>

        {recommendation.reviewer_notes ? (
          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">
              Reviewer Notes
            </h3>
            <div className="rounded-control border border-border bg-surface p-3 text-sm whitespace-pre-wrap break-words text-slate-700">
              {recommendation.reviewer_notes}
            </div>
          </div>
        ) : null}
      </div>
    </ModalDialog>
  )
}

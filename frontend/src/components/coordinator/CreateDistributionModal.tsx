import { useId, useState } from 'react'
import { AlertCircle, CheckCircle2, Info, PackageCheck } from 'lucide-react'
import type { EligibleRecommendationEntry } from '../../services/distributionService'
import type { InventorySummary } from '../../types/inventory'
import { ITEM_LABEL_BY_TYPE } from '../../utils/coordinatorLabels'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { ModalDialog } from '../ui/ModalDialog'

export interface CreateDistributionModalProps {
  open: boolean
  eligibleEntries: readonly EligibleRecommendationEntry[]
  initialRecommendationId: string | null
  inventorySummary: InventorySummary
  isCreating: boolean
  createError: string | null
  onClose: () => void
  onCreateDistribution: (
    recommendationId: string,
    coordinatorNotes?: string,
  ) => Promise<void>
}

export function CreateDistributionModal({
  open,
  eligibleEntries,
  initialRecommendationId,
  inventorySummary,
  isCreating,
  createError,
  onClose,
  onCreateDistribution,
}: CreateDistributionModalProps) {
  const selectId = useId()
  const notesId = useId()

  const usableEntries = eligibleEntries.filter((entry) => entry.isEligible)
  const [selectedIdOverride, setSelectedIdOverride] = useState<string | null>(
    null,
  )
  const [coordinatorNotes, setCoordinatorNotes] = useState('')
  const [confirming, setConfirming] = useState(false)

  const effectiveSelectedId =
    (selectedIdOverride &&
    usableEntries.some(
      (entry) => entry.recommendation.id === selectedIdOverride,
    )
      ? selectedIdOverride
      : initialRecommendationId &&
          usableEntries.some(
            (entry) => entry.recommendation.id === initialRecommendationId,
          )
        ? initialRecommendationId
        : usableEntries[0]?.recommendation.id) ?? ''

  const selectedEntry =
    usableEntries.find(
      (entry) => entry.recommendation.id === effectiveSelectedId,
    ) ?? null

  function handleClose() {
    if (isCreating) {
      return
    }
    setSelectedIdOverride(null)
    setCoordinatorNotes('')
    setConfirming(false)
    onClose()
  }

  async function handleConfirmCreate() {
    if (!selectedEntry || isCreating) {
      return
    }
    setConfirming(false)
    await onCreateDistribution(
      selectedEntry.recommendation.id,
      coordinatorNotes.trim() || undefined,
    )
    setSelectedIdOverride(null)
    setCoordinatorNotes('')
  }

  return (
    <ModalDialog
      open={open}
      onClose={handleClose}
      title="Create Resource Distribution"
      subtitle="Allocate verified inventory from an accepted, fully matched recommendation"
      disableClose={isCreating}
      maxWidthClass="max-w-3xl"
      footer={
        confirming && selectedEntry ? (
          <div
            role="alertdialog"
            aria-label="Confirm resource allocation"
            className="space-y-3 rounded-control border border-orange-300 bg-cream p-4 text-sm"
          >
            <p className="font-semibold text-navy">
              Confirm allocating {selectedEntry.recommendation.total_matched_units}{' '}
              verified resource units to{' '}
              {selectedEntry.recommendation.requester_name}?
            </p>
            <p className="text-xs leading-relaxed text-slate-700">
              This records a local demonstration distribution with status{' '}
              <span className="font-semibold">Allocated</span> and deducts the
              item-level quantities from remaining verified availability while
              preserving original donation quantities.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                size="sm"
                disabled={isCreating}
                onClick={() => void handleConfirmCreate()}
              >
                {isCreating ? 'Allocating...' : 'Confirm Resource Allocation'}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={isCreating}
                onClick={() => setConfirming(false)}
              >
                Back
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted">
              Local demo ledger • Partial matches are deferred in this MVP.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={isCreating}
                onClick={handleClose}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={isCreating || !selectedEntry}
                onClick={() => setConfirming(true)}
              >
                Review &amp; Allocate
              </Button>
            </div>
          </div>
        )
      }
    >
      <div className="space-y-5">
        {createError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-control border border-red-200 bg-red-50 p-3 text-sm text-red-900"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-danger"
              aria-hidden="true"
            />
            <p>{createError}</p>
          </div>
        ) : null}

        {usableEntries.length === 0 ? (
          <div className="rounded-control border border-orange-200 bg-cream p-4 text-sm text-slate-800">
            <p className="font-semibold text-navy">
              No eligible accepted recommendations available
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-700">
              Only non-stale, human-accepted, fully matched recommendations for
              approved relief requests without an active distribution can be
              allocated here.
            </p>
          </div>
        ) : (
          <>
            <div className="space-y-1.5">
              <label
                htmlFor={selectId}
                className="block text-sm font-medium text-navy"
              >
                Select Eligible Accepted Recommendation
              </label>
              <select
                id={selectId}
                value={effectiveSelectedId}
                onChange={(event) => {
                  setSelectedIdOverride(event.target.value)
                  setConfirming(false)
                }}
                className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-navy focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                {usableEntries.map((entry) => (
                  <option
                    key={entry.recommendation.id}
                    value={entry.recommendation.id}
                  >
                    {entry.recommendation.requester_name} —{' '}
                    {entry.recommendation.total_matched_units} units (
                    {entry.recommendation.id})
                  </option>
                ))}
              </select>
            </div>

            {selectedEntry ? (
              <>
                <dl className="grid gap-3 rounded-control border border-border bg-dashboard/60 p-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-muted">Requester</dt>
                    <dd className="font-semibold text-navy">
                      {selectedEntry.recommendation.requester_name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">
                      Location &amp; People
                    </dt>
                    <dd className="font-medium text-navy">
                      {selectedEntry.recommendation.locality},{' '}
                      {selectedEntry.recommendation.city} •{' '}
                      {selectedEntry.recommendation.people_count} people
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Request Reference</dt>
                    <dd className="font-mono text-xs text-navy">
                      {selectedEntry.recommendation.request_id}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">
                      Total Proposed Allocation
                    </dt>
                    <dd className="font-mono font-bold text-primary-hover">
                      {selectedEntry.recommendation.total_matched_units} units
                    </dd>
                  </div>
                </dl>

                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">
                      Item-Level Resource Allocation &amp; Verified Availability
                    </h3>
                    <Badge variant="success">
                      <CheckCircle2
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                      <span>100% Fully Matched</span>
                    </Badge>
                  </div>

                  <div className="space-y-2.5">
                    {selectedEntry.recommendation.item_matches.map((item) => {
                      const catAvailability =
                        inventorySummary.categories.find(
                          (c) => c.itemType === item.item_type,
                        )?.verifiedAvailableUnits ?? 0

                      return (
                        <div
                          key={item.item_type}
                          className="rounded-control border border-border bg-surface p-3.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-navy">
                              {ITEM_LABEL_BY_TYPE[item.item_type]}
                            </p>
                            <div className="flex flex-wrap gap-3 font-mono text-xs">
                              <span className="font-semibold text-primary-hover">
                                Allocate: {item.matched_quantity}
                              </span>
                              <span className="text-muted">
                                Category Verified Available: {catAvailability}
                              </span>
                            </div>
                          </div>

                          <ul className="mt-2 space-y-1 border-t border-border pt-2 text-xs text-slate-700">
                            {item.source_donations.map((source) => {
                              const donationRemaining =
                                inventorySummary.donationConsumption[
                                  source.donation_id
                                ]?.remainingAvailableUnits
                              return (
                                <li
                                  key={`${source.donation_id}-${source.item_type}`}
                                  className="flex flex-wrap items-center justify-between gap-2"
                                >
                                  <span className="min-w-0 break-all">
                                    <PackageCheck
                                      className="mr-1 inline h-3.5 w-3.5 text-emerald-700"
                                      aria-hidden="true"
                                    />
                                    <span className="font-medium text-navy">
                                      {source.donor_name}
                                    </span>{' '}
                                    <span className="font-mono text-muted">
                                      ({source.donation_id})
                                    </span>
                                    {donationRemaining !== undefined ? (
                                      <span className="text-muted">
                                        {' '}
                                        • {donationRemaining} total units left
                                        in donation
                                      </span>
                                    ) : null}
                                  </span>
                                  <span className="font-mono font-semibold text-navy">
                                    × {source.proposed_quantity}
                                  </span>
                                </li>
                              )
                            })}
                          </ul>
                        </div>
                      )
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor={notesId}
                    className="block text-sm font-medium text-navy"
                  >
                    Coordinator Notes (Optional)
                  </label>
                  <textarea
                    id={notesId}
                    rows={2}
                    maxLength={300}
                    value={coordinatorNotes}
                    onChange={(event) =>
                      setCoordinatorNotes(event.target.value)
                    }
                    placeholder="Optional synthetic staging or coordination note..."
                    className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-navy placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>

                <div className="flex items-start gap-2.5 rounded-control border border-border bg-dashboard px-3.5 py-2.5 text-xs text-slate-700">
                  <Info
                    className="mt-0.5 h-4 w-4 shrink-0 text-primary-hover"
                    aria-hidden="true"
                  />
                  <p>
                    After allocation, the underlying relief request remains{' '}
                    <span className="font-semibold">Approved</span> until
                    dispatch and cannot be cancelled directly while this
                    distribution is active.
                  </p>
                </div>
              </>
            ) : null}
          </>
        )}
      </div>
    </ModalDialog>
  )
}

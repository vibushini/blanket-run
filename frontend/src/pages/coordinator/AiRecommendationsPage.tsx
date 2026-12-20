import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Info,
  PackageCheck,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { RecommendationDetailModal } from '../../components/coordinator/RecommendationDetailModal'
import { ResourceShortageSummary } from '../../components/coordinator/ResourceShortageSummary'
import { MetricCard } from '../../components/dashboard/MetricCard'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { distributionService } from '../../services/distributionService'
import { donationService } from '../../services/donationService'
import { inventoryService } from '../../services/inventoryService'
import type { InventorySummary } from '../../types/inventory'
import { recommendationService } from '../../services/recommendationService'
import { reliefService } from '../../services/reliefService'
import type { Distribution } from '../../types/distribution'
import type { Donation } from '../../types/donation'
import type {
  AiRecommendation,
  CoverageClassification,
  RecommendationReviewStatus,
  RecommendationSummaryMetrics,
} from '../../types/recommendation'
import type { ReliefRequest, UrgencyLevel } from '../../types/relief'
import { URGENCY_LEVEL_OPTIONS } from '../../types/relief'
import {
  COVERAGE_STATUS_BADGE,
  COVERAGE_STATUS_LABEL,
  DISTRIBUTION_STATUS_BADGE,
  DISTRIBUTION_STATUS_LABEL,
  ITEM_LABEL_BY_TYPE,
  REQUEST_STATUS_BADGE,
  REQUEST_STATUS_LABEL,
  REVIEW_STATUS_BADGE,
  REVIEW_STATUS_LABEL,
  URGENCY_BADGE_VARIANT,
  URGENCY_LABEL,
} from '../../utils/coordinatorLabels'
import { formatDisplayDateTime } from '../../utils/formatDate'
import {
  buildResourceShortageSummary,
  isEligibleRequestForRecommendation,
} from '../../utils/recommendationEngine'
import {
  DEFAULT_RECOMMENDATION_FILTERS,
  filterAndSortRecommendations,
} from '../../utils/recommendationFilters'
import type {
  RecommendationFilterState,
  RecommendationSortOption,
} from '../../utils/recommendationFilters'

interface LoadedWorkspaceData {
  recommendations: AiRecommendation[]
  lastGeneratedAt: string | null
  requests: ReliefRequest[]
  donations: Donation[]
  distributions: Distribution[]
  inventorySummary: InventorySummary
}

export function AiRecommendationsPage() {
  const filterIdPrefix = useId()

  const [workspaceData, setWorkspaceData] =
    useState<LoadedWorkspaceData | null>(null)
  const [isInitialLoading, setIsInitialLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)

  const [filters, setFilters] = useState<RecommendationFilterState>(
    DEFAULT_RECOMMENDATION_FILTERS,
  )

  const [selectedRecId, setSelectedRecId] = useState<string | null>(null)
  const [isReviewing, setIsReviewing] = useState(false)
  const [reviewError, setReviewError] = useState<string | null>(null)
  const [reviewSuccess, setReviewSuccess] = useState<string | null>(null)

  const mountedRef = useRef(true)
  const inFlightRef = useRef(false)
  const sequenceRef = useRef(0)

  useEffect(() => {
    mountedRef.current = true
    const currentSeq = ++sequenceRef.current
    inFlightRef.current = true

    Promise.all([
      recommendationService.getRecommendations(),
      reliefService.getReliefRequests(),
      donationService.getDonations(),
      distributionService.getDistributions(),
      inventoryService.getInventorySummary(),
    ])
      .then(([batchResult, requests, donations, distributions, invSummary]) => {
        if (!mountedRef.current || currentSeq !== sequenceRef.current) {
          return
        }
        setWorkspaceData({
          recommendations: batchResult.recommendations,
          lastGeneratedAt: batchResult.last_generated_at,
          requests,
          donations,
          distributions,
          inventorySummary: invSummary,
        })
        setLoadError(null)
      })
      .catch((error: unknown) => {
        if (!mountedRef.current || currentSeq !== sequenceRef.current) {
          return
        }
        setLoadError(
          error instanceof Error
            ? error.message
            : 'Unable to load recommendation workspace data.',
        )
      })
      .finally(() => {
        inFlightRef.current = false
        if (mountedRef.current && currentSeq === sequenceRef.current) {
          setIsInitialLoading(false)
        }
      })

    return () => {
      mountedRef.current = false
    }
  }, [])

  async function handleRefresh() {
    if (inFlightRef.current || isGenerating || isReviewing) {
      return
    }

    inFlightRef.current = true
    const currentSeq = ++sequenceRef.current
    setIsRefreshing(true)
    setActionError(null)

    try {
      const [batchResult, requests, donations, distributions, invSummary] =
        await Promise.all([
          recommendationService.getRecommendations(),
          reliefService.getReliefRequests(),
          donationService.getDonations(),
          distributionService.getDistributions(),
          inventoryService.getInventorySummary(),
        ])

      if (!mountedRef.current || currentSeq !== sequenceRef.current) {
        return
      }

      setWorkspaceData({
        recommendations: batchResult.recommendations,
        lastGeneratedAt: batchResult.last_generated_at,
        requests,
        donations,
        distributions,
        inventorySummary: invSummary,
      })
      setLoadError(null)
    } catch (error) {
      if (!mountedRef.current || currentSeq !== sequenceRef.current) {
        return
      }
      setLoadError(
        error instanceof Error
          ? error.message
          : 'Unable to refresh recommendation workspace data.',
      )
    } finally {
      inFlightRef.current = false
      if (mountedRef.current && currentSeq === sequenceRef.current) {
        setIsInitialLoading(false)
        setIsRefreshing(false)
      }
    }
  }

  async function handleGenerateRecommendations(regenerate = false) {
    if (isGenerating || inFlightRef.current || isReviewing) {
      return
    }

    inFlightRef.current = true
    const currentSeq = ++sequenceRef.current
    setIsGenerating(true)
    setActionError(null)
    setActionSuccess(null)

    try {
      const [batchResult, requests, donations, distributions, invSummary] =
        await Promise.all([
          recommendationService.generateRecommendations(regenerate),
          reliefService.getReliefRequests(),
          donationService.getDonations(),
          distributionService.getDistributions(),
          inventoryService.getInventorySummary(),
        ])

      if (!mountedRef.current || currentSeq !== sequenceRef.current) {
        return
      }

      setWorkspaceData({
        recommendations: batchResult.recommendations,
        lastGeneratedAt: batchResult.last_generated_at,
        requests,
        donations,
        distributions,
        inventorySummary: invSummary,
      })
      setLoadError(null)

      if (batchResult.created_count === 0 && batchResult.superseded_count === 0) {
        setActionSuccess(
          'Existing recommendations were reused. Use Regenerate Recommendations to recompute matches.',
        )
      } else {
        const parts = [
          `Generated ${batchResult.created_count} new ${batchResult.created_count === 1 ? 'recommendation' : 'recommendations'}`,
        ]
        if (batchResult.superseded_count > 0) {
          parts.push(
            `marked ${batchResult.superseded_count} outdated pending ${batchResult.superseded_count === 1 ? 'record' : 'records'} stale`,
          )
        }
        setActionSuccess(`${parts.join(' and ')}.`)
      }
    } catch (error) {
      if (!mountedRef.current || currentSeq !== sequenceRef.current) {
        return
      }
      setActionError(
        error instanceof Error
          ? error.message
          : 'Unable to generate demonstration recommendations.',
      )
    } finally {
      inFlightRef.current = false
      if (mountedRef.current && currentSeq === sequenceRef.current) {
        setIsGenerating(false)
      }
    }
  }

  async function handleReviewDecision(
    id: string,
    decision: Exclude<RecommendationReviewStatus, 'pending'>,
    notes?: string,
  ) {
    if (isReviewing || isGenerating) {
      return
    }

    setIsReviewing(true)
    setReviewError(null)
    setReviewSuccess(null)
    setActionError(null)

    try {
      const updated = await recommendationService.reviewRecommendation(
        id,
        decision,
        notes,
      )
      if (!mountedRef.current) {
        return
      }

      setWorkspaceData((prev) =>
        prev
          ? {
              ...prev,
              recommendations: prev.recommendations.map((rec) =>
                rec.id === updated.id ? updated : rec,
              ),
            }
          : prev,
      )

      setReviewSuccess(
        `Recommendation ${updated.id} marked as ${REVIEW_STATUS_LABEL[updated.review_status]}. Review recorded by the backend. Refresh data to see current inventory and allocation status.`,
      )
    } catch (error) {
      if (!mountedRef.current) {
        return
      }
      setReviewError(
        error instanceof Error
          ? error.message
          : 'Unable to record coordinator review decision.',
      )
    } finally {
      if (mountedRef.current) {
        setIsReviewing(false)
      }
    }
  }

  const eligibleRequestCount = useMemo(() => {
    if (!workspaceData) {
      return 0
    }
    return workspaceData.requests.filter((req) =>
      isEligibleRequestForRecommendation(req, workspaceData.distributions),
    ).length
  }, [workspaceData])

  const inventorySummary = useMemo(() => {
    if (workspaceData) {
      return workspaceData.inventorySummary
    }
    return {
      categories: [],
      totals: {
        totalStoredDonations: 0,
        pledgedDonationCount: 0,
        receivedDonationCount: 0,
        verifiedDonationCount: 0,
        allocatedDonationCount: 0,
        cancelledDonationCount: 0,
        totalPledgedUnits: 0,
        totalReceivedUnverifiedUnits: 0,
        totalVerifiedAvailableUnits: 0,
        totalAllocatedUnits: 0,
        totalDispatchedUnits: 0,
        totalDeliveredUnits: 0,
      },
      donationConsumption: {},
    } satisfies InventorySummary
  }, [workspaceData])

  const shortageSummary = useMemo(() => {
    if (!workspaceData) {
      return []
    }
    return buildResourceShortageSummary(
      workspaceData.recommendations,
      workspaceData.donations,
      workspaceData.distributions,
    ).map((item) => {
      const category = workspaceData.inventorySummary.categories.find(
        (cat) => cat.itemType === item.item_type,
      )

      return {
        ...item,
        verified_available_units: category?.verifiedAvailableUnits ?? 0,
        pledged_unverified_units: category?.pledgedUnits ?? 0,
        received_unverified_units: category?.receivedUnverifiedUnits ?? 0,
      }
    })
  }, [workspaceData])

  const summaryMetrics = useMemo<RecommendationSummaryMetrics>(() => {
    const recs = workspaceData?.recommendations ?? []
    const nonStaleRecs = recs.filter((rec) => !rec.is_stale)

    return {
      requests_assessed: nonStaleRecs.length,
      pending_recommendations: nonStaleRecs.filter(
        (rec) => rec.review_status === 'pending',
      ).length,
      accepted_recommendations: recs.filter(
        (rec) => rec.review_status === 'accepted',
      ).length,
      rejected_recommendations: recs.filter(
        (rec) => rec.review_status === 'rejected',
      ).length,
      requests_with_shortages: nonStaleRecs.filter(
        (rec) => rec.total_shortage_units > 0,
      ).length,
      verified_available_units:
        inventorySummary.totals.totalVerifiedAvailableUnits,
    }
  }, [workspaceData, inventorySummary])

  const stalePendingCount = useMemo(() => {
    if (!workspaceData) {
      return 0
    }
    return workspaceData.recommendations.filter(
      (rec) => rec.review_status === 'pending' && rec.is_stale,
    ).length
  }, [workspaceData])

  const filteredRecommendations = useMemo(() => {
    if (!workspaceData) {
      return []
    }
    return filterAndSortRecommendations(workspaceData.recommendations, filters)
  }, [workspaceData, filters])

  const selectedRecommendation = useMemo(() => {
    if (!workspaceData || !selectedRecId) {
      return null
    }
    return (
      workspaceData.recommendations.find((rec) => rec.id === selectedRecId) ??
      null
    )
  }, [workspaceData, selectedRecId])

  const currentRequestStatusMap = useMemo(() => {
    const map = new Map<string, ReliefRequest['status']>()
    for (const req of workspaceData?.requests ?? []) {
      map.set(req.id, req.status)
    }
    return map
  }, [workspaceData])

  const hasActiveFilters =
    filters.search.trim().length > 0 ||
    filters.reviewStatus !== 'all' ||
    filters.urgency !== 'all' ||
    filters.coverage !== 'all' ||
    filters.sortBy !== 'priority'

  function handleOpenDetails(recId: string) {
    setReviewError(null)
    setReviewSuccess(null)
    setSelectedRecId(recId)
  }

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <section
        aria-labelledby="ai-recommendations-heading"
        className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start"
      >
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="warning"
              className="border-orange-300 bg-orange-100 text-orange-900"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Demo Recommendation Engine</span>
            </Badge>
            <Badge variant="neutral">Deterministic Matching • Optional Strands AI</Badge>
            {workspaceData?.lastGeneratedAt ? (
              <span className="text-xs text-muted">
                Last generated:{' '}
                <time dateTime={workspaceData.lastGeneratedAt}>
                  {formatDisplayDateTime(workspaceData.lastGeneratedAt)}
                </time>
              </span>
            ) : null}
          </div>

          <h1
            id="ai-recommendations-heading"
            className="text-2xl font-bold tracking-tight text-navy sm:text-3xl"
          >
            AI-Assisted Matching &amp; Human Review
          </h1>
          <p className="max-w-3xl text-sm leading-relaxed text-muted">
            Deterministic backend services match eligible relief requests
            against verified inventory and control all quantities. AWS Strands
            Agents SDK optionally provides advisory recommendations through
            local Ollama; human coordinators retain full review authority.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5 lg:shrink-0">
          <Button
            variant="primary"
            onClick={() => void handleGenerateRecommendations()}
            disabled={isInitialLoading || isGenerating || isRefreshing}
            aria-busy={isGenerating}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>
              {isGenerating ? 'Generating...' : 'Generate Recommendations'}
            </span>
          </Button>
          <Button
            variant="outline"
            onClick={() => void handleGenerateRecommendations(true)}
            disabled={isInitialLoading || isGenerating || isRefreshing || isReviewing}
          >
            Regenerate Recommendations
          </Button>
          <Button
            variant="outline"
            onClick={() => void handleRefresh()}
            disabled={isInitialLoading || isRefreshing || isGenerating}
            aria-busy={isRefreshing}
          >
            <RefreshCw
              className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{isRefreshing ? 'Refreshing...' : 'Refresh Data'}</span>
          </Button>
        </div>
      </section>

      {/* Initial Loading */}
      {isInitialLoading && !workspaceData ? (
        <Card
          tone="surface"
          padding="lg"
          role="status"
          aria-live="polite"
          className="text-center"
        >
          <p className="text-sm font-semibold text-navy">
            Loading recommendation workspace...
          </p>
        </Card>
      ) : null}

      {/* Initial Load Failure */}
      {!isInitialLoading && !workspaceData && loadError ? (
        <Card
          tone="surface"
          padding="lg"
          role="alert"
          className="border-red-200 bg-red-50/70"
        >
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-danger"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-navy">
                  Unable to load recommendations
                </h2>
                <p className="text-sm text-slate-700">{loadError}</p>
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleGenerateRecommendations(true)}
            disabled={isInitialLoading || isGenerating || isRefreshing || isReviewing}
          >
            Regenerate Recommendations
          </Button>
          <Button
            variant="outline"
            onClick={() => void handleRefresh()}
            >
              Retry
            </Button>
          </div>
        </Card>
      ) : null}

      {/* Refresh Failure with Retained Data */}
      {workspaceData && loadError ? (
        <Card
          tone="surface"
          role="alert"
          className="border-amber-300 bg-amber-50/80"
        >
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"
                aria-hidden="true"
              />
              <p className="text-sm text-slate-800">
                Refresh failed — displaying previously loaded data. {loadError}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleGenerateRecommendations(true)}
            disabled={isInitialLoading || isGenerating || isRefreshing || isReviewing}
          >
            Regenerate Recommendations
          </Button>
          <Button
            variant="outline"
            onClick={() => void handleRefresh()}
              disabled={isRefreshing}
            >
              Retry Refresh
            </Button>
          </div>
        </Card>
      ) : null}

      {/* Action Feedback */}
      {actionError ? (
        <Card
          tone="surface"
          role="alert"
          className="border-red-200 bg-red-50/70"
        >
          <div className="flex items-start gap-3 text-sm text-red-900">
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-danger"
              aria-hidden="true"
            />
            <p>{actionError}</p>
          </div>
        </Card>
      ) : null}

      {actionSuccess ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-2.5 rounded-control border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
            aria-hidden="true"
          />
          <p>{actionSuccess}</p>
        </div>
      ) : null}

      {stalePendingCount > 0 ? (
        <Card
          tone="surface"
          role="status"
          className="border-amber-300 bg-amber-50/80"
        >
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"
                aria-hidden="true"
              />
              <div className="space-y-0.5 text-sm">
                <p className="font-semibold text-navy">
                  {stalePendingCount} pending{' '}
                  {stalePendingCount === 1
                    ? 'recommendation is'
                    : 'recommendations are'}{' '}
                  stale
                </p>
                <p className="text-slate-700">
                  Source relief requests or verified donations changed since
                  generation. Click Generate Recommendations to recompute
                  matches.
                </p>
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              disabled={isGenerating}
              onClick={() => void handleGenerateRecommendations(true)}
            >
              Regenerate Now
            </Button>
          </div>
        </Card>
      ) : null}

      {workspaceData ? (
        <>
          {/* Summary Metrics */}
          <section aria-label="Recommendation summary metrics">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <MetricCard
                label="Active Recommendations"
                value={summaryMetrics.requests_assessed}
                helperText="Non-stale assessed plans across eligible requests."
                icon={Sparkles}
                accent="navy"
              />
              <MetricCard
                label="Pending Review"
                value={summaryMetrics.pending_recommendations}
                helperText="Active recommendations awaiting coordinator decision."
                icon={Clock}
                accent="orange"
              />
              <MetricCard
                label="Accepted Plans"
                value={summaryMetrics.accepted_recommendations}
                helperText="Coordinator-agreed plans (not yet allocated or dispatched)."
                icon={ClipboardCheck}
                accent="emerald"
              />
              <MetricCard
                label="Rejected Plans"
                value={summaryMetrics.rejected_recommendations}
                helperText="Preserved human rejection decisions."
                icon={XCircle}
                accent="navy"
              />
              <MetricCard
                label="Requests With Shortages"
                value={summaryMetrics.requests_with_shortages}
                helperText="Active assessments with unmet resource units."
                icon={AlertTriangle}
                accent="danger"
              />
              <MetricCard
                label="Verified Available Units"
                value={summaryMetrics.verified_available_units}
                helperText="Verified donation units eligible for matching (excludes pledged/received)."
                icon={PackageCheck}
                accent="emerald"
              />
            </div>
          </section>

          {/* Resource Shortage Summary */}
          <ResourceShortageSummary items={shortageSummary} />

          {/* Source Data Context Notices */}
          {eligibleRequestCount === 0 ? (
            <Card tone="surface" className="border-orange-200 bg-cream" role="status">
              <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3">
                  <Info
                    className="mt-0.5 h-5 w-5 shrink-0 text-primary-hover"
                    aria-hidden="true"
                  />
                  <div className="space-y-0.5 text-sm">
                    <p className="font-semibold text-navy">
                      No eligible relief requests available for assessment
                    </p>
                    <p className="text-slate-700">
                      Cancelled, completed, and dispatched requests are excluded
                      from new recommendations.
                    </p>
                  </div>
                </div>
                <Link
                  to="/request-relief"
                  className="inline-flex items-center rounded-control bg-primary px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-primary-hover"
                >
                  Create Demo Request
                </Link>
              </div>
            </Card>
          ) : inventorySummary.totals.totalVerifiedAvailableUnits === 0 ? (
            <Card tone="surface" className="border-amber-200 bg-amber-50/70" role="status">
              <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3">
                  <Info
                    className="mt-0.5 h-5 w-5 shrink-0 text-amber-800"
                    aria-hidden="true"
                  />
                  <div className="space-y-0.5 text-sm">
                    <p className="font-semibold text-navy">
                      No verified inventory available for matching
                    </p>
                    <p className="text-slate-700">
                      Only donations with status{' '}
                      <span className="font-semibold">Verified</span> can be
                      matched. Pledged and unverified received donations are
                      excluded.
                    </p>
                  </div>
                </div>
                <Link
                  to="/coordinator/donations"
                  className="inline-flex items-center rounded-control border border-border bg-surface px-3.5 py-2 text-xs font-semibold text-navy transition-colors hover:bg-dashboard"
                >
                  Review Donations &amp; Inventory
                </Link>
              </div>
            </Card>
          ) : null}

          {/* Search & Filter Controls */}
          <Card tone="surface" className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
              <div className="space-y-1.5 sm:col-span-2 lg:col-span-4">
                <label
                  htmlFor={`${filterIdPrefix}-search`}
                  className="block text-xs font-semibold tracking-wide text-muted uppercase"
                >
                  Search
                </label>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
                    aria-hidden="true"
                  />
                  <input
                    id={`${filterIdPrefix}-search`}
                    type="search"
                    value={filters.search}
                    onChange={(event) =>
                      setFilters((prev) => ({
                        ...prev,
                        search: event.target.value,
                      }))
                    }
                    placeholder="Request ref, rec ref, or requester name..."
                    className="w-full rounded-control border border-border bg-surface py-2 pr-3 pl-9 text-sm text-navy placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              </div>

              <div className="space-y-1.5 lg:col-span-2">
                <label
                  htmlFor={`${filterIdPrefix}-review`}
                  className="block text-xs font-semibold tracking-wide text-muted uppercase"
                >
                  Review Status
                </label>
                <select
                  id={`${filterIdPrefix}-review`}
                  value={filters.reviewStatus}
                  onChange={(event) =>
                    setFilters((prev) => ({
                      ...prev,
                      reviewStatus: event.target.value as
                        | RecommendationReviewStatus
                        | 'all',
                    }))
                  }
                  className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-navy focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="all">All reviews</option>
                  <option value="pending">Pending Review</option>
                  <option value="accepted">Accepted</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>

              <div className="space-y-1.5 lg:col-span-2">
                <label
                  htmlFor={`${filterIdPrefix}-urgency`}
                  className="block text-xs font-semibold tracking-wide text-muted uppercase"
                >
                  Urgency
                </label>
                <select
                  id={`${filterIdPrefix}-urgency`}
                  value={filters.urgency}
                  onChange={(event) =>
                    setFilters((prev) => ({
                      ...prev,
                      urgency: event.target.value as UrgencyLevel | 'all',
                    }))
                  }
                  className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-navy focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="all">All urgencies</option>
                  {URGENCY_LEVEL_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5 lg:col-span-2">
                <label
                  htmlFor={`${filterIdPrefix}-coverage`}
                  className="block text-xs font-semibold tracking-wide text-muted uppercase"
                >
                  Coverage
                </label>
                <select
                  id={`${filterIdPrefix}-coverage`}
                  value={filters.coverage}
                  onChange={(event) =>
                    setFilters((prev) => ({
                      ...prev,
                      coverage: event.target.value as
                        | CoverageClassification
                        | 'all',
                    }))
                  }
                  className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-navy focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="all">All coverage</option>
                  <option value="fully_matched">Fully Matched</option>
                  <option value="partially_matched">Partially Matched</option>
                  <option value="no_verified_match">No Verified Match</option>
                </select>
              </div>

              <div className="space-y-1.5 lg:col-span-2">
                <label
                  htmlFor={`${filterIdPrefix}-sort`}
                  className="block text-xs font-semibold tracking-wide text-muted uppercase"
                >
                  Sort By
                </label>
                <select
                  id={`${filterIdPrefix}-sort`}
                  value={filters.sortBy}
                  onChange={(event) =>
                    setFilters((prev) => ({
                      ...prev,
                      sortBy: event.target.value as RecommendationSortOption,
                    }))
                  }
                  className="w-full rounded-control border border-border bg-surface px-3 py-2 text-sm text-navy focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="priority">Priority &amp; Status</option>
                  <option value="newest">Newest Generated</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <p className="text-xs font-medium text-muted">
                Showing{' '}
                <span className="font-semibold text-navy tabular-nums">
                  {filteredRecommendations.length}
                </span>{' '}
                of{' '}
                <span className="font-semibold text-navy tabular-nums">
                  {workspaceData.recommendations.length}
                </span>{' '}
                recommendations
              </p>

              <Button
                variant="outline"
                size="sm"
                disabled={!hasActiveFilters}
                onClick={() => setFilters(DEFAULT_RECOMMENDATION_FILTERS)}
              >
                Clear Filters
              </Button>
            </div>
          </Card>

          {/* Recommendations List / Empty States */}
          {workspaceData.recommendations.length === 0 ? (
            <Card tone="surface" padding="lg" role="status">
              <div className="flex flex-col items-center gap-3 text-center">
                <Sparkles
                  className="h-6 w-6 text-primary-hover"
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold text-navy">
                  No recommendations generated yet
                </h2>
                <p className="max-w-lg text-sm text-muted">
                  Click <span className="font-semibold">Generate Recommendations</span>{' '}
                  to run the deterministic demo matching engine across stored
                  relief requests and verified donations.
                </p>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={isGenerating}
                  onClick={() => void handleGenerateRecommendations()}
                >
                  Generate Recommendations
                </Button>
              </div>
            </Card>
          ) : filteredRecommendations.length === 0 ? (
            <Card tone="surface" padding="lg" role="status">
              <div className="flex flex-col items-center gap-3 text-center">
                <h2 className="text-base font-semibold text-navy">
                  No recommendations match your current search or filters
                </h2>
                <p className="text-sm text-muted">
                  Try clearing filters or changing your search term.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setFilters(DEFAULT_RECOMMENDATION_FILTERS)}
                >
                  Clear Filters
                </Button>
              </div>
            </Card>
          ) : (
            <div className="space-y-4">
              {filteredRecommendations.map((rec) => {
                const liveReqStatus =
                  currentRequestStatusMap.get(rec.request_id) ??
                  rec.request_status_at_generation
                return (
                  <Card
                    key={rec.id}
                    tone="surface"
                    className={`space-y-4 ${
                      rec.is_stale ? 'border-amber-300 bg-amber-50/30' : ''
                    }`}
                  >
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-bold break-words text-navy">
                            {rec.requester_name}
                          </h2>
                          <Badge variant={REVIEW_STATUS_BADGE[rec.review_status]}>
                            {REVIEW_STATUS_LABEL[rec.review_status]}
                          </Badge>
                          <Badge variant={COVERAGE_STATUS_BADGE[rec.coverage_status]}>
                            {COVERAGE_STATUS_LABEL[rec.coverage_status]} (
                            {rec.coverage_percentage}%)
                          </Badge>
                          {rec.linked_distribution_status ? (
                            <Badge
                              variant={
                                DISTRIBUTION_STATUS_BADGE[
                                  rec.linked_distribution_status
                                ]
                              }
                            >
                              Dist:{' '}
                              {
                                DISTRIBUTION_STATUS_LABEL[
                                  rec.linked_distribution_status
                                ]
                              }
                            </Badge>
                          ) : null}
                          {rec.is_stale ? (
                            <Badge variant="warning">Stale</Badge>
                          ) : null}
                        </div>

                        <p className="break-all font-mono text-xs text-muted">
                          Rec: {rec.id} • Request: {rec.request_id} •{' '}
                          {rec.locality}, {rec.city} ({rec.people_count} people)
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <Badge variant={REQUEST_STATUS_BADGE[liveReqStatus]}>
                          Req: {REQUEST_STATUS_LABEL[liveReqStatus]}
                        </Badge>
                        <Badge
                          variant={URGENCY_BADGE_VARIANT[rec.suggested_urgency]}
                        >
                          Urgency: {URGENCY_LABEL[rec.suggested_urgency]}
                        </Badge>
                      </div>
                    </div>

                    {rec.is_stale ? (
                      <div
                        role="status"
                        className={`flex items-start gap-2.5 rounded-control border p-3 text-xs ${
                          !['submitted', 'in_review', 'approved', 'dispatched'].includes(liveReqStatus)
                            ? 'border-red-200 bg-red-50 text-red-950'
                            : 'border-amber-300 bg-amber-50 text-amber-950'
                        }`}
                      >
                        <AlertTriangle
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            !['submitted', 'in_review', 'approved', 'dispatched'].includes(liveReqStatus)
                              ? 'text-danger'
                              : 'text-amber-700'
                          }`}
                          aria-hidden="true"
                        />
                        <div className="space-y-0.5">
                          <p className="font-semibold">
                            {!['submitted', 'in_review', 'approved', 'dispatched'].includes(liveReqStatus)
                              ? `Currently Ineligible (Request is ${REQUEST_STATUS_LABEL[liveReqStatus]}) — Stale Recommendation`
                              : 'Stale Recommendation — Revalidation Required'}
                          </p>
                          <p className="leading-relaxed">
                            {rec.stale_reason ??
                              'Underlying request or verified inventory changed since generation.'}{' '}
                            Cannot be accepted without regeneration.
                          </p>
                        </div>
                      </div>
                    ) : !['submitted', 'in_review', 'approved', 'dispatched'].includes(liveReqStatus) ? (
                      <div className="flex items-start gap-2.5 rounded-control border border-orange-200 bg-cream p-3 text-xs text-slate-800">
                        <Info
                          className="mt-0.5 h-4 w-4 shrink-0 text-primary-hover"
                          aria-hidden="true"
                        />
                        <p>
                          <span className="font-semibold text-navy">
                            Currently Ineligible for Acceptance:
                          </span>{' '}
                          Request status is{' '}
                          <span className="font-semibold">
                            {REQUEST_STATUS_LABEL[liveReqStatus]}
                          </span>
                          . Review the request status and regenerate recommendations
                          before accepting.
                        </p>
                      </div>
                    ) : null}

                    <div className="space-y-1">
                      {rec.is_stale ? (
                        <p className="text-[11px] font-semibold tracking-wider text-muted uppercase">
                          Original Recommendation Explanation
                        </p>
                      ) : null}
                      <p className="text-sm leading-relaxed text-slate-700">
                        {rec.explanation}
                      </p>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      {rec.item_matches.map((item) => (
                        <div
                          key={item.item_type}
                          className="rounded-control border border-border bg-dashboard/60 px-3 py-2 text-xs"
                        >
                          <p className="font-semibold text-navy">
                            {ITEM_LABEL_BY_TYPE[item.item_type]}
                          </p>
                          <p className="mt-0.5 font-mono text-slate-700">
                            Matched {item.matched_quantity} /{' '}
                            {item.requested_quantity}
                            {item.shortage_quantity > 0 ? (
                              <span className="font-semibold text-danger">
                                {' '}
                                ({item.shortage_quantity} short)
                              </span>
                            ) : null}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-col justify-between gap-3 border-t border-border pt-3 sm:flex-row sm:items-center">
                      <p className="text-xs text-muted">
                        Generated {formatDisplayDateTime(rec.generated_at)} •{' '}
                        {rec.total_matched_units} of {rec.total_requested_units}{' '}
                        resource units matched
                        {!['submitted', 'in_review', 'approved', 'dispatched'].includes(liveReqStatus) &&
                        rec.review_status === 'pending'
                          ? ' • Informational only (request not eligible)'
                          : ''}
                      </p>

                      <Button
                        variant={
                          rec.review_status === 'pending' && !rec.is_stale
                            ? 'primary'
                            : 'outline'
                        }
                        size="sm"
                        onClick={() => handleOpenDetails(rec.id)}
                      >
                        {rec.review_status === 'pending'
                          ? 'Details & Review'
                          : 'View Details'}
                      </Button>
                    </div>
                  </Card>
                )
              })}
            </div>
          )}

          {/* Responsible AI & Human Oversight Notice */}
          <Card tone="surface" className="border-slate-300 bg-dashboard">
            <div className="flex items-start gap-3">
              <ShieldCheck
                className="mt-0.5 h-5 w-5 shrink-0 text-navy"
                aria-hidden="true"
              />
              <div className="space-y-1 text-xs leading-relaxed text-slate-700 sm:text-sm">
                <p className="font-semibold text-navy">
                  Responsible AI &amp; Human Oversight Policy
                </p>
                <p>
                  This local demonstration uses backend resource matching with human oversight. Accepting a valid recommendation reserves verified inventory and creates an allocation. Dispatch and delivery are separate coordinator actions.
                </p>
              </div>
            </div>
          </Card>
        </>
      ) : null}

      <RecommendationDetailModal
        recommendation={selectedRecommendation}
        currentRequestStatus={
          selectedRecommendation
            ? currentRequestStatusMap.get(selectedRecommendation.request_id)
            : undefined
        }
        isReviewing={isReviewing}
        reviewError={reviewError}
        reviewSuccess={reviewSuccess}
        onClose={() => {
          setSelectedRecId(null)
          setReviewError(null)
        }}
        onReview={handleReviewDecision}
      />
    </div>
  )
}
